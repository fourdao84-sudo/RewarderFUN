import { useState, useEffect, useCallback } from "react";
import { AlertTriangle, CheckCircle2, Info, Loader2, HelpCircle, RefreshCw, Calculator } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { supabase } from "@/integrations/supabase/client";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import { Button } from "@/components/ui/button";

interface MinimumBalanceCheckProps {
  walletAddress: string;
  eligibleHolders: Array<{ wallet: string; [key: string]: any }>;
  rewardAmount: number;
  rewardTokenSymbol: string;
  rewardTokenMint?: string;
  isNativeSOL: boolean;
  /** Optional: the scanned token mint (for zero-ATA cost) */
  scannedTokenMint?: string;
}

interface ATAStatus {
  total: number;
  existingCount: number;
  missingCount: number;
  ataCostSol: number;
  missingAddresses: string[];
  loading: boolean;
  checked: boolean; // Whether we've done a real check
  error?: string;
}

// Cost constants - STANDARDIZED across site
const ATA_COST_SOL = 0.002; // 0.002 SOL per ATA
const TX_FEE_BUFFER_SOL = 0.005; // 0.005 SOL for fees (excluding ATAs)
const MIN_DISTRIBUTION_SOL = 0.05; // 0.05 SOL minimum distribution
const SWAP_SLIPPAGE_BUFFER = 0.02; // 2%

export const MinimumBalanceCheck = ({
  walletAddress,
  eligibleHolders,
  rewardAmount,
  rewardTokenSymbol,
  rewardTokenMint,
  isNativeSOL: isNativeSOLProp,
  scannedTokenMint,
}: MinimumBalanceCheckProps) => {
  // Consider it as zero-ATA if it's SOL OR if it's the scanned token itself
  const isNativeSOL = isNativeSOLProp || (scannedTokenMint && rewardTokenMint === scannedTokenMint);
  const [balance, setBalance] = useState<number | null>(null);
  const [loadingBalance, setLoadingBalance] = useState(true);
  const [lastCheckedMint, setLastCheckedMint] = useState<string | undefined>(undefined);
  const [ataStatus, setAtaStatus] = useState<ATAStatus>(() => {
    // Start with estimate (30%)
    const estimatedMissing = Math.ceil(eligibleHolders.length * 0.3);
    return {
      total: eligibleHolders.length,
      existingCount: eligibleHolders.length - estimatedMissing,
      missingCount: estimatedMissing,
      ataCostSol: estimatedMissing * ATA_COST_SOL,
      missingAddresses: [],
      loading: false,
      checked: false,
    };
  });
  const [showEducation, setShowEducation] = useState(false);

  const eligibleHoldersCount = eligibleHolders.length;
  const recipientAddresses = eligibleHolders.map(h => h.wallet);

  // Reset ATA status when reward token changes
  useEffect(() => {
    if (rewardTokenMint !== lastCheckedMint) {
      // Token changed - reset to estimate
      const estimatedMissing = isNativeSOL ? 0 : Math.ceil(eligibleHoldersCount * 0.3);
      setAtaStatus({
        total: eligibleHoldersCount,
        existingCount: eligibleHoldersCount - estimatedMissing,
        missingCount: estimatedMissing,
        ataCostSol: estimatedMissing * ATA_COST_SOL,
        missingAddresses: [],
        loading: false,
        checked: false,
      });
      setLastCheckedMint(undefined); // Clear last checked mint
    }
  }, [rewardTokenMint, lastCheckedMint, eligibleHoldersCount, isNativeSOL]);

  // Update estimate when holders change (but only if not already checked for current token)
  useEffect(() => {
    if (!ataStatus.checked && !isNativeSOL) {
      const estimatedMissing = Math.ceil(eligibleHoldersCount * 0.3);
      setAtaStatus({
        total: eligibleHoldersCount,
        existingCount: eligibleHoldersCount - estimatedMissing,
        missingCount: estimatedMissing,
        ataCostSol: estimatedMissing * ATA_COST_SOL,
        missingAddresses: [],
        loading: false,
        checked: false,
      });
    }
  }, [eligibleHoldersCount, isNativeSOL, ataStatus.checked]);

  // Fetch wallet balance
  const fetchBalance = useCallback(async () => {
    if (!walletAddress) return;
    setLoadingBalance(true);
    try {
      const { data, error } = await supabase.functions.invoke("get-wallet-balance", {
        body: { wallet_address: walletAddress, network: "mainnet-beta" },
      });
      if (!error && data?.balance !== undefined) {
        setBalance(data.balance);
      }
    } catch (e) {
      console.error("Failed to fetch balance:", e);
    }
    setLoadingBalance(false);
  }, [walletAddress]);

  // On-demand ATA check (NOT automatic)
  const checkATAStatus = useCallback(async () => {
    if (isNativeSOL || !rewardTokenMint || recipientAddresses.length === 0) {
      setAtaStatus({
        total: recipientAddresses.length,
        existingCount: recipientAddresses.length,
        missingCount: 0,
        ataCostSol: 0,
        missingAddresses: [],
        loading: false,
        checked: true,
      });
      return;
    }

    setAtaStatus(prev => ({ ...prev, loading: true, error: undefined }));
    
    try {
      const { data, error } = await supabase.functions.invoke("check-ata-status", {
        body: { 
          recipients: recipientAddresses, 
          token_mint: rewardTokenMint 
        },
      });

      if (error) throw new Error(error.message);

      setAtaStatus({
        total: data.total,
        existingCount: data.existing_ata_count,
        missingCount: data.missing_ata_count,
        ataCostSol: data.ata_creation_cost_sol,
        missingAddresses: data.missing_ata_addresses || [],
        loading: false,
        checked: true,
      });
      setLastCheckedMint(rewardTokenMint); // Mark this mint as checked
    } catch (e: any) {
      console.error("ATA check failed:", e);
      // Keep estimate but mark error
      const estimatedMissing = Math.ceil(recipientAddresses.length * 0.3);
      setAtaStatus({
        total: recipientAddresses.length,
        existingCount: recipientAddresses.length - estimatedMissing,
        missingCount: estimatedMissing,
        ataCostSol: estimatedMissing * ATA_COST_SOL,
        missingAddresses: [],
        loading: false,
        checked: false,
        error: "Check failed, using estimate",
      });
    }
  }, [isNativeSOL, rewardTokenMint, recipientAddresses]);

  useEffect(() => {
    fetchBalance();
  }, [fetchBalance]);

  // Calculate minimum SOL required - both first and future distributions
  const calculateMinimumRequired = () => {
    if (isNativeSOL) {
      const feeBuffer = Math.max(0.001, eligibleHoldersCount * 0.00001);
      const total = rewardAmount + feeBuffer;
      return {
        distribution: rewardAmount,
        ataCreation: 0,
        ataCount: 0,
        ataExisting: eligibleHoldersCount,
        fees: feeBuffer,
        total: total,
        futureTotal: total, // Same for SOL - no ATA costs
        note: "Direct SOL transfers - no ATA needed",
        isEstimate: false,
      };
    } else {
      const ataCostSOL = ataStatus.ataCostSol;
      const swapAmount = rewardAmount * (1 + SWAP_SLIPPAGE_BUFFER);
      
      const ataTxCount = Math.ceil(ataStatus.missingCount / 4);
      const splTxCount = Math.ceil(eligibleHoldersCount / 10);
      const txFees = Math.max(TX_FEE_BUFFER_SOL, (ataTxCount + splTxCount) * 0.000005);
      
      // First distribution: includes ATA creation costs
      const firstTotal = swapAmount + ataCostSOL + txFees;
      
      // Future distributions: ATAs already created, only minimal new holders (~5%)
      const futureNewHolders = Math.ceil(eligibleHoldersCount * 0.05);
      const futureAtaCost = futureNewHolders * ATA_COST_SOL;
      const futureAtaTxCount = Math.ceil(futureNewHolders / 4);
      const futureTxFees = Math.max(TX_FEE_BUFFER_SOL, (futureAtaTxCount + splTxCount) * 0.000005);
      const futureTotal = swapAmount + futureAtaCost + futureTxFees;
      
      return {
        distribution: swapAmount,
        ataCreation: ataCostSOL,
        ataCount: ataStatus.missingCount,
        ataExisting: ataStatus.existingCount,
        fees: txFees,
        total: firstTotal,
        futureTotal: futureTotal,
        futureAtaCount: futureNewHolders,
        futureAtaCost: futureAtaCost,
        note: ataStatus.checked ? `${ataStatus.existingCount} holders already have ATA` : "Estimated ~30% new ATAs",
        isEstimate: !ataStatus.checked,
      };
    }
  };

  const costs = calculateMinimumRequired();
  const hasEnoughBalance = balance !== null && balance >= costs.total;
  const shortfall = balance !== null ? Math.max(0, costs.total - balance) : 0;
  // Show token changed warning if: already did an ATA check AND token changed
  const tokenChanged = !isNativeSOL && ataStatus.checked && rewardTokenMint !== lastCheckedMint;

  if (loadingBalance) {
    return (
      <div className="flex items-center gap-2 p-3 rounded-lg bg-muted/30 border border-border">
        <Loader2 className="w-4 h-4 animate-spin text-muted-foreground" />
        <span className="text-sm text-muted-foreground">Checking wallet balance...</span>
      </div>
    );
  }

  return (
    <TooltipProvider>
      <div className={`p-4 rounded-lg border ${
        !isNativeSOL && !ataStatus.checked
          ? "bg-blue-500/10 border-blue-500/30"
          : hasEnoughBalance 
            ? "bg-green-500/10 border-green-500/30" 
            : "bg-amber-500/10 border-amber-500/30"
      }`}>
        <div className="flex items-start gap-3">
          <div className={`p-2 rounded-lg ${
            !isNativeSOL && !ataStatus.checked
              ? "bg-blue-500/20"
              : hasEnoughBalance 
                ? "bg-green-500/20" 
                : "bg-amber-500/20"
          }`}>
            {!isNativeSOL && !ataStatus.checked ? (
              <Calculator className="w-5 h-5 text-blue-400" />
            ) : hasEnoughBalance ? (
              <CheckCircle2 className="w-5 h-5 text-green-500" />
            ) : (
              <AlertTriangle className="w-5 h-5 text-amber-500" />
            )}
          </div>
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2 mb-2">
              <h4 className={`font-semibold text-sm ${
                !isNativeSOL && !ataStatus.checked 
                  ? "text-blue-400" 
                  : hasEnoughBalance 
                    ? "text-green-500" 
                    : "text-amber-500"
              }`}>
                {!isNativeSOL && !ataStatus.checked 
                  ? "Calculate Costs" 
                  : hasEnoughBalance 
                    ? "Balance OK" 
                    : "Insufficient Balance"
                }
              </h4>
              {/* Only show tooltip when we have real data */}
              {(isNativeSOL || ataStatus.checked) && (
                <Tooltip>
                  <TooltipTrigger>
                    <Info className="w-3.5 h-3.5 text-muted-foreground" />
                  </TooltipTrigger>
                  <TooltipContent className="max-w-[300px] p-3">
                    <p className="text-xs font-semibold mb-2">Cost Breakdown:</p>
                    <div className="space-y-1 text-xs">
                      <div className="flex justify-between">
                        <span>Distribution {!isNativeSOL && "(+2% slippage)"}:</span>
                        <span>{costs.distribution.toFixed(4)} SOL</span>
                      </div>
                      {!isNativeSOL && (
                        <div className="flex justify-between">
                          <span>ATA Creation ({costs.ataCount} new):</span>
                          <span>{costs.ataCreation.toFixed(4)} SOL</span>
                        </div>
                      )}
                      <div className="flex justify-between">
                        <span>Tx fees:</span>
                        <span>{costs.fees.toFixed(4)} SOL</span>
                      </div>
                      <div className="flex justify-between font-semibold border-t border-border pt-1 mt-1">
                        <span>Total Required:</span>
                        <span>{costs.total.toFixed(4)} SOL</span>
                      </div>
                      {costs.note && (
                        <p className="text-[10px] text-muted-foreground mt-1 italic">{costs.note}</p>
                      )}
                    </div>
                  </TooltipContent>
                </Tooltip>
              )}
            </div>

            {/* Balance Summary with clear comparison */}
            <div className="space-y-2 text-xs">
              {/* Balance vs Required - Always visible */}
              <div className="p-3 rounded-lg bg-muted/30 border border-border">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-muted-foreground">Your Wallet:</span>
                  <div className="flex items-center gap-2">
                    <span className="font-mono font-bold text-lg">{balance?.toFixed(4) ?? "—"} SOL</span>
                    <Button
                      variant="ghost"
                      size="sm"
                      className="h-6 w-6 p-0"
                      onClick={fetchBalance}
                    >
                      <RefreshCw className={`w-3 h-3 ${loadingBalance ? 'animate-spin' : ''}`} />
                    </Button>
                  </div>
                </div>
                
                {/* Show cost breakdown only if: SOL (always) OR SPL with checked ATA */}
                {(isNativeSOL || ataStatus.checked) && (
                  <div className="space-y-2 pt-2 border-t border-border/50">
                    {/* Cost breakdown */}
                    <div className="space-y-1">
                      <div className="flex justify-between text-[10px]">
                        <span className="text-muted-foreground">Distribution amount:</span>
                        <span>{costs.distribution.toFixed(4)} SOL</span>
                      </div>
                      {!isNativeSOL && (
                        <div className="flex justify-between text-[10px]">
                          <span className="text-muted-foreground">ATA creation ({costs.ataCount} × 0.002):</span>
                          <span>{costs.ataCreation.toFixed(4)} SOL</span>
                        </div>
                      )}
                      <div className="flex justify-between text-[10px]">
                        <span className="text-muted-foreground">Transaction fees:</span>
                        <span>{costs.fees.toFixed(4)} SOL</span>
                      </div>
                    </div>
                    
                    {/* Total Required */}
                    <div className="flex justify-between pt-1 border-t border-border/50">
                      <span className="font-semibold">Total Required:</span>
                      <span className={`font-mono font-bold ${hasEnoughBalance ? "text-green-500" : "text-amber-500"}`}>
                        {costs.total.toFixed(4)} SOL
                      </span>
                    </div>
                    
                    {/* Shortfall warning */}
                    {!hasEnoughBalance && shortfall > 0 && (
                      <div className="p-2 rounded bg-red-500/10 border border-red-500/20 mt-2">
                        <p className="text-red-400 font-semibold flex items-center gap-1">
                          <AlertTriangle className="w-3 h-3" />
                          <span>Deposit at least {shortfall.toFixed(4)} SOL more</span>
                        </p>
                      </div>
                    )}
                    
                    {/* Future distributions info */}
                    {!isNativeSOL && hasEnoughBalance && (
                      <div className="p-2 rounded bg-green-500/10 border border-green-500/20 mt-1">
                        <div className="flex justify-between text-[10px]">
                          <span className="text-green-400">Future distributions:</span>
                          <span className="font-mono text-green-400">~{costs.futureTotal.toFixed(4)} SOL</span>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
              
              {/* For SPL tokens without ATA check - show prompt */}
              {!isNativeSOL && !ataStatus.checked && (
                <div className="p-2 rounded bg-blue-500/10 border border-blue-500/20">
                  <p className="text-[10px] text-blue-400 flex items-center gap-1">
                    <Calculator className="w-3 h-3" />
                    <span>Calculate exact costs to see minimum required for {rewardTokenSymbol} distribution.</span>
                  </p>
                </div>
              )}
            </div>

            {/* Cost breakdown badges - only show when we have real data */}
            {(isNativeSOL || ataStatus.checked) && (
              <div className="mt-2 flex flex-wrap gap-1.5">
                <Badge variant="outline" className="text-[10px] bg-background/50">
                  {rewardAmount} SOL {isNativeSOL ? "→ direct" : `→ ${rewardTokenSymbol}`}
                </Badge>
                {!isNativeSOL && (
                  <Badge variant="outline" className="text-[10px] bg-background/50">
                    {costs.ataExisting} ✓ / {costs.ataCount} new ATA
                  </Badge>
                )}
                <Badge variant="outline" className="text-[10px] bg-background/50">
                  {eligibleHoldersCount} recipients
                </Badge>
              </div>
            )}

            {/* Calculate Exact Cost Button - Only for SPL tokens */}
            {!isNativeSOL && !ataStatus.checked && (
              <Button
                variant="outline"
                size="sm"
                className="mt-3 h-7 text-xs gap-1.5"
                onClick={checkATAStatus}
                disabled={ataStatus.loading}
              >
                {ataStatus.loading ? (
                  <>
                    <Loader2 className="w-3 h-3 animate-spin" />
                    Checking ATAs...
                  </>
                ) : (
                  <>
                    <Calculator className="w-3 h-3" />
                    Calculate Exact Cost
                  </>
                )}
              </Button>
            )}

            {/* Show exact result after check */}
            {!isNativeSOL && ataStatus.checked && (
              <div className="mt-2 p-2 rounded bg-green-500/10 border border-green-500/20">
                <p className="text-[10px] text-green-400 flex items-center gap-1">
                  <CheckCircle2 className="w-3 h-3" />
                  <strong>Exact cost verified:</strong> {ataStatus.existingCount} existing ATAs, {ataStatus.missingCount} to create
                </p>
              </div>
            )}

            {/* ATA Education Section - Only for SPL tokens */}
            {!isNativeSOL && (
              <Collapsible open={showEducation} onOpenChange={setShowEducation}>
                <CollapsibleTrigger asChild>
                  <button className="flex items-center gap-1 mt-3 text-[11px] text-primary hover:text-primary/80 transition-colors">
                    <HelpCircle className="w-3 h-3" />
                    <span>What is an ATA? Why is there a cost?</span>
                  </button>
                </CollapsibleTrigger>
                <CollapsibleContent>
                  <div className="mt-2 p-3 rounded-lg bg-muted/50 border border-border space-y-2">
                    <div className="flex items-start gap-2">
                      <span className="text-lg">💡</span>
                      <div className="text-xs space-y-1.5">
                        <p className="font-semibold text-foreground">Associated Token Account (ATA)</p>
                        <p className="text-muted-foreground">
                          On Solana, to receive <strong>SPL tokens</strong> (different from native SOL), 
                          each wallet must have a <strong>dedicated account</strong> for that specific token.
                        </p>
                        <div className="flex items-center gap-2 p-2 rounded bg-amber-500/10 border border-amber-500/20">
                          <span>💰</span>
                          <span className="text-amber-300">
                            <strong>Cost:</strong> ~0.002 SOL per ATA (rent exemption)
                          </span>
                        </div>
                        <div className="flex items-center gap-2 p-2 rounded bg-green-500/10 border border-green-500/20">
                          <span>✅</span>
                          <span className="text-green-300">
                            <strong>One-time:</strong> ATA is created ONCE. Subsequent distributions are free!
                          </span>
                        </div>
                        <div className="flex items-center gap-2 p-2 rounded bg-blue-500/10 border border-blue-500/20">
                          <span>🔄</span>
                          <span className="text-blue-300">
                            <strong>SPL only:</strong> Native SOL distributions do NOT require ATA.
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>
                </CollapsibleContent>
              </Collapsible>
            )}

            {/* ATA check error warning */}
            {ataStatus.error && (
              <p className="text-[10px] text-amber-400 mt-2">
                ⚠️ {ataStatus.error}
              </p>
            )}

            {/* Insufficient balance warning */}
            {!hasEnoughBalance && (
              <div className="mt-3 p-2 rounded bg-amber-500/10 border border-amber-500/20">
                <p className="text-xs text-amber-400">
                  <strong>Deposit at least {shortfall.toFixed(4)} SOL</strong> to the wallet to proceed.
                </p>
                <p className="text-[10px] text-muted-foreground mt-1">
                  Distribution blocked until minimum balance is met.
                </p>
              </div>
            )}
          </div>
        </div>
      </div>
    </TooltipProvider>
  );
};

// Extended hook with ATA status - uses estimates by default
export interface UseMinimumBalanceCheckResult {
  balance: number | null;
  loading: boolean;
  minimumRequired: number;
  hasEnoughBalance: boolean;
  shortfall: number;
  refresh: () => void;
}

export const useMinimumBalanceCheck = (
  walletAddress: string,
  eligibleHolders: Array<{ wallet: string }>,
  rewardAmount: number,
  rewardTokenMint: string | undefined,
  isNativeSOLProp: boolean,
  scannedTokenMint?: string
): UseMinimumBalanceCheckResult => {
  // Consider it as zero-ATA if it's SOL OR if it's the scanned token itself
  const isNativeSOL = isNativeSOLProp || (scannedTokenMint && rewardTokenMint === scannedTokenMint);
  const [balance, setBalance] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);

  const fetchBalance = useCallback(async () => {
    if (!walletAddress) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const { data, error } = await supabase.functions.invoke("get-wallet-balance", {
        body: { wallet_address: walletAddress, network: "mainnet-beta" },
      });
      if (!error && data?.balance !== undefined) {
        setBalance(data.balance);
      }
    } catch (e) {
      console.error("Failed to fetch balance:", e);
    }
    setLoading(false);
  }, [walletAddress]);

  const refresh = useCallback(() => {
    fetchBalance();
  }, [fetchBalance]);

  useEffect(() => {
    fetchBalance();
  }, [fetchBalance]);

  // Use estimates for minimum required (no automatic ATA check)
  const calculateMinimumRequired = () => {
    const holdersCount = eligibleHolders.length;
    
    if (isNativeSOL) {
      const feeBuffer = Math.max(0.001, holdersCount * 0.00001);
      return rewardAmount + feeBuffer;
    } else {
      // 30% estimated new ATAs
      const estimatedATAsNeeded = Math.ceil(holdersCount * 0.3);
      const ataCostSOL = estimatedATAsNeeded * ATA_COST_SOL;
      const swapAmount = rewardAmount * 1.02;
      const ataTxCount = Math.ceil(estimatedATAsNeeded / 4);
      const splTxCount = Math.ceil(holdersCount / 10);
      const txFees = Math.max(TX_FEE_BUFFER_SOL, (ataTxCount + splTxCount) * 0.000005);
      return swapAmount + ataCostSOL + txFees;
    }
  };

  const minimumRequired = calculateMinimumRequired();
  const hasEnoughBalance = balance !== null && balance >= minimumRequired;

  return {
    balance,
    loading,
    minimumRequired,
    hasEnoughBalance,
    shortfall: balance !== null ? Math.max(0, minimumRequired - balance) : 0,
    refresh,
  };
};
