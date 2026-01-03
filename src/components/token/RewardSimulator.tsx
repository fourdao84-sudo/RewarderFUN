import { useState, useRef, useEffect } from "react";
import {
  Wallet,
  Coins,
  Send,
  Loader2,
  CheckCircle2,
  AlertCircle,
  Sparkles,
  Users,
  TrendingUp,
  Clock,
  RotateCcw,
  ExternalLink,
  AlertTriangle,
  Zap,
  Terminal,
  ChevronDown,
  ChevronUp,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import { Badge } from "@/components/ui/badge";
import { ScrollArea } from "@/components/ui/scroll-area";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "@/hooks/use-toast";
import type { FlywheelId } from "./FlywheelsDashboard";
import type { TokenOption } from "./DistributionConfig";
import { MinimumBalanceCheck, useMinimumBalanceCheck } from "./MinimumBalanceCheck";

interface EligibleHolder {
  wallet_address: string;
  percentage: number;
  days_held: number;
  reward_share: number;
}

interface TransactionResult {
  id: string;
  type: "send";
  status: "pending" | "running" | "success" | "failed";
  description: string;
  amount?: string;
  recipient?: string;
  tx_signature?: string;
  error?: string;
}

interface DebugLogEntry {
  step: number;
  timestamp: string;
  message: string;
  data?: Record<string, unknown>;
  level: "info" | "success" | "error" | "warning";
}

interface RewardSimulatorProps {
  tokenId: string;
  userId: string;
  walletId: string;
  walletAddress: string;
  activeFlywheel: FlywheelId;
  rewardToken: TokenOption;
  mintAddress: string;
  eligibleHolders: EligibleHolder[];
  onTransactionComplete?: () => void;
}

const flywheelLabels: Record<FlywheelId, { name: string; icon: typeof Coins; color: string }> = {
  reflections: { name: "Reflections", icon: Sparkles, color: "text-yellow-400" },
  diamond_hands: { name: "Diamond Hands", icon: Sparkles, color: "text-cyan-400" },
  decay_reflections: { name: "Decay Reflections", icon: TrendingUp, color: "text-orange-400" },
  loyalty: { name: "Loyalty", icon: Clock, color: "text-blue-400" },
  reentry_penalty: { name: "Re-Entry Penalty", icon: RotateCcw, color: "text-red-400" },
  none: { name: "None", icon: Coins, color: "text-muted-foreground" },
};

export const RewardSimulator = ({
  tokenId,
  userId,
  walletId,
  walletAddress,
  activeFlywheel,
  rewardToken,
  mintAddress,
  eligibleHolders,
  onTransactionComplete,
}: RewardSimulatorProps) => {
  const [amountToDistribute, setAmountToDistribute] = useState("0.5");
  const [executing, setExecuting] = useState(false);
  const [results, setResults] = useState<TransactionResult[]>([]);
  const [completed, setCompleted] = useState(false);
  const [insufficientBalance, setInsufficientBalance] = useState<{
    balance: number;
    needed: number;
    wallet_address: string;
  } | null>(null);
  const [debugLogs, setDebugLogs] = useState<DebugLogEntry[]>([]);
  const [showDebugConsole, setShowDebugConsole] = useState(true);

  const isNativeSOL = rewardToken.symbol === "SOL" || rewardToken.mint === "So11111111111111111111111111111111111111112";
  
  // Map eligibleHolders to the format expected by the hook
  const holdersForBalanceCheck = eligibleHolders.map(h => ({ wallet: h.wallet_address }));
  
  // Use balance check hook
  const { 
    hasEnoughBalance, 
    minimumRequired, 
    balance: walletBalance,
    loading: balanceLoading 
  } = useMinimumBalanceCheck(
    walletAddress,
    holdersForBalanceCheck,
    parseFloat(amountToDistribute) || 0,
    rewardToken.mint,
    isNativeSOL,
    mintAddress // scanned token mint
  );

  const totalEligible = eligibleHolders.length;
  const totalEligiblePercentage = eligibleHolders.reduce((sum, h) => sum + h.percentage, 0);

  const calculateRewardDistribution = (totalAmount: number) => {
    if (totalEligiblePercentage === 0) return [];
    
    return eligibleHolders.map((holder) => ({
      ...holder,
      reward_share: (holder.percentage / totalEligiblePercentage) * totalAmount,
      effective_percentage: (holder.percentage / totalEligiblePercentage) * 100,
    }));
  };

  const addDebugLog = (message: string, data?: Record<string, unknown>, level: DebugLogEntry["level"] = "info") => {
    setDebugLogs(prev => {
      const step = prev.length + 1;
      const newLog: DebugLogEntry = {
        step,
        timestamp: new Date().toISOString(),
        message,
        data,
        level
      };
      return [...prev, newLog];
    });
  };

  const executeRealTransfers = async () => {
    const amount = parseFloat(amountToDistribute);
    if (isNaN(amount) || amount <= 0) {
      toast({ title: "Invalid amount", description: "Enter a valid SOL amount", variant: "destructive" });
      return;
    }

    if (activeFlywheel === "none") {
      toast({ title: "No flywheel selected", description: "Please select a flywheel mode first", variant: "destructive" });
      return;
    }

    if (eligibleHolders.length === 0) {
      toast({ title: "No eligible holders", description: "Scan holders first to find eligible wallets", variant: "destructive" });
      return;
    }

    setExecuting(true);
    setCompleted(false);
    setInsufficientBalance(null);
    setResults([]);
    setDebugLogs([]);

    addDebugLog("🚀 Starting distribution...", { amount, rewardToken: rewardToken.symbol, holders: eligibleHolders.length });

    const distribution = calculateRewardDistribution(amount);
    const isSOL = rewardToken.symbol === "SOL" || rewardToken.mint === "So11111111111111111111111111111111111111112";

    // Generate stable session_id for recovery
    const stableSessionId = `dist-${walletId.slice(0, 8)}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    addDebugLog(`🔑 Session: ${stableSessionId.slice(0, 24)}...`);

    // Original recipients list
    const originalRecipients = distribution.map((h) => ({
      address: h.wallet_address,
      amount_lamports: Math.floor(h.reward_share * 1e9),
    }));

    // Track successful addresses (with valid signature)
    const successfulAddresses = new Set<string>();
    const allServerResults: any[] = [];
    let attempt = 0;
    const maxAttempts = 3;

    // Initialize UI results
    const initialResults: TransactionResult[] = distribution.map((holder, i) => ({
      id: `send-${i}`,
      type: "send" as const,
      status: "pending" as const,
      description: `Send ${holder.reward_share.toFixed(6)} SOL`,
      amount: `${holder.reward_share.toFixed(6)} SOL`,
      recipient: holder.wallet_address,
    }));
    setResults(initialResults);

    // Auto-retry loop - retry only those without signature
    while (attempt < maxAttempts) {
      // Compute pending = original recipients that don't have a signature yet
      const pendingRecipients = originalRecipients.filter(r => !successfulAddresses.has(r.address));
      
      if (pendingRecipients.length === 0) {
        addDebugLog(`✅ All ${eligibleHolders.length} recipients processed!`, {}, "success");
        break;
      }

      attempt++;
      addDebugLog(`📡 Attempt ${attempt}/${maxAttempts}: ${pendingRecipients.length} recipients...`);

      setResults((prev) => prev.map((r) => 
        pendingRecipients.some(p => p.address === r.recipient) 
          ? { ...r, status: "running" as const } 
          : r
      ));

      try {
        const startTime = Date.now();
        const { data, error } = await supabase.functions.invoke("execute-rewards", {
          body: {
            wallet_id: walletId,
            recipients: pendingRecipients,
            token_id: tokenId,
            flywheel_type: activeFlywheel,
            network: "mainnet-beta",
            reward_token_mint: isSOL ? undefined : rewardToken.mint,
            reward_token_symbol: rewardToken.symbol,
            reward_token_name: rewardToken.name,
            reward_token_logo: rewardToken.logo || null,
            session_id: stableSessionId, // Pass stable session_id
          },
        });
        const elapsed = Date.now() - startTime;

        addDebugLog("📥 Response received", { elapsed: `${elapsed}ms`, hasError: !!error, hasData: !!data });

        if (error) {
          const parseInvokeError = (message: string) => {
            const jsonStart = message.indexOf("{");
            if (jsonStart === -1) return { userMessage: message, payload: null as any };
            try {
              const payload = JSON.parse(message.slice(jsonStart));
              return { userMessage: payload?.error || message, payload };
            } catch {
              return { userMessage: message, payload: null as any };
            }
          };
          const parsed = parseInvokeError(error.message);

          // Check for timeout
          if (error.message?.includes('Failed to fetch') || error.message?.includes('Failed to send')) {
            addDebugLog(`⚠️ Timeout on attempt ${attempt} - fetching partial results...`, {}, "warning");
            await fetchPartialFromLogs(stableSessionId, successfulAddresses, allServerResults, addDebugLog);
          } else {
            addDebugLog("❌ Edge function error", { message: parsed.userMessage }, "error");
          }
          
          // Wait before retry
          if (attempt < maxAttempts) {
            addDebugLog(`🔄 Waiting 5s before retry...`);
            await new Promise(res => setTimeout(res, 5000));
          }
          continue;
        }
        
        if (data?.error) {
          addDebugLog("⚠️ Server error", { error: data.error, balance: data.balance, needed: data.needed }, "error");
          if (data.error === "Insufficient balance" || data.error?.includes("Insufficient")) {
            setInsufficientBalance({ balance: data.balance, needed: data.needed, wallet_address: data.wallet_address });
          }
          break; // Don't retry on business logic errors
        }
        
        if (data?.results) {
          // Process results - only count as success if has valid signature
          let batchSuccessCount = 0;
          let batchFailCount = 0;
          
          for (const r of data.results) {
            // Dedupe: skip if already in allServerResults
            const existing = allServerResults.find(ar => ar.recipient === r.recipient);
            if (existing) {
              // Update if this one has signature and existing doesn't
              if (r.signature && !existing.signature) {
                existing.signature = r.signature;
                existing.error = undefined;
                successfulAddresses.add(r.recipient);
                batchSuccessCount++;
              }
            } else {
              allServerResults.push(r);
              if (r.signature) {
                successfulAddresses.add(r.recipient);
                batchSuccessCount++;
              } else if (r.error) {
                batchFailCount++;
              }
            }
          }
          
          addDebugLog(`📊 Attempt ${attempt}: ✅ ${batchSuccessCount} ok, ❌ ${batchFailCount} failed/pending`);
        }

        // Check if all done
        const remainingCount = originalRecipients.filter(r => !successfulAddresses.has(r.address)).length;
        if (remainingCount === 0) {
          addDebugLog(`🎉 All recipients processed!`, {}, "success");
          break;
        }

        // Wait before next attempt
        if (attempt < maxAttempts && remainingCount > 0) {
          addDebugLog(`🔄 Retrying ${remainingCount} pending recipients in 3s...`);
          await new Promise(res => setTimeout(res, 3000));
        }

      } catch (err: any) {
        if (err.message?.includes('Failed to fetch') || err.message?.includes('Failed to send')) {
          addDebugLog(`⚠️ Connection timeout on attempt ${attempt}`, {}, "warning");
          await fetchPartialFromLogs(stableSessionId, successfulAddresses, allServerResults, addDebugLog);
          
          if (attempt < maxAttempts) {
            addDebugLog(`🔄 Waiting 5s before retry...`);
            await new Promise(res => setTimeout(res, 5000));
          }
        } else {
          addDebugLog("💥 Exception", { error: err.message }, "error");
          break;
        }
      }
    }

    // Update UI results with final server data
    setResults(prev => prev.map(r => {
      const serverResult = allServerResults.find(sr => sr.recipient === r.recipient);
      if (serverResult) {
        return {
          ...r,
          status: serverResult.signature ? "success" as const : "failed" as const,
          tx_signature: serverResult.signature,
          error: serverResult.error,
        };
      }
      return { ...r, status: "pending" as const };
    }));

    // Final summary - based on actual signatures
    const successCount = successfulAddresses.size;
    const totalEligible = eligibleHolders.length;
    const pendingCount = totalEligible - successCount;

    addDebugLog("📊 ========== FINAL SUMMARY ==========", {
      total: totalEligible,
      successful: successCount,
      pending: pendingCount,
      successRate: `${((successCount / totalEligible) * 100).toFixed(1)}%`,
      attempts: attempt,
    }, successCount === totalEligible ? "success" : "warning");

    if (pendingCount > 0 && successCount > 0) {
      addDebugLog(`⚠️ ${pendingCount} holders not processed. ${successCount} successful.`, {}, "warning");
    } else if (pendingCount === 0 && successCount > 0) {
      addDebugLog(`🎉 All ${successCount} holders received rewards!`, {}, "success");
    } else if (successCount === 0) {
      addDebugLog(`❌ Distribution failed. Check logs for details.`, {}, "error");
    }

    setCompleted(true);
    onTransactionComplete?.();
    setExecuting(false);

    toast({
      title: pendingCount === 0 ? "Distribution Complete" : "Distribution Partial",
      description: `${successCount}/${totalEligible} transfers successful`,
      variant: pendingCount > 0 ? "destructive" : "default",
    });
  };

  // Helper to fetch partial results from logs - improved for accurate recovery
  const fetchPartialFromLogs = async (
    sessionId: string | null,
    successfulAddresses: Set<string>,
    allResults: any[],
    log: (msg: string, data?: Record<string, unknown>, level?: DebugLogEntry["level"]) => void
  ) => {
    if (!sessionId) return;
    try {
      const { data: logsData } = await supabase
        .from("distribution_logs")
        .select("*")
        .eq("session_id", sessionId)
        .order("step", { ascending: true });

      if (!logsData || logsData.length === 0) {
        log("📜 No logs found for session");
        return;
      }

      const existingAddresses = new Set(allResults.map(r => r.recipient));

      // Check for timeout log (step 9999) - has the most accurate data
      const timeoutLog = logsData.find(l => l.step === 9999);
      if (timeoutLog?.data) {
        const d = timeoutLog.data as any;
        log(`📊 Server reported: ${d.successful || 0} ok, ${d.failed || 0} failed, ${d.pending || 0} pending`);
        
        // Use successful_results for accurate recipient tracking (new format)
        if (d.successful_results && Array.isArray(d.successful_results)) {
          for (const r of d.successful_results) {
            if (r.recipient && r.signature && !existingAddresses.has(r.recipient)) {
              allResults.push({
                recipient: r.recipient,
                signature: r.signature,
                amount_sol: r.amount_sol || 0,
                amount_tokens: r.amount_tokens || 0,
              });
              existingAddresses.add(r.recipient);
              successfulAddresses.add(r.recipient); // Track as successful
            }
          }
          log(`✅ Recovered ${d.successful_results.length} successful recipients from shutdown log`, {}, "success");
        }
        // Fallback to old format
        else if (d.results && Array.isArray(d.results)) {
          for (const r of d.results) {
            if (r.recipient && r.signature && !existingAddresses.has(r.recipient)) {
              allResults.push(r);
              existingAddresses.add(r.recipient);
              successfulAddresses.add(r.recipient); // Track as successful
            }
          }
        }
      }

      // Also count successful batches from step logs for verification
      const successBatches = logsData.filter(l => 
        l.message?.includes("SUCCESS") && 
        l.message?.includes("BATCH") &&
        (l.data as any)?.signature
      );
      
      if (successBatches.length > 0) {
        let totalFromBatchLogs = 0;
        for (const batch of successBatches) {
          totalFromBatchLogs += (batch.data as any)?.recipients_count || 0;
        }
        log(`📦 Verified: ${totalFromBatchLogs} recipients in ${successBatches.length} confirmed batches`);
      }
    } catch (e) {
      log(`📜 Could not fetch partial logs: ${(e as Error).message}`);
    }
  };

  const progressPercent = results.length > 0 
    ? (results.filter(r => r.status === "success" || r.status === "failed").length / results.length) * 100
    : 0;

  const flywheelConfig = flywheelLabels[activeFlywheel] || flywheelLabels.none;
  const Icon = flywheelConfig.icon;

  return (
    <div className="rounded-xl border border-border bg-card/50 backdrop-blur-sm overflow-hidden">
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-3 border-b border-border bg-card/80">
        <div className="flex items-center gap-2">
          <div className="p-1.5 rounded-lg bg-primary/10">
            <Send className="w-4 h-4 text-primary" />
          </div>
          <h3 className="font-semibold text-foreground">Manual Distribution</h3>
        </div>
        <div className="flex items-center gap-2">
          <Badge variant="outline" className="text-[10px] bg-primary/10 text-primary border-primary/30">
            {rewardToken.symbol}
          </Badge>
          <Badge variant="outline" className="text-[10px] bg-green-500/10 text-green-400 border-green-500/30">
            Mainnet
          </Badge>
        </div>
      </div>

      <div className="p-4 space-y-4">
        {/* Active Mode Display */}
        <div className="p-3 rounded-lg bg-muted/30 border border-border">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Icon className={`w-5 h-5 ${flywheelConfig.color}`} />
              <div>
                <p className="text-[10px] text-muted-foreground uppercase tracking-wide">Active Mode</p>
                <p className="text-sm font-semibold text-foreground">
                  {flywheelConfig.name}
                </p>
              </div>
            </div>
            <div className="text-right">
              <p className="text-[10px] text-muted-foreground uppercase tracking-wide">Eligible</p>
              <p className="text-sm font-bold text-primary">{totalEligible} holders</p>
            </div>
          </div>
          <div className="text-[10px] text-muted-foreground text-center mt-2 pt-2 border-t border-border/50">
            Min threshold: 0.05% of supply • 100% of amount distributed
          </div>
        </div>

        {/* Minimum Balance Check */}
        {walletAddress && eligibleHolders.length > 0 && parseFloat(amountToDistribute) > 0 && (
          <MinimumBalanceCheck
            walletAddress={walletAddress}
            eligibleHolders={holdersForBalanceCheck}
            rewardAmount={parseFloat(amountToDistribute) || 0}
            rewardTokenSymbol={rewardToken.symbol}
            rewardTokenMint={rewardToken.mint}
            isNativeSOL={isNativeSOL}
          />
        )}

        {/* Insufficient Balance Warning from API response */}
        {insufficientBalance && (
          <div className="p-3 rounded-lg bg-red-500/10 border border-red-500/30">
            <div className="flex items-start gap-2">
              <AlertTriangle className="w-5 h-5 text-red-400 shrink-0 mt-0.5" />
              <div className="flex-1">
                <p className="text-sm font-medium text-red-400">Insufficient Balance</p>
                <p className="text-xs text-muted-foreground mt-1">
                  Wallet has {insufficientBalance.balance.toFixed(4)} SOL, needs {insufficientBalance.needed.toFixed(4)} SOL
                </p>
              </div>
            </div>
          </div>
        )}

        {/* Distribution Controls */}
        {!executing && !completed && (
          <div className="space-y-4">
            <div>
              <label className="text-xs text-muted-foreground mb-1.5 block">
                SOL Amount {rewardToken.mint !== "So11111111111111111111111111111111111111112" && (
                  <span className="text-primary">(will be swapped to {rewardToken.symbol})</span>
                )}
              </label>
              <div className="flex gap-2">
                <Input
                  type="number"
                  value={amountToDistribute}
                  onChange={(e) => setAmountToDistribute(e.target.value)}
                  placeholder="0.1"
                  className="flex-1 bg-background/50"
                  step="0.01"
                  min="0.01"
                />
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setAmountToDistribute("0.05")}
                  className="shrink-0"
                >
                  0.05
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setAmountToDistribute("0.1")}
                  className="shrink-0"
                >
                  0.1
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setAmountToDistribute("0.25")}
                  className="shrink-0"
                >
                  0.25
                </Button>
              </div>
              <p className="text-[10px] text-muted-foreground mt-1">
                Enter amount in SOL. Will be converted to {rewardToken.symbol} tokens and distributed to holders.
              </p>
            </div>

            {/* Preview */}
            {eligibleHolders.length > 0 && parseFloat(amountToDistribute) > 0 && (
              <div className="p-3 rounded-lg bg-muted/30 border border-border">
                <p className="text-xs text-muted-foreground mb-2">Distribution Preview</p>
                <div className="space-y-1.5">
                  <div className="flex items-center gap-2 text-sm">
                    <Send className="w-3.5 h-3.5 text-green-400" />
                    <span className="text-foreground">
                      <span className="font-semibold">{amountToDistribute} SOL</span>
                      {rewardToken.mint !== "So11111111111111111111111111111111111111112" && (
                        <span className="text-primary"> → {rewardToken.symbol}</span>
                      )}
                      {" "}to <span className="font-semibold">{eligibleHolders.length}</span> wallets
                    </span>
                  </div>
                  {totalEligiblePercentage > 0 && totalEligiblePercentage < 100 && (
                    <div className="text-[10px] text-amber-400 flex items-center gap-1">
                      <AlertTriangle className="w-3 h-3" />
                      <span>Holders own {totalEligiblePercentage.toFixed(2)}% of supply → normalized to 100%</span>
                    </div>
                  )}
                </div>
              </div>
            )}

            <Button
              className="w-full"
              onClick={executeRealTransfers}
              disabled={activeFlywheel === "none" || eligibleHolders.length === 0 || !hasEnoughBalance || balanceLoading}
            >
              {balanceLoading ? (
                <>
                  <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                  Checking balance...
                </>
              ) : !hasEnoughBalance ? (
                <>
                  <AlertTriangle className="w-4 h-4 mr-2" />
                  Insufficient Balance
                </>
              ) : (
                <>
                  <Zap className="w-4 h-4 mr-2" />
                  Execute Distribution
                </>
              )}
            </Button>

            {activeFlywheel === "none" && (
              <p className="text-xs text-center text-muted-foreground">
                Select a flywheel mode and scan holders first
              </p>
            )}
            
            {activeFlywheel !== "none" && eligibleHolders.length === 0 && (
              <div className="p-3 rounded-lg bg-amber-500/10 border border-amber-500/30">
                <p className="text-xs text-amber-400 text-center">
                  ⚠️ Run Manual Holder Check above first to load eligible holders
                </p>
              </div>
            )}
          </div>
        )}

        {/* Progress during execution */}
        {executing && (
          <div className="space-y-3">
            <div className="flex items-center justify-between text-xs">
              <span className="flex items-center gap-2">
                <Loader2 className="w-3 h-3 animate-spin text-primary" />
                Executing on mainnet...
              </span>
              <span className="text-muted-foreground">
                {results.filter(r => r.status === "success").length} / {results.length}
              </span>
            </div>
            <Progress value={progressPercent} className="h-2" />
          </div>
        )}

        {/* Debug Console */}
        {(executing || debugLogs.length > 0) && (
          <div className="rounded-lg border border-border bg-background/80 overflow-hidden">
            <button
              onClick={() => setShowDebugConsole(!showDebugConsole)}
              className="w-full flex items-center justify-between px-3 py-2 bg-muted/50 hover:bg-muted/70 transition-colors"
            >
              <div className="flex items-center gap-2">
                <Terminal className="w-4 h-4 text-green-400" />
                <span className="text-xs font-medium text-foreground">Debug Console</span>
                <Badge variant="outline" className="text-[10px] bg-muted text-muted-foreground">
                  {debugLogs.length} logs
                </Badge>
              </div>
              {showDebugConsole ? (
                <ChevronUp className="w-4 h-4 text-muted-foreground" />
              ) : (
                <ChevronDown className="w-4 h-4 text-muted-foreground" />
              )}
            </button>
            
            {showDebugConsole && (
              <ScrollArea className="h-[200px] bg-[#0d1117]">
                <div className="p-2 font-mono text-[11px] space-y-1">
                  {debugLogs.map((log, idx) => (
                    <div
                      key={idx}
                      className={`flex gap-2 ${
                        log.level === "error" ? "text-red-400" :
                        log.level === "success" ? "text-green-400" :
                        log.level === "warning" ? "text-yellow-400" :
                        "text-gray-300"
                      }`}
                    >
                      <span className="text-gray-500 shrink-0">[{log.step.toString().padStart(3, '0')}]</span>
                      <span className="text-gray-500 shrink-0">{log.timestamp.split('T')[1]?.slice(0, 8)}</span>
                      <span className="flex-1">{log.message}</span>
                    </div>
                  ))}
                  {debugLogs.length > 0 && debugLogs[debugLogs.length - 1].data && (
                    <pre className="text-[10px] text-gray-500 ml-16 bg-gray-900/50 p-1 rounded overflow-x-auto">
                      {JSON.stringify(debugLogs[debugLogs.length - 1].data, null, 2)}
                    </pre>
                  )}
                  {executing && (
                    <div className="flex items-center gap-2 text-blue-400 animate-pulse">
                      <span className="text-gray-500">[...]</span>
                      <Loader2 className="w-3 h-3 animate-spin" />
                      <span>Waiting for response...</span>
                    </div>
                  )}
                </div>
              </ScrollArea>
            )}
          </div>
        )}

        {/* Transaction Results */}
        {results.length > 0 && (
          <ScrollArea className="h-[180px]">
            <div className="space-y-1.5">
              {results.map((result) => (
                <div
                  key={result.id}
                  className={`flex items-center gap-2 p-2 rounded-lg border transition-colors ${
                    result.status === "success"
                      ? "bg-green-500/5 border-green-500/20"
                      : result.status === "running"
                      ? "bg-blue-500/5 border-blue-500/20 animate-pulse"
                      : result.status === "failed"
                      ? "bg-red-500/5 border-red-500/20"
                      : "bg-muted/20 border-border/50"
                  }`}
                >
                  <div className="shrink-0">
                    {result.status === "success" ? (
                      <CheckCircle2 className="w-3.5 h-3.5 text-green-400" />
                    ) : result.status === "running" ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-400" />
                    ) : result.status === "failed" ? (
                      <AlertCircle className="w-3.5 h-3.5 text-red-400" />
                    ) : (
                      <div className="w-3.5 h-3.5 rounded-full border border-muted-foreground/30" />
                    )}
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-xs font-medium text-foreground truncate">{result.description}</p>
                    {result.recipient && (
                      <p className="text-[10px] text-muted-foreground font-mono truncate">
                        → {result.recipient.slice(0, 6)}...{result.recipient.slice(-4)}
                      </p>
                    )}
                  </div>
                  {result.tx_signature && (
                    <a
                      href={`https://solscan.io/tx/${result.tx_signature}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="shrink-0"
                    >
                      <ExternalLink className="w-3 h-3 text-primary" />
                    </a>
                  )}
                </div>
              ))}
            </div>
          </ScrollArea>
        )}

        {/* Completion */}
        {completed && (
          <div className="p-4 rounded-lg bg-green-500/10 border border-green-500/20 text-center">
            <CheckCircle2 className="w-8 h-8 text-green-400 mx-auto mb-2" />
            <p className="text-sm font-semibold text-foreground">Distribution Complete</p>
            <p className="text-xs text-muted-foreground mt-1">
              {results.filter((s) => s.status === "success").length} successful transactions
            </p>
            <Button
              variant="outline"
              size="sm"
              className="mt-3"
              onClick={() => {
                setResults([]);
                setCompleted(false);
                setDebugLogs([]);
              }}
            >
              Run Another Distribution
            </Button>
          </div>
        )}
      </div>
    </div>
  );
};
