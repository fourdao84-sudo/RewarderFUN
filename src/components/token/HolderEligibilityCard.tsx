import { useState, useRef, useCallback } from "react";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { Badge } from "@/components/ui/badge";

import { Tooltip, TooltipContent, TooltipTrigger, TooltipProvider } from "@/components/ui/tooltip";
import { 
  Users, 
  RefreshCw, 
  Loader2, 
  Sparkles,
  Clock,
  AlertTriangle,
  TrendingUp,
  XCircle,
  CheckCircle2,
  Settings2,
  ExternalLink,
  Check,
  X,
  ChevronDown,
  ChevronUp,
  Table,
  BarChart3,
  Calendar
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "@/hooks/use-toast";
import type { FlywheelId } from "./FlywheelsDashboard";
import { FlywheelModeIcon, getFlywheelModeInfo } from "./FlywheelModeIcon";
import type { FlywheelModeType } from "./FlywheelModeIcon";

interface HolderDebug {
  wallet: string;
  balance: number;
  percentage: number;
  days_held: number;
  days_since_last_sell: number;
  buy_count: number;
  sell_count: number;
  first_buy_at?: string;
  last_sell_at?: string | null;
  eligible_decay: boolean;
  eligible_loyalty: boolean;
  is_diamond: boolean;
  reentry_penalty: boolean;
}

interface EligibilityStats {
  total_holders: number;
  active_holders: number;
  eligible_reflections: number;
  eligible_decay_reflections: number;
  eligible_loyalty: number;
  ineligible_reentry_penalty: number;
  diamond_hands: number;
  avg_days_held: number;
  debug?: HolderDebug[];
}

interface ScanStatus {
  id: string;
  status: "pending" | "running" | "completed" | "failed";
  mint: string;
  total_holders: number;
  significant_holders: number;
  processed_holders: number;
  error_holders: number;
}

interface EligibleHolder {
  wallet_address: string;
  percentage: number;
  days_held: number;
  reward_share: number;
}

interface HolderEligibilityCardProps {
  tokenId: string;
  mintAddress: string;
  devWallet?: string;
  activeFlywheel?: FlywheelId;
  flywheelConfig?: {
    decay_period_days?: number;
    loyalty_min_hold_days?: number;
    reentry_cooldown_hours?: number;
  };
  onHoldersLoaded?: (holders: any[]) => void;
  onEligibleHoldersChange?: (holders: EligibleHolder[]) => void;
}

const flywheelScanRequirements: Record<FlywheelId, { label: string; scanType: string }> = {
  reflections: { label: "Reflections", scanType: "basic" },
  decay_reflections: { label: "Decay Reflections", scanType: "decay" },
  loyalty: { label: "Loyalty", scanType: "loyalty" },
  reentry_penalty: { label: "Re-Entry Penalty", scanType: "reentry" },
  diamond_hands: { label: "Diamond Hands", scanType: "diamond" },
  none: { label: "None", scanType: "none" },
};

export const HolderEligibilityCard = ({ 
  tokenId, 
  mintAddress, 
  devWallet,
  activeFlywheel = "none",
  flywheelConfig,
  onHoldersLoaded,
  onEligibleHoldersChange,
}: HolderEligibilityCardProps) => {
  const [loading, setLoading] = useState(false);
  const [stats, setStats] = useState<EligibilityStats | null>(null);
  const [scanStatus, setScanStatus] = useState<ScanStatus | null>(null);
  const [lastScan, setLastScan] = useState<Date | null>(null);
  const [dataSource, setDataSource] = useState<string>("");
  const [logs, setLogs] = useState<string[]>([]);
  const [showHoldersTable, setShowHoldersTable] = useState(false);
  const abortRef = useRef(false);

  const addLog = useCallback((msg: string) => {
    setLogs((prev) => [...prev.slice(-20), `[${new Date().toLocaleTimeString()}] ${msg}`]);
  }, []);

  const requiresHolderScan = activeFlywheel !== "none" && 
    flywheelScanRequirements[activeFlywheel].scanType !== "none";

  // Known liquidity pool / AMM addresses to exclude (same as backend)
  const EXCLUDED_LP_ADDRESSES = new Set([
    "5Q544fKrFoe6tsEbD7S8EmxGTJYAKtTVhAW5Q5pge4j1", // Raydium AMM
    "675kPX9MHTjS2zt1qfr1NYHuzeLXfQM9H24wFSUt1Mp8", // Raydium V4
    "CPMMoo8L3F4NbTegBCKVNunggL7H1ZpdTHKxQB5qKP1C", // Raydium CPMM
    "27haf8L6oxUeXrHrgEgsexjSY5hbVUWEmvv9Nyxg8vQv", // Raydium Router
    "CAMMCzo5YL8w4VFF8KVHrK22GGUsp5VTaW7grrKgrWqK", // Raydium CLMM
    "whirLbMiicVdio4qvUfM5KAg6Ct8VwpYzGff3uctyCc",  // Orca Whirlpool
    "9W959DqEETiGZocYWCQPaJ6sBmUzgfxXfqGeTEdp3aQP", // Orca Whirlpool Alt
    "SSwpkEEcbUqx4vtoEByFjSkhKdCT862DNVb52nZg1UZ",  // Saber
    "MERLuDFBMmsHnsBPZw2sDQZHvXFMwp8EdjudcU2HKky",  // Mercurial
  ]);

  const isKnownLpAddress = (address: string): boolean => EXCLUDED_LP_ADDRESSES.has(address);

  const getEligibleHoldersForMode = (statsData: EligibilityStats, debugHolders: HolderDebug[]): EligibleHolder[] => {
    if (!debugHolders || debugHolders.length === 0) return [];

    // Filter out only known LP addresses
    const filteredHolders = debugHolders.filter((h) => {
      if (!h.wallet) return false;
      if (isKnownLpAddress(h.wallet)) return false;
      return true;
    });


    switch (activeFlywheel) {
      case "reflections":
        // All holders with balance > 0
        return filteredHolders
          .filter((h) => h.balance > 0)
          .map((h) => ({
            wallet_address: h.wallet,
            percentage: h.percentage,
            days_held: h.days_held,
            reward_share: 0,
          }));
      
      case "decay_reflections":
        // Only holders eligible for decay (7+ days, no sells)
        return filteredHolders
          .filter((h) => h.eligible_decay)
          .map((h) => ({
            wallet_address: h.wallet,
            percentage: h.percentage,
            days_held: h.days_held,
            reward_share: 0,
          }));
      
      case "loyalty":
        // Only holders eligible for loyalty (X+ days without selling)
        return filteredHolders
          .filter((h) => h.eligible_loyalty)
          .map((h) => ({
            wallet_address: h.wallet,
            percentage: h.percentage,
            days_held: h.days_held,
            reward_share: 0,
          }));
      
      case "reentry_penalty":
        // Holders NOT flagged for reentry penalty
        return filteredHolders
          .filter((h) => !h.reentry_penalty)
          .map((h) => ({
            wallet_address: h.wallet,
            percentage: h.percentage,
            days_held: h.days_held,
            reward_share: 0,
          }));
      
      case "diamond_hands":
        // Only holders who have NEVER sold AND have at least 1 buy (is_diamond = true)
        return filteredHolders
          .filter((h) => h.is_diamond && h.balance > 0 && h.buy_count > 0)
          .map((h) => ({
            wallet_address: h.wallet,
            percentage: h.percentage,
            days_held: h.days_held,
            reward_share: 0,
          }));
      
      default:
        return [];
    }
  };

  const scanHolders = async () => {
    if (!requiresHolderScan) {
      toast({ 
        title: "Scan not required", 
        description: `${flywheelScanRequirements[activeFlywheel].label} doesn't need holder scanning`,
        variant: "default" 
      });
      return;
    }

    setLoading(true);
    setStats(null);
    setScanStatus(null);
    setLogs([]);
    setDataSource("");
    abortRef.current = false;

    const mint = mintAddress;
    const scanType = flywheelScanRequirements[activeFlywheel].scanType;
    addLog(`Starting ${scanType} scan for ${activeFlywheel}...`);

    try {
      // Step 1: Start the scan
      addLog("Initializing scan...");
      const { data: startData, error: startErr } = await supabase.functions.invoke("scan-token-holders", {
        body: { 
          action: "start", 
          mint, 
          token_id: tokenId, 
          dev_wallet: devWallet,
          scan_type: scanType,
        },
      });

      if (startErr || !startData?.success) {
        const errMsg = startErr?.message || startData?.error || "Failed to start scan";
        addLog(`Error: ${errMsg}`);
        toast({ title: "Scan Failed", description: errMsg, variant: "destructive" });
        setLoading(false);
        return;
      }

      const newScanId = startData.scan_id;
      const tokenCreationTime = startData.token_creation_time;
      setDataSource(startData.data_source || "unknown");
      addLog(`Found ${startData.total_holders} holders, analyzing ${startData.significant_holders}`);

      setScanStatus({
        id: newScanId,
        status: "running",
        mint,
        total_holders: startData.total_holders,
        significant_holders: startData.significant_holders,
        processed_holders: 0,
        error_holders: 0,
      });

      // Step 2: Process in batches
      let done = false;
      let iterations = 0;
      const maxIterations = 50;

      while (!done && !abortRef.current && iterations < maxIterations) {
        iterations++;

        const { data: processData, error: processErr } = await supabase.functions.invoke("scan-token-holders", {
          body: { action: "process", scan_id: newScanId, mint, batch_size: 30, token_creation_time: tokenCreationTime },
        });

        if (processErr) {
          addLog(`Process error: ${processErr.message}`);
          await new Promise((r) => setTimeout(r, 500));
          continue;
        }

        if (processData) {
          setScanStatus((prev) =>
            prev
              ? {
                  ...prev,
                  processed_holders: processData.processed || prev.processed_holders,
                  error_holders: processData.errors || prev.error_holders,
                  status: processData.done ? "completed" : "running",
                }
              : prev
          );

          if (processData.batch_processed !== undefined) {
            addLog(`Batch: ${processData.batch_processed} ok, ${processData.batch_errors || 0} errors (${processData.processed}/${processData.total})`);
          }

          done = processData.done === true;
        }

        if (!done) {
          await new Promise((r) => setTimeout(r, 100));
        }
      }

      if (abortRef.current) {
        addLog("Scan aborted");
        setLoading(false);
        return;
      }

      // Step 3: Get final status with config parameters
      addLog("Fetching final results...");
      const { data: statusData, error: statusErr } = await supabase.functions.invoke("scan-token-holders", {
        body: { 
          action: "status", 
          scan_id: newScanId,
          config: {
            decay_period_days: flywheelConfig?.decay_period_days ?? 7,
            loyalty_min_hold_days: flywheelConfig?.loyalty_min_hold_days ?? 7,
            reentry_cooldown_hours: flywheelConfig?.reentry_cooldown_hours ?? 24,
          },
        },
      });

      if (statusErr || !statusData?.success) {
        addLog(`Status error: ${statusErr?.message || statusData?.error}`);
        toast({ title: "Scan Failed", description: "Could not get final status", variant: "destructive" });
      } else {
        setStats(statusData.eligibility);
        setScanStatus(statusData.scan);
        setLastScan(new Date());
        
        // Auto-show holders table when scan completes
        if (statusData.eligibility.debug && statusData.eligibility.debug.length > 0) {
          setShowHoldersTable(true);
        }

        if (onHoldersLoaded && statusData.holders) {
          onHoldersLoaded(statusData.holders);
        }

        // Calculate eligible holders for current mode
        let eligibleCount = 0;
        if (statusData.eligibility.debug) {
          const eligible = getEligibleHoldersForMode(statusData.eligibility, statusData.eligibility.debug);
          eligibleCount = eligible.length;
          onEligibleHoldersChange?.(eligible);
        }

        // Log scan transaction to database
        const { data: userData } = await supabase.auth.getUser();
        if (userData?.user) {
          await supabase.from("flywheel_transactions").insert({
            token_id: tokenId,
            user_id: userData.user.id,
            flywheel_type: "scan",
            action: `Holder scan for ${flywheelScanRequirements[activeFlywheel].label}`,
            status: "completed",
            details: {
              scan_type: flywheelScanRequirements[activeFlywheel].scanType,
              total_holders: statusData.eligibility.total_holders,
              eligible_holders: eligibleCount,
              active_holders: statusData.eligibility.active_holders,
              diamond_hands: statusData.eligibility.diamond_hands,
              auto_triggered: false,
            },
          });
        }

        toast({
          title: "Scan Complete",
          description: `Analyzed ${statusData.eligibility.active_holders} holders for ${flywheelScanRequirements[activeFlywheel].label}`,
        });
      }
    } catch (err: any) {
      addLog(`Exception: ${err.message}`);
      toast({ title: "Scan Failed", description: err.message, variant: "destructive" });
    } finally {
      setLoading(false);
    }
  };

  const stopScan = () => {
    abortRef.current = true;
    addLog("Stopping scan...");
  };

  const getPercentage = (eligible: number, total: number) => {
    if (total === 0) return 0;
    return Math.round((eligible / total) * 100);
  };

  const progressPercent =
    scanStatus && scanStatus.significant_holders > 0
      ? Math.round((scanStatus.processed_holders / scanStatus.significant_holders) * 100)
      : 0;

  // Get the relevant stat for current flywheel
  const getRelevantStat = () => {
    if (!stats) return null;
    switch (activeFlywheel) {
      case "reflections":
        return { label: "Eligible", value: stats.eligible_reflections, total: stats.active_holders };
      case "decay_reflections":
        return { label: "Decay Eligible", value: stats.eligible_decay_reflections, total: stats.active_holders };
      case "loyalty":
        return { label: "Loyalty Eligible", value: stats.eligible_loyalty, total: stats.active_holders };
      case "reentry_penalty":
        return { label: "Without Penalty", value: stats.active_holders - stats.ineligible_reentry_penalty, total: stats.active_holders };
      case "diamond_hands":
        return { label: "Diamond Hands", value: stats.diamond_hands, total: stats.active_holders };
      default:
        return null;
    }
  };

  const relevantStat = getRelevantStat();

  return (
    <div className="rounded-xl border border-primary/20 bg-background/40 p-4">
      <div className="flex items-center justify-between mb-4">
        <h3 className="text-sm font-semibold text-foreground flex items-center gap-2">
          <Users className="w-4 h-4 text-primary" />
          Manual Holder Check
        </h3>
        {activeFlywheel !== "none" && requiresHolderScan && (
          loading ? (
            <Button
              variant="destructive"
              size="sm"
              onClick={stopScan}
              className="h-7 text-xs"
            >
              <XCircle className="w-3 h-3 mr-1" />
              Stop
            </Button>
          ) : (
            <Button
              variant="outline"
              size="sm"
              onClick={scanHolders}
              className="h-7 text-xs"
            >
              <RefreshCw className="w-3 h-3 mr-1" />
              Scan
            </Button>
          )
        )}
      </div>

      {/* Mode Required Notice */}
      {activeFlywheel === "none" && (
        <div className="text-center py-6 text-muted-foreground">
          <Settings2 className="w-10 h-10 mx-auto mb-3 opacity-50" />
          <p className="text-sm mb-2">Manual Verification</p>
          <p className="text-xs opacity-70">Select a mode to manually check holder eligibility</p>
        </div>
      )}

      {/* No Scan Required */}
      {activeFlywheel !== "none" && !requiresHolderScan && (
        <div className="text-center py-6 text-muted-foreground">
          <TrendingUp className="w-10 h-10 mx-auto mb-3 opacity-50" />
          <p className="text-sm mb-2">Manual Verification</p>
          <p className="text-xs opacity-70">This mode operates on price action, not holder data</p>
        </div>
      )}

      {/* Progress Bar during scanning */}
      {loading && scanStatus && (
        <div className="mb-4 space-y-2">
          <div className="flex items-center justify-between text-xs">
            <div className="flex items-center gap-2">
              <Loader2 className="w-3 h-3 animate-spin text-primary" />
              <span className="text-muted-foreground">Processing {flywheelScanRequirements[activeFlywheel].label}...</span>
            </div>
            <Badge variant="outline" className="text-[10px]">
              {scanStatus.processed_holders} / {scanStatus.significant_holders}
            </Badge>
          </div>
          <Progress value={progressPercent} className="h-2" />
          <p className="text-[10px] text-muted-foreground">{progressPercent}% complete</p>
        </div>
      )}

      {requiresHolderScan && !stats && !loading && (
        <div className="text-center py-8 text-muted-foreground">
          <Users className="w-10 h-10 mx-auto mb-3 opacity-50" />
          <p className="text-sm mb-2">No holder data for this mode</p>
          <p className="text-xs opacity-70">Click "Scan for {flywheelScanRequirements[activeFlywheel].label}" to analyze eligibility</p>
        </div>
      )}

      {stats && requiresHolderScan && (
        <div className="space-y-4">
          {/* Data Source Badge */}
          {dataSource && (
            <div className="flex items-center gap-2">
              <Badge variant={dataSource === "helius" ? "default" : "secondary"} className="text-[10px]">
                {dataSource === "helius" ? "Helius API" : "RPC Fallback"}
              </Badge>
              <Badge variant="outline" className="text-[10px] bg-green-500/10 text-green-500 border-green-500/20">
                <CheckCircle2 className="w-3 h-3 mr-1" />
                {flywheelScanRequirements[activeFlywheel].label}
              </Badge>
            </div>
          )}

          {/* Summary Stats */}
          <div className="grid grid-cols-3 gap-2 text-center">
            <div className="p-2 rounded-lg bg-primary/10 border border-primary/20">
              <p className="text-[10px] text-muted-foreground uppercase">Total</p>
              <p className="text-lg font-bold text-foreground">{stats.total_holders}</p>
            </div>
            <div className="p-2 rounded-lg bg-green-500/10 border border-green-500/20">
              <p className="text-[10px] text-muted-foreground uppercase">Active</p>
              <p className="text-lg font-bold text-green-500">{stats.active_holders}</p>
            </div>
            <div className="p-2 rounded-lg bg-blue-500/10 border border-blue-500/20">
              <p className="text-[10px] text-muted-foreground uppercase">Avg Days</p>
              <p className="text-lg font-bold text-blue-500">{stats.avg_days_held}</p>
            </div>
          </div>

          {/* Minimum Threshold Note */}
          <div className="text-[10px] text-muted-foreground text-center py-1 border-t border-border/30">
            Minimum hold: 0.05% of supply required for rewards eligibility
          </div>

          {/* Mode-Specific Eligibility */}
          {relevantStat && (
            <div className="p-3 rounded-lg bg-primary/5 border border-primary/20">
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-medium text-foreground flex items-center gap-1">
                  <Sparkles className="w-3 h-3 text-primary" />
                  {relevantStat.label} for {flywheelScanRequirements[activeFlywheel].label}
                </span>
                <span className="text-sm font-bold text-primary">
                  {relevantStat.value}/{relevantStat.total}
                </span>
              </div>
              <Progress 
                value={getPercentage(relevantStat.value, relevantStat.total)} 
                className="h-2"
              />
              <p className="text-[10px] text-muted-foreground mt-1">
                {getPercentage(relevantStat.value, relevantStat.total)}% of holders qualify
              </p>
            </div>
          )}

          {/* Diamond Hands */}
          <div className="space-y-1">
            <div className="flex items-center justify-between text-xs">
              <span className="flex items-center gap-1.5 text-muted-foreground">
                <FlywheelModeIcon mode="diamond_hands" size="sm" className="!w-5 !h-5 !p-1" />
                Diamond Hands (never sold)
              </span>
              <span className="font-medium text-cyan-500">
                {stats.diamond_hands}/{stats.active_holders} ({getPercentage(stats.diamond_hands, stats.active_holders)}%)
              </span>
            </div>
            <Progress 
              value={getPercentage(stats.diamond_hands, stats.active_holders)} 
              className="h-1.5 [&>div]:bg-cyan-500"
            />
          </div>

          {/* Holders Table Toggle */}
          {stats.debug && stats.debug.length > 0 && (
            <Button
              variant="outline"
              size="sm"
              className="w-full mt-2"
              onClick={() => setShowHoldersTable(!showHoldersTable)}
            >
              <Table className="w-3 h-3 mr-1" />
              {showHoldersTable ? "Hide" : "Show"} Holders Table ({stats.debug.length})
              {showHoldersTable ? <ChevronUp className="w-3 h-3 ml-1" /> : <ChevronDown className="w-3 h-3 ml-1" />}
            </Button>
          )}

          {/* Holders Detail Table - ALL INFO - Horizontal scroll with sticky wallet column */}
          {showHoldersTable && stats.debug && stats.debug.length > 0 && (
            <div className="mt-3 rounded-lg border border-border bg-background/50 overflow-hidden">
              <div className="p-2 bg-muted/30 border-b border-border flex items-center justify-between">
                <p className="text-xs font-semibold text-foreground">Holder Details - {flywheelScanRequirements[activeFlywheel].label}</p>
                <Badge variant="outline" className="text-[10px]">
                  {stats.debug.length} holders
                </Badge>
              </div>
              <div className="max-h-[450px] overflow-auto">
                <div className="min-w-max">
                  <TooltipProvider>
                    <table className="w-full text-xs min-w-[1100px]">
                      <thead className="sticky top-0 bg-background border-b border-border z-10">
                        <tr>
                          <th className="text-left p-2 font-medium text-muted-foreground sticky left-0 bg-background z-20 min-w-[120px] border-r border-border/30">Wallet</th>
                          <th className="text-right p-2 font-medium text-muted-foreground">
                            <Tooltip>
                              <TooltipTrigger className="cursor-help">%</TooltipTrigger>
                              <TooltipContent>Percentage of total supply held</TooltipContent>
                            </Tooltip>
                          </th>
                          <th className="text-right p-2 font-medium text-muted-foreground">
                            <Tooltip>
                              <TooltipTrigger className="cursor-help">Balance</TooltipTrigger>
                              <TooltipContent>Token balance</TooltipContent>
                            </Tooltip>
                          </th>
                          <th className="text-right p-2 font-medium text-muted-foreground">
                            <Tooltip>
                              <TooltipTrigger className="cursor-help">Days</TooltipTrigger>
                              <TooltipContent>Days held</TooltipContent>
                            </Tooltip>
                          </th>
                          <th className="text-center p-2 font-medium text-muted-foreground">
                            <Tooltip>
                              <TooltipTrigger className="cursor-help">Buys</TooltipTrigger>
                              <TooltipContent>Number of buy transactions</TooltipContent>
                            </Tooltip>
                          </th>
                          <th className="text-center p-2 font-medium text-muted-foreground">
                            <Tooltip>
                              <TooltipTrigger className="cursor-help">Sells</TooltipTrigger>
                              <TooltipContent>Number of sell transactions</TooltipContent>
                            </Tooltip>
                          </th>
                          <th className="text-right p-2 font-medium text-muted-foreground">
                            <Tooltip>
                              <TooltipTrigger className="cursor-help">Since Sell</TooltipTrigger>
                              <TooltipContent>Days since last sell (higher = more loyal)</TooltipContent>
                            </Tooltip>
                          </th>
                          <th className="text-center p-2 font-medium text-muted-foreground">
                            <Tooltip>
                              <TooltipTrigger className="cursor-help">
                                <FlywheelModeIcon mode="diamond_hands" size="sm" className="!w-5 !h-5 !p-1 mx-auto" />
                              </TooltipTrigger>
                              <TooltipContent>Diamond Hands (never sold)</TooltipContent>
                            </Tooltip>
                          </th>
                          <th className="text-center p-2 font-medium text-muted-foreground">
                            <Tooltip>
                              <TooltipTrigger className="cursor-help">Eligible</TooltipTrigger>
                              <TooltipContent>Eligible for {flywheelScanRequirements[activeFlywheel].label}</TooltipContent>
                            </Tooltip>
                          </th>
                          <th className="text-left p-2 font-medium text-muted-foreground">
                            <Tooltip>
                              <TooltipTrigger className="cursor-help">Reason</TooltipTrigger>
                              <TooltipContent>Why eligible or not</TooltipContent>
                            </Tooltip>
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                      {stats.debug
                        .sort((a, b) => (b.percentage || 0) - (a.percentage || 0))
                        .map((holder) => {
                          const isLpAddress = isKnownLpAddress(holder.wallet);
                          
                          const isEligible = !isLpAddress && (
                            activeFlywheel === "reflections" ? holder.balance > 0 :
                            activeFlywheel === "decay_reflections" ? holder.eligible_decay :
                            activeFlywheel === "loyalty" ? holder.eligible_loyalty :
                            activeFlywheel === "reentry_penalty" ? !holder.reentry_penalty :
                            activeFlywheel === "diamond_hands" ? (holder.is_diamond && holder.buy_count > 0) :
                            true
                          );
                          
                          return (
                          <tr 
                            key={holder.wallet}
                            className={`border-b border-border/50 hover:bg-muted/30 transition-colors ${
                              isLpAddress ? 'bg-yellow-500/5' : ''
                            }`}
                          >
                            <td className="p-2 sticky left-0 bg-background z-20 border-r border-border/30">
                                <a
                                  href={`https://solscan.io/account/${holder.wallet}`}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="flex items-center gap-1 font-mono text-foreground hover:text-primary transition-colors"
                                >
                                  {holder.wallet.slice(0, 4)}...{holder.wallet.slice(-4)}
                                  <ExternalLink className="w-2.5 h-2.5 opacity-50" />
                                </a>
                                {isLpAddress && (
                                  <Badge variant="outline" className="text-[8px] mt-0.5 bg-yellow-500/10 text-yellow-600 border-yellow-500/30">
                                    LP/AMM Address
                                  </Badge>
                                )}
                              </td>
                              <td className="p-2 text-right font-medium text-foreground">
                                {holder.percentage?.toFixed(2)}%
                              </td>
                              
                              {/* Balance */}
                              <td className="p-2 text-right text-muted-foreground font-mono text-[10px]">
                                {holder.balance > 0 ? (holder.balance > 1000000 ? `${(holder.balance / 1000000).toFixed(1)}M` : holder.balance.toLocaleString()) : "0"}
                              </td>
                              
                              {/* Days Held */}
                              <td className={`p-2 text-right ${holder.days_held >= 7 ? 'text-green-400' : 'text-muted-foreground'}`}>
                                {holder.days_held || 0}d
                              </td>
                              
                              {/* Buy Count */}
                              <td className="p-2 text-center text-green-400">
                                {holder.buy_count || 0}
                              </td>
                              
                              {/* Sell Count */}
                              <td className={`p-2 text-center ${holder.sell_count === 0 ? 'text-green-400' : 'text-red-400'}`}>
                                {holder.sell_count || 0}
                              </td>
                              
                              {/* Days Since Last Sell */}
                              <td className={`p-2 text-right ${holder.days_since_last_sell > 7 || holder.sell_count === 0 ? 'text-green-400' : 'text-muted-foreground'}`}>
                                {holder.sell_count === 0 ? '∞' : `${holder.days_since_last_sell || 0}d`}
                              </td>
                              
                              {/* Diamond Hands */}
                              <td className="p-2 text-center">
                                {holder.is_diamond ? (
                                  <Tooltip>
                                    <TooltipTrigger>
                                      <FlywheelModeIcon mode="diamond_hands" size="sm" className="!w-5 !h-5 !p-1 mx-auto" />
                                    </TooltipTrigger>
                                    <TooltipContent>Diamond Hands: never sold</TooltipContent>
                                  </Tooltip>
                                ) : (
                                  <span className="text-muted-foreground">-</span>
                                )}
                              </td>
                              
                              {/* Eligible */}
                              <td className="p-2 text-center">
                                <Tooltip>
                                  <TooltipTrigger>
                                    {isEligible ? (
                                      <Check className="w-4 h-4 text-green-500 mx-auto" />
                                    ) : (
                                      <X className="w-4 h-4 text-red-500 mx-auto" />
                                    )}
                                  </TooltipTrigger>
                                  <TooltipContent>
                                    {isLpAddress ? "Excluded: Known LP/AMM" : 
                                      isEligible ? "Eligible for rewards" : "Not eligible"}
                                  </TooltipContent>
                                </Tooltip>
                              </td>
                              
                              {/* Reason */}
                              <td className="p-2 text-left text-[10px]">
                                {(() => {
                                  if (isLpAddress) return <span className="text-yellow-500">Known LP/AMM</span>;
                                  if (holder.balance <= 0) return <span className="text-red-400">No balance</span>;
                                  
                                  if (activeFlywheel === "reflections") {
                                    return isEligible 
                                      ? <span className="text-green-400">{holder.percentage?.toFixed(2)}% share</span>
                                      : <span className="text-red-400">Zero balance</span>;
                                  }
                                  
                                  if (activeFlywheel === "decay_reflections") {
                                    const minDays = flywheelConfig?.decay_period_days ?? 7;
                                    if (!holder.eligible_decay) {
                                      if (holder.days_held < minDays) return <span className="text-red-400">Need {minDays}+ days ({holder.days_held}d)</span>;
                                      if (holder.sell_count > 0) return <span className="text-red-400">{holder.sell_count} sells (need 0)</span>;
                                    }
                                    return <span className="text-green-400">{holder.days_held}d held, never sold</span>;
                                  }
                                  
                                  if (activeFlywheel === "loyalty") {
                                    const minDays = flywheelConfig?.loyalty_min_hold_days ?? 7;
                                    if (!holder.eligible_loyalty) {
                                      if (holder.days_held < minDays) return <span className="text-red-400">Need {minDays}+ days ({holder.days_held}d)</span>;
                                      if (holder.sell_count > 0) return <span className="text-red-400">Sold within {minDays} days</span>;
                                    }
                                    return <span className="text-green-400">{holder.days_held}d loyal</span>;
                                  }
                                  
                                  if (activeFlywheel === "reentry_penalty") {
                                    const cooldownHours = flywheelConfig?.reentry_cooldown_hours ?? 24;
                                    if (holder.reentry_penalty) {
                                      return <span className="text-red-400">Sold & rebought in {cooldownHours}h</span>;
                                    }
                                    return <span className="text-green-400">No penalty</span>;
                                  }
                                  
                                  if (activeFlywheel === "diamond_hands") {
                                    if (!holder.is_diamond) {
                                      return <span className="text-red-400">{holder.sell_count} sells (need 0)</span>;
                                    }
                                    if (holder.buy_count === 0) {
                                      return <span className="text-red-400">No buy history</span>;
                                    }
                                    return <span className="text-green-400">Never sold, {holder.buy_count} buys</span>;
                                  }
                                  
                                  return isEligible 
                                    ? <span className="text-green-400">Eligible</span>
                                    : <span className="text-red-400">Not eligible</span>;
                                })()}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </TooltipProvider>
                </div>
              </div>
              <div className="p-2 bg-muted/30 border-t border-border text-[10px] text-muted-foreground">
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <span className="flex items-center gap-2">
                    <span className="flex items-center gap-1"><Check className="w-3 h-3 text-green-500" /> Eligible</span>
                    <span className="flex items-center gap-1"><X className="w-3 h-3 text-red-500" /> Not Eligible</span>
                    <span className="flex items-center gap-1"><FlywheelModeIcon mode="diamond_hands" size="sm" className="!w-4 !h-4 !p-0.5" /> Diamond Hands</span>
                  </span>
                  <span>Hover icons for details</span>
                </div>
              </div>
            </div>
          )}

          {/* Last Scan Info */}
          {lastScan && (
            <div className="pt-2 border-t border-primary/10 text-[10px] text-muted-foreground">
              Last scan: {lastScan.toLocaleTimeString()} • Mode: {flywheelScanRequirements[activeFlywheel].label}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
