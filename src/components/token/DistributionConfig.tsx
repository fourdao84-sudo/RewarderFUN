import { useState, useEffect } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Slider } from "@/components/ui/slider";
import { 
  Coins, 
  Plus, 
  Check,
  ExternalLink,
  Search,
  Loader2,
  AlertCircle,
  Info,
  Zap,
  ChevronDown,
  Save,
  Settings2,
  Gem,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "@/hooks/use-toast";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { FlywheelModeIcon, getFlywheelModeInfo } from "./FlywheelModeIcon";
import type { FlywheelModeType } from "./FlywheelModeIcon";

interface TokenOption {
  symbol: string;
  name: string;
  mint: string;
  logo?: string;
  popular?: boolean;
}

export type FlywheelId = 
  | "reflections" 
  | "decay_reflections" 
  | "loyalty" 
  | "reentry_penalty"
  | "diamond_hands"
  | "none";

export interface FlywheelParams {
  decay_multiplier: number;
  decay_period_days: number;
  loyalty_min_hold_days: number;
  reentry_cooldown_hours: number;
  reward_allocation_percentage: number;
  dev_split_wallet_address: string;
}

const POPULAR_TOKENS: TokenOption[] = [
  { symbol: "SOL", name: "Solana", mint: "So11111111111111111111111111111111111111112", logo: "https://raw.githubusercontent.com/solana-labs/token-list/main/assets/mainnet/So11111111111111111111111111111111111111112/logo.png", popular: true },
  { symbol: "USDC", name: "USD Coin", mint: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v", logo: "https://raw.githubusercontent.com/solana-labs/token-list/main/assets/mainnet/EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v/logo.png", popular: true },
  { symbol: "BONK", name: "Bonk", mint: "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263", logo: "https://arweave.net/hQiPZOsRZXGXBJd_82PhVdlM_hACsT_q6wqwf5cSY7I", popular: true },
  { symbol: "WIF", name: "dogwifhat", mint: "EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm", logo: "https://bafkreibk3covs5ltyqxa272uodhber6gjdk6xsxl7nidg5tpz5wlsqrwpm.ipfs.nftstorage.link/", popular: true },
  { symbol: "JUP", name: "Jupiter", mint: "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN", logo: "https://static.jup.ag/jup/icon.png", popular: true },
];

const SOL_MINT = "So11111111111111111111111111111111111111112";
const ATA_COST_SOL = 0.002;
const TX_FEE_BUFFER_SOL = 0.005;
const MIN_DISTRIBUTION_SOL = 0.05; // 0.05 SOL minimum distribution
const MIN_HOLDING_PERCENTAGE = 0.05;

// Flywheel modes configuration using the new icon system
const flywheelModes: { id: FlywheelId; hasParams: boolean }[] = [
  { id: "reflections", hasParams: false },
  { id: "diamond_hands", hasParams: false },
  { id: "decay_reflections", hasParams: true },
  { id: "loyalty", hasParams: true },
  { id: "reentry_penalty", hasParams: true },
];

const defaultParams: FlywheelParams = {
  decay_multiplier: 1.5,
  decay_period_days: 7,
  loyalty_min_hold_days: 7,
  reentry_cooldown_hours: 24,
  reward_allocation_percentage: 100,
  dev_split_wallet_address: "",
};

interface DistributionConfigProps {
  tokenId: string;
  userId: string;
  selectedToken: TokenOption;
  onTokenSelect: (token: TokenOption) => void;
  scannedToken?: TokenOption;
  selectedFlywheel: FlywheelId;
  onFlywheelSelect: (fw: FlywheelId) => void;
  flywheelParams: FlywheelParams;
  onParamsChange: (params: FlywheelParams) => void;
  eligibleHoldersCount?: number;
  onSave: () => void;
  saving?: boolean;
  hasUnsavedChanges?: boolean;
  onCollapse?: () => void;
}

export const DistributionConfig = ({ 
  tokenId,
  userId,
  selectedToken, 
  onTokenSelect,
  scannedToken,
  selectedFlywheel,
  onFlywheelSelect,
  flywheelParams,
  onParamsChange,
  eligibleHoldersCount = 0,
  onSave,
  saving = false,
  hasUnsavedChanges = false,
  onCollapse,
}: DistributionConfigProps) => {
  const [tokenDialogOpen, setTokenDialogOpen] = useState(false);
  const [modeDialogOpen, setModeDialogOpen] = useState(false);
  const [customMint, setCustomMint] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [fetchingCustom, setFetchingCustom] = useState(false);
  const [customTokenPreview, setCustomTokenPreview] = useState<TokenOption | null>(null);
  const [showParams, setShowParams] = useState(false);
  const [showAllocationSettings, setShowAllocationSettings] = useState(false);

  const isNativeSOL = selectedToken.mint === SOL_MINT;
  const isScannedToken = scannedToken && selectedToken.mint === scannedToken.mint;
  const isZeroATA = isNativeSOL || isScannedToken;

  const estimatedATACount = isZeroATA ? 0 : Math.ceil(eligibleHoldersCount * 0.3);
  const estimatedATACost = estimatedATACount * ATA_COST_SOL;

  const selectedModeConfig = flywheelModes.find(m => m.id === selectedFlywheel);
  const selectedModeInfo = selectedFlywheel !== "none" ? getFlywheelModeInfo(selectedFlywheel as FlywheelModeType) : null;
  const hasParamsForMode = selectedModeConfig?.hasParams || false;

  const fetchCustomTokenMetadata = async (mint: string) => {
    if (!mint.trim() || mint.length < 32) {
      setCustomTokenPreview(null);
      return;
    }
    setFetchingCustom(true);
    try {
      const { data, error } = await supabase.functions.invoke("fetch-token-metadata", {
        body: { mint: mint.trim() },
      });
      if (error || !data?.metadata) {
        setCustomTokenPreview({ symbol: "???", name: "Unknown Token", mint: mint.trim() });
      } else {
        setCustomTokenPreview({
          symbol: data.metadata.symbol || "???",
          name: data.metadata.name || "Unknown Token",
          mint: mint.trim(),
          logo: data.metadata.image_uri,
        });
      }
    } catch {
      setCustomTokenPreview({ symbol: "???", name: "Unknown Token", mint: mint.trim() });
    } finally {
      setFetchingCustom(false);
    }
  };

  const handleCustomMintChange = (value: string) => {
    setCustomMint(value);
    if (value.length >= 32) fetchCustomTokenMetadata(value);
    else setCustomTokenPreview(null);
  };

  const handleAddCustomToken = () => {
    if (customTokenPreview) {
      onTokenSelect(customTokenPreview);
      setCustomMint("");
      setCustomTokenPreview(null);
      setTokenDialogOpen(false);
      toast({ title: "Token Added", description: `${customTokenPreview.symbol} selected` });
    }
  };

  const filteredTokens = POPULAR_TOKENS.filter(
    (t) => t.symbol.toLowerCase().includes(searchQuery.toLowerCase()) ||
           t.name.toLowerCase().includes(searchQuery.toLowerCase())
  );

  const renderModeParams = () => {
    if (!hasParamsForMode) return null;

    return (
      <div className="space-y-4 pt-3">
        {selectedFlywheel === "decay_reflections" && (
          <>
            <div>
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs text-muted-foreground">Max Multiplier</span>
                <span className="text-xs font-medium text-foreground">{flywheelParams.decay_multiplier}x</span>
              </div>
              <Slider
                value={[flywheelParams.decay_multiplier]}
                min={1.1}
                max={3}
                step={0.1}
                onValueChange={(v) => onParamsChange({ ...flywheelParams, decay_multiplier: v[0] })}
              />
            </div>
            <div>
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs text-muted-foreground">Period</span>
                <span className="text-xs font-medium text-foreground">{flywheelParams.decay_period_days} days</span>
              </div>
              <Slider
                value={[flywheelParams.decay_period_days]}
                min={1}
                max={30}
                step={1}
                onValueChange={(v) => onParamsChange({ ...flywheelParams, decay_period_days: v[0] })}
              />
            </div>
          </>
        )}
        {selectedFlywheel === "loyalty" && (
          <div>
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs text-muted-foreground">Min Hold Days</span>
              <span className="text-xs font-medium text-foreground">{flywheelParams.loyalty_min_hold_days} days</span>
            </div>
            <Slider
              value={[flywheelParams.loyalty_min_hold_days]}
              min={1}
              max={90}
              step={1}
              onValueChange={(v) => onParamsChange({ ...flywheelParams, loyalty_min_hold_days: v[0] })}
            />
          </div>
        )}
        {selectedFlywheel === "reentry_penalty" && (
          <div>
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs text-muted-foreground">Cooldown</span>
              <span className="text-xs font-medium text-foreground">{flywheelParams.reentry_cooldown_hours}h</span>
            </div>
            <Slider
              value={[flywheelParams.reentry_cooldown_hours]}
              min={1}
              max={168}
              step={1}
              onValueChange={(v) => onParamsChange({ ...flywheelParams, reentry_cooldown_hours: v[0] })}
            />
          </div>
        )}
      </div>
    );
  };

  return (
    <TooltipProvider>
      <div className="rounded-xl border border-border/50 bg-gradient-to-br from-card/80 to-card/40 backdrop-blur-sm overflow-hidden">
        {/* Header */}
        <div className="px-4 py-3 border-b border-border/30 bg-muted/10">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Zap className="w-4 h-4 text-primary" />
              <h3 className="text-sm font-semibold text-foreground">Distribution Config</h3>
            </div>
            <div className="flex items-center gap-2">
              {hasUnsavedChanges && (
                <Badge variant="outline" className="text-[9px] bg-amber-500/10 text-amber-400 border-amber-500/30">
                  Unsaved
                </Badge>
              )}
              {onCollapse && (
                <button
                  onClick={onCollapse}
                  className="p-1 rounded hover:bg-muted/50 transition-colors"
                  title="Collapse"
                >
                  <ChevronDown className="w-4 h-4 text-muted-foreground rotate-180" />
                </button>
              )}
            </div>
          </div>
        </div>

        <div className="p-4 space-y-3">
          {/* Row 1: Reward Token + Flywheel Mode */}
          <div className="grid grid-cols-2 gap-3">
            {/* Reward Token Selector */}
            <Dialog open={tokenDialogOpen} onOpenChange={setTokenDialogOpen}>
              <DialogTrigger asChild>
                <button className={`flex items-center gap-2.5 p-3 rounded-lg border text-left transition-all hover:border-primary/50 ${
                  isZeroATA ? "bg-green-500/5 border-green-500/30" : "bg-muted/30 border-border/50"
                }`}>
                  {selectedToken.logo ? (
                    <img src={selectedToken.logo} alt={selectedToken.symbol} className="w-8 h-8 rounded-full object-cover shrink-0" />
                  ) : (
                    <div className="w-8 h-8 rounded-full bg-primary/20 flex items-center justify-center text-xs font-bold text-primary shrink-0">
                      {selectedToken.symbol.slice(0, 2)}
                    </div>
                  )}
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="text-sm font-semibold text-foreground truncate">{selectedToken.symbol}</span>
                      {isZeroATA && (
                        <Badge variant="secondary" className="text-[8px] px-1 py-0 bg-green-500/20 text-green-400 border-green-500/30 shrink-0">
                          0 ATA
                        </Badge>
                      )}
                    </div>
                    <p className="text-[10px] text-muted-foreground">Reward Token</p>
                  </div>
                  <ChevronDown className="w-4 h-4 text-muted-foreground shrink-0" />
                </button>
              </DialogTrigger>
              <DialogContent className="max-w-md">
                <DialogHeader>
                  <DialogTitle>Select Reward Token</DialogTitle>
                </DialogHeader>
                <div className="space-y-4">
                  {/* Zero ATA shortcuts */}
                  <div className="p-3 rounded-lg bg-green-500/10 border border-green-500/20">
                    <div className="flex items-center gap-2 mb-2">
                      <Gem className="w-4 h-4 text-green-400" />
                      <span className="text-xs font-semibold text-green-400">Zero ATA Cost</span>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <button
                        onClick={() => { onTokenSelect(POPULAR_TOKENS[0]); setTokenDialogOpen(false); }}
                        className={`flex items-center gap-2 px-3 py-2 rounded-lg text-sm border ${
                          selectedToken.mint === SOL_MINT
                            ? "bg-green-500/20 border-green-500/40 text-green-400"
                            : "bg-background/50 border-border hover:border-green-500/40"
                        }`}
                      >
                        <img src={POPULAR_TOKENS[0].logo} alt="SOL" className="w-5 h-5 rounded-full" />
                        <span className="font-medium">SOL</span>
                        {selectedToken.mint === SOL_MINT && <Check className="w-3 h-3" />}
                      </button>
                      {scannedToken && (
                        <button
                          onClick={() => { onTokenSelect(scannedToken); setTokenDialogOpen(false); }}
                          className={`flex items-center gap-2 px-3 py-2 rounded-lg text-sm border ${
                            selectedToken.mint === scannedToken.mint
                              ? "bg-green-500/20 border-green-500/40 text-green-400"
                              : "bg-background/50 border-border hover:border-green-500/40"
                          }`}
                        >
                          {scannedToken.logo ? (
                            <img src={scannedToken.logo} alt={scannedToken.symbol} className="w-5 h-5 rounded-full object-cover" />
                          ) : (
                            <div className="w-5 h-5 rounded-full bg-primary/20 flex items-center justify-center text-[8px] font-bold">
                              {scannedToken.symbol.slice(0, 2)}
                            </div>
                          )}
                          <span className="font-medium">{scannedToken.symbol}</span>
                          {selectedToken.mint === scannedToken.mint && <Check className="w-3 h-3" />}
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="relative">
                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                    <Input
                      placeholder="Search tokens..."
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      className="pl-9"
                    />
                  </div>

                  <ScrollArea className="h-[180px]">
                    <div className="space-y-1 pr-2">
                      {filteredTokens.map((token) => (
                        <button
                          key={token.mint}
                          onClick={() => { onTokenSelect(token); setTokenDialogOpen(false); }}
                          className={`w-full flex items-center justify-between p-2.5 rounded-lg text-sm transition-colors ${
                            selectedToken.mint === token.mint
                              ? "bg-primary/20 border border-primary/40"
                              : "hover:bg-accent border border-transparent"
                          }`}
                        >
                          <div className="flex items-center gap-3">
                            {token.logo && <img src={token.logo} alt={token.symbol} className="w-7 h-7 rounded-full object-cover" />}
                            <div className="text-left">
                              <p className="font-medium">{token.symbol}</p>
                              <p className="text-xs text-muted-foreground">{token.name}</p>
                            </div>
                          </div>
                          {selectedToken.mint === token.mint && <Check className="w-4 h-4 text-primary" />}
                        </button>
                      ))}
                    </div>
                  </ScrollArea>

                  <div className="pt-3 border-t border-border">
                    <p className="text-xs text-muted-foreground mb-2">Custom Token</p>
                    <Input
                      placeholder="Enter mint address..."
                      value={customMint}
                      onChange={(e) => handleCustomMintChange(e.target.value)}
                      className="font-mono text-xs mb-2"
                    />
                    {fetchingCustom && (
                      <div className="flex items-center gap-2 p-2 rounded bg-muted/50">
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span className="text-xs">Fetching...</span>
                      </div>
                    )}
                    {customTokenPreview && !fetchingCustom && (
                      <div className="flex items-center gap-3 p-2 rounded bg-muted/50 mb-2">
                        {customTokenPreview.logo ? (
                          <img src={customTokenPreview.logo} alt="" className="w-8 h-8 rounded-full" />
                        ) : (
                          <AlertCircle className="w-8 h-8 text-muted-foreground" />
                        )}
                        <div>
                          <p className="font-medium text-sm">{customTokenPreview.symbol}</p>
                          <p className="text-xs text-muted-foreground">{customTokenPreview.name}</p>
                        </div>
                      </div>
                    )}
                    <Button onClick={handleAddCustomToken} disabled={!customTokenPreview} className="w-full" size="sm">
                      <Plus className="w-3 h-3 mr-1" /> Use Token
                    </Button>
                  </div>
                </div>
              </DialogContent>
            </Dialog>

            {/* Flywheel Mode Selector */}
            <Dialog open={modeDialogOpen} onOpenChange={setModeDialogOpen}>
              <DialogTrigger asChild>
                <button className="flex items-center gap-2.5 p-3 rounded-lg border bg-muted/30 border-border/50 text-left transition-all hover:border-primary/50">
                  {selectedModeInfo ? (
                    <>
                      <FlywheelModeIcon mode={selectedFlywheel as FlywheelModeType} size="sm" />
                      <div className="flex-1 min-w-0">
                        <span className="text-sm font-semibold text-foreground block truncate">{selectedModeInfo.name}</span>
                        <p className="text-[10px] text-muted-foreground">Rewards Mode</p>
                      </div>
                    </>
                  ) : (
                    <>
                      <div className="w-8 h-8 rounded-full bg-muted flex items-center justify-center shrink-0">
                        <Coins className="w-4 h-4 text-muted-foreground" />
                      </div>
                      <div className="flex-1 min-w-0">
                        <span className="text-sm font-semibold text-foreground block">Select Mode</span>
                        <p className="text-[10px] text-muted-foreground">Rewards Mode</p>
                      </div>
                    </>
                  )}
                  <ChevronDown className="w-4 h-4 text-muted-foreground shrink-0" />
                </button>
              </DialogTrigger>
              <DialogContent className="max-w-sm">
                <DialogHeader>
                  <DialogTitle>Select Rewards Mode</DialogTitle>
                </DialogHeader>
                <div className="p-3 rounded-lg bg-blue-500/10 border border-blue-500/20 mb-4">
                  <div className="flex items-start gap-2">
                    <Info className="w-4 h-4 text-blue-400 shrink-0 mt-0.5" />
                    <p className="text-xs text-muted-foreground">
                      Minimum <strong className="text-blue-400">{MIN_HOLDING_PERCENTAGE}%</strong> holding required for rewards eligibility
                    </p>
                  </div>
                </div>
                <div className="space-y-2">
                  {flywheelModes.map((mode) => {
                    if (mode.id === "none") return null;
                    const modeInfo = getFlywheelModeInfo(mode.id as FlywheelModeType);
                    const isSelected = selectedFlywheel === mode.id;
                    return (
                      <button
                        key={mode.id}
                        onClick={() => { onFlywheelSelect(mode.id); setModeDialogOpen(false); }}
                        className={`w-full flex items-center gap-3 p-3 rounded-lg border text-left transition-all ${
                          isSelected
                            ? "bg-primary/10 border-primary/40"
                            : "bg-muted/30 border-border/50 hover:border-primary/30"
                        }`}
                      >
                        <FlywheelModeIcon mode={mode.id as FlywheelModeType} size="md" />
                        <div className="flex-1">
                          <p className="font-semibold text-foreground">{modeInfo.name}</p>
                          <p className="text-xs text-muted-foreground">{modeInfo.description}</p>
                        </div>
                        {isSelected && <Check className="w-5 h-5 text-primary" />}
                      </button>
                    );
                  })}
                </div>
              </DialogContent>
            </Dialog>
          </div>

          {/* Mode Parameters (if applicable) */}
          {hasParamsForMode && (
            <div className="p-3 rounded-lg bg-muted/20 border border-border/30">
              <button 
                onClick={() => setShowParams(!showParams)}
                className="w-full flex items-center justify-between"
              >
                <div className="flex items-center gap-2">
                  <Settings2 className="w-4 h-4 text-muted-foreground" />
                  <span className="text-xs font-medium text-foreground">Mode Parameters</span>
                </div>
                <ChevronDown className={`w-4 h-4 text-muted-foreground transition-transform ${showParams ? "rotate-180" : ""}`} />
              </button>
              {showParams && renderModeParams()}
            </div>
          )}

          {/* Reward Allocation Split */}
          <div className="p-3 rounded-lg bg-muted/20 border border-border/30">
            <button 
              onClick={() => setShowAllocationSettings(!showAllocationSettings)}
              className="w-full flex items-center justify-between"
            >
              <div className="flex items-center gap-2">
                <Coins className="w-4 h-4 text-muted-foreground" />
                <span className="text-xs font-medium text-foreground">Reward Allocation</span>
                {flywheelParams.reward_allocation_percentage < 100 && (
                  <Badge variant="outline" className="text-[9px] bg-amber-500/10 text-amber-400 border-amber-500/30">
                    {flywheelParams.reward_allocation_percentage}% to rewards
                  </Badge>
                )}
              </div>
              <ChevronDown className={`w-4 h-4 text-muted-foreground transition-transform ${showAllocationSettings ? "rotate-180" : ""}`} />
            </button>
            {showAllocationSettings && (
              <div className="space-y-4 pt-3">
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-xs text-muted-foreground">Claimed SOL → Rewards</span>
                    <span className="text-xs font-semibold text-foreground">{flywheelParams.reward_allocation_percentage}%</span>
                  </div>
                  <Slider
                    value={[flywheelParams.reward_allocation_percentage]}
                    min={10}
                    max={100}
                    step={5}
                    onValueChange={(v) => onParamsChange({ ...flywheelParams, reward_allocation_percentage: v[0] })}
                  />
                  <div className="flex justify-between mt-1">
                    <span className="text-[10px] text-muted-foreground">10%</span>
                    <span className="text-[10px] text-muted-foreground">100%</span>
                  </div>
                </div>

                {flywheelParams.reward_allocation_percentage < 100 && (
                  <div className="space-y-2">
                    <div className="p-2 rounded bg-amber-500/5 border border-amber-500/20">
                      <p className="text-[10px] text-amber-400 mb-1">
                        {100 - flywheelParams.reward_allocation_percentage}% of claimed SOL will be sent to:
                      </p>
                    </div>
                    <div>
                      <Input
                        placeholder="Enter wallet address for dev split..."
                        value={flywheelParams.dev_split_wallet_address}
                        onChange={(e) => onParamsChange({ ...flywheelParams, dev_split_wallet_address: e.target.value.trim() })}
                        className="font-mono text-xs"
                      />
                      {flywheelParams.dev_split_wallet_address.length > 0 && flywheelParams.dev_split_wallet_address.length < 32 && (
                        <p className="text-[10px] text-red-400 mt-1 flex items-center gap-1">
                          <AlertCircle className="w-3 h-3" />
                          Invalid wallet address
                        </p>
                      )}
                      {!flywheelParams.dev_split_wallet_address && (
                        <p className="text-[10px] text-red-400 mt-1 flex items-center gap-1">
                          <AlertCircle className="w-3 h-3" />
                          Wallet address required when allocation &lt; 100%
                        </p>
                      )}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Cost & Requirements Summary */}
          <div className="p-3 rounded-lg bg-muted/20 border border-border/30 space-y-3">
            {/* Minimum Distribution */}
            <div className="p-2 rounded bg-primary/5 border border-primary/20">
              <div className="flex items-center justify-between">
                <span className="text-xs text-foreground font-medium">Min Distribution Value:</span>
                <Badge variant="outline" className="text-[10px] bg-primary/10 text-primary border-primary/30">
                  {MIN_DISTRIBUTION_SOL} SOL
                </Badge>
              </div>
              <p className="text-[10px] text-muted-foreground mt-1">
                Distributions trigger only when SOL rewards exceed {MIN_DISTRIBUTION_SOL} SOL (~$6 USD)
              </p>
            </div>

            {/* ATA Costs Warning - Only for non-zero ATA tokens */}
            {!isZeroATA && (
              <div className="p-2 rounded bg-amber-500/5 border border-amber-500/20">
                <div className="flex items-center gap-2 mb-1">
                  <AlertCircle className="w-3.5 h-3.5 text-amber-400" />
                  <span className="text-xs font-medium text-amber-400">Additional ATA Costs</span>
                </div>
                <p className="text-[10px] text-muted-foreground">
                  Token <strong>{selectedToken.symbol}</strong> requires ATA creation: <strong className="text-amber-400">0.002 SOL per new holder</strong>
                </p>
                <p className="text-[10px] text-muted-foreground mt-1">
                  💡 After saving, run <strong>Performance Scan</strong> to verify exact ATA costs before starting Auto-Run
                </p>
              </div>
            )}

            {/* Zero ATA Info */}
            {isZeroATA && (
              <div className="p-2 rounded bg-green-500/5 border border-green-500/20">
                <p className="text-[10px] text-green-400 flex items-center gap-1">
                  <Check className="w-3 h-3" />
                  <strong>{selectedToken.symbol}</strong> = Zero ATA costs (direct transfers)
                </p>
              </div>
            )}

            {/* Estimated Fees Summary */}
            <div className="flex items-center justify-between pt-2 border-t border-border/30">
              <div className="flex items-center gap-2">
                <span className="text-xs text-muted-foreground">Est. TX Fees:</span>
                <Tooltip>
                  <TooltipTrigger>
                    <Info className="w-3 h-3 text-muted-foreground" />
                  </TooltipTrigger>
                  <TooltipContent side="right" className="max-w-[220px]">
                    <p className="text-xs mb-1">Base fee: ~{TX_FEE_BUFFER_SOL} SOL</p>
                    {!isZeroATA && <p className="text-xs">+ ATA creation: 0.002 SOL × eligible holders</p>}
                  </TooltipContent>
                </Tooltip>
              </div>
              <span className="text-xs font-mono text-muted-foreground">
                {isZeroATA ? `~${TX_FEE_BUFFER_SOL} SOL` : `~${(estimatedATACost + TX_FEE_BUFFER_SOL).toFixed(3)} SOL + ATAs`}
              </span>
            </div>
          </div>

          {/* Save Button */}
          <div className="space-y-2">
            <Button 
              className="w-full h-10 font-medium bg-gradient-to-r from-primary to-primary/80 hover:from-primary/90 hover:to-primary/70 shadow-lg shadow-primary/20 transition-all" 
              onClick={onSave}
              disabled={saving || selectedFlywheel === "none" || (flywheelParams.reward_allocation_percentage < 100 && (!flywheelParams.dev_split_wallet_address || flywheelParams.dev_split_wallet_address.length < 32))}
            >
              {saving ? (
                <Loader2 className="w-4 h-4 animate-spin mr-2" />
              ) : (
                <Save className="w-4 h-4 mr-2" />
              )}
              Save Configuration
            </Button>
            <p className="text-[9px] text-center text-muted-foreground">
              After saving, Auto-Run controls become available in the panel below
            </p>
          </div>
        </div>
      </div>
    </TooltipProvider>
  );
};

export { POPULAR_TOKENS, SOL_MINT, defaultParams };
export type { TokenOption };
