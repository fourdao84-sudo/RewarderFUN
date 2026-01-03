import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { PublicKey } from "https://esm.sh/@solana/web3.js@1.98.4";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

const PUMP_FUN_PROGRAM_ID = new PublicKey("6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P");

const getRpcUrl = () => {
  return Deno.env.get("SOLANA_RPC_URL_MAINNET")?.trim() || "https://api.mainnet-beta.solana.com";
};

const solanaRpc = async <T>(url: string, method: string, params: unknown[]): Promise<T | null> => {
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
    });
    const json = await res.json().catch(() => null);
    return (!res.ok || json?.error) ? null : json.result as T;
  } catch {
    return null;
  }
};

const base64ToBytes = (s: string): Uint8Array | null => {
  try {
    const bin = atob(s);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  } catch { return null; }
};

// Derive bonding curve PDA for a token
const deriveBondingCurvePDA = (mint: PublicKey) => 
  PublicKey.findProgramAddressSync(
    [new TextEncoder().encode("bonding-curve"), mint.toBytes()], 
    PUMP_FUN_PROGRAM_ID
  )[0];

// Get creator from bonding curve account data
async function getCreatorFromBondingCurve(mint: string, rpcUrl: string): Promise<string | null> {
  try {
    const mintPubkey = new PublicKey(mint);
    const bondingCurvePDA = deriveBondingCurvePDA(mintPubkey);
    
    console.log(`[verify] Checking bonding curve PDA: ${bondingCurvePDA.toBase58()}`);
    
    const result = await solanaRpc<any>(rpcUrl, "getAccountInfo", [
      bondingCurvePDA.toBase58(), 
      { encoding: "base64" }
    ]);
    
    if (!result?.value?.data) {
      console.log(`[verify] No bonding curve data found`);
      return null;
    }
    
    const data = result.value.data;
    const bytes = Array.isArray(data) && typeof data[0] === "string" 
      ? base64ToBytes(data[0]) 
      : null;
    
    if (!bytes || bytes.length < 81) {
      console.log(`[verify] Bonding curve data too short: ${bytes?.length || 0} bytes`);
      return null;
    }
    
    // Creator pubkey is at offset 49-81 in the bonding curve account
    const creatorPubkey = new PublicKey(bytes.slice(49, 81));
    console.log(`[verify] Found creator: ${creatorPubkey.toBase58()}`);
    
    return creatorPubkey.toBase58();
  } catch (err: any) {
    console.error(`[verify] Error getting creator from bonding curve:`, err?.message);
    return null;
  }
}

// Fallback: get creator from pump.fun API
async function getCreatorFromPumpFunAPI(mint: string): Promise<string | null> {
  try {
    console.log(`[verify] Trying pump.fun API for mint: ${mint}`);
    
    const res = await fetch(`https://frontend-api.pump.fun/coins/${mint}`, {
      headers: { Accept: "application/json", "User-Agent": "Mozilla/5.0" },
    });
    
    if (!res.ok) {
      console.log(`[verify] pump.fun API returned ${res.status}`);
      return null;
    }
    
    const data = await res.json();
    console.log(`[verify] pump.fun API creator: ${data.creator}`);
    
    return data.creator || null;
  } catch (err: any) {
    console.error(`[verify] pump.fun API error:`, err?.message);
    return null;
  }
}

// Get token metadata from pump.fun
async function getTokenMetadata(mint: string): Promise<{
  name?: string;
  symbol?: string;
  description?: string;
  image_uri?: string;
} | null> {
  try {
    const res = await fetch(`https://frontend-api.pump.fun/coins/${mint}`, {
      headers: { Accept: "application/json", "User-Agent": "Mozilla/5.0" },
    });
    
    if (!res.ok) return null;
    
    const data = await res.json();
    return {
      name: data.name,
      symbol: data.symbol,
      description: data.description,
      image_uri: data.image_uri,
    };
  } catch {
    return null;
  }
}

const handler = async (req: Request): Promise<Response> => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const body = await req.json().catch(() => ({}));
    const { mint, wallet } = body;
    
    if (!mint || !wallet) {
      return new Response(
        JSON.stringify({ 
          error: "mint and wallet are required",
          isOwner: false,
        }), 
        { status: 400, headers: { "Content-Type": "application/json", ...corsHeaders } }
      );
    }

    console.log(`[verify] Verifying ownership: mint=${mint}, wallet=${wallet}`);
    
    // Validate mint address
    try {
      new PublicKey(mint);
    } catch {
      return new Response(
        JSON.stringify({ 
          error: "Invalid mint address format",
          isOwner: false,
        }), 
        { status: 400, headers: { "Content-Type": "application/json", ...corsHeaders } }
      );
    }
    
    // Validate wallet address
    try {
      new PublicKey(wallet);
    } catch {
      return new Response(
        JSON.stringify({ 
          error: "Invalid wallet address format",
          isOwner: false,
        }), 
        { status: 400, headers: { "Content-Type": "application/json", ...corsHeaders } }
      );
    }

    const rpcUrl = getRpcUrl();
    
    // Method 1: Check bonding curve on-chain (most reliable)
    let creator = await getCreatorFromBondingCurve(mint, rpcUrl);
    let source = "bonding_curve";
    
    // Method 2: Fallback to pump.fun API
    if (!creator) {
      creator = await getCreatorFromPumpFunAPI(mint);
      source = "pumpfun_api";
    }
    
    if (!creator) {
      return new Response(
        JSON.stringify({ 
          error: "Could not determine token creator. This may not be a pump.fun token.",
          isOwner: false,
          mint,
          wallet,
        }), 
        { status: 200, headers: { "Content-Type": "application/json", ...corsHeaders } }
      );
    }
    
    const isOwner = creator.toLowerCase() === wallet.toLowerCase();
    
    console.log(`[verify] Creator: ${creator}, Wallet: ${wallet}, isOwner: ${isOwner}`);
    
    // If owner, also fetch metadata
    let metadata = null;
    if (isOwner) {
      metadata = await getTokenMetadata(mint);
    }

    return new Response(
      JSON.stringify({ 
        isOwner,
        creator,
        wallet,
        mint,
        source,
        metadata,
      }), 
      { status: 200, headers: { "Content-Type": "application/json", ...corsHeaders } }
    );

  } catch (err: any) {
    console.error("[verify] Error:", err);
    return new Response(
      JSON.stringify({ 
        error: err?.message || "Unknown error",
        isOwner: false,
      }), 
      { status: 500, headers: { "Content-Type": "application/json", ...corsHeaders } }
    );
  }
};

serve(handler);
