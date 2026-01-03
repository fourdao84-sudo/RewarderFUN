import { useState, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { 
  Wallet, 
  Loader2, 
  ExternalLink, 
  RefreshCw,
  AlertTriangle,
  CheckCircle2,
  Coins,
  Gift
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "@/hooks/use-toast";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";

interface CreatorRewardsClaimProps {
  walletId: string;
  walletAddress: string;
  mintAddress: string;
  tokenSymbol: string;
  onClaimed?: (balance: number) => void;
}

const MIN_SOL_RESERVE = 0.005; // Keep 0.005 SOL for tx fees

export const CreatorRewardsClaim = ({
  walletId,
  walletAddress,
  mintAddress,
  tokenSymbol,
  onClaimed,
}: CreatorRewardsClaimProps) => {
  const [claiming, setClaiming] = useState(false);
  const [checkingBalance, setCheckingBalance] = useState(false);
  const [solBalance, setSolBalance] = useState<number | null>(null);
  const [lastCheck, setLastCheck] = useState<Date | null>(null);

  const hasSufficientSol = solBalance !== null && solBalance >= MIN_SOL_RESERVE;

  const checkBalance = async () => {
    setCheckingBalance(true);
    try {
      // Get wallet SOL balance
      const rpcRes = await fetch("https://api.mainnet-beta.solana.com", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          method: "getBalance",
          params: [walletAddress],
        }),
      });
      const rpcData = await rpcRes.json();
      const solBal = (rpcData.result?.value || 0) / 1e9;
      setSolBalance(solBal);
      setLastCheck(new Date());
    } catch (err) {
      console.error("Error checking balance:", err);
      toast({ title: "Error checking balance", variant: "destructive" });
    } finally {
      setCheckingBalance(false);
    }
  };

  const claimRewards = async () => {
    if (!hasSufficientSol) {
      toast({ 
        title: "Insufficient SOL", 
        description: `Need at least ${MIN_SOL_RESERVE} SOL for transaction fees`,
        variant: "destructive"
      });
      return;
    }

    setClaiming(true);
    try {
      const { data, error } = await supabase.functions.invoke("claim-creator-rewards", {
        body: { 
          wallet_id: walletId,
          pool: "pump",
          priorityFee: 0.0001,
        },
      });

      if (error) throw error;
      if (data?.error) throw new Error(data.error);

      if (data?.success === false && data?.message) {
        // No fees to collect
        toast({
          title: "No creator fees",
          description: data.message,
        });
      } else if (data?.success) {
        toast({
          title: "Creator rewards claimed!",
          description: (
            <a
              href={data.explorer}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center gap-1 text-primary hover:underline"
            >
              View on Solscan <ExternalLink className="w-3 h-3" />
            </a>
          ),
        });
        onClaimed?.(0);
        // Refresh balance after claim
        setTimeout(checkBalance, 2000);
      }
    } catch (err: any) {
      console.error("Claim error:", err);
      toast({
        title: "Claim failed",
        description: err.message || "Could not claim creator rewards",
        variant: "destructive",
      });
    } finally {
      setClaiming(false);
    }
  };

  useEffect(() => {
    checkBalance();
  }, [walletId]);

  return (
    <div className="rounded-xl border border-primary/20 bg-background/40 p-4">
      <div className="flex items-center justify-between mb-3">
        <h3 className="text-sm font-semibold text-foreground flex items-center gap-2">
          <Gift className="w-4 h-4 text-primary" />
          Creator Rewards
        </h3>
        <Button
          variant="ghost"
          size="sm"
          onClick={checkBalance}
          disabled={checkingBalance}
          className="h-6 text-xs"
        >
          <RefreshCw className={`w-3 h-3 mr-1 ${checkingBalance ? "animate-spin" : ""}`} />
          Check
        </Button>
      </div>

      {/* Balance Display */}
      <div className="p-3 rounded-lg bg-muted/30 border border-border mb-3">
        <div className="flex items-center justify-between">
          <div>
            <p className="text-[10px] text-muted-foreground uppercase">Wallet SOL Balance</p>
            <p className="text-xl font-bold text-foreground">
              {checkingBalance ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : solBalance !== null ? (
                `${solBalance.toFixed(4)} SOL`
              ) : (
                "-"
              )}
            </p>
          </div>
          <div className="text-right">
            {hasSufficientSol ? (
              <Badge className="bg-green-500/20 text-green-500 border-green-500/30">
                <CheckCircle2 className="w-3 h-3 mr-1" /> Ready
              </Badge>
            ) : (
              <Badge variant="outline" className="text-yellow-500 border-yellow-500/30">
                <AlertTriangle className="w-3 h-3 mr-1" /> Low SOL
              </Badge>
            )}
          </div>
        </div>
      </div>

      {/* Info */}
      <p className="text-[10px] text-muted-foreground mb-3">
        Claims creator fees from pump.fun. No minimum required - claim anytime!
      </p>

      {/* Claim Button */}
      <TooltipProvider>
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              className="w-full"
              onClick={claimRewards}
              disabled={claiming || !hasSufficientSol}
            >
              {claiming ? (
                <>
                  <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                  Claiming...
                </>
              ) : (
                <>
                  <Coins className="w-4 h-4 mr-2" />
                  Claim Creator Rewards
                </>
              )}
            </Button>
          </TooltipTrigger>
          <TooltipContent>
            {!hasSufficientSol
              ? `Need ${MIN_SOL_RESERVE} SOL for fees`
              : "Claim your creator rewards from pump.fun"
            }
          </TooltipContent>
        </Tooltip>
      </TooltipProvider>

      {lastCheck && (
        <p className="text-[10px] text-muted-foreground text-center mt-2">
          Last checked: {lastCheck.toLocaleTimeString()}
        </p>
      )}
    </div>
  );
};
