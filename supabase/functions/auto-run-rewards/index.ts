import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.89.0";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SUPABASE_SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

// Minimum distribution threshold: 0.05 SOL (~$6 USD at current prices)
const MIN_DISTRIBUTE_SOL = 0.05;
const MIN_SOL_RESERVE = 0.01; // Keep for tx fees (reserve)

// Known LP/AMM/Bonding Curve addresses to exclude from eligibility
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
  "Ce6TQqeHC9p8KetsN6JsjHK7UTZk7nasjjnr7XxXp9F1", // Pump.fun Fee Account
  "CebN5WGQ4jvEPvsVU4EoHEpgzq1VV7AbicfhtW4xC9iM", // Pump.fun System
]);

function isExcludedAddress(address: string): boolean {
  return EXCLUDED_LP_ADDRESSES.has(address);
}

async function getPumpFunExcludedAddresses(
  mint: string,
  log?: (msg: string) => void
): Promise<Set<string>> {
  const excluded = new Set<string>();
  try {
    const res = await fetch(`https://frontend-api.pump.fun/coins/${mint}`, {
      headers: { Accept: "application/json", "User-Agent": "Mozilla/5.0" },
    });
    if (!res.ok) return excluded;
    const data = await res.json().catch(() => null);
    const candidates = [
      data?.bonding_curve, data?.bonding_curve_key, data?.bondingCurve,
      data?.bondingCurveKey, data?.associated_bonding_curve, data?.associatedBondingCurve,
      data?.associated_bonding_curve_key, data?.associatedBondingCurveKey,
    ];
    for (const c of candidates) {
      if (typeof c === "string" && c.length > 20) excluded.add(c);
    }
    if (excluded.size > 0 && log) {
      log(`Detected pump.fun bonding curve addresses: ${Array.from(excluded).slice(0, 2).map(a => a.slice(0, 8) + "...").join(", ")}`);
    }
  } catch {}
  return excluded;
}

const JUPITER_API_KEY = Deno.env.get("JUPITER_API_KEY") || "";
const WSOL_MINT = "So11111111111111111111111111111111111111112";

async function getJupiterQuote(
  inputMint: string,
  outputMint: string,
  amountLamports: number,
  log: (msg: string) => void
): Promise<any | null> {
  const endpoints = [
    "https://quote-api.jup.ag/v6/quote",
    "https://api.jup.ag/quote/v6",
    "https://public.jupiterapi.com/quote",
  ];
  
  for (let attempt = 0; attempt < 3; attempt++) {
    const endpoint = endpoints[attempt % endpoints.length];
    try {
      const params = new URLSearchParams({
        inputMint,
        outputMint,
        amount: amountLamports.toString(),
        slippageBps: "100",
      });
      const headers: Record<string, string> = { "Accept": "application/json" };
      if (JUPITER_API_KEY) headers["x-api-key"] = JUPITER_API_KEY;
      
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 10000);
      
      const res = await fetch(`${endpoint}?${params}`, { headers, signal: controller.signal });
      clearTimeout(timeout);
      
      if (!res.ok) {
        log(`Jupiter quote failed (attempt ${attempt + 1}): ${res.status}`);
        continue;
      }
      const data = await res.json();
      if (data && data.outAmount) {
        log(`Jupiter quote success (attempt ${attempt + 1})`);
        return data;
      }
    } catch (e: any) {
      log(`Jupiter quote error (attempt ${attempt + 1}): ${e.message}`);
      if (attempt < 2) await new Promise(r => setTimeout(r, 1000 * (attempt + 1)));
    }
  }
  log(`Jupiter quote failed after 3 attempts`);
  return null;
}

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  const logs: string[] = [];
  const log = (msg: string) => {
    const logMsg = `[auto-run-rewards] ${msg}`;
    console.log(logMsg);
    logs.push(logMsg);
  };

  const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_KEY, {
    auth: { persistSession: false },
  });

  const logTransaction = async (
    tokenId: string,
    userId: string,
    flywheelType: string,
    action: string,
    status: string,
    details?: any,
    txSignature?: string,
    amountSol?: number
  ) => {
    try {
      await supabase.from("flywheel_transactions").insert({
        token_id: tokenId,
        user_id: userId,
        flywheel_type: flywheelType,
        action,
        status,
        details: details || {},
        tx_signature: txSignature || null,
        amount_sol: amountSol || null,
      });
    } catch (e: any) {
      log(`Failed to log transaction: ${e.message}`);
    }
  };

  try {
    log("Starting auto-run rewards cycle...");
    log(`Thresholds: MIN_DISTRIBUTE=${MIN_DISTRIBUTE_SOL.toFixed(4)} SOL (testing mode)`);

    const { data: activeConfigs, error: configError } = await supabase
      .from("flywheel_configs")
      .select(`
        id, token_id, user_id,
        reflections_enabled, decay_reflections_enabled, loyalty_enabled, reentry_penalty_enabled,
        decay_period_days, loyalty_min_hold_days, reentry_cooldown_hours,
        auto_run_enabled, auto_run_amount_sol,
        reward_token_mint, reward_token_symbol, reward_token_name, reward_token_logo,
        reward_allocation_percentage, dev_split_wallet_address
      `)
      .eq("auto_run_enabled", true);

    if (configError) {
      log(`Config fetch error: ${configError.message}`);
      return new Response(JSON.stringify({ error: configError.message }), {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    if (!activeConfigs || activeConfigs.length === 0) {
      log("No active auto-run configurations found");
      return new Response(JSON.stringify({ success: true, message: "No active configs", logs }), {
        status: 200,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    log(`Found ${activeConfigs.length} active configurations`);
    const results: any[] = [];

    for (const config of activeConfigs) {
      try {
        const { data: token } = await supabase
          .from("tokens")
          .select("id, mint_address, name, symbol, wallet_id, user_id")
          .eq("id", config.token_id)
          .single();

        if (!token) {
          log(`Token not found for config ${config.id}`);
          continue;
        }

        const { data: wallet } = await supabase
          .from("wallets")
          .select("id, wallet_address, encrypted_private_key")
          .eq("id", token.wallet_id)
          .single();

        if (!wallet) {
          log(`Wallet not found for token ${token.symbol}`);
          continue;
        }

        log(`Processing: ${token.symbol || token.name} (${token.mint_address.slice(0, 8)}...)`);

        let flywheelMode = "reflections";
        if (config.decay_reflections_enabled) flywheelMode = "decay_reflections";
        else if (config.loyalty_enabled) flywheelMode = "loyalty";
        else if (config.reentry_penalty_enabled) flywheelMode = "reentry_penalty";

        const rewardTokenMint = config.reward_token_mint || null;
        const rewardTokenSymbol = config.reward_token_symbol || "SOL";
        const isCustomRewardToken = rewardTokenMint && rewardTokenMint !== WSOL_MINT;

        // ============================================
        // STEP 1: Claim Creator Rewards (with cooldown check)
        // ============================================
        
        // Check if we already claimed recently (within 5 minutes)
        const { data: recentClaims } = await supabase
          .from("flywheel_transactions")
          .select("id, created_at, amount_sol, details")
          .eq("token_id", config.token_id)
          .eq("flywheel_type", "claim")
          .gte("created_at", new Date(Date.now() - 5 * 60 * 1000).toISOString())
          .order("created_at", { ascending: false })
          .limit(1);
        
        let claimSignature: string | null = null;
        let claimAmount = 0;
        let claimSuccess = false;
        let claimMessage = "";
        let skipClaimReason = "";
        
        const recentClaim = recentClaims?.[0];
        const shouldSkipClaim = recentClaim && 
          ((recentClaim.details as any)?.claimed_amount === 0 || recentClaim.amount_sol === null || recentClaim.amount_sol === 0);
        
        if (shouldSkipClaim) {
          skipClaimReason = "Already claimed recently with no fees";
          log(`Step 1: Skipping claim (${skipClaimReason})`);
        } else {
          log(`Step 1: Claiming creator rewards for wallet ${wallet.wallet_address.slice(0, 8)}...`);
          
          const preBalanceRes = await fetch("https://api.mainnet-beta.solana.com", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "getBalance", params: [wallet.wallet_address] }),
          });
          const preBalanceData = await preBalanceRes.json();
          const preBalance = (preBalanceData.result?.value || 0) / 1e9;
          
          try {
            const claimController = new AbortController();
            const claimTimeout = setTimeout(() => claimController.abort(), 45000);
            
            const claimRes = await fetch(`${SUPABASE_URL}/functions/v1/claim-creator-rewards`, {
              method: "POST",
              headers: { "Content-Type": "application/json", "Authorization": `Bearer ${SUPABASE_SERVICE_KEY}` },
              body: JSON.stringify({ wallet_id: wallet.id, pool: "pump", priorityFee: 0.0001 }),
              signal: claimController.signal,
            });
            
            clearTimeout(claimTimeout);
            const claimData = await claimRes.json();
            
            if (claimData.success && claimData.signature) {
              claimSignature = claimData.signature;
              claimSuccess = true;
              log(`Claimed creator rewards: ${claimSignature}`);
              
              // Wait for balance to update
              await new Promise(res => setTimeout(res, 4000));
              
              // Check balance multiple times to ensure accuracy
              let postBalance = preBalance;
              for (let i = 0; i < 3; i++) {
                const postBalanceRes = await fetch("https://api.mainnet-beta.solana.com", {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "getBalance", params: [wallet.wallet_address] }),
                });
                const postBalanceData = await postBalanceRes.json();
                postBalance = (postBalanceData.result?.value || 0) / 1e9;
                if (postBalance > preBalance) break;
                await new Promise(res => setTimeout(res, 1000));
              }
              
              claimAmount = Math.max(0, postBalance - preBalance);
              claimMessage = `Claimed ${claimAmount.toFixed(6)} SOL`;
              log(claimMessage);
            } else if (claimData.message?.includes("No creator fees") || claimData.message?.includes("No fees")) {
              claimMessage = "No creator fees available";
              log(claimMessage);
            } else if (claimData.error) {
              claimMessage = claimData.error;
              log(`Claim error: ${claimMessage}`);
            }
          } catch (claimErr: any) {
            claimMessage = claimErr.name === "AbortError" ? "Claim timed out" : claimErr.message;
            log(`Claim exception: ${claimMessage}`);
          }
          
          // Determine claim status based on actual amount claimed
          const claimHasValue = claimSuccess && claimAmount > 0.000001;
          const claimStatus = claimHasValue ? "success" : 
                             (claimSuccess ? "skipped" : 
                             (claimMessage.includes("No creator fees") ? "skipped" : "failed"));
          const claimAction = claimHasValue ? `Creator fees claimed: ${claimAmount.toFixed(6)} SOL` :
                             (claimSuccess ? "No creator fees to claim" : `Claim: ${claimMessage}`);
          
          await logTransaction(
            config.token_id, config.user_id, "claim",
            claimAction,
            claimStatus,
            { pool: "pump", pre_balance: preBalance, claimed_amount: claimAmount, auto_triggered: true },
            claimSignature || undefined,
            claimHasValue ? claimAmount : undefined
          );
        }

        await new Promise(res => setTimeout(res, 1000));

        // ============================================
        // STEP 2: Check Wallet Balance FIRST (before scanning)
        // ============================================
        log(`Step 2: Checking wallet balance...`);
        
        const balanceRes = await fetch("https://api.mainnet-beta.solana.com", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "getBalance", params: [wallet.wallet_address] }),
        });
        const balanceData = await balanceRes.json();
        const solBalance = (balanceData.result?.value || 0) / 1e9;
        log(`Wallet SOL balance: ${solBalance.toFixed(4)} SOL`);

        let existingTokenBalance = 0;
        let tokenDecimals = 6;
        if (isCustomRewardToken) {
          try {
            const tokenBalanceRes = await fetch("https://api.mainnet-beta.solana.com", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                jsonrpc: "2.0", id: 1, method: "getTokenAccountsByOwner",
                params: [wallet.wallet_address, { mint: rewardTokenMint }, { encoding: "jsonParsed" }],
              }),
            });
            const tokenBalanceData = await tokenBalanceRes.json();
            if (tokenBalanceData.result?.value?.length > 0) {
              for (const account of tokenBalanceData.result.value) {
                const info = account.account.data.parsed.info;
                existingTokenBalance += parseFloat(info.tokenAmount.amount);
                tokenDecimals = info.tokenAmount.decimals;
              }
              log(`Existing ${rewardTokenSymbol} balance: ${(existingTokenBalance / Math.pow(10, tokenDecimals)).toFixed(4)}`);
            }
          } catch {}
        }

        const distributableSol = solBalance - MIN_SOL_RESERVE;
        const hasEnoughSolForSwap = distributableSol >= MIN_DISTRIBUTE_SOL;
        const hasExistingTokens = existingTokenBalance > 0;

        // EARLY EXIT: below minimum SOL threshold = do NOT scan, do NOT attempt distribution
        if (!hasEnoughSolForSwap) {
          log(`Insufficient balance (${solBalance.toFixed(4)} SOL) - skipping scan and distribution`);
          await logTransaction(
            config.token_id,
            config.user_id,
            "auto_run",
            "Distribution skipped: insufficient balance",
            "skipped",
            { reason: "balance_below_threshold", wallet_balance: solBalance, required: MIN_DISTRIBUTE_SOL }
          );
          results.push({ config_id: config.id, token: token.symbol, status: "claimed_only", reason: "insufficient_balance" });
          continue;
        }

        // EARLY EXIT: configured amount too small = do NOT scan
        const configuredAmountSol = Number(config.auto_run_amount_sol) || 0;
        if (configuredAmountSol > 0 && configuredAmountSol < MIN_DISTRIBUTE_SOL) {
          log(`Configured distribution amount too low: ${configuredAmountSol.toFixed(6)} SOL < ${MIN_DISTRIBUTE_SOL} SOL minimum`);
          await logTransaction(
            config.token_id,
            config.user_id,
            "auto_run",
            "Distribution skipped: amount below minimum",
            "skipped",
            { reason: "amount_below_minimum", configured_amount_sol: configuredAmountSol, required: MIN_DISTRIBUTE_SOL }
          );
          results.push({ config_id: config.id, token: token.symbol, status: "claimed_only", reason: "amount_below_minimum" });
          continue;
        }

        // ============================================
        // STEP 3: Scan Holders (only if we have enough balance)
        // ============================================
        log(`Step 3: Scanning holders for ${flywheelMode}...`);
        
        let scanSuccess = false;
        let activeHolders = 0;
        
        try {
          const scanStartRes = await fetch(`${SUPABASE_URL}/functions/v1/scan-token-holders`, {
            method: "POST",
            headers: { "Content-Type": "application/json", "Authorization": `Bearer ${SUPABASE_SERVICE_KEY}` },
            body: JSON.stringify({ action: "start", mint: token.mint_address, token_id: config.token_id }),
          });
          const scanStartData = await scanStartRes.json();

          if (scanStartData.success && scanStartData.scan_id) {
            log(`Scan started: ${scanStartData.total_holders} holders found`);
            
            let done = false;
            let iterations = 0;
            while (!done && iterations < 50) {
              iterations++;
              const processRes = await fetch(`${SUPABASE_URL}/functions/v1/scan-token-holders`, {
                method: "POST",
                headers: { "Content-Type": "application/json", "Authorization": `Bearer ${SUPABASE_SERVICE_KEY}` },
                body: JSON.stringify({
                  action: "process", scan_id: scanStartData.scan_id, mint: token.mint_address,
                  batch_size: 30, token_creation_time: scanStartData.token_creation_time,
                }),
              });
              const processData = await processRes.json();
              done = processData?.done === true;
              if (!done) await new Promise(r => setTimeout(r, 100));
            }

            // Get status with config for proper eligibility calculation
            const statusRes = await fetch(`${SUPABASE_URL}/functions/v1/scan-token-holders`, {
              method: "POST",
              headers: { "Content-Type": "application/json", "Authorization": `Bearer ${SUPABASE_SERVICE_KEY}` },
              body: JSON.stringify({
                action: "status",
                scan_id: scanStartData.scan_id,
                config: {
                  decay_period_days: config.decay_period_days || 7,
                  loyalty_min_hold_days: config.loyalty_min_hold_days || 7,
                  reentry_cooldown_hours: config.reentry_cooldown_hours || 24,
                },
              }),
            });
            const statusData = await statusRes.json();
            scanSuccess = true;
            activeHolders = statusData.eligibility?.active_holders || 0;
            
            // Sync to token_holders
            const { data: scanHolders } = await supabase
              .from("holder_scan_holders")
              .select("*")
              .eq("scan_id", scanStartData.scan_id)
              .eq("processed", true);
            
            if (scanHolders && scanHolders.length > 0) {
              await supabase.from("token_holders").delete().eq("token_id", config.token_id);
              const holdersToInsert = scanHolders.map((h: any) => ({
                token_id: config.token_id,
                wallet_address: h.wallet_address,
                balance: h.balance,
                percentage: h.percentage,
                first_buy_at: h.first_buy_at,
                last_buy_at: h.last_buy_at,
                last_sell_at: h.last_sell_at,
                last_activity_at: h.last_activity_at,
                total_bought: h.total_bought,
                total_sold: h.total_sold,
                buy_count: h.buy_count,
                sell_count: h.sell_count,
                holding_since: h.holding_since,
                days_held: h.days_held,
                last_full_exit_at: h.last_full_exit_at,
              }));
              await supabase.from("token_holders").insert(holdersToInsert);
              log(`Synced ${holdersToInsert.length} holders`);
            }
            
            log(`Scan completed: ${activeHolders} active holders`);
            
            // Log scan transaction
            await logTransaction(
              config.token_id, config.user_id, "scan",
              `Holder scan for ${flywheelMode}: ${activeHolders} eligible`,
              "completed",
              { 
                flywheel_mode: flywheelMode, 
                total_scanned: scanHolders?.length || 0, 
                active_holders: activeHolders,
                auto_triggered: true,
              }
            );
          }
        } catch (scanErr: any) {
          log(`Scan exception: ${scanErr.message}`);
        }

        // ============================================
        // STEP 4: Filter Eligible Holders (BEFORE any swap)
        // ============================================
        log(`Step 4: Filtering eligible holders for ${flywheelMode}...`);
        
        let { data: holders } = await supabase
          .from("token_holders")
          .select("*")
          .eq("token_id", config.token_id)
          .gt("balance", 0)
          .order("percentage", { ascending: false })
          .limit(100);

        if (!holders || holders.length === 0) {
          log("No holder data found - skipping");
          results.push({ config_id: config.id, token: token.symbol, status: "claimed_only", reason: "no_holders" });
          continue;
        }

        const decayDays = config.decay_period_days || 7;
        const loyaltyDays = config.loyalty_min_hold_days || 7;
        const reentryCooldown = config.reentry_cooldown_hours || 24;
        const pumpExcluded = await getPumpFunExcludedAddresses(token.mint_address, log);

        const eligibleHolders = holders.filter((h: any) => {
          if (isExcludedAddress(h.wallet_address)) return false;
          if (pumpExcluded.has(h.wallet_address)) return false;
          if (h.percentage > 50) return false;
          if (h.balance <= 0) return false;

          if (flywheelMode === "decay_reflections") {
            return h.days_held >= decayDays && h.sell_count === 0;
          } else if (flywheelMode === "loyalty") {
            return h.days_held >= loyaltyDays && h.sell_count === 0;
          } else if (flywheelMode === "reentry_penalty") {
            const hoursSinceLastSell = (h.days_since_last_sell || 0) * 24;
            return h.sell_count === 0 || hoursSinceLastSell > reentryCooldown;
          }
          return true;
        });

        // ============================================
        // EARLY EXIT: No eligible holders = stop here
        // ============================================
        if (eligibleHolders.length === 0) {
          log(`No eligible holders for ${flywheelMode} mode - skipping distribution`);
          
          await logTransaction(
            config.token_id, config.user_id, "auto_run",
            `Distribution skipped: no eligible holders for ${flywheelMode}`,
            "skipped",
            {
              reason: "no_eligible_holders",
              flywheel_mode: flywheelMode,
              total_holders: holders.length,
              filter_config: { decay_days: decayDays, loyalty_days: loyaltyDays, reentry_cooldown: reentryCooldown },
            }
          );

          results.push({
            config_id: config.id,
            token: token.symbol,
            status: "claimed_only",
            reason: "no_eligible_holders",
            total_holders: holders.length,
          });
          continue;
        }

        log(`${eligibleHolders.length} eligible holders for ${flywheelMode}`);

        // ============================================
        // STEP 4.5: Dev Split (if configured < 100%)
        // ============================================
        const rewardAllocationPct = config.reward_allocation_percentage ?? 100;
        const devSplitWallet = config.dev_split_wallet_address || null;
        let devSplitAmount = 0;
        let devSplitSignature: string | null = null;

        if (rewardAllocationPct < 100 && devSplitWallet && distributableSol > MIN_DISTRIBUTE_SOL) {
          const devSplitPct = (100 - rewardAllocationPct) / 100;
          devSplitAmount = distributableSol * devSplitPct * 0.95; // Leave 5% buffer for fees
          
          if (devSplitAmount >= 0.001) { // Minimum 0.001 SOL to send
            log(`Step 4.5: Sending ${(rewardAllocationPct < 100 ? 100 - rewardAllocationPct : 0)}% dev split: ${devSplitAmount.toFixed(6)} SOL to ${devSplitWallet.slice(0, 8)}...`);
            
            try {
              // Transfer SOL to dev wallet using execute-rewards with single recipient
              const devSplitRes = await fetch(`${SUPABASE_URL}/functions/v1/execute-rewards`, {
                method: "POST",
                headers: { "Content-Type": "application/json", "Authorization": `Bearer ${SUPABASE_SERVICE_KEY}` },
                body: JSON.stringify({
                  wallet_id: wallet.id,
                  token_id: config.token_id,
                  mint: token.mint_address,
                  amount_sol: devSplitAmount,
                  reward_token_mint: WSOL_MINT, // Send as native SOL
                  reward_token_symbol: "SOL",
                  reward_token_name: "Solana",
                  reward_token_logo: "https://raw.githubusercontent.com/solana-labs/token-list/main/assets/mainnet/So11111111111111111111111111111111111111112/logo.png",
                  eligible_holders: [{ wallet_address: devSplitWallet, percentage: 100, days_held: 0 }],
                  flywheel_mode: "dev_split",
                  skip_swap: true, // Don't swap, just send SOL
                }),
              });
              
              const devSplitData = await devSplitRes.json();
              
              if (devSplitData.success && devSplitData.distribution_results?.length > 0) {
                const result = devSplitData.distribution_results[0];
                if (result.signature) {
                  devSplitSignature = result.signature;
                  log(`Dev split sent: ${devSplitAmount.toFixed(6)} SOL, tx: ${devSplitSignature}`);
                  
                  await logTransaction(
                    config.token_id, config.user_id, "dev_split",
                    `Dev split: ${devSplitAmount.toFixed(6)} SOL (${100 - rewardAllocationPct}%) → ${devSplitWallet.slice(0, 8)}...`,
                    "success",
                    {
                      dev_wallet: devSplitWallet,
                      amount_sol: devSplitAmount,
                      percentage: 100 - rewardAllocationPct,
                      reward_allocation: rewardAllocationPct,
                    },
                    devSplitSignature || undefined,
                    devSplitAmount
                  );
                  
                  // Wait for confirmation
                  await new Promise(res => setTimeout(res, 2000));
                }
              } else {
                log(`Dev split failed: ${devSplitData.error || "Unknown error"}`);
              }
            } catch (devSplitErr: any) {
              log(`Dev split exception: ${devSplitErr.message}`);
            }
          }
        }

        // ============================================
        // STEP 5: Swap to Reward Token (ONLY if we have eligible holders)
        // ============================================
        let amountToDistribute = 0;
        let willDoSwap = false;
        let swappedTokenAmount = 0;

        if (isCustomRewardToken) {
          if (hasEnoughSolForSwap) {
            amountToDistribute = Math.min(distributableSol * 0.95, config.auto_run_amount_sol || distributableSol * 0.5);
            
            // Check if amount meets minimum SOL threshold BEFORE attempting swap
            if (amountToDistribute < MIN_DISTRIBUTE_SOL) {
              log(`Distribution amount too low: ${amountToDistribute.toFixed(6)} SOL < ${MIN_DISTRIBUTE_SOL} SOL minimum`);
              
              if (!hasExistingTokens) {
                await logTransaction(
                  config.token_id, config.user_id, "auto_run",
                  `Distribution skipped: amount below ${MIN_DISTRIBUTE_SOL} SOL threshold`,
                  "skipped",
                  { 
                    reason: "below_minimum_sol", 
                    amount_sol: amountToDistribute,
                    min_sol_threshold: MIN_DISTRIBUTE_SOL,
                    wallet_balance: solBalance,
                    eligible_holders: eligibleHolders.length 
                  }
                );
                results.push({ config_id: config.id, token: token.symbol, status: "skipped", reason: "below_minimum_sol" });
                continue;
              }
              // If we have existing tokens, skip swap but continue with token distribution
              log(`Skipping swap, will use existing ${rewardTokenSymbol} tokens`);
            } else {
              log(`Step 5: Getting swap quote for ${amountToDistribute.toFixed(4)} SOL to ${rewardTokenSymbol}...`);
              
              const quote = await getJupiterQuote(WSOL_MINT, rewardTokenMint!, Math.floor(amountToDistribute * 1e9), log);

              if (quote) {
                willDoSwap = true;
                swappedTokenAmount = parseInt(quote.outAmount) / Math.pow(10, quote.outputDecimals || 6);
                log(`Swap quote: ${amountToDistribute.toFixed(4)} SOL → ${swappedTokenAmount.toFixed(4)} ${rewardTokenSymbol}`);
                
                await logTransaction(
                  config.token_id, config.user_id, "swap_quote",
                  `Swap verified: ${amountToDistribute.toFixed(4)} SOL → ${swappedTokenAmount.toFixed(4)} ${rewardTokenSymbol}`,
                  "verified",
                  {
                    input_mint: WSOL_MINT, output_mint: rewardTokenMint,
                    input_amount: amountToDistribute, expected_output: swappedTokenAmount,
                    eligible_recipients: eligibleHolders.length,
                  }
                );
              } else {
                log(`No swap route available - will try existing tokens`);
              }
            }
          }

          if (!willDoSwap && !hasExistingTokens) {
            log(`No swap possible and no existing tokens - skipping`);
            results.push({ config_id: config.id, token: token.symbol, status: "swap_failed", reason: "no_route" });
            continue;
          }
        } else {
          if (!hasEnoughSolForSwap) {
            results.push({ config_id: config.id, token: token.symbol, status: "claimed_only", reason: "insufficient_sol" });
            continue;
          }
          amountToDistribute = Math.min(distributableSol * 0.95, config.auto_run_amount_sol || distributableSol * 0.5);
          
          // Check if SOL amount meets minimum threshold for direct distribution
          if (amountToDistribute < MIN_DISTRIBUTE_SOL) {
            log(`Distribution amount too low: ${amountToDistribute.toFixed(6)} SOL < ${MIN_DISTRIBUTE_SOL} SOL minimum`);
            await logTransaction(
              config.token_id, config.user_id, "auto_run",
              `Distribution skipped: amount below ${MIN_DISTRIBUTE_SOL} SOL threshold`,
              "skipped",
              { 
                reason: "below_minimum_sol", 
                amount_sol: amountToDistribute,
                min_sol_threshold: MIN_DISTRIBUTE_SOL,
                wallet_balance: solBalance,
                eligible_holders: eligibleHolders.length 
              }
            );
            results.push({ config_id: config.id, token: token.symbol, status: "skipped", reason: "below_minimum_sol" });
            continue;
          }
          
          log(`Step 5: Distributing SOL directly (no swap needed)`);
        }

        // ============================================
        // STEP 6: Pre-flight ATA Check
        // ============================================
        let ataExistingCount = eligibleHolders.length;
        let ataMissingCount = 0;
        let ataCreationCostSol = 0;

        if (isCustomRewardToken && rewardTokenMint) {
          log(`Step 6: Pre-flight ATA check...`);
          const recipientAddresses = eligibleHolders.map((h: any) => h.wallet_address);
          const ATA_RENT_LAMPORTS = 2_044_280;
          const existingATAs = new Set<string>();
          const missingATAs = new Set<string>();
          
          for (const walletAddr of recipientAddresses) {
            try {
              const ataRes = await fetch("https://api.mainnet-beta.solana.com", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  jsonrpc: "2.0", id: 1, method: "getTokenAccountsByOwner",
                  params: [walletAddr, { mint: rewardTokenMint }, { encoding: "jsonParsed" }],
                }),
              });
              const ataData = await ataRes.json();
              if (ataData.result?.value?.length > 0) {
                existingATAs.add(walletAddr);
              } else {
                missingATAs.add(walletAddr);
              }
            } catch {
              missingATAs.add(walletAddr);
            }
          }
          
          ataExistingCount = existingATAs.size;
          ataMissingCount = missingATAs.size;
          ataCreationCostSol = (ataMissingCount * ATA_RENT_LAMPORTS) / 1e9;
          log(`ATA Status: ${ataExistingCount} existing, ${ataMissingCount} need creation (~${ataCreationCostSol.toFixed(4)} SOL)`);
          
          // ============================================
          // EARLY EXIT: Check if we have enough SOL for ATA + fees + distribution
          // ============================================
          const totalRequired = ataCreationCostSol + MIN_SOL_RESERVE + 0.005; // ATAs + reserve + tx fees
          if (solBalance < totalRequired && !hasExistingTokens) {
            log(`Insufficient balance: have ${solBalance.toFixed(4)} SOL, need ~${totalRequired.toFixed(4)} SOL for ATAs + fees`);
            
            await logTransaction(
              config.token_id, config.user_id, "distribution",
              `Insufficient balance for distribution`,
              "skipped",
              {
                reason: "insufficient_balance",
                wallet_balance: solBalance,
                ata_cost: ataCreationCostSol,
                total_required: totalRequired,
                shortfall_sol: totalRequired - solBalance,
                eligible_holders: eligibleHolders.length,
                ata_missing: ataMissingCount,
                flywheel_mode: flywheelMode,
              }
            );
            
            results.push({
              config_id: config.id,
              token: token.symbol,
              status: "skipped",
              reason: "insufficient_balance",
              balance: solBalance,
              required: totalRequired,
            });
            continue;
          }
        }

        // ============================================
        // STEP 7: Execute Distribution
        // ============================================
        log(`Step 7: Distributing rewards...`);
        
        const totalPercentage = eligibleHolders.reduce((sum: number, h: any) => sum + h.percentage, 0);
        const lamportsToDistribute = amountToDistribute > 0 ? Math.floor(amountToDistribute * 1e9) : 0;

        const recipients = eligibleHolders.map((h: any) => ({
          address: h.wallet_address,
          amount_lamports: lamportsToDistribute > 0 
            ? Math.floor((h.percentage / totalPercentage) * lamportsToDistribute)
            : Math.floor((h.percentage / totalPercentage) * 1000000),
          percentage_weight: h.percentage / totalPercentage,
        })).filter((r: any) => r.percentage_weight > 0.0001);

        log(`Distributing to ${recipients.length} recipients`);

        const MAX_DISTRIBUTION_RETRIES = 3;
        let distributionAttempt = 0;
        let pendingRecipients = [...recipients];
        let allSuccessful: string[] = [];
        let allFailed: string[] = [];
        let lastError: string | null = null;
        let distributionComplete = false;

        while (pendingRecipients.length > 0 && distributionAttempt < MAX_DISTRIBUTION_RETRIES) {
          distributionAttempt++;
          
          if (distributionAttempt > 1) {
            log(`Retry ${distributionAttempt}/${MAX_DISTRIBUTION_RETRIES}...`);
            await new Promise(r => setTimeout(r, 2000));
          }

          try {
            const executeRes = await fetch(`${SUPABASE_URL}/functions/v1/execute-rewards`, {
              method: "POST",
              headers: { "Content-Type": "application/json", "Authorization": `Bearer ${SUPABASE_SERVICE_KEY}` },
              body: JSON.stringify({
                wallet_id: wallet.id,
                recipients: pendingRecipients,
                token_id: config.token_id,
                flywheel_type: `auto_${flywheelMode}`,
                network: "mainnet-beta",
                user_id: token.user_id, // Use token owner's user_id for validation
                auto_triggered: true,
                flywheel_mode: flywheelMode,
                reward_token_mint: rewardTokenMint,
                reward_token_symbol: rewardTokenSymbol,
                reward_token_name: config.reward_token_name || rewardTokenSymbol,
                reward_token_logo: config.reward_token_logo || null,
                skip_swap: !willDoSwap && isCustomRewardToken,
                existing_token_balance: existingTokenBalance,
                existing_token_decimals: tokenDecimals,
              }),
            });

            const executeData = await executeRes.json();
            log(`Execute response: success=${executeData.success}, successful=${executeData.successful}, failed=${executeData.failed}, skipped=${executeData.skipped}`);
            
            // Use numeric counts from response (not arrays)
            const successfulCount = executeData.successful || 0;
            const failedCount = executeData.failed || 0;
            const skippedCount = executeData.skipped || 0;
            
            // Build successful/failed arrays from results if available
            if (executeData.results && Array.isArray(executeData.results)) {
              for (const r of executeData.results) {
                if (r.signature) {
                  allSuccessful.push(r.recipient);
                } else if (r.status === "skipped") {
                  // Skipped is OK, not a failure
                } else {
                  allFailed.push(r.recipient);
                }
              }
            } else {
              // Fallback: use counts to estimate
              for (let i = 0; i < successfulCount && i < pendingRecipients.length; i++) {
                allSuccessful.push(pendingRecipients[i].address);
              }
            }
            
            if (executeData.error) lastError = executeData.error;
            
            // If success and all processed, we're done
            if (executeData.success && (successfulCount + failedCount + skippedCount) >= pendingRecipients.length) {
              pendingRecipients = [];
              distributionComplete = true;
              break;
            }
            
            // If partial, filter out successful ones
            if (executeData.results) {
              const processedAddresses = new Set(executeData.results.map((r: any) => r.recipient));
              pendingRecipients = pendingRecipients.filter(r => !processedAddresses.has(r.address));
            } else {
              pendingRecipients = [];
              distributionComplete = executeData.success;
            }
          } catch (fetchErr: any) {
            log(`Distribution error: ${fetchErr.message}`);
            lastError = fetchErr.message;
          }
        }

        const totalRecipients = recipients.length;
        const successCount = allSuccessful.length;
        const failedCount = allFailed.length;
        const pendingCount = pendingRecipients.length;
        const successRate = totalRecipients > 0 ? ((successCount / totalRecipients) * 100).toFixed(1) : "0";

        log(`=== DISTRIBUTION SUMMARY ===`);
        log(`Success: ${successCount}/${totalRecipients} (${successRate}%)`);
        if (lastError) log(`Last error: ${lastError}`);

        const isRealSuccess = distributionComplete && successCount > 0 && failedCount === 0 && pendingCount === 0;
        const isPartialSuccess = successCount > 0 && (failedCount > 0 || pendingCount > 0);
        
        await logTransaction(
          config.token_id, config.user_id, "distribution",
          isRealSuccess
            ? `Distributed to ${successCount}/${totalRecipients} holders`
            : isPartialSuccess
              ? `Partial: ${successCount}/${totalRecipients} successful`
              : `Failed: ${lastError || "No holders received rewards"}`,
          isRealSuccess ? "success" : (isPartialSuccess ? "partial" : "failed"),
          {
            flywheel_mode: flywheelMode, reward_token: rewardTokenSymbol,
            total_recipients: totalRecipients, successful_count: successCount,
            failed_count: failedCount, success_rate: successRate,
            amount_sol: amountToDistribute, last_error: lastError,
          },
          undefined,
          isRealSuccess ? amountToDistribute : undefined
        );

        if (successCount > 0) {
          await supabase.from("flywheel_configs").update({ last_auto_run_at: new Date().toISOString() }).eq("id", config.id);
        }

        results.push({
          config_id: config.id,
          token: token.symbol,
          status: isRealSuccess ? "distributed" : (isPartialSuccess ? "partial" : "failed"),
          distributed_sol: amountToDistribute,
          reward_token: rewardTokenSymbol,
          successful: successCount,
          failed: failedCount,
        });
      } catch (err: any) {
        log(`Error: ${err.message}`);
        results.push({ config_id: config.id, status: "error", error: err.message });
      }
    }

    log(`Completed. Processed ${results.length} configurations`);

    return new Response(JSON.stringify({ success: true, processed: results.length, results, logs }), {
      status: 200,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (err: any) {
    log(`Fatal error: ${err.message}`);
    return new Response(JSON.stringify({ error: err.message, logs }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
