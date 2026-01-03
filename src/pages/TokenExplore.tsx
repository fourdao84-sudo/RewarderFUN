import { useEffect, useState, useMemo } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { useSolPrice } from "@/hooks/useSolPrice";
import { Navbar } from "@/components/layout/Navbar";
import { Footer } from "@/components/layout/Footer";
import { supabase } from "@/integrations/supabase/client";
import { filterOutSummaryIfBatched, countUniqueRewardedHolders } from "@/lib/rewardStats";
import {
  ArrowLeft,
  ExternalLink,
  TrendingUp,
  TrendingDown,
  Coins,
  DollarSign,
  Zap,
  Copy,
  CheckCircle,
  Users,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { FlywheelTransactionsLog } from "@/components/token/FlywheelTransactionsLog";

interface TokenData {
  id: string;
  name: string | null;
  symbol: string | null;
  description: string | null;
  image_url: string | null;
  mint_address: string;
}

interface DistributionStats {
  total_sol: number;
  total_usd: number;
  total_transactions: number;
  unique_holders: number;
  by_reward_token: {
    symbol: string;
    logo: string | null;
    amount: number;
    sol_value: number;
    usd_value: number; // Calculated USD value (stablecoins = token amount, others = SOL * price)
  }[];
}

interface PriceData {
  price_usd: number | null;
  price_change_24h: number | null;
  market_cap: number | null;
  volume_24h: number | null;
  liquidity: number | null;
  dex_url: string | null;
}

const TokenExplore = () => {
  const { tokenId } = useParams<{ tokenId: string }>();
  const navigate = useNavigate();
  const { solPrice } = useSolPrice();
  const [token, setToken] = useState<TokenData | null>(null);
  const [rawTxData, setRawTxData] = useState<any[] | null>(null);
  const [priceData, setPriceData] = useState<PriceData | null>(null);
  const [loading, setLoading] = useState(true);
  const [copied, setCopied] = useState(false);
  const [activeFlywheels, setActiveFlywheels] = useState<string[]>([]);

  // Stablecoins where 1 token = $1
  const STABLECOINS = ['USDT', 'USDC', 'DAI', 'BUSD', 'UST', 'TUSD', 'USDP', 'GUSD', 'FRAX', 'LUSD', 'sUSD'];

  // Calculate stats with live SOL price
  const stats = useMemo<DistributionStats | null>(() => {
    if (!rawTxData || rawTxData.length === 0) return null;

    const txs = filterOutSummaryIfBatched(rawTxData as any[]);

    let totalSol = 0;
    let totalUsd = 0;
    const byReward: Record<string, { symbol: string; logo: string | null; amount: number; sol_value: number; usd_value: number }> = {};

    txs.forEach((tx) => {
      const sol = Number(tx.amount_sol) || 0;
      const tokens = Number(tx.amount_tokens) || 0;
      const details = tx.details as any;
      const symbol = details?.reward_token_symbol || "SOL";
      const logo = details?.reward_token_logo || null;

      let actualSol = sol;
      if (details?.amount_sol && !tx.amount_sol) {
        actualSol = Number(details.amount_sol) || 0;
      }
      totalSol += actualSol;

      if (!byReward[symbol]) {
        byReward[symbol] = { symbol, logo, amount: 0, sol_value: 0, usd_value: 0 };
      }
      byReward[symbol].amount += tokens || actualSol;
      byReward[symbol].sol_value += actualSol;

      // Calculate USD value based on token type
      const isStablecoin = STABLECOINS.includes(symbol.toUpperCase());
      if (isStablecoin && tokens > 0) {
        byReward[symbol].usd_value += tokens;
        totalUsd += tokens;
      } else {
        byReward[symbol].usd_value += actualSol * solPrice;
        totalUsd += actualSol * solPrice;
      }
    });

    return {
      total_sol: totalSol,
      total_usd: totalUsd,
      total_transactions: txs.length,
      unique_holders: countUniqueRewardedHolders(txs as any[]),
      by_reward_token: Object.values(byReward).sort((a, b) => b.usd_value - a.usd_value),
    };
  }, [rawTxData, solPrice]);

  useEffect(() => {
    if (tokenId) {
      loadTokenData();
    }
  }, [tokenId]);

  const loadTokenData = async () => {
    try {
      // Fetch token
      const { data: tokenData, error } = await supabase
        .from("tokens")
        .select("*")
        .eq("id", tokenId)
        .maybeSingle();

      if (error || !tokenData) {
        navigate("/");
        return;
      }

      setToken(tokenData);

      // Fetch flywheel config
      const { data: configData } = await supabase
        .from("flywheel_configs")
        .select("reflections_enabled, decay_reflections_enabled, loyalty_enabled, reentry_penalty_enabled")
        .eq("token_id", tokenId)
        .maybeSingle();

      if (configData) {
        const flywheels: string[] = [];
        if (configData.reflections_enabled) flywheels.push("Reflections");
        if (configData.decay_reflections_enabled) flywheels.push("Decay Reflections");
        if (configData.loyalty_enabled) flywheels.push("Loyalty Rewards");
        if (configData.reentry_penalty_enabled) flywheels.push("Re-Entry Penalty");
        setActiveFlywheels(flywheels);
      }

      // Fetch distribution stats
      const { data: txData } = await supabase
        .from("flywheel_transactions")
        .select("amount_sol, amount_tokens, details, recipient_address")
        .eq("token_id", tokenId)
        .in("status", ["success", "partial"])
        .in("flywheel_type", [
          "distribution",
          "auto_reflections",
          "auto_decay_reflections",
          "auto_loyalty",
          "auto_reentry_penalty",
        ]);

      // Store raw tx data - stats will be calculated via useMemo with live price
      if (txData) {
        setRawTxData(txData);
      }

      // Fetch market data via backend function (Moralis/DexScreener/pump.fun)
      try {
        const { data: metaData } = await supabase.functions.invoke("fetch-token-metadata", {
          body: { mint: tokenData.mint_address },
        });

        const m = metaData?.metadata || {};
        const pairOrMint = m.pair_address || tokenData.mint_address;

        setPriceData({
          price_usd: m.price_usd ?? null,
          price_change_24h: m.price_change_24h ?? null,
          market_cap: (m.market_cap ?? m.fdv) ?? null,
          volume_24h: m.volume_24h ?? null,
          liquidity: m.liquidity_usd ?? null,
          dex_url: `https://dexscreener.com/solana/${pairOrMint}`,
        });
      } catch (e) {
        console.error("Error fetching market data:", e);
        setPriceData({
          price_usd: null,
          price_change_24h: null,
          market_cap: null,
          volume_24h: null,
          liquidity: null,
          dex_url: `https://dexscreener.com/solana/${tokenData.mint_address}`,
        });
      }
    } catch (error) {
      console.error("Error loading token:", error);
    } finally {
      setLoading(false);
    }
  };

  const copyAddress = () => {
    if (token?.mint_address) {
      navigator.clipboard.writeText(token.mint_address);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  const formatPrice = (price: number | null) => {
    if (!price) return "N/A";
    if (price < 0.00001) return `$${price.toExponential(2)}`;
    if (price < 0.01) return `$${price.toFixed(6)}`;
    return `$${price.toFixed(4)}`;
  };

  const formatNumber = (num: number | null) => {
    if (!num) return "N/A";
    if (num >= 1000000) return `$${(num / 1000000).toFixed(2)}M`;
    if (num >= 1000) return `$${(num / 1000).toFixed(2)}K`;
    return `$${num.toFixed(2)}`;
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-background">
        <Navbar />
        <div className="pt-24 flex items-center justify-center">
          <div className="animate-spin w-8 h-8 border-2 border-primary border-t-transparent rounded-full" />
        </div>
      </div>
    );
  }

  if (!token) {
    return (
      <div className="min-h-screen bg-background">
        <Navbar />
        <div className="pt-24 text-center">
          <p className="text-muted-foreground">Token not found</p>
        </div>
      </div>
    );
  }

  const isPositive = (priceData?.price_change_24h || 0) >= 0;
  const solLogo = "https://raw.githubusercontent.com/solana-labs/token-list/main/assets/mainnet/So11111111111111111111111111111111111111112/logo.png";

  return (
    <div className="min-h-screen bg-background">
      <Navbar />
      
      <main className="pt-20 pb-12">
        <div className="max-w-6xl mx-auto px-4">
          {/* Back Button */}
          <Button 
            variant="ghost" 
            className="mb-6"
            onClick={() => navigate("/")}
          >
            <ArrowLeft className="w-4 h-4 mr-2" />
            Back to Home
          </Button>

          {/* Token Header */}
          <div className="glass rounded-2xl p-4 sm:p-6 mb-4 sm:mb-6">
            <div className="flex flex-col gap-4 sm:gap-6">
              {/* Token Info */}
              <div className="flex items-start gap-3 sm:gap-4">
                {token.image_url ? (
                  <img 
                    src={token.image_url} 
                    alt={token.symbol || ""} 
                    className="w-12 h-12 sm:w-16 sm:h-16 md:w-20 md:h-20 rounded-xl ring-2 ring-border shrink-0"
                  />
                ) : (
                  <div className="w-12 h-12 sm:w-16 sm:h-16 md:w-20 md:h-20 rounded-xl bg-background/50 border border-border flex items-center justify-center shrink-0">
                    <Coins className="w-6 h-6 sm:w-8 sm:h-8 text-yellow-400" />
                  </div>
                )}
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h1 className="text-xl sm:text-2xl md:text-3xl font-bold text-foreground truncate">{token.name || "Unknown"}</h1>
                    <span className="text-sm sm:text-lg font-mono text-muted-foreground">${token.symbol || "???"}</span>
                  </div>
                  
                  {/* Price */}
                  <div className="flex items-center gap-4 mt-2">
                    <span className="text-2xl md:text-3xl font-mono font-bold text-foreground">
                      {formatPrice(priceData?.price_usd)}
                    </span>
                    {priceData?.price_change_24h !== null && (
                      <Badge 
                        variant={isPositive ? "default" : "destructive"} 
                        className={`text-sm ${isPositive ? "bg-green-500/20 text-green-400 border-green-500/30" : ""}`}
                      >
                        {isPositive ? <TrendingUp className="w-4 h-4 mr-1" /> : <TrendingDown className="w-4 h-4 mr-1" />}
                        {isPositive ? "+" : ""}{priceData?.price_change_24h?.toFixed(2)}%
                      </Badge>
                    )}
                  </div>

                  {/* Contract Address */}
                  <div className="flex items-center gap-2 mt-3">
                    <span className="text-xs text-muted-foreground font-mono truncate max-w-[200px] md:max-w-[300px]">
                      {token.mint_address}
                    </span>
                    <button onClick={copyAddress} className="text-muted-foreground hover:text-foreground transition-colors">
                      {copied ? <CheckCircle className="w-4 h-4 text-green-400" /> : <Copy className="w-4 h-4" />}
                    </button>
                  </div>
                </div>
              </div>

              {/* Quick Stats */}
              <div className="grid grid-cols-3 gap-2 sm:gap-4">
                <div className="p-2 sm:p-3 rounded-lg bg-background/50">
                  <p className="text-[10px] sm:text-xs text-muted-foreground">MCap</p>
                  <p className="text-sm sm:text-lg font-bold text-foreground truncate">{formatNumber(priceData?.market_cap)}</p>
                </div>
                <div className="p-2 sm:p-3 rounded-lg bg-background/50">
                  <p className="text-[10px] sm:text-xs text-muted-foreground">24h Vol</p>
                  <p className="text-sm sm:text-lg font-bold text-foreground truncate">{formatNumber(priceData?.volume_24h)}</p>
                </div>
                <div className="p-2 sm:p-3 rounded-lg bg-background/50">
                  <p className="text-[10px] sm:text-xs text-muted-foreground">Liquidity</p>
                  <p className="text-sm sm:text-lg font-bold text-foreground truncate">{formatNumber(priceData?.liquidity)}</p>
                </div>
              </div>
            </div>

            {/* Description */}
            {token.description && (
              <p className="mt-4 text-sm text-muted-foreground">{token.description}</p>
            )}

            {/* Actions */}
            <div className="flex gap-3 mt-4">
              {priceData?.dex_url && (
                <Button 
                  variant="outline" 
                  onClick={() => window.open(priceData.dex_url!, "_blank")}
                >
                  <ExternalLink className="w-4 h-4 mr-2" />
                  View on DexScreener
                </Button>
              )}
              <Button 
                variant="outline"
                onClick={() => window.open(`https://solscan.io/token/${token.mint_address}`, "_blank")}
              >
                <ExternalLink className="w-4 h-4 mr-2" />
                Solscan
              </Button>
            </div>
          </div>

          {/* Distribution Stats */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 sm:gap-6">
            {/* Total Distribution */}
            <div className="glass rounded-2xl p-4 sm:p-6">
              <div className="flex items-center gap-2 mb-4">
                <DollarSign className="w-4 h-4 sm:w-5 sm:h-5 text-green-400" />
                <h2 className="text-base sm:text-lg font-semibold text-foreground">Community Rewards Distributed</h2>
              </div>

              {stats && stats.total_transactions > 0 ? (
                <>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 sm:gap-4 mb-6">
                    <div className="p-3 sm:p-4 rounded-lg bg-background/50 text-center">
                      <p className="text-lg sm:text-2xl font-bold text-foreground">{stats.total_sol.toFixed(4)}</p>
                      <p className="text-[10px] sm:text-xs text-muted-foreground">SOL Value</p>
                    </div>
                    <div className="p-3 sm:p-4 rounded-lg bg-background/50 text-center">
                      <p className="text-lg sm:text-2xl font-bold text-foreground">${stats.total_usd.toFixed(2)}</p>
                      <p className="text-[10px] sm:text-xs text-muted-foreground">USD Value</p>
                    </div>
                    <div className="p-3 sm:p-4 rounded-lg bg-background/50 text-center">
                      <p className="text-lg sm:text-2xl font-bold text-foreground">{stats.total_transactions}</p>
                      <p className="text-[10px] sm:text-xs text-muted-foreground">Distributions</p>
                    </div>
                    <div className="p-3 sm:p-4 rounded-lg bg-background/50 text-center">
                      <div className="flex items-center justify-center gap-1">
                        <Users className="w-3 h-3 sm:w-4 sm:h-4 text-green-400" />
                        <p className="text-lg sm:text-2xl font-bold text-foreground">{stats.unique_holders}</p>
                      </div>
                      <p className="text-[10px] sm:text-xs text-muted-foreground">Holders Rewarded</p>
                    </div>
                  </div>

                  {/* By Reward Token */}
                  <h3 className="text-sm font-medium text-muted-foreground mb-3">Breakdown by Reward Token</h3>
                  <div className="space-y-2">
                    {stats.by_reward_token.map(rt => (
                      <div key={rt.symbol} className="flex items-center justify-between p-3 rounded-lg bg-background/30">
                        <div className="flex items-center gap-3">
                          {rt.symbol === "SOL" ? (
                            <img src={solLogo} alt="SOL" className="w-6 h-6 rounded-full" />
                          ) : rt.logo ? (
                            <img src={rt.logo} alt={rt.symbol} className="w-6 h-6 rounded-full" />
                          ) : (
                            <div className="w-6 h-6 rounded-full bg-primary/20 flex items-center justify-center">
                              <span className="text-[10px] font-bold text-primary">{rt.symbol.slice(0, 2)}</span>
                            </div>
                          )}
                          <span className="font-medium text-foreground">{rt.symbol}</span>
                        </div>
                        <div className="text-right">
                          <p className="font-bold text-foreground">
                            {rt.symbol === "SOL" 
                              ? `${rt.amount.toFixed(4)} SOL`
                              : `${rt.amount.toLocaleString(undefined, { maximumFractionDigits: 2 })} ${rt.symbol}`
                            }
                          </p>
                          <p className="text-xs text-muted-foreground">≈ ${rt.usd_value.toFixed(2)}</p>
                        </div>
                      </div>
                    ))}
                  </div>
                </>
              ) : (
                <p className="text-muted-foreground text-center py-8">No distributions yet</p>
              )}
            </div>

            {/* Active Flywheels */}
            <div className="glass rounded-2xl p-6">
              <div className="flex items-center gap-2 mb-4">
                <Zap className="w-5 h-5 text-yellow-400" />
                <h2 className="text-lg font-semibold text-foreground">Active Reward Systems</h2>
              </div>

              {activeFlywheels.length > 0 ? (
                <div className="space-y-3">
                  {activeFlywheels.map(fw => (
                    <div key={fw} className="flex items-center gap-3 p-4 rounded-lg bg-background/50">
                      <div className="w-2 h-2 rounded-full bg-green-400 animate-pulse" />
                      <span className="font-medium text-foreground">{fw}</span>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-muted-foreground text-center py-8">No active reward systems</p>
              )}

              {/* DexScreener Embed */}
              <div className="mt-6">
                <h3 className="text-sm font-medium text-muted-foreground mb-3">Price Chart</h3>
                <div className="rounded-lg overflow-hidden border border-border">
                  <iframe
                    src={`https://dexscreener.com/solana/${token.mint_address}?embed=1&theme=dark&trades=0&info=0`}
                    className="w-full h-[400px]"
                    title="DexScreener Chart"
                  />
                </div>
              </div>
            </div>
          </div>
          
          {/* Transaction History */}
          <div className="mt-6">
            <FlywheelTransactionsLog 
              tokenId={token.id} 
              activeFlywheel="none" 
            />
          </div>
        </div>
      </main>

      <Footer />
    </div>
  );
};

export default TokenExplore;
