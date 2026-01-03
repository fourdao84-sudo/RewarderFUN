import { cn } from "@/lib/utils";
import { FlywheelModeIcon, getFlywheelModeInfo } from "@/components/token/FlywheelModeIcon";
import type { FlywheelModeType } from "@/components/token/FlywheelModeIcon";

interface Flywheel {
  id: FlywheelModeType;
  name: string;
  description: string;
  tag: string;
}

const flywheels: Flywheel[] = [
  {
    id: "reflections",
    name: "Reflections",
    tag: "BASE",
    description: "Automatic dividends distributed to all holders proportional to tokens held. Instant distribution on every reward execution.",
  },
  {
    id: "diamond_hands",
    name: "Diamond Hands",
    tag: "ELITE",
    description: "Rewards ONLY holders who have never sold until distribution time. Zero sells required to qualify. The ultimate loyalty filter.",
  },
  {
    id: "decay_reflections",
    name: "Decay Reflections",
    tag: "ADVANCED",
    description: "Reflections grow over time and reset to zero if you sell. Creates a psychological cost to dumping, incentivizing long-term holding.",
  },
  {
    id: "loyalty",
    name: "Loyalty Rewards",
    tag: "EXCLUSIVE",
    description: "Distributes rewards ONLY to wallets with zero sells for X days (7/14/30). Timer resets on any sell. Excludes mercenaries.",
  },
  {
    id: "reentry_penalty",
    name: "Re-Entry Penalty Pool",
    tag: "PUNITIVE",
    description: "Extra rewards from re-buys after a sell go to a community pool. Punishes flippers, rewards loyal holders.",
  },
];

const rewardTokenOptions = [
  { name: "SOL", desc: "Native Solana token • Instant & universal" },
  { name: "Your Token", desc: "Distribute more of your project's token" },
  { name: "Any SPL", desc: "USDC, memecoins, or any Solana token" },
];

export const FlywheelsSection = () => {
  return (
    <section id="rewards-section" className="py-16 sm:py-24 px-4 sm:px-6 scroll-mt-24 sm:scroll-mt-32 bg-background relative overflow-hidden">
      {/* Subtle grid background */}
      <div className="absolute inset-0 opacity-[0.02]" style={{
        backgroundImage: `linear-gradient(hsl(var(--foreground)) 1px, transparent 1px),
                          linear-gradient(90deg, hsl(var(--foreground)) 1px, transparent 1px)`,
        backgroundSize: '60px 60px'
      }} />
      
      <div className="max-w-5xl mx-auto relative">
        {/* Section Header - Minimal */}
        <div className="text-center mb-12 sm:mb-16">
          <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full border border-border/50 bg-card/50 mb-6">
            <div className="w-1.5 h-1.5 rounded-full bg-primary animate-pulse" />
            <span className="text-xs font-mono uppercase tracking-widest text-muted-foreground">Reward Mechanisms</span>
          </div>
          <h2 className="text-3xl sm:text-4xl md:text-5xl font-bold text-foreground mb-4 tracking-tight">
            Holder <span className="text-gradient">Rewards</span>
          </h2>
          <p className="text-sm sm:text-base text-muted-foreground max-w-lg mx-auto leading-relaxed">
            Programmable on-chain reward systems. Choose the mechanism that aligns with your tokenomics.
          </p>
        </div>

        {/* Flexible Reward Token - Hero Feature */}
        <div className="relative mb-12 sm:mb-16">
          {/* Glow effect */}
          <div className="absolute inset-0 bg-primary/5 blur-3xl rounded-3xl" />
          
          <div className="relative p-6 sm:p-10 rounded-2xl border border-primary/20 bg-gradient-to-br from-card via-card/95 to-card/90 overflow-hidden">
            {/* Background pattern */}
            <div className="absolute inset-0 opacity-[0.03]">
              <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[600px] h-[600px] rounded-full border border-primary" />
              <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[400px] h-[400px] rounded-full border border-primary" />
              <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[200px] h-[200px] rounded-full border border-primary" />
            </div>

            <div className="relative grid md:grid-cols-2 gap-8 items-center">
              {/* Left side - Content */}
              <div>
                <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full border border-primary/30 bg-primary/5 mb-5">
                  <div className="w-2 h-2 rounded-full bg-primary" />
                  <span className="text-xs font-mono uppercase tracking-widest text-primary">Core Feature</span>
                </div>
                
                <h3 className="text-2xl sm:text-3xl md:text-4xl font-bold text-foreground mb-4 tracking-tight">
                  Flexible Reward<br />
                  <span className="text-gradient">Token</span>
                </h3>
                
                <p className="text-sm sm:text-base text-muted-foreground mb-6 leading-relaxed">
                  Rewards are not limited to a single token. Distribute in <strong className="text-foreground">SOL</strong>, 
                  your <strong className="text-foreground">project token</strong>, or <strong className="text-foreground">any SPL token</strong> on Solana.
                  Complete flexibility for your tokenomics strategy.
                </p>

                <div className="flex items-center gap-4 text-xs text-muted-foreground/70 font-mono">
                  <span>/// MULTI-TOKEN</span>
                  <span className="w-1 h-1 rounded-full bg-primary" />
                  <span>/// ON-CHAIN</span>
                  <span className="w-1 h-1 rounded-full bg-primary" />
                  <span>/// INSTANT</span>
                </div>
              </div>

              {/* Right side - Token Options */}
              <div className="space-y-3">
                {rewardTokenOptions.map((option, idx) => (
                  <div 
                    key={option.name}
                    className="group/item flex items-center gap-4 p-4 rounded-xl bg-background/50 border border-border/30 hover:border-primary/30 transition-all duration-300"
                  >
                    <div className="w-10 h-10 rounded-lg bg-primary/10 border border-primary/20 flex items-center justify-center font-mono text-sm text-primary group-hover/item:bg-primary/20 transition-colors">
                      {idx + 1}
                    </div>
                    <div className="flex-1">
                      <div className="font-semibold text-foreground text-sm mb-0.5">{option.name}</div>
                      <div className="text-xs text-muted-foreground">{option.desc}</div>
                    </div>
                    <div className="w-6 h-6 rounded-full border border-border/50 flex items-center justify-center opacity-0 group-hover/item:opacity-100 transition-opacity">
                      <div className="w-1.5 h-1.5 rounded-full bg-primary" />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>

        {/* Flywheels Grid - Minimal cards with cyber icons */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-5">
          {flywheels.map((flywheel, index) => {
            const modeInfo = getFlywheelModeInfo(flywheel.id);
            return (
              <div 
                key={flywheel.id}
                id={flywheel.id.replace('_', '-')}
                className={cn(
                  "group relative p-5 sm:p-6 rounded-xl bg-card/50 border border-border/30",
                  "hover:border-primary/30 hover:bg-card/80 transition-all duration-500",
                  "cursor-default"
                )}
              >
                {/* Header with Icon and Tag */}
                <div className="flex items-center justify-between mb-4">
                  <div className="flex items-center gap-3">
                    <FlywheelModeIcon mode={flywheel.id} size="md" />
                    <span className="text-[10px] font-mono uppercase tracking-widest text-muted-foreground/70">
                      {flywheel.tag}
                    </span>
                  </div>
                  <span className="text-[10px] font-mono text-muted-foreground/50">
                    0{index + 1}
                  </span>
                </div>
                
                {/* Title */}
                <h4 className={cn("font-semibold text-lg sm:text-xl mb-2 transition-colors duration-300", modeInfo.color)}>
                  {flywheel.name}
                </h4>

                {/* Description */}
                <p className="text-sm text-muted-foreground leading-relaxed">
                  {flywheel.description}
                </p>

                {/* Subtle corner accent */}
                <div className="absolute top-0 right-0 w-16 h-16 opacity-0 group-hover:opacity-100 transition-opacity duration-500">
                  <div className="absolute top-3 right-3 w-1 h-6 bg-gradient-to-b from-primary/40 to-transparent" />
                  <div className="absolute top-3 right-3 w-6 h-1 bg-gradient-to-r from-primary/40 to-transparent" />
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
};
