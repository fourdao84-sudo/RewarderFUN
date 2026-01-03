import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { ExternalLink, TrendingUp, TrendingDown, Users, Zap, Coins, DollarSign } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";

interface TokenData {
  id: string;
  name: string | null;
  symbol: string | null;
  image_url: string | null;
  mint_address: string;
  price_usd: number | null;
  price_change_24h: number | null;
  market_cap: number | null;
  total_distributed_sol: number;
  total_transactions: number;
  active_flywheels: string[];
}

export const TokenShowcase = () => {
  const navigate = useNavigate();
  const [tokens, setTokens] = useState<TokenData[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    loadTokens();
  }, []);

  const loadTokens = async () => {
    try {
      // Fetch all tokens
      const { data: allTokensData } = await supabase
        .from("tokens")
        .select("id, name, symbol, image_url, mint_address")
        .order("created_at", { ascending: false });

      if (!allTokensData || allTokensData.length === 0) {
        setLoading(false);
        return;
      }

      // Deduplicate by mint_address - keep first occurrence (most recent)
      const seenMints = new Set<string>();
      const uniqueTokens: typeof allTokensData = [];
      const mintToTokenIds: Record<string, string[]> = {};
      
      allTokensData.forEach(t => {
        if (!mintToTokenIds[t.mint_address]) {
          mintToTokenIds[t.mint_address] = [];
        }
        mintToTokenIds[t.mint_address].push(t.id);
        
        if (!seenMints.has(t.mint_address)) {
          seenMints.add(t.mint_address);
          uniqueTokens.push(t);
        }
      });

      // Limit to 8 unique tokens
      const tokensToShow = uniqueTokens.slice(0, 8);

      // Fetch ALL distribution stats (aggregate globally by mint_address)
      const { data: statsData } = await supabase
        .from("flywheel_transactions")
        .select("token_id, amount_sol")
        .eq("status", "success")
        .in("flywheel_type", ["distribution", "auto_reflections", "auto_decay_reflections", "auto_loyalty", "auto_reentry_penalty"]);

      // Build token_id -> mint_address mapping
      const tokenIdToMint: Record<string, string> = {};
      allTokensData.forEach(t => {
        tokenIdToMint[t.id] = t.mint_address;
      });

      // Calculate stats per mint_address (global aggregation)
      const statsByMint: Record<string, { sol: number; count: number }> = {};
      statsData?.forEach((tx) => {
        const mint = tokenIdToMint[tx.token_id];
        if (!mint) return;
        
        const sol = Number(tx.amount_sol) || 0;
        if (!statsByMint[mint]) {
          statsByMint[mint] = { sol: 0, count: 0 };
        }
        statsByMint[mint].sol += sol;
        statsByMint[mint].count++;
      });

      // Fetch ALL flywheel configs
      const { data: configsData } = await supabase
        .from("flywheel_configs")
        .select(
          "token_id, reflections_enabled, decay_reflections_enabled, loyalty_enabled, reentry_penalty_enabled"
        );

      // Aggregate configs by mint_address
      const configsByMint: Record<string, Set<string>> = {};
      configsData?.forEach((cfg) => {
        const mint = tokenIdToMint[cfg.token_id];
        if (!mint) return;
        
        if (!configsByMint[mint]) {
          configsByMint[mint] = new Set();
        }
        if (cfg.reflections_enabled) configsByMint[mint].add("Reflections");
        if (cfg.decay_reflections_enabled) configsByMint[mint].add("Decay");
        if (cfg.loyalty_enabled) configsByMint[mint].add("Loyalty");
        if (cfg.reentry_penalty_enabled) configsByMint[mint].add("Re-Entry");
      });

      // Fetch market data via backend function
      const metadataByMint = new Map<string, any>();
      await Promise.all(
        tokensToShow.map(async (t) => {
          try {
            const { data: metaData } = await supabase.functions.invoke("fetch-token-metadata", {
              body: { mint: t.mint_address },
            });
            metadataByMint.set(t.mint_address, metaData?.metadata || null);
          } catch {
            metadataByMint.set(t.mint_address, null);
          }
        })
      );

      const tokensWithData = tokensToShow.map((token) => {
        const m = metadataByMint.get(token.mint_address);
        const stats = statsByMint[token.mint_address] || { sol: 0, count: 0 };
        const flywheels = configsByMint[token.mint_address] ? Array.from(configsByMint[token.mint_address]) : [];

        return {
          ...token,
          price_usd: m?.price_usd ?? null,
          price_change_24h: m?.price_change_24h ?? null,
          market_cap: (m?.market_cap ?? m?.fdv) ?? null,
          total_distributed_sol: stats.sol,
          total_transactions: stats.count,
          active_flywheels: flywheels,
        };
      });

      setTokens(tokensWithData);
    } catch (error) {
      console.error("Error loading tokens:", error);
    } finally {
      setLoading(false);
    }
  };

  const formatPrice = (price: number | null) => {
    if (!price) return "N/A";
    if (price < 0.00001) return `$${price.toExponential(2)}`;
    if (price < 0.01) return `$${price.toFixed(6)}`;
    return `$${price.toFixed(4)}`;
  };

  const formatMcap = (num: number | null) => {
    if (!num) return "N/A";
    if (num >= 1_000_000_000) return `$${(num / 1_000_000_000).toFixed(2)}B`;
    if (num >= 1_000_000) return `$${(num / 1_000_000).toFixed(2)}M`;
    if (num >= 1_000) return `$${(num / 1_000).toFixed(2)}K`;
    return `$${num.toFixed(2)}`;
  };

  if (loading) {
    return (
      <section className="py-12 sm:py-16 md:py-20 px-3 sm:px-4 bg-background">
        <div className="max-w-6xl mx-auto">
          <div className="text-center mb-8 sm:mb-12">
            <h2 className="text-2xl sm:text-3xl md:text-4xl font-bold text-foreground mb-3 sm:mb-4">
              Featured <span className="text-gradient">Tokens</span>
            </h2>
            <p className="text-sm sm:text-base text-muted-foreground">Loading tokens...</p>
          </div>
        </div>
      </section>
    );
  }

  if (tokens.length === 0) {
    return (
      <section className="py-12 sm:py-16 md:py-20 px-3 sm:px-4 bg-background">
        <div className="max-w-6xl mx-auto">
          <div className="text-center mb-8 sm:mb-12">
            <h2 className="text-2xl sm:text-3xl md:text-4xl font-bold text-foreground mb-3 sm:mb-4">
              Featured <span className="text-gradient">Tokens</span>
            </h2>
            <p className="text-sm sm:text-base text-muted-foreground">No tokens registered yet. Be the first!</p>
          </div>
        </div>
      </section>
    );
  }

  return (
    <section className="py-12 sm:py-16 md:py-20 px-3 sm:px-4 bg-background">
      <div className="max-w-6xl mx-auto">
        {/* Section Header */}
        <div className="text-center mb-8 sm:mb-12">
          <h2 className="text-2xl sm:text-3xl md:text-4xl font-bold text-foreground mb-3 sm:mb-4">
            Featured <span className="text-gradient">Tokens</span>
          </h2>
          <p className="text-sm sm:text-base text-muted-foreground max-w-xl mx-auto px-2">
            Real tokens rewarding their holders with Rewarder.Fun.
          </p>
        </div>

        {/* Token Grid */}
        <div className="grid grid-cols-1 gap-3 sm:gap-4">
          {tokens.map((token, index) => {
            const isPositive = (token.price_change_24h || 0) >= 0;
            const isFeatured = index === 0;

            return (
              <div 
                key={token.id}
                onClick={() => navigate(`/explore/${token.id}`)}
                className="relative p-4 sm:p-6 rounded-xl glass hover:border-primary/50 transition-all duration-300 cursor-pointer group"
              >
                {/* Featured Badge */}
                {isFeatured && (
                  <div className="absolute top-3 right-3 sm:top-4 sm:right-4 flex items-center gap-1 px-2 py-0.5 sm:py-1 rounded-full bg-primary/20 border border-primary/30">
                    <Zap size={10} className="text-primary sm:w-3 sm:h-3" />
                    <span className="text-[10px] sm:text-xs font-bold text-primary">FEATURED</span>
                  </div>
                )}

                <div className="flex flex-col sm:flex-row gap-4 sm:gap-6">
                  {/* Token Info */}
                  <div className="flex items-center gap-3 sm:gap-4">
                    {token.image_url ? (
                      <img 
                        src={token.image_url} 
                        alt={token.symbol || ""} 
                        className="w-10 h-10 sm:w-12 sm:h-12 rounded-lg sm:rounded-xl ring-2 ring-border"
                      />
                    ) : (
                      <div className="w-10 h-10 sm:w-12 sm:h-12 rounded-lg sm:rounded-xl bg-background/50 border border-border flex items-center justify-center">
                        <Coins className="w-5 h-5 sm:w-6 sm:h-6 text-yellow-400" />
                      </div>
                    )}
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <h3 className="text-lg sm:text-xl font-bold text-foreground">{token.name || "Unknown"}</h3>
                        <span className="text-xs sm:text-sm font-mono text-muted-foreground">${token.symbol || "???"}</span>
                      </div>
                      <div className="flex items-center gap-2 sm:gap-4 mt-1 flex-wrap">
                        <span className="text-base sm:text-lg font-mono text-foreground">{formatPrice(token.price_usd)}</span>
                        {token.price_change_24h !== null && (
                          <span className={`flex items-center gap-1 text-xs sm:text-sm font-mono ${isPositive ? "text-primary" : "text-red-500"}`}>
                            {isPositive ? <TrendingUp size={14} /> : <TrendingDown size={14} />}
                            {isPositive ? "+" : ""}{token.price_change_24h.toFixed(1)}%
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Stats & Rewards */}
                  <div className="flex-1 sm:text-right">
                    {/* Distribution Stats */}
                    <div className="flex items-center gap-3 mb-2">
                      <div className="flex items-center gap-1 text-xs text-muted-foreground">
                        <DollarSign size={12} className="text-green-400" />
                        <span>{token.total_distributed_sol.toFixed(4)} SOL distributed</span>
                      </div>
                      <div className="flex items-center gap-1 text-xs text-muted-foreground">
                        <Users size={12} />
                        <span>{token.total_transactions} rewards</span>
                      </div>
                    </div>

                    {/* Active Flywheels */}
                    {token.active_flywheels.length > 0 && (
                      <>
                        <div className="text-[10px] sm:text-xs text-muted-foreground mb-1.5 sm:mb-2">Active Rewards</div>
                        <div className="flex flex-wrap gap-1.5 sm:gap-2 sm:justify-end">
                          {token.active_flywheels.map((rw) => (
                            <span 
                              key={rw}
                              className="px-1.5 sm:px-2 py-0.5 sm:py-1 rounded-md bg-secondary text-[10px] sm:text-xs font-medium text-secondary-foreground"
                            >
                              {rw}
                            </span>
                          ))}
                        </div>
                      </>
                    )}
                  </div>
                </div>

                {/* Hover Arrow */}
                <div className="absolute bottom-3 right-3 sm:bottom-4 sm:right-4 opacity-0 group-hover:opacity-100 transition-opacity">
                  <ExternalLink size={14} className="text-primary sm:w-4 sm:h-4" />
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
};
