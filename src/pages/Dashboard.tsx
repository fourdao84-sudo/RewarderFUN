import { Buffer } from "buffer";
import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { useSolPrice } from "@/hooks/useSolPrice";
import { useAuth } from "@/hooks/useAuth";
import { supabase } from "@/integrations/supabase/client";
import { countUniqueRewardedHolders, filterOutSummaryIfBatched } from "@/lib/rewardStats";
import { FlywheelModeIcon, getFlywheelModeInfo } from "@/components/token/FlywheelModeIcon";
import type { FlywheelModeType } from "@/components/token/FlywheelModeIcon";
import { Navbar } from "@/components/layout/Navbar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ImportTokenDialog } from "@/components/ImportTokenDialog";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { 
  Wallet, 
  Key, 
  FileText, 
  SpinnerGap as Loader2, 
  Plus,
  ArrowsClockwise as RefreshCw,
  ArrowSquareOut as ExternalLink,
  Trash,
  Eye,
  EyeSlash as EyeOff,
  Lightning as Zap,
  Play,
  Pause,
  CaretRight as ChevronRight,
  CurrencyDollar as Coins,
  TrendUp,
  Clock,
  ArrowCounterClockwise as RotateCcw,
  ShieldCheck as Shield,
} from "@phosphor-icons/react";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { toast } from "@/hooks/use-toast";
import { RewardTokenBalanceCard } from "@/components/token/RewardTokenBalanceCard";
import { 
  importWalletFromPrivateKey, 
  importWalletFromMnemonic, 
  fetchPumpFunTokensWithDebug,
  encryptPrivateKey,
  PumpFunToken,
  NetworkType
} from "@/lib/solana";

interface SavedWallet {
  id: string;
  wallet_address: string;
  network: string;
  created_at: string;
  distribution_stats?: {
    total_distributed_sol: number;
    unique_holders: number;
    distribution_count: number;
  };
}

interface TokenDistributionStats {
  token_id: string;
  total_sol_distributed: number;
  total_tokens_distributed: number;
  total_transactions: number;
  reward_token_symbol: string | null;
}

interface RewardBreakdown {
  reward_token_symbol: string;
  reward_token_logo: string | null;
  total_amount: number;
  total_sol_value: number;
  transaction_count: number;
  tokens_distributed_to: string[];
}

interface DetailedDistributionHistory {
  total_sol: number;
  total_transactions: number;
  reward_breakdowns: RewardBreakdown[];
  by_token: {
    token_id: string;
    token_name: string | null;
    token_symbol: string | null;
    token_image: string | null;
    reward_token_symbol: string;
    reward_token_logo: string | null;
    total_distributed: number;
    total_sol_value: number;
    transaction_count: number;
  }[];
}

interface SavedToken {
  id: string;
  mint_address: string;
  name: string | null;
  symbol: string | null;
  description: string | null;
  image_url: string | null;
  wallet_id: string;
  config?: {
    id: string;
    reflections_enabled: boolean;
    decay_reflections_enabled: boolean;
    loyalty_enabled: boolean;
    reentry_penalty_enabled: boolean;
    auto_run_enabled: boolean;
    loyalty_min_hold_days?: number;
    decay_period_days?: number;
    reentry_cooldown_hours?: number;
    reflections_percentage?: number;
    reward_token_symbol?: string | null;
    reward_token_mint?: string | null;
    reward_token_logo?: string | null;
  } | null;
  stats?: TokenDistributionStats | null;
}

// Helper to get active mode from config
const getActiveMode = (config: SavedToken['config']): FlywheelModeType | null => {
  if (!config) return null;
  if (config.reflections_enabled) return "reflections";
  if (config.decay_reflections_enabled) return "decay_reflections";
  if (config.loyalty_enabled) return "loyalty";
  if (config.reentry_penalty_enabled) return "reentry_penalty";
  return null;
};

const Dashboard = () => {
  const { user, loading: authLoading, signOut } = useAuth();
  const navigate = useNavigate();
  const { solPrice } = useSolPrice();
  
  const [privateKey, setPrivateKey] = useState("");
  const [mnemonic, setMnemonic] = useState("");
  const [network] = useState<NetworkType>("mainnet-beta");
  const [importing, setImporting] = useState(false);
  const [fetchingTokens, setFetchingTokens] = useState(false);
  const [showPrivateKey, setShowPrivateKey] = useState(false);
  const [showMnemonic, setShowMnemonic] = useState(false);
  
  const [wallets, setWallets] = useState<SavedWallet[]>([]);
  const [tokens, setTokens] = useState<SavedToken[]>([]);
  const [totalDevStats, setTotalDevStats] = useState<{ sol: number; tokens: number; transactions: number; holders?: number }>({ sol: 0, tokens: 0, transactions: 0, holders: 0 });
  const [detailedHistory, setDetailedHistory] = useState<DetailedDistributionHistory | null>(null);
  const [selectedWallet, setSelectedWallet] = useState<string | null>(null);
  const [discoveredTokens, setDiscoveredTokens] = useState<PumpFunToken[]>([]);
  const [lastDiscovery, setLastDiscovery] = useState<
    | null
    | {
        walletId: string;
        walletAddress: string;
        network: NetworkType;
        at: number;
        source?: string;
        debug?: unknown;
      }
  >(null);

  const [updatingToken, setUpdatingToken] = useState<string | null>(null);
  const [togglingAutoRun, setTogglingAutoRun] = useState<string | null>(null);
  const [importDialogOpen, setImportDialogOpen] = useState(false);
  const [historyExpanded, setHistoryExpanded] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);

  useEffect(() => {
    if (!authLoading && !user) {
      navigate("/auth");
    }
  }, [user, authLoading, navigate]);

  useEffect(() => {
    if (user) {
      checkAdminRole();
      loadWallets();
      loadTokens();
      loadDistributionStats();
    }
  }, [user]);
  
  const checkAdminRole = async () => {
    if (!user) return;
    const { data } = await supabase
      .from("user_roles")
      .select("role")
      .eq("user_id", user.id)
      .eq("role", "admin")
      .maybeSingle();
    setIsAdmin(!!data);
  };

  const loadDistributionStats = async () => {
    if (!user) return;
    
    // Load transactions with token info - filter by user_id for non-admins
    // Include all distribution types (dashboard + scanner test)
    let statsQuery = supabase
      .from("flywheel_transactions")
      .select("token_id, amount_sol, amount_tokens, details, user_id, recipient_address")
      .in("status", ["success", "partial"])
      .in("flywheel_type", [
        "distribution",
        "auto_reflections",
        "auto_decay_reflections",
        "auto_loyalty",
        "auto_reentry_penalty",
      ]);
    
    // Check admin status first (use local admin check since state might not be set yet)
    const { data: adminCheck } = await supabase
      .from("user_roles")
      .select("role")
      .eq("user_id", user.id)
      .eq("role", "admin")
      .maybeSingle();
    
    const userIsAdmin = !!adminCheck;
    
    // Non-admins only see their own transactions
    if (!userIsAdmin) {
      statsQuery = statsQuery.eq("user_id", user.id);
    }
    
    const { data: statsData } = await statsQuery;
    
    // Load user's tokens for names - filter by user_id for non-admins
    let tokenQuery = supabase
      .from("tokens")
      .select("id, name, symbol, image_url, user_id");
    
    if (!userIsAdmin) {
      tokenQuery = tokenQuery.eq("user_id", user.id);
    }
    
    const { data: tokenData } = await tokenQuery;
    
    const tokenMap: Record<string, { name: string | null; symbol: string | null; image_url: string | null }> = {};
    tokenData?.forEach(t => { tokenMap[t.id] = { name: t.name, symbol: t.symbol, image_url: t.image_url }; });
    
    if (statsData) {
      const txs = filterOutSummaryIfBatched(statsData as any[]);
      const statsByToken: Record<string, TokenDistributionStats> = {};
      let totalSol = 0;
      let totalTx = 0;
      const holdersCount = countUniqueRewardedHolders(txs);
      
      // Detailed tracking
      const rewardBreakdownMap: Record<string, RewardBreakdown> = {};
      const byTokenMap: Record<string, {
        token_id: string;
        token_name: string | null;
        token_symbol: string | null;
        token_image: string | null;
        reward_token_symbol: string;
        reward_token_logo: string | null;
        total_distributed: number;
        total_sol_value: number;
        transaction_count: number;
      }> = {};
      
      for (const tx of txs) {
        const sol = Number(tx.amount_sol) || 0;
        const tokensAmt = Number(tx.amount_tokens) || 0;
        const details = tx.details as any;
        const rewardSymbol = details?.reward_token_symbol || "SOL";
        const rewardLogo = details?.reward_token_logo || null;
        
        // Also check amount_sol in details
        let actualSol = sol;
        if (details?.amount_sol && !sol) {
          actualSol = Number(details.amount_sol) || 0;
        }
        
        totalSol += actualSol;
        totalTx++;

        // Per-token stats (old format)
        if (!statsByToken[tx.token_id]) {
          statsByToken[tx.token_id] = {
            token_id: tx.token_id,
            total_sol_distributed: 0,
            total_tokens_distributed: 0,
            total_transactions: 0,
            reward_token_symbol: rewardSymbol,
          };
        }
        statsByToken[tx.token_id].total_sol_distributed += actualSol;
        statsByToken[tx.token_id].total_tokens_distributed += tokensAmt;
        statsByToken[tx.token_id].total_transactions++;
        if (rewardSymbol) statsByToken[tx.token_id].reward_token_symbol = rewardSymbol;
        
        // Reward breakdown (grouped by reward token)
        if (!rewardBreakdownMap[rewardSymbol]) {
          rewardBreakdownMap[rewardSymbol] = {
            reward_token_symbol: rewardSymbol,
            reward_token_logo: rewardLogo,
            total_amount: 0,
            total_sol_value: 0,
            transaction_count: 0,
            tokens_distributed_to: [],
          };
        }
        rewardBreakdownMap[rewardSymbol].total_amount += tokensAmt || actualSol;
        rewardBreakdownMap[rewardSymbol].total_sol_value += actualSol;
        rewardBreakdownMap[rewardSymbol].transaction_count++;
        if (!rewardBreakdownMap[rewardSymbol].tokens_distributed_to.includes(tx.token_id)) {
          rewardBreakdownMap[rewardSymbol].tokens_distributed_to.push(tx.token_id);
        }
        
        // By token detailed
        const key = `${tx.token_id}_${rewardSymbol}`;
        if (!byTokenMap[key]) {
          const tokenInfo = tokenMap[tx.token_id];
          byTokenMap[key] = {
            token_id: tx.token_id,
            token_name: tokenInfo?.name || null,
            token_symbol: tokenInfo?.symbol || null,
            token_image: tokenInfo?.image_url || null,
            reward_token_symbol: rewardSymbol,
            reward_token_logo: rewardLogo,
            total_distributed: 0,
            total_sol_value: 0,
            transaction_count: 0,
          };
        }
        byTokenMap[key].total_distributed += tokensAmt || actualSol;
        byTokenMap[key].total_sol_value += actualSol;
        byTokenMap[key].transaction_count++;
      }
      
      setTotalDevStats({ sol: totalSol, tokens: Object.values(rewardBreakdownMap).reduce((sum, r) => sum + r.total_amount, 0), transactions: totalTx, holders: holdersCount });
      
      setDetailedHistory({
        total_sol: totalSol,
        total_transactions: totalTx,
        reward_breakdowns: Object.values(rewardBreakdownMap).sort((a, b) => b.total_sol_value - a.total_sol_value),
        by_token: Object.values(byTokenMap).sort((a, b) => b.total_sol_value - a.total_sol_value),
      });
      
      setTokens(prev => prev.map(t => ({
        ...t,
        stats: statsByToken[t.id] || null
      })));
    }
  };

  const loadWallets = async () => {
    if (!user) return;
    
    // Check admin status
    const { data: adminCheck } = await supabase
      .from("user_roles")
      .select("role")
      .eq("user_id", user.id)
      .eq("role", "admin")
      .maybeSingle();
    
    const userIsAdmin = !!adminCheck;
    
    // Build query - non-admins only see their own wallets (RLS handles this too)
    let query = supabase
      .from("wallets")
      .select("id, wallet_address, network, created_at")
      .order("created_at", { ascending: false });
    
    // For non-admins, RLS should filter, but let's be explicit
    if (!userIsAdmin) {
      query = query.eq("user_id", user.id);
    }
    
    const { data, error } = await query;
    
    if (error) {
      console.error("Error loading wallets:", error);
      return;
    }
    
    const loadedWallets = data || [];
    
    // Load distribution stats for each wallet address (across ALL profiles)
    // This query looks at flywheel_transactions via tokens -> wallets by wallet_address
    const walletAddresses = loadedWallets.map(w => w.wallet_address);
    
    if (walletAddresses.length > 0) {
      // Get all tokens associated with these wallet addresses (across all users)
      const { data: allTokensForAddresses } = await supabase
        .from("tokens")
        .select("id, wallet_id")
        .in("wallet_id", (await supabase.from("wallets").select("id").in("wallet_address", walletAddresses)).data?.map(w => w.id) || []);
      
      // Actually, we need a different approach - get wallet IDs for addresses first
      const { data: allWalletsWithAddress } = await supabase
        .from("wallets")
        .select("id, wallet_address");
      
      const addressToWalletIds: Record<string, string[]> = {};
      allWalletsWithAddress?.forEach(w => {
        if (!addressToWalletIds[w.wallet_address]) {
          addressToWalletIds[w.wallet_address] = [];
        }
        addressToWalletIds[w.wallet_address].push(w.id);
      });
      
      // Get all tokens for all wallet IDs that match our addresses
      const allRelevantWalletIds = walletAddresses.flatMap(addr => addressToWalletIds[addr] || []);
      
      if (allRelevantWalletIds.length > 0) {
        const { data: tokensForWallets } = await supabase
          .from("tokens")
          .select("id, wallet_id");
        
        const walletIdToTokenIds: Record<string, string[]> = {};
        tokensForWallets?.forEach(t => {
          if (!walletIdToTokenIds[t.wallet_id]) {
            walletIdToTokenIds[t.wallet_id] = [];
          }
          walletIdToTokenIds[t.wallet_id].push(t.id);
        });
        
        // Get distribution stats for all relevant token IDs
        const allTokenIds = allRelevantWalletIds.flatMap(wid => walletIdToTokenIds[wid] || []);
        
        if (allTokenIds.length > 0) {
          const { data: distributions } = await supabase
            .from("flywheel_transactions")
            .select("token_id, amount_sol, recipient_address")
            .in("token_id", allTokenIds)
            .eq("status", "success")
            .in("flywheel_type", ["distribution", "auto_reflections", "auto_decay_reflections", "auto_loyalty", "auto_reentry_penalty"]);
          
          // Build stats per wallet address
          const statsPerAddress: Record<string, { total_distributed_sol: number; unique_holders: Set<string>; distribution_count: number }> = {};
          
          distributions?.forEach(d => {
            // Find which wallet address this token belongs to
            const tokenId = d.token_id;
            let walletAddress: string | null = null;
            
            for (const [addr, wids] of Object.entries(addressToWalletIds)) {
              for (const wid of wids) {
                if (walletIdToTokenIds[wid]?.includes(tokenId)) {
                  walletAddress = addr;
                  break;
                }
              }
              if (walletAddress) break;
            }
            
            if (walletAddress) {
              if (!statsPerAddress[walletAddress]) {
                statsPerAddress[walletAddress] = { total_distributed_sol: 0, unique_holders: new Set(), distribution_count: 0 };
              }
              statsPerAddress[walletAddress].total_distributed_sol += Number(d.amount_sol) || 0;
              if (d.recipient_address) {
                statsPerAddress[walletAddress].unique_holders.add(d.recipient_address);
              }
              statsPerAddress[walletAddress].distribution_count++;
            }
          });
          
          // Attach stats to wallets
          const walletsWithStats = loadedWallets.map(w => ({
            ...w,
            distribution_stats: statsPerAddress[w.wallet_address] ? {
              total_distributed_sol: statsPerAddress[w.wallet_address].total_distributed_sol,
              unique_holders: statsPerAddress[w.wallet_address].unique_holders.size,
              distribution_count: statsPerAddress[w.wallet_address].distribution_count,
            } : undefined,
          }));
          
          setWallets(walletsWithStats);
          return;
        }
      }
    }
    
    setWallets(loadedWallets);
  };

  const loadTokens = async () => {
    if (!user) return;
    
    // Check admin status
    const { data: adminCheck } = await supabase
      .from("user_roles")
      .select("role")
      .eq("user_id", user.id)
      .eq("role", "admin")
      .maybeSingle();
    
    const userIsAdmin = !!adminCheck;
    
    let loadedTokens: any[] = [];
    
    if (userIsAdmin) {
      // Admins see all tokens
      const { data, error } = await supabase
        .from("tokens")
        .select("*")
        .order("created_at", { ascending: false });
      
      if (error) {
        console.error("Error loading tokens:", error);
        return;
      }
      loadedTokens = data || [];
    } else {
      // For non-admins: get tokens by wallet_address (not just user_id)
      // Step 1: Get user's wallet addresses
      const { data: userWallets } = await supabase
        .from("wallets")
        .select("wallet_address")
        .eq("user_id", user.id);
      
      const userWalletAddresses = userWallets?.map(w => w.wallet_address) || [];
      
      if (userWalletAddresses.length === 0) {
        setTokens([]);
        return;
      }
      
      // Step 2: Get all wallet IDs that have these addresses (across all users)
      const { data: allWalletsWithAddresses } = await supabase
        .from("wallets")
        .select("id")
        .in("wallet_address", userWalletAddresses);
      
      const allWalletIds = allWalletsWithAddresses?.map(w => w.id) || [];
      
      if (allWalletIds.length === 0) {
        setTokens([]);
        return;
      }
      
      // Step 3: Get tokens for all these wallet IDs
      const { data, error } = await supabase
        .from("tokens")
        .select("*")
        .in("wallet_id", allWalletIds)
        .order("created_at", { ascending: false });
      
      if (error) {
        console.error("Error loading tokens:", error);
        return;
      }
      
      // Deduplicate by mint_address (keep first = most recent)
      const seenMints = new Set<string>();
      loadedTokens = (data || []).filter(t => {
        if (seenMints.has(t.mint_address)) return false;
        seenMints.add(t.mint_address);
        return true;
      });
    }
    
    // Get all token IDs that share the same mint_address (across all profiles)
    const mintAddresses = [...new Set(loadedTokens.map(t => t.mint_address))];
    
    // Find all tokens with these mint addresses (including from other users)
    const { data: allTokensWithSameMints } = await supabase
      .from("tokens")
      .select("id, mint_address")
      .in("mint_address", mintAddresses);
    
    // Build a map: mint_address -> all token_ids
    const mintToTokenIds: Record<string, string[]> = {};
    allTokensWithSameMints?.forEach(t => {
      if (!mintToTokenIds[t.mint_address]) {
        mintToTokenIds[t.mint_address] = [];
      }
      mintToTokenIds[t.mint_address].push(t.id);
    });
    
    const configPromises = loadedTokens.map(async (token) => {
      // First try to find config for this specific token
      let configData = null;
      const { data: ownConfig } = await supabase
        .from("flywheel_configs")
        .select("id, reflections_enabled, decay_reflections_enabled, loyalty_enabled, reentry_penalty_enabled, auto_run_enabled, loyalty_min_hold_days, decay_period_days, reentry_cooldown_hours, reflections_percentage, reward_token_symbol, reward_token_mint, reward_token_logo")
        .eq("token_id", token.id)
        .maybeSingle();
      
      if (ownConfig) {
        configData = ownConfig;
      } else {
        // Look for config from any token with the same mint_address
        const relatedTokenIds = mintToTokenIds[token.mint_address] || [];
        const otherTokenIds = relatedTokenIds.filter(id => id !== token.id);
        
        if (otherTokenIds.length > 0) {
          const { data: sharedConfig } = await supabase
            .from("flywheel_configs")
            .select("id, reflections_enabled, decay_reflections_enabled, loyalty_enabled, reentry_penalty_enabled, auto_run_enabled, loyalty_min_hold_days, decay_period_days, reentry_cooldown_hours, reflections_percentage, reward_token_symbol, reward_token_mint, reward_token_logo")
            .in("token_id", otherTokenIds)
            .limit(1)
            .maybeSingle();
          
          if (sharedConfig) {
            configData = sharedConfig;
          }
        }
      }
      
      return { ...token, config: configData };
    });
    
    const tokensWithConfig = await Promise.all(configPromises);
    setTokens(tokensWithConfig);
    
    const metadataPromises = loadedTokens.map(async (token) => {
      try {
        const { data: metaData } = await supabase.functions.invoke("fetch-token-metadata", {
          body: { mint: token.mint_address },
        });
        
        if (metaData?.metadata) {
          const m = metaData.metadata;
          
          if (m.name || m.symbol || m.image_uri || m.description) {
            await supabase
              .from("tokens")
              .update({
                name: m.name || token.name,
                symbol: m.symbol || token.symbol,
                description: m.description || token.description,
                image_url: m.image_uri || token.image_url,
              })
              .eq("id", token.id);
            
            setTokens(prev => prev.map(t => 
              t.id === token.id 
                ? { ...t, name: m.name || t.name, symbol: m.symbol || t.symbol, description: m.description || t.description, image_url: m.image_uri || t.image_url }
                : t
            ));
          }
        }
      } catch (err) {
        console.error("Error fetching metadata for token:", token.id, err);
      }
    });
    
    await Promise.all(metadataPromises);
  };

  const handleImportPrivateKey = async () => {
    if (!privateKey.trim()) {
      toast({
        title: "Error",
        description: "Please enter a private key",
        variant: "destructive",
      });
      return;
    }

    setImporting(true);

    const result = importWalletFromPrivateKey(privateKey.trim());

    if (!result) {
      toast({
        title: "Invalid Private Key",
        description: "The private key format is not valid. Please check and try again.",
        variant: "destructive",
      });
      setImporting(false);
      return;
    }

    const success = await saveWalletAndFetchTokens(result.address, privateKey.trim());
    setPrivateKey("");
    setImporting(false);

    if (success) {
      setImportDialogOpen(false);
    }
  };

  const handleImportMnemonic = async () => {
    if (!mnemonic.trim()) {
      toast({
        title: "Error",
        description: "Please enter your seed phrase",
        variant: "destructive",
      });
      return;
    }

    setImporting(true);

    const result = await importWalletFromMnemonic(mnemonic.trim());

    if (!result) {
      toast({
        title: "Invalid Seed Phrase",
        description: "The seed phrase is not valid. Please check and try again.",
        variant: "destructive",
      });
      setImporting(false);
      return;
    }

    const privateKeyBytes = result.keypair.secretKey;
    const privateKeyBase58 = Buffer.from(privateKeyBytes).toString("base64");

    const success = await saveWalletAndFetchTokens(result.address, privateKeyBase58);
    setMnemonic("");
    setImporting(false);

    if (success) {
      setImportDialogOpen(false);
    }
  };

  const saveWalletAndFetchTokens = async (address: string, key: string): Promise<boolean> => {
    const { data: existing } = await supabase
      .from("wallets")
      .select("id")
      .eq("wallet_address", address)
      .maybeSingle();
    
    if (existing) {
      toast({
        title: "Wallet Already Imported",
        description: "This wallet is already linked to your account.",
        variant: "destructive",
      });
      return false;
    }

    const encryptedKey = await encryptPrivateKey(key, address);
    const { data: walletData, error: walletError } = await supabase
      .from("wallets")
      .insert({
        user_id: user!.id,
        wallet_address: address,
        encrypted_private_key: encryptedKey,
        network,
      })
      .select()
      .single();

    if (walletError) {
      toast({
        title: "Error",
        description: "Failed to save wallet",
        variant: "destructive",
      });
      return false;
    }

    toast({
      title: "Wallet Imported",
      description: `Address: ${address.slice(0, 8)}...${address.slice(-8)}`,
    });

    // Update UI immediately (wallet list) and run token discovery in background
    setSelectedWallet(walletData.id);
    loadWallets();

    void (async () => {
      setFetchingTokens(true);
      try {
        const result = await fetchPumpFunTokensWithDebug(address, network);
        const pumpTokens = result.tokens;

        setDiscoveredTokens(pumpTokens);
        setLastDiscovery({
          walletId: walletData.id,
          walletAddress: address,
          network,
          at: Date.now(),
          source: result.source,
          debug: result.debug,
        });

        if (pumpTokens.length > 0) {
          // Check which tokens already exist globally (by mint_address)
          const mintAddresses = pumpTokens.map(t => t.mint);
          const { data: existingTokens } = await supabase
            .from("tokens")
            .select("mint_address")
            .in("mint_address", mintAddresses);
          
          const existingMints = new Set(existingTokens?.map(t => t.mint_address) || []);
          const newPumpTokens = pumpTokens.filter(t => !existingMints.has(t.mint));
          
          if (newPumpTokens.length > 0) {
            const tokenInserts = await Promise.all(
              newPumpTokens.map(async (token) => {
                try {
                  const { data: metaData } = await supabase.functions.invoke("fetch-token-metadata", {
                    body: { mint: token.mint },
                  });
                  const m = metaData?.metadata || {};
                  return {
                    wallet_id: walletData.id,
                    user_id: user!.id,
                    mint_address: token.mint,
                    name: m.name || token.name || `Token ${token.mint.slice(0, 6)}...`,
                    symbol: m.symbol || token.symbol || "???",
                    description: m.description || token.description || null,
                    image_url: m.image_uri || token.image_uri || null,
                  };
                } catch {
                  return {
                    wallet_id: walletData.id,
                    user_id: user!.id,
                    mint_address: token.mint,
                    name: token.name || `Token ${token.mint.slice(0, 6)}...`,
                    symbol: token.symbol || "???",
                    description: token.description || null,
                    image_url: token.image_uri || null,
                  };
                }
              })
            );

            const { error: tokenError } = await supabase.from("tokens").insert(tokenInserts);

            if (!tokenError) {
              toast({
                title: "Tokens Found!",
                description: `Discovered ${newPumpTokens.length} new token(s)${existingMints.size > 0 ? ` (${existingMints.size} already exist)` : ''}`,
              });
            }
          } else {
            toast({
              title: "Tokens Already Registered",
              description: `${pumpTokens.length} token(s) already exist in the system`,
            });
          }
        } else {
          toast({
            title: "No Tokens Found",
            description: "No pump.fun tokens were created by this wallet",
          });
        }

        loadTokens();
      } catch (err) {
        console.error("Token discovery error:", err);
      } finally {
        setFetchingTokens(false);
      }
    })();

    return true;
  };

  const handleDeleteWallet = async (walletId: string) => {
    const { error } = await supabase
      .from("wallets")
      .delete()
      .eq("id", walletId);

    if (error) {
      toast({
        title: "Error",
        description: "Failed to delete wallet",
        variant: "destructive",
      });
      return;
    }

    toast({
      title: "Wallet Removed",
      description: "Wallet and associated tokens have been removed",
    });

    loadWallets();
    loadTokens();
  };

  const handleRefreshTokens = async (walletId: string, walletAddress: string, walletNetwork: NetworkType) => {
    setFetchingTokens(true);
    const result = await fetchPumpFunTokensWithDebug(walletAddress, walletNetwork);
    const pumpTokens = result.tokens;

    setLastDiscovery({
      walletId,
      walletAddress,
      network: walletNetwork,
      at: Date.now(),
      source: result.source,
      debug: result.debug,
    });
    
    if (pumpTokens.length > 0) {
      const existingTokens = tokens.filter(t => t.wallet_id === walletId);
      const existingMints = existingTokens.map(t => t.mint_address);
      
      const newTokens = pumpTokens.filter(t => !existingMints.includes(t.mint));
      
      for (const pumpToken of pumpTokens) {
        const existingToken = existingTokens.find(t => t.mint_address === pumpToken.mint);
        if (existingToken) {
          try {
            const { data: metaData } = await supabase.functions.invoke("fetch-token-metadata", {
              body: { mint: pumpToken.mint },
            });
            const m = metaData?.metadata || {};
            await supabase
              .from("tokens")
              .update({
                name: m.name || pumpToken.name || existingToken.name,
                symbol: m.symbol || pumpToken.symbol || existingToken.symbol,
                description: m.description || pumpToken.description || existingToken.description,
                image_url: m.image_uri || pumpToken.image_uri || existingToken.image_url,
              })
              .eq("id", existingToken.id);
          } catch {
            if (pumpToken.name || pumpToken.image_uri) {
              await supabase
                .from("tokens")
                .update({
                  name: pumpToken.name || existingToken.name,
                  symbol: pumpToken.symbol || existingToken.symbol,
                  description: pumpToken.description || existingToken.description,
                  image_url: pumpToken.image_uri || existingToken.image_url,
                })
                .eq("id", existingToken.id);
            }
          }
        }
      }
      
      if (newTokens.length > 0) {
        const tokenInserts = await Promise.all(newTokens.map(async (token) => {
          try {
            const { data: metaData } = await supabase.functions.invoke("fetch-token-metadata", {
              body: { mint: token.mint },
            });
            const m = metaData?.metadata || {};
            return {
              wallet_id: walletId,
              user_id: user!.id,
              mint_address: token.mint,
              name: m.name || token.name || `Token ${token.mint.slice(0, 6)}...`,
              symbol: m.symbol || token.symbol || "???",
              description: m.description || token.description || null,
              image_url: m.image_uri || token.image_uri || null,
            };
          } catch {
            return {
              wallet_id: walletId,
              user_id: user!.id,
              mint_address: token.mint,
              name: token.name || `Token ${token.mint.slice(0, 6)}...`,
              symbol: token.symbol || "???",
              description: token.description || null,
              image_url: token.image_uri || null,
            };
          }
        }));

        await supabase.from("tokens").insert(tokenInserts);
        
        toast({
          title: "New Tokens Found!",
          description: `Discovered ${newTokens.length} new token(s)`,
        });
      } else {
        toast({
          title: "Tokens Updated",
          description: `Updated metadata for ${existingTokens.length} token(s)`,
        });
      }
      
      loadTokens();
    } else {
      toast({
        title: "No Tokens Found",
        description: "No pump.fun tokens were found for this wallet",
      });
    }
    
    setFetchingTokens(false);
  };

  const handleRefreshTokenMetadata = async (token: SavedToken) => {
    setUpdatingToken(token.id);
    try {
      const { data: metaData, error } = await supabase.functions.invoke("fetch-token-metadata", {
        body: { mint: token.mint_address },
      });
      
      if (error) throw error;
      
      const m = metaData?.metadata || {};
      
      await supabase
        .from("tokens")
        .update({
          name: m.name || token.name,
          symbol: m.symbol || token.symbol,
          description: m.description || token.description,
          image_url: m.image_uri || token.image_url,
        })
        .eq("id", token.id);
      
      await loadTokens();
      
      toast({
        title: "Metadata Updated",
        description: `${m.name || token.name} updated successfully`,
      });
    } catch (err) {
      console.error("Error refreshing token metadata:", err);
      toast({
        title: "Error",
        description: "Failed to update metadata",
        variant: "destructive",
      });
    } finally {
      setUpdatingToken(null);
    }
  };

  const handleToggleAutoRun = async (token: SavedToken, e: React.MouseEvent) => {
    e.stopPropagation();
    if (!token.config?.id) {
      toast({
        title: "No Configuration",
        description: "Please configure a Rewards Mode first from the token page",
        variant: "destructive",
      });
      return;
    }
    
    const hasActiveFlywheel = token.config.reflections_enabled || 
      token.config.decay_reflections_enabled || 
      token.config.loyalty_enabled || 
      token.config.reentry_penalty_enabled;
    
    if (!hasActiveFlywheel) {
      toast({
        title: "No Rewards Mode Active",
        description: "Please enable a Rewards Mode first",
        variant: "destructive",
      });
      return;
    }
    
    setTogglingAutoRun(token.id);
    
    const newAutoRunState = !token.config.auto_run_enabled;
    
    const { error } = await supabase
      .from("flywheel_configs")
      .update({
        auto_run_enabled: newAutoRunState,
        auto_run_started_at: newAutoRunState ? new Date().toISOString() : null,
      })
      .eq("id", token.config.id);
    
    if (error) {
      toast({
        title: "Error",
        description: "Failed to update auto-run setting",
        variant: "destructive",
      });
    } else {
      toast({
        title: newAutoRunState ? "Auto-Run Enabled" : "Auto-Run Disabled",
        description: newAutoRunState 
          ? "Rewards will be distributed automatically every 30 minutes" 
          : "You can now claim and distribute rewards manually",
      });
      loadTokens();
    }
    
    setTogglingAutoRun(null);
  };

  const getTokenActiveMode = (token: SavedToken): FlywheelModeType | null => {
    if (!token.config) return null;
    if (token.config.reflections_enabled) return "reflections";
    if (token.config.decay_reflections_enabled) return "decay_reflections";
    if (token.config.loyalty_enabled) return "loyalty";
    if (token.config.reentry_penalty_enabled) return "reentry_penalty";
    return null;
  };

  if (authLoading) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <Loader2 className="w-8 h-8 animate-spin text-primary" />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background">
      <Navbar />
      
      <main className="pt-20 px-4 md:px-8 max-w-7xl mx-auto pb-12">
        {/* Header */}
        <div className="flex items-center justify-between mb-8">
          <div>
            <h1 className="text-2xl md:text-3xl font-bold text-foreground">Developer Dashboard</h1>
            <p className="text-sm text-muted-foreground mt-1">
              Manage your wallets and configure token rewards
            </p>
          </div>
          <Button variant="outline" size="sm" onClick={signOut} className="hidden md:flex">
            Sign Out
          </Button>
        </div>

        {/* Stats Overview */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-8">
          <div className="p-4 rounded-xl border border-border bg-card/50 backdrop-blur-sm">
            <div className="flex items-center gap-3">
              <div className="p-2 rounded-lg bg-primary/10">
                <Wallet className="w-5 h-5 text-primary" />
              </div>
              <div>
                <p className="text-2xl font-bold text-foreground">{wallets.length}</p>
                <p className="text-xs text-muted-foreground">Wallets</p>
              </div>
            </div>
          </div>
          <div className="p-4 rounded-xl border border-border bg-card/50 backdrop-blur-sm">
            <div className="flex items-center gap-3">
              <div className="p-2 rounded-lg bg-yellow-500/10">
                <Coins className="w-5 h-5 text-yellow-400" />
              </div>
              <div>
                <p className="text-2xl font-bold text-foreground">{tokens.length}</p>
                <p className="text-xs text-muted-foreground">Tokens</p>
              </div>
            </div>
          </div>
          <div className="p-4 rounded-xl border border-border bg-card/50 backdrop-blur-sm">
            <div className="flex items-center gap-3">
              <div className="p-2 rounded-lg bg-green-500/10">
                <Zap className="w-5 h-5 text-green-400" />
              </div>
              <div>
                <p className="text-2xl font-bold text-foreground">
                  {tokens.filter(t => t.config?.auto_run_enabled).length}
                </p>
                <p className="text-xs text-muted-foreground">Auto-Running</p>
              </div>
            </div>
          </div>
          <div className="p-4 rounded-xl border border-border bg-card/50 backdrop-blur-sm">
            <div className="flex items-center gap-3">
              <div className="p-2 rounded-lg bg-purple-500/10">
                <TrendUp className="w-5 h-5 text-purple-400" />
              </div>
              <div>
                <p className="text-2xl font-bold text-foreground">
                  {totalDevStats.sol.toFixed(3)}
                </p>
                <p className="text-xs text-muted-foreground">SOL Distributed</p>
              </div>
            </div>
          </div>
        </div>

        {/* Total Distribution History - Collapsible */}
        {detailedHistory && detailedHistory.total_transactions > 0 && (
          <div className="rounded-xl border border-border bg-gradient-to-br from-card/80 to-card/40 backdrop-blur-sm mb-8 overflow-hidden">
            {/* Header - Clickable */}
            <button
              onClick={() => setHistoryExpanded(!historyExpanded)}
              className="w-full px-5 py-4 bg-gradient-to-r from-primary/10 to-transparent flex items-center justify-between hover:from-primary/15 transition-colors"
            >
              <div className="flex items-center gap-3">
                <div className="p-2.5 rounded-lg bg-primary/20">
                  <TrendUp className="w-5 h-5 text-primary" />
                </div>
                <div className="text-left">
                  <h3 className="font-bold text-lg text-foreground">Distribution Report</h3>
                  <p className="text-xs text-muted-foreground">
                    {detailedHistory.total_sol.toFixed(4)} SOL distributed • {detailedHistory.total_transactions} transactions
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-3">
                <Badge variant="secondary" className="text-xs font-mono">
                  {detailedHistory.reward_breakdowns.length} reward types
                </Badge>
                <ChevronRight className={`w-5 h-5 text-muted-foreground transition-transform ${historyExpanded ? "rotate-90" : ""}`} />
              </div>
            </button>
            
            {/* Expandable Content */}
            {historyExpanded && (
              <>
                {/* Summary Stats */}
                <div className="px-5 py-4 grid grid-cols-2 md:grid-cols-3 gap-4 border-t border-border/50">
                  <div className="p-3 rounded-lg bg-background/50">
                    <p className="text-xs text-muted-foreground uppercase tracking-wider mb-1">Total Value Distributed</p>
                    <p className="text-xl font-bold text-foreground">{detailedHistory.total_sol.toFixed(4)} SOL</p>
                    <p className="text-xs text-muted-foreground">≈ ${(detailedHistory.total_sol * solPrice).toFixed(2)} USD</p>
                  </div>
                  <div className="p-3 rounded-lg bg-background/50">
                    <p className="text-xs text-muted-foreground uppercase tracking-wider mb-1">Reward Types Used</p>
                    <p className="text-xl font-bold text-foreground">{detailedHistory.reward_breakdowns.length}</p>
                    <p className="text-xs text-muted-foreground">Different tokens</p>
                  </div>
                  <div className="p-3 rounded-lg bg-background/50 col-span-2 md:col-span-1">
                    <p className="text-xs text-muted-foreground uppercase tracking-wider mb-1">Tokens Rewarded</p>
                    <p className="text-xl font-bold text-foreground">{detailedHistory.by_token.length}</p>
                    <p className="text-xs text-muted-foreground">Active flywheels</p>
                  </div>
                </div>
                
                {/* Tokens Distribution */}
                <div className="px-5 py-4 border-t border-border/50">
                  <h4 className="text-sm font-semibold text-foreground mb-3 flex items-center gap-2">
                    <Coins className="w-4 h-4 text-yellow-400" />
                    Tokens
                  </h4>
                  <div className="space-y-2 max-h-[400px] overflow-y-auto pr-1">
                    {detailedHistory.by_token.map((item, idx) => {
                      const isSol = item.reward_token_symbol === "SOL";
                      const solLogo = "https://raw.githubusercontent.com/solana-labs/token-list/main/assets/mainnet/So11111111111111111111111111111111111111112/logo.png";
                      
                      return (
                        <div key={idx} className="flex items-center justify-between p-3 rounded-lg bg-background/30 hover:bg-background/50 transition-colors group">
                          <div className="flex items-center gap-3">
                            {item.token_image ? (
                              <img src={item.token_image} alt={item.token_symbol || ""} className="w-8 h-8 rounded-full ring-2 ring-border" />
                            ) : (
                              <div className="w-8 h-8 rounded-full bg-gradient-to-br from-yellow-500/20 to-yellow-500/5 flex items-center justify-center ring-2 ring-border">
                                <Coins className="w-4 h-4 text-yellow-400" />
                              </div>
                            )}
                            <div>
                              <p className="font-semibold text-foreground text-sm">
                                {item.token_name || item.token_symbol || "Unknown Token"}
                                {item.token_symbol && item.token_name && (
                                  <span className="ml-1 text-muted-foreground font-normal">({item.token_symbol})</span>
                                )}
                              </p>
                              <div className="flex items-center gap-2">
                                <div className="flex items-center gap-1 px-1.5 py-0.5 rounded bg-background/50 border border-border/50">
                                  {isSol ? (
                                    <img src={solLogo} alt="SOL" className="w-3 h-3 rounded-full" />
                                  ) : item.reward_token_logo ? (
                                    <img src={item.reward_token_logo} alt={item.reward_token_symbol} className="w-3 h-3 rounded-full" />
                                  ) : null}
                                  <span className="text-[10px] font-medium text-muted-foreground">{item.reward_token_symbol}</span>
                                </div>
                                <span className="text-xs text-muted-foreground">{item.transaction_count} tx</span>
                              </div>
                            </div>
                          </div>
                          <div className="text-right">
                            <p className="font-bold text-foreground text-sm">
                              {isSol
                                ? `${item.total_distributed.toFixed(4)} SOL`
                                : `${item.total_distributed.toLocaleString(undefined, { maximumFractionDigits: 2 })} ${item.reward_token_symbol}`
                              }
                            </p>
                            <p className="text-xs text-muted-foreground">
                              ≈ ${(item.total_sol_value * solPrice).toFixed(2)} USD
                            </p>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </>
            )}
          </div>
        )}

        {/* Wallets Section */}
        <div className="rounded-xl border border-border bg-card/50 backdrop-blur-sm overflow-hidden mb-8">
          <div className="flex items-center justify-between px-5 py-4 border-b border-border bg-card/80">
            <div className="flex items-center gap-3">
              <div className="p-2 rounded-lg bg-primary/10">
                <Wallet className="w-5 h-5 text-primary" />
              </div>
              <div>
                <h2 className="font-semibold text-foreground">Dev Wallets</h2>
                <p className="text-xs text-muted-foreground">{wallets.length} wallet{wallets.length !== 1 ? "s" : ""} imported</p>
              </div>
            </div>
            <Dialog open={importDialogOpen} onOpenChange={setImportDialogOpen}>
              <DialogTrigger asChild>
                <Button size="sm">
                  <Plus className="w-4 h-4 mr-2" />
                  Add Wallet
                </Button>
              </DialogTrigger>
              <DialogContent className="sm:max-w-md">
                <DialogHeader>
                  <DialogTitle className="flex items-center gap-2">
                    <Wallet className="w-5 h-5 text-primary" />
                    Import Dev Wallet
                  </DialogTitle>
                </DialogHeader>
                <Tabs defaultValue="private-key" className="w-full mt-4">
                  <TabsList className="grid w-full grid-cols-2 mb-4">
                    <TabsTrigger value="private-key" className="flex items-center gap-2">
                      <Key className="w-4 h-4" />
                      Private Key
                    </TabsTrigger>
                    <TabsTrigger value="mnemonic" className="flex items-center gap-2">
                      <FileText className="w-4 h-4" />
                      Seed Phrase
                    </TabsTrigger>
                  </TabsList>

                  <TabsContent value="private-key" className="space-y-4">
                    <div className="space-y-2">
                      <Label className="text-sm text-foreground">Private Key (Base58)</Label>
                      <div className="relative">
                        <Input
                          type={showPrivateKey ? "text" : "password"}
                          placeholder="Enter your private key"
                          value={privateKey}
                          onChange={(e) => setPrivateKey(e.target.value)}
                          className="bg-background/50 font-mono text-sm pr-10"
                        />
                        <button
                          type="button"
                          onClick={() => setShowPrivateKey(!showPrivateKey)}
                          className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground transition-colors"
                        >
                          {showPrivateKey ? <EyeOff size={16} /> : <Eye size={16} />}
                        </button>
                      </div>
                    </div>
                    <Button 
                      onClick={handleImportPrivateKey} 
                      disabled={importing || !privateKey}
                      className="w-full"
                    >
                      {importing ? (
                        <>
                          <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                          Importing...
                        </>
                      ) : (
                        <>
                          <Wallet className="w-4 h-4 mr-2" />
                          Import Wallet
                        </>
                      )}
                    </Button>
                  </TabsContent>

                  <TabsContent value="mnemonic" className="space-y-4">
                    <div className="space-y-2">
                      <Label className="text-sm text-foreground">Seed Phrase (12 or 24 words)</Label>
                      <div className="relative">
                        <Input
                          type={showMnemonic ? "text" : "password"}
                          placeholder="Enter your seed phrase separated by spaces"
                          value={mnemonic}
                          onChange={(e) => setMnemonic(e.target.value)}
                          className="bg-background/50 font-mono text-sm pr-10"
                        />
                        <button
                          type="button"
                          onClick={() => setShowMnemonic(!showMnemonic)}
                          className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground transition-colors"
                        >
                          {showMnemonic ? <EyeOff size={16} /> : <Eye size={16} />}
                        </button>
                      </div>
                    </div>
                    <Button 
                      onClick={handleImportMnemonic} 
                      disabled={importing || !mnemonic}
                      className="w-full"
                    >
                      {importing ? (
                        <>
                          <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                          Importing...
                        </>
                      ) : (
                        <>
                          <Wallet className="w-4 h-4 mr-2" />
                          Import Wallet
                        </>
                      )}
                    </Button>
                  </TabsContent>
                </Tabs>
              </DialogContent>
            </Dialog>
          </div>

          {wallets.length === 0 ? (
            <div className="p-8 text-center">
              <div className="p-3 rounded-full bg-muted/50 w-fit mx-auto mb-3">
                <Wallet className="w-6 h-6 text-muted-foreground" />
              </div>
              <p className="text-sm font-medium text-foreground mb-1">No wallets imported</p>
              <p className="text-xs text-muted-foreground">
                Click "Add Wallet" to import your first dev wallet
              </p>
            </div>
          ) : (
            <div className="divide-y divide-border">
              {wallets.map((wallet) => (
                <div 
                  key={wallet.id}
                  className="flex items-center justify-between p-4 hover:bg-muted/30 transition-colors"
                >
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-lg bg-primary/10 flex items-center justify-center">
                      <Wallet className="w-5 h-5 text-primary" />
                    </div>
                    <div>
                      <p className="font-mono text-sm text-foreground">
                        {wallet.wallet_address.slice(0, 8)}...{wallet.wallet_address.slice(-8)}
                      </p>
                      <div className="flex items-center gap-2 text-xs text-muted-foreground">
                        <span>{wallet.network}</span>
                        <span>•</span>
                        <span>{tokens.filter(t => t.wallet_id === wallet.id).length} tokens</span>
                        {wallet.distribution_stats && wallet.distribution_stats.distribution_count > 0 && (
                          <>
                            <span>•</span>
                            <span className="text-green-400">
                              {wallet.distribution_stats.total_distributed_sol.toFixed(4)} SOL sent
                            </span>
                            <span>•</span>
                            <span className="text-blue-400">
                              {wallet.distribution_stats.unique_holders} holders
                            </span>
                          </>
                        )}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-1">
                    <Button
                      variant="ghost"
                      size="sm"
                      className="h-8 w-8 p-0"
                      onClick={() => handleRefreshTokens(wallet.id, wallet.wallet_address, wallet.network as NetworkType)}
                      disabled={fetchingTokens}
                    >
                      <RefreshCw className={`w-4 h-4 ${fetchingTokens ? 'animate-spin' : ''}`} />
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      className="h-8 w-8 p-0"
                      onClick={() => window.open(`https://solscan.io/account/${wallet.wallet_address}`, '_blank')}
                    >
                      <ExternalLink className="w-4 h-4" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      className="h-8 w-8 p-0 text-destructive hover:text-destructive"
                      onClick={() => handleDeleteWallet(wallet.id)}
                    >
                      <Trash size={16} weight="bold" />
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Tokens Section */}
        <div className="rounded-xl border border-border bg-card/50 backdrop-blur-sm overflow-hidden">
          <div className="flex items-center justify-between px-5 py-4 border-b border-border bg-card/80">
            <div className="flex items-center gap-3">
              <div className="p-2 rounded-lg bg-yellow-500/10">
                <Coins className="w-5 h-5 text-yellow-400" />
              </div>
              <div>
                <h2 className="font-semibold text-foreground">Your Tokens</h2>
                <p className="text-xs text-muted-foreground">{tokens.length} token{tokens.length !== 1 ? "s" : ""} discovered</p>
              </div>
            </div>
            {wallets.length > 0 && (
              <ImportTokenDialog
                wallets={wallets}
                userId={user!.id}
                onTokenImported={loadTokens}
              />
            )}
          </div>

          {tokens.length === 0 ? (
            <div className="p-8 text-center">
              <div className="p-3 rounded-full bg-muted/50 w-fit mx-auto mb-3">
                <Coins className="w-6 h-6 text-muted-foreground" />
              </div>
              <p className="text-sm font-medium text-foreground mb-1">No tokens found</p>
              <p className="text-xs text-muted-foreground mb-4">
                Import a token using the contract address
              </p>
              {wallets.length > 0 && (
                <ImportTokenDialog
                  wallets={wallets}
                  userId={user!.id}
                  onTokenImported={loadTokens}
                />
              )}
            </div>
          ) : (
            <div className="p-4 space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {tokens.map((token) => {
                const activeMode = getTokenActiveMode(token);
                const modeInfo = activeMode ? getFlywheelModeInfo(activeMode) : null;
                
                return (
                  <div 
                    key={token.id}
                    className="p-4 rounded-xl bg-background/50 border border-border hover:border-primary/40 transition-all cursor-pointer group"
                    onClick={() => navigate(`/token/${token.id}`)}
                  >
                    {/* Token Header */}
                    <div className="flex items-start gap-3 mb-3">
                      {token.image_url ? (
                        <img 
                          src={token.image_url} 
                          alt={token.name || "Token"}
                          className="w-12 h-12 rounded-xl object-cover ring-2 ring-border group-hover:ring-primary/30 transition-all"
                        />
                      ) : (
                        <div className="w-12 h-12 rounded-xl bg-primary/10 flex items-center justify-center text-primary font-bold ring-2 ring-border">
                          {token.symbol?.slice(0, 2) || "?"}
                        </div>
                      )}
                      <div className="flex-1 min-w-0">
                        <h3 className="font-semibold text-foreground truncate group-hover:text-primary transition-colors">
                          {token.name || "Unknown Token"}
                        </h3>
                        <p className="text-xs text-primary font-mono">
                          ${token.symbol || "???"}
                        </p>
                        <p className="text-[10px] text-muted-foreground font-mono truncate mt-0.5">
                          {token.mint_address.slice(0, 12)}...
                        </p>
                      </div>
                      <ChevronRight className="w-5 h-5 text-muted-foreground group-hover:text-primary transition-colors shrink-0" />
                    </div>
                    
                    {/* Mode & Status */}
                    <div className="flex flex-wrap items-center gap-1.5 mb-3">
                      {activeMode && modeInfo ? (
                        <div className="flex items-center gap-2">
                          <FlywheelModeIcon mode={activeMode} size="sm" />
                          <span className={`text-xs font-semibold ${modeInfo.color}`}>{modeInfo.name}</span>
                        </div>
                      ) : (
                        <Badge variant="outline" className="text-muted-foreground">
                          Not Configured
                        </Badge>
                      )}
                      {token.config?.reward_token_symbol && (
                        <Badge variant="outline" className="bg-primary/10 text-primary border-primary/30 flex items-center gap-1">
                          {token.config.reward_token_logo && (
                            <img src={token.config.reward_token_logo} alt="" className="w-3 h-3 rounded-full" />
                          )}
                          {token.config.reward_token_symbol}
                        </Badge>
                      )}
                    </div>

                    {/* Distribution Stats */}
                    {token.stats && token.stats.total_transactions > 0 && (
                      <div className="p-2.5 rounded-lg bg-purple-500/10 border border-purple-500/20 mb-3">
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-2">
                            <TrendUp className="w-3.5 h-3.5 text-purple-400" />
                            <span className="text-xs font-medium text-purple-400">Distributed</span>
                          </div>
                          <span className="text-xs text-purple-300">{token.stats.total_transactions} tx</span>
                        </div>
                        <div className="mt-1.5 flex items-baseline gap-2">
                          <span className="text-sm font-bold text-foreground">
                            {token.stats.total_sol_distributed.toFixed(4)} SOL
                          </span>
                          <span className="text-[10px] text-muted-foreground">
                            ~${(token.stats.total_sol_distributed * solPrice).toFixed(2)}
                          </span>
                        </div>
                        {token.stats.total_tokens_distributed > 0 && (
                          <p className="text-[10px] text-muted-foreground mt-0.5">
                            {token.stats.total_tokens_distributed.toLocaleString()} {token.stats.reward_token_symbol || "tokens"}
                          </p>
                        )}
                      </div>
                    )}
                    
                    {activeMode && (
                      <div 
                        className="flex items-center justify-between p-2.5 rounded-lg bg-muted/30 border border-border"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <div className="flex items-center gap-2">
                          {token.config?.auto_run_enabled ? (
                            <div className="relative">
                              <Play className="w-4 h-4 text-green-400" />
                              <span className="absolute -top-0.5 -right-0.5 w-2 h-2 bg-green-400 rounded-full animate-pulse" />
                            </div>
                          ) : (
                            <Pause className="w-4 h-4 text-muted-foreground" />
                          )}
                          <div>
                            <span className="text-xs font-medium text-foreground">Auto-Run</span>
                            <p className="text-[10px] text-muted-foreground">
                              {token.config?.auto_run_enabled ? "Active" : "Paused"}
                            </p>
                          </div>
                        </div>
                        <Switch
                          checked={token.config?.auto_run_enabled || false}
                          onCheckedChange={() => handleToggleAutoRun(token, { stopPropagation: () => {} } as React.MouseEvent)}
                          disabled={togglingAutoRun === token.id}
                          className="data-[state=checked]:bg-green-500"
                        />
                      </div>
                    )}
                  </div>
                );
              })}
              </div>
            </div>
          )}
        </div>
      </main>
    </div>
  );
};

export default Dashboard;
