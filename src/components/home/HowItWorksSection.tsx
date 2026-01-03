import { Wallet, GearSix, Lightning, TrendUp } from "@phosphor-icons/react";

const steps = [
  {
    step: 1,
    icon: <Wallet size={28} weight="bold" />,
    title: "Import Your Token",
    description: "Connect your wallet and import your Solana token. We'll detect your token details automatically."
  },
  {
    step: 2,
    icon: <GearSix size={28} weight="bold" />,
    title: "Configure Rewards",
    description: "Choose your reward mechanism and set the distribution parameters for your holders."
  },
  {
    step: 3,
    icon: <Lightning size={28} weight="fill" />,
    title: "Execute Distribution",
    description: "Send rewards to your holders with one click. All transactions are on-chain and transparent."
  },
  {
    step: 4,
    icon: <TrendUp size={28} weight="bold" />,
    title: "Track Performance",
    description: "Monitor reward distributions, holder engagement, and community growth in real-time."
  }
];

export const HowItWorksSection = () => {
  return (
    <section className="py-12 sm:py-16 md:py-20 px-3 sm:px-4 bg-gradient-card">
      <div className="max-w-5xl mx-auto">
        {/* Section Header */}
        <div className="text-center mb-10 sm:mb-16">
          <h2 className="text-2xl sm:text-3xl md:text-4xl font-bold text-foreground mb-3 sm:mb-4">
            How It <span className="text-gradient">Works</span>
          </h2>
          <p className="text-sm sm:text-base text-muted-foreground max-w-xl mx-auto px-2">
            Start rewarding your holders in minutes. No coding required.
          </p>
        </div>

        {/* Steps */}
        <div className="relative">
          {/* Connection Line */}
          <div className="absolute left-1/2 top-0 bottom-0 w-px bg-border hidden lg:block" />

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-2 gap-4 sm:gap-6 lg:gap-8">
            {steps.map((item, idx) => (
              <div 
                key={item.step}
                className={`relative flex gap-4 sm:gap-6 ${idx % 2 === 1 ? 'lg:flex-row-reverse lg:text-right' : ''}`}
              >
                {/* Step Number */}
                <div className="flex-shrink-0">
                  <div className="w-12 h-12 sm:w-14 sm:h-14 rounded-xl sm:rounded-2xl bg-primary/10 border border-primary/30 flex items-center justify-center text-primary">
                    {item.icon}
                  </div>
                </div>

                {/* Content */}
                <div className="flex-1">
                  <div className="text-[10px] sm:text-xs font-mono text-primary mb-1 sm:mb-2">STEP {item.step}</div>
                  <h3 className="text-lg sm:text-xl font-semibold text-foreground mb-1 sm:mb-2">{item.title}</h3>
                  <p className="text-sm sm:text-base text-muted-foreground">{item.description}</p>
                </div>

                {/* Connection Dot (desktop) */}
                <div className="absolute left-1/2 top-6 -translate-x-1/2 w-3 h-3 rounded-full bg-primary hidden lg:block" />
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
};
