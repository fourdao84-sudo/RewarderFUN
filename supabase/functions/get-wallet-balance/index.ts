import { serve } from "https://deno.land/std@0.168.0/http/server.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

const RPC_ENDPOINTS = [
  Deno.env.get("SOLANA_RPC_URL_MAINNET") || "https://api.mainnet-beta.solana.com",
  "https://api.mainnet-beta.solana.com",
  "https://rpc.ankr.com/solana",
];

// Fetch SOL price from multiple sources
async function fetchSOLPrice(): Promise<number> {
  try {
    // Try CoinGecko first
    const res = await fetch("https://api.coingecko.com/api/v3/simple/price?ids=solana&vs_currencies=usd");
    const data = await res.json();
    if (data?.solana?.usd) return data.solana.usd;
  } catch (e) {
    console.log("CoinGecko failed:", e);
  }

  try {
    // Fallback to Jupiter price API
    const res = await fetch("https://api.jup.ag/price/v2?ids=So11111111111111111111111111111111111111112");
    const data = await res.json();
    if (data?.data?.["So11111111111111111111111111111111111111112"]?.price) {
      return parseFloat(data.data["So11111111111111111111111111111111111111112"].price);
    }
  } catch (e) {
    console.log("Jupiter SOL price failed:", e);
  }

  return 0;
}

// Fetch SPL token price from Jupiter
async function fetchTokenPrice(mint: string): Promise<number> {
  try {
    const res = await fetch(`https://api.jup.ag/price/v2?ids=${mint}`);
    const data = await res.json();
    if (data?.data?.[mint]?.price) {
      return parseFloat(data.data[mint].price);
    }
  } catch (e) {
    console.log("Jupiter token price failed:", e);
  }
  return 0;
}

// Fetch SPL token balance
async function fetchSPLBalance(walletAddress: string, tokenMint: string): Promise<number> {
  for (const rpc of RPC_ENDPOINTS) {
    try {
      const res = await fetch(rpc, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          method: "getTokenAccountsByOwner",
          params: [
            walletAddress,
            { mint: tokenMint },
            { encoding: "jsonParsed" }
          ],
        }),
      });

      const data = await res.json();
      
      if (data.result?.value?.length > 0) {
        const tokenAccount = data.result.value[0];
        const balance = tokenAccount.account?.data?.parsed?.info?.tokenAmount?.uiAmount || 0;
        return balance;
      }
      return 0;
    } catch (err) {
      console.log(`RPC failed for SPL balance:`, err);
    }
  }
  return 0;
}

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const { wallet_address, token_mint } = await req.json();
    
    if (!wallet_address) {
      throw new Error("Missing wallet_address");
    }

    const isSOL = !token_mint || token_mint === "So11111111111111111111111111111111111111112";

    let balance = 0;
    let price = 0;

    if (isSOL) {
      // Fetch SOL balance
      for (const rpc of RPC_ENDPOINTS) {
        try {
          const res = await fetch(rpc, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              jsonrpc: "2.0",
              id: 1,
              method: "getBalance",
              params: [wallet_address],
            }),
          });

          const data = await res.json();
          
          if (data.result?.value !== undefined) {
            balance = data.result.value / 1e9;
            break;
          }
        } catch (err) {
          console.log(`RPC failed:`, err);
        }
      }

      price = await fetchSOLPrice();
    } else {
      // Fetch SPL token balance
      balance = await fetchSPLBalance(wallet_address, token_mint);
      price = await fetchTokenPrice(token_mint);
    }

    const usd_value = balance * price;

    return new Response(
      JSON.stringify({ 
        success: true, 
        balance,
        price,
        usd_value,
        token_mint: isSOL ? "SOL" : token_mint
      }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  } catch (err: unknown) {
    console.error("Error:", err);
    return new Response(
      JSON.stringify({ error: err instanceof Error ? err.message : "Unknown error" }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
