import { useState, useRef, useCallback, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Tooltip, TooltipContent, TooltipTrigger, TooltipProvider } from "@/components/ui/tooltip";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Label } from "@/components/ui/label";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { 
  MagnifyingGlass, 
  Users, 
  Clock, 
  Lightning, 
  Diamond, 
  Shield, 
  ChartBar, 
  WarningCircle, 
  CheckCircle, 
  XCircle, 
  PaperPlaneTilt, 
  CurrencyCircleDollar, 
  ArrowsClockwise, 
  Wallet,
  Timer,
  Trophy,
  Prohibit,
  Coins,
  TrendDown,
  SpinnerGap,
  ArrowSquareOut
} from "@phosphor-icons/react";
import { POPULAR_TOKENS, type TokenOption } from "@/components/token/DistributionConfig";
import { RewardTokenSelector } from "@/components/token/RewardTokenSelector";
import { RewardTokenBalanceCard } from "@/components/token/RewardTokenBalanceCard";
import { MinimumBalanceCheck, useMinimumBalanceCheck } from "@/components/token/MinimumBalanceCheck";
import type { FlywheelId } from "@/components/token/FlywheelsDashboard";

interface ScanStatus {
  id: string;
  status: "pending" | "running" | "completed" | "failed";
  mint: string;
  total_holders: number;
  significant_holders: number;
  processed_holders: number;
  error_holders: number;
}

interface HolderDebug {
  wallet: string;
  balance: number;
  percentage: number;
  days_held: number;
  days_since_last_sell: number;
  buy_count: number;
  sell_count: number;
  last_sell_at: string | null;
  processed: boolean;
  error: string | null;
  eligible_decay: boolean;
  eligible_loyalty: boolean;
  is_diamond: boolean;
  reentry_penalty: boolean;
}

interface Eligibility {
  total_holders: number;
  active_holders: number;
  eligible_reflections: number;
  eligible_decay_reflections: number;
  eligible_loyalty: number;
  ineligible_reentry_penalty: number;
  diamond_hands: number;
  avg_days_held: number;
  debug: HolderDebug[];
}

interface ScanResult {
  scan: ScanStatus;
  eligibility: Eligibility;
  holders: any[];
}

interface ScannedTokenMetadata {
  name: string;
  symbol: string;
  imageUrl?: string;
}

interface WalletData {
  id: string;
  wallet_address: string;
}

interface RewardResult {
  recipient: string;
  signature?: string;
  error?: string;
  amount_sol: number;
  amount_tokens?: number;
  batch_tx?: boolean;
  ata_created?: boolean;
  retry_attempt?: number;
}

const FLYWHEEL_OPTIONS: { id: FlywheelId; name: string; icon: typeof Coins; color: string; description: string }[] = [
  { 
    id: "reflections", 
    name: "Reflections", 
    icon: Coins, 
    color: "text-yellow-400",
    description: "All holders proportionally"
  },
  { 
    id: "diamond_hands", 
    name: "Diamond Hands", 
    icon: Diamond, 
    color: "text-cyan-400",
    description: "Zero sells until distribution"
  },
  { 
    id: "decay_reflections", 
    name: "Decay Reflections", 
    icon: TrendDown, 
    color: "text-orange-400",
    description: "7+ days, no sells"
  },
  { 
    id: "loyalty", 
    name: "Loyalty", 
    icon: Clock, 
    color: "text-blue-400",
    description: "Zero sells for X days"
  },
  { 
    id: "reentry_penalty", 
    name: "Re-Entry Penalty", 
    icon: ArrowsClockwise, 
    color: "text-red-400",
    description: "Penalize flippers"
  },
];

export default function ScannerTest() {
  const navigate = useNavigate();
  const { user, loading: authLoading } = useAuth();
  const [mintAddress, setMintAddress] = useState("");
  const [loading, setLoading] = useState(false);
  const [scanId, setScanId] = useState<string | null>(null);
  const [scanStatus, setScanStatus] = useState<ScanStatus | null>(null);
  const [result, setResult] = useState<ScanResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [logs, setLogs] = useState<string[]>([]);
  const abortRef = useRef(false);

  // Wallet and reward config
  const [wallets, setWallets] = useState<WalletData[]>([]);
  const [selectedWallet, setSelectedWallet] = useState<string>("");
  const [selectedFlywheel, setSelectedFlywheel] = useState<FlywheelId>("reflections");
  const [rewardToken, setRewardToken] = useState<TokenOption>(POPULAR_TOKENS[0]);
  const [rewardAmount, setRewardAmount] = useState("0");
  
  // Distribution state
  const [distributing, setDistributing] = useState(false);
  const [rewardResults, setRewardResults] = useState<RewardResult[]>([]);
  const [rewardLogs, setRewardLogs] = useState<string[]>([]);
  const [realtimeSessionId, setRealtimeSessionId] = useState<string | null>(null);
  
  // Scanned token metadata (fetched after scan)
  const [scannedTokenMeta, setScannedTokenMeta] = useState<ScannedTokenMetadata | null>(null);
  
  // Admin check - page is admin-only
  const [isAdmin, setIsAdmin] = useState<boolean | null>(null);

  // Get selected wallet address for balance check
  const selectedWalletAddress = wallets.find(w => w.id === selectedWallet)?.wallet_address || "";
  const isNativeSOL = rewardToken.symbol === "SOL" || rewardToken.mint === "So11111111111111111111111111111111111111112";

  // Realtime subscription for distribution logs
  useEffect(() => {
    if (!realtimeSessionId) return;

    const channel = supabase
      .channel(`distribution-logs-${realtimeSessionId}`)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'distribution_logs',
          filter: `session_id=eq.${realtimeSessionId}`,
        },
        (payload: any) => {
          const log = payload.new;
          const levelIcon = log.level === 'error' ? '❌' : log.level === 'success' ? '✅' : log.level === 'warning' ? '⚠️' : '📍';
          const logMessage = `[${log.step.toString().padStart(3, '0')}] ${levelIcon} ${log.message}`;
          setRewardLogs(prev => [...prev, logMessage]);
          
          // Also log data if present
          if (log.data && Object.keys(log.data).length > 0) {
            const dataStr = JSON.stringify(log.data, null, 0).slice(0, 200);
            setRewardLogs(prev => [...prev, `      └─ ${dataStr}`]);
          }
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [realtimeSessionId]);

  // Check admin role and redirect non-admins
  useEffect(() => {
    const checkAccess = async () => {
      if (authLoading) return;
      
      if (!user) {
        navigate("/auth");
        return;
      }
      
      const { data } = await supabase
        .from("user_roles")
        .select("role")
        .eq("user_id", user.id)
        .eq("role", "admin")
        .maybeSingle();
      
      if (!data) {
        navigate("/dashboard");
        return;
      }
      
      setIsAdmin(true);
      loadWallets();
    };
    
    checkAccess();
  }, [user, authLoading, navigate]);

  const loadWallets = async () => {
    // First try to get all wallets (works for admins)
    let { data } = await supabase
      .from("wallets")
      .select("id, wallet_address")
      .order("created_at", { ascending: false });
    
    // If empty, the user might not be admin, try user-specific query
    if (!data || data.length === 0) {
      const userWallets = await supabase
        .from("wallets")
        .select("id, wallet_address")
        .eq("user_id", user?.id);
      data = userWallets.data;
    }
    
    if (data && data.length > 0) {
      setWallets(data);
      // Only set selected wallet if not already selected or if current selection is invalid
      setSelectedWallet(prev => {
        // If there's already a valid selection, keep it
        if (prev && data.some(w => w.id === prev)) {
          return prev;
        }
        // Otherwise select the first wallet
        return data[0].id;
      });
    }
  };

  const redactSensitive = useCallback((msg: string) => {
    // Redact base58 public keys (wallets/mints) in UI debug output
    return msg.replace(/[1-9A-HJ-NP-Za-km-z]{32,44}/g, (m) => `${m.slice(0, 4)}...${m.slice(-4)}`);
  }, []);

  const addLog = useCallback((msg: string) => {
    setLogs((prev) => [...prev, `[${new Date().toLocaleTimeString()}] ${redactSensitive(msg)}`]);
  }, [redactSensitive]);

  const addRewardLog = useCallback((msg: string) => {
    setRewardLogs((prev) => [...prev, `[${new Date().toLocaleTimeString()}] ${redactSensitive(msg)}`]);
  }, [redactSensitive]);

  const parseInvokeError = (message: string): { userMessage: string; payload: any | null } => {
    const jsonStart = message.indexOf("{");
    if (jsonStart === -1) return { userMessage: message, payload: null };
    try {
      const payload = JSON.parse(message.slice(jsonStart));
      return { userMessage: payload?.error || message, payload };
    } catch {
      return { userMessage: message, payload: null };
    }
  };

  const runScan = async () => {
    if (!mintAddress.trim()) return;

    setLoading(true);
    setError(null);
    setResult(null);
    setScanId(null);
    setScanStatus(null);
    setLogs([]);
    setRewardResults([]);
    setRewardLogs([]);
    abortRef.current = false;

    const mint = mintAddress.trim();
    addLog(`Starting scan for: ${mint}`);

    try {
      addLog("Calling action=start...");
      const { data: startData, error: startErr } = await supabase.functions.invoke("scan-token-holders", {
        body: { action: "start", mint },
      });

      if (startErr || !startData?.success) {
        const errMsg = startErr?.message || startData?.error || "Failed to start scan";
        addLog(`Error: ${errMsg}`);
        setError(errMsg);
        setLoading(false);
        return;
      }

      const newScanId = startData.scan_id;
      const tokenCreationTime = startData.token_creation_time;
      setScanId(newScanId);
      addLog(`Scan started: ${newScanId}`);
      addLog(`Total holders: ${startData.total_holders}, Significant: ${startData.significant_holders}`);

      setScanStatus({
        id: newScanId,
        status: "running",
        mint,
        total_holders: startData.total_holders,
        significant_holders: startData.significant_holders,
        processed_holders: 0,
        error_holders: 0,
      });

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
                  status: processData.done ? "completed" : "running",
                }
              : prev
          );

          if (processData.batch_processed || processData.batch_errors) {
            addLog(`Batch: ${processData.batch_processed} ok, ${processData.batch_errors} errors`);
          }

          done = processData.done === true;
        }

        if (!done) {
          await new Promise((r) => setTimeout(r, 100));
        }
      }

      if (abortRef.current) {
        addLog("Scan aborted by user");
        setLoading(false);
        return;
      }

      addLog("Fetching final results...");
      const { data: statusData, error: statusErr } = await supabase.functions.invoke("scan-token-holders", {
        body: { action: "status", scan_id: newScanId },
      });

      if (statusErr || !statusData?.success) {
        addLog(`Status error: ${statusErr?.message || statusData?.error}`);
        setError(statusErr?.message || "Failed to get status");
      } else {
        setResult(statusData);
        setScanStatus(statusData.scan);
        addLog(`Scan complete! Active: ${statusData.eligibility.active_holders}`);
        
        // Fetch token metadata from DexScreener for real name/symbol
        try {
          addLog("Fetching token metadata...");
          const dexRes = await fetch(`https://api.dexscreener.com/latest/dex/tokens/${mint}`);
          if (dexRes.ok) {
            const dexData = await dexRes.json();
            const pair = dexData.pairs?.[0];
            if (pair?.baseToken) {
              setScannedTokenMeta({
                name: pair.baseToken.name || "Unknown Token",
                symbol: pair.baseToken.symbol || "TOKEN",
                imageUrl: pair.info?.imageUrl,
              });
              addLog(`Token: ${pair.baseToken.name} ($${pair.baseToken.symbol})`);
            }
          }
        } catch (e) {
          addLog("Could not fetch token metadata");
        }
      }
    } catch (err: any) {
      addLog(`Exception: ${err.message}`);
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const stopScan = () => {
    abortRef.current = true;
    addLog("Stopping scan...");
  };

  // Known liquidity pool / AMM addresses to exclude (same as HolderEligibilityCard)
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

  const getEligibleHolders = (): HolderDebug[] => {
    if (!result?.eligibility?.debug) return [];
    
    // Filter out only known LP addresses (same logic as Dashboard)
    const filteredHolders = result.eligibility.debug.filter(h => {
      if (!h.wallet) return false;
      if (EXCLUDED_LP_ADDRESSES.has(h.wallet)) return false;
      return true;
    });
    
    switch (selectedFlywheel) {
      case "reflections":
        return filteredHolders.filter(h => h.percentage > 0);
      case "decay_reflections":
        return filteredHolders.filter(h => h.eligible_decay);
      case "loyalty":
        return filteredHolders.filter(h => h.eligible_loyalty);
      case "reentry_penalty":
        return filteredHolders.filter(h => !h.reentry_penalty && h.percentage > 0);
      case "diamond_hands":
        return filteredHolders.filter(h => h.is_diamond && h.percentage > 0);
      default:
        return [];
    }
  };

  const distributeRewards = async () => {
    if (!result || !selectedWallet) return;

    setDistributing(true);
    setRewardResults([]);
    setRewardLogs([]);

    const amount = parseFloat(rewardAmount);
    if (isNaN(amount) || amount <= 0) {
      addRewardLog("❌ Invalid amount");
      setDistributing(false);
      return;
    }

    const eligible = getEligibleHolders();

    if (eligible.length === 0) {
      addRewardLog("❌ No eligible holders for selected flywheel mode");
      setDistributing(false);
      return;
    }

    // LIMIT RECIPIENTS TO AVOID TIMEOUT (edge function has ~50s limit)
    // With ATA batch size of 4 and ~1s per batch, max ~40 recipients per call
    // For SPL with existing ATAs (batch 10), can do ~100 recipients
    const MAX_RECIPIENTS_PER_CALL = 50;
    const limitedEligible = eligible.slice(0, MAX_RECIPIENTS_PER_CALL);
    
    if (eligible.length > MAX_RECIPIENTS_PER_CALL) {
      addRewardLog(`⚠️ Limiting to top ${MAX_RECIPIENTS_PER_CALL} holders (${eligible.length} total eligible)`);
      addRewardLog(`   Remaining ${eligible.length - MAX_RECIPIENTS_PER_CALL} holders will need a separate distribution`);
    }

    const totalPercentage = limitedEligible.reduce((sum, h) => sum + h.percentage, 0);
    const isSOL = rewardToken.symbol === "SOL" || rewardToken.mint === "So11111111111111111111111111111111111111112";

    addRewardLog(`🚀 Starting distribution: ${amount} ${rewardToken.symbol} to ${limitedEligible.length} holders`);
    addRewardLog(`📊 Mode: ${selectedFlywheel} | Token: ${rewardToken.symbol}`);
    addRewardLog(`👛 Wallet: ${wallets.find(w => w.id === selectedWallet)?.wallet_address.slice(0, 8)}...`);

    // Generate a stable session_id for this distribution (allows recovery)
    const stableSessionId = `dist-${selectedWallet.slice(0, 8)}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    setRealtimeSessionId(stableSessionId);
    addRewardLog(`🔑 Session: ${stableSessionId.slice(0, 20)}...`);

    // Calculate proportional amounts (normalized to 100%)
    const originalRecipients = limitedEligible.map(h => ({
      address: h.wallet,
      amount_lamports: Math.floor((h.percentage / totalPercentage) * amount * 1e9)
    }));

    // Track successful addresses (with valid signature) - key for retry logic
    const successfulAddresses = new Set<string>();
    const allResults: RewardResult[] = [];
    let attempt = 0;
    const maxAttempts = 3;

    // Auto-retry loop until all recipients have signature OR max attempts
    while (attempt < maxAttempts) {
      // Compute pending = original recipients that don't have a signature yet
      const pendingRecipients = originalRecipients.filter(r => !successfulAddresses.has(r.address));
      
      if (pendingRecipients.length === 0) {
        addRewardLog(`✅ All ${eligible.length} recipients processed successfully!`);
        break;
      }

      attempt++;
      addRewardLog(`📡 Attempt ${attempt}/${maxAttempts}: ${pendingRecipients.length} recipients...`);

      try {
        const { data, error } = await supabase.functions.invoke("execute-rewards", {
          body: {
            wallet_id: selectedWallet,
            recipients: pendingRecipients,
            token_id: scanId || "external-test",
            flywheel_type: selectedFlywheel,
            network: "mainnet-beta",
            reward_token_mint: isSOL ? undefined : rewardToken.mint,
            reward_token_symbol: rewardToken.symbol,
            reward_token_name: rewardToken.name,
            reward_token_logo: rewardToken.logo || null,
            external_token_mint: mintAddress.trim(),
            external_token_name: scannedTokenMeta?.name || "Unknown Token",
            external_token_symbol: scannedTokenMeta?.symbol || "TOKEN",
            session_id: stableSessionId, // Pass stable session_id for recovery
          },
        });

        if (error) {
          const parsed = parseInvokeError(error.message);
          addRewardLog(`❌ Attempt ${attempt} error: ${parsed.userMessage}`);
          setError(parsed.userMessage);
          
          // Check for timeout - try to fetch partial results
          if (error.message?.includes('Failed to fetch') || error.message?.includes('Failed to send')) {
            addRewardLog(`⚠️ Connection timeout - fetching partial results...`);
            await fetchPartialResults(stableSessionId, successfulAddresses, allResults, addRewardLog);
          }
          
          // Wait before retry
          if (attempt < maxAttempts) {
            addRewardLog(`🔄 Waiting 5s before retry...`);
            await new Promise(res => setTimeout(res, 5000));
          }
          continue;
        }

        if (data.error) {
          const msg = typeof data.error === 'string' ? data.error : 'Server error';
          addRewardLog(`❌ Server error: ${msg}`);
          setError(msg);
          if (data.balance !== undefined && data.needed !== undefined) {
            addRewardLog(`💰 Balance: ${data.balance.toFixed(4)} SOL, Need: ${data.needed.toFixed(4)} SOL`);
          }
          break; // Don't retry on business logic errors
        }

        // Process results - only count as success if has valid signature
        const batchResults: RewardResult[] = data.results || [];
        let batchSuccessCount = 0;
        let batchFailCount = 0;
        
        for (const r of batchResults) {
          // Dedupe: skip if already in allResults
          const existing = allResults.find(ar => ar.recipient === r.recipient);
          if (existing) {
            // Update if this one has signature and existing doesn't
            if (r.signature && !existing.signature) {
              existing.signature = r.signature;
              existing.error = undefined;
              successfulAddresses.add(r.recipient);
              batchSuccessCount++;
            }
          } else {
            allResults.push(r);
            if (r.signature) {
              successfulAddresses.add(r.recipient);
              batchSuccessCount++;
            } else if (r.error) {
              batchFailCount++;
            }
          }
        }

        addRewardLog(`📊 Attempt ${attempt}: ✅ ${batchSuccessCount} ok, ❌ ${batchFailCount} failed/pending`);

        // Check if all done
        const remainingCount = originalRecipients.filter(r => !successfulAddresses.has(r.address)).length;
        if (remainingCount === 0) {
          addRewardLog(`🎉 All recipients processed!`);
          break;
        }

        // Wait before next attempt
        if (attempt < maxAttempts && remainingCount > 0) {
          addRewardLog(`🔄 Retrying ${remainingCount} pending recipients in 3s...`);
          await new Promise(res => setTimeout(res, 3000));
        }

      } catch (err: any) {
        // Connection/timeout error
        if (err.message?.includes('Failed to fetch') || err.message?.includes('Failed to send')) {
          addRewardLog(`⚠️ Connection timeout on attempt ${attempt}`);
          await fetchPartialResults(stableSessionId, successfulAddresses, allResults, addRewardLog);
          
          if (attempt < maxAttempts) {
            addRewardLog(`🔄 Waiting 5s before retry...`);
            await new Promise(res => setTimeout(res, 5000));
          }
        } else {
          addRewardLog(`💥 Exception: ${err.message}`);
          break;
        }
      }
    }

    // Final summary - based on actual signatures
    setRewardResults(allResults);
    const successCount = successfulAddresses.size;
    const totalProcessed = limitedEligible.length;
    const pendingCount = totalProcessed - successCount;
    const totalOriginalEligible = eligible.length;

    addRewardLog(`📊 ========== FINAL SUMMARY ==========`);
    addRewardLog(`   📋 Recipients in this batch: ${totalProcessed}`);
    if (totalOriginalEligible > totalProcessed) {
      addRewardLog(`   📋 Total Eligible (all): ${totalOriginalEligible}`);
    }
    addRewardLog(`   ✅ Successful (with signature): ${successCount}`);
    addRewardLog(`   ⏳ Not processed: ${pendingCount}`);
    addRewardLog(`   📈 Success Rate: ${((successCount / totalProcessed) * 100).toFixed(1)}%`);
    addRewardLog(`   🔁 Attempts used: ${attempt}/${maxAttempts}`);
    addRewardLog(`📊 ====================================`);

    if (pendingCount > 0 && successCount > 0) {
      addRewardLog(`⚠️ ${pendingCount} holders were not processed. ${successCount} successful.`);
    } else if (pendingCount === 0 && successCount > 0) {
      addRewardLog(`🎉 All ${successCount} holders received rewards successfully!`);
      if (totalOriginalEligible > totalProcessed) {
        addRewardLog(`💡 Run another distribution for remaining ${totalOriginalEligible - totalProcessed} holders.`);
      }
    } else if (successCount === 0) {
      addRewardLog(`❌ Distribution failed. Check logs for details.`);
    }

    setDistributing(false);
    setTimeout(() => setRealtimeSessionId(null), 2000);
  };

  // Helper to fetch partial results from distribution_logs after timeout
  // Updates successfulAddresses set and allResults array with recovered data
  const fetchPartialResults = async (
    sessionId: string | null,
    successfulAddresses: Set<string>,
    allResults: RewardResult[],
    log: (msg: string) => void
  ) => {
    if (!sessionId) return;
    
    try {
      // First, check distribution_logs for batch SUCCESS entries and timeout log
      const { data: logsData } = await supabase
        .from("distribution_logs")
        .select("*")
        .eq("session_id", sessionId)
        .order("step", { ascending: true });
      
      if (logsData && logsData.length > 0) {
        const existingAddresses = new Set(allResults.map(r => r.recipient));
        
        // Check for timeout/shutdown log first (step 9999) - this has the most accurate data
        const timeoutLog = logsData.find(l => l.step === 9999);
        if (timeoutLog?.data) {
          const d = timeoutLog.data as any;
          log(`📊 Server reported at shutdown: ${d.successful || 0} ok, ${d.failed || 0} failed, ${d.pending || 0} pending`);
          
          // Use successful_results for accurate recipient tracking (new format)
          if (d.successful_results && Array.isArray(d.successful_results)) {
            for (const r of d.successful_results) {
              if (r.recipient && r.signature && !existingAddresses.has(r.recipient)) {
                allResults.push({
                  recipient: r.recipient,
                  signature: r.signature,
                  amount_sol: r.amount_sol || 0,
                  amount_tokens: r.amount_tokens || 0,
                  batch_tx: true,
                });
                existingAddresses.add(r.recipient);
                successfulAddresses.add(r.recipient); // Track as successful
              }
            }
            log(`✅ Recovered ${d.successful_results.length} successful recipients from shutdown log`);
          }
          // Fallback to old format (results array)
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
        
        // Count successful batches from step logs for additional verification
        const successBatches = logsData.filter(l => 
          l.message?.includes("SUCCESS") && 
          l.message?.includes("BATCH") &&
          (l.data as any)?.signature
        );
        
        if (successBatches.length > 0) {
          let totalFromBatchLogs = 0;
          for (const batch of successBatches) {
            const data = batch.data as any;
            totalFromBatchLogs += data?.recipients_count || 0;
          }
          log(`📦 Verified: ${totalFromBatchLogs} recipients in ${successBatches.length} confirmed batches`);
        }
      }
      
      // Also check flywheel_transactions for this session's recent successful distributions
      const fiveMinutesAgo = new Date(Date.now() - 5 * 60 * 1000).toISOString();
      const { data: txData } = await supabase
        .from("flywheel_transactions")
        .select("*")
        .eq("status", "success")
        .eq("flywheel_type", "distribution")
        .gte("created_at", fiveMinutesAgo)
        .order("created_at", { ascending: false });
      
      if (txData && txData.length > 0) {
        let txSuccessCount = 0;
        const existingAddresses = new Set(allResults.map(r => r.recipient));
        
        for (const tx of txData) {
          // Count from recipient_address (comma-separated short addresses)
          if (tx.tx_signature && tx.recipient_address) {
            txSuccessCount += tx.recipient_address.split(",").length;
          }
          
          // Also check details.recipients if available (full addresses)
          const details = tx.details as any;
          if (details?.recipients && Array.isArray(details.recipients)) {
            for (const r of details.recipients) {
              if (r.address && !existingAddresses.has(r.address)) {
                allResults.push({
                  recipient: r.address,
                  signature: tx.tx_signature || undefined,
                  amount_sol: r.amount_sol || 0,
                  amount_tokens: r.amount_tokens || tx.amount_tokens || 0,
                  batch_tx: true,
                });
                existingAddresses.add(r.address);
                if (tx.tx_signature) {
                  successfulAddresses.add(r.address); // Track as successful
                }
              }
            }
          }
        }
        
        if (txSuccessCount > 0) {
          log(`📊 From DB transactions: ~${txSuccessCount} recipients in ${txData.length} successful txs`);
        }
      }
    } catch (e) {
      log(`📜 Could not fetch partial results: ${(e as Error).message}`);
    }
  };

  const formatNumber = (n: number | undefined | null) => (n ?? 0).toLocaleString();
  const eligibleHolders = getEligibleHolders();

  // Map eligibleHolders for balance check (expects { wallet: string })
  const holdersForBalanceCheck = eligibleHolders.map(h => ({ wallet: h.wallet }));
  
  // Balance check hook (after eligibleHolders is computed)
  const { 
    hasEnoughBalance, 
    loading: balanceLoading 
  } = useMinimumBalanceCheck(
    selectedWalletAddress,
    holdersForBalanceCheck,
    parseFloat(rewardAmount) || 0,
    rewardToken.mint,
    isNativeSOL,
    result?.scan?.mint
  );

  const progressPercent =
    scanStatus && scanStatus.significant_holders > 0
      ? Math.round((scanStatus.processed_holders / scanStatus.significant_holders) * 100)
      : 0;

  // Show loading while checking admin access
  if (isAdmin === null || authLoading) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <div className="animate-spin w-8 h-8 border-2 border-primary border-t-transparent rounded-full" />
      </div>
    );
  }

  return (
    <TooltipProvider>
      <div className="min-h-screen bg-background p-6">
        <div className="max-w-7xl mx-auto space-y-6">
          {/* Header */}
          <div className="text-center space-y-2">
            <h1 className="text-3xl font-bold text-foreground flex items-center justify-center gap-3">
              <Lightning className="w-8 h-8 text-primary" weight="fill" />
              External Token Rewards Test
            </h1>
            <p className="text-muted-foreground">Test flywheel rewards on any token using your connected wallets</p>
          </div>

          {/* Configuration Section */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {/* Token Input & Scan */}
            <Card className="lg:col-span-2">
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <MagnifyingGlass className="w-5 h-5 text-primary" weight="bold" />
                  1. Scan Token Holders
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="flex gap-4">
                  <Input
                    placeholder="Enter token contract address (CA)"
                    value={mintAddress}
                    onChange={(e) => setMintAddress(e.target.value)}
                    className="flex-1 font-mono text-sm"
                    disabled={loading}
                  />
                  {loading ? (
                    <Button onClick={stopScan} variant="destructive">
                      <XCircle className="w-4 h-4 mr-2" weight="bold" />
                      Stop
                    </Button>
                  ) : (
                    <Button onClick={runScan} disabled={!mintAddress.trim()}>
                      <MagnifyingGlass className="w-4 h-4 mr-2" weight="bold" />
                      Scan
                    </Button>
                  )}
                </div>

                <div className="flex flex-wrap gap-2">
                  <span className="text-sm text-muted-foreground">Quick test:</span>
                  <Badge
                    variant="outline"
                    className="cursor-pointer hover:bg-accent"
                    onClick={() => setMintAddress("G8Ma89tzmhQVSTu8fQGrLwBR68gjK7PbNqvCc9Fapump")}
                  >
                    NETFLIX V2
                  </Badge>
                  <Badge
                    variant="outline"
                    className="cursor-pointer hover:bg-accent"
                    onClick={() => setMintAddress("DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263")}
                  >
                    BONK
                  </Badge>
                  <Badge
                    variant="outline"
                    className="cursor-pointer hover:bg-accent"
                    onClick={() => setMintAddress("EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm")}
                  >
                    WIF
                  </Badge>
                </div>

                {/* Progress */}
                {loading && scanStatus && (
                  <div className="p-4 rounded-lg bg-muted/30 border border-border space-y-3">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <SpinnerGap className="w-4 h-4 animate-spin text-primary" weight="bold" />
                        <span className="font-medium">Processing holders...</span>
                      </div>
                      <Badge variant="outline">
                        {scanStatus.processed_holders} / {scanStatus.significant_holders}
                      </Badge>
                    </div>
                    <Progress value={progressPercent} className="h-3" />
                  </div>
                )}

                {/* Error */}
                {error && (
                  <div className="p-4 rounded-lg bg-destructive/10 border border-destructive/30 flex items-center gap-3">
                    <WarningCircle className="w-5 h-5 text-destructive" weight="fill" />
                    <p className="text-destructive font-medium">{error}</p>
                  </div>
                )}

                {/* Scan Logs */}
                {logs.length > 0 && (
                  <div className="bg-muted/30 rounded-lg p-3 font-mono text-xs space-y-0.5 max-h-32 overflow-y-auto">
                    {logs.slice(-8).map((log, i) => (
                      <div key={i} className="text-muted-foreground">{log}</div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>

            {/* Wallet Selection */}
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Wallet className="w-5 h-5 text-primary" weight="fill" />
                  2. Select Wallet
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                {!user ? (
                  <div className="text-center py-6 space-y-4">
                    <div className="w-16 h-16 mx-auto rounded-full bg-primary/10 flex items-center justify-center">
                      <Wallet className="w-8 h-8 text-primary" weight="fill" />
                    </div>
                    <div>
                      <p className="font-semibold text-foreground">Login Required</p>
                      <p className="text-sm text-muted-foreground mt-1">
                        Sign in to access your wallets and test the platform
                      </p>
                    </div>
                    <Button onClick={() => window.location.href = "/auth"} className="w-full">
                      <Wallet className="w-4 h-4 mr-2" weight="fill" />
                      Sign In / Sign Up
                    </Button>
                  </div>
                ) : wallets.length === 0 ? (
                  <div className="text-center py-6 space-y-4">
                    <div className="w-16 h-16 mx-auto rounded-full bg-yellow-500/10 flex items-center justify-center">
                      <WarningCircle className="w-8 h-8 text-yellow-500" weight="fill" />
                    </div>
                    <div>
                      <p className="font-semibold text-foreground">No Wallets Found</p>
                      <p className="text-sm text-muted-foreground mt-1">
                        You need to add a wallet with SOL balance to distribute rewards.
                      </p>
                      <p className="text-xs text-muted-foreground mt-2 px-4">
                        Go to Dashboard → Import or generate a wallet → Deposit SOL for testing
                      </p>
                    </div>
                    <Button onClick={() => window.location.href = "/dashboard"} className="w-full">
                      <Wallet className="w-4 h-4 mr-2" weight="fill" />
                      Go to Dashboard
                    </Button>
                  </div>
                ) : (
                  <RadioGroup value={selectedWallet} onValueChange={setSelectedWallet}>
                    <div className="space-y-2">
                      {wallets.map((w) => (
                        <Label
                          key={w.id}
                          htmlFor={w.id}
                          className={`flex items-center gap-3 p-3 rounded-lg border cursor-pointer transition-colors ${
                            selectedWallet === w.id
                              ? "border-primary bg-primary/10"
                              : "border-border hover:bg-muted/50"
                          }`}
                        >
                          <RadioGroupItem value={w.id} id={w.id} />
                          <div className="flex-1 min-w-0">
                            <p className="font-mono text-sm truncate">
                              {w.wallet_address.slice(0, 6)}...{w.wallet_address.slice(-6)}
                            </p>
                          </div>
                          <a
                            href={`https://solscan.io/account/${w.wallet_address}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={(e) => e.stopPropagation()}
                            className="text-muted-foreground hover:text-primary"
                          >
                            <ArrowSquareOut className="w-4 h-4" weight="bold" />
                          </a>
                        </Label>
                      ))}
                    </div>
                  </RadioGroup>
                )}
              </CardContent>
            </Card>
          </div>

          {/* Flywheel & Reward Config */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Flywheel Selection */}
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Lightning className="w-5 h-5 text-primary" weight="fill" />
                  3. Select Flywheel Mode
                </CardTitle>
              </CardHeader>
              <CardContent>
                <RadioGroup value={selectedFlywheel} onValueChange={(v) => setSelectedFlywheel(v as FlywheelId)}>
                  <div className="grid grid-cols-2 gap-3">
                    {FLYWHEEL_OPTIONS.map((fw) => {
                      const Icon = fw.icon;
                      return (
                        <Label
                          key={fw.id}
                          htmlFor={`fw-${fw.id}`}
                          className={`flex flex-col p-4 rounded-lg border cursor-pointer transition-colors ${
                            selectedFlywheel === fw.id
                              ? "border-primary bg-primary/10"
                              : "border-border hover:bg-muted/50"
                          }`}
                        >
                          <div className="flex items-center gap-2 mb-2">
                            <RadioGroupItem value={fw.id} id={`fw-${fw.id}`} />
                            <Icon className={`w-5 h-5 ${fw.color}`} weight="fill" />
                            <span className="font-semibold text-sm">{fw.name}</span>
                          </div>
                          <p className="text-xs text-muted-foreground pl-6">{fw.description}</p>
                        </Label>
                      );
                    })}
                  </div>
                </RadioGroup>
              </CardContent>
            </Card>

            {/* Reward Token */}
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <CurrencyCircleDollar className="w-5 h-5 text-primary" weight="fill" />
                  4. Reward Token
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <RewardTokenSelector
                  selectedToken={rewardToken}
                  onTokenSelect={setRewardToken}
                  scannedToken={result?.scan?.mint ? {
                    symbol: scannedTokenMeta?.symbol || "TOKEN",
                    name: scannedTokenMeta?.name || "Scanned Token",
                    mint: result.scan.mint,
                    logo: scannedTokenMeta?.imageUrl,
                  } : undefined}
                />
                {/* Balance Card */}
                {selectedWallet && wallets.length > 0 && (
                  <RewardTokenBalanceCard
                    walletAddress={wallets.find(w => w.id === selectedWallet)?.wallet_address || ""}
                    rewardToken={rewardToken}
                  />
                )}
              </CardContent>
            </Card>
          </div>

          {/* Results & Distribution */}
          {result && (
            <>
              {/* Stats */}
              <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
                <Card>
                  <CardContent className="pt-6">
                    <div className="flex items-center gap-3">
                      <div className="p-2 rounded-lg bg-blue-500/10">
                        <Users className="w-5 h-5 text-blue-500" weight="fill" />
                      </div>
                      <div>
                        <p className="text-2xl font-bold">{formatNumber(result.scan.total_holders)}</p>
                        <p className="text-sm text-muted-foreground">Total</p>
                      </div>
                    </div>
                  </CardContent>
                </Card>

                <Card>
                  <CardContent className="pt-6">
                    <div className="flex items-center gap-3">
                      <div className="p-2 rounded-lg bg-green-500/10">
                        <Lightning className="w-5 h-5 text-green-500" weight="fill" />
                      </div>
                      <div>
                        <p className="text-2xl font-bold">{formatNumber(result.eligibility.active_holders)}</p>
                        <p className="text-sm text-muted-foreground">Active</p>
                      </div>
                    </div>
                  </CardContent>
                </Card>

                <Card>
                  <CardContent className="pt-6">
                    <div className="flex items-center gap-3">
                      <div className="p-2 rounded-lg bg-cyan-500/10">
                        <Diamond className="w-5 h-5 text-cyan-500" weight="fill" />
                      </div>
                      <div>
                        <p className="text-2xl font-bold">{formatNumber(result.eligibility.diamond_hands)}</p>
                        <p className="text-sm text-muted-foreground">Diamond</p>
                      </div>
                    </div>
                  </CardContent>
                </Card>

                <Card>
                  <CardContent className="pt-6">
                    <div className="flex items-center gap-3">
                      <div className="p-2 rounded-lg bg-primary/10">
                        <Clock className="w-5 h-5 text-primary" weight="fill" />
                      </div>
                      <div>
                        <p className="text-2xl font-bold">{result.eligibility.avg_days_held}</p>
                        <p className="text-sm text-muted-foreground">Avg Days</p>
                      </div>
                    </div>
                  </CardContent>
                </Card>

                <Card className="border-primary/30">
                  <CardContent className="pt-6">
                    <div className="flex items-center gap-3">
                      <div className="p-2 rounded-lg bg-primary/20">
                        <CheckCircle className="w-5 h-5 text-primary" weight="fill" />
                      </div>
                      <div>
                        <p className="text-2xl font-bold text-primary">{eligibleHolders.length}</p>
                        <p className="text-sm text-muted-foreground">Eligible</p>
                      </div>
                    </div>
                  </CardContent>
                </Card>
              </div>

              {/* Distribution Section */}
              <Card className="border-primary/30">
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <PaperPlaneTilt className="w-5 h-5 text-primary" weight="fill" />
                    5. Execute Distribution
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-4">
                  {/* Minimum Balance Check */}
                  {selectedWallet && wallets.length > 0 && eligibleHolders.length > 0 && (
                    <MinimumBalanceCheck
                      walletAddress={wallets.find(w => w.id === selectedWallet)?.wallet_address || ""}
                      eligibleHolders={holdersForBalanceCheck}
                      rewardAmount={parseFloat(rewardAmount) || 0}
                      rewardTokenSymbol={rewardToken.symbol}
                      rewardTokenMint={rewardToken.mint}
                      isNativeSOL={rewardToken.symbol === "SOL" || rewardToken.mint === "So11111111111111111111111111111111111111112"}
                      scannedTokenMint={result?.scan?.mint}
                    />
                  )}

                  {/* Summary */}
                  <div className="p-4 rounded-lg bg-muted/30 border border-border">
                    <div className="grid grid-cols-2 md:grid-cols-4 gap-4 text-sm">
                      <div>
                        <p className="text-muted-foreground">Mode</p>
                        <p className="font-semibold">{FLYWHEEL_OPTIONS.find(f => f.id === selectedFlywheel)?.name}</p>
                      </div>
                      <div>
                        <p className="text-muted-foreground">Eligible</p>
                        <p className="font-semibold text-primary">{eligibleHolders.length} holders</p>
                      </div>
                      <div>
                        <p className="text-muted-foreground">Token</p>
                        <p className="font-semibold">{rewardToken.symbol}</p>
                      </div>
                      <div>
                        <p className="text-muted-foreground">Network</p>
                        <Badge className="bg-green-500/20 text-green-400 border-green-500/30">Mainnet</Badge>
                      </div>
                    </div>
                  </div>

                  {/* Amount & Execute */}
                  <div className="flex flex-col md:flex-row gap-4">
                    <div className="flex-1">
                      <label className="text-sm text-muted-foreground mb-1.5 block">
                        SOL Amount {rewardToken.mint !== "So11111111111111111111111111111111111111112" && (
                          <span className="text-primary">(will swap to {rewardToken.symbol})</span>
                        )}
                      </label>
                      <div className="flex gap-2">
                        <Input
                          type="number"
                          value={rewardAmount}
                          onChange={(e) => setRewardAmount(e.target.value)}
                          placeholder="0.1"
                          step="0.01"
                          min="0.01"
                          className="flex-1"
                        />
                        <Button variant="outline" size="sm" onClick={() => setRewardAmount("0.05")}>0.05</Button>
                        <Button variant="outline" size="sm" onClick={() => setRewardAmount("0.1")}>0.1</Button>
                        <Button variant="outline" size="sm" onClick={() => setRewardAmount("0.25")}>0.25</Button>
                      </div>
                      <p className="text-xs text-muted-foreground mt-1">
                        Enter SOL amount. {rewardToken.mint !== "So11111111111111111111111111111111111111112" 
                          ? `Will be swapped to ${rewardToken.symbol} tokens then distributed.` 
                          : "Will be distributed directly to holders."}
                      </p>
                    </div>
                    <div className="flex items-end">
                      <Button
                        onClick={distributeRewards}
                        disabled={distributing || !selectedWallet || eligibleHolders.length === 0 || !hasEnoughBalance || balanceLoading}
                        className="w-full md:w-auto px-8"
                        size="lg"
                      >
                        {distributing ? (
                          <>
                            <SpinnerGap className="w-5 h-5 mr-2 animate-spin" weight="bold" />
                            Distributing...
                          </>
                        ) : balanceLoading ? (
                          <>
                            <SpinnerGap className="w-5 h-5 mr-2 animate-spin" weight="bold" />
                            Checking balance...
                          </>
                        ) : !hasEnoughBalance && eligibleHolders.length > 0 ? (
                          <>
                            <WarningCircle className="w-5 h-5 mr-2" weight="fill" />
                            Insufficient Balance
                          </>
                        ) : (
                          <>
                            <Lightning className="w-5 h-5 mr-2" weight="fill" />
                            Distribute {rewardAmount} SOL{rewardToken.mint !== "So11111111111111111111111111111111111111112" && ` → ${rewardToken.symbol}`}
                          </>
                        )}
                      </Button>
                    </div>
                  </div>

                  {eligibleHolders.length === 0 && (
                    <div className="p-3 rounded-lg bg-amber-500/10 border border-amber-500/30 text-center">
                      <p className="text-sm text-amber-400">
                        No holders eligible for "{FLYWHEEL_OPTIONS.find(f => f.id === selectedFlywheel)?.name}" mode
                      </p>
                    </div>
                  )}

                  {/* Distribution Progress - Simplified for users, detailed for admins */}
                  {(distributing || rewardLogs.length > 0) && (
                    <div className="rounded-lg border border-border overflow-hidden">
                      <div className="flex items-center justify-between px-3 py-2 bg-muted/50 border-b border-border">
                        <div className="flex items-center gap-2">
                          <SpinnerGap className={`w-4 h-4 text-green-400 ${distributing ? 'animate-spin' : ''}`} weight="bold" />
                          <span className="text-xs font-medium">
                            {isAdmin ? "Debug Console" : "Distribution Progress"}
                          </span>
                          {isAdmin && (
                            <Badge variant="outline" className="text-[10px]">{rewardLogs.length} logs</Badge>
                          )}
                        </div>
                        {distributing && (
                          <span className="text-[10px] text-blue-400 animate-pulse">Processing...</span>
                        )}
                      </div>
                      
                      {isAdmin ? (
                        /* Admin: Full debug console */
                        <ScrollArea className="h-[300px] bg-[#0d1117]">
                          <div className="p-3 font-mono text-[11px] space-y-1">
                            {rewardLogs.map((log, i) => (
                              <div 
                                key={i} 
                                className={`${
                                  log.includes('❌') || log.includes('💥') ? 'text-red-400' :
                                  log.includes('✅') || log.includes('🎉') ? 'text-green-400' :
                                  log.includes('⚠️') ? 'text-yellow-400' :
                                  log.includes('📜') ? 'text-blue-400' :
                                  log.startsWith('      └─') ? 'text-gray-500 ml-4' :
                                  'text-gray-300'
                                }`}
                              >
                                {log}
                              </div>
                            ))}
                            {distributing && (
                              <div className="flex items-center gap-2 text-blue-400 animate-pulse">
                                <SpinnerGap className="w-3 h-3 animate-spin" weight="bold" />
                                <span>Waiting for server response...</span>
                              </div>
                            )}
                          </div>
                        </ScrollArea>
                      ) : (
                        /* Regular user: Simplified progress view */
                        <div className="p-4 bg-background/50 space-y-3">
                          {/* Progress bar */}
                          {distributing && (
                            <div className="space-y-2">
                              <div className="flex items-center justify-between text-xs">
                                <span className="text-muted-foreground">Sending rewards...</span>
                                <span className="text-primary font-medium">
                                  {rewardResults.filter(r => r.signature).length} / {eligibleHolders.length}
                                </span>
                              </div>
                              <Progress 
                                value={(rewardResults.filter(r => r.signature).length / Math.max(eligibleHolders.length, 1)) * 100} 
                                className="h-2"
                              />
                            </div>
                          )}
                          
                          {/* Key milestones */}
                          <div className="space-y-2">
                            {rewardLogs.filter(log => 
                              log.includes('🚀') || 
                              log.includes('🎉') || 
                              log.includes('✅') ||
                              log.includes('❌') ||
                              log.includes('FINAL SUMMARY')
                            ).slice(-5).map((log, i) => (
                              <div 
                                key={i}
                                className={`text-xs ${
                                  log.includes('❌') ? 'text-red-400' :
                                  log.includes('✅') || log.includes('🎉') ? 'text-green-400' :
                                  'text-muted-foreground'
                                }`}
                              >
                                {log.replace(/\[.*?\]\s*/, '')}
                              </div>
                            ))}
                            
                            {distributing && !rewardLogs.some(l => l.includes('FINAL SUMMARY')) && (
                              <div className="flex items-center gap-2 text-blue-400 text-xs">
                                <SpinnerGap className="w-3 h-3 animate-spin" weight="bold" />
                                <span>Processing transactions...</span>
                              </div>
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  {/* Reward Results */}
                  {rewardResults.length > 0 && (
                    <div>
                      <div className="flex items-center justify-between mb-2">
                        <h4 className="text-sm font-medium">Transaction Results</h4>
                        <p className="text-xs text-muted-foreground">
                          {rewardResults.filter(r => r.signature).length}/{rewardResults.length} successful
                        </p>
                      </div>
                      <ScrollArea className="h-[200px]">
                        <div className="space-y-2">
                          {rewardResults.map((r, i) => (
                            <div
                              key={i}
                              className={`flex items-center justify-between p-2 rounded-lg text-xs ${
                                r.signature ? "bg-green-500/10 border border-green-500/20" : "bg-red-500/10 border border-red-500/20"
                              }`}
                            >
                              <div className="flex items-center gap-2">
                                {r.signature ? (
                                  <CheckCircle className="w-4 h-4 text-green-500" weight="fill" />
                                ) : (
                                  <XCircle className="w-4 h-4 text-red-500" weight="fill" />
                                )}
                                <span className="font-mono">{r.recipient.slice(0, 6)}...{r.recipient.slice(-4)}</span>
                                {r.batch_tx && <Badge variant="outline" className="text-[10px] px-1 py-0">batch</Badge>}
                                {r.ata_created && <Badge variant="secondary" className="text-[10px] px-1 py-0">+ATA</Badge>}
                              </div>
                              <div className="flex items-center gap-2">
                                <span>{r.amount_sol?.toFixed(6)} {rewardToken.symbol}</span>
                                {r.signature && (
                                  <a
                                    href={`https://solscan.io/tx/${r.signature}`}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="text-primary hover:underline flex items-center gap-1"
                                  >
                                    TX <ArrowSquareOut className="w-3 h-3" weight="bold" />
                                  </a>
                                )}
                                {r.error && (
                                  <span className="text-red-500 truncate max-w-[150px]">{r.error}</span>
                                )}
                              </div>
                            </div>
                          ))}
                        </div>
                      </ScrollArea>
                    </div>
                  )}
                </CardContent>
              </Card>

              {/* Eligibility Summary */}
              <Card className="border-green-500/30">
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <Shield className="w-5 h-5 text-green-500" weight="fill" />
                    Flywheel Eligibility by Mode
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                    <div 
                      className={`p-3 rounded-lg cursor-pointer transition-colors ${
                        selectedFlywheel === "reflections" 
                          ? "bg-yellow-500/20 border-2 border-yellow-500" 
                          : "bg-yellow-500/10 border border-yellow-500/20 hover:bg-yellow-500/15"
                      }`}
                      onClick={() => setSelectedFlywheel("reflections")}
                    >
                      <p className="text-2xl font-bold text-yellow-400">{formatNumber(result.eligibility.eligible_reflections)}</p>
                      <p className="text-xs text-muted-foreground">Reflections</p>
                    </div>
                    <div 
                      className={`p-3 rounded-lg cursor-pointer transition-colors ${
                        selectedFlywheel === "decay_reflections" 
                          ? "bg-orange-500/20 border-2 border-orange-500" 
                          : "bg-orange-500/10 border border-orange-500/20 hover:bg-orange-500/15"
                      }`}
                      onClick={() => setSelectedFlywheel("decay_reflections")}
                    >
                      <p className="text-2xl font-bold text-orange-400">{formatNumber(result.eligibility.eligible_decay_reflections)}</p>
                      <p className="text-xs text-muted-foreground">Decay Reflections</p>
                    </div>
                    <div 
                      className={`p-3 rounded-lg cursor-pointer transition-colors ${
                        selectedFlywheel === "loyalty" 
                          ? "bg-blue-500/20 border-2 border-blue-500" 
                          : "bg-blue-500/10 border border-blue-500/20 hover:bg-blue-500/15"
                      }`}
                      onClick={() => setSelectedFlywheel("loyalty")}
                    >
                      <p className="text-2xl font-bold text-blue-400">{formatNumber(result.eligibility.eligible_loyalty)}</p>
                      <p className="text-xs text-muted-foreground">Loyalty</p>
                    </div>
                    <div 
                      className={`p-3 rounded-lg cursor-pointer transition-colors ${
                        selectedFlywheel === "reentry_penalty" 
                          ? "bg-red-500/20 border-2 border-red-500" 
                          : "bg-red-500/10 border border-red-500/20 hover:bg-red-500/15"
                      }`}
                      onClick={() => setSelectedFlywheel("reentry_penalty")}
                    >
                      <p className="text-2xl font-bold text-red-400">{formatNumber(result.eligibility.ineligible_reentry_penalty)}</p>
                      <p className="text-xs text-muted-foreground">With Penalty</p>
                    </div>
                    <div 
                      className={`p-3 rounded-lg cursor-pointer transition-colors ${
                        selectedFlywheel === "diamond_hands" 
                          ? "bg-cyan-500/20 border-2 border-cyan-500" 
                          : "bg-cyan-500/10 border border-cyan-500/20 hover:bg-cyan-500/15"
                      }`}
                      onClick={() => setSelectedFlywheel("diamond_hands")}
                    >
                      <p className="text-2xl font-bold text-cyan-400">{formatNumber(result.eligibility.diamond_hands)}</p>
                      <p className="text-xs text-muted-foreground">Diamond Hands</p>
                    </div>
                  </div>
                </CardContent>
              </Card>

              {/* Holders Table */}
              {result.eligibility.debug?.length > 0 && (
                <Card>
                  <CardHeader>
                    <CardTitle className="flex items-center gap-2">
                      <Users className="w-5 h-5" weight="fill" />
                      All Holders ({result.eligibility.debug.length})
                    </CardTitle>
                  </CardHeader>
                  <CardContent>
                    <div className="overflow-x-auto max-h-[400px] overflow-y-auto">
                      <table className="w-full text-sm">
                        <thead className="sticky top-0 bg-card z-10">
                          <tr className="border-b">
                            <th className="text-left py-2 px-2">#</th>
                            <th className="text-left py-2 px-2">Wallet</th>
                            <th className="text-right py-2 px-2">%</th>
                            <th className="text-right py-2 px-2">Days</th>
                            <th className="text-right py-2 px-2">Buys</th>
                            <th className="text-right py-2 px-2">Sells</th>
                            <th className="text-center py-2 px-2">
                              <Tooltip>
                                <TooltipTrigger><ChartBar className="w-4 h-4 text-yellow-500 mx-auto" weight="fill" /></TooltipTrigger>
                                <TooltipContent>Reflections</TooltipContent>
                              </Tooltip>
                            </th>
                            <th className="text-center py-2 px-2">
                              <Tooltip>
                                <TooltipTrigger><Timer className="w-4 h-4 text-orange-500 mx-auto" weight="fill" /></TooltipTrigger>
                                <TooltipContent>Decay</TooltipContent>
                              </Tooltip>
                            </th>
                            <th className="text-center py-2 px-2">
                              <Tooltip>
                                <TooltipTrigger><Trophy className="w-4 h-4 text-blue-500 mx-auto" weight="fill" /></TooltipTrigger>
                                <TooltipContent>Loyalty</TooltipContent>
                              </Tooltip>
                            </th>
                            <th className="text-center py-2 px-2">
                              <Tooltip>
                                <TooltipTrigger><Prohibit className="w-4 h-4 text-red-500 mx-auto" weight="fill" /></TooltipTrigger>
                                <TooltipContent>Penalty</TooltipContent>
                              </Tooltip>
                            </th>
                            <th className="text-center py-2 px-2">
                              <Tooltip>
                                <TooltipTrigger><Diamond className="w-4 h-4 text-cyan-400 mx-auto" weight="fill" /></TooltipTrigger>
                                <TooltipContent>Diamond</TooltipContent>
                              </Tooltip>
                            </th>
                          </tr>
                        </thead>
                        <tbody>
                          {result.eligibility.debug
                            .sort((a, b) => b.percentage - a.percentage)
                            .map((h, i) => {
                              const eligibleReflections = h.percentage > 0;
                              const eligibleDecay = h.eligible_decay;
                              const eligibleLoyalty = h.eligible_loyalty;
                              const hasReentryPenalty = h.reentry_penalty;
                              const isDiamond = h.is_diamond;
                              
                              return (
                                <tr 
                                  key={i} 
                                  className="border-b border-border/50 hover:bg-muted/50"
                                >
                                  <td className="py-2 px-2 text-muted-foreground">
                                    {i + 1}
                                  </td>
                                  <td className="py-2 px-2 font-mono text-xs">
                                    <a
                                      href={`https://solscan.io/account/${h.wallet}`}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="hover:text-primary flex items-center gap-1"
                                    >
                                      {h.wallet?.slice(0, 6)}...{h.wallet?.slice(-4)}
                                      <ArrowSquareOut className="w-3 h-3" weight="bold" />
                                    </a>
                                  </td>
                                  <td className="text-right py-2 px-2 font-mono">{h.percentage?.toFixed(2)}%</td>
                                  <td className="text-right py-2 px-2">{h.days_held}</td>
                                  <td className="text-right py-2 px-2 text-green-400">{h.buy_count}</td>
                                  <td className="text-right py-2 px-2 text-red-400">{h.sell_count}</td>
                                  <td className="text-center py-2 px-2">
                                    {eligibleReflections ? (
                                      <CheckCircle className="w-4 h-4 text-yellow-500 mx-auto" weight="fill" />
                                    ) : (
                                      <XCircle className="w-4 h-4 text-muted-foreground/30 mx-auto" weight="fill" />
                                    )}
                                  </td>
                                  <td className="text-center py-2 px-2">
                                    {eligibleDecay ? (
                                      <CheckCircle className="w-4 h-4 text-orange-500 mx-auto" weight="fill" />
                                    ) : (
                                      <XCircle className="w-4 h-4 text-muted-foreground/30 mx-auto" weight="fill" />
                                    )}
                                  </td>
                                  <td className="text-center py-2 px-2">
                                    {eligibleLoyalty ? (
                                      <CheckCircle className="w-4 h-4 text-blue-500 mx-auto" weight="fill" />
                                    ) : (
                                      <XCircle className="w-4 h-4 text-muted-foreground/30 mx-auto" weight="fill" />
                                    )}
                                  </td>
                                  <td className="text-center py-2 px-2">
                                    {hasReentryPenalty ? (
                                      <XCircle className="w-4 h-4 text-red-500 mx-auto" weight="fill" />
                                    ) : (
                                      <CheckCircle className="w-4 h-4 text-green-500 mx-auto" weight="fill" />
                                    )}
                                  </td>
                                  <td className="text-center py-2 px-2">
                                    {isDiamond ? (
                                      <Diamond className="w-4 h-4 text-cyan-400 mx-auto" weight="fill" />
                                    ) : (
                                      <div className="w-4 h-4 mx-auto" />
                                    )}
                                  </td>
                                </tr>
                              );
                            })}
                        </tbody>
                      </table>
                    </div>
                  </CardContent>
                </Card>
              )}
            </>
          )}
        </div>
      </div>
    </TooltipProvider>
  );
}
