import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { ScrollArea } from "@/components/ui/scroll-area";
import { 
  Coins, 
  Plus, 
  Check,
  ExternalLink,
  Search,
  Loader2,
  AlertCircle,
  Sparkles
} from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "@/hooks/use-toast";

interface TokenOption {
  symbol: string;
  name: string;
  mint: string;
  logo?: string;
  popular?: boolean;
}

// Popular Solana tokens on mainnet with real logos
const POPULAR_TOKENS: TokenOption[] = [
  { 
    symbol: "SOL", 
    name: "Solana", 
    mint: "So11111111111111111111111111111111111111112", 
    logo: "https://raw.githubusercontent.com/solana-labs/token-list/main/assets/mainnet/So11111111111111111111111111111111111111112/logo.png",
    popular: true 
  },
  { 
    symbol: "USDC", 
    name: "USD Coin", 
    mint: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v", 
    logo: "https://raw.githubusercontent.com/solana-labs/token-list/main/assets/mainnet/EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v/logo.png",
    popular: true 
  },
  { 
    symbol: "USDT", 
    name: "Tether USD", 
    mint: "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB", 
    logo: "https://raw.githubusercontent.com/solana-labs/token-list/main/assets/mainnet/Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB/logo.svg",
    popular: true 
  },
  { 
    symbol: "BONK", 
    name: "Bonk", 
    mint: "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263", 
    logo: "https://arweave.net/hQiPZOsRZXGXBJd_82PhVdlM_hACsT_q6wqwf5cSY7I",
    popular: true 
  },
  { 
    symbol: "WIF", 
    name: "dogwifhat", 
    mint: "EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm", 
    logo: "https://bafkreibk3covs5ltyqxa272uodhber6gjdk6xsxl7nidg5tpz5wlsqrwpm.ipfs.nftstorage.link/",
    popular: true 
  },
  { 
    symbol: "JUP", 
    name: "Jupiter", 
    mint: "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN", 
    logo: "https://static.jup.ag/jup/icon.png",
    popular: true 
  },
  { 
    symbol: "RAY", 
    name: "Raydium", 
    mint: "4k3Dyjzvzp8eMZWUXbBCjEvwSkkk59S5iCNLY3QrkX6R", 
    logo: "https://raw.githubusercontent.com/solana-labs/token-list/main/assets/mainnet/4k3Dyjzvzp8eMZWUXbBCjEvwSkkk59S5iCNLY3QrkX6R/logo.png",
    popular: true 
  },
  { 
    symbol: "PYTH", 
    name: "Pyth Network", 
    mint: "HZ1JovNiVvGrGNiiYvEozEVgZ58xaU3RKwX8eACQBCt3", 
    logo: "https://pyth.network/token.svg",
    popular: true 
  },
  { 
    symbol: "JTO", 
    name: "Jito", 
    mint: "jtojtomepa8beP8AuQc6eXt5FriJwfFMwQx2v2f9mCL", 
    logo: "https://metadata.jito.network/token/jto/image",
    popular: true 
  },
  { 
    symbol: "ORCA", 
    name: "Orca", 
    mint: "orcaEKTdK7LKz57vaAYr9QeNsVEPfiu6QeMU1kektZE", 
    logo: "https://raw.githubusercontent.com/solana-labs/token-list/main/assets/mainnet/orcaEKTdK7LKz57vaAYr9QeNsVEPfiu6QeMU1kektZE/logo.png",
    popular: true 
  },
];

// SOL mint address constant
const SOL_MINT = "So11111111111111111111111111111111111111112";

interface RewardTokenSelectorProps {
  selectedToken: TokenOption;
  onTokenSelect: (token: TokenOption) => void;
  /** Optional: the scanned token (for zero-ATA shortcut) */
  scannedToken?: TokenOption;
}

export const RewardTokenSelector = ({ 
  selectedToken, 
  onTokenSelect,
  scannedToken 
}: RewardTokenSelectorProps) => {
  const [open, setOpen] = useState(false);
  const [customMint, setCustomMint] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [fetchingCustom, setFetchingCustom] = useState(false);
  const [customTokenPreview, setCustomTokenPreview] = useState<TokenOption | null>(null);

  const fetchCustomTokenMetadata = async (mint: string) => {
    if (!mint.trim() || mint.length < 32) {
      setCustomTokenPreview(null);
      return;
    }

    setFetchingCustom(true);
    try {
      const { data, error } = await supabase.functions.invoke("fetch-token-metadata", {
        body: { mint: mint.trim() },
      });

      if (error || !data?.metadata) {
        setCustomTokenPreview({
          symbol: "???",
          name: "Unknown Token",
          mint: mint.trim(),
          logo: undefined,
        });
      } else {
        setCustomTokenPreview({
          symbol: data.metadata.symbol || "???",
          name: data.metadata.name || "Unknown Token",
          mint: mint.trim(),
          logo: data.metadata.image_uri,
        });
      }
    } catch (err) {
      console.error("Error fetching token metadata:", err);
      setCustomTokenPreview({
        symbol: "???",
        name: "Unknown Token",
        mint: mint.trim(),
        logo: undefined,
      });
    } finally {
      setFetchingCustom(false);
    }
  };

  const handleCustomMintChange = (value: string) => {
    setCustomMint(value);
    if (value.length >= 32) {
      fetchCustomTokenMetadata(value);
    } else {
      setCustomTokenPreview(null);
    }
  };

  const handleAddCustomToken = () => {
    if (customTokenPreview) {
      onTokenSelect(customTokenPreview);
      setCustomMint("");
      setCustomTokenPreview(null);
      setOpen(false);
      toast({ title: "Token Added", description: `${customTokenPreview.symbol} selected as reward token` });
    }
  };

  const filteredTokens = POPULAR_TOKENS.filter(
    (t) =>
      t.symbol.toLowerCase().includes(searchQuery.toLowerCase()) ||
      t.name.toLowerCase().includes(searchQuery.toLowerCase())
  );

  // Check if current selection is zero-ATA (SOL or scanned token)
  const isZeroATA = selectedToken.mint === SOL_MINT || 
    (scannedToken && selectedToken.mint === scannedToken.mint);

  return (
    <div className="rounded-xl border border-primary/20 bg-background/40 p-4">
      <div className="flex items-center justify-between mb-3">
        <h3 className="text-sm font-semibold text-foreground flex items-center gap-2">
          <Coins className="w-4 h-4 text-primary" />
          Reward Token
        </h3>
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogTrigger asChild>
            <Button variant="outline" size="sm" className="h-7 text-xs">
              <Plus className="w-3 h-3 mr-1" />
              Change
            </Button>
          </DialogTrigger>
          <DialogContent className="max-w-md">
            <DialogHeader>
              <DialogTitle>Select Reward Token</DialogTitle>
            </DialogHeader>
            
            <div className="space-y-4">
              {/* Zero ATA Cost Shortcuts */}
              <div className="p-3 rounded-lg bg-green-500/10 border border-green-500/20">
                <div className="flex items-center gap-2 mb-2">
                  <Sparkles className="w-4 h-4 text-green-400" />
                  <span className="text-xs font-semibold text-green-400 uppercase tracking-wide">Zero ATA Cost</span>
                </div>
                <p className="text-[10px] text-muted-foreground mb-3">
                  These tokens don't require ATA creation fees:
                </p>
                <div className="flex flex-wrap gap-2">
                  {/* SOL Shortcut */}
                  <button
                    onClick={() => {
                      onTokenSelect(POPULAR_TOKENS[0]);
                      setOpen(false);
                    }}
                    className={`flex items-center gap-2 px-3 py-2 rounded-lg text-sm transition-colors border ${
                      selectedToken.mint === SOL_MINT
                        ? "bg-green-500/20 border-green-500/40 text-green-400"
                        : "bg-background/50 border-border hover:border-green-500/40 hover:bg-green-500/10"
                    }`}
                  >
                    <img 
                      src={POPULAR_TOKENS[0].logo} 
                      alt="SOL"
                      className="w-5 h-5 rounded-full"
                    />
                    <span className="font-medium">SOL</span>
                    {selectedToken.mint === SOL_MINT && <Check className="w-3 h-3" />}
                  </button>
                  
                  {/* Scanned Token Shortcut */}
                  {scannedToken && (
                    <button
                      onClick={() => {
                        onTokenSelect(scannedToken);
                        setOpen(false);
                      }}
                      className={`flex items-center gap-2 px-3 py-2 rounded-lg text-sm transition-colors border ${
                        selectedToken.mint === scannedToken.mint
                          ? "bg-green-500/20 border-green-500/40 text-green-400"
                          : "bg-background/50 border-border hover:border-green-500/40 hover:bg-green-500/10"
                      }`}
                    >
                      {scannedToken.logo ? (
                        <img 
                          src={scannedToken.logo} 
                          alt={scannedToken.symbol}
                          className="w-5 h-5 rounded-full object-cover"
                        />
                      ) : (
                        <div className="w-5 h-5 rounded-full bg-primary/20 flex items-center justify-center text-[8px] font-bold">
                          {scannedToken.symbol.slice(0, 2)}
                        </div>
                      )}
                      <span className="font-medium">{scannedToken.symbol}</span>
                      <Badge variant="outline" className="text-[8px] px-1 py-0">Your Token</Badge>
                      {selectedToken.mint === scannedToken.mint && <Check className="w-3 h-3" />}
                    </button>
                  )}
                </div>
              </div>

              {/* Warning for other tokens */}
              <div className="p-2 rounded bg-amber-500/10 border border-amber-500/20">
                <p className="text-[10px] text-amber-400">
                  ⚠️ Other SPL tokens require ATA creation (~0.002 SOL per holder)
                </p>
              </div>

              {/* Search */}
              <div className="relative">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                <Input
                  placeholder="Search tokens..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="pl-9"
                />
              </div>

              {/* Popular Tokens */}
              <div>
                <p className="text-xs text-muted-foreground mb-2 uppercase tracking-wide">Popular Tokens</p>
                <ScrollArea className="h-[220px]">
                  <div className="space-y-1 pr-2">
                    {filteredTokens.map((token) => (
                      <button
                        key={token.mint}
                        onClick={() => {
                          onTokenSelect(token);
                          setOpen(false);
                        }}
                        className={`w-full flex items-center justify-between p-2.5 rounded-lg text-sm transition-colors ${
                          selectedToken.mint === token.mint
                            ? "bg-primary/20 border border-primary/40"
                            : "hover:bg-accent border border-transparent"
                        }`}
                      >
                        <div className="flex items-center gap-3">
                          {token.logo ? (
                            <img 
                              src={token.logo} 
                              alt={token.symbol}
                              className="w-8 h-8 rounded-full object-cover bg-background"
                              onError={(e) => {
                                (e.target as HTMLImageElement).style.display = 'none';
                                (e.target as HTMLImageElement).nextElementSibling?.classList.remove('hidden');
                              }}
                            />
                          ) : null}
                          <div className={`w-8 h-8 rounded-full bg-primary/10 flex items-center justify-center text-xs font-bold text-primary ${token.logo ? 'hidden' : ''}`}>
                            {token.symbol.slice(0, 2)}
                          </div>
                          <div className="text-left">
                            <p className="font-medium text-foreground">{token.symbol}</p>
                            <p className="text-xs text-muted-foreground">{token.name}</p>
                          </div>
                        </div>
                        {selectedToken.mint === token.mint && (
                          <Check className="w-4 h-4 text-primary" />
                        )}
                      </button>
                    ))}
                  </div>
                </ScrollArea>
              </div>

              {/* Custom Token */}
              <div className="pt-3 border-t border-border">
                <p className="text-xs text-muted-foreground mb-2 uppercase tracking-wide">Or Add Custom Token</p>
                <div className="space-y-3">
                  <Input
                    placeholder="Enter token mint address..."
                    value={customMint}
                    onChange={(e) => handleCustomMintChange(e.target.value)}
                    className="font-mono text-xs"
                  />
                  
                  {/* Custom Token Preview */}
                  {fetchingCustom && (
                    <div className="flex items-center gap-2 p-3 rounded-lg bg-muted/50">
                      <Loader2 className="w-4 h-4 animate-spin text-primary" />
                      <span className="text-sm text-muted-foreground">Fetching token info...</span>
                    </div>
                  )}
                  
                  {customTokenPreview && !fetchingCustom && (
                    <div className="flex items-center gap-3 p-3 rounded-lg bg-muted/50 border border-border">
                      {customTokenPreview.logo ? (
                        <img 
                          src={customTokenPreview.logo} 
                          alt={customTokenPreview.symbol}
                          className="w-10 h-10 rounded-full object-cover bg-background"
                          onError={(e) => {
                            (e.target as HTMLImageElement).style.display = 'none';
                          }}
                        />
                      ) : (
                        <div className="w-10 h-10 rounded-full bg-primary/10 flex items-center justify-center">
                          <AlertCircle className="w-5 h-5 text-muted-foreground" />
                        </div>
                      )}
                      <div className="flex-1">
                        <p className="font-medium text-foreground">{customTokenPreview.symbol}</p>
                        <p className="text-xs text-muted-foreground">{customTokenPreview.name}</p>
                      </div>
                    </div>
                  )}
                  
                  <Button 
                    onClick={handleAddCustomToken} 
                    disabled={!customTokenPreview || fetchingCustom}
                    className="w-full"
                    size="sm"
                  >
                    <Plus className="w-3 h-3 mr-1" />
                    Use This Token
                  </Button>
                </div>
              </div>
            </div>
          </DialogContent>
        </Dialog>
      </div>

      {/* Selected Token Display */}
      <div className={`flex items-center gap-3 p-3 rounded-lg border ${
        isZeroATA 
          ? "bg-green-500/5 border-green-500/20" 
          : "bg-primary/5 border-primary/10"
      }`}>
        {selectedToken.logo ? (
          <img 
            src={selectedToken.logo} 
            alt={selectedToken.symbol}
            className="w-10 h-10 rounded-full object-cover bg-background"
            onError={(e) => {
              (e.target as HTMLImageElement).style.display = 'none';
            }}
          />
        ) : (
          <div className="w-10 h-10 rounded-full bg-primary/20 flex items-center justify-center text-sm font-bold text-primary">
            {selectedToken.symbol.slice(0, 2)}
          </div>
        )}
        <div className="flex-1">
          <div className="flex items-center gap-2">
            <p className="font-semibold text-foreground">{selectedToken.symbol}</p>
            {isZeroATA && (
              <Badge variant="secondary" className="text-[9px] px-1.5 py-0 bg-green-500/20 text-green-400 border-green-500/30">
                0 ATA Cost
              </Badge>
            )}
            {selectedToken.popular && !isZeroATA && (
              <Badge variant="secondary" className="text-[9px] px-1.5 py-0">Popular</Badge>
            )}
          </div>
          <p className="text-xs text-muted-foreground">{selectedToken.name}</p>
        </div>
        <a
          href={`https://solscan.io/token/${selectedToken.mint}`}
          target="_blank"
          rel="noopener noreferrer"
          className="text-muted-foreground hover:text-primary transition-colors"
        >
          <ExternalLink className="w-4 h-4" />
        </a>
      </div>

    </div>
  );
};

export { POPULAR_TOKENS, SOL_MINT };
export type { TokenOption };
