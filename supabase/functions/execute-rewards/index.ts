import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.89.0";
import * as ed from "https://esm.sh/@noble/ed25519@2.0.0";
import { ed25519 } from "https://esm.sh/@noble/curves@1.4.0/ed25519";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

// RPC endpoints with Helius for better rate limits (6-key rotation)
const DEVNET_RPC = "https://api.devnet.solana.com";
const HELIUS_KEYS = [
  Deno.env.get("HELIUS_API_KEY") || "",
  Deno.env.get("HELIUS_API_KEY_2") || "",
  Deno.env.get("HELIUS_API_KEY_3") || "",
  Deno.env.get("HELIUS_API_KEY_4") || "",
  Deno.env.get("HELIUS_API_KEY_5") || "",
  Deno.env.get("HELIUS_API_KEY_6") || "",
].filter(k => k.length > 0);
let heliusKeyIndex = 0;
const getNextHeliusKey = (): string => {
  if (HELIUS_KEYS.length === 0) return "";
  const key = HELIUS_KEYS[heliusKeyIndex % HELIUS_KEYS.length];
  heliusKeyIndex++;
  return key;
};
const getHeliusRpcUrl = (): string => {
  const key = getNextHeliusKey();
  return key ? `https://mainnet.helius-rpc.com/?api-key=${key}` : "https://api.mainnet-beta.solana.com";
};
const MAINNET_RPC_ENDPOINTS = [
  ...HELIUS_KEYS.map(k => `https://mainnet.helius-rpc.com/?api-key=${k}`),
  Deno.env.get("SOLANA_RPC_URL_MAINNET") || null,
  "https://api.mainnet-beta.solana.com",
].filter(Boolean) as string[];

const MAINNET_RPC = MAINNET_RPC_ENDPOINTS[0];
let currentRpcIndex = 0;

// Rotate to next RPC on rate limit
function getNextRpc(): string {
  currentRpcIndex = (currentRpcIndex + 1) % MAINNET_RPC_ENDPOINTS.length;
  return MAINNET_RPC_ENDPOINTS[currentRpcIndex];
}

// Jupiter API (mainnet only) - Using v1 with API key
const JUPITER_API_KEY = Deno.env.get("JUPITER_API_KEY") || "";
const JUPITER_QUOTE_API = "https://api.jup.ag/swap/v1/quote";
const JUPITER_SWAP_API = "https://api.jup.ag/swap/v1/swap";

// PumpPortal API for pump.fun bonding curve swaps (fallback when Jupiter has no route)
const PUMPPORTAL_TRADE_API = "https://pumpportal.fun/api/trade-local";

// Program IDs
const SYSTEM_PROGRAM_ID_B58 = "11111111111111111111111111111111";
const TOKEN_PROGRAM_ID_B58 = "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA";
const TOKEN_2022_PROGRAM_ID_B58 = "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb";
const ASSOCIATED_TOKEN_PROGRAM_ID_B58 = "ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL";
const SYSVAR_RENT_B58 = "SysvarRent111111111111111111111111111111111";

// Token-2022 extension type IDs (from spl-token-2022)
const EXTENSION_TYPE_TRANSFER_HOOK = 14;
const WSOL_MINT = "So11111111111111111111111111111111111111112";

// BATCH SIZES - Optimized for maximum throughput
// SOL transfers: ~20 recipients per tx (each transfer = 2 accounts + 12 bytes)
// SPL transfers: ~10 recipients per tx (each transfer = 3 accounts + 9 bytes)
// ATA creation batches: ~4 recipients per tx (each ATA = 7 accounts + 0 bytes)
const SOL_BATCH_SIZE = 20;
const SPL_BATCH_SIZE = 10;
const ATA_BATCH_SIZE = 4; // ATA creation + transfer combined

// Delay between batches (ms) to avoid rate limiting
// Reduced delays to avoid edge function timeout (60s limit)
const SOL_BATCH_DELAY_MS = 500;
const SPL_BATCH_DELAY_MS = 500;

// RETRY CONFIG - for failed batches
const MAX_BATCH_RETRIES = 2;
const RETRY_DELAY_MS = 2000;

// Minimum lamports for rent-exempt account (approximately 0.00089 SOL)
// If a recipient would receive less than this, the transaction fails
const MIN_RENT_EXEMPT_LAMPORTS = 890880;

// Minimum distribution threshold: 0.05 SOL (~$6 USD at current prices)
const MIN_DISTRIBUTE_SOL = 0.05;
const MIN_TOTAL_DISTRIBUTION_LAMPORTS = Math.floor(MIN_DISTRIBUTE_SOL * 1e9); // 50,000,000 lamports

// Known LP addresses to exclude
const EXCLUDED_ADDRESSES = [
  "5Q544fKrFoe6tsEbD7S8EmxGTJYAKtTVhAW5Q5pge4j1",
  "675kPX9MHTjS2zt1qfr1NYHuzeLXfQM9H24wFSUt1Mp8",
  "CPMMoo8L3F4NbTegBCKVNunggL7H1ZpdTHKxQB5qKP1C",
];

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

function encodeBase58(bytes: Uint8Array): string {
  const result: number[] = [];
  for (const byte of bytes) {
    let carry = byte;
    for (let i = 0; i < result.length; i++) {
      carry += result[i] << 8;
      result[i] = carry % 58;
      carry = Math.floor(carry / 58);
    }
    while (carry > 0) {
      result.push(carry % 58);
      carry = Math.floor(carry / 58);
    }
  }
  for (const byte of bytes) {
    if (byte === 0) result.push(0);
    else break;
  }
  return result.reverse().map((i) => BASE58_ALPHABET[i]).join("");
}

// Get encryption key from environment - NO HARDCODED FALLBACK
const WALLET_ENCRYPTION_KEY = Deno.env.get("WALLET_ENCRYPTION_KEY");

if (!WALLET_ENCRYPTION_KEY) {
  console.error("[execute-rewards] CRITICAL: WALLET_ENCRYPTION_KEY not configured!");
}

// Single encryption key from environment (normalized to 32 bytes)
const ENCRYPTION_KEYS = WALLET_ENCRYPTION_KEY 
  ? [WALLET_ENCRYPTION_KEY.padEnd(32, "0").slice(0, 32)]
  : [];

// Decrypt private key - AES-256-GCM encrypted, tries multiple keys
async function decryptPrivateKey(encrypted: string): Promise<string> {
  const encoder = new TextEncoder();
  
  try {
    // Decode from base64
    const combined = Uint8Array.from(atob(encrypted), c => c.charCodeAt(0));
    
    // Check if this looks like AES-GCM encrypted (minimum 28 bytes: 12 IV + 16 auth tag)
    if (combined.length > 28) {
      // Extract IV (first 12 bytes) and ciphertext
      const iv = combined.slice(0, 12);
      const ciphertext = combined.slice(12);
      
      // Try each encryption key
      for (const key of ENCRYPTION_KEYS) {
        try {
          const keyMaterial = await crypto.subtle.importKey(
            "raw",
            encoder.encode(key.padEnd(32, "0").slice(0, 32)),
            { name: "AES-GCM" },
            false,
            ["decrypt"]
          );
          
          const decrypted = await crypto.subtle.decrypt(
            { name: "AES-GCM", iv },
            keyMaterial,
            ciphertext
          );
          
          const result = new TextDecoder().decode(decrypted);
          console.log(`[execute-rewards] Decryption successful with key index ${ENCRYPTION_KEYS.indexOf(key)}`);
          return result;
        } catch {
          // Try next key
          continue;
        }
      }
      console.log("[execute-rewards] All AES keys failed, trying legacy base64...");
    }
    
    // Legacy: base64 -> might be plain base58 private key
    const legacyResult = atob(encrypted);
    // Validate it looks like a base58 key (only valid characters)
    if (/^[1-9A-HJ-NP-Za-km-z]+$/.test(legacyResult)) {
      return legacyResult;
    }
    
    console.log("[execute-rewards] Legacy decode doesn't look like base58, returning raw");
    return encrypted;
  } catch (e) {
    console.error("[execute-rewards] Decryption error:", e);
    return encrypted;
  }
}

function isLiquidityPool(address: string, excluded: Set<string>): boolean {
  return excluded.has(address);
}

// SOL transfer instruction
function createSOLTransferInstruction(from: Uint8Array, to: Uint8Array, lamports: bigint): Uint8Array {
  const data = new Uint8Array(12);
  const view = new DataView(data.buffer);
  view.setUint32(0, 2, true);
  view.setBigUint64(4, lamports, true);
  return data;
}

// SPL Token transfer instruction (instruction index 3) - for standard Token Program
function createSPLTransferInstruction(amount: bigint): Uint8Array {
  const data = new Uint8Array(9);
  data[0] = 3; // Transfer instruction
  const view = new DataView(data.buffer);
  view.setBigUint64(1, amount, true);
  return data;
}

// SPL Token TransferChecked instruction (instruction index 12) - REQUIRED for Token-2022
// This instruction includes decimals verification and works with Token-2022
function createSPLTransferCheckedInstruction(amount: bigint, decimals: number): Uint8Array {
  const data = new Uint8Array(10);
  data[0] = 12; // TransferChecked instruction
  const view = new DataView(data.buffer);
  view.setBigUint64(1, amount, true);
  data[9] = decimals;
  return data;
}

// Check if a point is on the ed25519 curve
function isOnCurve(point: Uint8Array): boolean {
  try {
    if (point.length !== 32) return false;
    ed25519.ExtendedPoint.fromHex(point);
    return true;
  } catch {
    return false;
  }
}

// Find PDA address (Program Derived Address)
async function findProgramAddress(seeds: Uint8Array[], programId: Uint8Array): Promise<{ address: Uint8Array; bump: number }> {
  const PDA_MARKER = new TextEncoder().encode("ProgramDerivedAddress");
  
  for (let bump = 255; bump >= 0; bump--) {
    let totalLength = seeds.reduce((acc, s) => acc + s.length, 0) + 1 + programId.length + PDA_MARKER.length;
    const buffer = new Uint8Array(totalLength);
    
    let offset = 0;
    for (const seed of seeds) {
      buffer.set(seed, offset);
      offset += seed.length;
    }
    buffer[offset] = bump;
    offset += 1;
    buffer.set(programId, offset);
    offset += programId.length;
    buffer.set(PDA_MARKER, offset);
    
    const hashBuffer = await crypto.subtle.digest("SHA-256", buffer);
    const hash = new Uint8Array(hashBuffer);
    
    if (!isOnCurve(hash)) {
      return { address: hash, bump };
    }
  }
  
  throw new Error("Could not find valid PDA");
}

// Get the ATA address using the standard derivation
async function getATAAddress(owner: Uint8Array, mint: Uint8Array, tokenProgramId: Uint8Array): Promise<Uint8Array> {
  const ataProgramId = decodeBase58(ASSOCIATED_TOKEN_PROGRAM_ID_B58);

  const { address } = await findProgramAddress(
    [owner, tokenProgramId, mint],
    ataProgramId
  );

  return address;
}

// Compile transaction message
function compileMessage(
  feePayer: Uint8Array,
  recentBlockhash: string,
  instructions: {
    programId: Uint8Array;
    keys: { pubkey: Uint8Array; isSigner: boolean; isWritable: boolean }[];
    data: Uint8Array;
  }[]
): Uint8Array {
  const accountsMap = new Map<string, { pubkey: Uint8Array; isSigner: boolean; isWritable: boolean }>();

  const feePayerKey = encodeBase58(feePayer);
  accountsMap.set(feePayerKey, { pubkey: feePayer, isSigner: true, isWritable: true });

  for (const ix of instructions) {
    for (const key of ix.keys) {
      const keyStr = encodeBase58(key.pubkey);
      const existing = accountsMap.get(keyStr);
      if (existing) {
        existing.isSigner = existing.isSigner || key.isSigner;
        existing.isWritable = existing.isWritable || key.isWritable;
      } else {
        accountsMap.set(keyStr, { ...key });
      }
    }
    const programIdStr = encodeBase58(ix.programId);
    if (!accountsMap.has(programIdStr)) {
      accountsMap.set(programIdStr, { pubkey: ix.programId, isSigner: false, isWritable: false });
    }
  }

  const accounts = Array.from(accountsMap.values());
  accounts.sort((a, b) => {
    if (a.isSigner !== b.isSigner) return a.isSigner ? -1 : 1;
    if (a.isWritable !== b.isWritable) return a.isWritable ? -1 : 1;
    return 0;
  });

  let numRequiredSignatures = 0;
  let numReadonlySignedAccounts = 0;
  let numReadonlyUnsignedAccounts = 0;

  for (const acc of accounts) {
    if (acc.isSigner) {
      numRequiredSignatures++;
      if (!acc.isWritable) numReadonlySignedAccounts++;
    } else if (!acc.isWritable) {
      numReadonlyUnsignedAccounts++;
    }
  }

  const blockhashBytes = decodeBase58(recentBlockhash);
  let messageSize = 3 + 1 + accounts.length * 32 + 32 + 1;

  for (const ix of instructions) {
    messageSize += 1 + 1 + ix.keys.length + 1 + ix.data.length;
  }

  const message = new Uint8Array(messageSize);
  let offset = 0;

  message[offset++] = numRequiredSignatures;
  message[offset++] = numReadonlySignedAccounts;
  message[offset++] = numReadonlyUnsignedAccounts;
  message[offset++] = accounts.length;

  for (const acc of accounts) {
    message.set(acc.pubkey, offset);
    offset += 32;
  }

  message.set(blockhashBytes, offset);
  offset += 32;

  message[offset++] = instructions.length;

  for (const ix of instructions) {
    const programIdIndex = accounts.findIndex((a) => encodeBase58(a.pubkey) === encodeBase58(ix.programId));
    message[offset++] = programIdIndex;
    message[offset++] = ix.keys.length;

    for (const key of ix.keys) {
      const keyIndex = accounts.findIndex((a) => encodeBase58(a.pubkey) === encodeBase58(key.pubkey));
      message[offset++] = keyIndex;
    }

    message[offset++] = ix.data.length;
    message.set(ix.data, offset);
    offset += ix.data.length;
  }

  return message.slice(0, offset);
}

interface TransferRequest {
  wallet_id: string;
  recipients: { address: string; amount_lamports: number }[];
  token_id: string;
  flywheel_type: string;
  network?: "devnet" | "mainnet-beta";
  reward_token_mint?: string;
}

// Get token balance for a wallet - searches by mint address (works for both Token and Token-2022)
async function getTokenBalance(
  rpcUrl: string,
  walletAddress: string,
  mintAddress: string
): Promise<{ amount: number; decimals: number; ata: string } | null> {
  // Search by mint only - this works for both Token Program and Token-2022
  // Note: getTokenAccountsByOwner with { mint: X } does NOT require specifying programId
  try {
    const res = await fetch(rpcUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "getTokenAccountsByOwner",
        params: [
          walletAddress, 
          { mint: mintAddress },  // Search by mint only, works for both programs
          { encoding: "jsonParsed" }
        ],
      }),
    });
    const data = await res.json();
    
    console.log(`[execute-rewards] getTokenAccountsByOwner response for ${mintAddress.slice(0,8)}...:`, 
      JSON.stringify({ 
        has_value: !!data.result?.value, 
        count: data.result?.value?.length || 0,
        error: data.error || null 
      }));
    
    if (data.result?.value?.length > 0) {
      // Sum ALL token accounts for this mint (in case there are multiple ATAs)
      let totalAmount = 0;
      let decimals = 6;
      let bestAta = "";
      
      for (const account of data.result.value) {
        const info = account.account.data.parsed.info;
        const amount = parseFloat(info.tokenAmount.amount);
        decimals = info.tokenAmount.decimals;
        
        console.log(`[execute-rewards] Token account found: ${account.pubkey.slice(0,12)}..., amount: ${amount}, decimals: ${decimals}`);
        
        // Keep track of the ATA with the highest balance
        if (amount > 0 && (!bestAta || amount > totalAmount)) {
          bestAta = account.pubkey;
        }
        totalAmount += amount;
      }
      
      if (totalAmount > 0) {
        console.log(`[execute-rewards] Found ${data.result.value.length} token account(s), total: ${totalAmount}, best ATA: ${bestAta.slice(0,12)}...`);
        
        return {
          amount: totalAmount,
          decimals,
          ata: bestAta,
        };
      }
    }
    
    return null;
  } catch (e) {
    console.error(`[execute-rewards] Error getting token balance for ${mintAddress.slice(0,8)}...:`, e);
    return null;
  }
}

async function getMintTokenProgramId(rpcUrl: string, mintAddress: string): Promise<string> {
  try {
    const res = await fetch(rpcUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "getAccountInfo",
        params: [mintAddress, { encoding: "base64" }],
      }),
    });
    const data = await res.json();
    const owner = data?.result?.value?.owner;
    if (owner === TOKEN_2022_PROGRAM_ID_B58) return TOKEN_2022_PROGRAM_ID_B58;
    return TOKEN_PROGRAM_ID_B58;
  } catch {
    return TOKEN_PROGRAM_ID_B58;
  }
}

// Get Token-2022 mint extension info
interface Token2022MintInfo {
  hasTransferHook: boolean;
  transferHookProgramId: string | null;
  decimals: number;
}

async function getToken2022MintInfo(rpcUrl: string, mintAddress: string): Promise<Token2022MintInfo | null> {
  try {
    const res = await fetch(rpcUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "getAccountInfo",
        params: [mintAddress, { encoding: "jsonParsed" }],
      }),
    });
    const data = await res.json();
    
    if (!data?.result?.value) return null;
    
    const parsed = data.result.value.data?.parsed;
    if (!parsed || parsed.type !== "mint") return null;
    
    const info = parsed.info;
    const decimals = info?.decimals ?? 6;
    const extensions = info?.extensions || [];
    
    // Look for transfer hook extension
    let hasTransferHook = false;
    let transferHookProgramId: string | null = null;
    
    for (const ext of extensions) {
      if (ext.extension === "transferHook") {
        hasTransferHook = true;
        transferHookProgramId = ext.state?.programId || null;
        console.log(`[execute-rewards] Token has transfer hook extension, program: ${transferHookProgramId}`);
        break;
      }
    }
    
    return { hasTransferHook, transferHookProgramId, decimals };
  } catch (e) {
    console.error("[execute-rewards] Error getting Token-2022 mint info:", e);
    return null;
  }
}

// Fetch ExtraAccountMetaList for transfer hook
async function fetchExtraAccountMetas(
  rpcUrl: string,
  mintAddress: string,
  transferHookProgramId: string
): Promise<{ pubkey: Uint8Array; isSigner: boolean; isWritable: boolean }[]> {
  try {
    // Calculate PDA: ["extra-account-metas", mint]
    const mintPubkey = decodeBase58(mintAddress);
    const hookProgramId = decodeBase58(transferHookProgramId);
    
    const { address: extraAccountMetasPDA } = await findProgramAddress(
      [new TextEncoder().encode("extra-account-metas"), mintPubkey],
      hookProgramId
    );
    
    const extraAccountMetasAddress = encodeBase58(extraAccountMetasPDA);
    console.log(`[execute-rewards] ExtraAccountMetas PDA: ${extraAccountMetasAddress}`);
    
    // Fetch the account data
    const res = await fetch(rpcUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "getAccountInfo",
        params: [extraAccountMetasAddress, { encoding: "base64" }],
      }),
    });
    const data = await res.json();
    
    if (!data?.result?.value?.data?.[0]) {
      console.log("[execute-rewards] ExtraAccountMetas PDA not found or empty");
      // Still need to include the hook program and the extra account metas PDA itself
      return [
        { pubkey: extraAccountMetasPDA, isSigner: false, isWritable: false },
        { pubkey: hookProgramId, isSigner: false, isWritable: false },
      ];
    }
    
    // Parse the account data to extract extra accounts
    // The format is: [discriminator(8)] [length(4)] [ExtraAccountMeta entries...]
    // Each ExtraAccountMeta is 35 bytes
    const rawData = Uint8Array.from(atob(data.result.value.data[0]), c => c.charCodeAt(0));
    
    // For simplicity, we just return the PDA and the hook program as extra accounts
    // This is the minimum required for most transfer hooks
    const extraAccounts: { pubkey: Uint8Array; isSigner: boolean; isWritable: boolean }[] = [
      { pubkey: extraAccountMetasPDA, isSigner: false, isWritable: false },
      { pubkey: hookProgramId, isSigner: false, isWritable: false },
    ];
    
    // If there's actual data, try to parse it (basic parsing)
    if (rawData.length > 12) {
      // Skip 8 byte discriminator, read 4 byte length
      const view = new DataView(rawData.buffer);
      const numMetas = view.getUint32(8, true);
      console.log(`[execute-rewards] ExtraAccountMetas has ${numMetas} extra accounts`);
      
      // For complex hooks with many extra accounts, we'd need to parse each one
      // For now, just log it - the basic PDA + program should work for simple hooks
      if (numMetas > 0) {
        console.log(`[execute-rewards] Warning: Token has ${numMetas} extra account metas - complex hooks may fail`);
      }
    }
    
    return extraAccounts;
  } catch (e) {
    console.error("[execute-rewards] Error fetching ExtraAccountMetas:", e);
    return [];
  }
}

// Get existing ATA for recipient - returns ATA address and which token program owns it
async function getExistingATA(rpcUrl: string, recipientAddress: string, mintAddress: string): Promise<{ ata: string; tokenProgram: string } | null> {
  try {
    const res = await fetch(rpcUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "getTokenAccountsByOwner",
        params: [
          recipientAddress,
          { mint: mintAddress },
          { encoding: "jsonParsed" }
        ]
      })
    });
    const data = await res.json();
    if (data.result?.value?.length > 0) {
      const account = data.result.value[0];
      // Get the owner (token program) of this ATA
      const owner = account.account?.owner || TOKEN_PROGRAM_ID_B58;
      return { ata: account.pubkey, tokenProgram: owner };
    }
    return null;
  } catch (e) {
    return null;
  }
}

// Confirm transaction status on-chain
async function confirmTransaction(
  rpcUrl: string,
  signature: string,
  maxAttempts: number = 10,
  delayMs: number = 1500
): Promise<{ confirmed: boolean; success: boolean; error?: string; logs?: string[] }> {
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      const res = await fetch(rpcUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          method: "getTransaction",
          params: [signature, { encoding: "jsonParsed", commitment: "confirmed", maxSupportedTransactionVersion: 0 }],
        }),
      });
      const data = await res.json();
      
      if (data.result) {
        const meta = data.result.meta;
        if (meta) {
          // Check if transaction had an error
          if (meta.err) {
            const errStr = typeof meta.err === 'string' ? meta.err : JSON.stringify(meta.err);
            return { 
              confirmed: true, 
              success: false, 
              error: `Transaction failed on-chain: ${errStr}`,
              logs: meta.logMessages || []
            };
          }
          // Transaction succeeded
          return { confirmed: true, success: true, logs: meta.logMessages || [] };
        }
      }
      
      // Transaction not found yet, wait and retry
      if (attempt < maxAttempts) {
        await sleep(delayMs);
      }
    } catch (e: any) {
      console.warn(`[execute-rewards] confirmTransaction attempt ${attempt} failed: ${e.message}`);
      if (attempt < maxAttempts) {
        await sleep(delayMs);
      }
    }
  }
  
  // Could not confirm - assume it might have succeeded but wasn't confirmed yet
  return { confirmed: false, success: true, error: "Could not confirm transaction status" };
}

// Send and confirm transaction with retry for rate limiting and RPC rotation
async function sendTransaction(
  rpcUrl: string,
  txBase64: string,
  isMainnet: boolean = true,
  confirmTx: boolean = true
): Promise<{ signature?: string; error?: string; rawError?: any; logs?: string[]; onChainSuccess?: boolean }> {
  const maxRetries = 5;
  const baseDelayMs = 1500;
  let currentUrl = rpcUrl;
  
  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    try {
      const res = await fetch(currentUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          method: "sendTransaction",
          params: [txBase64, { encoding: "base64", preflightCommitment: "confirmed", skipPreflight: true }],
        }),
      });
      const data = await res.json();

      // Check for rate limiting - rotate RPC
      if (res.status === 429 || data?.error?.message?.toLowerCase()?.includes("rate")) {
        if (isMainnet && MAINNET_RPC_ENDPOINTS.length > 1) {
          currentUrl = getNextRpc();
          console.log(`[execute-rewards] Rate limited, switching to RPC: ${currentUrl.slice(0, 40)}...`);
        }
        throw new Error("rate limited");
      }

      if (data.result) {
        const signature = data.result;
        
        // If confirmation is requested, verify on-chain status
        if (confirmTx) {
          // Wait a bit before checking confirmation
          await sleep(2000);
          const confirmation = await confirmTransaction(currentUrl, signature);
          
          if (confirmation.confirmed && !confirmation.success) {
            // Transaction was sent but failed on-chain
            return { 
              signature, 
              error: confirmation.error, 
              logs: confirmation.logs,
              onChainSuccess: false
            };
          }
          
          return { signature, logs: confirmation.logs, onChainSuccess: confirmation.success };
        }
        
        return { signature, onChainSuccess: true };
      }

      const rawErr = data.error ?? null;
      const logs = rawErr?.data?.logs ?? rawErr?.data?.err?.logs ?? undefined;
      const errMsg = rawErr?.message || "Transaction failed";
      
      // Don't retry for non-transient errors
      if (!errMsg.toLowerCase().includes("rate") && !errMsg.includes("503") && !errMsg.includes("502") && !errMsg.includes("timeout")) {
        return { error: errMsg, rawError: rawErr, logs, onChainSuccess: false };
      }
      
      throw new Error(errMsg);
    } catch (e: any) {
      const isLast = attempt === maxRetries;
      console.warn(`[execute-rewards] sendTransaction attempt ${attempt}/${maxRetries} failed: ${e.message}`);
      
      if (isLast) {
        return { error: e.message, rawError: e, onChainSuccess: false };
      }
      
      // Rotate RPC on rate limit for mainnet
      if (e.message.includes("rate") && isMainnet && MAINNET_RPC_ENDPOINTS.length > 1) {
        currentUrl = getNextRpc();
      }
      
      // Exponential backoff with larger delays
      const jitter = Math.floor(Math.random() * 500);
      const delay = baseDelayMs * Math.pow(1.5, attempt - 1) + jitter;
      await sleep(delay);
    }
  }
  
  return { error: "Transaction failed after retries", onChainSuccess: false };
}

// Get fresh blockhash with retry
async function getBlockhash(rpcUrl: string): Promise<string> {
  const maxRetries = 3;
  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    try {
      const res = await fetch(rpcUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "getLatestBlockhash", params: [{ commitment: "finalized" }] })
      });
      const data = await res.json();
      
      if (res.status === 429 || data?.error?.message?.includes("rate")) {
        throw new Error("rate limited");
      }
      
      const blockhash = data.result?.value?.blockhash;
      if (!blockhash) throw new Error("No blockhash in response");
      return blockhash;
    } catch (e: any) {
      console.warn(`[execute-rewards] getBlockhash attempt ${attempt}/${maxRetries} failed: ${e.message}`);
      if (attempt < maxRetries) {
        await sleep(1000 * attempt); // Exponential backoff
      } else {
        throw new Error(`Failed to get blockhash after ${maxRetries} attempts: ${e.message}`);
      }
    }
  }
  throw new Error("Failed to get blockhash");
}

// ========== BATCH SOL TRANSFER ==========
async function sendBatchSOLTransfer(
  rpcUrl: string,
  publicKey: Uint8Array,
  privateKey: Uint8Array,
  recipients: { address: string; amount_lamports: number }[],
  blockhash: string
): Promise<{ signature?: string; error?: string; recipients: string[]; onChainSuccess?: boolean; logs?: string[] }> {
  try {
    const instructions: {
      programId: Uint8Array;
      keys: { pubkey: Uint8Array; isSigner: boolean; isWritable: boolean }[];
      data: Uint8Array;
    }[] = [];
    
    const systemProgramId = decodeBase58(SYSTEM_PROGRAM_ID_B58);
    
    for (const r of recipients) {
      const toPubkey = decodeBase58(r.address);
      instructions.push({
        programId: systemProgramId,
        keys: [
          { pubkey: publicKey, isSigner: true, isWritable: true },
          { pubkey: toPubkey, isSigner: false, isWritable: true }
        ],
        data: createSOLTransferInstruction(publicKey, toPubkey, BigInt(r.amount_lamports))
      });
    }
    
    const message = compileMessage(publicKey, blockhash, instructions);
    const sig = await ed.signAsync(message, privateKey);
    
    const tx = new Uint8Array(1 + 64 + message.length);
    tx[0] = 1;
    tx.set(sig, 1);
    tx.set(message, 65);
    
    const result = await sendTransaction(rpcUrl, btoa(String.fromCharCode(...tx)));
    
    return { 
      signature: result.signature, 
      error: result.error, 
      recipients: recipients.map(r => r.address),
      onChainSuccess: result.onChainSuccess,
      logs: result.logs
    };
  } catch (e: any) {
    return { error: e.message, recipients: recipients.map(r => r.address), onChainSuccess: false };
  }
}

// ========== BATCH SPL TRANSFER ==========
async function sendBatchSPLTransfer(
  rpcUrl: string,
  publicKey: Uint8Array,
  privateKey: Uint8Array,
  tokenProgramId: Uint8Array,
  tokenProgramIdB58: string,
  sourceATA: Uint8Array,
  mint: Uint8Array,
  decimals: number,
  recipients: { address: string; destATA: Uint8Array; tokenAmount: number }[],
  blockhash: string,
  extraAccounts?: { pubkey: Uint8Array; isSigner: boolean; isWritable: boolean }[]
): Promise<{ signature?: string; error?: string; rawError?: any; logs?: string[]; recipients: string[]; onChainSuccess?: boolean }> {
  try {
    const instructions: {
      programId: Uint8Array;
      keys: { pubkey: Uint8Array; isSigner: boolean; isWritable: boolean }[];
      data: Uint8Array;
    }[] = [];

    const isToken2022 = tokenProgramIdB58 === TOKEN_2022_PROGRAM_ID_B58;
    const hasExtraAccounts = extraAccounts && extraAccounts.length > 0;

    for (const r of recipients) {
      if (isToken2022) {
        // Token-2022 requires TransferChecked instruction with mint account
        // If there's a transfer hook, we need to add extra accounts
        const keys = [
          { pubkey: sourceATA, isSigner: false, isWritable: true },
          { pubkey: mint, isSigner: false, isWritable: false },
          { pubkey: r.destATA, isSigner: false, isWritable: true },
          { pubkey: publicKey, isSigner: true, isWritable: false },
        ];
        
        // Add extra accounts for transfer hook if present
        if (hasExtraAccounts) {
          for (const extra of extraAccounts) {
            keys.push({
              pubkey: extra.pubkey,
              isSigner: extra.isSigner,
              isWritable: extra.isWritable,
            });
          }
        }
        
        instructions.push({
          programId: tokenProgramId,
          keys,
          data: createSPLTransferCheckedInstruction(BigInt(r.tokenAmount), decimals),
        });
      } else {
        // Standard Token Program uses simple Transfer
        instructions.push({
          programId: tokenProgramId,
          keys: [
            { pubkey: sourceATA, isSigner: false, isWritable: true },
            { pubkey: r.destATA, isSigner: false, isWritable: true },
            { pubkey: publicKey, isSigner: true, isWritable: false },
          ],
          data: createSPLTransferInstruction(BigInt(r.tokenAmount)),
        });
      }
    }
    
    const message = compileMessage(publicKey, blockhash, instructions);
    const sig = await ed.signAsync(message, privateKey);
    
    const tx = new Uint8Array(1 + 64 + message.length);
    tx[0] = 1;
    tx.set(sig, 1);
    tx.set(message, 65);
    
    const result = await sendTransaction(rpcUrl, btoa(String.fromCharCode(...tx)));
    
    return { 
      signature: result.signature, 
      error: result.error,
      rawError: result.rawError,
      logs: result.logs,
      recipients: recipients.map(r => r.address),
      onChainSuccess: result.onChainSuccess
    };
  } catch (e: any) {
    return { error: e.message, recipients: recipients.map(r => r.address), onChainSuccess: false };
  }
}

// Create ATA instruction - uses idempotent creation (instruction index 1)
// This works for both Token Program and Token 2022 Program
async function createATAInstruction(
  payer: Uint8Array,
  recipient: Uint8Array,
  mint: Uint8Array,
  tokenProgramId: Uint8Array
): Promise<{
  instruction: {
    programId: Uint8Array;
    keys: { pubkey: Uint8Array; isSigner: boolean; isWritable: boolean }[];
    data: Uint8Array;
  };
  destATA: Uint8Array;
}> {
  const ataProgramId = decodeBase58(ASSOCIATED_TOKEN_PROGRAM_ID_B58);
  const systemProgramId = decodeBase58(SYSTEM_PROGRAM_ID_B58);

  const destATA = await getATAAddress(recipient, mint, tokenProgramId);

  // Use idempotent create instruction (index 1) - this works for both Token and Token 2022
  // Does NOT include rent sysvar (removed in modern ATA program)
  // Account order: payer, ata, owner, mint, system_program, token_program
  return {
    instruction: {
      programId: ataProgramId,
      keys: [
        { pubkey: payer, isSigner: true, isWritable: true },
        { pubkey: destATA, isSigner: false, isWritable: true },
        { pubkey: recipient, isSigner: false, isWritable: false },
        { pubkey: mint, isSigner: false, isWritable: false },
        { pubkey: systemProgramId, isSigner: false, isWritable: false },
        { pubkey: tokenProgramId, isSigner: false, isWritable: false },
      ],
      // Instruction index 1 = CreateIdempotent (works even if ATA already exists)
      data: new Uint8Array([1]),
    },
    destATA,
  };
}

// Helper to chunk array
function chunkArray<T>(arr: T[], size: number): T[][] {
  const chunks: T[][] = [];
  for (let i = 0; i < arr.length; i += size) {
    chunks.push(arr.slice(i, i + size));
  }
  return chunks;
}

function sleep(ms: number) {
  return new Promise((res) => setTimeout(res, ms));
}

async function fetchJsonWithRetry(
  url: string,
  init?: RequestInit,
  opts: { attempts?: number; baseDelayMs?: number; label?: string } = {}
): Promise<{ res: Response; json: any }>{
  const attempts = opts.attempts ?? 4;
  const baseDelayMs = opts.baseDelayMs ?? 300;
  const label = opts.label ?? "fetch";

  let lastErr: any;

  for (let i = 0; i < attempts; i++) {
    try {
      const res = await fetch(url, init);
      let json: any = null;
      try {
        json = await res.json();
      } catch {
        // ignore JSON parse errors
      }

      // Retry on transient upstream responses
      if (!res.ok && (res.status >= 500 || res.status === 429)) {
        throw new Error(`[${label}] HTTP ${res.status}: ${JSON.stringify(json ?? {}).slice(0, 800)}`);
      }

      return { res, json };
    } catch (e: any) {
      lastErr = e;
      const isLast = i === attempts - 1;
      console.warn(`[execute-rewards] ${label} attempt ${i + 1}/${attempts} failed: ${String(e?.message || e)}`);
      if (isLast) break;

      const jitter = Math.floor(Math.random() * 200);
      const delay = baseDelayMs * Math.pow(2, i) + jitter;
      await sleep(delay);
    }
  }

  throw lastErr ?? new Error(`[${label}] failed`);
}

async function fetchJsonFromAny(
  urls: string[],
  init: RequestInit | undefined,
  label: string
): Promise<{ url: string; res: Response; json: any }> {
  let lastErr: any;
  for (const url of urls) {
    try {
      const { res, json } = await fetchJsonWithRetry(url, init, { label });
      return { url, res, json };
    } catch (e) {
      lastErr = e;
      continue;
    }
  }
  throw lastErr ?? new Error(`[${label}] failed for all endpoints`);
}

function normalizeJupiterQuote(raw: any): { quoteResponse: any; outAmount?: string } {
  if (!raw) return { quoteResponse: raw };

  // Most common current shape
  if (typeof raw?.outAmount === "string" && raw.outAmount.length > 0) {
    return { quoteResponse: raw, outAmount: raw.outAmount };
  }
  if (typeof raw?.outAmount === "number") {
    return { quoteResponse: raw, outAmount: String(raw.outAmount) };
  }

  // Legacy shape: { data: [route1, route2, ...] }
  if (Array.isArray(raw?.data) && raw.data.length > 0) {
    const best = raw.data[0];
    if (best?.outAmount !== undefined) {
      return {
        quoteResponse: best,
        outAmount: typeof best.outAmount === "string" ? best.outAmount : String(best.outAmount),
      };
    }
    return { quoteResponse: best };
  }

  // Sometimes the response is an array
  if (Array.isArray(raw) && raw.length > 0) {
    const best = raw[0];
    if (best?.outAmount !== undefined) {
      return {
        quoteResponse: best,
        outAmount: typeof best.outAmount === "string" ? best.outAmount : String(best.outAmount),
      };
    }
    return { quoteResponse: best };
  }

  return { quoteResponse: raw };
}

// Debug step counter for tracking progress
let debugStep = 0;
let currentSessionId = "";
let supabaseClient: any = null;

// Track results globally for timeout handling
let globalResults: any[] = [];
let globalRecipientCount = 0;
let globalWalletAddress = "";
let globalNetwork = "";
let globalRewardToken = "";
let globalTokenId = "";
let globalExternalTokenMint = "";
let globalExternalTokenName = "";
let globalExternalTokenSymbol = "";
let globalAutoTriggered = false;
let globalPendingRecipients: { address: string; amount_lamports: number }[] = [];

const logStep = (message: string, data?: Record<string, unknown>, level: string = "info") => {
  debugStep++;
  const timestamp = new Date().toISOString();
  console.log(`[execute-rewards] [STEP ${debugStep}] [${timestamp}] ${message}`);
  if (data) {
    console.log(`[execute-rewards] [STEP ${debugStep}] DATA:`, JSON.stringify(data, null, 2));
  }
  
  // Write to distribution_logs table for realtime UI (fire-and-forget)
  if (supabaseClient && currentSessionId) {
    supabaseClient.from("distribution_logs").insert({
      session_id: currentSessionId,
      step: debugStep,
      level,
      message,
      data: data || null,
    }).then(() => {}).catch((e: any) => {
      console.warn("[execute-rewards] Failed to write log to DB");
    });
  }
};

// Handle shutdown (timeout) - save partial results to logs (NO Telegram on partial)
// Use synchronous fetch to ensure data is saved before shutdown
addEventListener('beforeunload', (ev: any) => {
  const reason = ev.detail?.reason || 'unknown';
  console.log(`[execute-rewards] SHUTDOWN - Reason: ${reason}`);
  
  if (supabaseClient && currentSessionId) {
    const successful = globalResults.filter(r => r.signature).length;
    const failed = globalResults.filter(r => r.error).length;
    const pending = globalRecipientCount - successful - failed;
    
    // Compute pending recipients (those not yet in results)
    const processedAddresses = new Set(globalResults.map(r => r.recipient));
    const pendingRecipients = globalPendingRecipients.filter(r => !processedAddresses.has(r.address));
    
    // Extract successful recipients with their full addresses from globalResults
    const successfulResults = globalResults.filter(r => r.signature).map(r => ({
      recipient: r.recipient,
      signature: r.signature,
      amount_sol: r.amount_sol,
      amount_tokens: r.amount_tokens,
    }));
    
    // Log the partial completion with FULL successful results for accurate client verification
    // Use direct fetch for synchronous behavior on shutdown
    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const supabaseKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    
    const logData = {
      session_id: currentSessionId,
      step: 9999,
      level: "warning",
      message: `⚠️ TIMEOUT - Partial: ${successful} ok, ${failed} failed, ${pending} pending`,
      data: {
        reason,
        successful,
        failed,
        pending,
        total: globalRecipientCount,
        // Include FULL successful results for accurate verification
        successful_results: successfulResults,
        // Include pending addresses for retry
        pending_recipients: pendingRecipients.slice(0, 200),
      },
    };
    
    // Fire and forget with fetch (more reliable on shutdown than supabase client)
    fetch(`${supabaseUrl}/rest/v1/distribution_logs`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "apikey": supabaseKey,
        "Authorization": `Bearer ${supabaseKey}`,
        "Prefer": "return=minimal",
      },
      body: JSON.stringify(logData),
    }).catch(e => console.error("[execute-rewards] Failed to save shutdown log:", e));
    
    console.log(`[execute-rewards] SHUTDOWN LOG: ${successful} successful, ${failed} failed, ${pending} pending`);
    
    // NO Telegram on timeout - only send when 100% complete with failed=0
  }
});

serve(async (req) => {
  // Reset step counter and global state for each request
  debugStep = 0;
  // Session ID will be set after parsing body (can come from client)
  currentSessionId = "";
  globalResults = [];
  globalRecipientCount = 0;
  globalWalletAddress = "";
  globalNetwork = "";
  globalRewardToken = "";
  globalTokenId = "";
  globalExternalTokenMint = "";
  globalExternalTokenName = "";
  globalExternalTokenSymbol = "";
  globalAutoTriggered = false;
  globalPendingRecipients = [];
  
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
  const supabaseKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  supabaseClient = createClient(supabaseUrl, supabaseKey);

  logStep(`REQUEST STARTED - Session: ${currentSessionId}`, { 
    method: req.method,
    url: req.url,
    session_id: currentSessionId,
  });

  try {
    const supabase = supabaseClient;

    logStep("Parsing request body...");
    const body = await req.json();
    logStep("Request body parsed", { 
      wallet_id: body.wallet_id,
      token_id: body.token_id,
      flywheel_type: body.flywheel_type,
      network: body.network,
      reward_token_mint: body.reward_token_mint,
      recipients_count: body.recipients?.length || 0,
    });
    
    // Authentication: Check Authorization header
    logStep("Authenticating user...");
    const authHeader = req.headers.get("Authorization");
    const token = authHeader?.replace("Bearer ", "");
    
    let userId: string;
    let isServiceCall = false;
    
    // If token matches service key, this is a service-to-service call
    if (token === supabaseKey) {
      isServiceCall = true;
      // Service call: get user_id from body
      userId = body.user_id;
      if (!userId) {
        logStep("ERROR: user_id required for service calls");
        return new Response(JSON.stringify({ error: "user_id required for service calls" }), {
          status: 400,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
      
      // Validate that user_id actually exists and has the associated token/wallet
      const { data: tokenData, error: tokenError } = await supabase
        .from("tokens")
        .select("id, user_id")
        .eq("id", body.token_id)
        .eq("user_id", userId)
        .maybeSingle();
      
      if (tokenError || !tokenData) {
        logStep("ERROR: Token/user mismatch", { token_id: body.token_id, user_id: userId });
        return new Response(JSON.stringify({ error: "Token/user mismatch" }), {
          status: 403,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
      
      logStep("Service call verified", { user_id: userId, token_id: body.token_id });
    } else if (authHeader) {
      // Regular user call: Validate JWT
      const { data: { user }, error: authError } = await supabase.auth.getUser(token || "");
      if (authError || !user) {
        logStep("ERROR: Unauthorized - invalid token");
        return new Response(JSON.stringify({ error: "Unauthorized" }), {
          status: 401,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
      userId = user.id;
      logStep("User authenticated via JWT", { user_id: userId });
    } else {
      logStep("ERROR: No authorization header");
      return new Response(JSON.stringify({ error: "No authorization header" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }
    
    const { 
      wallet_id, 
      recipients: rawRecipients, 
      token_id, 
      flywheel_type, 
      network = "devnet", 
      reward_token_mint, 
      reward_token_symbol, 
      reward_token_name, 
      reward_token_logo, 
      auto_triggered, 
      flywheel_mode,
      skip_swap,  // New: skip Jupiter swap and use existing token balance
      existing_token_balance,  // New: pre-checked token balance (raw units)
      existing_token_decimals,  // New: decimals for the token
      // External token metadata for Telegram notifications (when token is not in DB)
      external_token_mint,
      external_token_name,
      external_token_symbol,
      // Client-provided session_id for recovery/retry
      session_id: clientSessionId,
    }: TransferRequest & { 
      user_id?: string; 
      auto_triggered?: boolean; 
      flywheel_mode?: string; 
      reward_token_symbol?: string; 
      reward_token_name?: string; 
      reward_token_logo?: string;
      skip_swap?: boolean;
      existing_token_balance?: number;
      existing_token_decimals?: number;
      external_token_mint?: string;
      external_token_name?: string;
      external_token_symbol?: string;
      session_id?: string;
    } = body;

    // Use client-provided session_id if valid, otherwise generate new one
    currentSessionId = clientSessionId && typeof clientSessionId === "string" && clientSessionId.length > 10 
      ? clientSessionId 
      : crypto.randomUUID();
    
    logStep(`SESSION ESTABLISHED`, { 
      session_id: currentSessionId,
      client_provided: !!clientSessionId,
    });

    const RPC_URL = network === "mainnet-beta" ? MAINNET_RPC : DEVNET_RPC;
    const isSOL = !reward_token_mint || reward_token_mint === WSOL_MINT;
    const isMainnet = network === "mainnet-beta";

    // Populate global state for timeout handling
    globalNetwork = network;
    globalRewardToken = reward_token_mint || "SOL";
    globalTokenId = token_id;
    globalExternalTokenMint = external_token_mint || "";
    globalExternalTokenName = external_token_name || "";
    globalExternalTokenSymbol = external_token_symbol || "";
    globalAutoTriggered = auto_triggered || false;
    globalRecipientCount = rawRecipients?.length || 0;

    logStep("Configuration resolved", {
      mode: isSOL ? "SOL" : "SPL",
      network,
      rpc_url: RPC_URL.slice(0, 50) + "...",
      is_mainnet: isMainnet,
      reward_token: reward_token_mint || "SOL",
      reward_token_symbol,
      raw_recipients_count: rawRecipients?.length || 0,
      skip_swap: skip_swap || false,
      existing_token_balance: existing_token_balance || 0,
    });

    // Validate token_id is a valid UUID for DB logging (scanner-test uses "external-test" which is invalid)
    const isValidTokenId = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(token_id || "");

    // Helper to safely insert flywheel transactions (skip if token_id is invalid to avoid FK errors)
    const safeInsertTransaction = async (data: Record<string, unknown>) => {
      if (!isValidTokenId) {
        logStep("DB log skipped (invalid token_id)", { action: data.action });
        return;
      }
      try {
        await supabase.from("flywheel_transactions").insert(data);
        logStep("DB transaction logged", { action: data.action, status: data.status });
      } catch (e: any) {
        logStep("ERROR: Failed to log transaction to DB", { error: e.message, action: data.action });
      }
    };

    logStep("BATCH MODE CONFIG", {
      sol_batch_size: SOL_BATCH_SIZE,
      spl_batch_size: SPL_BATCH_SIZE,
      sol_batch_delay_ms: SOL_BATCH_DELAY_MS,
      spl_batch_delay_ms: SPL_BATCH_DELAY_MS,
    });

    // Build exclusion set - only exclude known LP/AMM addresses and contracts, NOT top holders
    logStep("Building exclusion set...", { base_excluded_count: EXCLUDED_ADDRESSES.length });
    const excluded = new Set<string>(EXCLUDED_ADDRESSES);
    try {
      const { data: topHolders } = await supabase
        .from("token_holders")
        .select("wallet_address,is_contract,percentage")
        .eq("token_id", token_id)
        .order("percentage", { ascending: false })
        .limit(10);

      // Only exclude contracts/LPs, NOT regular top holders
      let contractsExcluded = 0;
      for (const h of topHolders || []) {
        if ((h as any).is_contract) {
          excluded.add((h as any).wallet_address);
          contractsExcluded++;
          logStep(`Excluding contract wallet`, { 
            wallet: (h as any).wallet_address.slice(0, 12) + "...",
            percentage: (h as any).percentage 
          });
        }
      }
      logStep("Exclusion set built", { total_excluded: excluded.size, contracts_excluded: contractsExcluded });
    } catch (e) {
      logStep("WARNING: Could not load token_holders for LP exclusion");
    }

    // Filter out invalid addresses and amounts below rent-exempt minimum
    logStep("Filtering recipients...", { raw_count: rawRecipients.length });
    let filteredOutLP = 0;
    let filteredOutInvalid = 0;
    let filteredOutLowAmount = 0;
    
    const filteredRecipients = rawRecipients.filter((r: { address: string; amount_lamports: number }) => {
      if (isLiquidityPool(r.address, excluded)) {
        filteredOutLP++;
        return false;
      }
      if (!r.address || r.address.length < 32 || r.address.length > 44) {
        filteredOutInvalid++;
        return false;
      }
      // For SOL transfers, skip recipients with amounts below rent-exempt minimum
      if (isSOL && r.amount_lamports < MIN_RENT_EXEMPT_LAMPORTS) {
        filteredOutLowAmount++;
        return false;
      }
      return true;
    });

    const skippedCount = rawRecipients.length - filteredRecipients.length;
    logStep("Recipients filtered", { 
      original: rawRecipients.length,
      valid: filteredRecipients.length,
      skipped_total: skippedCount,
      skipped_lp: filteredOutLP,
      skipped_invalid: filteredOutInvalid,
      skipped_low_amount: filteredOutLowAmount,
    });

    const recipients = filteredRecipients;
    
    // Store recipients globally for timeout handler to compute pending
    globalPendingRecipients = recipients.map((r: { address: string; amount_lamports: number }) => ({ address: r.address, amount_lamports: r.amount_lamports }));

    if (recipients.length === 0) {
      logStep("ERROR: No valid recipients after filtering");
      return new Response(
        JSON.stringify({ 
          error: "No valid recipients after filtering", 
          reason: isSOL ? `All amounts were below the minimum rent-exempt threshold of ${MIN_RENT_EXEMPT_LAMPORTS / 1e9} SOL` : "No valid recipients",
          skipped: skippedCount 
        }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // Check if user is admin
    logStep("Checking user permissions...");
    let isAdmin = false;
    if (!isServiceCall) {
      const { data: adminRole } = await supabase
        .from("user_roles")
        .select("role")
        .eq("user_id", userId)
        .eq("role", "admin")
        .maybeSingle();
      isAdmin = !!adminRole;
      logStep("User permissions checked", { is_admin: isAdmin, is_service_call: isServiceCall });
    }

    // Get wallet - service calls and admins can access any wallet
    logStep("Fetching wallet...", { wallet_id });
    const walletQuery = supabase
      .from("wallets")
      .select("wallet_address, encrypted_private_key")
      .eq("id", wallet_id);
    
    // Only filter by user_id for regular non-admin calls
    if (!isServiceCall && !isAdmin) {
      walletQuery.eq("user_id", userId);
    }
    
    const { data: wallet, error: walletError } = await walletQuery.single();

    if (walletError || !wallet) {
      logStep("ERROR: Wallet not found", { wallet_id, error: walletError?.message });
      return new Response(JSON.stringify({ error: "Wallet not found" }), {
        status: 404,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }
    
    logStep("Wallet fetched successfully", { 
      wallet_address: wallet.wallet_address.slice(0, 12) + "...",
      has_encrypted_key: !!wallet.encrypted_private_key,
    });
    
    // Update global wallet address for timeout handling
    globalWalletAddress = wallet.wallet_address;

    logStep("Decrypting private key...");
    const privateKeyString = await decryptPrivateKey(wallet.encrypted_private_key);
    let secretKey: Uint8Array;
    try {
      secretKey = decodeBase58(privateKeyString);
      if (secretKey.length !== 64) throw new Error("Invalid key length");
      logStep("Private key decrypted successfully", { key_length: secretKey.length });
    } catch (e) {
      logStep("ERROR: Invalid private key format");
      return new Response(JSON.stringify({ error: "Invalid private key format" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const publicKey = secretKey.slice(32, 64);
    const privateKey = secretKey.slice(0, 32);
    logStep("Keys extracted", { public_key: encodeBase58(publicKey).slice(0, 12) + "..." });

    const results: { recipient: string; signature?: string; error?: string; amount_sol: number; amount_tokens?: number; ata_created?: boolean; batch_tx?: boolean; retry_attempt?: number; skipped?: boolean; skipped_reason?: string }[] = [];

    // Swap metadata (SPL mode only)
    let swap_provider: "jupiter" | "pumpportal" | null = null;
    let swap_signature: string | null = null;
    let swap_input_sol: number | null = null;

    // ========== SOL DISTRIBUTION (BATCHED) ==========
    if (isSOL) {
      logStep("===== SOL DISTRIBUTION MODE =====");
      
      const totalNeededLamports = recipients.reduce((s, r) => s + r.amount_lamports, 0);
      logStep("Total SOL needed calculated", { 
        total_lamports: totalNeededLamports,
        total_sol: totalNeededLamports / 1e9,
        recipients_count: recipients.length,
      });
      
      // Check minimum distribution threshold (0.05 SOL)
      if (totalNeededLamports < MIN_TOTAL_DISTRIBUTION_LAMPORTS) {
        const amountSol = (totalNeededLamports / 1e9).toFixed(6);
        const minSol = MIN_DISTRIBUTE_SOL.toFixed(4);
        const msg = `Distribution amount too small: ${amountSol} SOL - minimum is ${minSol} SOL`;
        const userAction = `Increase your distribution amount to at least ${minSol} SOL to proceed.`;
        
        logStep("ERROR: Distribution below minimum", { 
          needed_lamports: totalNeededLamports,
          min_lamports: MIN_TOTAL_DISTRIBUTION_LAMPORTS,
          amount_sol: amountSol,
          min_sol: minSol,
        });
        await safeInsertTransaction({
          token_id,
          user_id: userId,
          flywheel_type: "distribution",
          action: `Distribution Skipped: Amount too small`,
          amount_sol: totalNeededLamports / 1e9,
          recipient_address: null,
          tx_signature: null,
          status: "skipped",
          details: { 
            network, 
            error: msg, 
            user_action: userAction,
            attempted_amount_sol: totalNeededLamports / 1e9,
            min_amount_sol: MIN_DISTRIBUTE_SOL,
            recipients_count: recipients.length,
            reward_token_symbol: "SOL",
            reward_token_name: "Solana",
            reward_token_logo: "https://raw.githubusercontent.com/solana-labs/token-list/main/assets/mainnet/So11111111111111111111111111111111111111112/logo.png",
          },
        });
        return new Response(JSON.stringify({ 
          error: msg,
          user_action: userAction,
          success: false 
        }), { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } });
      }

      // Check balance - AUTO-SCALE: use (balance - 0.01 SOL) as spendable
      logStep("Fetching wallet SOL balance...");
      const SOL_FEE_RESERVE_LAMPORTS = 10_000_000; // 0.01 SOL reserved for fees
      const balRes = await fetch(RPC_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "getBalance", params: [wallet.wallet_address] })
      });
      const balData = await balRes.json();
      const balance = balData.result?.value || 0;
      const spendableLamports = Math.max(0, balance - SOL_FEE_RESERVE_LAMPORTS);
      
      logStep("Wallet balance checked (auto-scale mode)", { 
        balance_lamports: balance,
        balance_sol: balance / 1e9,
        fee_reserve_lamports: SOL_FEE_RESERVE_LAMPORTS,
        spendable_lamports: spendableLamports,
        spendable_sol: spendableLamports / 1e9,
        original_requested_lamports: totalNeededLamports,
      });

      // Check if we have enough for minimum distribution
      if (spendableLamports < MIN_TOTAL_DISTRIBUTION_LAMPORTS) {
        const balanceSol = balance / 1e9;
        const spendableSol = spendableLamports / 1e9;
        const minRequiredSol = (MIN_TOTAL_DISTRIBUTION_LAMPORTS + SOL_FEE_RESERVE_LAMPORTS) / 1e9;
        const msg = `Insufficient SOL balance. You have ${balanceSol.toFixed(6)} SOL (${spendableSol.toFixed(6)} spendable after fee reserve) but need at least ${minRequiredSol.toFixed(6)} SOL.`;
        const userAction = `Deposit at least ${(minRequiredSol - balanceSol + 0.001).toFixed(4)} SOL to your dev wallet.`;
        
        logStep("ERROR: Insufficient SOL balance for distribution", {
          balance_sol: balanceSol,
          spendable_sol: spendableSol,
          min_required_sol: minRequiredSol,
        });
        
        await safeInsertTransaction({
          token_id,
          user_id: userId,
          flywheel_type: "distribution",
          action: `Distribution Skipped: Insufficient SOL`,
          amount_sol: totalNeededLamports / 1e9,
          recipient_address: null,
          tx_signature: null,
          status: "skipped",
          details: { 
            network, 
            error: msg, 
            user_action: userAction,
            balance_sol: balanceSol,
            spendable_sol: spendableSol,
            min_required_sol: minRequiredSol,
            recipients_count: recipients.length,
            reward_token_symbol: "SOL",
            reward_token_name: "Solana",
            reward_token_logo: "https://raw.githubusercontent.com/solana-labs/token-list/main/assets/mainnet/So11111111111111111111111111111111111111112/logo.png",
          },
        });
        
        return new Response(JSON.stringify({
          error: msg,
          user_action: userAction,
          balance: balanceSol,
          spendable: spendableSol,
          success: false,
        }), { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } });
      }

      // AUTO-SCALE: If requested > spendable, scale down recipients proportionally
      if (totalNeededLamports > spendableLamports) {
        const scaleFactor = spendableLamports / totalNeededLamports;
        
        logStep("AUTO-SCALE: Reducing SOL distribution to match available balance", {
          original_lamports: totalNeededLamports,
          original_sol: totalNeededLamports / 1e9,
          spendable_lamports: spendableLamports,
          spendable_sol: spendableLamports / 1e9,
          scale_factor: scaleFactor,
          reason: "balance - 0.01 SOL fee reserve",
        });
        
        // Scale down all recipient amounts proportionally
        for (const r of recipients) {
          r.amount_lamports = Math.floor(r.amount_lamports * scaleFactor);
        }
        
        // Filter out any recipients that fall below rent-exempt after scaling
        const scaledRecipients = recipients.filter(r => r.amount_lamports >= MIN_RENT_EXEMPT_LAMPORTS);
        const droppedCount = recipients.length - scaledRecipients.length;
        
        if (droppedCount > 0) {
          logStep("Some recipients dropped after scaling (below rent-exempt)", {
            original_count: recipients.length,
            remaining_count: scaledRecipients.length,
            dropped_count: droppedCount,
          });
        }
        
        // Update recipients array
        recipients.length = 0;
        recipients.push(...scaledRecipients);
        
        const newTotalLamports = recipients.reduce((s, r) => s + r.amount_lamports, 0);
        logStep("Recipients scaled for SOL distribution", {
          new_total_lamports: newTotalLamports,
          new_total_sol: newTotalLamports / 1e9,
          recipients_count: recipients.length,
        });
        
        if (recipients.length === 0) {
          const msg = "No recipients remain after scaling to available balance. All amounts fell below minimum rent-exempt threshold.";
          return new Response(JSON.stringify({
            error: msg,
            success: false,
          }), { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } });
        }
      }

      // Chunk recipients into batches
      const batches = chunkArray(recipients, SOL_BATCH_SIZE);
      logStep("Recipients chunked into batches", { 
        total_batches: batches.length,
        batch_size: SOL_BATCH_SIZE,
        recipients_per_batch: batches.map(b => b.length),
      });

      // Track failed batches for retry
      const failedBatches: { batch: typeof batches[0]; batchIndex: number; attempts: number }[] = [];

      for (let batchIndex = 0; batchIndex < batches.length; batchIndex++) {
        const batch = batches[batchIndex];
        const batchAmountLamports = batch.reduce((s, r) => s + r.amount_lamports, 0);
        
        logStep(`SOL BATCH ${batchIndex + 1}/${batches.length} - Preparing`, {
          batch_index: batchIndex + 1,
          recipients_in_batch: batch.length,
          batch_amount_lamports: batchAmountLamports,
          batch_amount_sol: batchAmountLamports / 1e9,
          first_recipient: batch[0]?.address?.slice(0, 12) + "...",
          last_recipient: batch[batch.length - 1]?.address?.slice(0, 12) + "...",
        });
        
        // Get fresh blockhash for each batch
        logStep(`SOL BATCH ${batchIndex + 1} - Fetching blockhash...`);
        const blockhash = await getBlockhash(RPC_URL);
        logStep(`SOL BATCH ${batchIndex + 1} - Blockhash fetched`, { blockhash: blockhash.slice(0, 16) + "..." });
        
        logStep(`SOL BATCH ${batchIndex + 1} - Sending transaction...`);
        const batchResult = await sendBatchSOLTransfer(RPC_URL, publicKey, privateKey, batch, blockhash);
        
        if (batchResult.signature && batchResult.onChainSuccess) {
          logStep(`SOL BATCH ${batchIndex + 1} - SUCCESS (confirmed on-chain)`, {
            signature: batchResult.signature,
            recipients_count: batch.length,
            total_sol: batchAmountLamports / 1e9,
          });
          
          // Log all recipients in this batch
          for (const r of batch) {
            results.push({ 
              recipient: r.address, 
              signature: batchResult.signature, 
              amount_sol: r.amount_lamports / 1e9,
              batch_tx: true
            });
          }
          
          // CRITICAL: Sync to global IMMEDIATELY after pushing to results (before DB insert)
          globalResults = [...results];
          // Record single transaction for the batch
          await safeInsertTransaction({
            token_id, user_id: userId, flywheel_type: "distribution",
            action: `Batch Reward Distribution (SOL) - ${batch.length} recipients`,
            amount_sol: batch.reduce((s, r) => s + r.amount_lamports, 0) / 1e9,
            recipient_address: batch.map(r => r.address).join(","),
            tx_signature: batchResult.signature,
            status: "success",
            details: { 
              network, 
              reward_token: "SOL",
              reward_token_symbol: "SOL",
              reward_token_name: "Solana",
              reward_token_logo: "https://raw.githubusercontent.com/solana-labs/token-list/main/assets/mainnet/So11111111111111111111111111111111111111112/logo.png",
              from_wallet: wallet.wallet_address,
              batch_size: batch.length,
              batch_index: batchIndex + 1,
              total_batches: batches.length,
              recipients: batch.map(r => ({ address: r.address, amount: r.amount_lamports / 1e9 })),
              auto_triggered: auto_triggered || false,
              flywheel_mode: flywheel_mode || flywheel_type.replace("auto_", ""),
            }
          });
        } else {
          const errorMsg = batchResult.error || "Transaction failed on-chain";
          logStep(`SOL BATCH ${batchIndex + 1} - FAILED (will retry later)`, {
            error: errorMsg,
            signature: batchResult.signature || null,
            on_chain_success: batchResult.onChainSuccess,
            logs: batchResult.logs,
            recipients_count: batch.length,
          });
          // Queue for retry instead of marking as failed immediately
          failedBatches.push({ batch, batchIndex, attempts: 1 });
        }
        
        // NOTE: globalResults already synced above for success case
        // For failed case, don't mark as "failed" yet since we'll retry
        
        // Longer delay between batches to avoid rate limiting
        if (batchIndex < batches.length - 1) {
          logStep(`SOL BATCH ${batchIndex + 1} - Waiting ${SOL_BATCH_DELAY_MS}ms before next batch...`);
          await sleep(SOL_BATCH_DELAY_MS);
        }
      }
      
      // RETRY FAILED BATCHES
      if (failedBatches.length > 0) {
        logStep(`===== RETRYING ${failedBatches.length} FAILED SOL BATCHES =====`);
        
        for (const failedItem of failedBatches) {
          let success = false;
          let lastError = "";
          
          for (let retry = 1; retry <= MAX_BATCH_RETRIES && !success; retry++) {
            logStep(`SOL BATCH ${failedItem.batchIndex + 1} - RETRY ${retry}/${MAX_BATCH_RETRIES}`, {
              recipients_count: failedItem.batch.length,
              delay_before: RETRY_DELAY_MS,
            });
            
            await sleep(RETRY_DELAY_MS);
            
            const blockhash = await getBlockhash(RPC_URL);
            const retryResult = await sendBatchSOLTransfer(RPC_URL, publicKey, privateKey, failedItem.batch, blockhash);
            
            if (retryResult.signature && retryResult.onChainSuccess) {
              success = true;
              logStep(`SOL BATCH ${failedItem.batchIndex + 1} - RETRY ${retry} SUCCESS`, {
                signature: retryResult.signature,
                recipients_count: failedItem.batch.length,
              });
              
              for (const r of failedItem.batch) {
                results.push({ 
                  recipient: r.address, 
                  signature: retryResult.signature, 
                  amount_sol: r.amount_lamports / 1e9,
                  batch_tx: true,
                  retry_attempt: retry
                });
              }
              
              await safeInsertTransaction({
                token_id, user_id: userId, flywheel_type: "distribution",
                action: `Batch Reward Distribution (SOL) RETRY ${retry} - ${failedItem.batch.length} recipients`,
                amount_sol: failedItem.batch.reduce((s, r) => s + r.amount_lamports, 0) / 1e9,
                recipient_address: failedItem.batch.map(r => r.address).join(","),
                tx_signature: retryResult.signature,
                status: "success",
                details: { 
                  network, 
                  reward_token: "SOL",
                  retry_attempt: retry,
                  batch_index: failedItem.batchIndex + 1,
                  auto_triggered: auto_triggered || false,
                }
              });
            } else {
              lastError = retryResult.error || "Transaction failed on-chain";
              logStep(`SOL BATCH ${failedItem.batchIndex + 1} - RETRY ${retry} FAILED`, { error: lastError });
            }
          }
          
          // If all retries failed, mark recipients as failed
          if (!success) {
            logStep(`SOL BATCH ${failedItem.batchIndex + 1} - ALL RETRIES EXHAUSTED`, {
              recipients_count: failedItem.batch.length,
              final_error: lastError,
            });
            for (const r of failedItem.batch) {
              results.push({ recipient: r.address, error: `Failed after ${MAX_BATCH_RETRIES} retries: ${lastError}`, amount_sol: r.amount_lamports / 1e9 });
            }
          }
          
          globalResults = [...results];
        }
      }
      
      logStep("===== SOL DISTRIBUTION COMPLETE =====", {
        total_results: results.length,
        successful: results.filter(r => r.signature).length,
        failed: results.filter(r => r.error).length,
        retried_batches: failedBatches.length,
      });
    }
    // ========== SPL TOKEN DISTRIBUTION (BATCHED) ==========
    else {
      logStep("===== SPL TOKEN DISTRIBUTION MODE =====", { reward_token_mint });
      
      const totalLamports = recipients.reduce((s, r) => s + r.amount_lamports, 0);
      const rewardTokenLabel = reward_token_symbol || reward_token_name || reward_token_mint?.slice(0, 8) || "Unknown token";
      
      logStep("SPL distribution config", {
        total_lamports: totalLamports,
        total_sol_equivalent: totalLamports / 1e9,
        reward_token_label: rewardTokenLabel,
        reward_token_symbol,
        recipients_count: recipients.length,
      });
      
      // Check minimum distribution threshold (0.05 SOL)
      if (totalLamports < MIN_TOTAL_DISTRIBUTION_LAMPORTS) {
        const amountSol = (totalLamports / 1e9).toFixed(6);
        const minSol = MIN_DISTRIBUTE_SOL.toFixed(4);
        const msg = `Distribution amount too small: ${amountSol} SOL - minimum is ${minSol} SOL`;
        const userAction = `Increase your distribution amount to at least ${minSol} SOL to proceed with ${rewardTokenLabel} distribution.`;
        
        logStep("ERROR: Distribution below minimum", { 
          needed_lamports: totalLamports, 
          min_lamports: MIN_TOTAL_DISTRIBUTION_LAMPORTS,
          amount_sol: amountSol,
          min_sol: minSol,
        });
        await safeInsertTransaction({
          token_id,
          user_id: userId,
          flywheel_type: "distribution",
          action: `Distribution Skipped: Amount too small`,
          amount_sol: totalLamports / 1e9,
          recipient_address: null,
          tx_signature: null,
          status: "skipped",
          details: { 
            network, 
            error: msg, 
            user_action: userAction,
            attempted_amount_sol: totalLamports / 1e9,
            min_amount_sol: MIN_DISTRIBUTE_SOL,
            recipients_count: recipients.length,
            reward_token_symbol: reward_token_symbol || null,
            reward_token_name: reward_token_name || null,
            reward_token_logo: reward_token_logo || null,
          },
        });
        return new Response(JSON.stringify({ 
          error: msg,
          user_action: userAction,
          success: false 
        }), { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } });
      }

      // STEP 1: Check EXISTING token balance first (from previous stuck swaps)
      logStep("Checking existing token balance...");
      let existingBalance = await getTokenBalance(RPC_URL, wallet.wallet_address, reward_token_mint!);
      const existingTokens = existingBalance?.amount || 0;
      const tokenDecimals = existingBalance?.decimals || 6; // Default to 6 if unknown
      
      logStep("Existing token balance check", {
        has_existing_balance: existingTokens > 0,
        existing_tokens_raw: existingTokens,
        existing_tokens_formatted: existingTokens / Math.pow(10, tokenDecimals),
        token_decimals: tokenDecimals,
        ata: existingBalance?.ata || null,
      });

      // STEP 2: On MAINNET, perform swap if needed (unless skip_swap is true)
      let swappedTokens = 0;
      const shouldSkipSwap = skip_swap === true;

      // IMPORTANT: For SPL distributions, we need SOL for:
      // 1. Transaction fees (~0.000005 SOL per tx)
      // 2. ATA creation rent (~0.00204 SOL per recipient without ATA)
      // 3. Swap input (if not skip_swap)
      
      // First, pre-check how many recipients need ATAs
      logStep("Pre-checking ATA requirements for all recipients...");
      let recipientsNeedingATACount = 0;
      const ATA_RENT_LAMPORTS = 2_039_280; // Exact rent-exempt minimum for token account
      
      // Quick parallel check for existing ATAs (sample first 10 to estimate, then full check)
      const sampleSize = Math.min(10, recipients.length);
      const sampleRecipients = recipients.slice(0, sampleSize);
      let sampleNeedingATA = 0;
      
      for (const r of sampleRecipients) {
        const existingATA = await getExistingATA(RPC_URL, r.address, reward_token_mint!);
        if (!existingATA) sampleNeedingATA++;
      }
      
      // Estimate total needing ATA based on sample
      const estimatedNeedingATA = Math.ceil((sampleNeedingATA / sampleSize) * recipients.length);
      const estimatedATACostLamports = estimatedNeedingATA * ATA_RENT_LAMPORTS;
      
      logStep("ATA requirements estimated", {
        sample_size: sampleSize,
        sample_needing_ata: sampleNeedingATA,
        estimated_total_needing_ata: estimatedNeedingATA,
        estimated_ata_cost_sol: estimatedATACostLamports / 1e9,
        ata_rent_per_account: ATA_RENT_LAMPORTS / 1e9,
      });
      
      // Calculate SOL needed:
      // - For swap: totalLamports (unless skip_swap)
      // - For ATA creation: estimatedATACostLamports
      // - For tx fees: ~0.005 SOL buffer for multiple transactions
      const TX_FEE_BUFFER_LAMPORTS = 5_000_000; // 0.005 SOL for tx fees
      const totalSolNeeded = (shouldSkipSwap ? 0 : totalLamports) + estimatedATACostLamports + TX_FEE_BUFFER_LAMPORTS;
      
      logStep("Checking SOL balance for fees/swap/ATA rent...");
      const splBalRes = await fetch(RPC_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "getBalance", params: [wallet.wallet_address] }),
      });
      const splBalData = await splBalRes.json();
      const splSolBalanceLamports = splBalData.result?.value || 0;
      
      logStep("SOL balance checked with ATA costs", {
        balance_lamports: splSolBalanceLamports,
        balance_sol: splSolBalanceLamports / 1e9,
        total_sol_needed: totalSolNeeded / 1e9,
        breakdown: {
          swap_input: shouldSkipSwap ? 0 : totalLamports / 1e9,
          ata_rent_estimated: estimatedATACostLamports / 1e9,
          tx_fee_buffer: TX_FEE_BUFFER_LAMPORTS / 1e9,
        },
        skip_swap: shouldSkipSwap,
      });

      // Check if we have enough SOL for everything
      if (splSolBalanceLamports < totalSolNeeded) {
        const balanceSol = splSolBalanceLamports / 1e9;
        const neededSol = totalSolNeeded / 1e9;
        const shortfall = neededSol - balanceSol;
        
        const msg = `Insufficient SOL for distribution. You have ${balanceSol.toFixed(6)} SOL but need ~${neededSol.toFixed(6)} SOL (${shouldSkipSwap ? "" : `${(totalLamports/1e9).toFixed(4)} for swap + `}${(estimatedATACostLamports/1e9).toFixed(4)} for ${estimatedNeedingATA} ATA creations + ${(TX_FEE_BUFFER_LAMPORTS/1e9).toFixed(4)} for fees).`;
        const userActionRequired = `Deposit at least ${(shortfall + 0.002).toFixed(4)} SOL to your dev wallet to cover ATA rent costs.`;

        await safeInsertTransaction({
          token_id,
          user_id: userId,
          flywheel_type: "distribution",
          action: `Distribution Skipped: Insufficient SOL for ATA rent`,
          amount_sol: totalLamports / 1e9,
          recipient_address: null,
          tx_signature: null,
          status: "skipped",
          details: {
            network,
            error: msg,
            user_action: userActionRequired,
            balance_sol: balanceSol,
            needed_sol: neededSol,
            shortfall_sol: shortfall,
            estimated_ata_count: estimatedNeedingATA,
            ata_rent_total: estimatedATACostLamports / 1e9,
            skip_swap: shouldSkipSwap,
            reward_token_symbol: reward_token_symbol || null,
            reward_token_name: reward_token_name || null,
            reward_token_logo: reward_token_logo || null,
            recipients_count: recipients.length,
          },
        });

        logStep("INSUFFICIENT SOL BALANCE (including ATA rent) - Distribution skipped", {
          balance_sol: balanceSol,
          needed_sol: neededSol,
          shortfall_sol: shortfall,
          estimated_ata_count: estimatedNeedingATA,
          user_action: userActionRequired,
        });

        return new Response(
          JSON.stringify({
            success: false,
            code: "INSUFFICIENT_SOL_FOR_ATA",
            error: msg,
            user_action: userActionRequired,
            balance: balanceSol,
            needed: neededSol,
            shortfall: shortfall,
            estimated_ata_count: estimatedNeedingATA,
          }),
          { headers: { ...corsHeaders, "Content-Type": "application/json" } },
        );
      }
      
      // Calculate spendable for swap (balance minus ATA costs and fees)
      const spendableForSwapLamports = Math.max(0, splSolBalanceLamports - estimatedATACostLamports - TX_FEE_BUFFER_LAMPORTS);
      const spendableSol = spendableForSwapLamports / 1e9;
      
      logStep("Spendable SOL for swap calculated", {
        total_balance: splSolBalanceLamports / 1e9,
        reserved_for_ata: estimatedATACostLamports / 1e9,
        reserved_for_fees: TX_FEE_BUFFER_LAMPORTS / 1e9,
        spendable_for_swap: spendableSol,
      });

      // AUTO-SCALE: If requested amount > spendable for swap, scale down
      let actualSwapLamports = totalLamports;
      let scaleFactor = 1.0;
      
      if (!shouldSkipSwap && spendableForSwapLamports < totalLamports) {
        scaleFactor = spendableForSwapLamports / totalLamports;
        actualSwapLamports = spendableForSwapLamports;
        
        logStep("AUTO-SCALE: Reducing distribution to match available balance (after ATA reserve)", {
          original_lamports: totalLamports,
          original_sol: totalLamports / 1e9,
          scaled_lamports: actualSwapLamports,
          scaled_sol: actualSwapLamports / 1e9,
          scale_factor: scaleFactor,
          reason: "balance minus ATA rent and fee reserve",
        });
        
        // Scale down all recipient amounts proportionally
        for (const r of recipients) {
          r.amount_lamports = Math.floor(r.amount_lamports * scaleFactor);
        }
        
        // Recalculate total after scaling
        const newTotalLamports = recipients.reduce((s, r) => s + r.amount_lamports, 0);
        logStep("Recipients scaled", {
          new_total_lamports: newTotalLamports,
          new_total_sol: newTotalLamports / 1e9,
          recipients_count: recipients.length,
        });
      }

      if (shouldSkipSwap) {
        logStep("JUPITER SWAP - SKIPPED (skip_swap=true)", {
          reason: "Caller requested to use existing token balance instead of swapping",
          existing_tokens: existingTokens,
          existing_tokens_formatted: existingTokens / Math.pow(10, tokenDecimals),
        });
      } else if (isMainnet && reward_token_mint !== WSOL_MINT) {
        const MIN_JUPITER_SWAP_LAMPORTS = 1_000_000; // 0.001 SOL minimum for swap
        
        if (totalLamports >= MIN_JUPITER_SWAP_LAMPORTS) {
          logStep("JUPITER SWAP - Starting", {
            input_lamports: totalLamports,
            input_sol: totalLamports / 1e9,
            output_token: rewardTokenLabel,
            output_mint: reward_token_mint,
          });

          const logSwapFailure = async (stage: string, error: string, extra: Record<string, unknown> = {}) => {
            logStep(`JUPITER SWAP - ${stage} FAILED`, { error, ...extra });
            await safeInsertTransaction({
              token_id,
              user_id: userId,
              flywheel_type: "swap",
              action: `Jupiter ${stage} Failed: SOL → ${rewardTokenLabel}`,
              amount_sol: totalLamports / 1e9,
              recipient_address: reward_token_mint,
              tx_signature: null,
              status: "failed",
              details: {
                network,
                error,
                from_wallet: wallet.wallet_address,
                reward_token_symbol: reward_token_symbol || null,
                reward_token_name: reward_token_name || null,
                reward_token_logo: reward_token_logo || null,
                ...extra,
              },
            });
          };

          // Use high slippage (10%) for low-liquidity/low-mcap tokens
          const quoteUrl = `${JUPITER_QUOTE_API}?inputMint=${WSOL_MINT}&outputMint=${reward_token_mint}&amount=${totalLamports}&slippageBps=1000`;
          logStep("JUPITER SWAP - Requesting quote...", { quote_url: quoteUrl.slice(0, 100) + "..." });

          let quote: any;
          try {
            const { json } = await fetchJsonWithRetry(
              quoteUrl, 
              { headers: { "x-api-key": JUPITER_API_KEY } }, 
              { label: "Jupiter quote" }
            );
            quote = json;
            logStep("JUPITER SWAP - Quote received", { 
              has_quote: !!quote,
              out_amount: quote?.outAmount,
              price_impact: quote?.priceImpactPct,
            });
          } catch (e: any) {
            const msg = String(e?.message || e);
            await logSwapFailure("Quote", msg, { quote_url: quoteUrl });
            // Don't return - continue with existing balance if available
            if (existingTokens === 0) {
              return new Response(
                JSON.stringify({
                  success: false,
                  code: "JUPITER_QUOTE_FAILED",
                  error: `Jupiter quote request failed: ${msg}`,
                  details: { message: msg },
                }),
                { headers: { ...corsHeaders, "Content-Type": "application/json" } }
              );
            }
            logStep("JUPITER SWAP - Quote failed but have existing balance - continuing");
          }

          if (quote) {
            const quoteError = quote?.error || quote?.message || quote?.errorMessage;
            const normalizedQuote = normalizeJupiterQuote(quote);
            const outAmountStr = normalizedQuote.outAmount;
            const isNoRouteError = quoteError === "Could not find any route" || quote?.errorCode === "COULD_NOT_FIND_ANY_ROUTE";

            if (isNoRouteError) {
              // Jupiter has no route - try PumpPortal for pump.fun bonding curve swap
              logStep("JUPITER SWAP - No route found, trying PumpPortal for bonding curve swap...", {
                quote_error: quoteError,
                error_code: quote?.errorCode,
              });

              // Call PumpPortal API with retry logic for "NotEnoughTokensToBuy" (bonding curve too thin)
              let pumpPortalSuccess = false;
              let pumpPortalSignature: string | null = null;
              let amountSol = totalLamports / 1e9;
              const maxPumpAttempts = 4;
              let lastPumpError: { error?: string; logs?: unknown } | null = null;

              for (let attempt = 1; attempt <= maxPumpAttempts && !pumpPortalSuccess; attempt++) {
                try {
                  logStep(`PUMPPORTAL SWAP - Attempt ${attempt}/${maxPumpAttempts}`, {
                    amount_sol: amountSol,
                    mint: reward_token_mint,
                    pool: "pump",
                  });

                  const pumpPortalBody = {
                    publicKey: wallet.wallet_address,
                    action: "buy",
                    mint: reward_token_mint,
                    denominatedInSol: "true",
                    amount: amountSol,
                    slippage: 20, // 20% slippage for bonding curve
                    priorityFee: 0.0005,
                    pool: "pump",
                  };

                  const pumpRes = await fetch(PUMPPORTAL_TRADE_API, {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify(pumpPortalBody),
                  });

                  if (pumpRes.status !== 200) {
                    const errorText = await pumpRes.text();
                    lastPumpError = { error: `API ${pumpRes.status}: ${errorText.slice(0, 500)}` };
                    logStep("PUMPPORTAL SWAP - API error", { status: pumpRes.status, error: errorText.slice(0, 500) });
                    break; // API error → don't retry
                  }

                  const pumpTxBytes = new Uint8Array(await pumpRes.arrayBuffer());
                  logStep("PUMPPORTAL SWAP - Transaction received, signing...", { tx_size: pumpTxBytes.length });

                  const messageStart = 1 + 64;
                  if (pumpTxBytes.length <= messageStart) {
                    lastPumpError = { error: `Invalid tx format (size=${pumpTxBytes.length})` };
                    logStep("PUMPPORTAL SWAP - Invalid transaction format", { tx_size: pumpTxBytes.length });
                    break;
                  }

                  const messageToSign = pumpTxBytes.slice(messageStart);
                  const pumpSig = await ed.signAsync(messageToSign, privateKey);

                  const signedPumpTx = new Uint8Array(pumpTxBytes.length);
                  signedPumpTx.set(pumpTxBytes);
                  signedPumpTx.set(pumpSig, 1);

                  logStep("PUMPPORTAL SWAP - Sending signed transaction...");
                  const pumpResult = await sendTransaction(RPC_URL, btoa(String.fromCharCode(...signedPumpTx)));

                  if (pumpResult.signature && pumpResult.onChainSuccess !== false) {
                    pumpPortalSuccess = true;
                    pumpPortalSignature = pumpResult.signature;

                    swap_provider = "pumpportal";
                    swap_signature = pumpPortalSignature;
                    swap_input_sol = amountSol;

                    logStep("PUMPPORTAL SWAP - SUCCESS", { signature: pumpPortalSignature, amount_sol: amountSol });

                    await safeInsertTransaction({
                      token_id,
                      user_id: userId,
                      flywheel_type: "swap",
                      action: `PumpPortal Swap: SOL → ${rewardTokenLabel}`,
                      amount_sol: amountSol,
                      recipient_address: reward_token_mint,
                      tx_signature: pumpPortalSignature,
                      status: "success",
                      details: {
                        network,
                        swap_provider: "pumpportal",
                        swap_pool: "pump",
                        swap_input_mint: WSOL_MINT,
                        swap_output_mint: reward_token_mint,
                        swap_input_amount: amountSol,
                        input_token: "SOL",
                        output_token: rewardTokenLabel,
                        reward_token_symbol: reward_token_symbol || null,
                        reward_token_name: reward_token_name || null,
                        reward_token_logo: reward_token_logo || null,
                        from_wallet: wallet.wallet_address,
                        auto_triggered: auto_triggered || false,
                      },
                    });

                    logStep("PUMPPORTAL SWAP - Waiting 3s for swap to settle...");
                    await sleep(3000);
                    break;
                  }

                  // Transaction failed on-chain
                  lastPumpError = { error: pumpResult.error, logs: pumpResult.logs };
                  logStep("PUMPPORTAL SWAP - Transaction failed on-chain", { error: pumpResult.error, logs: pumpResult.logs });

                  // Check if it's "NotEnoughTokensToBuy" (error 6021 / 0x1785)
                  const logsStr = Array.isArray(pumpResult.logs) ? pumpResult.logs.join("\n") : "";
                  const isNotEnoughTokens =
                    (pumpResult.error && String(pumpResult.error).includes("NotEnoughTokensToBuy")) ||
                    logsStr.includes("NotEnoughTokensToBuy") ||
                    logsStr.includes("Error Number: 6021") ||
                    logsStr.includes("custom program error: 0x1785");

                  if (isNotEnoughTokens && attempt < maxPumpAttempts) {
                    const nextAmount = Math.max(amountSol * 0.5, 0.001);
                    logStep("PUMPPORTAL SWAP - Bonding curve too thin, retrying with smaller amount", {
                      prev_amount_sol: amountSol,
                      next_amount_sol: nextAmount,
                    });
                    amountSol = nextAmount;
                    await sleep(1500);
                    continue;
                  }

                  break; // Other error or max attempts reached
                } catch (pumpErr: any) {
                  lastPumpError = { error: String(pumpErr?.message || pumpErr) };
                  logStep("PUMPPORTAL SWAP - Exception", { error: String(pumpErr?.message || pumpErr) });
                  break;
                }
              }

              // If PumpPortal also failed and no existing balance, return a clear JSON response
              if (!pumpPortalSuccess && existingTokens === 0) {
                const msg = "No swap route available. Jupiter has no route and PumpPortal swap failed. The bonding curve may not have enough tokens for this amount.";
                await logSwapFailure("Quote", msg, { quote_url: quoteUrl, quote, pumpportal_last_error: lastPumpError });
                return new Response(
                  JSON.stringify({
                    success: false,
                    code: "NO_SWAP_ROUTE",
                    error: msg,
                    details: {
                      jupiter: { error: quoteError, errorCode: quote?.errorCode },
                      pumpportal: lastPumpError,
                      mint: reward_token_mint,
                    },
                    hint: "Try a smaller distribution amount, use SOL as reward token, or fund the wallet with the reward token and use skip_swap=true.",
                  }),
                  { headers: { ...corsHeaders, "Content-Type": "application/json" } }
                );
              }
            } else if (quoteError || outAmountStr === undefined) {
              const msg = `Jupiter quote failed: ${quoteError || "No output amount"}`;
              await logSwapFailure("Quote", msg, { quote_url: quoteUrl, quote });
              if (existingTokens === 0) {
                return new Response(
                  JSON.stringify({
                    success: false,
                    code: "JUPITER_QUOTE_FAILED",
                    error: msg,
                    details: quote,
                  }),
                  { headers: { ...corsHeaders, "Content-Type": "application/json" } }
                );
              }
              logStep("JUPITER SWAP - Quote failed but have existing balance - continuing");
            } else {
              logStep("JUPITER SWAP - Quote OK", {
                input_lamports: totalLamports,
                output_tokens: outAmountStr,
                rate: parseInt(outAmountStr) / totalLamports,
              });

              const swapBody = {
                quoteResponse: normalizedQuote.quoteResponse,
                userPublicKey: wallet.wallet_address,
                wrapAndUnwrapSol: true,
                wrapUnwrapSOL: true,
                dynamicComputeUnitLimit: true,
                prioritizationFeeLamports: "auto",
              };

              logStep("JUPITER SWAP - Requesting swap transaction...");

              let swapData: any;
              try {
                const { json } = await fetchJsonWithRetry(
                  JUPITER_SWAP_API,
                  {
                    method: "POST",
                    headers: { "Content-Type": "application/json", "x-api-key": JUPITER_API_KEY },
                    body: JSON.stringify(swapBody),
                  },
                  { label: "Jupiter swap" }
                );
                swapData = json;
                logStep("JUPITER SWAP - Swap transaction received", {
                  has_swap_transaction: !!swapData?.swapTransaction,
                  has_error: !!swapData?.error,
                });
              } catch (e: any) {
                const msg = String(e?.message || e);
                await logSwapFailure("Swap", msg, { swap_url: JUPITER_SWAP_API, quote_url: quoteUrl });
                  if (existingTokens === 0) {
                    return new Response(
                      JSON.stringify({
                        success: false,
                        code: "JUPITER_SWAP_REQUEST_FAILED",
                        error: `Jupiter swap request failed: ${msg}`,
                        details: { message: msg },
                      }),
                      { headers: { ...corsHeaders, "Content-Type": "application/json" } }
                    );
                  }
                logStep("JUPITER SWAP - Swap request failed but have existing balance - continuing");
              }

              if (swapData && !swapData.error && swapData.swapTransaction) {
                logStep("JUPITER SWAP - Signing transaction...");

                const swapTxBytes = Uint8Array.from(atob(swapData.swapTransaction), (c) => c.charCodeAt(0));
                const swapSig = await ed.signAsync(swapTxBytes.slice(65), privateKey);

                const signedSwapTx = new Uint8Array(swapTxBytes.length);
                signedSwapTx.set(swapTxBytes);
                signedSwapTx.set(swapSig, 1);

                logStep("JUPITER SWAP - Sending signed transaction...");
                const swapResult = await sendTransaction(RPC_URL, btoa(String.fromCharCode(...signedSwapTx)));

                if (swapResult.signature) {
                  logStep("JUPITER SWAP - SUCCESS", {
                    signature: swapResult.signature,
                    tokens_received: outAmountStr,
                  });
                  swappedTokens = parseInt(outAmountStr, 10);

                  // Swap metadata for response
                  swap_provider = "jupiter";
                  swap_signature = swapResult.signature;
                  swap_input_sol = totalLamports / 1e9;

                  await safeInsertTransaction({
                    token_id,
                    user_id: userId,
                    flywheel_type: "swap",
                    action: `Jupiter Swap: SOL → ${rewardTokenLabel}`,
                    amount_sol: totalLamports / 1e9,
                    recipient_address: reward_token_mint,
                    tx_signature: swapResult.signature,
                    status: "success",
                    details: {
                      network,
                      swap_input_mint: WSOL_MINT,
                      swap_output_mint: reward_token_mint,
                      swap_input_amount: totalLamports / 1e9,
                      input_token: "SOL",
                      output_token: rewardTokenLabel,
                      reward_token_symbol: reward_token_symbol || null,
                      reward_token_name: reward_token_name || null,
                      reward_token_logo: reward_token_logo || null,
                      quote_url: quoteUrl,
                      from_wallet: wallet.wallet_address,
                      auto_triggered: auto_triggered || false,
                    },
                  });

                  logStep("JUPITER SWAP - Waiting 3s for swap to settle...");
                  await sleep(3000); // Wait for swap to settle
                } else {
                  const msg = `Swap transaction failed: ${swapResult.error}`;
                  await logSwapFailure("Send", msg, { 
                    swap_url: JUPITER_SWAP_API, 
                    quote_url: quoteUrl,
                    raw_error: swapResult.rawError,
                    rpc_logs: swapResult.logs,
                  });
                  if (existingTokens === 0) {
                    return new Response(
                      JSON.stringify({
                        success: false,
                        code: "JUPITER_SWAP_SEND_FAILED",
                        error: msg,
                        details: { raw_error: swapResult.rawError, rpc_logs: swapResult.logs },
                      }),
                      { headers: { ...corsHeaders, "Content-Type": "application/json" } }
                    );
                  }
                  logStep("JUPITER SWAP - Tx failed but have existing balance - continuing");
                }
              } else if (swapData?.error) {
                const msg = `Jupiter swap failed: ${swapData.error}`;
                await logSwapFailure("Swap", msg, { swap_url: JUPITER_SWAP_API, quote_url: quoteUrl, swapData });
                if (existingTokens === 0) {
                  return new Response(
                    JSON.stringify({
                      success: false,
                      code: "JUPITER_SWAP_FAILED",
                      error: msg,
                      details: swapData,
                    }),
                    { headers: { ...corsHeaders, "Content-Type": "application/json" } }
                  );
                }
              }
            }
          }
        } else {
          logStep("JUPITER SWAP - Skipped (amount too small)", {
            amount_lamports: totalLamports,
            min_required: MIN_JUPITER_SWAP_LAMPORTS,
          });
        }
      }

      // STEP 3: Get final token balance (existing + newly swapped)
      // ALWAYS check RPC for actual wallet balance - this ensures we use whatever tokens are available
      // even if swap failed or was skipped
      logStep("Determining final token balance...");
      
      let tokenBalance: { amount: number; decimals: number; ata: string } | null = null;
      
      // Always check actual RPC balance first - this is the source of truth
      logStep("Checking actual wallet token balance via RPC...");
      
      const maxBalanceRetries = 5;
      const balanceRetryDelayMs = 2000;
      
      for (let attempt = 1; attempt <= maxBalanceRetries; attempt++) {
        tokenBalance = await getTokenBalance(RPC_URL, wallet.wallet_address, reward_token_mint!);
        
        if (tokenBalance && tokenBalance.amount > 0) {
          logStep(`Token balance found on attempt ${attempt}`, {
            amount_raw: tokenBalance.amount,
            amount_formatted: tokenBalance.amount / Math.pow(10, tokenBalance.decimals),
            decimals: tokenBalance.decimals,
            ata: tokenBalance.ata,
          });
          break;
        }
        
        if (attempt < maxBalanceRetries) {
          logStep(`No token balance found (attempt ${attempt}/${maxBalanceRetries}), retrying...`);
          await sleep(balanceRetryDelayMs);
        }
      }
      
      // If we swapped tokens, ensure we use the swapped amount if RPC shows less
      // This can happen if the RPC hasn't caught up yet with the swap
      if (swappedTokens > 0 && tokenBalance) {
        const swappedAmount = swappedTokens + existingTokens;
        const rpcAmount = tokenBalance.amount;
        
        if (swappedAmount > rpcAmount) {
          logStep("Using swap amount (RPC shows less)", {
            swap_amount: swappedAmount / Math.pow(10, tokenDecimals),
            rpc_amount: rpcAmount / Math.pow(10, tokenBalance.decimals),
            using: "swap_amount",
          });
          
          // Update tokenBalance to use the swap amount
          tokenBalance = {
            amount: swappedAmount,
            decimals: tokenDecimals,
            ata: tokenBalance.ata,
          };
        }
      }
      
      // If RPC check failed but we know we swapped tokens, calculate ATA and use swap amount
      if ((!tokenBalance || tokenBalance.amount === 0) && swappedTokens > 0) {
        logStep("RPC balance check failed but swap was successful - using swap amount", {
          swapped_tokens_formatted: swappedTokens / Math.pow(10, tokenDecimals),
          existing_tokens_formatted: existingTokens / Math.pow(10, tokenDecimals),
        });
        
        // Get the ATA address for our wallet
        const walletPubkey = decodeBase58(wallet.wallet_address);
        const mintPubkey = decodeBase58(reward_token_mint!);
        const tokenProgramForATA = decodeBase58(await getMintTokenProgramId(RPC_URL, reward_token_mint!));
        const walletATA = await getATAAddress(walletPubkey, mintPubkey, tokenProgramForATA);
        
        tokenBalance = {
          amount: swappedTokens + existingTokens,
          decimals: tokenDecimals,
          ata: encodeBase58(walletATA),
        };
        
        logStep("Token balance set from swap response", {
          amount_formatted: tokenBalance.amount / Math.pow(10, tokenBalance.decimals),
          decimals: tokenBalance.decimals,
        });
      }

      // Final check - if still no balance, return error
      if (!tokenBalance || tokenBalance.amount === 0) {
        const swapFailed = isMainnet && reward_token_mint !== WSOL_MINT && swappedTokens === 0;
        const errorMsg = swapFailed 
          ? `Swap failed and wallet has no existing balance. Please check wallet balance manually.`
          : `Wallet has no balance of this token. Please fund the wallet first.`;
        
        logStep("ERROR: Wallet has no balance after all retries", {
          swap_was_attempted: isMainnet && reward_token_mint !== WSOL_MINT,
          swap_succeeded: swappedTokens > 0,
        });
        
        return new Response(
          JSON.stringify({
            success: false,
            code: "NO_TOKEN_BALANCE",
            error: errorMsg,
          }),
          { headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }

      const totalTokensFormatted = tokenBalance.amount / Math.pow(10, tokenBalance.decimals);
      logStep("Final token balance confirmed", {
        balance: totalTokensFormatted,
        token_symbol: rewardTokenLabel,
        source: swappedTokens > 0 ? "swap" : "wallet",
      });

      const finalTokenDecimals = tokenBalance.decimals;
      const sourceATA = decodeBase58(tokenBalance.ata);
      const mint = decodeBase58(reward_token_mint!);
      
      // IMPORTANT: Get the token program ID that OWNS the source ATA, not just the mint's program
      // This ensures we use the correct program for transfers
      logStep("Getting token program ID from source ATA owner...");
      
      // First, get what the mint says its token program is
      const mintTokenProgramIdB58 = await getMintTokenProgramId(RPC_URL, reward_token_mint!);
      
      // Verify the source ATA exists and get its actual token program owner
      const sourceATAInfo = await getExistingATA(RPC_URL, wallet.wallet_address, reward_token_mint!);
      
      // Use the token program from the actual ATA if available, otherwise use the mint's program
      const tokenProgramIdB58 = sourceATAInfo?.tokenProgram || mintTokenProgramIdB58;
      const tokenProgramId = decodeBase58(tokenProgramIdB58);
      
      // Check for Token-2022 extensions (transfer hook)
      let extraAccounts: { pubkey: Uint8Array; isSigner: boolean; isWritable: boolean }[] = [];
      const isToken2022 = tokenProgramIdB58 === TOKEN_2022_PROGRAM_ID_B58;
      
      if (isToken2022) {
        logStep("Token-2022 detected, checking for transfer hook extension...");
        const mintInfo = await getToken2022MintInfo(RPC_URL, reward_token_mint!);
        
        if (mintInfo?.hasTransferHook && mintInfo.transferHookProgramId) {
          logStep("Transfer hook found, fetching extra account metas...", {
            hook_program: mintInfo.transferHookProgramId,
          });
          extraAccounts = await fetchExtraAccountMetas(RPC_URL, reward_token_mint!, mintInfo.transferHookProgramId);
          logStep("Extra accounts loaded for transfer hook", { count: extraAccounts.length });
        } else {
          logStep("No transfer hook on this Token-2022 mint");
        }
      }
      
      logStep("Token program identified", { 
        token_program: tokenProgramIdB58,
        from_source: sourceATAInfo ? "source_ata_owner" : "mint_account",
        mint_program: mintTokenProgramIdB58,
        source_ata: tokenBalance.ata,
        is_token_2022: isToken2022,
        has_extra_accounts: extraAccounts.length > 0,
      });
      
      // Prepare recipients with ATAs
      logStep("Checking ATAs for all recipients...");
      const recipientsWithATAs: { address: string; destATA: Uint8Array; tokenAmount: number; needsATA: boolean }[] = [];
      const recipientsNeedingATA: { address: string; tokenAmount: number }[] = [];
      let zeroAmountSkipped = 0;

      // Calculate total weight for proportional distribution
      // If we have percentage_weight, use that; otherwise use amount_lamports
      const usePercentageWeight = recipients.some((r: any) => r.percentage_weight !== undefined);
      const totalWeight = usePercentageWeight 
        ? recipients.reduce((s: number, r: any) => s + (r.percentage_weight || 0), 0)
        : totalLamports;
      
      // Calculate human-readable token amount for display
      const totalTokensToDistribute = tokenBalance.amount / Math.pow(10, tokenBalance.decimals);
      
      logStep("🚀 DISTRIBUTION STARTING", {
        total_tokens: totalTokensToDistribute,
        token_symbol: rewardTokenLabel,
        recipients_count: recipients.length,
        input_sol: totalLamports / 1e9,
        swap_provider: swap_provider || "none",
      });
      
      logStep("Distribution calculation", {
        use_percentage_weight: usePercentageWeight,
        total_weight: totalWeight,
        total_lamports: totalLamports,
        token_balance_to_distribute: tokenBalance.amount,
        token_balance_formatted: totalTokensToDistribute,
      });

      for (let i = 0; i < recipients.length; i++) {
        const r = recipients[i] as any;
        
        // Calculate token amount based on weight
        const weight = usePercentageWeight ? (r.percentage_weight || 0) : r.amount_lamports;
        const tokenAmount = Math.floor((weight / totalWeight) * tokenBalance.amount);
        
        if (tokenAmount === 0) {
          zeroAmountSkipped++;
          results.push({ recipient: r.address, skipped: true, skipped_reason: "below_minimum_threshold", amount_sol: r.amount_lamports / 1e9, amount_tokens: 0 });
          continue;
        }

        const existingATAInfo = await getExistingATA(RPC_URL, r.address, reward_token_mint!);
        
        if (existingATAInfo) {
          recipientsWithATAs.push({
            address: r.address,
            destATA: decodeBase58(existingATAInfo.ata),
            tokenAmount,
            needsATA: false
          });
        } else {
          recipientsNeedingATA.push({ address: r.address, tokenAmount });
        }
        
        // Log progress every 50 recipients
        if ((i + 1) % 50 === 0) {
          logStep(`ATA check progress: ${i + 1}/${recipients.length}`);
        }
      }

      logStep("ATA check complete", {
        with_ata: recipientsWithATAs.length,
        needs_ata: recipientsNeedingATA.length,
        zero_amount_skipped: zeroAmountSkipped,
        total_checked: recipients.length,
      });

      // Process recipients needing ATA creation in BATCHES (ATA + transfer in same tx per recipient)
      if (recipientsNeedingATA.length > 0) {
        const ataBatches = chunkArray(recipientsNeedingATA, ATA_BATCH_SIZE);
        logStep("Starting BATCHED ATA creation + transfers", {
          total_needing_ata: recipientsNeedingATA.length,
          batch_count: ataBatches.length,
          batch_size: ATA_BATCH_SIZE,
        });

        for (let batchIdx = 0; batchIdx < ataBatches.length; batchIdx++) {
          const batch = ataBatches[batchIdx];
          try {
            logStep(`ATA BATCH ${batchIdx + 1}/${ataBatches.length} - Preparing ${batch.length} ATAs + transfers`, {
              recipients: batch.map(r => r.address.slice(0, 12) + "..."),
              total_tokens: batch.reduce((s, r) => s + r.tokenAmount, 0) / Math.pow(10, finalTokenDecimals),
            });
            
            const blockhash = await getBlockhash(RPC_URL);
            
            // Build all instructions for this batch
            const instructions: {
              programId: Uint8Array;
              keys: { pubkey: Uint8Array; isSigner: boolean; isWritable: boolean }[];
              data: Uint8Array;
            }[] = [];
            
            const batchRecipientData: { address: string; destATA: Uint8Array; tokenAmount: number }[] = [];
            
            const isToken2022 = tokenProgramIdB58 === TOKEN_2022_PROGRAM_ID_B58;
            
            for (const r of batch) {
              const recipient = decodeBase58(r.address);
              const { instruction: createATAIx, destATA } = await createATAInstruction(publicKey, recipient, mint, tokenProgramId);
              
              // Add ATA creation instruction
              instructions.push(createATAIx);
              
              // Add transfer instruction - use TransferChecked for Token-2022
              if (isToken2022) {
                instructions.push({
                  programId: tokenProgramId,
                  keys: [
                    { pubkey: sourceATA, isSigner: false, isWritable: true },
                    { pubkey: mint, isSigner: false, isWritable: false },
                    { pubkey: destATA, isSigner: false, isWritable: true },
                    { pubkey: publicKey, isSigner: true, isWritable: false },
                  ],
                  data: createSPLTransferCheckedInstruction(BigInt(r.tokenAmount), finalTokenDecimals),
                });
              } else {
                instructions.push({
                  programId: tokenProgramId,
                  keys: [
                    { pubkey: sourceATA, isSigner: false, isWritable: true },
                    { pubkey: destATA, isSigner: false, isWritable: true },
                    { pubkey: publicKey, isSigner: true, isWritable: false },
                  ],
                  data: createSPLTransferInstruction(BigInt(r.tokenAmount)),
                });
              }
              
              batchRecipientData.push({ address: r.address, destATA, tokenAmount: r.tokenAmount });
            }
            
            // Compile and send single transaction with all instructions
            const message = compileMessage(publicKey, blockhash, instructions);
            const sig = await ed.signAsync(message, privateKey);
            
            const tx = new Uint8Array(1 + 64 + message.length);
            tx[0] = 1;
            tx.set(sig, 1);
            tx.set(message, 65);
            
            logStep(`ATA BATCH ${batchIdx + 1} - Sending transaction with ${instructions.length} instructions...`);
            const txResult = await sendTransaction(RPC_URL, btoa(String.fromCharCode(...tx)));
            
            if (txResult.signature && txResult.onChainSuccess) {
              logStep(`ATA BATCH ${batchIdx + 1} - SUCCESS (confirmed on-chain)`, {
                signature: txResult.signature,
                recipients_count: batch.length,
                instructions_count: instructions.length,
                total_tokens: batch.reduce((s, r) => s + r.tokenAmount, 0) / Math.pow(10, finalTokenDecimals),
              });
              
              for (const r of batchRecipientData) {
                results.push({
                  recipient: r.address,
                  signature: txResult.signature,
                  amount_sol: (r.tokenAmount / tokenBalance.amount) * totalLamports / 1e9,
                  amount_tokens: r.tokenAmount / Math.pow(10, finalTokenDecimals),
                  ata_created: true,
                  batch_tx: true
                });
              }
              
              // CRITICAL: Sync to global IMMEDIATELY after pushing to results (before DB insert)
              // This ensures shutdown handler has the latest data even if DB insert times out
              globalResults = [...results];
              await safeInsertTransaction({
                token_id,
                user_id: userId,
                flywheel_type: "distribution",
                action: `Batch ATA + Distribution (${rewardTokenLabel}) - ${batch.length} recipients`,
                amount_sol: batch.reduce((s, r) => s + (r.tokenAmount / tokenBalance.amount) * totalLamports, 0) / 1e9,
                amount_tokens: batch.reduce((s, r) => s + r.tokenAmount, 0) / Math.pow(10, finalTokenDecimals),
                recipient_address: batch.map(r => r.address).join(","),
                tx_signature: txResult.signature,
                status: "success",
                details: {
                  network,
                  reward_token: reward_token_mint,
                  reward_token_symbol: reward_token_symbol || null,
                  reward_token_name: reward_token_name || null,
                  reward_token_logo: reward_token_logo || null,
                  token_program_id: tokenProgramIdB58,
                  ata_created: true,
                  batch_size: batch.length,
                  batch_index: batchIdx + 1,
                  total_batches: ataBatches.length,
                  auto_triggered: auto_triggered || false,
                  flywheel_mode: flywheel_mode || flywheel_type.replace("auto_", ""),
                },
              });
            } else {
              const errorMsg = txResult.error || "Transaction failed on-chain";
              logStep(`ATA BATCH ${batchIdx + 1} - FAILED`, {
                error: errorMsg,
                signature: txResult.signature || null,
                on_chain_success: txResult.onChainSuccess,
                raw_error: txResult.rawError,
                logs: txResult.logs,
              });
              
              for (const r of batch) {
                results.push({
                  recipient: r.address,
                  error: errorMsg,
                  amount_sol: 0,
                  amount_tokens: r.tokenAmount / Math.pow(10, finalTokenDecimals)
                });
              }
            }
            
            // Delay between ATA batches
            // NOTE: globalResults already synced above after pushing results
            
            if (batchIdx < ataBatches.length - 1) {
              logStep(`ATA BATCH ${batchIdx + 1} - Waiting ${SPL_BATCH_DELAY_MS}ms...`);
              await sleep(SPL_BATCH_DELAY_MS);
            }
          } catch (e: any) {
            logStep(`ATA BATCH ${batchIdx + 1} - EXCEPTION`, { error: e.message });
            for (const r of batch) {
              results.push({ recipient: r.address, error: e.message, amount_sol: 0 });
            }
            globalResults = [...results];
          }
        }
      }

      // Batch process recipients with existing ATAs
      if (recipientsWithATAs.length > 0) {
        const batches = chunkArray(recipientsWithATAs, SPL_BATCH_SIZE);
        logStep("Starting SPL batch transfers for recipients with existing ATAs", {
          total_recipients: recipientsWithATAs.length,
          batch_count: batches.length,
          batch_size: SPL_BATCH_SIZE,
        });

        // Track failed SPL batches for retry
        const failedSPLBatches: { batch: typeof batches[0]; batchIndex: number }[] = [];

        for (let batchIndex = 0; batchIndex < batches.length; batchIndex++) {
          const batch = batches[batchIndex];
          const batchTokenAmount = batch.reduce((s, r) => s + r.tokenAmount, 0);
          
          logStep(`SPL BATCH ${batchIndex + 1}/${batches.length} - Preparing`, {
            recipients_count: batch.length,
            total_tokens: batchTokenAmount / Math.pow(10, finalTokenDecimals),
            first_recipient: batch[0]?.address?.slice(0, 12) + "...",
          });
          
          logStep(`SPL BATCH ${batchIndex + 1} - Fetching blockhash...`);
          const blockhash = await getBlockhash(RPC_URL);
          
          logStep(`SPL BATCH ${batchIndex + 1} - Sending transaction...`);
          const batchResult = await sendBatchSPLTransfer(RPC_URL, publicKey, privateKey, tokenProgramId, tokenProgramIdB58, sourceATA, mint, finalTokenDecimals, batch, blockhash, extraAccounts);
          
          if (batchResult.signature && batchResult.onChainSuccess) {
            logStep(`SPL BATCH ${batchIndex + 1} - SUCCESS (confirmed on-chain)`, {
              signature: batchResult.signature,
              recipients_count: batch.length,
              total_tokens: batchTokenAmount / Math.pow(10, finalTokenDecimals),
            });
            
            for (const r of batch) {
              results.push({
                recipient: r.address,
                signature: batchResult.signature,
                amount_sol: (r.tokenAmount / tokenBalance.amount) * totalLamports / 1e9,
                amount_tokens: r.tokenAmount / Math.pow(10, finalTokenDecimals),
                batch_tx: true
              });
            }
            
            // CRITICAL: Sync to global IMMEDIATELY after pushing to results (before DB insert)
            globalResults = [...results];
            await safeInsertTransaction({
              token_id,
              user_id: userId,
              flywheel_type: "distribution",
              action: `Batch Reward Distribution (${rewardTokenLabel}) - ${batch.length} recipients`,
              amount_sol: batch.reduce((s, r) => s + (r.tokenAmount / tokenBalance.amount) * totalLamports, 0) / 1e9,
              amount_tokens: batch.reduce((s, r) => s + r.tokenAmount, 0) / Math.pow(10, finalTokenDecimals),
              recipient_address: batch.map((r) => r.address).join(","),
              tx_signature: batchResult.signature,
              status: "success",
              details: {
                network,
                reward_token: reward_token_mint,
                reward_token_symbol: reward_token_symbol || null,
                reward_token_name: reward_token_name || null,
                reward_token_logo: reward_token_logo || null,
                token_program_id: tokenProgramIdB58,
                batch_size: batch.length,
                batch_index: batchIndex + 1,
                total_batches: batches.length,
                auto_triggered: auto_triggered || false,
                flywheel_mode: flywheel_mode || flywheel_type.replace("auto_", ""),
              },
            });
          } else {
            const errorMsg = batchResult.error || "Transaction failed on-chain";
            logStep(`SPL BATCH ${batchIndex + 1} - FAILED (will retry later)`, {
              error: errorMsg,
              signature: batchResult.signature || null,
              on_chain_success: batchResult.onChainSuccess,
              raw_error: batchResult.rawError,
              logs: batchResult.logs,
              recipients_count: batch.length,
            });
            
            // Queue for retry instead of marking as failed immediately
            failedSPLBatches.push({ batch, batchIndex });
          }
          
          // NOTE: globalResults already synced above for success case
          
          // Longer delay between SPL batches to avoid rate limiting
          if (batchIndex < batches.length - 1) {
            logStep(`SPL BATCH ${batchIndex + 1} - Waiting ${SPL_BATCH_DELAY_MS}ms before next batch...`);
            await sleep(SPL_BATCH_DELAY_MS);
          }
        }
        
        // RETRY FAILED SPL BATCHES
        if (failedSPLBatches.length > 0) {
          logStep(`===== RETRYING ${failedSPLBatches.length} FAILED SPL BATCHES =====`);
          
          for (const failedItem of failedSPLBatches) {
            let success = false;
            let lastError = "";
            
            for (let retry = 1; retry <= MAX_BATCH_RETRIES && !success; retry++) {
              logStep(`SPL BATCH ${failedItem.batchIndex + 1} - RETRY ${retry}/${MAX_BATCH_RETRIES}`, {
                recipients_count: failedItem.batch.length,
                delay_before: RETRY_DELAY_MS,
              });
              
              await sleep(RETRY_DELAY_MS);
              
              const blockhash = await getBlockhash(RPC_URL);
              const retryResult = await sendBatchSPLTransfer(RPC_URL, publicKey, privateKey, tokenProgramId, tokenProgramIdB58, sourceATA, mint, finalTokenDecimals, failedItem.batch, blockhash, extraAccounts);
              
              if (retryResult.signature && retryResult.onChainSuccess) {
                success = true;
                logStep(`SPL BATCH ${failedItem.batchIndex + 1} - RETRY ${retry} SUCCESS`, {
                  signature: retryResult.signature,
                  recipients_count: failedItem.batch.length,
                });
                
                for (const r of failedItem.batch) {
                  results.push({
                    recipient: r.address,
                    signature: retryResult.signature,
                    amount_sol: (r.tokenAmount / tokenBalance.amount) * totalLamports / 1e9,
                    amount_tokens: r.tokenAmount / Math.pow(10, finalTokenDecimals),
                    batch_tx: true,
                    retry_attempt: retry
                  });
                }
                
                await safeInsertTransaction({
                  token_id,
                  user_id: userId,
                  flywheel_type: "distribution",
                  action: `Batch SPL Distribution RETRY ${retry} (${rewardTokenLabel}) - ${failedItem.batch.length} recipients`,
                  amount_sol: failedItem.batch.reduce((s, r) => s + (r.tokenAmount / tokenBalance.amount) * totalLamports, 0) / 1e9,
                  amount_tokens: failedItem.batch.reduce((s, r) => s + r.tokenAmount, 0) / Math.pow(10, finalTokenDecimals),
                  recipient_address: failedItem.batch.map((r) => r.address).join(","),
                  tx_signature: retryResult.signature,
                  status: "success",
                  details: {
                    network,
                    reward_token: reward_token_mint,
                    retry_attempt: retry,
                    batch_index: failedItem.batchIndex + 1,
                    auto_triggered: auto_triggered || false,
                  }
                });
              } else {
                lastError = retryResult.error || "Transaction failed on-chain";
                logStep(`SPL BATCH ${failedItem.batchIndex + 1} - RETRY ${retry} FAILED`, { error: lastError });
              }
            }
            
            // If all retries failed, mark recipients as failed
            if (!success) {
              logStep(`SPL BATCH ${failedItem.batchIndex + 1} - ALL RETRIES EXHAUSTED`, {
                recipients_count: failedItem.batch.length,
                final_error: lastError,
              });
              
              await safeInsertTransaction({
                token_id,
                user_id: userId,
                flywheel_type: "distribution",
                action: `Batch SPL Distribution FAILED (${rewardTokenLabel}) - ${failedItem.batch.length} recipients`,
                amount_sol: 0,
                amount_tokens: failedItem.batch.reduce((s, r) => s + r.tokenAmount, 0) / Math.pow(10, finalTokenDecimals),
                recipient_address: failedItem.batch.map((r) => r.address).join(","),
                tx_signature: null,
                status: "failed",
                details: {
                  network,
                  reward_token: reward_token_mint,
                  error: `Failed after ${MAX_BATCH_RETRIES} retries: ${lastError}`,
                  batch_index: failedItem.batchIndex + 1,
                  auto_triggered: auto_triggered || false,
                }
              });
              
              for (const r of failedItem.batch) {
                results.push({
                  recipient: r.address,
                  error: `Failed after ${MAX_BATCH_RETRIES} retries: ${lastError}`,
                  amount_sol: 0,
                  amount_tokens: r.tokenAmount / Math.pow(10, finalTokenDecimals),
                });
              }
            }
            
            globalResults = [...results];
          }
        }
      }
      
      logStep("===== SPL TOKEN DISTRIBUTION COMPLETE =====", {
        total_results: results.length,
        successful: results.filter(r => r.signature).length,
        failed: results.filter(r => r.error).length,
        ata_created: results.filter(r => r.ata_created).length,
        retried_batches: recipientsWithATAs.length > 0 ? "see above" : 0,
      });
    }

    // Sync results to global for timeout handling
    globalResults = results;
    globalRecipientCount = recipients.length;

    const successful = results.filter(r => r.signature).length;
    const skipped = results.filter(r => r.skipped === true).length;
    const failed = results.filter(r => r.error && !r.skipped).length;
    const ataCreated = results.filter(r => r.ata_created).length;
    const batchTxCount = new Set(results.filter(r => r.batch_tx && r.signature).map(r => r.signature)).size;

    logStep("===== REQUEST COMPLETE =====", {
      total_recipients: recipients.length,
      successful,
      skipped,
      failed,
      ata_created: ataCreated,
      batch_transactions: batchTxCount,
      success_rate: `${((successful / recipients.length) * 100).toFixed(1)}%`,
    });

    // Send Telegram notification when no REAL failures (skipped recipients are OK)
    // Skipped = below threshold, not a failure - distribution is considered successful
    const allProcessed = (successful + failed + skipped) >= recipients.length;
    const noRealFailures = failed === 0 && successful > 0;
    if (network === "mainnet-beta" && noRealFailures && allProcessed) {
      logStep("Distribution successful - sending Telegram notification", {
        successful,
        skipped,
        failed,
        total: recipients.length,
        success_rate: `${((successful / recipients.length) * 100).toFixed(1)}%`,
      });
      try {
        // Fetch token details for notification (if token is in DB)
        let tokenName = external_token_name || "Unknown Token";
        let tokenSymbol = external_token_symbol || "???";
        let tokenMint = external_token_mint || "";
        let tokenImage: string | undefined;
        let tokenIdForLink = token_id;

        // Try to get token info from DB (works for registered tokens)
        if (isValidTokenId) {
          const { data: tokenData } = await supabase
            .from("tokens")
            .select("name, symbol, mint_address, image_url")
            .eq("id", token_id)
            .single();

          if (tokenData) {
            tokenName = tokenData.name || tokenName;
            tokenSymbol = tokenData.symbol || tokenSymbol;
            tokenMint = tokenData.mint_address || tokenMint;
            tokenImage = tokenData.image_url || undefined;
          }
        }

        // If we still don't have token info but have external_token_mint, try DexScreener
        if (tokenName === "Unknown Token" && (external_token_mint || tokenMint)) {
          const mintToLookup = external_token_mint || tokenMint;
          try {
            const dexRes = await fetch(`https://api.dexscreener.com/latest/dex/tokens/${mintToLookup}`);
            if (dexRes.ok) {
              const dexData = await dexRes.json();
              const pair = dexData.pairs?.[0];
              if (pair?.baseToken) {
                tokenName = pair.baseToken.name || tokenName;
                tokenSymbol = pair.baseToken.symbol || tokenSymbol;
                tokenMint = mintToLookup;
              }
            }
          } catch (e) {
            logStep("DexScreener lookup failed (non-blocking)", { error: (e as Error).message });
          }
        }

        // Collect all unique transaction signatures
        const allSignatures = Array.from(
          new Set(
            results
              .map(r => r.signature)
              .filter((sig): sig is string => typeof sig === 'string' && sig.length > 0)
          )
        );

        const telegramPayload = {
          action: "distribution",
          data: {
            tokenId: isValidTokenId ? token_id : "external",
            tokenName,
            tokenSymbol,
            tokenMint,
            tokenImage,
            rewardTokenSymbol: reward_token_symbol || (reward_token_mint === WSOL_MINT || !reward_token_mint ? "SOL" : "TOKEN"),
            rewardTokenMint: reward_token_mint || WSOL_MINT,
            totalAmount: results.reduce((sum, r) => sum + (r.amount_tokens || r.amount_sol || 0), 0),
            recipientCount: recipients.length,
            successCount: successful,
            failedCount: failed,
            // Include ALL transaction signatures directly
            batchSignatures: allSignatures,
            transactions: results.map(r => ({
              recipient: r.recipient,
              amount: r.amount_tokens || r.amount_sol || 0,
              txSignature: r.signature,
              status: r.signature ? "success" : (r.skipped ? "skipped" : "failed"),
            })),
            isAutoRun: auto_triggered || false,
            devWallet: wallet.wallet_address,
          },
        };

        // Fire and forget - don't block the response
        fetch(`${Deno.env.get("SUPABASE_URL")}/functions/v1/telegram-notify`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "Authorization": `Bearer ${Deno.env.get("SUPABASE_ANON_KEY")}`,
          },
          body: JSON.stringify(telegramPayload),
        }).then(res => {
          logStep("Telegram notification sent", { status: res.status, tokenName, tokenSymbol });
        }).catch(err => {
          logStep("Telegram notification failed (non-blocking)", { error: err.message });
        });
      } catch (telegramErr: unknown) {
        const errMsg = telegramErr instanceof Error ? telegramErr.message : "Unknown error";
        logStep("Failed to send Telegram notification (non-blocking)", { error: errMsg });
      }
    }

    return new Response(JSON.stringify({
      success: true,
      session_id: currentSessionId,
      total: recipients.length,
      successful,
      skipped,
      failed,
      ata_created: ataCreated,
      batch_transactions: batchTxCount,
      results,
      wallet_address: wallet.wallet_address,
      network,
      reward_token: reward_token_mint || "SOL",
      swap_provider,
      swap_signature,
      swap_input_sol,
    }), { headers: { ...corsHeaders, "Content-Type": "application/json" } });

  } catch (err: any) {
    logStep("===== REQUEST FAILED WITH EXCEPTION =====", { error: err.message, stack: err.stack });
    return new Response(JSON.stringify({ error: err.message }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
