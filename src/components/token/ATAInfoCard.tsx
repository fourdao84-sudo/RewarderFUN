import { useState, useEffect, useCallback } from "react";
import { 
  Info, 
  Calculator, 
  Loader2, 
  CheckCircle2, 
  AlertTriangle,
  X,
  Coins
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { supabase } from "@/integrations/supabase/client";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";

interface ATAInfoCardProps {
  walletAddress: string;
  rewardTokenSymbol: string;
  rewardTokenMint: string;
  eligibleHoldersCount: number;
  recipientAddresses: string[];
  isNativeSOL: boolean;
  rewardAmount: number;
  /** Optional: the scanned token mint (for zero-ATA cost) */
  scannedTokenMint?: string;
}

interface ATAStatus {
  total: number;
  existingCount: number;
  missingCount: number;
  ataCostSol: number;
  loading: boolean;
  checked: boolean;
  error?: string;
}

const ATA_COST_SOL = 0.002; // 0.002 SOL per ATA
const TX_FEE_BUFFER_SOL = 0.005; // 0.005 SOL for fees
const SWAP_SLIPPAGE_BUFFER = 0.02;

const DISCLAIMER_STORAGE_KEY = "ata_disclaimer_shown";

export const ATAInfoCard = ({
  walletAddress,
  rewardTokenSymbol,
  rewardTokenMint,
  eligibleHoldersCount,
  recipientAddresses,
  isNativeSOL: isNativeSOLProp,
  rewardAmount,
  scannedTokenMint,
}: ATAInfoCardProps) => {
  // Consider it as zero-ATA if it's SOL OR if it's the scanned token itself
  const isZeroATA = isNativeSOLProp || (scannedTokenMint && rewardTokenMint === scannedTokenMint);
  const [showDisclaimer, setShowDisclaimer] = useState(false);
  const [lastCheckedMint, setLastCheckedMint] = useState<string | undefined>();
  const [ataStatus, setAtaStatus] = useState<ATAStatus>({
    total: eligibleHoldersCount,
    existingCount: 0,
    missingCount: 0,
    ataCostSol: 0,
    loading: false,
    checked: false,
  });

  // Check if disclaimer was already shown
  useEffect(() => {
    if (!isZeroATA) {
      const disclaimerShown = localStorage.getItem(DISCLAIMER_STORAGE_KEY);
      if (!disclaimerShown) {
        setShowDisclaimer(true);
      }
    }
  }, [isZeroATA]);

  // Reset when token changes
  useEffect(() => {
    if (rewardTokenMint !== lastCheckedMint) {
      setAtaStatus({
        total: eligibleHoldersCount,
        existingCount: 0,
        missingCount: 0,
        ataCostSol: 0,
        loading: false,
        checked: false,
      });
      setLastCheckedMint(undefined);
    }
  }, [rewardTokenMint, lastCheckedMint, eligibleHoldersCount]);

  const handleDisclaimerClose = () => {
    localStorage.setItem(DISCLAIMER_STORAGE_KEY, "true");
    setShowDisclaimer(false);
  };

  const checkATAStatus = useCallback(async () => {
    if (isZeroATA || !rewardTokenMint || recipientAddresses.length === 0) {
      setAtaStatus({
        total: recipientAddresses.length,
        existingCount: recipientAddresses.length,
        missingCount: 0,
        ataCostSol: 0,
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
        loading: false,
        checked: true,
      });
      setLastCheckedMint(rewardTokenMint);
    } catch (e: any) {
      console.error("ATA check failed:", e);
      setAtaStatus(prev => ({
        ...prev,
        loading: false,
        checked: false,
        error: "Check failed, try again",
      }));
    }
  }, [isZeroATA, rewardTokenMint, recipientAddresses]);

  // Calculate costs
  const calculateCosts = () => {
    if (isZeroATA) {
      const feeBuffer = Math.max(0.001, eligibleHoldersCount * 0.00001);
      const total = rewardAmount + feeBuffer;
      return { firstTotal: total, futureTotal: total };
    }

    const swapAmount = rewardAmount * (1 + SWAP_SLIPPAGE_BUFFER);
    const ataTxCount = Math.ceil(ataStatus.missingCount / 4);
    const splTxCount = Math.ceil(eligibleHoldersCount / 10);
    const txFees = Math.max(TX_FEE_BUFFER_SOL, (ataTxCount + splTxCount) * 0.000005);
    
    const firstTotal = swapAmount + ataStatus.ataCostSol + txFees;
    
    // Future: ~5% new holders
    const futureNewHolders = Math.ceil(eligibleHoldersCount * 0.05);
    const futureAtaCost = futureNewHolders * ATA_COST_SOL;
    const futureAtaTxCount = Math.ceil(futureNewHolders / 4);
    const futureTxFees = Math.max(TX_FEE_BUFFER_SOL, (futureAtaTxCount + splTxCount) * 0.000005);
    const futureTotal = swapAmount + futureAtaCost + futureTxFees;

    return { firstTotal, futureTotal };
  };

  const costs = calculateCosts();

  // Don't show for zero-ATA tokens (SOL or self token)
  if (isZeroATA) return null;

  return (
    <TooltipProvider>
      {/* Disclaimer Dialog */}
      <Dialog open={showDisclaimer} onOpenChange={setShowDisclaimer}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Coins className="w-5 h-5 text-primary" />
              SPL Token Distribution
            </DialogTitle>
            <DialogDescription className="text-left">
              Important information about distributing SPL tokens on Solana
            </DialogDescription>
          </DialogHeader>
          
          <div className="space-y-4 py-2">
            <div className="p-3 rounded-lg bg-amber-500/10 border border-amber-500/20">
              <h4 className="font-semibold text-sm text-amber-400 mb-2">💰 Associated Token Accounts (ATA)</h4>
              <p className="text-xs text-muted-foreground">
                On Solana, each wallet needs a dedicated account to receive SPL tokens. 
                If recipients don't have an ATA for <strong>{rewardTokenSymbol}</strong>, 
                one must be created at <strong>~0.002 SOL</strong> per account.
              </p>
            </div>
            
            <div className="p-3 rounded-lg bg-green-500/10 border border-green-500/20">
              <h4 className="font-semibold text-sm text-green-400 mb-2">✅ One-Time Cost</h4>
              <p className="text-xs text-muted-foreground">
                ATAs only need to be created once. After the first distribution, 
                future distributions will be <strong>significantly cheaper</strong> 
                since most holders will already have their ATA.
              </p>
            </div>
            
            <div className="p-3 rounded-lg bg-blue-500/10 border border-blue-500/20">
              <h4 className="font-semibold text-sm text-blue-400 mb-2">🔄 Native SOL Alternative</h4>
              <p className="text-xs text-muted-foreground">
                If you want to avoid ATA costs entirely, you can distribute 
                <strong> native SOL</strong> which doesn't require token accounts.
              </p>
            </div>
          </div>
          
          <Button onClick={handleDisclaimerClose} className="w-full">
            Got it, continue
          </Button>
        </DialogContent>
      </Dialog>

      {/* ATA Info Card */}
      <div className="rounded-xl border border-border bg-card/50 backdrop-blur-sm p-4 space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="p-1.5 rounded-lg bg-primary/10">
              <Coins className="w-4 h-4 text-primary" />
            </div>
            <h3 className="font-semibold text-sm">ATA Cost Estimation</h3>
            <Tooltip>
              <TooltipTrigger>
                <Info className="w-3.5 h-3.5 text-muted-foreground" />
              </TooltipTrigger>
              <TooltipContent className="max-w-[250px]">
                <p className="text-xs">
                  Associated Token Accounts are required for SPL token transfers. 
                  Calculate exact costs before distributing.
                </p>
              </TooltipContent>
            </Tooltip>
          </div>
          <Badge variant="outline" className="text-[10px]">
            {rewardTokenSymbol}
          </Badge>
        </div>

        {/* Not checked yet */}
        {!ataStatus.checked && (
          <div className="p-3 rounded-lg bg-blue-500/10 border border-blue-500/20">
            <p className="text-xs text-blue-400 mb-3">
              Calculate exact ATA costs for {eligibleHoldersCount} recipients to see distribution costs.
            </p>
            <Button
              variant="outline"
              size="sm"
              className="w-full h-8 text-xs gap-1.5"
              onClick={checkATAStatus}
              disabled={ataStatus.loading || eligibleHoldersCount === 0}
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
            {ataStatus.error && (
              <p className="text-[10px] text-amber-400 mt-2">⚠️ {ataStatus.error}</p>
            )}
          </div>
        )}

        {/* Checked - show costs */}
        {ataStatus.checked && (
          <div className="space-y-2">
            {/* ATA Summary */}
            <div className="flex items-center justify-between text-xs">
              <span className="text-muted-foreground">ATA Status:</span>
              <span className="font-mono">
                <span className="text-green-400">{ataStatus.existingCount} ✓</span>
                {ataStatus.missingCount > 0 && (
                  <span className="text-amber-400 ml-2">{ataStatus.missingCount} new</span>
                )}
              </span>
            </div>

            {/* First Distribution */}
            <div className="p-2 rounded bg-amber-500/10 border border-amber-500/20">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-1.5">
                  <span className="text-[10px] font-semibold text-amber-400">1st Distribution:</span>
                  <Tooltip>
                    <TooltipTrigger>
                      <Info className="w-3 h-3 text-muted-foreground" />
                    </TooltipTrigger>
                    <TooltipContent className="max-w-[200px]">
                      <p className="text-[10px]">Includes ATA creation for {ataStatus.missingCount} holders.</p>
                    </TooltipContent>
                  </Tooltip>
                </div>
                <span className="font-mono font-semibold text-amber-400 text-xs">
                  {costs.firstTotal.toFixed(4)} SOL
                </span>
              </div>
            </div>

            {/* Future Distributions */}
            <div className="p-2 rounded bg-green-500/10 border border-green-500/20">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-1.5">
                  <span className="text-[10px] font-semibold text-green-400">Future Distributions:</span>
                  <Tooltip>
                    <TooltipTrigger>
                      <Info className="w-3 h-3 text-muted-foreground" />
                    </TooltipTrigger>
                    <TooltipContent className="max-w-[220px]">
                      <p className="text-[10px]">ATAs already created. Only ~5% new holders expected.</p>
                    </TooltipContent>
                  </Tooltip>
                </div>
                <span className="font-mono font-semibold text-green-400 text-xs">
                  ~{costs.futureTotal.toFixed(4)} SOL
                </span>
              </div>
            </div>

            {/* Recalculate button */}
            <Button
              variant="ghost"
              size="sm"
              className="w-full h-6 text-[10px] text-muted-foreground hover:text-foreground"
              onClick={checkATAStatus}
              disabled={ataStatus.loading}
            >
              {ataStatus.loading ? (
                <Loader2 className="w-3 h-3 animate-spin mr-1" />
              ) : null}
              Recalculate
            </Button>
          </div>
        )}
      </div>
    </TooltipProvider>
  );
};
