import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.89.0";
import { ed25519 } from "https://esm.sh/@noble/curves@1.4.0/ed25519";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

// Multiple Helius API keys for parallel processing and cost optimization
const HELIUS_API_KEYS = [
  Deno.env.get("HELIUS_API_KEY") || "",
  Deno.env.get("HELIUS_API_KEY_2") || "",
  Deno.env.get("HELIUS_API_KEY_3") || "",
  Deno.env.get("HELIUS_API_KEY_4") || "",
  Deno.env.get("HELIUS_API_KEY_5") || "",
  Deno.env.get("HELIUS_API_KEY_6") || "",
].filter(k => k.length > 0);

let keyIndex = 0;
const getNextHeliusKey = (): string => {
  if (HELIUS_API_KEYS.length === 0) return "";
  const key = HELIUS_API_KEYS[keyIndex % HELIUS_API_KEYS.length];
  keyIndex++;
  return key;
};

const SOLANA_RPC = Deno.env.get("SOLANA_RPC_URL_MAINNET") || "https://api.mainnet-beta.solana.com";
const SUPABASE_URL = Deno.env.get("SUPABASE_URL") || "";
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";

const DEFAULT_MIN_THRESHOLD = 0.05;
const PARALLEL_WORKERS = Math.max(HELIUS_API_KEYS.length, 1); // Process holders in parallel based on # of keys

// Known LP/AMM addresses to exclude from scans
const EXCLUDED_LP_ADDRESSES = new Set([
  "5Q544fKrFoe6tsEbD7S8EmxGTJYAKtTVhAW5Q5pge4j1", // Raydium AMM
  "675kPX9MHTjS2zt1qfr1NYHuzeLXfQM9H24wFSUt1Mp8", // Raydium V4
  "CPMMoo8L3F4NbTegBCKVNunggL7H1ZpdTHKxQB5qKP1C", // Raydium CPMM
  "27haf8L6oxUeXrHrgEgsexjSY5hbVUWEmvv9Nyxg8vQv", // Raydium Router
  "CAMMCzo5YL8w4VFF8KVHrK22GGUsp5VTaW7grrKgrWqK", // Raydium CLMM
  "whirLbMiicVdio4qvUfM5KAg6Ct8VwpYzGff3uctyCc",  // Orca Whirlpool
  "9W959DqEETiGZocYWCQPaJ6sBmUzgfxXfqGeTEdp3aQP", // Orca Whirlpool Alt
  "SSwpkEEcbUqx4vtoEByFjSkhKdCT862DNVb52nZg1UZ",  // Saber
  "MERLuDFBMmsHnsBPZw2sDQZHvXFMwp8EdjudcU2HKky",  // Mercurial
]);

// Check if address is a known LP/AMM account we should exclude from scans
function isExcludedAddress(address: string): boolean {
  return EXCLUDED_LP_ADDRESSES.has(address);
}
const BASE58_ALPHABET = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";

function decodeBase58(encoded: string): Uint8Array {
  const result: number[] = [];
  for (const char of encoded) {
    let carry = BASE58_ALPHABET.indexOf(char);
    if (carry < 0) throw new Error("Invalid base58 character");
    for (let i = 0; i < result.length; i++) {
      carry += result[i] * 58;
      result[i] = carry & 0xff;
      carry >>= 8;
    }
    while (carry > 0) {
      result.push(carry & 0xff);
      carry >>= 8;
    }
  }
  for (const char of encoded) {
    if (char === "1") result.push(0);
    else break;
  }
  return new Uint8Array(result.reverse());
}

function isEd25519OnCurveAddress(address: string): boolean {
  try {
    const bytes = decodeBase58(address);
    if (bytes.length !== 32) return false;
    ed25519.ExtendedPoint.fromHex(bytes);
    return true;
  } catch {
    return false;
  }
}

function isProgramDerivedOrOffCurve(address: string): boolean {
  return !isEd25519OnCurveAddress(address);
}

console.log(`Initialized with ${HELIUS_API_KEYS.length} Helius API keys, ${PARALLEL_WORKERS} parallel workers`);

interface Transaction {
  signature: string;
  timestamp: number;
  type: "buy" | "sell";
  amount: number;
  wallet: string;
}

const getSupabase = () => createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);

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

// Get token creation timestamp from pump.fun or fallback methods
async function getTokenCreationTime(mint: string): Promise<number> {
  // Try pump.fun first - they have creation info
  try {
    const res = await fetch(`https://frontend-api.pump.fun/coins/${mint}`, {
      headers: { Accept: "application/json", "User-Agent": "Mozilla/5.0" },
    });
    if (res.ok) {
      const data = await res.json();
      if (data?.created_timestamp) {
        const ts = data.created_timestamp;
        console.log(`Token creation time from pump.fun: ${new Date(ts).toISOString()}`);
        return ts;
      }
    }
  } catch {}

  // Fallback: assume token was created in the last 30 days (conservative)
  const fallback = Date.now() - 30 * 24 * 60 * 60 * 1000;
  console.log(`Using fallback creation time: ${new Date(fallback).toISOString()}`);
  return fallback;
}

// For pump.fun tokens, detect bonding curve addresses so we can exclude them even if not top holder.
async function getPumpFunExcludedAddresses(mint: string): Promise<Set<string>> {
  const excluded = new Set<string>();

  try {
    const res = await fetch(`https://frontend-api.pump.fun/coins/${mint}`, {
      headers: { Accept: "application/json", "User-Agent": "Mozilla/5.0" },
    });

    if (!res.ok) return excluded;
    const data = await res.json().catch(() => null);

    const candidates = [
      data?.bonding_curve,
      data?.bonding_curve_key,
      data?.bondingCurve,
      data?.bondingCurveKey,
      data?.associated_bonding_curve,
      data?.associatedBondingCurve,
      data?.associated_bonding_curve_key,
      data?.associatedBondingCurveKey,
    ];

    for (const c of candidates) {
      if (typeof c === "string" && c.length > 20) excluded.add(c);
    }
  } catch {
    // ignore
  }

  return excluded;
}

// Fetch ALL holders via Helius DAS getTokenAccounts (paginated)
async function fetchAllHoldersHelius(
  mint: string,
  opts?: { limit?: number; maxPages?: number }
): Promise<{ address: string; balance: number; percentage: number }[]> {
  if (HELIUS_API_KEYS.length === 0) {
    console.log("No Helius API keys configured, falling back to RPC");
    return [];
  }

  const apiKey = getNextHeliusKey();
  const HELIUS_RPC_URL = `https://mainnet.helius-rpc.com/?api-key=${apiKey}`;

  const heliusRpc = async <T>(method: string, params: unknown): Promise<T | null> => {
    try {
      const res = await fetch(HELIUS_RPC_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", id: "scan", method, params }),
      });
      const json = await res.json().catch(() => null);
      return (!res.ok || json?.error) ? null : (json.result as T);
    } catch {
      return null;
    }
  };

  const limit = Math.min(Math.max(opts?.limit ?? 1000, 1), 1000);
  const maxPages = Math.max(opts?.maxPages ?? 200, 1);

  const supplyRes = await solanaRpc<{ value?: { amount?: string; decimals?: number } }>("getTokenSupply", [mint]);
  const decimals = supplyRes?.value?.decimals ?? 6;
  const supplyRaw = Number(supplyRes?.value?.amount ?? 0);

  console.log(`Fetching holders from Helius (limit=${limit}, maxPages=${maxPages})...`);

  const ownerRawMap = new Map<string, number>();
  let page = 1;
  let pagesFetched = 0;

  while (page <= maxPages) {
    const result = await heliusRpc<{ token_accounts?: Array<{ owner: string; amount: number }> }>(
      "getTokenAccounts",
      { page, limit, mint, displayOptions: {} }
    );

    const accounts = result?.token_accounts ?? [];
    if (accounts.length === 0) break;

    for (const acc of accounts) {
      if (!acc?.owner) continue;
      ownerRawMap.set(acc.owner, (ownerRawMap.get(acc.owner) ?? 0) + (acc.amount ?? 0));
    }

    pagesFetched++;
    page++;
  }

  const totalRaw = supplyRaw > 0 ? supplyRaw : Array.from(ownerRawMap.values()).reduce((s, v) => s + v, 0);

  const holders = Array.from(ownerRawMap.entries())
    .map(([address, raw]) => {
      const balance = raw / Math.pow(10, decimals);
      const percentage = totalRaw > 0 ? (raw / totalRaw) * 100 : 0;
      return { address, balance, percentage };
    })
    .sort((a, b) => b.balance - a.balance);

  console.log(`Helius: ${holders.length} holders (${pagesFetched} pages)`);
  return holders;
}

// Fallback: RPC holder fetch
async function fetchHoldersRPC(mint: string): Promise<{ address: string; balance: number; percentage: number }[]> {
  console.log("Using Solana RPC fallback (limited to top 20)");

  const result = await solanaRpc<{ value: any[] }>("getTokenLargestAccounts", [mint]);
  if (!result?.value) return [];

  const total = result.value.reduce((s: number, a: any) => s + parseFloat(a.uiAmount || "0"), 0);

  const resolved: { address: string; balance: number; percentage: number }[] = [];
  for (const acc of result.value.slice(0, 20)) {
    const info = await solanaRpc<{ value: any }>("getAccountInfo", [acc.address, { encoding: "jsonParsed" }]);
    resolved.push({
      address: info?.value?.data?.parsed?.info?.owner || acc.address,
      balance: parseFloat(acc.amount || "0") / 1e6,
      percentage: total > 0 ? (parseFloat(acc.uiAmount || "0") / total) * 100 : 0,
    });
  }

  return resolved;
}

async function fetchHolders(
  mint: string
): Promise<{ holders: { address: string; balance: number; percentage: number }[]; source: "helius" | "rpc_fallback" }> {
  const heliusHolders = await fetchAllHoldersHelius(mint);
  if (heliusHolders.length > 0) return { holders: heliusHolders, source: "helius" };

  const rpcHolders = await fetchHoldersRPC(mint);
  return { holders: rpcHolders, source: "rpc_fallback" };
}

// Optimized: Fetch transactions only from token creation time onwards
// Uses rotating API keys for parallel processing
async function fetchTransactionsForWallet(
  mint: string,
  wallet: string,
  tokenCreationTime: number
): Promise<Transaction[]> {
  if (HELIUS_API_KEYS.length === 0) return [];

  const apiKey = getNextHeliusKey();
  const url = new URL(`https://api.helius.xyz/v0/addresses/${wallet}/transactions`);
  url.searchParams.set("api-key", apiKey);
  url.searchParams.set("limit", "100");

  let txs: any[] | null = null;

  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      const r = await fetch(url.toString());
      if (r.status === 429) {
        const delay = Math.min(3000, 400 * Math.pow(2, attempt)) + Math.floor(Math.random() * 200);
        await new Promise((resolve) => setTimeout(resolve, delay));
        continue;
      }
      if (!r.ok) break;

      const json = await r.json().catch(() => null);
      if (Array.isArray(json)) txs = json;
      break;
    } catch {
      const delay = Math.min(2000, 300 * Math.pow(2, attempt));
      await new Promise((resolve) => setTimeout(resolve, delay));
    }
  }

  if (!txs) return [];

  const relevant: Transaction[] = [];
  const creationTimeSec = Math.floor(tokenCreationTime / 1000);

  for (const tx of txs) {
    // Skip transactions before token creation
    if (tx.timestamp && tx.timestamp < creationTimeSec) continue;

    for (const t of tx?.tokenTransfers || []) {
      if (t?.mint !== mint) continue;
      const isBuy = t.toUserAccount === wallet;
      if (!isBuy && t.fromUserAccount !== wallet) continue;
      relevant.push({
        signature: tx.signature || "",
        timestamp: tx.timestamp ? tx.timestamp * 1000 : Date.now(),
        type: isBuy ? "buy" : "sell",
        amount: t.tokenAmount || 0,
        wallet,
      });
    }
  }

  return relevant;
}

function calculateMetrics(txs: Transaction[], balance: number) {
  if (!txs.length) {
    return {
      buy_count: 0,
      sell_count: 0,
      total_bought: 0,
      total_sold: 0,
      days_held: 0,
      days_since_last_sell: 9999,
      first_buy_at: null,
      last_buy_at: null,
      last_sell_at: null,
      holding_since: null,
      last_full_exit_at: null,
      last_activity_at: null,
    };
  }

  const sorted = [...txs].sort((a, b) => a.timestamp - b.timestamp);
  const buys = sorted.filter((t) => t.type === "buy");
  const sells = sorted.filter((t) => t.type === "sell");

  let holdingSince: number | undefined;
  let lastFullExitAt: string | undefined;

  if (!sells.length && buys.length) {
    holdingSince = buys[0].timestamp;
  } else if (sells.length) {
    let running = 0;
    let lastExit: number | undefined;
    for (const tx of sorted) {
      if (tx.type === "buy") {
        running += tx.amount;
        if (running > 0 && lastExit) {
          holdingSince = tx.timestamp;
          lastExit = undefined;
        }
      } else {
        running -= tx.amount;
        if (running <= 0) {
          lastExit = tx.timestamp;
          lastFullExitAt = new Date(tx.timestamp).toISOString();
          running = 0;
        }
      }
    }
    if (!holdingSince && buys.length) holdingSince = buys[buys.length - 1].timestamp;
  }

  const lastSellTs = sells.length ? sells[sells.length - 1].timestamp : null;
  const daysSinceLastSell = lastSellTs ? Math.floor((Date.now() - lastSellTs) / 86400000) : 9999;
  const lastActivityTs = Math.max(...sorted.map((t) => t.timestamp));

  return {
    first_buy_at: buys[0] ? new Date(buys[0].timestamp).toISOString() : null,
    last_buy_at: buys.length ? new Date(buys[buys.length - 1].timestamp).toISOString() : null,
    last_sell_at: lastSellTs ? new Date(lastSellTs).toISOString() : null,
    total_bought: buys.reduce((s, t) => s + t.amount, 0),
    total_sold: sells.reduce((s, t) => s + t.amount, 0),
    buy_count: buys.length,
    sell_count: sells.length,
    days_held: holdingSince ? Math.floor((Date.now() - holdingSince) / 86400000) : 0,
    days_since_last_sell: daysSinceLastSell,
    holding_since: holdingSince ? new Date(holdingSince).toISOString() : null,
    last_full_exit_at: lastFullExitAt || null,
    last_activity_at: new Date(lastActivityTs).toISOString(),
  };
}

// ========== ACTION: START ==========
async function handleStart(body: { 
  mint: string; 
  token_id?: string; 
  min_percentage?: number;
  config?: {
    decay_period_days?: number;
    loyalty_min_hold_days?: number;
    reentry_cooldown_hours?: number;
  };
}) {
  const { mint, token_id, min_percentage, config } = body;
  const threshold = min_percentage ?? DEFAULT_MIN_THRESHOLD;
  const supabase = getSupabase();

  console.log(`\n========== START SCAN: ${mint} (threshold: ${threshold}%) ==========`);
  if (config) {
    console.log(`Config: decay_period=${config.decay_period_days}d, loyalty_min=${config.loyalty_min_hold_days}d, reentry_cooldown=${config.reentry_cooldown_hours}h`);
  }

  // Get token creation time FIRST (this optimizes all subsequent tx fetches)
  const tokenCreationTime = await getTokenCreationTime(mint);
  console.log(`Token creation: ${new Date(tokenCreationTime).toISOString()}`);

  // Fetch all holders
  const { holders: rawHolders, source } = await fetchHolders(mint);
  console.log(`Found ${rawHolders.length} total holders (source: ${source})`);

  // Detect pump.fun bonding curve related addresses (so we can exclude them even if not top holder)
  const pumpExcluded = await getPumpFunExcludedAddresses(mint);
  if (pumpExcluded.size > 0) {
    const preview = Array.from(pumpExcluded)
      .slice(0, 4)
      .map((a) => `${a.slice(0, 8)}...`)
      .join(", ");
    console.log(`Pump.fun excluded addresses detected: ${preview}${pumpExcluded.size > 4 ? "…" : ""}`);
  }

  // Filter to significant holders AND exclude known LPs + pump.fun bonding curve addresses + any off-curve (PDA/authority/vault) holders
  const significant = rawHolders.filter((h) => {
    // Must meet minimum threshold
    if (h.percentage < threshold) return false;

    // Exclude any off-curve addresses (LP vault/authority PDAs are almost always off-curve)
    if (isProgramDerivedOrOffCurve(h.address)) {
      console.log(`Excluding off-curve/PDA holder: ${h.address.slice(0, 8)}... (${h.percentage.toFixed(2)}%)`);
      return false;
    }

    // Exclude known LP addresses
    if (isExcludedAddress(h.address)) {
      console.log(`Excluding known LP/AMM address: ${h.address.slice(0, 8)}... (${h.percentage.toFixed(2)}%)`);
      return false;
    }

    // Exclude pump.fun bonding curve addresses
    if (pumpExcluded.has(h.address)) {
      console.log(`Excluding pump.fun curve address: ${h.address.slice(0, 8)}... (${h.percentage.toFixed(2)}%)`);
      return false;
    }

    return true;
  });
  console.log(`Filtered to ${significant.length} significant holders (>= ${threshold}%, excluding LP/curve/off-curve PDAs)`);
  // Create scan record with token creation time
  const { data: scan, error: scanErr } = await supabase
    .from("holder_scans")
    .insert({
      mint,
      token_id: token_id || null,
      min_percentage_threshold: threshold,
      status: "running",
      total_holders: rawHolders.length,
      significant_holders: significant.length,
      processed_holders: 0,
      error_holders: 0,
    })
    .select()
    .single();

  if (scanErr || !scan) {
    console.error("Failed to create scan record:", scanErr);
    throw new Error("Failed to create scan record");
  }

  console.log(`Created scan: ${scan.id}`);

  // Insert all significant holders as pending
  const holderRows = significant.map((h) => ({
    scan_id: scan.id,
    wallet_address: h.address,
    balance: h.balance,
    percentage: h.percentage,
    processed: false,
  }));

  for (let i = 0; i < holderRows.length; i += 100) {
    const chunk = holderRows.slice(i, i + 100);
    await supabase.from("holder_scan_holders").insert(chunk);
  }

  console.log(`Inserted ${holderRows.length} pending holders`);

  return {
    success: true,
    scan_id: scan.id,
    total_holders: rawHolders.length,
    significant_holders: significant.length,
    data_source: source,
    token_creation_time: tokenCreationTime,
    config: config || null,
  };
}

// ========== ACTION: PROCESS ==========
async function handleProcess(body: { scan_id: string; batch_size?: number; mint: string; token_creation_time?: number }) {
  const { scan_id, batch_size = 10, mint, token_creation_time } = body;
  const supabase = getSupabase();

  // Get token creation time if not provided
  const creationTime = token_creation_time || (await getTokenCreationTime(mint));

  // Get scan status
  const { data: scan, error: scanErr } = await supabase
    .from("holder_scans")
    .select("*")
    .eq("id", scan_id)
    .single();

  if (scanErr || !scan) {
    throw new Error("Scan not found");
  }

  if (scan.status === "completed" || scan.status === "failed") {
    return { success: true, done: true, processed: scan.processed_holders, total: scan.significant_holders };
  }

  // Get next batch of unprocessed holders
  const { data: pending, error: pendingErr } = await supabase
    .from("holder_scan_holders")
    .select("*")
    .eq("scan_id", scan_id)
    .eq("processed", false)
    .order("percentage", { ascending: false })
    .limit(batch_size);

  if (pendingErr) {
    throw new Error("Failed to fetch pending holders");
  }

  if (!pending || pending.length === 0) {
    await supabase.from("holder_scans").update({ status: "completed" }).eq("id", scan_id);
    return { success: true, done: true, processed: scan.processed_holders, total: scan.significant_holders };
  }

  console.log(`Processing ${pending.length} holders with ${PARALLEL_WORKERS} parallel workers`);

  let processedCount = 0;
  let errorCount = 0;

  // Process holders in parallel using multiple API keys
  const processHolder = async (holder: any) => {
    try {
      const txs = await fetchTransactionsForWallet(mint, holder.wallet_address, creationTime);
      const metrics = calculateMetrics(txs, holder.balance);

      await supabase
        .from("holder_scan_holders")
        .update({ ...metrics, processed: true, error: null })
        .eq("id", holder.id);

      return { success: true, wallet: holder.wallet_address.slice(0, 6) };
    } catch (err) {
      await supabase
        .from("holder_scan_holders")
        .update({ processed: true, error: String(err) })
        .eq("id", holder.id);
      return { success: false, wallet: holder.wallet_address.slice(0, 6) };
    }
  };

  // Process ALL pending holders in parallel at once (each uses different API key via rotation)
  const results = await Promise.all(pending.map(processHolder));
  
  for (const r of results) {
    if (r.success) processedCount++;
    else errorCount++;
  }
  
  console.log(`Processed ${processedCount} ok, ${errorCount} errors`);

  const newProcessed = scan.processed_holders + processedCount + errorCount;
  const allDone = newProcessed >= scan.significant_holders;

  await supabase
    .from("holder_scans")
    .update({
      processed_holders: newProcessed,
      error_holders: scan.error_holders + errorCount,
      status: allDone ? "completed" : "running",
    })
    .eq("id", scan_id);

  console.log(`Batch: ${processedCount} ok, ${errorCount} err. Total: ${newProcessed}/${scan.significant_holders}`);

  return {
    success: true,
    done: allDone,
    processed: newProcessed,
    total: scan.significant_holders,
    batch_processed: processedCount,
    batch_errors: errorCount,
  };
}

// ========== ACTION: STATUS ==========
async function handleStatus(body: { 
  scan_id: string;
  config?: {
    decay_period_days?: number;
    loyalty_min_hold_days?: number;
    reentry_cooldown_hours?: number;
  };
}) {
  const { scan_id, config } = body;
  const supabase = getSupabase();

  const { data: scan, error: scanErr } = await supabase
    .from("holder_scans")
    .select("*")
    .eq("id", scan_id)
    .single();

  if (scanErr || !scan) {
    throw new Error("Scan not found");
  }

  const { data: holders } = await supabase
    .from("holder_scan_holders")
    .select("*")
    .eq("scan_id", scan_id)
    .order("percentage", { ascending: false });

  // LP/bonding curve addresses are already excluded during the "start" phase
  // No need to re-filter here - all holders in this table are already valid
  const processed = holders?.filter((h) => h.processed && !h.error) || [];
  
  // Use config values from request, or defaults
  const decayPeriodDays = config?.decay_period_days ?? 7;
  const loyaltyMinDays = config?.loyalty_min_hold_days ?? 7;
  const reentryHours = config?.reentry_cooldown_hours ?? 24;
  const cooldownMs = reentryHours * 3600000;

  console.log(`Calculating eligibility with: decay=${decayPeriodDays}d, loyalty=${loyaltyMinDays}d, reentry=${reentryHours}h`);

  const eligibleDecay = processed.filter((h) => {
    return h.days_held >= decayPeriodDays && (h.days_since_last_sell ?? 9999) >= decayPeriodDays;
  });

  // Loyalty: holders with days_held >= loyaltyMinDays AND zero sells (days_since_last_sell is very high or sell_count is 0)
  const eligibleLoyalty = processed.filter((h) => {
    const hasNoSells = h.sell_count === 0 || (h.days_since_last_sell ?? 9999) >= loyaltyMinDays;
    return h.days_held >= loyaltyMinDays && hasNoSells;
  });

  const ineligibleReentry = processed.filter((h) => {
    if (!h.last_full_exit_at) return false;
    const exit = new Date(h.last_full_exit_at).getTime();
    const lastBuy = h.last_buy_at ? new Date(h.last_buy_at).getTime() : 0;
    return lastBuy - exit < cooldownMs;
  });

  const diamondHands = processed.filter((h) => h.sell_count === 0 && h.buy_count > 0);

  // Build debug info - LP addresses are already excluded in "start" phase
  const debug = (holders || []).map((h) => {
    return {
      wallet: h.wallet_address,
      balance: h.balance,
      percentage: h.percentage,
      days_held: h.days_held,
      days_since_last_sell: h.days_since_last_sell,
      buy_count: h.buy_count,
      sell_count: h.sell_count,
      first_buy_at: h.first_buy_at,
      last_sell_at: h.last_sell_at,
      processed: h.processed,
      error: h.error,
      eligible_decay: eligibleDecay.some((e) => e.id === h.id),
      eligible_loyalty: eligibleLoyalty.some((e) => e.id === h.id),
      is_diamond: diamondHands.some((e) => e.id === h.id),
      reentry_penalty: ineligibleReentry.some((e) => e.id === h.id),
    };
  });

  return {
    success: true,
    scan: {
      id: scan.id,
      status: scan.status,
      mint: scan.mint,
      total_holders: scan.total_holders,
      significant_holders: scan.significant_holders,
      processed_holders: scan.processed_holders,
      error_holders: scan.error_holders,
    },
    eligibility: {
      total_holders: scan.total_holders,
      active_holders: processed.length,
      eligible_reflections: processed.length,
      eligible_decay_reflections: eligibleDecay.length,
      eligible_loyalty: eligibleLoyalty.length,
      ineligible_reentry_penalty: ineligibleReentry.length,
      diamond_hands: diamondHands.length,
      avg_days_held: processed.length
        ? Math.round((processed.reduce((s, h) => s + (h.days_held || 0), 0) / processed.length) * 10) / 10
        : 0,
      debug,
    },
    holders: holders || [],
    config_applied: {
      decay_period_days: decayPeriodDays,
      loyalty_min_hold_days: loyaltyMinDays,
      reentry_cooldown_hours: reentryHours,
    },
  };
}

// ========== MAIN HANDLER ==========
const handler = async (req: Request): Promise<Response> => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  try {
    const body = await req.json().catch(() => ({}));
    const action = body.action || "legacy";

    console.log(`\n[scan-token-holders] Action: ${action}`);

    let result: any;

    switch (action) {
      case "start":
        result = await handleStart(body);
        break;
      case "process":
        result = await handleProcess(body);
        break;
      case "status":
        result = await handleStatus(body);
        break;
      default:
        return new Response(
          JSON.stringify({ error: "Use action: start/process/status" }),
          { status: 400, headers: { "Content-Type": "application/json", ...corsHeaders } }
        );
    }

    return new Response(JSON.stringify(result), {
      status: 200,
      headers: { "Content-Type": "application/json", ...corsHeaders },
    });
  } catch (err) {
    console.error("Error:", err);
    return new Response(JSON.stringify({ error: "Internal error", details: String(err) }), {
      status: 500,
      headers: { "Content-Type": "application/json", ...corsHeaders },
    });
  }
};

serve(handler);
