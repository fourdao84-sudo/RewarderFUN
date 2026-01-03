import { useState, useEffect } from "react";
import {
  ExternalLink,
  ArrowUpDown,
  Loader2,
  RefreshCw,
  Users,
  Package,
  Gift,
  Search,
  ArrowRightLeft,
  Zap,
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  Copy,
  Check,
  ArrowRight,
  Wallet,
  CircleDot,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Badge } from "@/components/ui/badge";
import { supabase } from "@/integrations/supabase/client";
import type { FlywheelId } from "./FlywheelsDashboard";
import { FlywheelModeIcon, getFlywheelModeInfo } from "./FlywheelModeIcon";
import type { FlywheelModeType } from "./FlywheelModeIcon";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";

type TransactionType = "reflections" | "decay_reflections" | "loyalty" | "reentry_penalty" | "claim" | "scan" | "swap" | "swap_quote" | "auto_run" | "auto_reflections" | "auto_decay_reflections" | "auto_loyalty" | "auto_reentry_penalty" | "distribution" | "ata_check";

// Unified category mapping - groups similar transaction types for filtering
type TransactionCategory = "distribution" | "swap" | "scan" | "claim" | "system";

const categoryMapping: Record<TransactionType, TransactionCategory> = {
  // All distribution types
  distribution: "distribution",
  reflections: "distribution",
  decay_reflections: "distribution",
  loyalty: "distribution",
  reentry_penalty: "distribution",
  auto_reflections: "distribution",
  auto_decay_reflections: "distribution",
  auto_loyalty: "distribution",
  auto_reentry_penalty: "distribution",
  // Swap related
  swap: "swap",
  swap_quote: "swap",
  // Scan
  scan: "scan",
  // Claims
  claim: "claim",
  // System operations
  auto_run: "system",
  ata_check: "system",
};

interface BatchRecipient {
  address: string;
  amount: number;
}

interface FlywheelTransaction {
  id: string;
  flywheel_type: TransactionType;
  action: string;
  amount_sol: number | null;
  amount_tokens: number | null;
  recipient_address: string | null;
  tx_signature: string | null;
  status: string;
  details: {
    network?: string;
    batch_size?: number;
    batch_index?: number;
    total_batches?: number;
    recipients?: BatchRecipient[];
    reward_token?: string;
    simulation?: boolean;
    from_wallet?: string;
    claimed_amount?: number;
    total_holders?: number;
    eligible_holders?: number;
    active_holders?: number;
    diamond_hands?: number;
    scan_type?: string;
    from_token?: string;
    to_token?: string;
    swap_amount?: number;
    swap_input_amount?: number;
    swap_output_amount?: number;
    input_token?: string;
    output_token?: string;
    // Swap quote fields
    input_amount?: number;
    input_mint?: string;
    output_mint?: string;
    expected_output?: number;
    price_impact?: number;
    // Reward token info
    reward_token_symbol?: string;
    reward_token_name?: string;
    reward_token_logo?: string;
    // Auto-run specific
    reason?: string;
    wallet_balance?: number;
    required_minimum?: number;
    distributable?: number;
    flywheel_mode?: string;
    message?: string;
    recipients_count?: number;
    total_recipients?: number;
    total_eligible?: number;
    pool?: string;
    pre_balance?: number;
    post_balance?: number;
    auto_triggered?: boolean;
    error?: string;
    last_error?: string;
    attempted_amount?: number;
    attempted_recipients?: number;
    signatures?: string[];
    total_distributed?: number;
    min_required?: number;
    successful_count?: number;
    failed_count?: number;
    pending_count?: number;
    retry_attempts?: number;
    retried_recipients?: number;
    success_rate?: string;
    successful_addresses?: string[];
    failed_addresses?: string[];
    pending_addresses?: string[];
    // Enhanced error details
    user_action?: string;
    balance_sol?: number;
    needed_sol?: number;
    shortfall_sol?: number;
    skip_swap?: boolean;
    attempted_distribution_sol?: number;
    min_swap_amount_sol?: number;
    fee_buffer_sol?: number;
    // Amount too small details
    min_amount_usd?: number;
    min_amount_sol?: number;
    attempted_amount_sol?: number;
    attempted_amount_usd?: number;
  } | null;
  created_at: string;
}

interface FlywheelTransactionsLogProps {
  tokenId: string;
  activeFlywheel: FlywheelId;
}

// Simplified category config for filter buttons
const categoryConfig: Record<TransactionCategory, { icon: typeof Package; color: string; bgColor: string; label: string }> = {
  distribution: { icon: Package, color: "text-green-400", bgColor: "bg-green-500/10", label: "Distributions" },
  swap: { icon: ArrowRightLeft, color: "text-emerald-400", bgColor: "bg-emerald-500/10", label: "Swaps" },
  scan: { icon: Search, color: "text-cyan-400", bgColor: "bg-cyan-500/10", label: "Scans" },
  claim: { icon: Gift, color: "text-purple-400", bgColor: "bg-purple-500/10", label: "Claims" },
  system: { icon: Zap, color: "text-amber-400", bgColor: "bg-amber-500/10", label: "System" },
};

// Individual type config for display (icon in list items)
const typeConfig: Record<string, { icon: typeof Package; color: string; bgColor: string; borderColor: string; label: string }> = {
  // Distributions - all green with Package icon
  distribution: { icon: Package, color: "text-green-400", bgColor: "bg-green-500/10", borderColor: "border-green-500/30", label: "Distribution" },
  reflections: { icon: Package, color: "text-green-400", bgColor: "bg-green-500/10", borderColor: "border-green-500/30", label: "Reflections" },
  decay_reflections: { icon: Package, color: "text-green-400", bgColor: "bg-green-500/10", borderColor: "border-green-500/30", label: "Decay Reflections" },
  loyalty: { icon: Package, color: "text-green-400", bgColor: "bg-green-500/10", borderColor: "border-green-500/30", label: "Loyalty" },
  reentry_penalty: { icon: Package, color: "text-green-400", bgColor: "bg-green-500/10", borderColor: "border-green-500/30", label: "Re-Entry" },
  auto_reflections: { icon: Package, color: "text-green-400", bgColor: "bg-green-500/10", borderColor: "border-green-500/30", label: "Distribution" },
  auto_decay_reflections: { icon: Package, color: "text-green-400", bgColor: "bg-green-500/10", borderColor: "border-green-500/30", label: "Distribution" },
  auto_loyalty: { icon: Package, color: "text-green-400", bgColor: "bg-green-500/10", borderColor: "border-green-500/30", label: "Distribution" },
  auto_reentry_penalty: { icon: Package, color: "text-green-400", bgColor: "bg-green-500/10", borderColor: "border-green-500/30", label: "Distribution" },
  // Swaps - all emerald with ArrowRightLeft icon
  swap: { icon: ArrowRightLeft, color: "text-emerald-400", bgColor: "bg-emerald-500/10", borderColor: "border-emerald-500/30", label: "Swap" },
  swap_quote: { icon: ArrowRightLeft, color: "text-emerald-400", bgColor: "bg-emerald-500/10", borderColor: "border-emerald-500/30", label: "Swap Quote" },
  // Scan - cyan with Search icon
  scan: { icon: Search, color: "text-cyan-400", bgColor: "bg-cyan-500/10", borderColor: "border-cyan-500/30", label: "Scan" },
  // Claim - purple with Gift icon
  claim: { icon: Gift, color: "text-purple-400", bgColor: "bg-purple-500/10", borderColor: "border-purple-500/30", label: "Claim" },
  // System - amber with Zap icon
  auto_run: { icon: Zap, color: "text-amber-400", bgColor: "bg-amber-500/10", borderColor: "border-amber-500/30", label: "Auto-Run" },
  ata_check: { icon: Zap, color: "text-amber-400", bgColor: "bg-amber-500/10", borderColor: "border-amber-500/30", label: "ATA Check" },
};

export const FlywheelTransactionsLog = ({ tokenId, activeFlywheel }: FlywheelTransactionsLogProps) => {
  const [transactions, setTransactions] = useState<FlywheelTransaction[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<TransactionCategory | "all">("all");
  const [expandedTx, setExpandedTx] = useState<string | null>(null);
  const [copiedError, setCopiedError] = useState<string | null>(null);

  useEffect(() => {
    loadTransactions();

    const channel = supabase
      .channel(`flywheel-transactions-${tokenId}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'flywheel_transactions',
          filter: `token_id=eq.${tokenId}`,
        },
        (payload) => {
          if (payload.eventType === 'INSERT') {
            setTransactions((prev) => [payload.new as FlywheelTransaction, ...prev]);
          } else if (payload.eventType === 'UPDATE') {
            setTransactions((prev) =>
              prev.map((tx) => (tx.id === (payload.new as FlywheelTransaction).id ? payload.new as FlywheelTransaction : tx))
            );
          }
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [tokenId]);

  const loadTransactions = async () => {
    setLoading(true);
    const { data } = await supabase
      .from("flywheel_transactions")
      .select("*")
      .eq("token_id", tokenId)
      .order("created_at", { ascending: false })
      .limit(100);

    if (data) {
      setTransactions(data as FlywheelTransaction[]);
    }
    setLoading(false);
  };

  // Filter by category instead of individual type
  const filteredTxs = filter === "all" 
    ? transactions 
    : transactions.filter((tx) => categoryMapping[tx.flywheel_type] === filter);
  
  // Get available categories from transactions (not individual types)
  const availableCategories = [...new Set(
    transactions.map(tx => categoryMapping[tx.flywheel_type]).filter(Boolean)
  )] as TransactionCategory[];

  const formatTime = (dateStr: string) => {
    const date = new Date(dateStr);
    const now = new Date();
    const diff = now.getTime() - date.getTime();
    
    if (diff < 60000) return "now";
    if (diff < 3600000) return `${Math.floor(diff / 60000)}m`;
    if (diff < 86400000) return `${Math.floor(diff / 3600000)}h`;
    return `${Math.floor(diff / 86400000)}d`;
  };

  const formatFullTimestamp = (dateStr: string) => {
    const date = new Date(dateStr);
    return date.toLocaleString(undefined, {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit'
    });
  };

  const formatAmount = (value: number | null | undefined, decimals: number = 4) => {
    if (value === null || value === undefined) return null;
    if (value >= 1e9) return `${(value / 1e9).toFixed(2)}B`;
    if (value >= 1e6) return `${(value / 1e6).toFixed(2)}M`;
    if (value >= 1e3) return `${(value / 1e3).toFixed(2)}K`;
    return value.toFixed(decimals);
  };

  const statusConfig: Record<string, { color: string; bgColor: string; label: string }> = {
    success: { color: "text-green-400", bgColor: "bg-green-500/20", label: "Success" },
    completed: { color: "text-green-400", bgColor: "bg-green-500/20", label: "Completed" },
    pending: { color: "text-yellow-400", bgColor: "bg-yellow-500/20", label: "Pending" },
    running: { color: "text-blue-400", bgColor: "bg-blue-500/20", label: "Running" },
    failed: { color: "text-red-400", bgColor: "bg-red-500/20", label: "Failed" },
    partial: { color: "text-amber-400", bgColor: "bg-amber-500/20", label: "Partial" },
    skipped: { color: "text-amber-400", bgColor: "bg-amber-500/20", label: "Skipped" },
    verified: { color: "text-teal-400", bgColor: "bg-teal-500/20", label: "Verified" },
  };

  // Helper to get a brief error reason for inline display
  const getErrorReason = (tx: FlywheelTransaction): string | null => {
    const details = tx.details;
    const error = details?.error || details?.last_error || "";
    const action = tx.action || "";
    
    // Insufficient balance
    if (error.includes("insufficient") || action.includes("Insufficient") || details?.shortfall_sol !== undefined) {
      const shortfall = details?.shortfall_sol;
      if (shortfall !== undefined) return `Need ${shortfall.toFixed(4)} more SOL`;
      return "Insufficient SOL balance";
    }
    // Swap failed
    if (error.includes("Swap failed") || error.includes("swap") || action.includes("Swap failed")) {
      return "Swap failed";
    }
    // Amount too small
    if (error.includes("Amount too small") || action.includes("Below minimum") || details?.min_amount_usd !== undefined) {
      const minUsd = details?.min_amount_usd;
      if (minUsd !== undefined) return `Below $${minUsd} minimum`;
      return "Amount below minimum";
    }
    // No eligible holders
    if (details?.reason === "no_eligible_holders" || action.includes("no eligible")) {
      return "No eligible holders";
    }
    // No holders
    if (details?.reason === "no_holders_data" || details?.reason === "no_holders") {
      return "No holder data";
    }
    // Balance below threshold
    if (details?.reason === "balance_below_threshold") {
      const required = details?.required_minimum || details?.min_required;
      if (required !== undefined) return `Need ${required} SOL min`;
      return "Balance too low";
    }
    // Partial distribution
    if (tx.status === "partial") {
      const successful = details?.successful_count || 0;
      const total = details?.total_recipients || details?.recipients_count || 0;
      const failed = details?.failed_count || 0;
      if (failed > 0) return `${failed} of ${total} failed`;
      return `Only ${successful}/${total} received`;
    }
    // Claim failed
    if (tx.flywheel_type === "claim" && tx.status === "failed") {
      if (error.includes("ATA") || error.includes("lamports")) return "Insufficient SOL for fees";
      return "Claim failed";
    }
    // Generic extraction from error
    if (error) {
      // Try to extract a meaningful short message
      const shortError = error.split(":").pop()?.trim().slice(0, 50) || error.slice(0, 50);
      return shortError;
    }
    if (action.includes("failed") || action.includes("Failed")) {
      return action.slice(0, 50);
    }
    return null;
  };

  // Use categories for filtering (removed - now using availableCategories above)

  const toggleExpand = (txId: string) => {
    setExpandedTx(expandedTx === txId ? null : txId);
  };

  const copyError = (error: string, txId: string) => {
    navigator.clipboard.writeText(error);
    setCopiedError(txId);
    setTimeout(() => setCopiedError(null), 2000);
  };

  const getTransactionTitle = (tx: FlywheelTransaction) => {
    if (tx.flywheel_type === "claim") {
      const claimedAmount = tx.details?.claimed_amount || tx.amount_sol || 0;
      if (tx.status === "skipped" || claimedAmount === 0) return "No Fees to Claim";
      if (tx.status === "failed") return "Claim Failed";
      return "Creator Fee Claimed";
    }
    if (tx.flywheel_type === "scan") return "Holder Scan Complete";
    if (tx.flywheel_type === "swap") return "Token Swap";
    if (tx.flywheel_type === "swap_quote") {
      if (tx.status === "verified") return "Swap Route Verified";
      if (tx.status === "skipped") return "Swap Skipped";
      return "Swap Quote";
    }
    if (tx.flywheel_type === "distribution") {
      // Check if this is a "false success" - status is success but no one received tokens
      const successfulCount = tx.details?.successful_count;
      const hasFalseSuccess = tx.status === "success" && successfulCount === 0;
      
      // Handle failed/skipped/false-success distributions with specific messages
      if (tx.status === "failed" || hasFalseSuccess) {
        if (tx.details?.last_error?.includes("Swap failed")) return "Swap Failed";
        if (tx.details?.last_error?.includes("Insufficient")) return "Insufficient Balance";
        if (tx.action?.includes("Insufficient")) return "Insufficient Balance";
        if (tx.action?.includes("failed")) return "Distribution Failed";
        return hasFalseSuccess ? "No Rewards Sent" : "Distribution Failed";
      }
      if (tx.status === "skipped") {
        if (tx.details?.shortfall_sol !== undefined) return "Insufficient Balance";
        if (tx.details?.min_amount_usd !== undefined) return "Amount Too Small";
        if (tx.action?.includes("Insufficient")) return "Insufficient Balance";
        if (tx.action?.includes("Amount too small") || tx.action?.includes("Below minimum")) return "Amount Too Small";
        return "Distribution Skipped";
      }
      if (tx.status === "partial") {
        const mode = tx.details?.flywheel_mode || "reflections";
        const modeLabel = mode.replace(/_/g, " ").replace(/\b\w/g, c => c.toUpperCase());
        return `${modeLabel} Partial`;
      }
      const mode = tx.details?.flywheel_mode || "reflections";
      const modeLabel = mode.replace(/_/g, " ").replace(/\b\w/g, c => c.toUpperCase());
      if (tx.details?.batch_index && tx.details?.total_batches && tx.details.total_batches > 1) {
        return `${modeLabel} Batch ${tx.details.batch_index}/${tx.details.total_batches}`;
      }
      return `${modeLabel} Sent`;
    }
    if (tx.flywheel_type === "auto_run") {
      if (tx.details?.reason === "balance_below_threshold") return "Low Balance";
      if (tx.details?.reason === "no_holders_data") return "No Holder Data";
      if (tx.details?.reason === "no_eligible_holders") return "No Eligible Holders";
      return "Distribution Skipped";
    }
    if (tx.flywheel_type.startsWith("auto_")) {
      const mode = tx.flywheel_type.replace("auto_", "");
      const modeLabel = mode.replace(/_/g, " ").replace(/\b\w/g, c => c.toUpperCase());
      if (tx.status === "failed" || tx.status === "skipped") {
        return `${modeLabel} Failed`;
      }
      return `${modeLabel} Sent`;
    }
    return tx.action?.slice(0, 30) || "Activity";
  };

  return (
    <div className="rounded-xl border border-border bg-card/50 backdrop-blur-sm overflow-hidden">
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-3 border-b border-border bg-card/80">
        <div className="flex items-center gap-2">
          <div className="p-1.5 rounded-lg bg-primary/10">
            <ArrowUpDown className="w-4 h-4 text-primary" />
          </div>
          <h3 className="font-semibold text-foreground">Activity Log</h3>
          {transactions.length > 0 && (
            <Badge variant="secondary" className="text-[10px] px-1.5 py-0.5">
              {transactions.length}
            </Badge>
          )}
        </div>
        <div className="flex items-center gap-1">
          <TooltipProvider>
            <Tooltip>
              <TooltipTrigger asChild>
                <Button variant="ghost" size="sm" className="h-8 w-8 p-0" onClick={loadTransactions}>
                  <RefreshCw className="w-3.5 h-3.5" />
                </Button>
              </TooltipTrigger>
              <TooltipContent>Refresh</TooltipContent>
            </Tooltip>
          </TooltipProvider>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="flex items-center gap-1.5 px-4 py-2 border-b border-border/50 bg-muted/30 overflow-x-auto">
        <Button
          variant={filter === "all" ? "secondary" : "ghost"}
          size="sm"
          className="h-7 px-2.5 text-xs shrink-0"
          onClick={() => setFilter("all")}
        >
          All
        </Button>
        {availableCategories.map((category) => {
          const cfg = categoryConfig[category];
          if (!cfg) return null;
          const Icon = cfg.icon;
          return (
            <TooltipProvider key={category}>
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button
                    variant={filter === category ? "secondary" : "ghost"}
                    size="sm"
                    className={`h-7 w-7 p-0 shrink-0 ${filter !== category ? cfg.color : ""}`}
                    onClick={() => setFilter(category)}
                  >
                    <Icon className="w-3.5 h-3.5" />
                  </Button>
                </TooltipTrigger>
                <TooltipContent>{cfg.label}</TooltipContent>
              </Tooltip>
            </TooltipProvider>
          );
        })}
      </div>

      {/* Content */}
      {loading ? (
        <div className="flex items-center justify-center py-12">
          <Loader2 className="w-5 h-5 animate-spin text-muted-foreground" />
        </div>
      ) : (
        <ScrollArea className="h-[400px]">
          <div className="divide-y divide-border/50">
            {filteredTxs.length > 0 ? (
              filteredTxs.map((tx) => {
                const cfg = typeConfig[tx.flywheel_type] || typeConfig.reflections;
                const Icon = cfg.icon;
                const status = statusConfig[tx.status] || statusConfig.pending;
                const isDevnet = tx.details?.network === "devnet";
                const isClaim = tx.flywheel_type === "claim";
                const isScan = tx.flywheel_type === "scan";
                const isSwap = tx.flywheel_type === "swap";
                const isSwapQuote = tx.flywheel_type === "swap_quote";
                const isAutoRun = tx.flywheel_type === "auto_run";
                const isDistribution = tx.flywheel_type === "distribution" || tx.flywheel_type.startsWith("auto_");
                const isSkipped = tx.status === "skipped";
                const isFailed = tx.status === "failed" || tx.status === "partial";
                // Check for "false success" - status is success but no one actually received tokens
                const hasFalseSuccess = isDistribution && tx.status === "success" && tx.details?.successful_count === 0;
                const hasError = (isFailed || isSkipped || hasFalseSuccess || (isClaim && tx.status === "failed")) && (tx.details?.error || tx.details?.last_error || tx.action?.includes("failed") || tx.action?.includes("Error"));
                const errorMessage = tx.details?.error || tx.details?.last_error || (tx.action?.includes("Error") ? tx.action : null);
                const isExpanded = expandedTx === tx.id;
                
                // Get flywheel mode for distributions
                const flywheelMode = tx.details?.flywheel_mode as FlywheelModeType | undefined;
                const isFlywheelDistribution = isDistribution && flywheelMode && ["reflections", "diamond_hands", "decay_reflections", "loyalty", "reentry_penalty"].includes(flywheelMode);

                return (
                  <div
                    key={tx.id}
                    className={`transition-colors hover:bg-muted/30 ${hasError ? "cursor-pointer" : ""}`}
                    onClick={() => hasError && toggleExpand(tx.id)}
                  >
                    <div className="flex items-start gap-3 p-4">
                      {/* Icon - Use FlywheelModeIcon for distributions with flywheel mode */}
                      {isFailed || hasFalseSuccess ? (
                        <div className="p-2 rounded-lg shrink-0 bg-red-500/10">
                          <AlertTriangle className="w-4 h-4 text-red-400" />
                        </div>
                      ) : isSkipped ? (
                        <div className="p-2 rounded-lg shrink-0 bg-amber-500/10">
                          <AlertTriangle className="w-4 h-4 text-amber-400" />
                        </div>
                      ) : isFlywheelDistribution ? (
                        <FlywheelModeIcon mode={flywheelMode} size="sm" />
                      ) : (
                        <div className={`p-2 rounded-lg shrink-0 ${cfg.bgColor}`}>
                          <Icon className={`w-4 h-4 ${cfg.color}`} />
                        </div>
                      )}
                      
                      {/* Main Content */}
                      <div className="flex-1 min-w-0 space-y-2">
                        {/* Title Row */}
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-medium text-sm text-foreground">
                            {getTransactionTitle(tx)}
                          </span>
                          {tx.details?.auto_triggered === true && (
                            <Badge variant="outline" className="text-[9px] h-4 px-1.5 bg-amber-500/10 text-amber-400 border-amber-500/30">
                              <Zap className="w-2.5 h-2.5 mr-0.5" />
                              Auto
                            </Badge>
                          )}
                          {tx.details?.auto_triggered === false && (
                            <Badge variant="outline" className="text-[9px] h-4 px-1.5 bg-blue-500/10 text-blue-400 border-blue-500/30">
                              Manual
                            </Badge>
                          )}
                          {/* Show correct status badge - override for false success */}
                          {hasFalseSuccess ? (
                            <Badge className="text-[9px] h-4 px-1.5 bg-red-500/20 text-red-400 border-0">
                              Failed
                            </Badge>
                          ) : (
                            <Badge className={`text-[9px] h-4 px-1.5 ${status.bgColor} ${status.color} border-0`}>
                              {status.label}
                            </Badge>
                          )}
                          {/* ALWAYS show inline error reason for failed/partial/skipped */}
                          {(isFailed || isSkipped || hasFalseSuccess) && (() => {
                            const reason = getErrorReason(tx);
                            if (!reason) return null;
                            return (
                              <span className={`text-[10px] ${isFailed || hasFalseSuccess ? "text-red-400/80" : "text-amber-400/80"}`}>
                                — {reason}
                              </span>
                            );
                          })()}
                        </div>

                        {/* Details Row */}
                        <div className="space-y-1.5">
                          {/* Swap Details */}
                          {isSwap && (
                            <div className="flex items-center gap-2 text-xs">
                              <div className="flex items-center gap-1.5 px-2 py-1 rounded-md bg-muted/50">
                                <Wallet className="w-3 h-3 text-muted-foreground" />
                                <span className="text-foreground font-medium">
                                  {formatAmount(tx.details?.swap_input_amount || tx.amount_sol, 6)} 
                                </span>
                                <span className="text-muted-foreground">
                                  {tx.details?.input_token || tx.details?.from_token || "SOL"}
                                </span>
                              </div>
                              <ArrowRight className="w-3 h-3 text-muted-foreground" />
                              <div className="flex items-center gap-1.5 px-2 py-1 rounded-md bg-emerald-500/10">
                                {tx.details?.reward_token_logo && (
                                  <img
                                    src={tx.details.reward_token_logo}
                                    alt={`${tx.details?.reward_token_name || tx.details?.reward_token_symbol || "reward token"} logo`}
                                    className="w-3.5 h-3.5 rounded-full"
                                    loading="lazy"
                                  />
                                )}
                                {!tx.details?.reward_token_logo && <CircleDot className="w-3 h-3 text-emerald-400" />}
                                <span className="text-emerald-400 font-medium">
                                  {formatAmount(tx.details?.swap_output_amount || tx.amount_tokens, 6)}
                                </span>
                                <span className="text-emerald-400/70">
                                  {tx.details?.reward_token_symbol || tx.details?.reward_token_name || tx.details?.output_token || tx.details?.to_token || "Unknown token"}
                                </span>
                              </div>
                            </div>
                          )}

                          {/* Distribution Details */}
                          {isDistribution && !isAutoRun && !isSwapQuote && (
                            <div className="flex items-center gap-2 flex-wrap text-xs">
                              {/* Show holder count - check multiple fields for different scenarios */}
                              {(tx.details?.batch_size || tx.details?.recipients_count || tx.details?.attempted_recipients || 0) > 0 && (
                                <div className={`flex items-center gap-1.5 px-2 py-1 rounded-md ${isFailed || isSkipped ? "bg-amber-500/10" : "bg-green-500/10"}`}>
                                  <Users className={`w-3 h-3 ${isFailed || isSkipped ? "text-amber-400" : "text-green-400"}`} />
                                  <span className={`font-medium ${isFailed || isSkipped ? "text-amber-400" : "text-green-400"}`}>
                                    {tx.details?.batch_size || tx.details?.recipients_count || tx.details?.attempted_recipients || 0}
                                  </span>
                                  <span className={isFailed || isSkipped ? "text-amber-400/70" : "text-green-400/70"}>holders</span>
                                </div>
                              )}
                              {/* Show token amount with proper value - prioritize token amount over SOL cost */}
                              {tx.amount_tokens !== null && tx.amount_tokens > 0 ? (
                                <div className="flex items-center gap-1.5 px-2 py-1 rounded-md bg-primary/10">
                                  {tx.details?.reward_token_logo && (
                                    <img src={tx.details.reward_token_logo} alt="" className="w-3.5 h-3.5 rounded-full" />
                                  )}
                                  <span className="text-primary font-medium">
                                    {formatAmount(tx.amount_tokens)}
                                  </span>
                                  <span className="text-primary/70">
                                    {tx.details?.reward_token_symbol || tx.details?.reward_token || "tokens"}
                                  </span>
                                </div>
                              ) : tx.amount_sol !== null && tx.amount_sol > 0 && (
                                // Only show SOL if no token amount (native SOL distribution)
                                <div className="flex items-center gap-1.5 px-2 py-1 rounded-md bg-muted/50">
                                  <span className="text-foreground font-medium">
                                    {formatAmount(tx.amount_sol)} SOL
                                  </span>
                                </div>
                              )}
                              {tx.details?.flywheel_mode && (
                                <Badge variant="outline" className="text-[9px] h-5">
                                  {tx.details.flywheel_mode.replace(/_/g, " ")}
                                </Badge>
                              )}
                            </div>
                          )}

                          {/* Swap Quote Details */}
                          {isSwapQuote && (
                            <div className="flex items-center gap-2 text-xs">
                              <div className="flex items-center gap-1.5 px-2 py-1 rounded-md bg-teal-500/10">
                                <span className="text-teal-400 font-medium">
                                  {formatAmount(tx.details?.input_amount, 6)} SOL
                                </span>
                              </div>
                              <ArrowRight className="w-3 h-3 text-muted-foreground" />
                              <div className="flex items-center gap-1.5 px-2 py-1 rounded-md bg-teal-500/10">
                                <span className="text-teal-400 font-medium">
                                  {formatAmount(tx.details?.expected_output, 2)}
                                </span>
                                <span className="text-teal-400/70">
                                  {tx.details?.reward_token_symbol || "tokens"}
                                </span>
                              </div>
                            </div>
                          )}

                          {/* Claim Details */}
                          {isClaim && (
                            <div className="flex items-center gap-2 text-xs">
                              {(() => {
                                const claimedAmount = tx.details?.claimed_amount || tx.amount_sol || 0;
                                const hasAmount = claimedAmount > 0.000001;
                                return hasAmount ? (
                                  <>
                                    <div className="flex items-center gap-1.5 px-2 py-1 rounded-md bg-purple-500/10">
                                      <Gift className="w-3 h-3 text-purple-400" />
                                      <span className="text-purple-400 font-medium">
                                        +{claimedAmount.toFixed(6)} SOL
                                      </span>
                                    </div>
                                    <span className="text-muted-foreground">
                                      from {tx.details?.pool || "pump.fun"}
                                    </span>
                                  </>
                                ) : (
                                  <span className="text-muted-foreground">
                                    No fees available from {tx.details?.pool || "pump.fun"}
                                  </span>
                                );
                              })()}
                            </div>
                          )}

                          {/* Scan Details */}
                          {isScan && (
                            <div className="flex items-center gap-2 text-xs">
                              <div className="flex items-center gap-1.5 px-2 py-1 rounded-md bg-cyan-500/10">
                                <Users className="w-3 h-3 text-cyan-400" />
                                <span className="text-cyan-400 font-medium">
                                  {tx.details?.active_holders || tx.details?.eligible_holders || 0}
                                </span>
                                <span className="text-cyan-400/70">eligible</span>
                              </div>
                              <span className="text-muted-foreground">
                                of {tx.details?.total_holders || 0} total holders
                              </span>
                            </div>
                          )}

                          {/* Auto-Run Skip Reason */}
                          {isAutoRun && tx.details?.reason && (
                            <div className="text-xs text-muted-foreground">
                              {tx.details.reason === "balance_below_threshold" && (
                                <span>Balance: {tx.details.wallet_balance?.toFixed(4)} SOL (min: {tx.details.required_minimum || tx.details.min_required || 0.055} SOL)</span>
                              )}
                              {tx.details.reason === "no_holders_data" && (
                                <span>No holder data available for distribution</span>
                              )}
                              {tx.details.reason === "no_eligible_holders" && (
                                <span>0 holders eligible for {tx.details.flywheel_mode?.replace(/_/g, " ") || "rewards"}</span>
                              )}
                            </div>
                          )}

                          {/* False Success Details - Status was success but no one received tokens */}
                          {hasFalseSuccess && tx.details && (
                            <div className="space-y-2">
                              <div className="p-2 rounded-md bg-red-500/10 border border-red-500/20">
                                <div className="flex items-start gap-2">
                                  <AlertTriangle className="w-3.5 h-3.5 text-red-400 mt-0.5 shrink-0" />
                                  <div className="text-xs">
                                    <span className="font-medium text-red-400">Distribution Failed</span>
                                    {(tx.details.last_error || tx.details.error) && (
                                      <p className="text-red-400/80 mt-0.5">{tx.details.last_error || tx.details.error}</p>
                                    )}
                                    {tx.details.successful_count !== undefined && (
                                      <p className="text-muted-foreground mt-1">
                                        {tx.details.successful_count}/{tx.details.total_recipients || tx.details.pending_count || 0} holders received rewards
                                      </p>
                                    )}
                                  </div>
                                </div>
                              </div>
                            </div>
                          )}

                          {/* Skipped Distribution Details - Enhanced messaging */}
                          {isSkipped && !isAutoRun && tx.details && (
                            <div className="space-y-2">
                              {/* Amount Too Small Details */}
                              {tx.details.min_amount_usd !== undefined && tx.details.attempted_amount_sol !== undefined && (
                                <div className="flex flex-col gap-1">
                                  <div className="flex items-center gap-2 text-xs">
                                    <div className="flex items-center gap-1.5 px-2 py-1 rounded-md bg-red-500/10">
                                      <span className="text-red-400 font-medium">
                                        {tx.details.attempted_amount_sol.toFixed(6)} SOL
                                      </span>
                                      <span className="text-red-400/70">attempted</span>
                                    </div>
                                    <span className="text-muted-foreground">vs</span>
                                    <div className="flex items-center gap-1.5 px-2 py-1 rounded-md bg-amber-500/10">
                                      <span className="text-amber-400 font-medium">
                                        ${tx.details.min_amount_usd.toFixed(2)} min
                                      </span>
                                      <span className="text-amber-400/70">(~{tx.details.min_amount_sol?.toFixed(6) || "0.000067"} SOL)</span>
                                    </div>
                                  </div>
                                </div>
                              )}
                              
                              {/* Balance Details (Insufficient SOL) */}
                              {tx.details.balance_sol !== undefined && tx.details.needed_sol !== undefined && !tx.details.min_amount_usd && (
                                <div className="flex flex-col gap-1">
                                  <div className="flex items-center gap-2 text-xs">
                                    <div className="flex items-center gap-1.5 px-2 py-1 rounded-md bg-red-500/10">
                                      <Wallet className="w-3 h-3 text-red-400" />
                                      <span className="text-red-400 font-medium">
                                        {tx.details.balance_sol.toFixed(6)} SOL
                                      </span>
                                      <span className="text-red-400/70">available</span>
                                    </div>
                                    <ArrowRight className="w-3 h-3 text-muted-foreground" />
                                    <div className="flex items-center gap-1.5 px-2 py-1 rounded-md bg-amber-500/10">
                                      <span className="text-amber-400 font-medium">
                                        {tx.details.needed_sol.toFixed(6)} SOL
                                      </span>
                                      <span className="text-amber-400/70">needed</span>
                                    </div>
                                  </div>
                                  {tx.details.shortfall_sol !== undefined && tx.details.shortfall_sol > 0 && (
                                    <div className="text-xs text-red-400 font-medium">
                                      ⚠️ Shortfall: {tx.details.shortfall_sol.toFixed(6)} SOL
                                    </div>
                                  )}
                                </div>
                              )}
                              
                              {/* User Action Required */}
                              {tx.details.user_action && (
                                <div className="p-2 rounded-md bg-amber-500/10 border border-amber-500/20">
                                  <div className="flex items-start gap-2">
                                    <AlertTriangle className="w-3.5 h-3.5 text-amber-400 mt-0.5 shrink-0" />
                                    <div className="text-xs text-amber-300">
                                      <span className="font-medium">Action Required:</span>
                                      <p className="text-amber-400/80 mt-0.5">{tx.details.user_action}</p>
                                    </div>
                                  </div>
                                </div>
                              )}

                              {/* Recipients info */}
                              {tx.details.recipients_count && tx.details.recipients_count > 0 && (
                                <div className="text-xs text-muted-foreground">
                                  Attempted to distribute to {tx.details.recipients_count} holder{tx.details.recipients_count > 1 ? "s" : ""}
                                  {tx.details.reward_token_symbol && ` in ${tx.details.reward_token_symbol}`}
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      </div>

                      {/* Right Side - Time & Links */}
                      <div className="text-right flex flex-col items-end gap-1 shrink-0">
                        <TooltipProvider>
                          <Tooltip>
                            <TooltipTrigger asChild>
                              <span className="text-xs text-muted-foreground cursor-default block">
                                {formatTime(tx.created_at)}
                              </span>
                            </TooltipTrigger>
                            <TooltipContent side="left">
                              {formatFullTimestamp(tx.created_at)}
                            </TooltipContent>
                          </Tooltip>
                        </TooltipProvider>
                        
                        {tx.tx_signature && !tx.tx_signature.startsWith("sim_") && (
                          <a
                            href={`https://solscan.io/tx/${tx.tx_signature}${isDevnet ? "?cluster=devnet" : ""}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={(e) => e.stopPropagation()}
                            className="text-[10px] flex items-center gap-1 text-primary hover:underline"
                          >
                            <ExternalLink className="w-2.5 h-2.5" />
                            View
                          </a>
                        )}
                        {!tx.tx_signature && tx.details?.signatures && tx.details.signatures.length > 0 && (
                          <a
                            href={`https://solscan.io/tx/${tx.details.signatures[0]}${isDevnet ? "?cluster=devnet" : ""}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={(e) => e.stopPropagation()}
                            className="text-[10px] flex items-center gap-1 text-primary hover:underline"
                          >
                            <ExternalLink className="w-2.5 h-2.5" />
                            View {tx.details.signatures.length > 1 ? `(+${tx.details.signatures.length - 1})` : ""}
                          </a>
                        )}
                        {hasError && (
                          <button 
                            className="text-red-400 hover:text-red-300 transition-colors"
                            onClick={(e) => {
                              e.stopPropagation();
                              toggleExpand(tx.id);
                            }}
                          >
                            {isExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                          </button>
                        )}
                      </div>
                    </div>
                    
                    {/* Expanded Error Details */}
                    {hasError && isExpanded && (
                      <div className="px-4 pb-4">
                        <div className="bg-red-500/5 border border-red-500/20 rounded-lg p-3">
                          <div className="flex items-center justify-between mb-2">
                            <span className="text-xs font-medium text-red-400">Error Details</span>
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                copyError(errorMessage || "", tx.id);
                              }}
                              className="flex items-center gap-1 text-[10px] text-red-400 hover:text-red-300 transition-colors"
                            >
                              {copiedError === tx.id ? (
                                <>
                                  <Check className="w-3 h-3" />
                                  Copied
                                </>
                              ) : (
                                <>
                                  <Copy className="w-3 h-3" />
                                  Copy
                                </>
                              )}
                            </button>
                          </div>
                          <pre className="text-[10px] text-red-300/80 whitespace-pre-wrap break-all font-mono max-h-[150px] overflow-auto">
                            {errorMessage || "Unknown error occurred"}
                          </pre>
                          {tx.details?.user_action && (
                            <div className="mt-2 pt-2 border-t border-red-500/20">
                              <span className="text-xs font-medium text-amber-400">💡 Suggested Action:</span>
                              <p className="text-xs text-amber-300/80 mt-1">{tx.details.user_action}</p>
                            </div>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })
            ) : (
              <div className="text-center py-12">
                <div className="p-3 rounded-full bg-muted/50 w-fit mx-auto mb-3">
                  <Package className="w-6 h-6 text-muted-foreground" />
                </div>
                <p className="text-sm font-medium text-foreground mb-1">No activity yet</p>
                <p className="text-xs text-muted-foreground">
                  Claims, scans, swaps and distributions will appear here
                </p>
              </div>
            )}
          </div>
        </ScrollArea>
      )}
    </div>
  );
};
