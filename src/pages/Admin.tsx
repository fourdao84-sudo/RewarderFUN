import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Navbar } from "@/components/layout/Navbar";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { ScrollArea } from "@/components/ui/scroll-area";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { toast } from "@/hooks/use-toast";
import {
  SpinnerGap as Loader2,
  ArrowsClockwise as RefreshCw,
  ShieldCheck as Shield,
  CurrencyDollar as Coins,
  Wallet,
  Play,
  Square,
  ArrowSquareOut as ExternalLink,
  Clock,
  Users,
  Copy,
  Check,
  Database,
  Lightning as Zap,
} from "@phosphor-icons/react";

interface TokenWithWallet {
  id: string;
  mint_address: string;
  name: string | null;
  symbol: string | null;
  created_at: string;
  wallet: {
    id: string;
    wallet_address: string;
  } | null;
  profile: {
    username: string;
  } | null;
  config: {
    id: string;
    auto_run_enabled: boolean;
    auto_run_amount_sol: number;
    last_auto_run_at: string | null;
    reflections_enabled: boolean;
    decay_reflections_enabled: boolean;
    loyalty_enabled: boolean;
    reentry_penalty_enabled: boolean;
    loyalty_min_hold_days: number;
    decay_period_days: number;
  } | null;
}

interface WalletWithProfile {
  id: string;
  wallet_address: string;
  network: string;
  created_at: string;
  user_id: string;
  profile: {
    username: string;
    email_2fa_enabled: boolean;
  } | null;
  user_email: string | null;
}

const Admin = () => {
  const { user, loading: authLoading } = useAuth();
  const navigate = useNavigate();
  const [tokens, setTokens] = useState<TokenWithWallet[]>([]);
  const [loading, setLoading] = useState(true);
  const [isAdmin, setIsAdmin] = useState(false);
  const [copied, setCopied] = useState<string | null>(null);

  const [wallets, setWallets] = useState<WalletWithProfile[]>([]);
  const [activeTab, setActiveTab] = useState<"tokens" | "wallets">("tokens");

  useEffect(() => {
    if (!authLoading && user) {
      checkAdmin();
    } else if (!authLoading && !user) {
      navigate("/auth");
    }
  }, [user, authLoading]);

  const checkAdmin = async () => {
    if (!user) return;
    
    try {
      // Server-side admin verification via Edge Function
      const { data: sessionData } = await supabase.auth.getSession();
      const accessToken = sessionData?.session?.access_token;
      
      if (!accessToken) {
        toast({ title: "Access Denied", description: "Not authenticated", variant: "destructive" });
        navigate("/dashboard");
        return;
      }

      const response = await supabase.functions.invoke("verify-admin", {
        headers: {
          Authorization: `Bearer ${accessToken}`,
        },
      });
      
      if (response.error || !response.data?.is_admin) {
        console.log("[Admin] Access denied:", response.error?.message || "Not an admin");
        toast({ title: "Access Denied", description: "Admin only", variant: "destructive" });
        navigate("/dashboard");
        return;
      }
      
      console.log("[Admin] Server-side admin verification successful");
      setIsAdmin(true);
      loadTokens();
      loadWallets();
    } catch (err: any) {
      console.error("[Admin] Verification error:", err);
      toast({ title: "Access Denied", description: "Verification failed", variant: "destructive" });
      navigate("/dashboard");
    }
  };

  const loadTokens = async () => {
    setLoading(true);
    
    // Fetch all tokens
    const { data: tokensData, error } = await supabase
      .from("tokens")
      .select("*")
      .order("created_at", { ascending: false });

    if (error) {
      toast({ title: "Error loading tokens", description: error.message, variant: "destructive" });
      setLoading(false);
      return;
    }

    // Enrich with wallet, profile, and config
    const enriched: TokenWithWallet[] = [];
    
    for (const token of tokensData || []) {
      // Get wallet
      const { data: walletData } = await supabase
        .from("wallets")
        .select("id, wallet_address")
        .eq("id", token.wallet_id)
        .maybeSingle();

      // Get profile
      const { data: profileData } = await supabase
        .from("profiles")
        .select("username")
        .eq("user_id", token.user_id)
        .maybeSingle();

      // Get flywheel config
      const { data: configData } = await supabase
        .from("flywheel_configs")
        .select("*")
        .eq("token_id", token.id)
        .maybeSingle();

      enriched.push({
        ...token,
        wallet: walletData || null,
        profile: profileData || null,
        config: configData || null,
      });
    }

    setTokens(enriched);
    setLoading(false);
  };

  const loadWallets = async () => {
    // Fetch all wallets
    const { data: walletsData, error } = await supabase
      .from("wallets")
      .select("*")
      .order("created_at", { ascending: false });

    if (error) {
      console.error("[Admin] Error loading wallets:", error);
      return;
    }

    // Enrich with profile info
    const enrichedWallets: WalletWithProfile[] = [];
    
    for (const wallet of walletsData || []) {
      // Get profile
      const { data: profileData } = await supabase
        .from("profiles")
        .select("username, email_2fa_enabled")
        .eq("user_id", wallet.user_id)
        .maybeSingle();

      enrichedWallets.push({
        ...wallet,
        profile: profileData || null,
        user_email: null, // We can't access auth.users from client
      });
    }

    setWallets(enrichedWallets);
  };

  const toggleAutoRun = async (configId: string, currentState: boolean) => {
    const { error } = await supabase
      .from("flywheel_configs")
      .update({ 
        auto_run_enabled: !currentState,
        auto_run_started_at: !currentState ? new Date().toISOString() : null,
      })
      .eq("id", configId);

    if (error) {
      toast({ title: "Error toggling auto run", description: error.message, variant: "destructive" });
    } else {
      toast({ title: !currentState ? "Auto run enabled" : "Auto run disabled" });
      loadTokens();
    }
  };

  const getActiveMode = (config: TokenWithWallet["config"]): string => {
    if (!config) return "Not Configured";
    if (config.reflections_enabled) return "Reflections";
    if (config.decay_reflections_enabled) return "Decay";
    if (config.loyalty_enabled) return "Loyalty";
    if (config.reentry_penalty_enabled) return "Re-Entry";
    return "None";
  };

  const getModeColor = (mode: string): string => {
    switch (mode) {
      case "Reflections": return "text-yellow-500 bg-yellow-500/10 border-yellow-500/30";
      case "Decay": return "text-orange-500 bg-orange-500/10 border-orange-500/30";
      case "Loyalty": return "text-blue-500 bg-blue-500/10 border-blue-500/30";
      case "Re-Entry": return "text-red-500 bg-red-500/10 border-red-500/30";
      case "Not Configured": return "text-gray-500 bg-gray-500/10 border-gray-500/30";
      default: return "text-muted-foreground bg-muted/10 border-border";
    }
  };

  const formatTime = (dateStr: string | null) => {
    if (!dateStr) return "-";
    const diff = Date.now() - new Date(dateStr).getTime();
    if (diff < 60000) return "just now";
    if (diff < 3600000) return `${Math.floor(diff / 60000)}m ago`;
    if (diff < 86400000) return `${Math.floor(diff / 3600000)}h ago`;
    return `${Math.floor(diff / 86400000)}d ago`;
  };

  const copyToClipboard = (text: string, id: string) => {
    navigator.clipboard.writeText(text);
    setCopied(id);
    setTimeout(() => setCopied(null), 2000);
  };

  // Stats
  const totalTokens = tokens.length;
  const totalWallets = wallets.length;
  const configuredTokens = tokens.filter(t => t.config).length;
  const activeFlywheels = tokens.filter(t => t.config && getActiveMode(t.config) !== "None" && getActiveMode(t.config) !== "Not Configured").length;
  const autoRunActive = tokens.filter(t => t.config?.auto_run_enabled).length;

  if (authLoading || (!isAdmin && loading)) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <Loader2 className="w-8 h-8 animate-spin text-primary" />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background">
      <Navbar />
      
      <main className="pt-20 px-4 md:px-8 max-w-7xl mx-auto pb-8">
        {/* Header */}
        <div className="flex items-center justify-between mb-6">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-lg bg-red-500/20">
              <Shield className="w-6 h-6 text-red-500" />
            </div>
            <div>
              <h1 className="text-xl font-bold text-foreground">Admin Panel</h1>
              <p className="text-sm text-muted-foreground">Global overview of all registered tokens</p>
            </div>
          </div>
          <Button variant="outline" onClick={() => { loadTokens(); loadWallets(); }} disabled={loading}>
            <RefreshCw className={`w-4 h-4 mr-2 ${loading ? "animate-spin" : ""}`} />
            Refresh
          </Button>
        </div>

        {/* Warning Banner */}
        <div className="p-4 rounded-xl bg-amber-500/10 border border-amber-500/30 mb-6">
          <p className="text-sm text-amber-600 dark:text-amber-400 font-medium">
            Admin Access Only - Platform-wide token and wallet overview
          </p>
        </div>

        {/* Tabs */}
        <div className="flex items-center gap-2 mb-6">
          <Button
            variant={activeTab === "tokens" ? "default" : "outline"}
            size="sm"
            onClick={() => setActiveTab("tokens")}
          >
            <Coins className="w-4 h-4 mr-2" />
            Tokens ({totalTokens})
          </Button>
          <Button
            variant={activeTab === "wallets" ? "default" : "outline"}
            size="sm"
            onClick={() => setActiveTab("wallets")}
          >
            <Wallet className="w-4 h-4 mr-2" />
            All Wallets ({totalWallets})
          </Button>
        </div>


        {/* Stats */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-6">
          <div className="p-4 rounded-xl border border-border bg-card">
            <div className="flex items-center gap-2 mb-1">
              <Database className="w-4 h-4 text-muted-foreground" />
              <p className="text-xs text-muted-foreground uppercase">Total Tokens</p>
            </div>
            <p className="text-2xl font-bold text-foreground">{totalTokens}</p>
          </div>
          <div className="p-4 rounded-xl border border-primary/30 bg-primary/5">
            <div className="flex items-center gap-2 mb-1">
              <Coins className="w-4 h-4 text-primary" />
              <p className="text-xs text-primary uppercase">Configured</p>
            </div>
            <p className="text-2xl font-bold text-primary">{configuredTokens}</p>
          </div>
          <div className="p-4 rounded-xl border border-yellow-500/30 bg-yellow-500/5">
            <div className="flex items-center gap-2 mb-1">
              <Zap className="w-4 h-4 text-yellow-500" />
              <p className="text-xs text-yellow-500 uppercase">Active Flywheels</p>
            </div>
            <p className="text-2xl font-bold text-yellow-500">{activeFlywheels}</p>
          </div>
          <div className="p-4 rounded-xl border border-green-500/30 bg-green-500/5">
            <div className="flex items-center gap-2 mb-1">
              <Play className="w-4 h-4 text-green-500" />
              <p className="text-xs text-green-500 uppercase">Auto-Run</p>
            </div>
            <p className="text-2xl font-bold text-green-500">{autoRunActive}</p>
          </div>
        </div>

        {/* Content based on active tab */}
        {loading ? (
          <div className="flex items-center justify-center py-16">
            <Loader2 className="w-8 h-8 animate-spin text-muted-foreground" />
          </div>
        ) : activeTab === "tokens" ? (
          /* Tokens List */
          tokens.length === 0 ? (
            <div className="text-center py-16 text-muted-foreground">
              <Coins className="w-12 h-12 mx-auto mb-4 opacity-50" />
              <p>No tokens registered on the platform</p>
            </div>
          ) : (
            <ScrollArea className="h-[600px]">
              <div className="space-y-4">
                {tokens.map((token) => {
                  const mode = getActiveMode(token.config);
                  
                  return (
                    <div
                      key={token.id}
                      className="p-4 rounded-xl border border-border bg-card hover:border-primary/30 transition-colors"
                    >
                      {/* Header Row */}
                      <div className="flex items-center justify-between mb-4">
                        <div className="flex items-center gap-3">
                          <div className="p-2 rounded-lg bg-primary/20">
                            <Coins className="w-5 h-5 text-primary" />
                          </div>
                          <div>
                            <div className="flex items-center gap-2">
                              <h3 className="font-semibold text-foreground">
                                {token.name || "Unknown Token"}
                              </h3>
                              <span className="text-primary font-mono text-sm">
                                ${token.symbol || "???"}
                              </span>
                            </div>
                            <p className="text-xs text-muted-foreground flex items-center gap-1">
                              <Users className="w-3 h-3" />
                              {token.profile?.username || "Unknown User"}
                            </p>
                          </div>
                        </div>
                        
                        <div className="flex items-center gap-2">
                          <Badge variant="outline" className={getModeColor(mode)}>
                            {mode}
                          </Badge>
                          {token.config?.auto_run_enabled ? (
                            <Badge className="bg-green-500/20 text-green-500 border-green-500/30">
                              <Play className="w-3 h-3 mr-1" />
                              Auto Running
                            </Badge>
                          ) : token.config ? (
                            <Badge variant="outline" className="text-muted-foreground">
                              Manual
                            </Badge>
                          ) : null}
                        </div>
                      </div>

                      {/* Details Grid */}
                      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-xs mb-4">
                        <div className="p-2 rounded-lg bg-background/60">
                          <p className="text-muted-foreground mb-1">Mint Address</p>
                          <div className="flex items-center gap-1">
                            <a
                              href={`https://solscan.io/token/${token.mint_address}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="font-mono text-primary hover:underline flex items-center gap-1"
                            >
                              {token.mint_address?.slice(0, 8)}...
                              <ExternalLink className="w-3 h-3" />
                            </a>
                            <button 
                              onClick={() => copyToClipboard(token.mint_address, `mint-${token.id}`)}
                              className="hover:text-primary"
                            >
                              {copied === `mint-${token.id}` ? <Check className="w-3 h-3 text-green-500" /> : <Copy className="w-3 h-3" />}
                            </button>
                          </div>
                        </div>
                        <div className="p-2 rounded-lg bg-background/60">
                          <p className="text-muted-foreground mb-1">Dev Wallet</p>
                          <div className="flex items-center gap-1">
                            <a
                              href={`https://solscan.io/account/${token.wallet?.wallet_address}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="font-mono text-foreground hover:text-primary flex items-center gap-1"
                            >
                              {token.wallet?.wallet_address?.slice(0, 8)}...
                              <ExternalLink className="w-3 h-3" />
                            </a>
                            {token.wallet && (
                              <button 
                                onClick={() => copyToClipboard(token.wallet!.wallet_address, `wallet-${token.id}`)}
                                className="hover:text-primary"
                              >
                                {copied === `wallet-${token.id}` ? <Check className="w-3 h-3 text-green-500" /> : <Copy className="w-3 h-3" />}
                              </button>
                            )}
                          </div>
                        </div>
                        <div className="p-2 rounded-lg bg-background/60">
                          <p className="text-muted-foreground mb-1">Auto Amount</p>
                          <p className="font-medium text-foreground">
                            {token.config?.auto_run_amount_sol || "-"} SOL
                          </p>
                        </div>
                        <div className="p-2 rounded-lg bg-background/60">
                          <p className="text-muted-foreground mb-1 flex items-center gap-1">
                            <Clock className="w-3 h-3" />
                            Last Auto Run
                          </p>
                          <p className="font-medium text-foreground">
                            {formatTime(token.config?.last_auto_run_at || null)}
                          </p>
                        </div>
                      </div>

                      {/* Actions */}
                      <div className="flex items-center gap-2">
                        {token.config && (
                          <Button
                            variant={token.config.auto_run_enabled ? "destructive" : "default"}
                            size="sm"
                            onClick={() => toggleAutoRun(token.config!.id, token.config!.auto_run_enabled)}
                          >
                            {token.config.auto_run_enabled ? (
                              <>
                                <Square className="w-3 h-3 mr-1" />
                                Stop Auto Run
                              </>
                            ) : (
                              <>
                                <Play className="w-3 h-3 mr-1" />
                                Start Auto Run
                              </>
                            )}
                          </Button>
                        )}
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => window.open(`/token/${token.id}`, "_blank")}
                        >
                          <Wallet className="w-3 h-3 mr-1" />
                          View Token
                        </Button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </ScrollArea>
          )
        ) : (
          /* Wallets List */
          wallets.length === 0 ? (
            <div className="text-center py-16 text-muted-foreground">
              <Wallet className="w-12 h-12 mx-auto mb-4 opacity-50" />
              <p>No wallets registered on the platform</p>
            </div>
          ) : (
            <ScrollArea className="h-[600px]">
              <div className="space-y-4">
                {wallets.map((wallet) => (
                  <div
                    key={wallet.id}
                    className="p-4 rounded-xl border border-border bg-card hover:border-primary/30 transition-colors"
                  >
                    {/* Header Row */}
                    <div className="flex items-center justify-between mb-4">
                      <div className="flex items-center gap-3">
                        <div className="p-2 rounded-lg bg-blue-500/20">
                          <Wallet className="w-5 h-5 text-blue-500" />
                        </div>
                        <div>
                          <div className="flex items-center gap-2">
                            <a
                              href={`https://solscan.io/account/${wallet.wallet_address}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="font-mono text-foreground hover:text-primary flex items-center gap-1"
                            >
                              {wallet.wallet_address.slice(0, 12)}...{wallet.wallet_address.slice(-8)}
                              <ExternalLink className="w-3 h-3" />
                            </a>
                            <button 
                              onClick={() => copyToClipboard(wallet.wallet_address, `wallet-addr-${wallet.id}`)}
                              className="hover:text-primary"
                            >
                              {copied === `wallet-addr-${wallet.id}` ? <Check className="w-3 h-3 text-green-500" /> : <Copy className="w-3 h-3" />}
                            </button>
                          </div>
                          <p className="text-xs text-muted-foreground flex items-center gap-1 mt-1">
                            <Users className="w-3 h-3" />
                            {wallet.profile?.username || "Unknown User"}
                            {wallet.profile?.email_2fa_enabled && (
                              <Badge variant="outline" className="ml-2 text-[10px] px-1 py-0 text-green-500 border-green-500/30">
                                2FA
                              </Badge>
                            )}
                          </p>
                        </div>
                      </div>
                      
                      <div className="flex items-center gap-2">
                        <Badge variant="outline" className="text-muted-foreground">
                          {wallet.network}
                        </Badge>
                        <Badge variant="outline" className="text-xs">
                          <Clock className="w-3 h-3 mr-1" />
                          {formatTime(wallet.created_at)}
                        </Badge>
                      </div>
                    </div>

                  </div>
                ))}
              </div>
            </ScrollArea>
          )
        )}
      </main>
    </div>
  );
};

export default Admin;
