import { serve } from "https://deno.land/std@0.168.0/http/server.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

// ATA rent cost in lamports (~0.00204 SOL)
const ATA_RENT_LAMPORTS = 2_044_280;

// Maximum accounts per RPC call
const MAX_ACCOUNTS_PER_CALL = 100;

// RPC endpoints with fallbacks
const RPC_ENDPOINTS = [
  Deno.env.get("SOLANA_RPC_URL_MAINNET") || "https://api.mainnet-beta.solana.com",
  "https://api.mainnet-beta.solana.com",
];

/**
 * Derive the Associated Token Account (ATA) address for a wallet + mint
 * Using the standard ATA program derivation
 */
function getAssociatedTokenAddress(walletAddress: string, tokenMint: string): string {
  // We use the standard ATA derivation formula:
  // PDA = findProgramAddress([wallet, TOKEN_PROGRAM_ID, mint], ASSOCIATED_TOKEN_PROGRAM_ID)
  // For simplicity, we'll compute the ATA address by querying the RPC
  // This function returns a placeholder - actual derivation happens in checkATAs
  return `${walletAddress}_${tokenMint}`;
}

/**
 * Batch check which ATAs exist using getMultipleAccounts RPC call
 */
async function checkATAsExist(
  walletAddresses: string[],
  tokenMint: string,
  log: (msg: string) => void
): Promise<{ existing: Set<string>; missing: Set<string> }> {
  const existing = new Set<string>();
  const missing = new Set<string>();

  // First, we need to derive ATA addresses for each wallet
  // We'll use the getTokenAccountsByOwner for each wallet in batches
  // But for efficiency, we use getMultipleAccounts on derived ATAs

  // Use the Associated Token Program to derive ATAs
  const TOKEN_PROGRAM_ID = "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA";
  const ASSOCIATED_TOKEN_PROGRAM_ID = "ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL";

  // Derive ATA addresses using the standard formula
  // For efficiency, we'll call getTokenAccountsByOwner for batches of wallets
  // and check if they have the specific token

  let rpcEndpoint = RPC_ENDPOINTS[0];

  for (let i = 0; i < walletAddresses.length; i += MAX_ACCOUNTS_PER_CALL) {
    const batch = walletAddresses.slice(i, i + MAX_ACCOUNTS_PER_CALL);
    
    // For each wallet in batch, check if they have the token
    for (const wallet of batch) {
      try {
        const response = await fetch(rpcEndpoint, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            jsonrpc: "2.0",
            id: 1,
            method: "getTokenAccountsByOwner",
            params: [
              wallet,
              { mint: tokenMint },
              { encoding: "jsonParsed" }
            ],
          }),
        });

        const data = await response.json();
        
        if (data.result?.value && data.result.value.length > 0) {
          // Wallet has an ATA for this token
          existing.add(wallet);
        } else {
          // Wallet doesn't have an ATA
          missing.add(wallet);
        }
      } catch (e) {
        // On error, assume missing (conservative)
        missing.add(wallet);
        log(`Error checking ATA for ${wallet.slice(0, 8)}...: ${e}`);
      }
    }
    
    // Small delay between batches to avoid rate limiting
    if (i + MAX_ACCOUNTS_PER_CALL < walletAddresses.length) {
      await new Promise(r => setTimeout(r, 100));
    }
  }

  return { existing, missing };
}

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  const logs: string[] = [];
  const log = (msg: string) => {
    console.log(`[check-ata-status] ${msg}`);
    logs.push(`[${new Date().toISOString()}] ${msg}`);
  };

  try {
    const { recipients, token_mint } = await req.json();

    if (!recipients || !Array.isArray(recipients) || recipients.length === 0) {
      return new Response(
        JSON.stringify({ error: "recipients array is required", logs }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    if (!token_mint || typeof token_mint !== "string") {
      return new Response(
        JSON.stringify({ error: "token_mint is required", logs }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    log(`Checking ATA status for ${recipients.length} recipients, token: ${token_mint.slice(0, 8)}...`);

    const startTime = Date.now();
    
    // Check which ATAs exist
    const { existing, missing } = await checkATAsExist(recipients, token_mint, log);

    const existingCount = existing.size;
    const missingCount = missing.size;
    const ataCreationCostSol = (missingCount * ATA_RENT_LAMPORTS) / 1e9;
    const missingAddresses = Array.from(missing);

    const elapsed = Date.now() - startTime;
    log(`Check completed in ${elapsed}ms: ${existingCount} existing, ${missingCount} missing ATAs`);
    log(`Estimated ATA creation cost: ${ataCreationCostSol.toFixed(4)} SOL`);

    return new Response(
      JSON.stringify({
        success: true,
        total: recipients.length,
        existing_ata_count: existingCount,
        missing_ata_count: missingCount,
        missing_ata_addresses: missingAddresses,
        ata_creation_cost_sol: ataCreationCostSol,
        ata_rent_per_account_sol: ATA_RENT_LAMPORTS / 1e9,
        elapsed_ms: elapsed,
        logs,
      }),
      { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );

  } catch (e: any) {
    log(`Error: ${e.message}`);
    return new Response(
      JSON.stringify({ error: e.message, logs }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
