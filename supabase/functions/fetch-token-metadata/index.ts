import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { PublicKey } from "https://esm.sh/@solana/web3.js@1.98.4";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

const SOLANA_RPC = Deno.env.get("SOLANA_RPC_URL_MAINNET") || "https://api.mainnet-beta.solana.com";
const MORALIS_API_KEY = Deno.env.get("MORALIS_API_KEY") || "";
const PUMP_FUN_PROGRAM_ID = new PublicKey("6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P");

interface TokenMetadata {
  mint: string;
  name?: string;
  symbol?: string;
  description?: string;
  image_uri?: string;
  twitter?: string;
  telegram?: string;
  website?: string;
  creator?: string;
  price_usd?: number;
  price_change_1h?: number;
  price_change_24h?: number;
  volume_24h?: number;
  liquidity_usd?: number;
  fdv?: number;
  market_cap?: number;
  txns_24h_buys?: number;
  txns_24h_sells?: number;
  pair_address?: string;
  dex_id?: string;
  creator_fees_sol?: number;
  creator_fees_usd?: number;
}

// Compact RPC helper
const solanaRpc = async <T>(method: string, params: unknown[]): Promise<T | null> => {
  try {
    const res = await fetch(SOLANA_RPC, {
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

const getAccountBytes = async (addr: string): Promise<Uint8Array | null> => {
  const result = await solanaRpc<any>("getAccountInfo", [addr, { encoding: "base64" }]);
  const data = result?.value?.data;
  return (Array.isArray(data) && typeof data[0] === "string") ? base64ToBytes(data[0]) : null;
};

// PDA derivations
const deriveBondingCurvePDA = (mint: PublicKey) => 
  PublicKey.findProgramAddressSync([new TextEncoder().encode("bonding-curve"), mint.toBytes()], PUMP_FUN_PROGRAM_ID)[0];

const deriveCreatorVaultPDA = (creator: PublicKey) =>
  PublicKey.findProgramAddressSync([new TextEncoder().encode("creator-vault"), creator.toBytes()], PUMP_FUN_PROGRAM_ID)[0];

// Fetch creator from bonding curve
async function fetchCreatorFromBondingCurve(mint: string): Promise<string | null> {
  try {
    const bytes = await getAccountBytes(deriveBondingCurvePDA(new PublicKey(mint)).toBase58());
    if (!bytes || bytes.length < 81) return null;
    return new PublicKey(bytes.slice(49, 81)).toBase58();
  } catch { return null; }
}

// Fetch creator fees
async function fetchCreatorFees(creator: string): Promise<number> {
  try {
    const result = await solanaRpc<{ value: number }>("getBalance", [
      deriveCreatorVaultPDA(new PublicKey(creator)).toBase58(),
      { commitment: "processed" }
    ]);
    return (result?.value ?? 0) / 1e9;
  } catch { return 0; }
}

// Moralis API - following official docs: https://docs.moralis.com/web3-data-api/solana/tutorials/get-pump-fun-token-prices
async function fetchMoralis(mint: string) {
  if (!MORALIS_API_KEY) {
    console.log("Moralis API key not configured, skipping Moralis fetch");
    return { meta: {}, price: {} };
  }
  
  const headers = { 
    "accept": "application/json", 
    "X-API-Key": MORALIS_API_KEY 
  };
  
  try {
    const [metaRes, priceRes, solRes] = await Promise.all([
      fetch(`https://solana-gateway.moralis.io/token/mainnet/${mint}/metadata`, { headers }).catch((e) => {
        console.log(`Moralis metadata fetch error: ${e.message}`);
        return null;
      }),
      fetch(`https://solana-gateway.moralis.io/token/mainnet/${mint}/price`, { headers }).catch((e) => {
        console.log(`Moralis price fetch error: ${e.message}`);
        return null;
      }),
      fetch(`https://solana-gateway.moralis.io/token/mainnet/So11111111111111111111111111111111111111112/price`, { headers }).catch((e) => {
        console.log(`Moralis SOL price fetch error: ${e.message}`);
        return null;
      }),
    ]);

    // Parse responses with proper error handling
    let meta: any = {};
    let price: any = {};
    let sol: any = {};

    if (metaRes?.ok) {
      meta = await metaRes.json().catch(() => ({}));
      console.log(`Moralis metadata: ${meta.name || 'N/A'}, symbol: ${meta.symbol || 'N/A'}`);
    } else if (metaRes) {
      console.log(`Moralis metadata response not OK: ${metaRes.status}`);
    }

    if (priceRes?.ok) {
      price = await priceRes.json().catch(() => ({}));
      console.log(`Moralis price: $${price.usdPrice || 'N/A'}`);
    } else if (priceRes) {
      console.log(`Moralis price response not OK: ${priceRes.status}`);
    }

    if (solRes?.ok) {
      sol = await solRes.json().catch(() => ({}));
    }

    return {
      meta: { 
        name: meta.name?.trim(), 
        symbol: meta.symbol?.trim(), 
        logo: meta.logo, 
        description: meta.description, 
        fdv: meta.fullyDilutedValue ? parseFloat(meta.fullyDilutedValue) : undefined 
      },
      price: { 
        // Moralis returns usdPrice directly as a number according to docs
        price_usd: typeof price.usdPrice === 'number' ? price.usdPrice : (price.usdPrice ? parseFloat(price.usdPrice) : undefined), 
        solPrice: typeof sol.usdPrice === 'number' ? sol.usdPrice : (sol.usdPrice ? parseFloat(sol.usdPrice) : 200) 
      },
    };
  } catch (error) {
    console.error("Moralis API error:", error);
    return { meta: {}, price: {} };
  }
}

// DexScreener API
async function fetchDexScreener(mint: string) {
  try {
    const res = await fetch(`https://api.dexscreener.com/latest/dex/tokens/${mint}`);
    if (!res.ok) return {};
    
    const data = await res.json();
    const pair = (data.pairs || [])
      .filter((p: any) => p?.chainId === "solana")
      .sort((a: any, b: any) => (Number(b.liquidity?.usd) || 0) - (Number(a.liquidity?.usd) || 0))[0];
    
    if (!pair) return {};

    return {
      price_usd: pair.priceUsd ? parseFloat(pair.priceUsd) : undefined,
      price_change_1h: pair.priceChange?.h1 ? parseFloat(pair.priceChange.h1) : undefined,
      price_change_24h: pair.priceChange?.h24 ? parseFloat(pair.priceChange.h24) : undefined,
      volume_24h: pair.volume?.h24 ? parseFloat(pair.volume.h24) : undefined,
      liquidity_usd: pair.liquidity?.usd ? parseFloat(pair.liquidity.usd) : undefined,
      fdv: pair.fdv ? parseFloat(pair.fdv) : undefined,
      market_cap: pair.marketCap ? parseFloat(pair.marketCap) : undefined,
      txns_24h_buys: pair.txns?.h24?.buys,
      txns_24h_sells: pair.txns?.h24?.sells,
      pair_address: pair.pairAddress,
      dex_id: pair.dexId,
      name: pair.baseToken?.name,
      symbol: pair.baseToken?.symbol,
      image_uri: pair.info?.imageUrl,
    };
  } catch { return {}; }
}

// pump.fun API
async function fetchPumpFun(mint: string) {
  try {
    const res = await fetch(`https://frontend-api.pump.fun/coins/${mint}`, {
      headers: { Accept: "application/json", "User-Agent": "Mozilla/5.0" },
    });
    if (!res.ok) return {};
    const d = await res.json();
    // Calculate price from market cap if available (total supply is 1B tokens)
    const totalSupply = 1_000_000_000;
    const priceFromMcap = d.usd_market_cap ? d.usd_market_cap / totalSupply : undefined;
    return {
      name: d.name, symbol: d.symbol, description: d.description, image_uri: d.image_uri,
      twitter: d.twitter, telegram: d.telegram, website: d.website, creator: d.creator,
      market_cap: d.usd_market_cap, bonding_curve: d.bonding_curve,
      price_usd: priceFromMcap,
    };
  } catch { return {}; }
}

// Bonding curve price calculation
async function fetchBondingCurvePrice(mint: string, solPrice: number) {
  try {
    const bytes = await getAccountBytes(deriveBondingCurvePDA(new PublicKey(mint)).toBase58());
    if (!bytes || bytes.length < 49) return {};
    
    const view = new DataView(bytes.buffer);
    const virtualToken = Number(view.getBigUint64(8, true));
    const virtualSol = Number(view.getBigUint64(16, true));
    const totalSupply = Number(view.getBigUint64(40, true));
    
    if (!virtualToken) return {};
    
    const priceUsd = (virtualSol / virtualToken) * 1e6 * solPrice / 1e9;
    const marketCap = priceUsd * (totalSupply / 1e6);
    
    return { price_usd: priceUsd, market_cap: marketCap, fdv: marketCap };
  } catch { return {}; }
}

// Fetch holders
async function fetchHolders(mint: string) {
  try {
    const result = await solanaRpc<{ value: any[] }>("getTokenLargestAccounts", [mint]);
    if (!result?.value) return [];
    
    const total = result.value.reduce((s: number, a: any) => s + parseFloat(a.uiAmount || "0"), 0);
    
    return Promise.all(result.value.slice(0, 20).map(async (acc: any) => {
      const info = await solanaRpc<{ value: any }>("getAccountInfo", [acc.address, { encoding: "jsonParsed" }]);
      return {
        address: info?.value?.data?.parsed?.info?.owner || acc.address,
        amount: parseFloat(acc.amount || "0"),
        percentage: total > 0 ? (parseFloat(acc.uiAmount || "0") / total) * 100 : 0,
        uiAmount: acc.uiAmountString || acc.uiAmount?.toString() || "0",
      };
    }));
  } catch { return []; }
}

// Fetch trades
async function fetchTrades(mint: string, pairAddress?: string) {
  // Try pump.fun first
  try {
    const res = await fetch(`https://frontend-api.pump.fun/trades/latest?mint=${mint}&limit=15`, {
      headers: { Accept: "application/json", "User-Agent": "Mozilla/5.0" },
    });
    if (res.ok) {
      const trades = await res.json();
      if (Array.isArray(trades) && trades.length) {
        return trades.slice(0, 15).map((t: any) => ({
          signature: t.signature || "", type: t.is_buy ? "buy" : "sell",
          amount: t.token_amount || 0, priceUsd: (t.sol_amount || 0) * 200,
          maker: t.user || "unknown", timestamp: t.timestamp ? t.timestamp * 1000 : Date.now(),
        }));
      }
    }
  } catch {}

  // Try DexScreener
  if (pairAddress) {
    try {
      const res = await fetch(`https://io.dexscreener.com/dex/log/amm/v3/solanafm/all/solana/${pairAddress}?q=swap`);
      if (res.ok) {
        const data = await res.json();
        if (data.logs?.length) {
          return data.logs.slice(0, 15).map((l: any) => ({
            signature: l.txHash || "", type: l.type === "buy" ? "buy" : "sell",
            amount: l.amount || 0, priceUsd: l.priceUsd || 0,
            maker: l.maker || "unknown", timestamp: l.timestamp || Date.now(),
          }));
        }
      }
    } catch {}
  }
  
  return [];
}

const handler = async (req: Request): Promise<Response> => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  try {
    const { mint } = await req.json().catch(() => ({}));
    if (!mint) {
      return new Response(JSON.stringify({ error: "Mint required" }), 
        { status: 400, headers: { "Content-Type": "application/json", ...corsHeaders } });
    }

    console.log(`Fetching metadata for: ${mint}`);

    // Parallel fetch from all sources
    const [moralis, pumpFun, dex, holders] = await Promise.all([
      fetchMoralis(mint),
      fetchPumpFun(mint),
      fetchDexScreener(mint),
      fetchHolders(mint),
    ]);

    // Get creator and fees
    const creator = pumpFun.creator || await fetchCreatorFromBondingCurve(mint);
    const creatorFeesSol = creator ? await fetchCreatorFees(creator) : 0;
    
    // Get trades
    const trades = await fetchTrades(mint, dex.pair_address);
    
    // SOL price for conversions
    const solPrice = moralis.price.solPrice || 200;

    // ALWAYS try bonding curve for pump.fun tokens to get price
    console.log(`Moralis price: ${moralis.price.price_usd || 'none'}, DexScreener price: ${dex.price_usd || 'none'}`);
    
    // Always fetch bonding curve as backup since Moralis/DexScreener often fail for pump.fun tokens
    const bondingPrice = await fetchBondingCurvePrice(mint, solPrice);
    console.log(`Bonding curve price: ${bondingPrice.price_usd || 'none'}`);

    // Build final metadata with priority chain - include pumpFun.price_usd as fallback
    const finalPrice = moralis.price.price_usd || dex.price_usd || bondingPrice.price_usd || pumpFun.price_usd;
    console.log(`Final price: ${finalPrice || 'none'} (sources: moralis=${moralis.price.price_usd}, dex=${dex.price_usd}, bonding=${bondingPrice.price_usd}, pumpfun=${pumpFun.price_usd})`);
    
    const metadata: TokenMetadata = {
      mint,
      name: moralis.meta.name || pumpFun.name || dex.name,
      symbol: moralis.meta.symbol || pumpFun.symbol || dex.symbol,
      description: moralis.meta.description || pumpFun.description,
      image_uri: moralis.meta.logo || pumpFun.image_uri || dex.image_uri,
      twitter: pumpFun.twitter,
      telegram: pumpFun.telegram,
      website: pumpFun.website,
      creator,
      price_usd: finalPrice,
      price_change_1h: dex.price_change_1h,
      price_change_24h: dex.price_change_24h,
      volume_24h: dex.volume_24h,
      liquidity_usd: dex.liquidity_usd,
      fdv: moralis.meta.fdv || dex.fdv || bondingPrice.fdv,
      market_cap:
        dex.market_cap ||
        pumpFun.market_cap ||
        bondingPrice.market_cap ||
        moralis.meta.fdv ||
        dex.fdv ||
        bondingPrice.fdv,
      txns_24h_buys: dex.txns_24h_buys,
      txns_24h_sells: dex.txns_24h_sells,
      pair_address: dex.pair_address,
      dex_id: dex.dex_id,
      creator_fees_sol: creatorFeesSol,
      creator_fees_usd: creatorFeesSol * solPrice,
    };

    console.log(`Result: ${metadata.name} | $${metadata.price_usd?.toFixed(8) || 'N/A'} | ${holders.length} holders`);

    return new Response(JSON.stringify({
      metadata, holders, trades,
      sources: {
        moralis: !!moralis.meta.name || !!moralis.price.price_usd,
        pumpfun: !!pumpFun.name,
        dexscreener: !!dex.price_usd,
        bonding_curve: !!bondingPrice.price_usd,
        holders: holders.length > 0,
        trades: trades.length > 0,
      },
    }), { status: 200, headers: { "Content-Type": "application/json", ...corsHeaders } });

  } catch (err) {
    console.error("Error:", err);
    return new Response(JSON.stringify({ error: "Internal error" }),
      { status: 500, headers: { "Content-Type": "application/json", ...corsHeaders } });
  }
};

serve(handler);
