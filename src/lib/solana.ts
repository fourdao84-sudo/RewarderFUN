import { Connection, Keypair, clusterApiUrl } from "@solana/web3.js";
import bs58 from "bs58";
import * as bip39 from "bip39";
import { Buffer } from "buffer";
import { HDKey } from "micro-ed25519-hdkey";

export type NetworkType = "devnet" | "mainnet-beta";

export const getConnection = (network: NetworkType): Connection => {
  return new Connection(clusterApiUrl(network), "confirmed");
};

export const importWalletFromPrivateKey = (privateKey: string): { keypair: Keypair; address: string } | null => {
  try {
    // Try to decode as base58
    const secretKey = bs58.decode(privateKey);
    const keypair = Keypair.fromSecretKey(secretKey);
    return {
      keypair,
      address: keypair.publicKey.toBase58(),
    };
  } catch (error) {
    console.error("Invalid private key format:", error);
    return null;
  }
};

const ensureBufferPolyfill = () => {
  // bip39 (and its crypto deps) expect Node's Buffer to exist.
  // In Vite/browser builds, Buffer is not defined unless we polyfill it.
  const g = globalThis as unknown as { Buffer?: typeof Buffer };
  if (!g.Buffer) g.Buffer = Buffer;
};

const normalizeMnemonic = (mnemonic: string) =>
  mnemonic
    .normalize("NFKD")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ");

const looksLikeBip39Words = (words: string[]) => words.every((w) => /^[a-z]+$/.test(w));

/**
 * Import wallet from mnemonic using the standard Solana BIP44 derivation path.
 * This matches the derivation used by Phantom, Solflare, and other Solana wallets.
 * Path: m/44'/501'/0'/0' (first account)
 */
export const importWalletFromMnemonic = async (mnemonic: string): Promise<{ keypair: Keypair; address: string } | null> => {
  try {
    const normalizedMnemonic = normalizeMnemonic(mnemonic);
    const words = normalizedMnemonic.split(" ").filter(Boolean);

    const isStandardLength = [12, 15, 18, 21, 24].includes(words.length);
    if (!isStandardLength || !looksLikeBip39Words(words)) {
      console.error("Invalid mnemonic: wrong word count or invalid words");
      return null;
    }

    ensureBufferPolyfill();

    // Checksum validation (warn but continue)
    const checksumValid = bip39.validateMnemonic(normalizedMnemonic);
    if (!checksumValid) {
      console.warn("Mnemonic checksum validation failed; deriving wallet anyway.");
    }

    // Generate seed from mnemonic
    const seed = await bip39.mnemonicToSeed(normalizedMnemonic);
    
    // Use HD Key derivation with standard Solana BIP44 path: m/44'/501'/0'/0'
    // This is what Phantom and other wallets use
    const hd = HDKey.fromMasterSeed(seed.toString("hex"));
    const derivationPath = "m/44'/501'/0'/0'";
    const derived = hd.derive(derivationPath);
    
    if (!derived.privateKey) {
      console.error("Failed to derive private key from seed");
      return null;
    }

    const keypair = Keypair.fromSeed(derived.privateKey);
    
    console.log(`Derived wallet address: ${keypair.publicKey.toBase58()} using path ${derivationPath}`);

    return {
      keypair,
      address: keypair.publicKey.toBase58(),
    };
  } catch (error) {
    console.error("Error importing from mnemonic:", error);
    return null;
  }
};

export interface PumpFunToken {
  mint: string;
  name: string;
  symbol: string;
  description?: string;
  image_uri?: string;
  creator: string;
  created_timestamp: number;
}

// Fetch tokens created by a wallet via our backend function (avoids CORS + uses on-chain scan)
export type PumpFunFetchResult = {
  tokens: PumpFunToken[];
  wallet?: string;
  network?: NetworkType;
  source?: string;
  debug?: unknown;
  error?: string;
};

export const fetchPumpFunTokensWithDebug = async (
  walletAddress: string,
  network: NetworkType = "mainnet-beta"
): Promise<PumpFunFetchResult> => {
  try {
    const { supabase } = await import("@/integrations/supabase/client");

    console.log(`Fetching pump.fun tokens for wallet: ${walletAddress} (${network})`);

    const { data, error } = await supabase.functions.invoke("fetch-pumpfun-tokens", {
      body: { walletAddress, network },
    });

    if (error) {
      console.error("Error calling backend function:", error);
      return { tokens: [], wallet: walletAddress, network, error: error.message };
    }

    return {
      tokens: data?.tokens || [],
      wallet: data?.wallet,
      network: data?.network,
      source: data?.source,
      debug: data?.debug,
      error: data?.error,
    };
  } catch (error) {
    console.error("Error fetching pump.fun tokens:", error);
    return { tokens: [], wallet: walletAddress, network, error: "Unexpected error" };
  }
};

export type PumpFunTxAnalysis = {
  walletIsSigner: boolean;
  pumpIxCount: number;
  createIxCount: number;
  createMints: string[];
  firstCreateDataPrefix: number[] | null;
  firstCreateAccounts: string[];
};

export const fetchPumpFunCreateTxAnalysis = async (
  walletAddress: string,
  signature: string,
  network: NetworkType = "mainnet-beta"
): Promise<{ analysis: PumpFunTxAnalysis | null; error?: string }> => {
  try {
    const { supabase } = await import("@/integrations/supabase/client");

    const { data, error } = await supabase.functions.invoke("fetch-pumpfun-tokens", {
      body: { walletAddress, network, debugSignature: signature },
    });

    if (error) return { analysis: null, error: error.message };
    return { analysis: (data?.analysis ?? null) as PumpFunTxAnalysis | null, error: data?.error };
  } catch (e) {
    console.error("Error analyzing pump.fun tx:", e);
    return { analysis: null, error: "Unexpected error" };
  }
};

export const fetchPumpFunTokens = async (
  walletAddress: string,
  network: NetworkType = "mainnet-beta"
): Promise<PumpFunToken[]> => {
  const res = await fetchPumpFunTokensWithDebug(walletAddress, network);
  return res.tokens;
};

// Private key encryption - MUST be done server-side for security
// This function calls the encrypt-wallet edge function
export const encryptPrivateKey = async (privateKey: string, walletAddress: string): Promise<string> => {
  const { supabase } = await import("@/integrations/supabase/client");
  
  const { data, error } = await supabase.functions.invoke("encrypt-wallet", {
    body: { privateKey, walletAddress },
  });

  if (error) {
    console.error("Encryption failed:", error);
    throw new Error("Failed to encrypt wallet: " + error.message);
  }

  if (!data?.encryptedPrivateKey) {
    throw new Error("No encrypted key returned from server");
  }

  return data.encryptedPrivateKey;
};

// Client-side decryption is NOT supported for security reasons
// Decryption only happens server-side in edge functions
export const decryptPrivateKey = async (_encryptedKey: string): Promise<string> => {
  throw new Error("Client-side decryption is not supported. Use server-side edge functions instead.");
};
