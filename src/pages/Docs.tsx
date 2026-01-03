import { 
  ArrowUpRight, 
  Coins, 
  Lock, 
  BarChart3, 
  Gift,
  Shield,
  Heart,
  TrendingDown,
  Zap,
  Users,
  TrendingUp,
  RefreshCcw,
  Sparkles,
  Wallet,
  Settings,
  ChevronRight,
  BookOpen,
  Layers,
  Rocket,
  Database,
  Clock,
  Search,
  Send,
  ExternalLink,
  Eye,
  FileText,
  Play,
  Pause,
  Key,
  AlertTriangle,
  CheckCircle2,
  Globe,
  Cpu,
  RotateCcw,
} from "lucide-react";
import { Navbar } from "@/components/layout/Navbar";
import { Badge } from "@/components/ui/badge";
import { FlywheelModeIcon } from "@/components/token/FlywheelModeIcon";

const Docs = () => {
  return (
    <div className="min-h-screen bg-background">
      <Navbar />
      
      <main className="pt-20 px-4 md:px-8 max-w-4xl mx-auto pb-20">
        {/* Header */}
        <div className="mb-12">
          <div className="flex items-center gap-2 text-sm text-muted-foreground mb-4">
            <BookOpen size={16} />
            <span>Documentation</span>
          </div>
          <h1 className="text-4xl font-bold text-foreground mb-4">
            Rewarder<span className="text-gradient">.Fun</span> Documentation
          </h1>
          <p className="text-lg text-muted-foreground">
            Complete guide to automated holder rewards on Solana. Everything you need to know about distributing rewards to your token holders.
          </p>
          <div className="flex items-center gap-2 mt-4">
            <Badge variant="outline" className="text-xs bg-green-500/10 text-green-500 border-green-500/20">
              <CheckCircle2 className="w-3 h-3 mr-1" />
              Live on Mainnet
            </Badge>
            <Badge variant="outline" className="text-xs bg-purple-500/10 text-purple-500 border-purple-500/20">
              Devnet Testing Available
            </Badge>
          </div>
        </div>

        {/* Table of Contents */}
        <div className="glass rounded-xl p-6 mb-12">
          <h2 className="text-lg font-semibold text-foreground mb-4">Table of Contents</h2>
          <ul className="space-y-2">
            <li>
              <a href="#overview" className="flex items-center gap-2 text-muted-foreground hover:text-primary transition-colors">
                <ChevronRight size={14} />
                Platform Overview
              </a>
            </li>
            <li>
              <a href="#getting-started" className="flex items-center gap-2 text-muted-foreground hover:text-primary transition-colors">
                <ChevronRight size={14} />
                Getting Started
              </a>
            </li>
            <li>
              <a href="#dashboard" className="flex items-center gap-2 text-muted-foreground hover:text-primary transition-colors">
                <ChevronRight size={14} />
                Dashboard & Wallet Management
              </a>
            </li>
            <li>
              <a href="#token-page" className="flex items-center gap-2 text-muted-foreground hover:text-primary transition-colors">
                <ChevronRight size={14} />
                Token Management Page
              </a>
            </li>
            <li>
              <a href="#reward-modes" className="flex items-center gap-2 text-muted-foreground hover:text-primary transition-colors">
                <ChevronRight size={14} />
                Reward Distribution Modes
              </a>
            </li>
            <li>
              <a href="#holder-scanning" className="flex items-center gap-2 text-muted-foreground hover:text-primary transition-colors">
                <ChevronRight size={14} />
                Holder Scanning System
              </a>
            </li>
            <li>
              <a href="#distribution" className="flex items-center gap-2 text-muted-foreground hover:text-primary transition-colors">
                <ChevronRight size={14} />
                Reward Distribution
              </a>
            </li>
            <li>
              <a href="#auto-run" className="flex items-center gap-2 text-muted-foreground hover:text-primary transition-colors">
                <ChevronRight size={14} />
                Auto-Run System
              </a>
            </li>
            <li>
              <a href="#transaction-log" className="flex items-center gap-2 text-muted-foreground hover:text-primary transition-colors">
                <ChevronRight size={14} />
                Transaction Log
              </a>
            </li>
            <li>
              <a href="#technical" className="flex items-center gap-2 text-muted-foreground hover:text-primary transition-colors">
                <ChevronRight size={14} />
                Technical Architecture
              </a>
            </li>
            <li>
              <a href="#security" className="flex items-center gap-2 text-muted-foreground hover:text-primary transition-colors">
                <ChevronRight size={14} />
                Security & Best Practices
              </a>
            </li>
          </ul>
        </div>

        {/* Overview */}
        <section id="overview" className="mb-16 scroll-mt-8">
          <div className="flex items-center gap-3 mb-6">
            <div className="w-10 h-10 rounded-xl bg-primary/10 border border-primary/30 flex items-center justify-center">
              <Rocket size={20} className="text-primary" />
            </div>
            <h2 className="text-2xl font-bold text-foreground">Platform Overview</h2>
          </div>
          <div className="prose prose-invert max-w-none">
            <p className="text-muted-foreground leading-relaxed mb-4">
              <strong className="text-foreground">Rewarder.Fun</strong> is a professional holder reward distribution platform for Solana tokens. It allows token creators to automatically distribute rewards (SOL or SPL tokens) to their holders based on configurable eligibility criteria.
            </p>
            
            <div className="grid md:grid-cols-2 gap-4 mt-6">
              <div className="glass rounded-xl p-4 border border-primary/20">
                <div className="flex items-center gap-2 mb-2">
                  <Sparkles className="w-5 h-5 text-primary" />
                  <h4 className="font-semibold text-foreground">Normalized Distribution</h4>
                </div>
                <p className="text-sm text-muted-foreground">
                  100% of the distribution amount is always sent to eligible holders, proportionally normalized based on their holdings.
                </p>
              </div>
              
              <div className="glass rounded-xl p-4 border border-primary/20">
                <div className="flex items-center gap-2 mb-2">
                  <Zap className="w-5 h-5 text-yellow-500" />
                  <h4 className="font-semibold text-foreground">Auto-Run Rewards</h4>
                </div>
                <p className="text-sm text-muted-foreground">
                  Set it and forget it. Configure automatic distributions that run on a schedule without manual intervention.
                </p>
              </div>
              
              <div className="glass rounded-xl p-4 border border-primary/20">
                <div className="flex items-center gap-2 mb-2">
                  <Users className="w-5 h-5 text-blue-500" />
                  <h4 className="font-semibold text-foreground">Smart Eligibility</h4>
                </div>
                <p className="text-sm text-muted-foreground">
                  Advanced holder analysis with configurable criteria: holding time, sell history, loyalty metrics, and more.
                </p>
              </div>
              
              <div className="glass rounded-xl p-4 border border-primary/20">
                <div className="flex items-center gap-2 mb-2">
                  <Shield className="w-5 h-5 text-green-500" />
                  <h4 className="font-semibold text-foreground">LP Exclusion</h4>
                </div>
                <p className="text-sm text-muted-foreground">
                  Liquidity pools and bonding curves are automatically excluded from distributions. Only real holders receive rewards.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* Getting Started */}
        <section id="getting-started" className="mb-16 scroll-mt-8">
          <div className="flex items-center gap-3 mb-6">
            <div className="w-10 h-10 rounded-xl bg-primary/10 border border-primary/30 flex items-center justify-center">
              <Layers size={20} className="text-primary" />
            </div>
            <h2 className="text-2xl font-bold text-foreground">Getting Started</h2>
          </div>
          
          <div className="grid gap-4">
            <DocsStep 
              step={1}
              icon={<Key size={24} />}
              title="Create an Account"
              description="Sign up with your email. We use secure authentication to protect your data."
            />
            
            <DocsStep 
              step={2}
              icon={<Wallet size={24} />}
              title="Import Your Wallet"
              description="Import your Solana wallet using a private key or seed phrase. This wallet will be used to send rewards to holders."
            />
            
            <DocsStep 
              step={3}
              icon={<Search size={24} />}
              title="Discover Your Tokens"
              description="The platform automatically discovers tokens created from your wallet on pump.fun. Select the token you want to manage."
            />
            
            <DocsStep 
              step={4}
              icon={<Settings size={24} />}
              title="Configure Reward Mode"
              description="Choose a reward distribution mode (Reflections, Decay, Loyalty, or Re-Entry) and configure the parameters."
            />
            
            <DocsStep 
              step={5}
              icon={<Send size={24} />}
              title="Distribute Rewards"
              description="Manually trigger distributions or enable Auto-Run for automated periodic rewards."
            />
          </div>
        </section>

        {/* Dashboard */}
        <section id="dashboard" className="mb-16 scroll-mt-8">
          <div className="flex items-center gap-3 mb-6">
            <div className="w-10 h-10 rounded-xl bg-primary/10 border border-primary/30 flex items-center justify-center">
              <BarChart3 size={20} className="text-primary" />
            </div>
            <h2 className="text-2xl font-bold text-foreground">Dashboard & Wallet Management</h2>
          </div>
          
          <div className="space-y-6">
            <div className="glass rounded-xl p-5">
              <h3 className="font-semibold text-foreground mb-3 flex items-center gap-2">
                <Wallet className="w-5 h-5 text-primary" />
                Wallet Import
              </h3>
              <p className="text-sm text-muted-foreground mb-4">
                Import your Solana wallet to manage tokens and distribute rewards. Two import methods are available:
              </p>
              <ul className="space-y-2 text-sm text-muted-foreground">
                <li className="flex items-start gap-2">
                  <span className="w-1.5 h-1.5 rounded-full bg-primary mt-1.5 shrink-0" />
                  <strong className="text-foreground">Private Key:</strong> Direct import using your wallet's private key (Base58 encoded)
                </li>
                <li className="flex items-start gap-2">
                  <span className="w-1.5 h-1.5 rounded-full bg-primary mt-1.5 shrink-0" />
                  <strong className="text-foreground">Seed Phrase:</strong> Import using your 12 or 24-word mnemonic phrase
                </li>
              </ul>
              <div className="mt-4 p-3 rounded-lg bg-amber-500/10 border border-amber-500/20">
                <div className="flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
                  <p className="text-xs text-amber-200">
                    Your private key is encrypted with AES-256 before storage. Only your authenticated session can decrypt it.
                  </p>
                </div>
              </div>
            </div>
            
            <div className="glass rounded-xl p-5">
              <h3 className="font-semibold text-foreground mb-3 flex items-center gap-2">
                <Coins className="w-5 h-5 text-primary" />
                Token Discovery
              </h3>
              <p className="text-sm text-muted-foreground mb-4">
                Once a wallet is imported, the platform automatically discovers tokens associated with it:
              </p>
              <ul className="space-y-2 text-sm text-muted-foreground">
                <li className="flex items-start gap-2">
                  <span className="w-1.5 h-1.5 rounded-full bg-primary mt-1.5 shrink-0" />
                  Fetches tokens created via pump.fun from your wallet
                </li>
                <li className="flex items-start gap-2">
                  <span className="w-1.5 h-1.5 rounded-full bg-primary mt-1.5 shrink-0" />
                  Displays token metadata (name, symbol, image)
                </li>
                <li className="flex items-start gap-2">
                  <span className="w-1.5 h-1.5 rounded-full bg-primary mt-1.5 shrink-0" />
                  Shows current flywheel configuration status
                </li>
                <li className="flex items-start gap-2">
                  <span className="w-1.5 h-1.5 rounded-full bg-primary mt-1.5 shrink-0" />
                  Indicates Auto-Run status with visual badges
                </li>
              </ul>
            </div>

            <div className="glass rounded-xl p-5">
              <h3 className="font-semibold text-foreground mb-3 flex items-center gap-2">
                <Zap className="w-5 h-5 text-yellow-500" />
                Rewards Mode Cards
              </h3>
              <p className="text-sm text-muted-foreground mb-4">
                The dashboard displays your tokens in a grid layout with key information:
              </p>
              <ul className="space-y-2 text-sm text-muted-foreground">
                <li className="flex items-start gap-2">
                  <span className="w-1.5 h-1.5 rounded-full bg-primary mt-1.5 shrink-0" />
                  Active flywheel mode indicator (colored badge)
                </li>
                <li className="flex items-start gap-2">
                  <span className="w-1.5 h-1.5 rounded-full bg-primary mt-1.5 shrink-0" />
                  Auto-Run toggle for quick enable/disable
                </li>
                <li className="flex items-start gap-2">
                  <span className="w-1.5 h-1.5 rounded-full bg-primary mt-1.5 shrink-0" />
                  Configuration summary (hold days, cooldown, etc.)
                </li>
                <li className="flex items-start gap-2">
                  <span className="w-1.5 h-1.5 rounded-full bg-primary mt-1.5 shrink-0" />
                  Quick access to token management page
                </li>
              </ul>
            </div>
          </div>
        </section>

        {/* Token Page */}
        <section id="token-page" className="mb-16 scroll-mt-8">
          <div className="flex items-center gap-3 mb-6">
            <div className="w-10 h-10 rounded-xl bg-primary/10 border border-primary/30 flex items-center justify-center">
              <FileText size={20} className="text-primary" />
            </div>
            <h2 className="text-2xl font-bold text-foreground">Token Management Page</h2>
          </div>
          
          <p className="text-muted-foreground mb-6">
            Each token has a dedicated management page with comprehensive controls and real-time data:
          </p>
          
          <div className="space-y-4">
            <DocsFeatureCard
              icon={<TrendingUp size={22} />}
              title="Token Overview"
              description="Real-time token data including price, market cap, volume, and holder statistics."
              features={[
                "Live price and 24h change from DexScreener",
                "Market cap and fully diluted valuation",
                "24h trading volume and liquidity",
                "Buy/sell transaction counts"
              ]}
            />
            
            <DocsFeatureCard
              icon={<BarChart3 size={22} />}
              title="Price Chart"
              description="Collapsible embedded price chart for quick market analysis."
              features={[
                "Powered by DexScreener charts",
                "Collapsible for cleaner interface",
                "Real-time price updates",
                "Multiple timeframe support"
              ]}
            />
            
            <DocsFeatureCard
              icon={<Settings size={22} />}
              title="Flywheel Configuration"
              description="Configure reward distribution mode and parameters."
              features={[
                "Select active reward mode",
                "Configure mode-specific parameters",
                "Enable/disable Auto-Run",
                "Save configuration to database"
              ]}
            />
            
            <DocsFeatureCard
              icon={<Users size={22} />}
              title="Holder Eligibility"
              description="Manual holder scanning and eligibility verification."
              features={[
                "Trigger holder scans on demand",
                "View eligible/ineligible holder counts",
                "Detailed holder table with metrics",
                "Eligibility status per holder"
              ]}
            />
            
            <DocsFeatureCard
              icon={<Send size={22} />}
              title="Reward Distribution"
              description="Execute manual reward distributions to eligible holders."
              features={[
                "Set SOL amount to distribute",
                "Preview distribution before execution",
                "Track individual transaction status",
                "View Solscan links for verification"
              ]}
            />
            
            <DocsFeatureCard
              icon={<Clock size={22} />}
              title="Transaction Log"
              description="Real-time log of all reward activities."
              features={[
                "Live WebSocket updates",
                "Filter by transaction type",
                "Auto vs Manual trigger indicator",
                "Direct links to Solscan explorer"
              ]}
            />
          </div>
        </section>

        {/* Reward Modes */}
        <section id="reward-modes" className="mb-16 scroll-mt-8">
          <div className="flex items-center gap-3 mb-6">
            <div className="w-10 h-10 rounded-xl bg-primary/10 border border-primary/30 flex items-center justify-center">
              <Sparkles size={20} className="text-primary" />
            </div>
            <div>
              <h2 className="text-2xl font-bold text-foreground">Reward Distribution Modes</h2>
              <p className="text-sm text-muted-foreground">Five distinct modes for rewarding your holders</p>
            </div>
          </div>

          <div className="p-4 rounded-xl bg-blue-500/10 border border-blue-500/20 mb-6">
            <div className="flex items-start gap-3">
              <AlertTriangle className="w-5 h-5 text-blue-400 shrink-0 mt-0.5" />
              <div>
                <p className="text-sm text-foreground font-medium">Minimum Eligibility Threshold</p>
                <p className="text-xs text-muted-foreground mt-1">
                  All modes require holders to own at least <strong className="text-blue-400">0.05%</strong> of the token supply to be eligible for rewards. This prevents dust attacks and focuses rewards on meaningful holders.
                </p>
              </div>
            </div>
          </div>
          
          <div className="space-y-4">
            <DocsRewardMode
              icon={<FlywheelModeIcon mode="reflections" size="md" />}
              color="from-yellow-500 to-amber-600"
              name="Reflections (Standard)"
              description="Basic proportional distribution to all holders based on their share of the supply."
              howItWorks={[
                "All holders with balance > 0.05% are eligible",
                "Rewards distributed proportionally to holdings",
                "100% of amount always distributed (normalized)",
                "No holding time requirements"
              ]}
              parameters={[
                { name: "Distribution", value: "100% normalized" },
                { name: "Min Holding", value: "0.05% of supply" }
              ]}
              example="If 40 eligible holders own 60% of supply, a holder with 10% of supply receives 10/60 = 16.67% of the total distribution."
            />
            
            <DocsRewardMode
              icon={<FlywheelModeIcon mode="diamond_hands" size="md" />}
              color="from-cyan-500 to-blue-600"
              name="Diamond Hands"
              description="Rewards ONLY holders who have never sold until distribution time. The ultimate loyalty filter."
              howItWorks={[
                "Checks if holder has zero sells at distribution moment",
                "Any sell in history disqualifies the holder",
                "Only true believers receive rewards",
                "Most exclusive reward mode"
              ]}
              parameters={[
                { name: "Requirement", value: "Zero sells ever" },
                { name: "Min Holding", value: "0.05% of supply" }
              ]}
              example="A holder who bought and never sold receives rewards. Any holder who sold even once is excluded entirely."
            />
            
            <DocsRewardMode
              icon={<FlywheelModeIcon mode="decay_reflections" size="md" />}
              color="from-orange-500 to-red-600"
              name="Decay Reflections"
              description="Rewards that grow with holding time. Longer holds earn higher multipliers."
              howItWorks={[
                "Holders receive a multiplier based on holding duration",
                "Multiplier increases up to the configured maximum",
                "Resets if holder sells any tokens",
                "Incentivizes diamond-hand behavior"
              ]}
              parameters={[
                { name: "Max Multiplier", value: "1.1x - 3x (configurable)" },
                { name: "Period (days)", value: "1 - 30 days" },
                { name: "Min Holding", value: "0.05% of supply" }
              ]}
              example="With 2x multiplier and 7-day period: a holder at day 7+ receives 2x their proportional share vs a new holder."
            />
            
            <DocsRewardMode
              icon={<FlywheelModeIcon mode="loyalty" size="md" />}
              color="from-blue-500 to-indigo-600"
              name="Loyalty Rewards"
              description="Exclusive rewards for holders with zero sells for a minimum period."
              howItWorks={[
                "Only holders with zero sells for X days are eligible",
                "Timer resets completely on any sell",
                "Excludes mercenaries and short-term traders",
                "Rewards true conviction holders"
              ]}
              parameters={[
                { name: "Min Hold (days)", value: "1 - 90 days (configurable)" },
                { name: "Min Holding", value: "0.05% of supply" }
              ]}
              example="With 14-day minimum: only holders with zero sells for 14+ days receive rewards. Others are excluded entirely."
            />
            
            <DocsRewardMode
              icon={<FlywheelModeIcon mode="reentry_penalty" size="md" />}
              color="from-red-500 to-rose-600"
              name="Re-Entry Penalty"
              description="Excludes wallets that sold and re-bought within a cooldown period."
              howItWorks={[
                "Tracks wallets that exit and re-enter",
                "Applies cooldown penalty after re-buy",
                "Only holders without penalty are eligible",
                "Punishes flip trading behavior"
              ]}
              parameters={[
                { name: "Cooldown (hours)", value: "1 - 168 hours (configurable)" },
                { name: "Min Holding", value: "0.05% of supply" }
              ]}
              example="With 24h cooldown: a wallet that sells and rebuys is excluded from rewards for 24 hours after the rebuy."
            />
          </div>
        </section>

        {/* Holder Scanning */}
        <section id="holder-scanning" className="mb-16 scroll-mt-8">
          <div className="flex items-center gap-3 mb-6">
            <div className="w-10 h-10 rounded-xl bg-primary/10 border border-primary/30 flex items-center justify-center">
              <Search size={20} className="text-primary" />
            </div>
            <h2 className="text-2xl font-bold text-foreground">Holder Scanning System</h2>
          </div>
          
          <div className="prose prose-invert max-w-none mb-6">
            <p className="text-muted-foreground leading-relaxed">
              The holder scanning system analyzes on-chain data to determine eligibility for each holder. It uses Helius API for accurate transaction history analysis.
            </p>
          </div>
          
          <div className="space-y-4">
            <div className="glass rounded-xl p-5">
              <h3 className="font-semibold text-foreground mb-3">Scan Process</h3>
              <ol className="space-y-3 text-sm text-muted-foreground">
                <li className="flex items-start gap-3">
                  <span className="w-6 h-6 rounded-full bg-primary/20 text-primary text-xs flex items-center justify-center shrink-0">1</span>
                  <div>
                    <strong className="text-foreground">Initialize:</strong> Fetches all token holders from the blockchain
                  </div>
                </li>
                <li className="flex items-start gap-3">
                  <span className="w-6 h-6 rounded-full bg-primary/20 text-primary text-xs flex items-center justify-center shrink-0">2</span>
                  <div>
                    <strong className="text-foreground">Filter:</strong> Excludes holders below 0.05% threshold
                  </div>
                </li>
                <li className="flex items-start gap-3">
                  <span className="w-6 h-6 rounded-full bg-primary/20 text-primary text-xs flex items-center justify-center shrink-0">3</span>
                  <div>
                    <strong className="text-foreground">Analyze:</strong> Processes transaction history for each significant holder
                  </div>
                </li>
                <li className="flex items-start gap-3">
                  <span className="w-6 h-6 rounded-full bg-primary/20 text-primary text-xs flex items-center justify-center shrink-0">4</span>
                  <div>
                    <strong className="text-foreground">Calculate:</strong> Determines holding duration, sell history, and eligibility
                  </div>
                </li>
                <li className="flex items-start gap-3">
                  <span className="w-6 h-6 rounded-full bg-primary/20 text-primary text-xs flex items-center justify-center shrink-0">5</span>
                  <div>
                    <strong className="text-foreground">Store:</strong> Saves results for distribution
                  </div>
                </li>
              </ol>
            </div>
            
            <div className="glass rounded-xl p-5">
              <h3 className="font-semibold text-foreground mb-3">Automatic Exclusions</h3>
              <p className="text-sm text-muted-foreground mb-3">
                The following addresses are automatically excluded from all distributions:
              </p>
              <ul className="space-y-2 text-sm text-muted-foreground">
                <li className="flex items-start gap-2">
                  <span className="w-1.5 h-1.5 rounded-full bg-red-500 mt-1.5 shrink-0" />
                  <strong className="text-foreground">Top Holder:</strong> Usually the bonding curve or main LP (always excluded)
                </li>
                <li className="flex items-start gap-2">
                  <span className="w-1.5 h-1.5 rounded-full bg-red-500 mt-1.5 shrink-0" />
                  <strong className="text-foreground">Raydium AMM:</strong> 5Q544fKrFoe6tsEbD7S8EmxGTJYAKtTVhAW5Q5pge4j1
                </li>
                <li className="flex items-start gap-2">
                  <span className="w-1.5 h-1.5 rounded-full bg-red-500 mt-1.5 shrink-0" />
                  <strong className="text-foreground">Raydium V4:</strong> 675kPX9MHTjS2zt1qfr1NYHuzeLXfQM9H24wFSUt1Mp8
                </li>
                <li className="flex items-start gap-2">
                  <span className="w-1.5 h-1.5 rounded-full bg-red-500 mt-1.5 shrink-0" />
                  <strong className="text-foreground">Raydium CPMM:</strong> CPMMoo8L3F4NbTegBCKVNunggL7H1ZpdTHKxQB5qKP1C
                </li>
              </ul>
            </div>
            
            <div className="glass rounded-xl p-5">
              <h3 className="font-semibold text-foreground mb-3">Holder Metrics Analyzed</h3>
              <div className="grid md:grid-cols-2 gap-3">
                <div className="p-3 rounded-lg bg-secondary/50">
                  <p className="text-xs font-medium text-foreground">Days Held</p>
                  <p className="text-xs text-muted-foreground">Time since first buy</p>
                </div>
                <div className="p-3 rounded-lg bg-secondary/50">
                  <p className="text-xs font-medium text-foreground">Days Since Last Sell</p>
                  <p className="text-xs text-muted-foreground">Clean holding streak</p>
                </div>
                <div className="p-3 rounded-lg bg-secondary/50">
                  <p className="text-xs font-medium text-foreground">Buy/Sell Count</p>
                  <p className="text-xs text-muted-foreground">Transaction frequency</p>
                </div>
                <div className="p-3 rounded-lg bg-secondary/50">
                  <p className="text-xs font-medium text-foreground">Last Full Exit</p>
                  <p className="text-xs text-muted-foreground">Re-entry detection</p>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Distribution */}
        <section id="distribution" className="mb-16 scroll-mt-8">
          <div className="flex items-center gap-3 mb-6">
            <div className="w-10 h-10 rounded-xl bg-primary/10 border border-primary/30 flex items-center justify-center">
              <Send size={20} className="text-primary" />
            </div>
            <h2 className="text-2xl font-bold text-foreground">Reward Distribution</h2>
          </div>
          
          <div className="space-y-4">
            <div className="glass rounded-xl p-5">
              <h3 className="font-semibold text-foreground mb-3 flex items-center gap-2">
                <Sparkles className="w-5 h-5 text-primary" />
                Normalized Proportional Distribution
              </h3>
              <p className="text-sm text-muted-foreground mb-4">
                All distributions use normalized proportional allocation. This ensures 100% of the distribution amount is always sent to eligible holders.
              </p>
              <div className="p-4 rounded-lg bg-secondary/50 font-mono text-sm">
                <p className="text-muted-foreground mb-2">Formula:</p>
                <p className="text-primary">holder_reward = (holder_percentage / total_eligible_percentage) × total_amount</p>
              </div>
              <p className="text-xs text-muted-foreground mt-3">
                Example: If eligible holders own 60% of supply combined, a holder with 10% of supply receives 10/60 = 16.67% of the total distribution.
              </p>
            </div>
            
            <div className="glass rounded-xl p-5">
              <h3 className="font-semibold text-foreground mb-3">Batch Processing</h3>
              <p className="text-sm text-muted-foreground mb-4">
                Distributions are optimized using batch transactions to reduce costs and improve speed:
              </p>
              <div className="grid md:grid-cols-2 gap-4">
                <div className="p-3 rounded-lg bg-green-500/10 border border-green-500/20">
                  <p className="text-sm font-medium text-green-400">SOL Distributions</p>
                  <p className="text-xs text-muted-foreground">Up to 20 recipients per transaction</p>
                </div>
                <div className="p-3 rounded-lg bg-purple-500/10 border border-purple-500/20">
                  <p className="text-sm font-medium text-purple-400">SPL Token Distributions</p>
                  <p className="text-xs text-muted-foreground">Up to 7 recipients per transaction</p>
                </div>
              </div>
            </div>
            
            <div className="glass rounded-xl p-5">
              <h3 className="font-semibold text-foreground mb-3">Reward Token Options</h3>
              <p className="text-sm text-muted-foreground mb-4">
                Choose what token to distribute as rewards:
              </p>
              <ul className="space-y-2 text-sm text-muted-foreground">
                <li className="flex items-start gap-2">
                  <span className="w-1.5 h-1.5 rounded-full bg-primary mt-1.5 shrink-0" />
                  <strong className="text-foreground">SOL:</strong> Native Solana token (default)
                </li>
                <li className="flex items-start gap-2">
                  <span className="w-1.5 h-1.5 rounded-full bg-primary mt-1.5 shrink-0" />
                  <strong className="text-foreground">USDC:</strong> USD stablecoin
                </li>
                <li className="flex items-start gap-2">
                  <span className="w-1.5 h-1.5 rounded-full bg-primary mt-1.5 shrink-0" />
                  <strong className="text-foreground">Custom Token:</strong> Enter any SPL token mint address
                </li>
              </ul>
              <p className="text-xs text-muted-foreground mt-3">
                On mainnet, SPL tokens are automatically swapped from SOL via Jupiter aggregator before distribution.
              </p>
            </div>
          </div>
        </section>

        {/* Auto-Run */}
        <section id="auto-run" className="mb-16 scroll-mt-8">
          <div className="flex items-center gap-3 mb-6">
            <div className="w-10 h-10 rounded-xl bg-yellow-500/10 border border-yellow-500/30 flex items-center justify-center">
              <Zap size={20} className="text-yellow-500" />
            </div>
            <h2 className="text-2xl font-bold text-foreground">Auto-Run System</h2>
          </div>
          
          <div className="prose prose-invert max-w-none mb-6">
            <p className="text-muted-foreground leading-relaxed">
              Auto-Run enables automatic reward distributions without manual intervention. Once configured, the system handles scanning, eligibility checks, and distributions on a schedule.
            </p>
          </div>
          
          <div className="space-y-4">
            <div className="glass rounded-xl p-5">
              <h3 className="font-semibold text-foreground mb-3 flex items-center gap-2">
                <Play className="w-5 h-5 text-green-500" />
                Enabling Auto-Run
              </h3>
              <ol className="space-y-2 text-sm text-muted-foreground list-decimal list-inside">
                <li>Configure and save a reward mode</li>
                <li>Toggle the "Auto-Run Rewards" switch</li>
                <li>Set the distribution amount (SOL)</li>
                <li>Ensure sufficient SOL balance in your wallet</li>
              </ol>
            </div>
            
            <div className="glass rounded-xl p-5">
              <h3 className="font-semibold text-foreground mb-3 flex items-center gap-2">
                <Clock className="w-5 h-5 text-blue-500" />
                Execution Schedule
              </h3>
              <p className="text-sm text-muted-foreground mb-3">
                The Auto-Run system operates on a cron schedule, checking all enabled tokens and executing distributions when conditions are met.
              </p>
              <ul className="space-y-2 text-sm text-muted-foreground">
                <li className="flex items-start gap-2">
                  <span className="w-1.5 h-1.5 rounded-full bg-primary mt-1.5 shrink-0" />
                  Automatic holder rescanning before each distribution
                </li>
                <li className="flex items-start gap-2">
                  <span className="w-1.5 h-1.5 rounded-full bg-primary mt-1.5 shrink-0" />
                  Balance check before attempting distribution
                </li>
                <li className="flex items-start gap-2">
                  <span className="w-1.5 h-1.5 rounded-full bg-primary mt-1.5 shrink-0" />
                  Skips distribution if insufficient balance (logged as "Insufficient Balance")
                </li>
                <li className="flex items-start gap-2">
                  <span className="w-1.5 h-1.5 rounded-full bg-primary mt-1.5 shrink-0" />
                  Transactions logged with "Auto" badge in the log
                </li>
              </ul>
            </div>
            
            <div className="glass rounded-xl p-5">
              <h3 className="font-semibold text-foreground mb-3 flex items-center gap-2">
                <Pause className="w-5 h-5 text-red-500" />
                Stopping Auto-Run
              </h3>
              <p className="text-sm text-muted-foreground">
                To stop automatic distributions:
              </p>
              <ul className="space-y-2 text-sm text-muted-foreground mt-3">
                <li className="flex items-start gap-2">
                  <span className="w-1.5 h-1.5 rounded-full bg-primary mt-1.5 shrink-0" />
                  Toggle off the Auto-Run switch in the token page
                </li>
                <li className="flex items-start gap-2">
                  <span className="w-1.5 h-1.5 rounded-full bg-primary mt-1.5 shrink-0" />
                  Or click "Stop Flywheel" to disable the mode entirely
                </li>
                <li className="flex items-start gap-2">
                  <span className="w-1.5 h-1.5 rounded-full bg-primary mt-1.5 shrink-0" />
                  Both options immediately stop future automatic distributions
                </li>
              </ul>
            </div>
          </div>
        </section>

        {/* Transaction Log */}
        <section id="transaction-log" className="mb-16 scroll-mt-8">
          <div className="flex items-center gap-3 mb-6">
            <div className="w-10 h-10 rounded-xl bg-primary/10 border border-primary/30 flex items-center justify-center">
              <FileText size={20} className="text-primary" />
            </div>
            <h2 className="text-2xl font-bold text-foreground">Transaction Log</h2>
          </div>
          
          <div className="space-y-4">
            <div className="glass rounded-xl p-5">
              <h3 className="font-semibold text-foreground mb-3">Real-Time Updates</h3>
              <p className="text-sm text-muted-foreground mb-3">
                The transaction log uses WebSocket connections for live updates. All activities are logged in real-time:
              </p>
              <div className="grid md:grid-cols-2 gap-3">
                <div className="flex items-center gap-2 p-2 rounded-lg bg-cyan-500/10 border border-cyan-500/20">
                  <Search className="w-4 h-4 text-cyan-500" />
                  <span className="text-sm text-cyan-400">Scan</span>
                  <span className="text-xs text-muted-foreground">- Holder analysis</span>
                </div>
                <div className="flex items-center gap-2 p-2 rounded-lg bg-green-500/10 border border-green-500/20">
                  <Send className="w-4 h-4 text-green-500" />
                  <span className="text-sm text-green-400">Distribution</span>
                  <span className="text-xs text-muted-foreground">- Reward batches</span>
                </div>
                <div className="flex items-center gap-2 p-2 rounded-lg bg-purple-500/10 border border-purple-500/20">
                  <Gift className="w-4 h-4 text-purple-500" />
                  <span className="text-sm text-purple-400">Claim</span>
                  <span className="text-xs text-muted-foreground">- Creator rewards</span>
                </div>
                <div className="flex items-center gap-2 p-2 rounded-lg bg-amber-500/10 border border-amber-500/20">
                  <Zap className="w-4 h-4 text-amber-500" />
                  <span className="text-sm text-amber-400">Auto-Run</span>
                  <span className="text-xs text-muted-foreground">- Automated triggers</span>
                </div>
              </div>
            </div>
            
            <div className="glass rounded-xl p-5">
              <h3 className="font-semibold text-foreground mb-3">Transaction Details</h3>
              <p className="text-sm text-muted-foreground mb-3">
                Each log entry includes:
              </p>
              <ul className="space-y-2 text-sm text-muted-foreground">
                <li className="flex items-start gap-2">
                  <span className="w-1.5 h-1.5 rounded-full bg-primary mt-1.5 shrink-0" />
                  Timestamp with precise timing
                </li>
                <li className="flex items-start gap-2">
                  <span className="w-1.5 h-1.5 rounded-full bg-primary mt-1.5 shrink-0" />
                  Transaction type indicator
                </li>
                <li className="flex items-start gap-2">
                  <span className="w-1.5 h-1.5 rounded-full bg-primary mt-1.5 shrink-0" />
                  Auto/Manual trigger badge
                </li>
                <li className="flex items-start gap-2">
                  <span className="w-1.5 h-1.5 rounded-full bg-primary mt-1.5 shrink-0" />
                  Holder count and amounts
                </li>
                <li className="flex items-start gap-2">
                  <span className="w-1.5 h-1.5 rounded-full bg-primary mt-1.5 shrink-0" />
                  Direct Solscan link for verification
                </li>
              </ul>
            </div>
          </div>
        </section>

        {/* Technical Architecture */}
        <section id="technical" className="mb-16 scroll-mt-8">
          <div className="flex items-center gap-3 mb-6">
            <div className="w-10 h-10 rounded-xl bg-primary/10 border border-primary/30 flex items-center justify-center">
              <Cpu size={20} className="text-primary" />
            </div>
            <h2 className="text-2xl font-bold text-foreground">Technical Architecture</h2>
          </div>
          
          <div className="glass rounded-xl p-6 mb-6">
            <h3 className="font-semibold text-foreground mb-4">Technology Stack</h3>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              <div className="text-center p-4 rounded-lg bg-secondary/50">
                <div className="w-10 h-10 mx-auto mb-2 rounded-lg bg-primary/20 flex items-center justify-center">
                  <Globe className="w-5 h-5 text-primary" />
                </div>
                <div className="text-sm font-medium text-foreground">React + Vite</div>
                <div className="text-xs text-muted-foreground">Frontend</div>
              </div>
              <div className="text-center p-4 rounded-lg bg-secondary/50">
                <div className="w-10 h-10 mx-auto mb-2 rounded-lg bg-primary/20 flex items-center justify-center">
                  <Layers className="w-5 h-5 text-primary" />
                </div>
                <div className="text-sm font-medium text-foreground">Tailwind CSS</div>
                <div className="text-xs text-muted-foreground">Styling</div>
              </div>
              <div className="text-center p-4 rounded-lg bg-secondary/50">
                <div className="w-10 h-10 mx-auto mb-2 rounded-lg bg-purple-500/20 flex items-center justify-center">
                  <Coins className="w-5 h-5 text-purple-400" />
                </div>
                <div className="text-sm font-medium text-foreground">Solana</div>
                <div className="text-xs text-muted-foreground">Blockchain</div>
              </div>
              <div className="text-center p-4 rounded-lg bg-secondary/50">
                <div className="w-10 h-10 mx-auto mb-2 rounded-lg bg-green-500/20 flex items-center justify-center">
                  <Database className="w-5 h-5 text-green-400" />
                </div>
                <div className="text-sm font-medium text-foreground">Supabase</div>
                <div className="text-xs text-muted-foreground">Backend</div>
              </div>
            </div>
          </div>
          
          <div className="glass rounded-xl p-6 mb-6">
            <h3 className="font-semibold text-foreground mb-4">Edge Functions</h3>
            <div className="space-y-3 text-sm">
              <div className="flex items-start gap-3 p-3 rounded-lg bg-secondary/50">
                <code className="text-primary text-xs bg-primary/10 px-2 py-0.5 rounded">scan-token-holders</code>
                <span className="text-muted-foreground">Analyzes holder wallets and calculates eligibility metrics</span>
              </div>
              <div className="flex items-start gap-3 p-3 rounded-lg bg-secondary/50">
                <code className="text-primary text-xs bg-primary/10 px-2 py-0.5 rounded">execute-rewards</code>
                <span className="text-muted-foreground">Handles SOL and SPL token distributions with batching</span>
              </div>
              <div className="flex items-start gap-3 p-3 rounded-lg bg-secondary/50">
                <code className="text-primary text-xs bg-primary/10 px-2 py-0.5 rounded">auto-run-rewards</code>
                <span className="text-muted-foreground">Cron-triggered automatic distribution runner</span>
              </div>
              <div className="flex items-start gap-3 p-3 rounded-lg bg-secondary/50">
                <code className="text-primary text-xs bg-primary/10 px-2 py-0.5 rounded">fetch-token-metadata</code>
                <span className="text-muted-foreground">Retrieves token data from DexScreener API</span>
              </div>
            </div>
          </div>
          
          <div className="glass rounded-xl p-6">
            <h3 className="font-semibold text-foreground mb-4">External Integrations</h3>
            <ul className="space-y-2 text-sm text-muted-foreground">
              <li className="flex items-center gap-2">
                <span className="w-2 h-2 rounded-full bg-primary" />
                <strong className="text-foreground">Helius API:</strong> High-performance Solana RPC and transaction parsing
              </li>
              <li className="flex items-center gap-2">
                <span className="w-2 h-2 rounded-full bg-primary" />
                <strong className="text-foreground">DexScreener:</strong> Real-time token prices and market data
              </li>
              <li className="flex items-center gap-2">
                <span className="w-2 h-2 rounded-full bg-primary" />
                <strong className="text-foreground">Jupiter:</strong> Token swaps for SPL distributions on mainnet
              </li>
              <li className="flex items-center gap-2">
                <span className="w-2 h-2 rounded-full bg-primary" />
                <strong className="text-foreground">Solscan:</strong> Transaction explorer links
              </li>
            </ul>
          </div>
        </section>

        {/* Security */}
        <section id="security" className="mb-16 scroll-mt-8">
          <div className="flex items-center gap-3 mb-6">
            <div className="w-10 h-10 rounded-xl bg-green-500/10 border border-green-500/30 flex items-center justify-center">
              <Shield size={20} className="text-green-500" />
            </div>
            <h2 className="text-2xl font-bold text-foreground">Security & Best Practices</h2>
          </div>
          
          <div className="space-y-4">
            <div className="glass rounded-xl p-5">
              <h3 className="font-semibold text-foreground mb-3 flex items-center gap-2">
                <Lock className="w-5 h-5 text-green-500" />
                Private Key Security
              </h3>
              <ul className="space-y-2 text-sm text-muted-foreground">
                <li className="flex items-start gap-2">
                  <CheckCircle2 className="w-4 h-4 text-green-500 shrink-0 mt-0.5" />
                  Private keys are encrypted with AES-256 before storage
                </li>
                <li className="flex items-start gap-2">
                  <CheckCircle2 className="w-4 h-4 text-green-500 shrink-0 mt-0.5" />
                  Only authenticated user sessions can access decrypted keys
                </li>
                <li className="flex items-start gap-2">
                  <CheckCircle2 className="w-4 h-4 text-green-500 shrink-0 mt-0.5" />
                  Keys are only decrypted server-side during transaction signing
                </li>
                <li className="flex items-start gap-2">
                  <CheckCircle2 className="w-4 h-4 text-green-500 shrink-0 mt-0.5" />
                  Row-Level Security (RLS) ensures data isolation per user
                </li>
              </ul>
            </div>
            
            <div className="glass rounded-xl p-5">
              <h3 className="font-semibold text-foreground mb-3 flex items-center gap-2">
                <AlertTriangle className="w-5 h-5 text-amber-500" />
                Best Practices
              </h3>
              <ul className="space-y-2 text-sm text-muted-foreground">
                <li className="flex items-start gap-2">
                  <span className="w-1.5 h-1.5 rounded-full bg-amber-500 mt-1.5 shrink-0" />
                  Use a dedicated wallet for reward distributions, not your main wallet
                </li>
                <li className="flex items-start gap-2">
                  <span className="w-1.5 h-1.5 rounded-full bg-amber-500 mt-1.5 shrink-0" />
                  Start with small test distributions on devnet before mainnet
                </li>
                <li className="flex items-start gap-2">
                  <span className="w-1.5 h-1.5 rounded-full bg-amber-500 mt-1.5 shrink-0" />
                  Monitor your wallet balance regularly when Auto-Run is enabled
                </li>
                <li className="flex items-start gap-2">
                  <span className="w-1.5 h-1.5 rounded-full bg-amber-500 mt-1.5 shrink-0" />
                  Verify transactions on Solscan after each distribution
                </li>
              </ul>
            </div>
            
            <div className="glass rounded-xl p-5">
              <h3 className="font-semibold text-foreground mb-3">Network Support</h3>
              <div className="grid md:grid-cols-2 gap-4">
                <div className="p-3 rounded-lg bg-green-500/10 border border-green-500/20">
                  <p className="text-sm font-medium text-green-400 mb-1">Mainnet-Beta</p>
                  <p className="text-xs text-muted-foreground">Production environment for real token distributions</p>
                </div>
                <div className="p-3 rounded-lg bg-purple-500/10 border border-purple-500/20">
                  <p className="text-sm font-medium text-purple-400 mb-1">Devnet</p>
                  <p className="text-xs text-muted-foreground">Testing environment with free SOL from faucet</p>
                </div>
              </div>
            </div>
          </div>
        </section>
      </main>
    </div>
  );
};

// Helper Components
interface DocsStepProps {
  step: number;
  icon: React.ReactNode;
  title: string;
  description: string;
}

const DocsStep = ({ step, icon, title, description }: DocsStepProps) => {
  return (
    <div className="glass rounded-xl p-5 flex gap-4">
      <div className="w-12 h-12 rounded-xl bg-primary/10 border border-primary/30 flex items-center justify-center shrink-0">
        {icon}
      </div>
      <div>
        <div className="text-xs font-mono text-primary mb-1">STEP {step}</div>
        <h3 className="font-semibold text-foreground mb-1">{title}</h3>
        <p className="text-sm text-muted-foreground">{description}</p>
      </div>
    </div>
  );
};

interface DocsFeatureCardProps {
  icon: React.ReactNode;
  title: string;
  description: string;
  features: string[];
}

const DocsFeatureCard = ({ icon, title, description, features }: DocsFeatureCardProps) => {
  return (
    <div className="glass rounded-xl p-5">
      <div className="flex items-start gap-4 mb-4">
        <div className="w-10 h-10 rounded-lg flex items-center justify-center bg-primary/10 text-primary shrink-0">
          {icon}
        </div>
        <div>
          <h3 className="font-semibold text-foreground">{title}</h3>
          <p className="text-sm text-muted-foreground">{description}</p>
        </div>
      </div>
      <ul className="space-y-2 ml-14">
        {features.map((feature, idx) => (
          <li key={idx} className="flex items-start gap-2 text-sm text-muted-foreground">
            <span className="w-1.5 h-1.5 rounded-full bg-primary mt-1.5 shrink-0" />
            {feature}
          </li>
        ))}
      </ul>
    </div>
  );
};

interface DocsRewardModeProps {
  icon: React.ReactNode;
  color: string;
  name: string;
  description: string;
  howItWorks: string[];
  parameters: { name: string; value: string }[];
  example: string;
}

const DocsRewardMode = ({ icon, color, name, description, howItWorks, parameters, example }: DocsRewardModeProps) => {
  return (
    <div className="glass rounded-xl p-5">
      <div className="flex items-start gap-4 mb-4">
        <div className={`w-10 h-10 rounded-lg flex items-center justify-center bg-gradient-to-br text-white shrink-0 ${color}`}>
          {icon}
        </div>
        <div>
          <h3 className="font-semibold text-foreground">{name}</h3>
          <p className="text-sm text-muted-foreground">{description}</p>
        </div>
      </div>
      
      <div className="ml-14 space-y-4">
        <div>
          <p className="text-xs font-medium text-foreground mb-2">How It Works:</p>
          <ul className="space-y-1">
            {howItWorks.map((item, idx) => (
              <li key={idx} className="flex items-start gap-2 text-sm text-muted-foreground">
                <span className="w-1.5 h-1.5 rounded-full bg-primary mt-1.5 shrink-0" />
                {item}
              </li>
            ))}
          </ul>
        </div>
        
        <div>
          <p className="text-xs font-medium text-foreground mb-2">Parameters:</p>
          <div className="flex flex-wrap gap-2">
            {parameters.map((param, idx) => (
              <div key={idx} className="px-2 py-1 rounded bg-secondary/50 text-xs">
                <span className="text-muted-foreground">{param.name}:</span>
                <span className="text-foreground ml-1">{param.value}</span>
              </div>
            ))}
          </div>
        </div>
        
        <div className="p-3 rounded-lg bg-primary/5 border border-primary/10">
          <p className="text-xs text-muted-foreground">
            <strong className="text-foreground">Example:</strong> {example}
          </p>
        </div>
      </div>
    </div>
  );
};

export default Docs;
