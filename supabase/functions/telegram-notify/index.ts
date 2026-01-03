import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

const TELEGRAM_BOT_TOKEN = Deno.env.get('TELEGRAM_BOT_TOKEN');
const TELEGRAM_CHANNEL_ID = Deno.env.get('TELEGRAM_CHANNEL_ID');
const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;

// External image URL for distribution notifications
const REWARDS_IMAGE_URL = 'https://i.postimg.cc/BvYDrznB/Design-Studio-2026-01-02-2.png';
interface DistributionData {
  tokenId: string;
  tokenName: string;
  tokenSymbol: string;
  tokenMint: string;
  tokenImage?: string;
  rewardTokenSymbol: string;
  rewardTokenMint: string;
  totalAmount: number;
  recipientCount: number;
  successCount: number;
  failedCount: number;
  transactions: Array<{
    recipient: string;
    amount: number;
    txSignature?: string;
    status: string;
  }>;
  batchSignatures?: string[]; // Array of batch transaction signatures
  isAutoRun: boolean;
  totalValueUsd?: number;
  devWallet: string;
}

// Escape special characters for Telegram MarkdownV2
function escapeMarkdown(text: string): string {
  return text.replace(/([_*\[\]()~`>#+\-=|{}.!\\])/g, '\\$1');
}

// Shorten wallet address for display
function shortenAddress(address: string): string {
  if (!address || address.length < 10) return address;
  return `${address.slice(0, 4)}...${address.slice(-4)}`;
}

// Format number with proper decimals
function formatAmount(amount: number, decimals: number = 6): string {
  if (amount >= 1) {
    return amount.toFixed(4);
  } else if (amount >= 0.0001) {
    return amount.toFixed(6);
  } else {
    return amount.toExponential(2);
  }
}

// Build distribution notification message - clean, professional format
function buildDistributionMessage(data: DistributionData): string {
  const typeLabel = data.isAutoRun ? 'Auto' : 'Manual';
  
  // Token page URL on Rewarder.Fun (only for registered tokens)
  const isExternalToken = data.tokenId === 'external' || !data.tokenId;
  const tokenPageUrl = isExternalToken ? null : `https://rewarder.fun/token/${data.tokenId}`;
  
  // Format amount
  const formattedAmount = data.totalAmount.toLocaleString('en-US', { 
    minimumFractionDigits: 4, 
    maximumFractionDigits: 4 
  });
  
  // Use real token name
  const displayTokenName = (data.tokenName && data.tokenName !== 'Unknown Token' && data.tokenName !== 'TOKEN')
    ? data.tokenName
    : `Token ${data.tokenMint ? data.tokenMint.slice(0, 8) : 'Unknown'}...`;
  
  const displayTokenSymbol = (data.tokenSymbol && data.tokenSymbol !== '???' && data.tokenSymbol !== 'TOKEN')
    ? data.tokenSymbol
    : (data.tokenMint ? data.tokenMint.slice(0, 6) : 'TKN');
  
  // Get unique transaction signatures
  const derivedSigs = Array.from(
    new Set(
      (data.transactions || [])
        .map((t) => t.txSignature)
        .filter((sig): sig is string => typeof sig === 'string' && sig.length > 0)
    )
  );
  const signatures = (data.batchSignatures && data.batchSignatures.length > 0)
    ? data.batchSignatures
    : derivedSigs;

  // Build clean message
  let message = `*${escapeMarkdown(displayTokenName)}* \\($${escapeMarkdown(displayTokenSymbol)}\\)

*Reward Distribution*

Amount: \`${escapeMarkdown(formattedAmount)} ${escapeMarkdown(data.rewardTokenSymbol)}\`
Recipients: \`${data.successCount}/${data.recipientCount}\`
Mode: _${typeLabel}_
Wallet: \`${escapeMarkdown(shortenAddress(data.devWallet))}\``;

  // Add transactions
  if (signatures.length > 0) {
    const txLinks = signatures.map((sig, index) => {
      const txUrl = `https://solscan.io/tx/${sig}`;
      return `[TX${index + 1}](${txUrl})`;
    });
    message += `

Transactions: ${txLinks.join(' • ')}`;
  }

  // Add links
  message += `

[View Token](https://solscan.io/token/${data.tokenMint})`;
  
  if (tokenPageUrl) {
    message += ` • [Dashboard](${escapeMarkdown(tokenPageUrl)})`;
  }

  message += `

—
[rewarder\\.fun](https://rewarder.fun)`;

  return message;
}

// Build compact caption for photo
function buildDistributionCaption(data: DistributionData): string {
  const typeLabel = data.isAutoRun ? 'Auto' : 'Manual';

  const formattedAmount = data.totalAmount.toLocaleString('en-US', {
    minimumFractionDigits: 4,
    maximumFractionDigits: 4,
  });

  const displayTokenName = (data.tokenName && data.tokenName !== 'Unknown Token' && data.tokenName !== 'TOKEN')
    ? data.tokenName
    : `Token ${data.tokenMint ? data.tokenMint.slice(0, 8) : 'Unknown'}...`;

  const displayTokenSymbol = (data.tokenSymbol && data.tokenSymbol !== '???' && data.tokenSymbol !== 'TOKEN')
    ? data.tokenSymbol
    : (data.tokenMint ? data.tokenMint.slice(0, 6) : 'TKN');

  // Get unique transaction signatures
  const derivedSigs = Array.from(
    new Set(
      (data.transactions || [])
        .map((t) => t.txSignature)
        .filter((sig): sig is string => typeof sig === 'string' && sig.length > 0)
    )
  );
  const signatures = (data.batchSignatures && data.batchSignatures.length > 0)
    ? data.batchSignatures
    : derivedSigs;

  let caption = `*${escapeMarkdown(displayTokenName)}* \\($${escapeMarkdown(displayTokenSymbol)}\\)

Amount: \`${escapeMarkdown(formattedAmount)} ${escapeMarkdown(data.rewardTokenSymbol)}\`
Recipients: \`${data.successCount}/${data.recipientCount}\`
Mode: _${typeLabel}_`;

  // Add TX links if they fit
  if (signatures.length > 0 && signatures.length <= 5) {
    const txLinks = signatures.map((sig, index) => {
      const txUrl = `https://solscan.io/tx/${sig}`;
      return `[TX${index + 1}](${txUrl})`;
    });
    caption += `

${txLinks.join(' • ')}`;
  } else if (signatures.length > 5) {
    caption += `

_${signatures.length} transactions_`;
  }

  caption += `

[rewarder\\.fun](https://rewarder.fun)`;

  return caption;
}
// Format market cap for display
function formatMarketCap(mcap: number): string {
  if (mcap >= 1000000000) {
    return `${(mcap / 1000000000).toFixed(1)}B`;
  } else if (mcap >= 1000000) {
    return `${(mcap / 1000000).toFixed(1)}M`;
  } else if (mcap >= 1000) {
    return `${(mcap / 1000).toFixed(1)}K`;
  }
  return mcap.toFixed(0);
}

// Build trending tokens message for pinned post - styled like reference
function buildTrendingMessage(
  globalStats: {
    totalTokens: number;
    totalDistributions: number;
    totalSolDistributed: number;
    totalHolders: number;
    activeAutoRuns: number;
  },
  tokens: Array<{
    id: string;
    name: string;
    symbol: string;
    mint: string;
    totalDistributed: number;
    distributionCount: number;
    holders: number;
    imageUrl?: string;
    price?: number;
    mcap?: number;
    volume24h?: number;
    priceChange24h?: number;
    autoRunEnabled?: boolean;
  }>
): string {
  const now = new Date();
  const dateStr = now.toISOString().split('T')[0];
  const timeStr = now.toISOString().split('T')[1].slice(0, 5);
  
  // Global Stats Section
  let message = `🚀 *Platform Stats*
╔══════════════════════════
║ 📊 Tokens: *${globalStats.totalTokens}*
║ 💸 Distributions: *${globalStats.totalDistributions}*
║ 💰 Total Sent: *${escapeMarkdown(formatAmount(globalStats.totalSolDistributed))} SOL*
║ 👥 Holders: *${globalStats.totalHolders}*
║ ⚡ Auto\\-Run Active: *${globalStats.activeAutoRuns}*
╚══════════════════════════

`;

  // Tokens Section
  message += `🏆 *Trending Tokens*

`;

  if (tokens.length === 0) {
    message += `_No tokens registered yet_\n`;
  } else {
    tokens.forEach((token, index) => {
      const tokenPageUrl = `https://rewarder.fun/token/${token.id}`;
      const solDistributed = token.totalDistributed > 0 
        ? escapeMarkdown(formatAmount(token.totalDistributed))
        : '0';
      
      // Token header with rank, name, symbol
      const rankEmoji = index === 0 ? '🥇' : index === 1 ? '🥈' : index === 2 ? '🥉' : `${index + 1}\\.`;
      const autoRunBadge = token.autoRunEnabled ? ' ⚡' : '';
      
      message += `${rankEmoji} *${escapeMarkdown(token.name)}*${autoRunBadge}
`;
      
      // Price and market data line
      if (token.price && token.mcap) {
        const priceFormatted = token.price < 0.0001 
          ? escapeMarkdown(token.price.toExponential(2))
          : escapeMarkdown(token.price.toFixed(6));
        const mcapFormatted = escapeMarkdown(formatMarketCap(token.mcap));
        const changeStr = token.priceChange24h !== undefined 
          ? ` \\(${token.priceChange24h >= 0 ? '\\+' : ''}${escapeMarkdown(token.priceChange24h.toFixed(1))}%\\)`
          : '';
        
        message += `   📈 $${priceFormatted}${changeStr} · MC: $${mcapFormatted}
`;
      }
      
      // Holders and volume line  
      message += `   👥 ${token.holders} holders`;
      if (token.volume24h && token.volume24h > 0) {
        message += ` · Vol: $${escapeMarkdown(formatMarketCap(token.volume24h))}`;
      }
      message += `
`;
      
      // Distribution stats line
      message += `   🎁 ${token.distributionCount} dist · ${solDistributed} SOL sent
`;
      
      // Links
      message += `   [Solscan](https://solscan.io/token/${token.mint}) \\| [Stats](${escapeMarkdown(tokenPageUrl)})

`;
    });
  }

  message += `—
_Updated ${escapeMarkdown(dateStr)} ${escapeMarkdown(timeStr)} UTC_
[rewarder\\.fun](https://rewarder.fun)`;

  return message;
}

// Send Rewards Sent image with caption to Telegram using external URL
async function sendTelegramRewardsPhoto(caption: string): Promise<{ ok: boolean; result?: any; error?: string }> {
  if (!TELEGRAM_BOT_TOKEN || !TELEGRAM_CHANNEL_ID) {
    console.error('Telegram credentials not configured');
    return { ok: false, error: 'Telegram credentials not configured' };
  }

  try {
    console.log('[telegram-notify] Sending rewards image from URL');

    const response = await fetch(`https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/sendPhoto`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: TELEGRAM_CHANNEL_ID,
        photo: REWARDS_IMAGE_URL,
        caption: caption,
        parse_mode: 'MarkdownV2',
      }),
    });

    const result = await response.json();
    console.log('Telegram sendPhoto response:', JSON.stringify(result));

    if (!result.ok) {
      console.error('Telegram API error:', result.description);
      return { ok: false, error: result.description };
    }

    return { ok: true, result: result.result };
  } catch (error: unknown) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    console.error('Error sending Telegram photo:', error);
    return { ok: false, error: errorMessage };
  }
}

// Send message to Telegram
async function sendTelegramMessage(text: string, parseMode: string = 'MarkdownV2'): Promise<{ ok: boolean; result?: any; error?: string }> {
  if (!TELEGRAM_BOT_TOKEN || !TELEGRAM_CHANNEL_ID) {
    console.error('Telegram credentials not configured');
    return { ok: false, error: 'Telegram credentials not configured' };
  }

  try {
    const response = await fetch(`https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: TELEGRAM_CHANNEL_ID,
        text,
        parse_mode: parseMode,
        disable_web_page_preview: true,
      }),
    });

    const result = await response.json();
    console.log('Telegram sendMessage response:', JSON.stringify(result));
    
    if (!result.ok) {
      console.error('Telegram API error:', result.description);
      return { ok: false, error: result.error };
    }

    return { ok: true, result: result.result };
  } catch (error: unknown) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    console.error('Error sending Telegram message:', error);
    return { ok: false, error: errorMessage };
  }
}

// Pin a message in the channel
async function pinMessage(messageId: number): Promise<boolean> {
  if (!TELEGRAM_BOT_TOKEN || !TELEGRAM_CHANNEL_ID) {
    return false;
  }

  try {
    const response = await fetch(`https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/pinChatMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: TELEGRAM_CHANNEL_ID,
        message_id: messageId,
        disable_notification: true,
      }),
    });

    const result = await response.json();
    console.log('Telegram pinMessage response:', JSON.stringify(result));
    return result.ok;
  } catch (error) {
    console.error('Error pinning message:', error);
    return false;
  }
}

// Edit an existing message
async function editMessage(messageId: number, text: string): Promise<boolean> {
  if (!TELEGRAM_BOT_TOKEN || !TELEGRAM_CHANNEL_ID) {
    return false;
  }

  try {
    const response = await fetch(`https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/editMessageText`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: TELEGRAM_CHANNEL_ID,
        message_id: messageId,
        text,
        parse_mode: 'MarkdownV2',
        disable_web_page_preview: true,
      }),
    });

    const result = await response.json();
    console.log('Telegram editMessage response:', JSON.stringify(result));
    return result.ok;
  } catch (error) {
    console.error('Error editing message:', error);
    return false;
  }
}

// Get global platform stats
async function getGlobalStats(supabase: any): Promise<{
  totalTokens: number;
  totalDistributions: number;
  totalSolDistributed: number;
  totalHolders: number;
  activeAutoRuns: number;
}> {
  const { data: tokens } = await supabase.from('tokens').select('id');
  const { data: distributions } = await supabase
    .from('flywheel_transactions')
    .select('amount_sol')
    .eq('flywheel_type', 'distribution')
    .eq('status', 'success');
  const { data: holders } = await supabase
    .from('token_holders')
    .select('wallet_address');
  const { data: autoRuns } = await supabase
    .from('flywheel_configs')
    .select('id')
    .eq('auto_run_enabled', true);

  const uniqueHolders = new Set((holders || []).map((h: any) => h.wallet_address));
  const totalSol = (distributions || []).reduce((sum: number, d: any) => sum + (d.amount_sol || 0), 0);

  return {
    totalTokens: tokens?.length || 0,
    totalDistributions: distributions?.length || 0,
    totalSolDistributed: totalSol,
    totalHolders: uniqueHolders.size,
    activeAutoRuns: autoRuns?.length || 0,
  };
}

// Get all registered tokens from database with price data
async function getAllTokens(supabase: any): Promise<any[]> {
  // Get all tokens with their distribution stats
  const { data: tokens, error: tokensError } = await supabase
    .from('tokens')
    .select('id, name, symbol, mint_address, image_url, created_at')
    .order('created_at', { ascending: false });

  if (tokensError) {
    console.error('Error fetching tokens:', tokensError);
    return [];
  }

  if (!tokens || tokens.length === 0) {
    return [];
  }

  // Get distribution stats for all tokens
  const { data: distributionStats, error: distError } = await supabase
    .from('flywheel_transactions')
    .select('token_id, amount_sol')
    .eq('flywheel_type', 'distribution')
    .eq('status', 'success');

  if (distError) {
    console.error('Error fetching distribution stats:', distError);
  }

  // Get holder counts for all tokens
  const tokenIds = tokens.map((t: any) => t.id);
  const { data: holderStats, error: holderError } = await supabase
    .from('token_holder_stats')
    .select('token_id, total_holders')
    .in('token_id', tokenIds);

  if (holderError) {
    console.error('Error fetching holder stats:', holderError);
  }

  // Get flywheel configs for auto-run status
  const { data: flywheelConfigs } = await supabase
    .from('flywheel_configs')
    .select('token_id, auto_run_enabled')
    .in('token_id', tokenIds);

  // Build token stats
  const tokenStatsMap: { [key: string]: { distributionCount: number; totalDistributed: number } } = {};
  for (const tx of distributionStats || []) {
    if (!tokenStatsMap[tx.token_id]) {
      tokenStatsMap[tx.token_id] = { distributionCount: 0, totalDistributed: 0 };
    }
    tokenStatsMap[tx.token_id].distributionCount += 1;
    tokenStatsMap[tx.token_id].totalDistributed += tx.amount_sol || 0;
  }

  const holderMap: { [key: string]: number } = {};
  for (const stat of holderStats || []) {
    holderMap[stat.token_id] = stat.total_holders || 0;
  }

  const autoRunMap: { [key: string]: boolean } = {};
  for (const config of flywheelConfigs || []) {
    autoRunMap[config.token_id] = config.auto_run_enabled;
  }

  // Fetch price data for each token from DexScreener (fast, no API key needed)
  const tokenPricePromises = tokens.map(async (token: any) => {
    try {
      const response = await fetch(`https://api.dexscreener.com/latest/dex/tokens/${token.mint_address}`);
      if (response.ok) {
        const data = await response.json();
        const pair = data.pairs?.[0];
        if (pair) {
          return {
            mint: token.mint_address,
            price: parseFloat(pair.priceUsd) || 0,
            mcap: pair.marketCap || pair.fdv || 0,
            volume24h: pair.volume?.h24 || 0,
            priceChange24h: pair.priceChange?.h24 || 0,
          };
        }
      }
    } catch (e) {
      console.log(`Failed to fetch price for ${token.mint_address}`);
    }
    return null;
  });

  const priceResults = await Promise.all(tokenPricePromises);
  const priceMap: { [key: string]: any } = {};
  for (const result of priceResults) {
    if (result) {
      priceMap[result.mint] = result;
    }
  }

  // Map tokens with stats
  const result = tokens.map((token: any) => ({
    id: token.id,
    name: token.name || 'Unknown',
    symbol: token.symbol || '???',
    mint: token.mint_address,
    imageUrl: token.image_url,
    totalDistributed: tokenStatsMap[token.id]?.totalDistributed || 0,
    distributionCount: tokenStatsMap[token.id]?.distributionCount || 0,
    holders: holderMap[token.id] || 0,
    autoRunEnabled: autoRunMap[token.id] || false,
    price: priceMap[token.mint_address]?.price,
    mcap: priceMap[token.mint_address]?.mcap,
    volume24h: priceMap[token.mint_address]?.volume24h,
    priceChange24h: priceMap[token.mint_address]?.priceChange24h,
  }));

  // Sort by distribution count (most active first), then by creation date
  return result.sort((a: any, b: any) => {
    if (b.distributionCount !== a.distributionCount) {
      return b.distributionCount - a.distributionCount;
    }
    return b.totalDistributed - a.totalDistributed;
  });
}

Deno.serve(async (req) => {
  // Handle CORS
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);
    const body = await req.json();
    const { action, data, pinnedMessageId } = body;

    console.log(`[telegram-notify] Action: ${action}`);

    if (action === 'distribution') {
      const dist = data as DistributionData;
      const fullMessage = buildDistributionMessage(dist);

      const MAX_CAPTION_CHARS = 950;
      const caption = fullMessage.length <= MAX_CAPTION_CHARS
        ? fullMessage
        : buildDistributionCaption(dist);

      // Send photo with caption (image is bundled with this function)
      const photoResult = await sendTelegramRewardsPhoto(caption);

      if (!photoResult.ok) {
        // Fallback to text-only message if photo fails
        console.log('[telegram-notify] Photo failed, falling back to text message');
        const textResult = await sendTelegramMessage(fullMessage);

        if (!textResult.ok) {
          return new Response(JSON.stringify({
            success: false,
            error: textResult.error,
          }), {
            status: 500,
            headers: { ...corsHeaders, 'Content-Type': 'application/json' },
          });
        }

        return new Response(JSON.stringify({
          success: true,
          messageId: textResult.result?.message_id,
          fallback: true,
        }), {
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      // Always send a single message - no follow-up needed
      // The caption already includes all TX links

      return new Response(JSON.stringify({
        success: true,
        messageId: photoResult.result?.message_id,
        captionTrimmed: caption !== fullMessage,
      }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });

    } else if (action === 'update_trending') {
      // Get global stats and trending tokens
      const [globalStats, trendingTokens] = await Promise.all([
        getGlobalStats(supabase),
        getAllTokens(supabase),
      ]);
      const message = buildTrendingMessage(globalStats, trendingTokens);

      if (pinnedMessageId) {
        // Edit existing pinned message
        const success = await editMessage(pinnedMessageId, message);
        return new Response(JSON.stringify({ 
          success,
          messageId: pinnedMessageId 
        }), {
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      } else {
        // Send new message and pin it
        const result = await sendTelegramMessage(message);
        
        if (result.ok && result.result?.message_id) {
          await pinMessage(result.result.message_id);
          return new Response(JSON.stringify({ 
            success: true, 
            messageId: result.result.message_id 
          }), {
            headers: { ...corsHeaders, 'Content-Type': 'application/json' },
          });
        }
        
        return new Response(JSON.stringify({ 
          success: false, 
          error: result.error 
        }), {
          status: 500,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

    } else if (action === 'test') {
      // Test message - clean style
      const testMessage = `*REWARDER BOT* ●

Bot connected and monitoring distributions\\.

—
[rewarder\\.fun](https://rewarder.fun)`;
      const result = await sendTelegramMessage(testMessage);
      
      return new Response(JSON.stringify({ 
        success: result.ok, 
        error: result.error 
      }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    return new Response(JSON.stringify({ 
      error: 'Invalid action' 
    }), {
      status: 400,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });

  } catch (error: unknown) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    console.error('[telegram-notify] Error:', error);
    return new Response(JSON.stringify({ 
      error: errorMessage 
    }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});
