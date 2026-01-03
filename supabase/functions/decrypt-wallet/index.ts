import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SUPABASE_SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const WALLET_ENCRYPTION_KEY = Deno.env.get("WALLET_ENCRYPTION_KEY");

if (!WALLET_ENCRYPTION_KEY) {
  console.error("[decrypt-wallet] CRITICAL: WALLET_ENCRYPTION_KEY not configured!");
}

// Normalize key to exactly 32 bytes for AES-256
const normalizeKey = (key: string): string => {
  return key.padEnd(32, "0").slice(0, 32);
};

// AES-256-GCM decryption
async function decryptPrivateKey(encryptedData: string): Promise<string> {
  if (!WALLET_ENCRYPTION_KEY) {
    throw new Error("Encryption key not configured");
  }

  const encoder = new TextEncoder();
  const decoder = new TextDecoder();

  // Decode base64
  const combined = Uint8Array.from(atob(encryptedData), c => c.charCodeAt(0));
  
  // Extract IV (first 12 bytes) and ciphertext
  const iv = combined.slice(0, 12);
  const ciphertext = combined.slice(12);

  const keyMaterial = await crypto.subtle.importKey(
    "raw",
    encoder.encode(normalizeKey(WALLET_ENCRYPTION_KEY)),
    { name: "AES-GCM" },
    false,
    ["decrypt"]
  );

  const decrypted = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv },
    keyMaterial,
    ciphertext
  );

  return decoder.decode(decrypted);
}

// Check if user has admin role
async function isAdmin(supabase: any, userId: string): Promise<boolean> {
  const { data, error } = await supabase
    .from("user_roles")
    .select("role")
    .eq("user_id", userId)
    .eq("role", "admin")
    .maybeSingle();

  if (error) {
    console.error("[decrypt-wallet] Error checking admin role:", error.message);
    return false;
  }

  return !!data;
}


serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    if (!WALLET_ENCRYPTION_KEY) {
      console.error("[decrypt-wallet] WALLET_ENCRYPTION_KEY not set");
      return new Response(
        JSON.stringify({ error: "Server configuration error: encryption key not set" }),
        { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // Verify authentication
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) {
      return new Response(
        JSON.stringify({ error: "Missing authorization header" }),
        { status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_KEY);
    const token = authHeader.replace("Bearer ", "");
    const { data: { user }, error: authError } = await supabase.auth.getUser(token);

    if (authError || !user) {
      console.error("[decrypt-wallet] Auth error:", authError?.message);
      return new Response(
        JSON.stringify({ error: "Unauthorized" }),
        { status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // CRITICAL: Verify admin role
    const adminCheck = await isAdmin(supabase, user.id);
    if (!adminCheck) {
      console.error("[decrypt-wallet] Access denied - user is not admin:", user.id);
      return new Response(
        JSON.stringify({ error: "Access denied - admin only" }),
        { status: 403, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const { walletId, encryptedPrivateKey } = await req.json();

    if (!walletId && !encryptedPrivateKey) {
      return new Response(
        JSON.stringify({ error: "Missing walletId or encryptedPrivateKey" }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    let keyToDecrypt = encryptedPrivateKey;

    // If walletId provided, fetch from database
    if (walletId && !encryptedPrivateKey) {
      const { data: wallet, error: walletError } = await supabase
        .from("wallets")
        .select("encrypted_private_key, wallet_address")
        .eq("id", walletId)
        .single();

      if (walletError || !wallet) {
        console.error("[decrypt-wallet] Wallet not found:", walletError?.message);
        return new Response(
          JSON.stringify({ error: "Wallet not found" }),
          { status: 404, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }

      keyToDecrypt = wallet.encrypted_private_key;
      console.log(`[decrypt-wallet] Admin ${user.id} decrypting wallet ${walletId} (${wallet.wallet_address.slice(0, 8)}...)`);
    } else {
      console.log(`[decrypt-wallet] Admin ${user.id} decrypting provided encrypted key`);
    }

    // Decrypt the private key
    const decryptedPrivateKey = await decryptPrivateKey(keyToDecrypt);

    console.log(`[decrypt-wallet] Successfully decrypted key for admin ${user.id}`);

    return new Response(
      JSON.stringify({ 
        privateKey: decryptedPrivateKey,
        success: true 
      }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );

  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Decryption failed";
    console.error("[decrypt-wallet] Error:", message);
    return new Response(
      JSON.stringify({ error: message }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
