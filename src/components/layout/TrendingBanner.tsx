import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { ArrowUpRight, ArrowDownRight, Lightning, Cpu } from "@phosphor-icons/react";
import { supabase } from "@/integrations/supabase/client";

interface TrendingToken {
  id: string;
  name: string;
  symbol: string;
  image_url: string | null;
  mint_address: string;
  price_usd: number | null;
  price_change_24h: number | null;
}

export const TrendingBanner = () => {
  const navigate = useNavigate();
  const [tokens, setTokens] = useState<TrendingToken[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    loadTokens();
  }, []);

  const loadTokens = async () => {
    try {
      const { data: tokensData } = await supabase
        .from("tokens")
        .select("id, name, symbol, image_url, mint_address")
        .order("created_at", { ascending: false });

      if (!tokensData || tokensData.length === 0) {
        setLoading(false);
        return;
      }

      // Deduplicate by mint_address - keep first occurrence (most recent)
      const seenMints = new Set<string>();
      const uniqueTokens = tokensData.filter(t => {
        if (seenMints.has(t.mint_address)) return false;
        seenMints.add(t.mint_address);
        return true;
      });

      // Fetch metadata in parallel for unique tokens
      const metadataByMint = new Map<string, any>();
      await Promise.all(
        uniqueTokens.map(async (t) => {
          try {
            const { data: metaData } = await supabase.functions.invoke("fetch-token-metadata", {
              body: { mint: t.mint_address },
            });
            metadataByMint.set(t.mint_address, metaData?.metadata || null);
          } catch (err) {
            console.error(`Banner: Failed to fetch metadata for ${t.symbol}:`, err);
            metadataByMint.set(t.mint_address, null);
          }
        })
      );

      const tokensWithPrices = uniqueTokens.map((token) => {
        const m = metadataByMint.get(token.mint_address);
        return {
          id: token.id,
          name: token.name || m?.name || "Unknown",
          symbol: token.symbol || m?.symbol || "???",
          image_url: token.image_url || m?.image_uri || null,
          mint_address: token.mint_address,
          price_usd: m?.price_usd ?? null,
          price_change_24h: m?.price_change_24h ?? null,
        };
      });

      console.log("Banner loaded tokens:", tokensWithPrices);
      setTokens(tokensWithPrices);
    } catch (error) {
      console.error("Error loading tokens:", error);
    } finally {
      setLoading(false);
    }
  };

  const formatPrice = (price: number | null) => {
    if (price === null || price === undefined) return "—";
    if (price < 0.00001) return `$${price.toExponential(2)}`;
    if (price < 0.01) return `$${price.toFixed(6)}`;
    return `$${price.toFixed(4)}`;
  };

  // Always render the banner - show loading or empty state
  const hasTokens = tokens.length > 0;

  return (
    <div className="fixed top-14 sm:top-16 left-0 right-0 z-40">
      {/* Cyber background */}
      <div className="absolute inset-0 bg-black/90 backdrop-blur-md" />
      
      {/* Animated scan line */}
      <div className="absolute inset-0 overflow-hidden pointer-events-none">
        <div 
          className="absolute top-0 left-0 right-0 h-px bg-gradient-to-r from-transparent via-primary to-transparent opacity-60"
          style={{
            animation: 'scan-line 3s ease-in-out infinite',
          }}
        />
      </div>
      
      {/* Grid pattern overlay */}
      <div 
        className="absolute inset-0 opacity-[0.03] pointer-events-none"
        style={{
          backgroundImage: `
            linear-gradient(hsl(var(--primary)) 1px, transparent 1px),
            linear-gradient(90deg, hsl(var(--primary)) 1px, transparent 1px)
          `,
          backgroundSize: '20px 20px',
        }}
      />

      {/* Top border - neon glow */}
      <div className="absolute top-0 left-0 right-0 h-px bg-gradient-to-r from-transparent via-primary/80 to-transparent" />
      
      {/* Bottom border - neon glow */}
      <div className="absolute bottom-0 left-0 right-0 h-px bg-gradient-to-r from-primary/30 via-primary/60 to-primary/30" />
      
      {/* Corner accents */}
      <div className="absolute top-0 left-0 w-8 h-8">
        <div className="absolute top-0 left-0 w-full h-px bg-primary" />
        <div className="absolute top-0 left-0 h-full w-px bg-primary" />
      </div>
      <div className="absolute top-0 right-0 w-8 h-8">
        <div className="absolute top-0 right-0 w-full h-px bg-primary" />
        <div className="absolute top-0 right-0 h-full w-px bg-primary" />
      </div>

      <div className="relative max-w-7xl mx-auto px-4 sm:px-6">
        <div className="py-2.5 flex items-center gap-4">
          {/* Static Label - Cyber style */}
          <div className="shrink-0 flex items-center gap-2 pr-4 border-r border-primary/30">
            <div className="relative flex items-center justify-center">
              <Lightning size={14} weight="fill" className="text-primary" />
              <div className="absolute inset-0 animate-ping">
                <Lightning size={14} weight="fill" className="text-primary opacity-40" />
              </div>
            </div>
            <div className="flex flex-col">
              <span className="text-[10px] font-mono uppercase tracking-[0.2em] text-primary font-bold">
                LIVE
              </span>
              <span className="text-[8px] font-mono uppercase tracking-wider text-muted-foreground">
                TOKENS
              </span>
            </div>
          </div>
          
          {/* Scrolling Tokens or Loading State */}
          <div className="overflow-hidden flex-1">
            {loading ? (
              <div className="flex items-center gap-8">
                {[1, 2, 3, 4].map((i) => (
                  <div key={i} className="flex items-center gap-3 animate-pulse">
                    <div className="w-8 h-8 rounded-lg bg-primary/10 border border-primary/20" />
                    <div className="flex flex-col gap-1">
                      <div className="w-16 h-3 bg-primary/10 rounded" />
                      <div className="w-12 h-2 bg-primary/5 rounded" />
                    </div>
                  </div>
                ))}
              </div>
            ) : !hasTokens ? (
              <div className="flex items-center gap-3 text-muted-foreground">
                <Cpu size={16} className="text-primary/50" />
                <span className="text-xs font-mono tracking-wider">NO TOKENS LISTED YET</span>
                <span className="text-[10px] text-primary/50">// AWAITING DATA</span>
              </div>
            ) : (
              <div 
                className="flex gap-8 animate-slide-right"
                style={{ 
                  width: `${tokens.length * 200 * 2}px`,
                }}
              >
                {[...tokens, ...tokens].map((token, idx) => {
                  const isPositive = (token.price_change_24h || 0) >= 0;
                  return (
                    <div 
                      key={`${token.id}-${idx}`}
                      className="flex items-center gap-3 shrink-0 cursor-pointer group relative"
                      onClick={() => navigate(`/explore/${token.id}`)}
                    >
                      {/* Hover glow effect */}
                      <div className="absolute -inset-2 bg-primary/5 rounded-lg opacity-0 group-hover:opacity-100 transition-opacity duration-300" />
                      
                      {/* Token Image */}
                      <div className="relative z-10">
                        {token.image_url ? (
                          <div className="relative">
                            <img 
                              src={token.image_url} 
                              alt={token.symbol || ""} 
                              className="w-8 h-8 rounded-lg border border-primary/30 group-hover:border-primary transition-colors" 
                            />
                            {/* Cyber frame corners */}
                            <div className="absolute -top-0.5 -left-0.5 w-2 h-2 border-t border-l border-primary opacity-0 group-hover:opacity-100 transition-opacity" />
                            <div className="absolute -top-0.5 -right-0.5 w-2 h-2 border-t border-r border-primary opacity-0 group-hover:opacity-100 transition-opacity" />
                            <div className="absolute -bottom-0.5 -left-0.5 w-2 h-2 border-b border-l border-primary opacity-0 group-hover:opacity-100 transition-opacity" />
                            <div className="absolute -bottom-0.5 -right-0.5 w-2 h-2 border-b border-r border-primary opacity-0 group-hover:opacity-100 transition-opacity" />
                          </div>
                        ) : (
                          <div className="w-8 h-8 rounded-lg bg-primary/10 border border-primary/30 flex items-center justify-center group-hover:border-primary transition-colors">
                            <span className="font-mono text-[10px] text-primary font-bold">{token.symbol?.slice(0, 2) || "?"}</span>
                          </div>
                        )}
                      </div>
                      
                      {/* Token Info */}
                      <div className="relative z-10 flex flex-col">
                        <span className="text-sm font-bold text-foreground group-hover:text-primary transition-colors font-mono tracking-wide">
                          ${token.symbol || "???"}
                        </span>
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-mono text-muted-foreground group-hover:text-foreground/80 transition-colors">
                            {formatPrice(token.price_usd)}
                          </span>
                          {token.price_change_24h !== null && (
                            <span className={`text-[10px] font-mono flex items-center gap-0.5 px-1 py-0.5 rounded border ${
                              isPositive 
                                ? "text-green-400 border-green-500/30 bg-green-500/10" 
                                : "text-red-400 border-red-500/30 bg-red-500/10"
                            }`}>
                              {isPositive ? <ArrowUpRight size={10} weight="bold" /> : <ArrowDownRight size={10} weight="bold" />}
                              {Math.abs(token.price_change_24h).toFixed(1)}%
                              <span className="ml-0.5 opacity-60">24h</span>
                            </span>
                          )}
                        </div>
                      </div>
                      
                      {/* Separator */}
                      <div className="h-6 w-px bg-gradient-to-b from-transparent via-primary/20 to-transparent ml-4" />
                    </div>
                  );
                })}
              </div>
            )}
          </div>
          
          {/* Right side status indicator */}
          <div className="shrink-0 hidden sm:flex items-center gap-2 pl-4 border-l border-primary/30">
            <div className="flex items-center gap-1">
              <div className="w-1.5 h-1.5 rounded-full bg-primary animate-pulse" />
              <span className="text-[9px] font-mono text-primary/70 tracking-wider">ONLINE</span>
            </div>
          </div>
        </div>
      </div>
      
      {/* CSS for scan line animation */}
      <style>{`
        @keyframes scan-line {
          0%, 100% { transform: translateY(0); opacity: 0; }
          50% { transform: translateY(100%); opacity: 0.6; }
        }
      `}</style>
    </div>
  );
};