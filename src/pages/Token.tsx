import { useEffect, useState } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { useAuth } from "@/hooks/useAuth";
import { supabase } from "@/integrations/supabase/client";
import { Navbar } from "@/components/layout/Navbar";
import { Button } from "@/components/ui/button";
import { 
  ArrowLeft, 
  ExternalLink, 
  Loader2,
  Copy,
  Check,
  TrendingUp,
  TrendingDown,
  Users,
  Wallet,
  RefreshCw,
  Coins,
  ChevronDown,
  Settings2,
} from "lucide-react";
import { toast } from "@/hooks/use-toast";
import { CollapsibleChart } from "@/components/token/CollapsibleChart";
import { FlywheelsDashboard, FlywheelId, FlywheelConfig } from "@/components/token/FlywheelsDashboard";
import { FlywheelTransactionsLog } from "@/components/token/FlywheelTransactionsLog";
import { HolderEligibilityCard } from "@/components/token/HolderEligibilityCard";
import { DistributionConfig, TokenOption, POPULAR_TOKENS, FlywheelParams, defaultParams, FlywheelId as DistFlywheelId } from "@/components/token/DistributionConfig";
import { RewardSimulator } from "@/components/token/RewardSimulator";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";

interface TokenData {
  id: string;
  mint_address: string;
  name: string | null;
  symbol: string | null;
  description: string | null;
  image_url: string | null;
  wallet_id: string;
  created_at: string;
}

interface WalletData {
  id: string;
  wallet_address: string;
}

interface TokenMetadata {
  mint: string;
  name?: string;
  symbol?: string;
  description?: string;
  image_uri?: string;
  twitter?: string;
  telegram?: string;
  website?: string;
  price_usd?: number;
  price_change_24h?: number;
  volume_24h?: number;
  liquidity_usd?: number;
  fdv?: number;
  market_cap?: number;
  txns_24h_buys?: number;
  txns_24h_sells?: number;
  dex_id?: string;
  pair_address?: string;
}

interface Holder {
  address: string;
  amount: number;
  percentage: number;
  uiAmount: string;
}

interface Trade {
  signature: string;
  type: "buy" | "sell";
  amount: number;
  priceUsd: number;
  maker: string;
  timestamp: number;
}

interface EligibleHolder {
  wallet_address: string;
  percentage: number;
  days_held: number;
  reward_share: number;
}

const Token = () => {
  const { id } = useParams<{ id: string }>();
  const { user, loading: authLoading } = useAuth();
  const navigate = useNavigate();
  
  const [token, setToken] = useState<TokenData | null>(null);
  const [wallet, setWallet] = useState<WalletData | null>(null);
  const [metadata, setMetadata] = useState<TokenMetadata | null>(null);
  const [holders, setHolders] = useState<Holder[]>([]);
  const [trades, setTrades] = useState<Trade[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [copied, setCopied] = useState(false);
  const [activeFlywheel, setActiveFlywheel] = useState<FlywheelId>("none");
  const [activeConfig, setActiveConfig] = useState<FlywheelConfig | undefined>();
  const [rewardToken, setRewardToken] = useState<TokenOption>(POPULAR_TOKENS[0]);
  const [eligibleHolders, setEligibleHolders] = useState<EligibleHolder[]>([]);
  const [transactionsKey, setTransactionsKey] = useState(0);
  const [savingRewardToken, setSavingRewardToken] = useState(false);
  const [flywheelParams, setFlywheelParams] = useState<FlywheelParams>(defaultParams);
  const [savingConfig, setSavingConfig] = useState(false);
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);
  const [configSavedTrigger, setConfigSavedTrigger] = useState(0); // Trigger reload
  const [configOpen, setConfigOpen] = useState(true); // Distribution config collapsible
  const [sharedConfigId, setSharedConfigId] = useState<string | null>(null); // Config ID from any token with same mint
  const [sharedConfigTokenId, setSharedConfigTokenId] = useState<string | null>(null); // Token ID that owns the shared config
  
  // Wallet balance & claim state
  const [solBalance, setSolBalance] = useState<number | null>(null);
  const [checkingBalance, setCheckingBalance] = useState(false);
  const [claiming, setClaiming] = useState(false);

  const MIN_SOL_RESERVE = 0.005;

  const fetchWalletBalance = async (walletAddress: string) => {
    setCheckingBalance(true);
    try {
      const { data, error } = await supabase.functions.invoke("get-wallet-balance", {
        body: { wallet_address: walletAddress },
      });
      if (!error && data?.balance !== undefined) {
        setSolBalance(data.balance);
      }
    } catch (err) {
      console.error("Error fetching balance:", err);
    } finally {
      setCheckingBalance(false);
    }
  };

  const claimCreatorRewards = async () => {
    if (!wallet || !user || !token || solBalance === null || solBalance < MIN_SOL_RESERVE) {
      toast({ title: "Insufficient SOL for fees", variant: "destructive" });
      return;
    }
    setClaiming(true);
    try {
      const { data, error } = await supabase.functions.invoke("claim-creator-rewards", {
        body: { wallet_id: wallet.id, pool: "pump", priorityFee: 0.0001 },
      });
      if (error) throw error;
      if (data?.error) throw new Error(data.error);

      if (data?.success === false && data?.message) {
        toast({ title: "No creator fees", description: data.message });
      } else if (data?.success) {
        // Log claim transaction to database
        await supabase.from("flywheel_transactions").insert({
          token_id: token.id,
          user_id: user.id,
          flywheel_type: "claim",
          action: "Creator Fee Claim",
          amount_sol: data.claimed_amount || null,
          tx_signature: data.signature || null,
          status: "success",
          details: {
            network: "mainnet-beta",
            claimed_amount: data.claimed_amount,
            auto_triggered: false,
          },
        });

        toast({
          title: "Creator rewards claimed!",
          description: (
            <a href={data.explorer} target="_blank" rel="noopener noreferrer" className="flex items-center gap-1 text-primary hover:underline">
              View on Solscan <ExternalLink className="w-3 h-3" />
            </a>
          ),
        });
        
        // Refresh transactions list and balance
        setTransactionsKey((prev) => prev + 1);
        setTimeout(() => wallet && fetchWalletBalance(wallet.wallet_address), 2000);
      }
    } catch (err: unknown) {
      const errorMessage = err instanceof Error ? err.message : "Unknown error";
      
      // Parse user-friendly error message
      let userFriendlyError = errorMessage;
      let userAction: string | undefined;
      
      if (errorMessage.includes("insufficient lamports")) {
        // Extract the lamport amounts from error like "insufficient lamports 1937875, need 2039280"
        const match = errorMessage.match(/insufficient lamports (\d+), need (\d+)/);
        if (match) {
          const have = parseInt(match[1]) / 1e9;
          const need = parseInt(match[2]) / 1e9;
          const shortfall = need - have;
          userFriendlyError = `Insufficient SOL to create reward token account. Have: ${have.toFixed(6)} SOL, Need: ${need.toFixed(6)} SOL`;
          userAction = `Deposit at least ${shortfall.toFixed(6)} SOL to your dev wallet to cover ATA creation costs.`;
        } else {
          userFriendlyError = "Insufficient SOL to create reward token account";
          userAction = "Deposit more SOL to your dev wallet to cover ATA creation costs.";
        }
      } else if (errorMessage.includes("No creator fee")) {
        userFriendlyError = "No creator fees available to claim";
      }
      
      // Log failed claim to database
      if (token && user) {
        await supabase.from("flywheel_transactions").insert({
          token_id: token.id,
          user_id: user.id,
          flywheel_type: "claim",
          action: `Claim Failed: ${userFriendlyError}`,
          amount_sol: null,
          tx_signature: null,
          status: "failed",
          details: {
            network: "mainnet-beta",
            error: userFriendlyError,
            last_error: errorMessage,
            user_action: userAction,
            auto_triggered: false,
          },
        });
      }
      
      toast({ title: "Claim failed", description: userFriendlyError, variant: "destructive" });
    } finally {
      setClaiming(false);
    }
  };

  useEffect(() => {
    if (!authLoading && !user) {
      navigate("/auth");
    }
  }, [user, authLoading, navigate]);

  useEffect(() => {
    if (user && id) {
      loadToken();
    }
  }, [user, id]);

  const loadToken = async () => {
    if (!id) return;
    
    const { data, error } = await supabase
      .from("tokens")
      .select("*")
      .eq("id", id)
      .maybeSingle();
    
    if (error || !data) {
      toast({ title: "Token not found", variant: "destructive" });
      navigate("/dashboard");
      return;
    }
    
    setToken(data);
    
    // Fetch associated wallet
    const { data: walletData } = await supabase
      .from("wallets")
      .select("id, wallet_address")
      .eq("id", data.wallet_id)
      .maybeSingle();
    
    if (walletData) {
      setWallet(walletData);
      fetchWalletBalance(walletData.wallet_address);
    }
    
    // Load config - first try by token_id, then by any token with same mint_address
    let configData = null;
    
    const { data: ownConfig } = await supabase
      .from("flywheel_configs")
      .select("id, token_id, reward_token_mint, reward_token_symbol, reward_token_name, reward_token_logo, decay_multiplier, decay_period_days, loyalty_min_hold_days, reentry_cooldown_hours, reward_allocation_percentage, dev_split_wallet_address, reflections_enabled, decay_reflections_enabled, loyalty_enabled, reentry_penalty_enabled")
      .eq("token_id", id)
      .maybeSingle();
    
    if (ownConfig) {
      configData = ownConfig;
    } else {
      // Look for config from any token with the same mint_address
      const { data: tokensWithSameMint } = await supabase
        .from("tokens")
        .select("id")
        .eq("mint_address", data.mint_address)
        .neq("id", id);
      
      if (tokensWithSameMint && tokensWithSameMint.length > 0) {
        const otherTokenIds = tokensWithSameMint.map(t => t.id);
        const { data: sharedConfig } = await supabase
          .from("flywheel_configs")
          .select("id, token_id, reward_token_mint, reward_token_symbol, reward_token_name, reward_token_logo, decay_multiplier, decay_period_days, loyalty_min_hold_days, reentry_cooldown_hours, reward_allocation_percentage, dev_split_wallet_address, reflections_enabled, decay_reflections_enabled, loyalty_enabled, reentry_penalty_enabled")
          .in("token_id", otherTokenIds)
          .limit(1)
          .maybeSingle();
        
        if (sharedConfig) {
          configData = sharedConfig;
        }
      }
    }
    
    if (configData?.reward_token_mint && configData?.reward_token_symbol) {
      setRewardToken({
        mint: configData.reward_token_mint,
        symbol: configData.reward_token_symbol,
        name: configData.reward_token_name || configData.reward_token_symbol,
        logo: configData.reward_token_logo || undefined,
      });
    }
    
    // Load flywheel params from config
    if (configData) {
      // Store the shared config ID for later updates
      setSharedConfigId(configData.id);
      setSharedConfigTokenId(configData.token_id);
      
      setFlywheelParams({
        decay_multiplier: configData.decay_multiplier ?? 1.5,
        decay_period_days: configData.decay_period_days ?? 7,
        loyalty_min_hold_days: configData.loyalty_min_hold_days ?? 7,
        reentry_cooldown_hours: configData.reentry_cooldown_hours ?? 24,
        reward_allocation_percentage: configData.reward_allocation_percentage ?? 100,
        dev_split_wallet_address: configData.dev_split_wallet_address || "",
      });
      
      // Set active flywheel based on saved config
      if (configData.decay_reflections_enabled) {
        setActiveFlywheel("decay_reflections");
      } else if (configData.loyalty_enabled) {
        setActiveFlywheel("loyalty");
      } else if (configData.reentry_penalty_enabled) {
        setActiveFlywheel("reentry_penalty");
      } else if (configData.reflections_enabled) {
        setActiveFlywheel("reflections");
      }
    }
    
    setLoading(false);
    fetchTokenMetadata(data.mint_address);
  };

  const fetchTokenMetadata = async (mint: string) => {
    try {
      const { data, error } = await supabase.functions.invoke("fetch-token-metadata", {
        body: { mint },
      });

      if (!error && data) {
        if (data.metadata) setMetadata(data.metadata);
        if (data.holders) setHolders(data.holders);
        if (data.trades) setTrades(data.trades);
      }
    } catch (err) {
      console.error("Error fetching token metadata:", err);
    }
  };

  const handleRefresh = async () => {
    if (!token) return;
    setRefreshing(true);
    await fetchTokenMetadata(token.mint_address);
    setRefreshing(false);
    toast({ title: "Refreshed" });
  };

  const copyToClipboard = (text: string) => {
    navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const formatNum = (n: number | undefined) => {
    if (n === undefined) return "-";
    if (n >= 1e6) return `$${(n / 1e6).toFixed(2)}M`;
    if (n >= 1e3) return `$${(n / 1e3).toFixed(2)}K`;
    return `$${n.toFixed(2)}`;
  };

  const formatPrice = (p: number | undefined) => {
    if (p === undefined) return "-";
    if (p < 0.00001) return `$${p.toExponential(2)}`;
    if (p < 0.01) return `$${p.toFixed(6)}`;
    return `$${p.toFixed(4)}`;
  };

  const formatAddress = (addr: string) => `${addr.slice(0, 4)}...${addr.slice(-4)}`;

  const formatTime = (ts: number) => {
    const diff = Date.now() - ts;
    if (diff < 60000) return "now";
    if (diff < 3600000) return `${Math.floor(diff / 60000)}m`;
    if (diff < 86400000) return `${Math.floor(diff / 3600000)}h`;
    return `${Math.floor(diff / 86400000)}d`;
  };

  const formatTokenAmount = (amount: string) => {
    const num = parseFloat(amount);
    if (num >= 1e9) return `${(num / 1e9).toFixed(2)}B`;
    if (num >= 1e6) return `${(num / 1e6).toFixed(2)}M`;
    if (num >= 1e3) return `${(num / 1e3).toFixed(2)}K`;
    return num.toFixed(2);
  };

  const handleRewardTokenChange = async (newToken: TokenOption) => {
    setRewardToken(newToken);
    
    // Save to flywheel_configs - use shared config if exists
    setSavingRewardToken(true);
    try {
      const payload = {
        reward_token_mint: newToken.mint,
        reward_token_symbol: newToken.symbol,
        reward_token_name: newToken.name,
        reward_token_logo: newToken.logo || null,
      };
      
      // Use shared config ID if we loaded one, otherwise check for own config
      if (sharedConfigId) {
        await supabase.from("flywheel_configs").update(payload).eq("id", sharedConfigId);
      } else {
        const { data: existing } = await supabase
          .from("flywheel_configs")
          .select("id")
          .eq("token_id", token?.id)
          .maybeSingle();
        
        if (existing?.id) {
          await supabase.from("flywheel_configs").update(payload).eq("id", existing.id);
          setSharedConfigId(existing.id);
        } else if (user && token) {
          const { data: newConfig } = await supabase.from("flywheel_configs").insert({
            ...payload,
            token_id: token.id,
            user_id: user.id,
          }).select("id").single();
          if (newConfig) setSharedConfigId(newConfig.id);
        }
      }
      
      toast({ title: "Reward token saved", description: `${newToken.symbol} selected` });
    } catch (err) {
      console.error("Error saving reward token:", err);
    } finally {
      setSavingRewardToken(false);
    }
  };

  const handleTransactionComplete = () => {
    // Trigger refresh of transactions log
    setTransactionsKey((prev) => prev + 1);
  };

  const handleFlywheelParamsChange = (params: FlywheelParams) => {
    setFlywheelParams(params);
    setHasUnsavedChanges(true);
  };

  const handleFlywheelSelect = (fw: FlywheelId) => {
    setActiveFlywheel(fw);
    setHasUnsavedChanges(true);
  };

  const saveDistributionConfig = async () => {
    if (!token || !user) return;
    
    setSavingConfig(true);
    try {
      // Build config based on selected flywheel
      // Use sharedConfigTokenId for the token_id to ensure config stays with original token
      const configTokenId = sharedConfigTokenId || token.id;
      
      const payload = {
        token_id: configTokenId,
        user_id: user.id,
        reward_token_mint: rewardToken.mint,
        reward_token_symbol: rewardToken.symbol,
        reward_token_name: rewardToken.name,
        reward_token_logo: rewardToken.logo || null,
        reflections_enabled: activeFlywheel === "reflections",
        decay_reflections_enabled: activeFlywheel === "decay_reflections",
        loyalty_enabled: activeFlywheel === "loyalty",
        reentry_penalty_enabled: activeFlywheel === "reentry_penalty",
        decay_multiplier: flywheelParams.decay_multiplier,
        decay_period_days: flywheelParams.decay_period_days,
        loyalty_min_hold_days: flywheelParams.loyalty_min_hold_days,
        reentry_cooldown_hours: flywheelParams.reentry_cooldown_hours,
        reward_allocation_percentage: flywheelParams.reward_allocation_percentage,
        dev_split_wallet_address: flywheelParams.reward_allocation_percentage < 100 ? flywheelParams.dev_split_wallet_address : null,
      };

      // Use shared config ID if we loaded one
      if (sharedConfigId) {
        await supabase.from("flywheel_configs").update(payload).eq("id", sharedConfigId);
      } else {
        const { data: newConfig } = await supabase.from("flywheel_configs").insert(payload).select("id").single();
        if (newConfig) {
          setSharedConfigId(newConfig.id);
          setSharedConfigTokenId(token.id);
        }
      }

      setHasUnsavedChanges(false);
      setConfigSavedTrigger(prev => prev + 1); // Trigger FlywheelsDashboard reload
      setConfigOpen(false); // Collapse after save
      toast({ title: "Configuration saved!" });
    } catch (err) {
      console.error("Error saving config:", err);
      toast({ title: "Error saving config", variant: "destructive" });
    } finally {
      setSavingConfig(false);
    }
  };

  if (authLoading || loading) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <Loader2 className="w-8 h-8 animate-spin text-primary" />
      </div>
    );
  }

  if (!token) return null;

  const name = metadata?.name || token.name || "Unknown";
  const symbol = metadata?.symbol || token.symbol || "???";
  const image = metadata?.image_uri || token.image_url;
  const change = metadata?.price_change_24h;
  const isUp = change !== undefined && change >= 0;

  return (
    <div className="min-h-screen bg-background">
      <Navbar />
      
      <main className="pt-20 px-3 sm:px-4 md:px-8 max-w-7xl mx-auto pb-8">
        {/* Header - Mobile Optimized */}
        <div className="flex flex-col gap-3 mb-4">
          {/* Row 1: Back + Token Info */}
          <div className="flex items-center gap-3">
            <Button variant="ghost" size="icon" className="shrink-0" onClick={() => navigate("/dashboard")}>
              <ArrowLeft className="w-5 h-5" />
            </Button>
            
            {image ? (
              <img src={image} alt={name} className="w-10 h-10 sm:w-12 sm:h-12 rounded-lg object-cover shrink-0" />
            ) : (
              <div className="w-10 h-10 sm:w-12 sm:h-12 rounded-lg bg-primary/20 flex items-center justify-center text-primary font-bold text-sm shrink-0">
                {symbol.slice(0, 2)}
              </div>
            )}
            
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h1 className="text-base sm:text-lg font-bold text-foreground truncate">{name}</h1>
                <span className="text-primary font-mono text-xs sm:text-sm">${symbol}</span>
              </div>
              <div className="flex items-center gap-1 text-xs text-muted-foreground">
                <span className="font-mono truncate max-w-[120px] sm:max-w-[180px]">{token.mint_address}</span>
                <button onClick={() => copyToClipboard(token.mint_address)} className="hover:text-foreground shrink-0">
                  {copied ? <Check className="w-3 h-3 text-green-500" /> : <Copy className="w-3 h-3" />}
                </button>
              </div>
            </div>
          </div>

          {/* Row 2: Price + Stats */}
          <div className="flex items-center gap-2 flex-wrap px-1">
            <span className="font-semibold text-foreground text-sm sm:text-base">{formatPrice(metadata?.price_usd)}</span>
            {change !== undefined && (
              <span className={`flex items-center gap-0.5 text-xs sm:text-sm ${isUp ? "text-green-500" : "text-red-500"}`}>
                {isUp ? <TrendingUp className="w-3 h-3" /> : <TrendingDown className="w-3 h-3" />}
                {isUp ? "+" : ""}{change.toFixed(2)}%
              </span>
            )}
            <div className="flex items-center gap-2 text-xs">
              <span className="text-muted-foreground">Vol</span>
              <span className="font-semibold text-foreground">{formatNum(metadata?.volume_24h)}</span>
              <span className="text-muted-foreground">MCap</span>
              <span className="font-semibold text-foreground">{formatNum(metadata?.market_cap || metadata?.fdv)}</span>
            </div>
            {wallet && (
              <span className="px-2 py-0.5 rounded bg-primary/20 text-primary text-[10px] font-mono">
                Dev: {wallet.wallet_address.slice(0, 4)}...{wallet.wallet_address.slice(-4)}
              </span>
            )}
          </div>

          {/* Row 3: Actions */}
          <div className="flex items-center gap-2 flex-wrap">
            {/* Wallet Balance & Claim */}
            {wallet && (
              <TooltipProvider>
                <div className="flex items-center gap-1 px-2 py-1 rounded-lg bg-muted/50 border border-border">
                  <Wallet className="w-3.5 h-3.5 text-primary" />
                  <span className="text-xs font-semibold text-foreground">
                    {checkingBalance ? "..." : solBalance !== null ? `${solBalance.toFixed(4)} SOL` : "-"}
                  </span>
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-5 w-5"
                        onClick={() => fetchWalletBalance(wallet.wallet_address)}
                        disabled={checkingBalance}
                      >
                        <RefreshCw className={`w-3 h-3 ${checkingBalance ? "animate-spin" : ""}`} />
                      </Button>
                    </TooltipTrigger>
                    <TooltipContent>Refresh Balance</TooltipContent>
                  </Tooltip>
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-5 w-5"
                        onClick={claimCreatorRewards}
                        disabled={claiming || solBalance === null || solBalance < MIN_SOL_RESERVE}
                      >
                        {claiming ? <Loader2 className="w-3 h-3 animate-spin" /> : <Coins className="w-3 h-3" />}
                      </Button>
                    </TooltipTrigger>
                    <TooltipContent>Claim Creator Rewards</TooltipContent>
                  </Tooltip>
                </div>
              </TooltipProvider>
            )}
            
            <Button variant="outline" size="sm" className="text-xs h-8" onClick={() => window.open(`https://pump.fun/${token.mint_address}`, '_blank')}>
              <ExternalLink className="w-3 h-3 mr-1" />Pump
            </Button>
            <Button variant="outline" size="sm" className="text-xs h-8" onClick={() => window.open(`https://solscan.io/token/${token.mint_address}`, '_blank')}>
              <ExternalLink className="w-3 h-3 mr-1" />Solscan
            </Button>
          </div>
        </div>

        {/* Distribution Config - Collapsible */}
        {user && wallet && (
          <div className="mb-4">
            {/* Collapsed Header */}
            {!configOpen && (
              <button
                onClick={() => setConfigOpen(true)}
                className="w-full flex items-center justify-between p-3 rounded-xl border border-border/50 bg-gradient-to-br from-card/80 to-card/40 backdrop-blur-sm hover:border-primary/30 transition-all"
              >
                <div className="flex items-center gap-2">
                  <Settings2 className="w-4 h-4 text-primary" />
                  <span className="text-sm font-semibold text-foreground">Distribution Config</span>
                  <span className="text-xs text-muted-foreground">({rewardToken.symbol} • {activeFlywheel !== "none" ? activeFlywheel.replace(/_/g, " ") : "select mode"})</span>
                </div>
                <ChevronDown className="w-4 h-4 text-muted-foreground" />
              </button>
            )}

            {/* Expanded Config */}
            {configOpen && (
              <DistributionConfig
                tokenId={token.id}
                userId={user.id}
                selectedToken={rewardToken}
                onTokenSelect={handleRewardTokenChange}
                scannedToken={{
                  symbol: metadata?.symbol || token.symbol || "TOKEN",
                  name: metadata?.name || token.name || "Scanned Token",
                  mint: token.mint_address,
                  logo: metadata?.image_uri || token.image_url || undefined,
                }}
                selectedFlywheel={activeFlywheel}
                onFlywheelSelect={handleFlywheelSelect}
                flywheelParams={flywheelParams}
                onParamsChange={handleFlywheelParamsChange}
                eligibleHoldersCount={holders.filter(h => h.percentage >= 0.05).length}
                onSave={saveDistributionConfig}
                saving={savingConfig}
                hasUnsavedChanges={hasUnsavedChanges}
                onCollapse={() => setConfigOpen(false)}
              />
            )}
          </div>
        )}

        {/* Two Column Layout */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          {/* Left Column: AUTO MODE - Chart + Flywheel Dashboard */}
          <div className="lg:col-span-2 space-y-4">
            {/* Section Header - AUTO */}
            <div className="flex items-center gap-2 px-1">
              <div className="w-2 h-2 rounded-full bg-green-400 shadow-[0_0_8px_2px_rgba(74,222,128,0.6)]" />
              <h2 className="font-bold text-foreground">Auto-Run Mode</h2>
            </div>

            {/* Collapsible Chart */}
            <CollapsibleChart 
              pairAddress={metadata?.pair_address} 
              mintAddress={token.mint_address} 
            />

            {/* Flywheels Dashboard - Shows only AFTER config is saved */}
            {user && wallet && (
              <FlywheelsDashboard 
                tokenId={token.id} 
                userId={user.id}
                mintAddress={token.mint_address}
                walletAddress={wallet.wallet_address}
                rewardToken={rewardToken}
                selectedFlywheel={activeFlywheel}
                configSavedCounter={configSavedTrigger}
                onConfigChange={(fw, cfg) => {
                  setActiveFlywheel(fw);
                  setActiveConfig(cfg);
                }}
                onConfigSaved={(config, fw) => {
                  setActiveFlywheel(fw);
                  setActiveConfig(config);
                }}
              />
            )}

            {/* Flywheel Transactions Log */}
            <FlywheelTransactionsLog 
              key={transactionsKey}
              tokenId={token.id} 
              activeFlywheel={activeFlywheel} 
            />
          </div>

          {/* Right Column: MANUAL MODE - Holder Check + Manual Distribution */}
          <div className="space-y-4">
            {/* Section Header - MANUAL */}
            <div className="flex items-center gap-2 px-1">
              <div className="w-2 h-2 rounded-full bg-green-400 shadow-[0_0_8px_2px_rgba(74,222,128,0.6)]" />
              <h2 className="font-bold text-foreground">Manual Distribution</h2>
            </div>

            {/* Manual Reward Distribution */}
            {user && wallet && (
              <div className="flex flex-col gap-4 h-full">

                {/* Manual Holder Check - Must be executed FIRST */}
                <HolderEligibilityCard
                  tokenId={token.id}
                  mintAddress={token.mint_address}
                  devWallet={wallet?.wallet_address}
                  activeFlywheel={activeFlywheel}
                  flywheelConfig={activeConfig ? {
                    decay_period_days: activeConfig.decay_period_days,
                    loyalty_min_hold_days: activeConfig.loyalty_min_hold_days,
                    reentry_cooldown_hours: activeConfig.reentry_cooldown_hours,
                  } : undefined}
                  onHoldersLoaded={(newHolders) => {
                    setHolders(newHolders.map(h => ({
                      address: h.wallet_address,
                      amount: h.balance,
                      percentage: h.percentage,
                      uiAmount: String(h.balance),
                    })));
                  }}
                  onEligibleHoldersChange={setEligibleHolders}
                />

                {/* Manual Reward Distribution */}
                <RewardSimulator
                  tokenId={token.id}
                  userId={user.id}
                  walletId={wallet.id}
                  walletAddress={wallet.wallet_address}
                  activeFlywheel={activeFlywheel}
                  rewardToken={rewardToken}
                  mintAddress={token.mint_address}
                  eligibleHolders={eligibleHolders}
                  onTransactionComplete={handleTransactionComplete}
                />
              </div>
            )}
          </div>
        </div>
      </main>
    </div>
  );
};

export default Token;
