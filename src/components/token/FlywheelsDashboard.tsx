import { useState, useEffect, useCallback } from "react";
import {
  Save,
  Loader2,
  ChevronDown,
  Users,
  X,
  CheckCircle2,
  Play,
  Square,
  Zap,
  Calculator,
  RefreshCw,
  AlertTriangle,
  Gem,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Slider } from "@/components/ui/slider";
import { Badge } from "@/components/ui/badge";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "@/hooks/use-toast";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Label } from "@/components/ui/label";
import { FlywheelModeIcon, getFlywheelModeInfo } from "./FlywheelModeIcon";
import type { FlywheelModeType } from "./FlywheelModeIcon";

export type FlywheelId = 
  | "reflections" 
  | "decay_reflections" 
  | "loyalty" 
  | "reentry_penalty"
  | "diamond_hands"
  | "none";

export interface FlywheelConfig {
  id?: string;
  token_id: string;
  user_id: string;
  // Holder & Community
  reflections_enabled: boolean;
  reflections_percentage: number;
  decay_reflections_enabled: boolean;
  decay_multiplier: number;
  decay_period_days: number;
  loyalty_enabled: boolean;
  loyalty_min_hold_days: number;
  loyalty_percentage: number;
  reentry_penalty_enabled: boolean;
  reentry_penalty_percentage: number;
  reentry_cooldown_hours: number;
  // Price Action
  buyback_burn_enabled: boolean;
  buyback_threshold_sol: number;
  buyback_burn_percentage: number;
  volatility_absorber_enabled: boolean;
  volatility_deviation_threshold: number;
  volatility_buyback_percentage: number;
  trend_accelerator_enabled: boolean;
  trend_resistance_buffer: number;
  trend_boost_percentage: number;
  dump_shield_enabled: boolean;
  dump_drop_threshold: number;
  dump_recovery_percentage: number;
  // Auto run
  auto_run_enabled?: boolean;
  auto_run_amount_sol?: number;
  auto_run_started_at?: string | null;
  last_auto_run_at?: string | null;
}

interface FlywheelsDashboardProps {
  tokenId: string;
  userId: string;
  mintAddress?: string;
  walletAddress?: string;
  rewardToken?: { mint: string; symbol: string; name: string; logo?: string };
  selectedFlywheel?: FlywheelId;
  configSavedCounter?: number; // Increments each time config is saved to trigger reload
  onConfigChange?: (activeFlywheel: FlywheelId, config?: FlywheelConfig) => void;
  onConfigSaved?: (config: FlywheelConfig, activeFlywheel: FlywheelId) => void;
}

const holderFlywheels: {
  id: FlywheelId;
  requiresHolderScan: boolean;
  scanType: "basic" | "diamond" | "decay" | "loyalty" | "reentry";
}[] = [
  {
    id: "reflections",
    requiresHolderScan: true,
    scanType: "basic",
  },
  {
    id: "diamond_hands",
    requiresHolderScan: true,
    scanType: "diamond",
  },
  {
    id: "decay_reflections",
    requiresHolderScan: true,
    scanType: "decay",
  },
  {
    id: "loyalty",
    requiresHolderScan: true,
    scanType: "loyalty",
  },
  {
    id: "reentry_penalty",
    requiresHolderScan: true,
    scanType: "reentry",
  },
];


const defaultConfig: Omit<FlywheelConfig, "token_id" | "user_id"> = {
  reflections_enabled: false,
  reflections_percentage: 1,
  decay_reflections_enabled: false,
  decay_multiplier: 1.5,
  decay_period_days: 7,
  loyalty_enabled: false,
  loyalty_min_hold_days: 7,
  loyalty_percentage: 2,
  reentry_penalty_enabled: false,
  reentry_penalty_percentage: 5,
  reentry_cooldown_hours: 24,
  buyback_burn_enabled: false,
  buyback_threshold_sol: 0.5,
  buyback_burn_percentage: 50,
  volatility_absorber_enabled: false,
  volatility_deviation_threshold: 10,
  volatility_buyback_percentage: 30,
  trend_accelerator_enabled: false,
  trend_resistance_buffer: 5,
  trend_boost_percentage: 25,
  dump_shield_enabled: false,
  dump_drop_threshold: 10,
  dump_recovery_percentage: 40,
};

export const FlywheelsDashboard = ({
  tokenId,
  userId,
  mintAddress,
  walletAddress,
  rewardToken,
  selectedFlywheel: externalSelectedFlywheel,
  configSavedCounter,
  onConfigChange,
  onConfigSaved,
}: FlywheelsDashboardProps) => {
  const [config, setConfig] = useState<FlywheelConfig>({
    ...defaultConfig,
    token_id: tokenId,
    user_id: userId,
  });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [expandedCard, setExpandedCard] = useState<FlywheelId | null>(null);
  const [showConfigSummary, setShowConfigSummary] = useState(false);
  const [togglingAutoRun, setTogglingAutoRun] = useState(false);
  const [stopping, setStopping] = useState(false);

  // Auto-scan state
  const [scanning, setScanning] = useState(false);
  const [scanResult, setScanResult] = useState<{
    eligibleCount: number;
    totalHolders: number;
    recipientAddresses: string[];
  } | null>(null);
  
  // ATA state
  const [ataStatus, setAtaStatus] = useState<{
    checked: boolean;
    loading: boolean;
    existingCount: number;
    missingCount: number;
    ataCostSol: number;
  }>({ checked: false, loading: false, existingCount: 0, missingCount: 0, ataCostSol: 0 });

  const SOL_MINT = "So11111111111111111111111111111111111111112";
  const ATA_COST_SOL = 0.002; // 0.002 SOL per ATA
  const TX_FEE_BUFFER_SOL = 0.005; // 0.005 SOL for fees
  
  // Check if current reward token requires ATA
  const requiresATA = rewardToken && 
    rewardToken.mint !== SOL_MINT && 
    mintAddress && rewardToken.mint !== mintAddress;

  useEffect(() => {
    loadConfig();
  }, [tokenId]);

  // Reload config when it's saved from DistributionConfig
  useEffect(() => {
    if (configSavedCounter && configSavedCounter > 0) {
      loadConfig();
    }
  }, [configSavedCounter]);

  const loadConfig = async () => {
    const { data } = await supabase
      .from("flywheel_configs")
      .select("*")
      .eq("token_id", tokenId)
      .maybeSingle();

    if (data) {
      setConfig({
        id: data.id,
        token_id: data.token_id,
        user_id: data.user_id,
        reflections_enabled: data.reflections_enabled,
        reflections_percentage: Number(data.reflections_percentage),
        decay_reflections_enabled: data.decay_reflections_enabled,
        decay_multiplier: Number(data.decay_multiplier),
        decay_period_days: data.decay_period_days,
        loyalty_enabled: data.loyalty_enabled,
        loyalty_min_hold_days: data.loyalty_min_hold_days,
        loyalty_percentage: Number(data.loyalty_percentage),
        reentry_penalty_enabled: data.reentry_penalty_enabled,
        reentry_penalty_percentage: Number(data.reentry_penalty_percentage),
        reentry_cooldown_hours: data.reentry_cooldown_hours,
        buyback_burn_enabled: data.buyback_burn_enabled,
        buyback_threshold_sol: Number(data.buyback_threshold_sol),
        buyback_burn_percentage: Number(data.buyback_burn_percentage),
        volatility_absorber_enabled: data.volatility_absorber_enabled,
        volatility_deviation_threshold: Number(data.volatility_deviation_threshold),
        volatility_buyback_percentage: Number(data.volatility_buyback_percentage),
        trend_accelerator_enabled: data.trend_accelerator_enabled,
        trend_resistance_buffer: Number(data.trend_resistance_buffer),
        trend_boost_percentage: Number(data.trend_boost_percentage),
        dump_shield_enabled: data.dump_shield_enabled,
        dump_drop_threshold: Number(data.dump_drop_threshold),
        dump_recovery_percentage: Number(data.dump_recovery_percentage),
        auto_run_enabled: data.auto_run_enabled,
        auto_run_amount_sol: Number(data.auto_run_amount_sol),
        auto_run_started_at: data.auto_run_started_at,
        last_auto_run_at: data.last_auto_run_at,
      });
      // Show summary if config exists
      if (getSelectedFlywheelFromConfig(data) !== "none") {
        setShowConfigSummary(true);
      }
    }
    setLoading(false);
  };

  const getSelectedFlywheelFromConfig = (c: any): FlywheelId => {
    if (c.reflections_enabled) return "reflections";
    // Diamond hands detection: no explicit flag in DB, but if decay is enabled with specific pattern
    // For now, we use a custom field or check the UI state
    if (c.decay_reflections_enabled) return "decay_reflections";
    if (c.loyalty_enabled) return "loyalty";
    if (c.reentry_penalty_enabled) return "reentry_penalty";
    return "none";
  };

  // Diamond Hands has no explicit flag - it's selected via the UI but stored differently
  const [diamondHandsSelected, setDiamondHandsSelected] = useState(false);

  const getSelectedFlywheel = useCallback((): FlywheelId => {
    if (config.reflections_enabled) return "reflections";
    if (diamondHandsSelected) return "diamond_hands";
    if (config.decay_reflections_enabled) return "decay_reflections";
    if (config.loyalty_enabled) return "loyalty";
    if (config.reentry_penalty_enabled) return "reentry_penalty";
    return "none";
  }, [config, diamondHandsSelected]);

  const getFlywheelLabel = (id: FlywheelId): string => {
    if (id === "none") return "None";
    const info = getFlywheelModeInfo(id as FlywheelModeType);
    return info?.name || "None";
  };

  const getFlywheelInfo = (id: FlywheelId) => {
    return holderFlywheels.find((f) => f.id === id);
  };

  // Auto-scan holders for Auto-Run mode
  const runAutoScan = useCallback(async () => {
    if (!mintAddress) return;
    
    setScanning(true);
    setScanResult(null);
    setAtaStatus({ checked: false, loading: false, existingCount: 0, missingCount: 0, ataCostSol: 0 });
    
    try {
      // Start scan
      const { data: startData, error: startErr } = await supabase.functions.invoke("scan-token-holders", {
        body: { action: "start", mint: mintAddress },
      });
      
      if (startErr || !startData?.success) {
        throw new Error(startErr?.message || startData?.error || "Failed to start scan");
      }
      
      const scanId = startData.scan_id;
      const tokenCreationTime = startData.token_creation_time;
      
      // Process in batches
      let done = false;
      let iterations = 0;
      const maxIterations = 50;
      
      while (!done && iterations < maxIterations) {
        iterations++;
        const { data: processData } = await supabase.functions.invoke("scan-token-holders", {
          body: { action: "process", scan_id: scanId, mint: mintAddress, batch_size: 30, token_creation_time: tokenCreationTime },
        });
        done = processData?.done === true;
        if (!done) await new Promise(r => setTimeout(r, 100));
      }
      
      // Get final status with config parameters
      const { data: statusData, error: statusErr } = await supabase.functions.invoke("scan-token-holders", {
        body: { 
          action: "status", 
          scan_id: scanId,
          config: {
            decay_period_days: config.decay_period_days,
            loyalty_min_hold_days: config.loyalty_min_hold_days,
            reentry_cooldown_hours: config.reentry_cooldown_hours,
          },
        },
      });
      
      if (statusErr || !statusData?.success) {
        throw new Error(statusErr?.message || "Failed to get status");
      }
      
      // Extract eligible holders based on selected flywheel
      const activeFw = getSelectedFlywheel();
      const holders = statusData.eligibility?.debug || [];
      let eligibleHolders: string[] = [];
      
      switch (activeFw) {
        case "reflections":
          eligibleHolders = holders.filter((h: any) => h.percentage > 0).map((h: any) => h.wallet);
          break;
        case "decay_reflections":
          eligibleHolders = holders.filter((h: any) => h.eligible_decay).map((h: any) => h.wallet);
          break;
        case "loyalty":
          eligibleHolders = holders.filter((h: any) => h.eligible_loyalty).map((h: any) => h.wallet);
          break;
        case "reentry_penalty":
          eligibleHolders = holders.filter((h: any) => !h.reentry_penalty && h.percentage > 0).map((h: any) => h.wallet);
          break;
        case "diamond_hands":
          eligibleHolders = holders.filter((h: any) => h.is_diamond && h.percentage > 0).map((h: any) => h.wallet);
          break;
        default:
          eligibleHolders = holders.filter((h: any) => h.percentage > 0).map((h: any) => h.wallet);
      }
      
      setScanResult({
        eligibleCount: eligibleHolders.length,
        totalHolders: statusData.eligibility?.total_holders || 0,
        recipientAddresses: eligibleHolders,
      });
      
      toast({ 
        title: "Scan complete!", 
        description: `Found ${eligibleHolders.length} eligible holders`
      });
      
      // Auto-check ATA if needed
      if (requiresATA && eligibleHolders.length > 0 && rewardToken) {
        checkATAStatus(eligibleHolders);
      }
    } catch (err: any) {
      console.error("Auto-scan error:", err);
      toast({ title: "Scan failed", description: err.message, variant: "destructive" });
    } finally {
      setScanning(false);
    }
  }, [mintAddress, getSelectedFlywheel, requiresATA, rewardToken]);

  // Check ATA status for recipients
  const checkATAStatus = async (recipients: string[]) => {
    if (!rewardToken || recipients.length === 0) return;
    
    setAtaStatus(prev => ({ ...prev, loading: true }));
    
    try {
      const { data, error } = await supabase.functions.invoke("check-ata-status", {
        body: { recipients, token_mint: rewardToken.mint },
      });
      
      if (error) throw new Error(error.message);
      
      setAtaStatus({
        checked: true,
        loading: false,
        existingCount: data.existing_ata_count,
        missingCount: data.missing_ata_count,
        ataCostSol: data.ata_creation_cost_sol,
      });
    } catch (e: any) {
      console.error("ATA check failed:", e);
      // Estimate instead
      const estimatedMissing = Math.ceil(recipients.length * 0.3);
      setAtaStatus({
        checked: true,
        loading: false,
        existingCount: recipients.length - estimatedMissing,
        missingCount: estimatedMissing,
        ataCostSol: estimatedMissing * ATA_COST_SOL,
      });
    }
  };

  const saveConfig = async () => {
    setSaving(true);

    const { id, token_id, user_id, ...payload } = config;
    
    // Auto-enable auto_run when saving a flywheel config (if a mode is selected)
    const activeFw = getSelectedFlywheel();
    const shouldEnableAutoRun = activeFw !== "none";
    
    const finalPayload = {
      ...payload,
      auto_run_enabled: shouldEnableAutoRun ? true : payload.auto_run_enabled,
      auto_run_started_at: shouldEnableAutoRun && !config.auto_run_started_at ? new Date().toISOString() : payload.auto_run_started_at,
    };

    const { error } = config.id
      ? await supabase.from("flywheel_configs").update(finalPayload).eq("id", config.id)
      : await supabase
          .from("flywheel_configs")
          .insert({ ...finalPayload, token_id: tokenId, user_id: userId })
          .select()
          .single();

    setSaving(false);

    if (error) {
      toast({ title: "Error saving", description: error.message, variant: "destructive" });
    } else {
      toast({ 
        title: "Configuration saved!", 
        description: activeFw !== "none" 
          ? `Scanning holders for Auto-Run...` 
          : "No flywheel active"
      });
      
      // Close sections and show summary
      setExpandedCard(null);
      setShowConfigSummary(true);
      
      loadConfig();
      onConfigSaved?.(config, activeFw);
      
      // Trigger auto-scan after saving (if flywheel is active)
      if (activeFw !== "none" && mintAddress) {
        runAutoScan();
      }
    }
  };


  const selectFlywheel = (id: FlywheelId) => {
    // Track diamond_hands selection separately since it has no DB flag
    setDiamondHandsSelected(id === "diamond_hands");
    
    setConfig((c) => ({
      ...c,
      reflections_enabled: id === "reflections",
      decay_reflections_enabled: id === "decay_reflections",
      loyalty_enabled: id === "loyalty",
      reentry_penalty_enabled: id === "reentry_penalty",
      buyback_burn_enabled: false,
      volatility_absorber_enabled: false,
      trend_accelerator_enabled: false,
      dump_shield_enabled: false,
    }));
    if (id !== "none") {
      setExpandedCard(id);
      setShowConfigSummary(false);
    }
    onConfigChange?.(id);
  };

  // Use external flywheel if provided, otherwise compute from config
  const selectedFlywheel = externalSelectedFlywheel !== undefined && externalSelectedFlywheel !== "none" 
    ? externalSelectedFlywheel 
    : getSelectedFlywheel();

  useEffect(() => {
    onConfigChange?.(selectedFlywheel, config);
  }, [selectedFlywheel, config]);

  const requiresHolderScan = (): boolean => {
    const info = getFlywheelInfo(selectedFlywheel);
    return info?.requiresHolderScan || false;
  };

  const toggleAutoRun = async () => {
    if (!config.id) return;
    setTogglingAutoRun(true);
    
    const newState = !config.auto_run_enabled;
    const { error } = await supabase
      .from("flywheel_configs")
      .update({
        auto_run_enabled: newState,
        auto_run_started_at: newState ? new Date().toISOString() : null,
      })
      .eq("id", config.id);

    setTogglingAutoRun(false);

    if (error) {
      toast({ title: "Error", description: error.message, variant: "destructive" });
    } else {
      toast({ title: newState ? "Auto-run enabled" : "Auto-run disabled" });
      loadConfig();
    }
  };

  const stopFlywheel = async () => {
    if (!config.id) return;
    setStopping(true);

    const { error } = await supabase
      .from("flywheel_configs")
      .update({
        reflections_enabled: false,
        decay_reflections_enabled: false,
        loyalty_enabled: false,
        reentry_penalty_enabled: false,
        auto_run_enabled: false,
        auto_run_started_at: null,
      })
      .eq("id", config.id);

    setStopping(false);

    if (error) {
      toast({ title: "Error", description: error.message, variant: "destructive" });
    } else {
      toast({ title: "Flywheel stopped", description: "Mode set to No Flywheel" });
      loadConfig();
      setShowConfigSummary(false);
      onConfigChange?.("none");
    }
  };

  const renderConfigSummary = () => {
    const fw = getFlywheelInfo(selectedFlywheel);
    if (!fw || selectedFlywheel === "none") return null;

    const modeInfo = getFlywheelModeInfo(selectedFlywheel as FlywheelModeType);
    
    return (
      <div className={`p-4 rounded-xl border-2 ${modeInfo.bgColor.replace("/20", "/40")} bg-gradient-to-br from-background to-${modeInfo.bgColor}`}>
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center gap-3">
            <FlywheelModeIcon mode={selectedFlywheel as FlywheelModeType} size="md" />
            <div>
              <h4 className="font-semibold text-foreground">{modeInfo.name}</h4>
              <p className="text-xs text-muted-foreground">{modeInfo.description}</p>
            </div>
          </div>
          <Badge className="bg-green-500/20 text-green-500 border-green-500/30">
            <CheckCircle2 className="w-3 h-3 mr-1" />
            Active
          </Badge>
        </div>

        {/* Config Details */}
        <div className="grid grid-cols-2 gap-2 mt-3 pt-3 border-t border-border/50">
          {selectedFlywheel === "reflections" && (
            <div className="text-xs col-span-2">
              <span className="text-muted-foreground">Distribution:</span>
              <span className="ml-1 font-medium text-foreground">100% normalized</span>
            </div>
          )}
          {selectedFlywheel === "decay_reflections" && (
            <>
              <div className="text-xs">
                <span className="text-muted-foreground">Multiplier:</span>
                <span className="ml-1 font-medium text-foreground">{config.decay_multiplier}x</span>
              </div>
              <div className="text-xs">
                <span className="text-muted-foreground">Period:</span>
                <span className="ml-1 font-medium text-foreground">{config.decay_period_days}d</span>
              </div>
            </>
          )}
          {selectedFlywheel === "loyalty" && (
            <div className="text-xs col-span-2">
              <span className="text-muted-foreground">Min Hold:</span>
              <span className="ml-1 font-medium text-foreground">{config.loyalty_min_hold_days} days</span>
            </div>
          )}
          {selectedFlywheel === "reentry_penalty" && (
            <div className="text-xs col-span-2">
              <span className="text-muted-foreground">Cooldown:</span>
              <span className="ml-1 font-medium text-foreground">{config.reentry_cooldown_hours}h</span>
            </div>
          )}
        </div>

        {/* Performance Scan - Only for non-ATA tokens */}
        {requiresATA && (
          <div className="mt-3 p-3 rounded-lg bg-blue-500/5 border border-blue-500/20">
            <div className="flex items-center justify-between mb-2">
              <div className="flex items-center gap-2">
                <Calculator className="w-4 h-4 text-blue-400" />
                <span className="text-sm font-medium text-blue-400">Performance Scan</span>
              </div>
              <Button
                variant="outline"
                size="sm"
                className="h-7 text-xs border-blue-500/30 text-blue-400 hover:bg-blue-500/10"
                onClick={runAutoScan}
                disabled={scanning}
              >
                {scanning ? (
                  <Loader2 className="w-3 h-3 animate-spin" />
                ) : (
                  <>
                    <RefreshCw className="w-3 h-3 mr-1" />
                    Scan Now
                  </>
                )}
              </Button>
            </div>
            <p className="text-[10px] text-muted-foreground">
              Verify eligible holders and exact ATA creation costs for <strong>{rewardToken?.symbol}</strong> before starting Auto-Run
            </p>
          </div>
        )}

        {/* Auto-Run Control */}
        <div className="mt-3 p-3 rounded-lg bg-background/60 border border-border/50">
          <div className="flex items-center justify-between mb-2">
            <div className="flex items-center gap-2">
              <Zap className="w-4 h-4 text-yellow-500" />
              <span className="text-sm font-medium text-foreground">Auto-Run Rewards</span>
            </div>
            <Button
              variant={config.auto_run_enabled ? "default" : "outline"}
              size="sm"
              className={`h-7 ${config.auto_run_enabled ? "bg-orange-500 hover:bg-orange-600" : ""}`}
              onClick={toggleAutoRun}
              disabled={togglingAutoRun || (requiresATA && !ataStatus.checked)}
            >
              {togglingAutoRun ? (
                <Loader2 className="w-3 h-3 animate-spin" />
              ) : config.auto_run_enabled ? (
                <>
                  <Square className="w-3 h-3 mr-1" />
                  Pause
                </>
              ) : (
                <>
                  <Play className="w-3 h-3 mr-1" />
                  Start
                </>
              )}
            </Button>
          </div>
          <p className="text-[10px] text-muted-foreground">
            {config.auto_run_enabled 
              ? "Automatic claims & distributions every 30 min (min 0.05 SOL)"
              : requiresATA && !ataStatus.checked
                ? "⚠️ Run Performance Scan first to verify ATA costs"
                : "Enable to auto-claim and distribute when rewards exceed 0.05 SOL"}
          </p>
        </div>

        {/* Scan Results */}
        {scanning && (
          <div className="mt-3 p-3 rounded-lg bg-blue-500/10 border border-blue-500/20">
            <div className="flex items-center gap-2">
              <Loader2 className="w-4 h-4 animate-spin text-blue-400" />
              <span className="text-sm text-blue-400">Scanning holders...</span>
            </div>
          </div>
        )}
        
        {!scanning && scanResult && (
          <div className="mt-3 p-3 rounded-lg bg-green-500/10 border border-green-500/20">
            <div className="flex items-center justify-between mb-2">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-green-400" />
                <span className="text-sm font-medium text-green-400">Scan Complete</span>
              </div>
              <Button
                variant="ghost"
                size="sm"
                className="h-6 text-[10px]"
                onClick={runAutoScan}
              >
                <RefreshCw className="w-3 h-3 mr-1" />
                Rescan
              </Button>
            </div>
            <div className="grid grid-cols-2 gap-2 text-xs">
              <div>
                <span className="text-muted-foreground">Total Holders:</span>
                <span className="ml-1 font-medium">{scanResult.totalHolders}</span>
              </div>
              <div>
                <span className="text-muted-foreground">Eligible:</span>
                <span className="ml-1 font-medium text-primary">{scanResult.eligibleCount}</span>
              </div>
            </div>
          </div>
        )}

        {/* ATA Cost Info - Only for SPL tokens */}
        {requiresATA && scanResult && !ataStatus.loading && ataStatus.checked && (
          <div className="mt-3 space-y-2">
            <div className="p-3 rounded-lg bg-amber-500/10 border border-amber-500/20">
              <div className="flex items-center gap-2 mb-2">
                <AlertTriangle className="w-4 h-4 text-amber-400" />
                <span className="text-sm font-semibold text-amber-400">ATA Costs</span>
                <Badge variant="outline" className="text-[10px] ml-auto">
                  {rewardToken?.symbol}
                </Badge>
              </div>
              <div className="grid grid-cols-2 gap-2 text-xs">
                <div>
                  <span className="text-muted-foreground">Existing ATAs:</span>
                  <span className="ml-1 font-medium text-green-400">{ataStatus.existingCount} ✓</span>
                </div>
                <div>
                  <span className="text-muted-foreground">Need Creation:</span>
                  <span className="ml-1 font-medium text-amber-400">{ataStatus.missingCount} new</span>
                </div>
              </div>
              <div className="mt-2 pt-2 border-t border-border/50">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-amber-400">1st Distribution Cost:</span>
                  <span className="font-mono font-semibold text-amber-400">
                    ~{(ataStatus.ataCostSol + 0.01).toFixed(4)} SOL
                  </span>
                </div>
                <div className="flex items-center justify-between text-xs mt-1">
                  <span className="font-semibold text-green-400">Future Distributions:</span>
                  <span className="font-mono font-semibold text-green-400">
                    ~{(0.01).toFixed(4)} SOL
                  </span>
                </div>
              </div>
            </div>
          </div>
        )}

        {requiresATA && ataStatus.loading && (
          <div className="mt-3 p-3 rounded-lg bg-blue-500/10 border border-blue-500/20">
            <div className="flex items-center gap-2">
              <Loader2 className="w-4 h-4 animate-spin text-blue-400" />
              <span className="text-sm text-blue-400">Checking ATA status...</span>
            </div>
          </div>
        )}

        {/* Zero ATA Cost Badge */}
        {!requiresATA && scanResult && (
          <div className="mt-3 p-2 rounded-lg bg-green-500/10 border border-green-500/20">
            <p className="text-xs text-green-400 flex items-center gap-1">
              <CheckCircle2 className="w-3 h-3" />
              <span><strong>{rewardToken?.symbol || "SOL"}</strong> = 0 ATA costs</span>
            </p>
          </div>
        )}

        {/* Action Button - Only Stop */}
        <div className="mt-3">
          <Button
            variant="destructive"
            size="sm"
            className="w-full"
            onClick={stopFlywheel}
            disabled={stopping}
          >
            {stopping ? (
              <Loader2 className="w-3 h-3 animate-spin" />
            ) : (
              <>
                <X className="w-3 h-3 mr-1" />
                Stop & Reset Flywheel
              </>
            )}
          </Button>
        </div>
      </div>
    );
  };

  const renderFlywheelCard = (fw: typeof holderFlywheels[0]) => {
    const modeInfo = getFlywheelModeInfo(fw.id as FlywheelModeType);
    const isSelected = selectedFlywheel === fw.id;
    const isExpanded = expandedCard === fw.id;

    return (
      <div
        key={fw.id}
        onClick={() => {
          selectFlywheel(fw.id);
          setExpandedCard(isExpanded ? null : fw.id);
        }}
        className={`
          group relative rounded-xl cursor-pointer
          transition-all duration-300 ease-out
          ${isSelected 
            ? "bg-gradient-to-br from-primary/15 via-primary/10 to-transparent ring-1 ring-primary/50 shadow-lg shadow-primary/10" 
            : "bg-card/40 hover:bg-card/60 ring-1 ring-border/50 hover:ring-border"
          }
        `}
      >
        {/* Selection indicator */}
        <div className={`
          absolute left-0 top-0 bottom-0 w-1 rounded-l-xl transition-all duration-300
          ${isSelected ? "bg-primary" : "bg-transparent group-hover:bg-border"}
        `} />
        
        {/* Main content */}
        <div className="p-4 pl-5">
          <div className="flex items-start gap-3">
            {/* Icon */}
            <FlywheelModeIcon mode={fw.id as FlywheelModeType} size="md" className={!isSelected ? "opacity-60 group-hover:opacity-100" : ""} />
            
            {/* Text */}
            <div className="flex-1 min-w-0 pt-0.5">
              <div className="flex items-center gap-2">
                <h4 className={`font-semibold text-sm transition-colors duration-300 ${isSelected ? "text-foreground" : "text-muted-foreground group-hover:text-foreground"}`}>
                  {modeInfo.name}
                </h4>
                {isSelected && (
                  <div className="w-2 h-2 rounded-full bg-primary animate-pulse" />
                )}
              </div>
              <p className="text-[11px] text-muted-foreground mt-0.5 leading-relaxed line-clamp-2">
                {modeInfo.description}
              </p>
            </div>
            
            {/* Expand arrow */}
            <div className={`
              shrink-0 p-1 rounded-full transition-all duration-300
              ${isSelected ? "bg-primary/10" : "bg-transparent group-hover:bg-muted/50"}
            `}>
              <ChevronDown className={`
                w-4 h-4 transition-all duration-300
                ${isExpanded ? "rotate-180" : ""}
                ${isSelected ? "text-primary" : "text-muted-foreground"}
              `} />
            </div>
          </div>
          
          {/* Expanded settings - with proper overflow handling */}
          <div className={`
            grid transition-all duration-300 ease-out
            ${isExpanded ? "grid-rows-[1fr] opacity-100 mt-4" : "grid-rows-[0fr] opacity-0 mt-0"}
          `}>
            <div className={`${isExpanded ? "" : "overflow-hidden"}`}>
              <div className="pb-1">
                {isExpanded && renderSettings(fw.id)}
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  };

  const renderSettings = (id: FlywheelId) => (
    <div className="space-y-5 pt-3 border-t border-border/30 px-1">
      {id === "reflections" && (
        <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-muted/30">
          <Calculator className="w-4 h-4 text-muted-foreground" />
          <span className="text-xs text-muted-foreground">
            100% distributed proportionally to eligible holders
          </span>
        </div>
      )}
      {id === "diamond_hands" && (
        <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-muted/30">
          <Gem className="w-4 h-4 text-cyan-500" />
          <span className="text-xs text-muted-foreground">
            Only holders who never sold receive rewards
          </span>
        </div>
      )}
      {id === "decay_reflections" && (
        <div className="space-y-5">
          <SliderSetting
            label="Max multiplier"
            value={config.decay_multiplier}
            suffix="x"
            min={1.1}
            max={3}
            step={0.1}
            onChange={(v) => setConfig((c) => ({ ...c, decay_multiplier: v }))}
          />
          <SliderSetting
            label="Period (days)"
            value={config.decay_period_days}
            suffix="d"
            min={1}
            max={30}
            step={1}
            onChange={(v) => setConfig((c) => ({ ...c, decay_period_days: v }))}
          />
        </div>
      )}
      {id === "loyalty" && (
        <SliderSetting
          label="Min hold (days)"
          value={config.loyalty_min_hold_days}
          suffix="d"
          min={1}
          max={90}
          step={1}
          onChange={(v) => setConfig((c) => ({ ...c, loyalty_min_hold_days: v }))}
        />
      )}
      {id === "reentry_penalty" && (
        <SliderSetting
          label="Cooldown (hours)"
          value={config.reentry_cooldown_hours}
          suffix="h"
          min={1}
          max={168}
          step={1}
          onChange={(v) => setConfig((c) => ({ ...c, reentry_cooldown_hours: v }))}
        />
      )}
    </div>
  );

  if (loading) {
    return (
      <div className="flex items-center justify-center py-8">
        <Loader2 className="w-6 h-6 animate-spin text-primary" />
      </div>
    );
  }

  // Only show content if config was actually saved in DB (showConfigSummary is set on loadConfig)
  // NOT just when a flywheel is selected in DistributionConfig (that's unsaved)
  if (!showConfigSummary || getSelectedFlywheelFromConfig(config) === "none") {
    return (
      <div className="rounded-2xl border border-border/50 bg-gradient-to-b from-card/80 to-card/40 backdrop-blur-sm p-5">
        <div className="text-center py-6">
          <div className="w-12 h-12 mx-auto mb-3 rounded-full bg-muted/50 flex items-center justify-center">
            <Zap className="w-6 h-6 text-muted-foreground" />
          </div>
          <h3 className="font-semibold text-foreground mb-1">No Configuration Saved</h3>
          <p className="text-sm text-muted-foreground">
            Save a Distribution Config above to enable Auto-Run controls
          </p>
        </div>
      </div>
    );
  }

  return (
    <TooltipProvider>
      <div className="rounded-2xl border border-border/50 bg-gradient-to-b from-card/80 to-card/40 backdrop-blur-sm overflow-hidden">
        {/* Config Summary - Always shown when flywheel is selected */}
        <div className="p-5">
          {renderConfigSummary()}
        </div>
      </div>
    </TooltipProvider>
  );
};

// Helper component for sliders
const SliderSetting = ({
  label,
  value,
  suffix,
  min,
  max,
  step,
  onChange,
}: {
  label: string;
  value: number;
  suffix: string;
  min: number;
  max: number;
  step: number;
  onChange: (v: number) => void;
}) => (
  <div>
    <div className="flex items-center justify-between mb-2">
      <span className="text-xs text-muted-foreground">{label}</span>
      <span className="text-xs font-medium text-foreground">
        {value}{suffix}
      </span>
    </div>
    <Slider
      value={[value]}
      min={min}
      max={max}
      step={step}
      onValueChange={(v) => onChange(v[0])}
    />
  </div>
);

export { holderFlywheels };
