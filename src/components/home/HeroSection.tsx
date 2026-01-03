import { Button } from "@/components/ui/button";
import { Sparkle } from "@phosphor-icons/react";
import { useNavigate } from "react-router-dom";
import { useEffect, useState } from "react";
import { HeroGradient } from "./HeroGradient";
import { supabase } from "@/integrations/supabase/client";
import { countUniqueRewardedHolders, sumSolDistributed } from "@/lib/rewardStats";
import logo from "@/assets/logo.png";

export const HeroSection = () => {
  const navigate = useNavigate();
  const [stats, setStats] = useState({
    totalDistributed: 0,
    activeTokens: 0,
    holdersRewarded: 0,
  });

  useEffect(() => {
    loadStats();
  }, []);

  const loadStats = async () => {
    try {
      // Count unique tokens by mint_address (not duplicates across profiles)
      const { data: allTokens } = await supabase
        .from("tokens")
        .select("mint_address");
      
      const uniqueMints = new Set(allTokens?.map(t => t.mint_address) || []);
      const uniqueTokenCount = uniqueMints.size;

      // Public stats: all distribution types including partial success
      const { data: txData } = await supabase
        .from("flywheel_transactions")
        .select("token_id, amount_sol, details, recipient_address")
        .in("status", ["success", "partial"])
        .in("flywheel_type", [
          "distribution",
          "auto_reflections",
          "auto_decay_reflections",
          "auto_loyalty",
          "auto_reentry_penalty",
        ]);

      const totalSol = sumSolDistributed((txData as any[]) || []);
      const holdersRewarded = countUniqueRewardedHolders((txData as any[]) || []);

      setStats({
        totalDistributed: totalSol,
        activeTokens: uniqueTokenCount,
        holdersRewarded,
      });
    } catch (error) {
      console.error("Error loading stats:", error);
    }
  };

  const formatSol = (sol: number) => {
    if (sol >= 1000) return `${(sol / 1000).toFixed(1)}K`;
    if (sol >= 1) return sol.toFixed(2);
    return sol.toFixed(4);
  };

  const formatHolders = (count: number) => {
    if (count >= 1000) return `${(count / 1000).toFixed(1)}K`;
    return count.toString();
  };

  return (
    <section className="relative min-h-[70vh] flex flex-col items-center justify-center text-center px-4 py-16 md:py-24 overflow-hidden">
      {/* Shader Gradient Background */}
      <HeroGradient />

      {/* Large decorative logo on the side - semi-transparent */}
      <div className="absolute right-0 top-1/2 -translate-y-1/2 translate-x-1/4 md:translate-x-1/5 opacity-[0.08] pointer-events-none">
        <img
          src={logo}
          alt=""
          className="w-[500px] h-[500px] sm:w-[650px] sm:h-[650px] md:w-[800px] md:h-[800px] lg:w-[950px] lg:h-[950px] object-contain animate-float"
          style={{ animationDuration: "8s" }}
        />
      </div>

      {/* Title - Large and prominent */}
      <h1 className="relative text-5xl sm:text-6xl md:text-7xl lg:text-8xl xl:text-9xl font-bold mb-4 md:mb-6 tracking-tight">
        <span className="text-foreground">Rewarder</span>
        <span className="text-gradient">.Fun</span>
      </h1>

      {/* Subtitle */}
      <p className="relative max-w-2xl text-lg sm:text-xl md:text-2xl text-muted-foreground mb-10 md:mb-12 leading-relaxed px-2">
        Reward your token holders automatically.
        <br />
        <span className="text-primary font-medium">Simple, transparent, on-chain rewards.</span>
      </p>

      {/* CTA Buttons */}
      <div className="relative flex flex-col sm:flex-row gap-3 sm:gap-4 w-full sm:w-auto px-4 sm:px-0">
        <Button variant="hero" size="xl" onClick={() => navigate("/auth")} className="w-full sm:w-auto">
          <Sparkle size={20} weight="fill" className="sm:w-5 sm:h-5" />
          GET STARTED
        </Button>
        <Button
          variant="hero-outline"
          size="xl"
          onClick={() => document.getElementById("rewards-section")?.scrollIntoView({ behavior: "smooth" })}
          className="w-full sm:w-auto"
        >
          LEARN MORE
        </Button>
      </div>

      {/* Live Stats Banner */}
      <div className="relative mt-12 md:mt-16 w-full max-w-4xl">
        <div className="bg-card/60 backdrop-blur-xl border border-border/50 rounded-2xl p-6 sm:p-8">
          <div className="flex items-center justify-center gap-2 mb-6">
            <div className="w-2 h-2 rounded-full bg-primary animate-pulse" />
            <span className="text-xs font-mono uppercase tracking-widest text-muted-foreground">Live Protocol Stats</span>
          </div>

          <div className="grid grid-cols-3 gap-4 sm:gap-8">
            {/* Total Distributed */}
            <div className="text-center">
              <div className="text-2xl sm:text-4xl md:text-5xl font-bold text-foreground tracking-tight mb-2">
                {formatSol(stats.totalDistributed)}
                <span className="text-primary text-lg sm:text-2xl ml-1">SOL</span>
              </div>
              <div className="text-[10px] sm:text-xs font-mono uppercase tracking-widest text-muted-foreground/70">
                Total Distributed
              </div>
            </div>

            {/* Divider */}
            <div className="relative flex flex-col items-center justify-center">
              <div className="absolute left-0 top-1/2 -translate-y-1/2 w-px h-12 bg-border/50 hidden sm:block" />
              <div className="text-2xl sm:text-4xl md:text-5xl font-bold text-foreground tracking-tight mb-2">
                {stats.activeTokens}
              </div>
              <div className="text-[10px] sm:text-xs font-mono uppercase tracking-widest text-muted-foreground/70">Active Tokens</div>
              <div className="absolute right-0 top-1/2 -translate-y-1/2 w-px h-12 bg-border/50 hidden sm:block" />
            </div>

            {/* Holders Rewarded */}
            <div className="text-center">
              <div className="text-2xl sm:text-4xl md:text-5xl font-bold text-foreground tracking-tight mb-2">
                {formatHolders(stats.holdersRewarded)}
              </div>
              <div className="text-[10px] sm:text-xs font-mono uppercase tracking-widest text-muted-foreground/70">Holders Rewarded</div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
