import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SUPABASE_SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

// Get encryption key from environment - NO FALLBACK
const WALLET_ENCRYPTION_KEY = Deno.env.get("WALLET_ENCRYPTION_KEY");

if (!WALLET_ENCRYPTION_KEY) {
  console.error("[encrypt-wallet] CRITICAL: WALLET_ENCRYPTION_KEY not configured!");
}

// Normalize key to exactly 32 bytes for AES-256
const normalizeKey = (key: string): string => {
  return key.padEnd(32, "0").slice(0, 32);
};

// AES-256-GCM encryption
async function encryptPrivateKey(privateKey: string): Promise<string> {
  if (!WALLET_ENCRYPTION_KEY) {
    throw new Error("Encryption key not configured");
  }

  const encoder = new TextEncoder();
  const data = encoder.encode(privateKey);
  const iv = crypto.getRandomValues(new Uint8Array(12));

  const keyMaterial = await crypto.subtle.importKey(
    "raw",
    encoder.encode(normalizeKey(WALLET_ENCRYPTION_KEY)),
    { name: "AES-GCM" },
    false,
    ["encrypt"]
  );

  const encrypted = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    keyMaterial,
    data
  );

  const combined = new Uint8Array(iv.length + encrypted.byteLength);
  combined.set(iv);
  combined.set(new Uint8Array(encrypted), iv.length);

  // Use standard base64 encoding
  return btoa(String.fromCharCode(...combined));
}

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    if (!WALLET_ENCRYPTION_KEY) {
      console.error("[encrypt-wallet] WALLET_ENCRYPTION_KEY not set");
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
      console.error("[encrypt-wallet] Auth error:", authError?.message);
      return new Response(
        JSON.stringify({ error: "Unauthorized" }),
        { status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const { privateKey, walletAddress } = await req.json();

    if (!privateKey || !walletAddress) {
      return new Response(
        JSON.stringify({ error: "Missing privateKey or walletAddress" }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    console.log(`[encrypt-wallet] Encrypting wallet for user: ${user.id}, address: ${walletAddress.slice(0, 8)}...`);

    // Encrypt the private key server-side
    const encryptedPrivateKey = await encryptPrivateKey(privateKey);

    console.log(`[encrypt-wallet] Successfully encrypted wallet for ${walletAddress.slice(0, 8)}...`);

    return new Response(
      JSON.stringify({ 
        encryptedPrivateKey,
        walletAddress,
        success: true 
      }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );

  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Encryption failed";
    console.error("[encrypt-wallet] Error:", message);
    return new Response(
      JSON.stringify({ error: message }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
