import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.89.0";
import { Connection, VersionedTransaction, Keypair } from "https://esm.sh/@solana/web3.js@1.98.4";
import bs58 from "https://esm.sh/bs58@6.0.0";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

const SOLANA_RPC = Deno.env.get("SOLANA_RPC_URL_MAINNET") || "https://api.mainnet-beta.solana.com";
const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SUPABASE_ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY")!;
const SUPABASE_SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

// Get encryption key from environment - NO HARDCODED FALLBACK
const WALLET_ENCRYPTION_KEY = Deno.env.get("WALLET_ENCRYPTION_KEY");

if (!WALLET_ENCRYPTION_KEY) {
  console.error("[claim-creator-rewards] CRITICAL: WALLET_ENCRYPTION_KEY not configured!");
}

// Normalize key to exactly 32 bytes for AES-256
const ENCRYPTION_KEY = WALLET_ENCRYPTION_KEY ? WALLET_ENCRYPTION_KEY.padEnd(32, "0").slice(0, 32) : "";

type DecryptResult = {
  secretKey: Uint8Array;
  base58Key: string;
  usedLegacyKey: boolean;
};

const decodeB64ToBytes = (b64: string) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));

const aesDecryptBase58 = async (encryptedB64: string, key32: string): Promise<string> => {
  const encoder = new TextEncoder();
  const combined = decodeB64ToBytes(encryptedB64);

  // Must have at least 12 bytes IV + 16 bytes tag (+ some ciphertext)
  if (combined.length <= 28) throw new Error("Ciphertext too short");

  const iv = combined.slice(0, 12);
  const ciphertext = combined.slice(12);

  const cryptoKey = await crypto.subtle.importKey(
    "raw",
    encoder.encode(key32),
    { name: "AES-GCM" },
    false,
    ["decrypt"],
  );

  const decrypted = await crypto.subtle.decrypt({ name: "AES-GCM", iv }, cryptoKey, ciphertext);
  return new TextDecoder().decode(decrypted);
};

// Encrypt (IV + ciphertext+tag) as base64, matching the existing storage format.
const aesEncryptBase64 = async (base58Key: string, key32: string): Promise<string> => {
  const encoder = new TextEncoder();
  const iv = crypto.getRandomValues(new Uint8Array(12));

  const cryptoKey = await crypto.subtle.importKey(
    "raw",
    encoder.encode(key32),
    { name: "AES-GCM" },
    false,
    ["encrypt"],
  );

  const encrypted = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, cryptoKey, encoder.encode(base58Key));
  const combined = new Uint8Array(iv.length + encrypted.byteLength);
  combined.set(iv);
  combined.set(new Uint8Array(encrypted), iv.length);
  return btoa(String.fromCharCode(...combined));
};

// Decrypt private key - uses only the current environment key
const decryptPrivateKey = async (encrypted: string): Promise<DecryptResult> => {
  if (!ENCRYPTION_KEY) {
    throw new Error("WALLET_ENCRYPTION_KEY not configured");
  }

  try {
    // AES with current key from environment
    try {
      const base58Key = await aesDecryptBase58(encrypted, ENCRYPTION_KEY);
      const secretKey = bs58.decode(base58Key);
      console.log(`[claim-creator-rewards] Decrypted successfully, key length: ${base58Key.length}`);
      return { secretKey, base58Key, usedLegacyKey: false };
    } catch {
      // continue to legacy fallback
    }

    // Legacy format: encrypted column is base64(base58PrivateKeyString) - for old wallets only
    try {
      const base58Key = atob(encrypted);
      const secretKey = bs58.decode(base58Key);
      console.log(`[claim-creator-rewards] Decrypted (legacy base64->base58) length: ${base58Key.length}`);
      return { secretKey, base58Key, usedLegacyKey: true };
    } catch {
      // continue
    }

    throw new Error("Could not decode private key with current encryption key");
  } catch (e) {
    console.error("[claim-creator-rewards] Key decrypt error:", e);
    throw new Error("Could not decode private key");
  }
};

const handler = async (req: Request): Promise<Response> => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  try {
    const body = await req.json().catch(() => ({}));
    const { wallet_id, pool = "pump", priorityFee = 0.0001 } = body;

    // Authentication: Check Authorization header
    const authHeader = req.headers.get("authorization");
    const token = authHeader?.replace("Bearer ", "");
    
    let supabase;
    let userId: string | null = null;
    let isAdmin = false;

    // If token matches service key, this is a service-to-service call
    if (token === SUPABASE_SERVICE_KEY) {
      console.log("[claim-creator-rewards] Service call authenticated via Authorization header");
      supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_KEY);
    } else if (authHeader) {
      // User call - verify JWT
      supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
        global: { headers: { Authorization: authHeader } },
      });

      const { data: { user }, error: authError } = await supabase.auth.getUser();
      if (authError || !user) {
        return new Response(JSON.stringify({ error: "Unauthorized" }), {
          status: 401,
          headers: { "Content-Type": "application/json", ...corsHeaders },
        });
      }

      userId = user.id;

      // Determine if caller is admin (admins can operate on any wallet)
      const { data: adminRole, error: adminError } = await supabase
        .from("user_roles")
        .select("role")
        .eq("user_id", user.id)
        .eq("role", "admin")
        .maybeSingle();

      if (adminError) {
        console.warn("[claim-creator-rewards] Admin role check failed:", adminError);
      }

      isAdmin = !!adminRole;
      if (isAdmin) {
        console.log(`[claim-creator-rewards] Admin user authenticated: ${user.id}`);
      }
    } else {
      return new Response(JSON.stringify({ error: "Unauthorized" }), {
        status: 401,
        headers: { "Content-Type": "application/json", ...corsHeaders },
      });
    }

    if (!wallet_id) {
      return new Response(JSON.stringify({ error: "wallet_id required" }), 
        { status: 400, headers: { "Content-Type": "application/json", ...corsHeaders } });
    }

    console.log(`[claim-creator-rewards] Claiming: wallet=${wallet_id}, pool=${pool}`);

    // Get wallet - service call can get any wallet, user call only their own (unless admin)
    let walletQuery = supabase
      .from("wallets")
      .select("wallet_address, encrypted_private_key")
      .eq("id", wallet_id);

    if (userId && !isAdmin) {
      walletQuery = walletQuery.eq("user_id", userId);
    }

    const { data: wallet, error: walletError } = await walletQuery.maybeSingle();

    if (walletError || !wallet) {
      console.error("[claim-creator-rewards] Wallet not found:", walletError);
      return new Response(JSON.stringify({ error: "Wallet not found" }), 
        { status: 404, headers: { "Content-Type": "application/json", ...corsHeaders } });
    }

    console.log(`[claim-creator-rewards] Found wallet: ${wallet.wallet_address}`);

    // Get unsigned tx from PumpPortal
    const pumpRes = await fetch("https://pumpportal.fun/api/trade-local", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        publicKey: wallet.wallet_address,
        action: "collectCreatorFee",
        priorityFee,
        pool,
      }),
    });

    if (!pumpRes.ok) {
      const err = await pumpRes.text();
      console.error("[claim-creator-rewards] PumpPortal error:", err);
      // Check if it's "no fees to collect" type error
      if (err.includes("No fees") || err.includes("nothing to collect") || err.includes("No creator fees")) {
        return new Response(JSON.stringify({ success: false, message: "No creator fees to collect" }), 
          { status: 200, headers: { "Content-Type": "application/json", ...corsHeaders } });
      }
      return new Response(JSON.stringify({ error: `PumpPortal: ${err}` }), 
        { status: 502, headers: { "Content-Type": "application/json", ...corsHeaders } });
    }

    // Decode and sign transaction
    const txBytes = new Uint8Array(await pumpRes.arrayBuffer());
    const tx = VersionedTransaction.deserialize(txBytes);

    const { secretKey, base58Key, usedLegacyKey } = await decryptPrivateKey(wallet.encrypted_private_key);

    // If the key was decrypted via a legacy path, re-encrypt it with the current backend key
    // so future calls won't depend on legacy behavior.
    if (usedLegacyKey) {
      try {
        const supabaseAdmin = createClient(SUPABASE_URL, SUPABASE_SERVICE_KEY);
        const reencrypted = await aesEncryptBase64(base58Key, ENCRYPTION_KEY);
        const { error: updateError } = await supabaseAdmin
          .from("wallets")
          .update({ encrypted_private_key: reencrypted })
          .eq("id", wallet_id);

        if (updateError) {
          console.warn("[claim-creator-rewards] Wallet re-encrypt update failed:", updateError);
        } else {
          console.log("[claim-creator-rewards] Wallet key re-encrypted with current key");
        }
      } catch (e) {
        console.warn("[claim-creator-rewards] Wallet re-encrypt attempt failed:", e);
      }
    }

    const keypair = Keypair.fromSecretKey(secretKey);
    tx.sign([keypair]);

    const connection = new Connection(SOLANA_RPC, "confirmed");
    const signature = await connection.sendTransaction(tx, { skipPreflight: false, preflightCommitment: "confirmed" });
    
    const confirmation = await connection.confirmTransaction(signature, "confirmed");
    if (confirmation.value.err) {
      console.error("[claim-creator-rewards] Tx failed:", confirmation.value.err);
      return new Response(JSON.stringify({ error: "Transaction failed", details: confirmation.value.err, signature }), 
        { status: 400, headers: { "Content-Type": "application/json", ...corsHeaders } });
    }

    console.log(`[claim-creator-rewards] Claimed: ${signature}`);

    return new Response(JSON.stringify({ 
      success: true, 
      signature, 
      explorer: `https://solscan.io/tx/${signature}` 
    }), { status: 200, headers: { "Content-Type": "application/json", ...corsHeaders } });

  } catch (err: any) {
    console.error("[claim-creator-rewards] Error:", err);
    return new Response(JSON.stringify({ error: "Internal error", details: String(err) }), 
      { status: 500, headers: { "Content-Type": "application/json", ...corsHeaders } });
  }
};

serve(handler);
