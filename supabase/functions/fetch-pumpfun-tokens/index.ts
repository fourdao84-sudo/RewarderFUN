import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import bs58 from "https://esm.sh/bs58@6.0.0";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

const PUMP_FUN_PROGRAM = "6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P";
const PUMP_CREATE_DISCRIMINATOR = [24, 30, 200, 40, 5, 28, 7, 119];

type NetworkType = "devnet" | "mainnet-beta";

interface PumpFunToken {
  mint: string;
  name: string;
  symbol: string;
  description?: string;
  image_uri?: string;
  creator: string;
  created_timestamp: number;
}

interface DebugInfo {
  rpcUrl: string;
  signatures: number;
  transactions: number;
  nullTx: number;
  failedTx: number;
  notSignerTx: number;
  signerTxs: number;
  pumpTxs: number;
  mints: string[];
  rpcErrors: string[];
  batchRetries: number;
}

const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));

const getRpcUrl = (network: NetworkType) => {
  const key = network === "devnet" ? "SOLANA_RPC_URL_DEVNET" : "SOLANA_RPC_URL_MAINNET";
  return Deno.env.get(key)?.trim() || (network === "devnet" ? "https://api.devnet.solana.com" : "https://api.mainnet-beta.solana.com");
};

// RPC call with retry and exponential backoff
async function rpcCall<T>(url: string, method: string, params: unknown[], retries = 5): Promise<T> {
  let lastError: Error | null = null;
  
  for (let i = 0; i < retries; i++) {
    if (i > 0) {
      const delay = Math.min(1000 * Math.pow(2, i) + Math.random() * 500, 10000);
      console.log(`[rpcCall] Retry ${i}/${retries} for ${method}, waiting ${Math.round(delay)}ms`);
      await sleep(delay);
    }
    
    try {
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
      });
      
      if (res.status === 429) {
        console.log(`[rpcCall] 429 rate limit for ${method}`);
        lastError = new Error("Rate limited (429)");
        continue;
      }
      
      const json = await res.json().catch(() => null);
      
      if (json?.error?.code === 429) {
        console.log(`[rpcCall] JSON 429 error for ${method}`);
        lastError = new Error("Rate limited (JSON 429)");
        continue;
      }
      
      if (json?.error) {
        console.log(`[rpcCall] RPC error for ${method}:`, json.error);
        lastError = new Error(json.error.message || "RPC error");
        continue;
      }
      
      return json.result as T;
    } catch (err: any) {
      console.log(`[rpcCall] Fetch error for ${method}:`, err?.message);
      lastError = err;
    }
  }
  
  throw lastError || new Error("RPC failed after retries");
}

// Robust batch RPC with retry per failed items
async function rpcBatchWithRetry<T>(
  url: string, 
  calls: { signature: string; method: string; params: unknown[] }[],
  debug: DebugInfo
): Promise<Map<string, T | null>> {
  const results = new Map<string, T | null>();
  let pending = [...calls];
  let batchSize = 5;
  let attempt = 0;
  const maxAttempts = 4;
  
  while (pending.length > 0 && attempt < maxAttempts) {
    attempt++;
    const nextPending: typeof calls = [];
    
    // Process in chunks
    for (let i = 0; i < pending.length; i += batchSize) {
      const chunk = pending.slice(i, i + batchSize);
      const batchCalls = chunk.map((c, j) => ({
        jsonrpc: "2.0",
        id: j,
        method: c.method,
        params: c.params,
      }));
      
      try {
        const res = await fetch(url, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(batchCalls),
        });
        
        if (res.status === 429) {
          console.log(`[batch] 429 on chunk, reducing batch size and retrying`);
          debug.batchRetries++;
          debug.rpcErrors.push(`429 on batch attempt ${attempt}`);
          batchSize = Math.max(1, Math.floor(batchSize / 2));
          nextPending.push(...chunk);
          await sleep(2000 * attempt);
          continue;
        }
        
        if (!res.ok) {
          console.log(`[batch] HTTP ${res.status} on chunk`);
          debug.rpcErrors.push(`HTTP ${res.status}`);
          nextPending.push(...chunk);
          await sleep(1000 * attempt);
          continue;
        }
        
        const json = await res.json().catch(() => null);
        
        if (!Array.isArray(json)) {
          console.log(`[batch] Invalid response format`);
          debug.rpcErrors.push(`Invalid batch response`);
          nextPending.push(...chunk);
          continue;
        }
        
        // Process results
        const byId = new Map(json.map((item: any) => [item?.id, item]));
        
        for (let j = 0; j < chunk.length; j++) {
          const call = chunk[j];
          const item = byId.get(j);
          
          if (item?.error?.code === 429) {
            debug.batchRetries++;
            nextPending.push(call);
          } else if (item?.result !== undefined) {
            results.set(call.signature, item.result);
          } else if (item?.error) {
            console.log(`[batch] Item error for ${call.signature.slice(0, 8)}:`, item.error);
            results.set(call.signature, null);
          } else {
            // Null result - could be missing tx, add to results as null
            results.set(call.signature, null);
          }
        }
        
        // Throttle between chunks
        if (i + batchSize < pending.length) {
          await sleep(150);
        }
        
      } catch (err: any) {
        console.log(`[batch] Fetch error:`, err?.message);
        debug.rpcErrors.push(`Fetch: ${err?.message}`);
        nextPending.push(...chunk);
      }
    }
    
    pending = nextPending;
    
    if (pending.length > 0) {
      console.log(`[batch] ${pending.length} items pending for retry, attempt ${attempt + 1}`);
      await sleep(1500 * attempt);
    }
  }
  
  // Any remaining pending items get null
  for (const call of pending) {
    results.set(call.signature, null);
    debug.rpcErrors.push(`Failed after retries: ${call.signature.slice(0, 8)}`);
  }
  
  return results;
}

// Helper functions
const base64ToBytes = (s: string): Uint8Array | null => {
  try {
    const bin = atob(s);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  } catch { return null; }
};

const getIxDataBytes = (ix: any): Uint8Array | null => {
  const data = ix?.data;
  if (Array.isArray(data) && typeof data[0] === "string") {
    return data[1] === "base64" ? base64ToBytes(data[0]) : bs58.decode(data[0]);
  }
  if (typeof data === "string") {
    try { return bs58.decode(data); } catch { return base64ToBytes(data); }
  }
  return null;
};

// Normalize pubkey to string
const normalizePubkey = (k: any): string | null => {
  if (!k) return null;
  if (typeof k === "string") return k;
  if (typeof k === "object") {
    if (typeof k.pubkey === "string") return k.pubkey;
    if (typeof k.pubkey?.toString === "function") return k.pubkey.toString();
    if (typeof k.toString === "function" && k.toString() !== "[object Object]") return k.toString();
  }
  return null;
};

const getAccountKeys = (tx: any): string[] => {
  const msg = tx?.transaction?.message;
  const keys = msg?.accountKeys || msg?.staticAccountKeys || [];
  const out: string[] = [];
  
  for (const k of keys) {
    const pk = normalizePubkey(k);
    if (pk) out.push(pk);
  }
  
  const loaded = tx?.meta?.loadedAddresses;
  if (loaded?.writable) {
    for (const k of loaded.writable) {
      const pk = normalizePubkey(k);
      if (pk) out.push(pk);
    }
  }
  if (loaded?.readonly) {
    for (const k of loaded.readonly) {
      const pk = normalizePubkey(k);
      if (pk) out.push(pk);
    }
  }
  
  return out;
};

const resolveIxAccounts = (tx: any, ix: any): string[] => {
  const keys = getAccountKeys(tx);
  const accounts: string[] = [];
  
  for (const a of ix?.accounts || []) {
    if (typeof a === "number") {
      if (keys[a]) accounts.push(keys[a]);
    } else {
      const pk = normalizePubkey(a);
      if (pk) accounts.push(pk);
    }
  }
  
  return accounts;
};

const resolveProgramId = (tx: any, ix: any): string | null => {
  const direct = normalizePubkey(ix?.programId);
  if (direct) return direct;
  
  if (typeof ix?.programIdIndex === "number") {
    return getAccountKeys(tx)[ix.programIdIndex] || null;
  }
  
  return null;
};

const isPumpCreate = (tx: any, ix: any): boolean => {
  const programId = resolveProgramId(tx, ix);
  if (programId !== PUMP_FUN_PROGRAM) return false;
  
  const bytes = getIxDataBytes(ix);
  if (!bytes || bytes.length < 8) return false;
  
  for (let i = 0; i < 8; i++) {
    if (bytes[i] !== PUMP_CREATE_DISCRIMINATOR[i]) return false;
  }
  
  return true;
};

const extractInstructions = (tx: any): any[] => {
  const out: any[] = [];
  
  const msgIxs = tx?.transaction?.message?.instructions;
  if (Array.isArray(msgIxs)) out.push(...msgIxs);
  
  const innerIxs = tx?.meta?.innerInstructions;
  if (Array.isArray(innerIxs)) {
    for (const group of innerIxs) {
      if (Array.isArray(group?.instructions)) {
        out.push(...group.instructions);
      }
    }
  }
  
  return out;
};

const extractMints = (tx: any): string[] => {
  const mints: string[] = [];
  
  for (const ix of extractInstructions(tx)) {
    if (isPumpCreate(tx, ix)) {
      const accounts = resolveIxAccounts(tx, ix);
      // First account is the mint
      if (accounts[0] && accounts[0].length > 20) {
        mints.push(accounts[0]);
      }
    }
  }
  
  return mints;
};

const isWalletSigner = (tx: any, wallet: string): boolean => {
  const msg = tx?.transaction?.message;
  if (!msg) return false;
  
  const keys = msg.accountKeys || msg.staticAccountKeys || [];
  
  // Method 1: Check signer flag in parsed accounts
  for (const k of keys) {
    const pk = normalizePubkey(k);
    if (pk === wallet && k?.signer === true) {
      return true;
    }
  }
  
  // Method 2: Check header numRequiredSignatures
  const numRequired = msg.header?.numRequiredSignatures;
  if (typeof numRequired === "number" && numRequired > 0) {
    for (let i = 0; i < Math.min(numRequired, keys.length); i++) {
      const pk = normalizePubkey(keys[i]);
      if (pk === wallet) {
        return true;
      }
    }
  }
  
  // Method 3: Check signatures array
  const sigs = tx?.transaction?.signatures;
  if (Array.isArray(sigs) && sigs.length > 0) {
    // First signer is usually fee payer
    for (let i = 0; i < Math.min(sigs.length, keys.length); i++) {
      if (sigs[i] && normalizePubkey(keys[i]) === wallet) {
        return true;
      }
    }
  }
  
  return false;
};

// Fetch pump.fun metadata
async function fetchTokenMetadata(mint: string): Promise<Partial<PumpFunToken> | null> {
  try {
    const res = await fetch(`https://frontend-api.pump.fun/coins/${mint}`, { 
      headers: { Accept: "application/json" } 
    });
    if (!res.ok) return null;
    const d = await res.json();
    return { 
      name: d.name, 
      symbol: d.symbol, 
      description: d.description, 
      image_uri: d.image_uri, 
      creator: d.creator, 
      created_timestamp: d.created_timestamp 
    };
  } catch { return null; }
}

// Main discovery function
async function discoverTokens(wallet: string, network: NetworkType, maxSigs = 5000) {
  const rpcUrl = getRpcUrl(network);
  console.log(`[discover] Starting for wallet: ${wallet}`);
  console.log(`[discover] Network: ${network}, RPC: ${rpcUrl}`);
  
  const tokens = new Map<string, PumpFunToken>();
  const debug: DebugInfo = { 
    rpcUrl, 
    signatures: 0, 
    transactions: 0, 
    nullTx: 0,
    failedTx: 0,
    notSignerTx: 0,
    signerTxs: 0, 
    pumpTxs: 0, 
    mints: [], 
    rpcErrors: [],
    batchRetries: 0,
  };
  
  let before: string | undefined;
  let pageCount = 0;
  
  while (debug.signatures < maxSigs && tokens.size < 50) {
    pageCount++;
    console.log(`[discover] Page ${pageCount}: fetching signatures ${before ? `before ${before.slice(0, 12)}...` : '(first page)'}`);
    
    let sigs: { signature: string }[];
    try {
      sigs = await rpcCall(rpcUrl, "getSignaturesForAddress", [
        wallet, 
        { 
          limit: Math.min(1000, maxSigs - debug.signatures), 
          ...(before ? { before } : {}) 
        }
      ]);
    } catch (err: any) {
      console.error(`[discover] Failed to fetch signatures:`, err?.message);
      debug.rpcErrors.push(`getSignatures: ${err?.message}`);
      break;
    }
    
    if (!Array.isArray(sigs) || sigs.length === 0) {
      console.log(`[discover] No more signatures`);
      break;
    }
    
    console.log(`[discover] Got ${sigs.length} signatures`);
    debug.signatures += sigs.length;
    before = sigs[sigs.length - 1]?.signature;
    
    // Prepare batch calls
    const calls = sigs.map(s => ({
      signature: s.signature,
      method: "getTransaction",
      params: [s.signature, { encoding: "jsonParsed", maxSupportedTransactionVersion: 0, commitment: "confirmed" }],
    }));
    
    // Fetch all transactions with robust retry
    console.log(`[discover] Fetching ${calls.length} transactions...`);
    const txResults = await rpcBatchWithRetry<any>(rpcUrl, calls, debug);
    debug.transactions += calls.length;
    
    // Process results
    for (const [sig, tx] of txResults) {
      if (!tx) {
        debug.nullTx++;
        continue;
      }
      
      if (tx?.meta?.err) {
        debug.failedTx++;
        continue;
      }
      
      const isSigner = isWalletSigner(tx, wallet);
      if (!isSigner) {
        debug.notSignerTx++;
        continue;
      }
      
      debug.signerTxs++;
      
      const mints = extractMints(tx);
      if (mints.length === 0) continue;
      
      debug.pumpTxs++;
      console.log(`[discover] FOUND! TX ${sig.slice(0, 12)}... has ${mints.length} mint(s): ${mints.join(', ')}`);
      
      const createdTs = typeof tx.blockTime === "number" ? tx.blockTime * 1000 : Date.now();
      
      for (const mint of mints) {
        if (tokens.has(mint)) continue;
        debug.mints.push(mint);
        tokens.set(mint, {
          mint, 
          name: `Pump ${mint.slice(0, 6)}...`, 
          symbol: "PUMP",
          creator: wallet, 
          created_timestamp: createdTs,
        });
      }
      
      if (tokens.size >= 50) break;
    }
    
    console.log(`[discover] Page ${pageCount} done: ${tokens.size} tokens found so far`);
    
    if (tokens.size >= 50) break;
    
    // Throttle between pages
    await sleep(200);
  }
  
  // Fetch metadata in parallel
  if (tokens.size > 0) {
    console.log(`[discover] Fetching metadata for ${tokens.size} tokens...`);
    const mints = Array.from(tokens.keys());
    const metadata = await Promise.all(mints.map(fetchTokenMetadata));
    
    mints.forEach((mint, i) => {
      if (metadata[i]) {
        const t = tokens.get(mint)!;
        Object.assign(t, metadata[i]);
      }
    });
  }
  
  console.log(`[discover] COMPLETE: ${tokens.size} tokens found`);
  console.log(`[discover] Stats: ${debug.signatures} sigs, ${debug.transactions} txs, ${debug.nullTx} null, ${debug.failedTx} failed, ${debug.notSignerTx} not-signer, ${debug.signerTxs} signer, ${debug.pumpTxs} pump`);
  
  return {
    tokens: Array.from(tokens.values()).sort((a, b) => b.created_timestamp - a.created_timestamp),
    debug,
  };
}

// Debug single transaction
async function debugTransaction(wallet: string, signature: string, network: NetworkType) {
  const rpcUrl = getRpcUrl(network);
  console.log(`[debug] Analyzing TX ${signature} for wallet ${wallet}`);
  
  let tx: any;
  try {
    tx = await rpcCall<any>(rpcUrl, "getTransaction", [
      signature, 
      { encoding: "jsonParsed", maxSupportedTransactionVersion: 0 }
    ]);
  } catch (err: any) {
    return { error: `Failed to fetch: ${err?.message}`, signature, wallet };
  }
  
  if (!tx) {
    return { error: "Transaction not found", signature, wallet };
  }
  
  const accountKeys = getAccountKeys(tx);
  const isSigner = isWalletSigner(tx, wallet);
  const instructions = extractInstructions(tx);
  const mints = extractMints(tx);
  
  // Detailed instruction analysis
  const ixAnalysis = instructions.map((ix, idx) => {
    const programId = resolveProgramId(tx, ix);
    const isPump = programId === PUMP_FUN_PROGRAM;
    const dataBytes = getIxDataBytes(ix);
    const discriminatorMatch = dataBytes && dataBytes.length >= 8 
      ? PUMP_CREATE_DISCRIMINATOR.every((b, i) => dataBytes[i] === b)
      : false;
    
    return {
      index: idx,
      programId,
      isPumpProgram: isPump,
      discriminatorMatch,
      discriminatorHex: dataBytes ? Array.from(dataBytes.slice(0, 8)).map(b => b.toString(16).padStart(2, '0')).join('') : null,
      accounts: resolveIxAccounts(tx, ix).slice(0, 5), // First 5 accounts
    };
  });
  
  const msg = tx?.transaction?.message;
  const header = msg?.header;
  
  return {
    signature,
    wallet,
    network,
    found: true,
    blockTime: tx.blockTime,
    hasError: !!tx?.meta?.err,
    isSigner,
    totalAccountKeys: accountKeys.length,
    walletInKeys: accountKeys.includes(wallet),
    walletKeyIndex: accountKeys.indexOf(wallet),
    header: header ? {
      numRequiredSignatures: header.numRequiredSignatures,
      numReadonlySignedAccounts: header.numReadonlySignedAccounts,
      numReadonlyUnsignedAccounts: header.numReadonlyUnsignedAccounts,
    } : null,
    totalInstructions: instructions.length,
    pumpInstructions: ixAnalysis.filter(ix => ix.isPumpProgram),
    createInstructions: ixAnalysis.filter(ix => ix.discriminatorMatch),
    mints,
  };
}

const handler = async (req: Request): Promise<Response> => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const body = await req.json().catch(() => ({}));
    const { walletAddress, network = "mainnet-beta", debugSignature } = body;
    
    if (!walletAddress) {
      return new Response(
        JSON.stringify({ error: "walletAddress required", tokens: [] }), 
        { status: 400, headers: { "Content-Type": "application/json", ...corsHeaders } }
      );
    }

    // Debug mode: analyze single transaction
    if (debugSignature) {
      const analysis = await debugTransaction(walletAddress, debugSignature, network);
      return new Response(
        JSON.stringify(analysis), 
        { status: 200, headers: { "Content-Type": "application/json", ...corsHeaders } }
      );
    }

    // Normal mode: discover tokens
    const { tokens, debug } = await discoverTokens(walletAddress, network);

    return new Response(
      JSON.stringify({ 
        tokens, 
        wallet: walletAddress, 
        network, 
        source: "onchain_rpc", 
        debug 
      }), 
      { status: 200, headers: { "Content-Type": "application/json", ...corsHeaders } }
    );

  } catch (err: any) {
    console.error("[handler] Error:", err);
    return new Response(
      JSON.stringify({ error: err?.message || "Unknown error", tokens: [] }), 
      { status: 500, headers: { "Content-Type": "application/json", ...corsHeaders } }
    );
  }
};

serve(handler);
