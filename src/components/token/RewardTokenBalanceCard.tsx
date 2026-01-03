import { useState, useEffect } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { Wallet, SpinnerGap, ArrowsClockwise } from "@phosphor-icons/react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";

interface TokenOption {
  symbol: string;
  name: string;
  mint: string;
  logo?: string;
}

interface RewardTokenBalanceCardProps {
  walletAddress: string;
  rewardToken: TokenOption;
  className?: string;
}

interface BalanceData {
  balance: number;
  usdValue: number;
  price: number;
}

export function RewardTokenBalanceCard({ 
  walletAddress, 
  rewardToken,
  className = ""
}: RewardTokenBalanceCardProps) {
  const [loading, setLoading] = useState(false);
  const [balanceData, setBalanceData] = useState<BalanceData | null>(null);
  const [error, setError] = useState<string | null>(null);

  const isSOL = rewardToken.symbol === "SOL" || rewardToken.mint === "So11111111111111111111111111111111111111112";

  const fetchBalance = async () => {
    if (!walletAddress) return;
    
    setLoading(true);
    setError(null);

    try {
      const { data, error: fnError } = await supabase.functions.invoke("get-wallet-balance", {
        body: { 
          wallet_address: walletAddress,
          token_mint: isSOL ? undefined : rewardToken.mint
        },
      });

      if (fnError) {
        setError(fnError.message);
        return;
      }

      if (data?.error) {
        setError(data.error);
        return;
      }

      setBalanceData({
        balance: data.balance || 0,
        usdValue: data.usd_value || 0,
        price: data.price || 0,
      });
    } catch (err: any) {
      setError(err.message || "Failed to fetch balance");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchBalance();
  }, [walletAddress, rewardToken.mint]);

  const formatBalance = (value: number) => {
    if (value >= 1000000) return `${(value / 1000000).toFixed(2)}M`;
    if (value >= 1000) return `${(value / 1000).toFixed(2)}K`;
    if (value >= 1) return value.toFixed(4);
    if (value >= 0.0001) return value.toFixed(6);
    return value.toFixed(9);
  };

  const formatUSD = (value: number) => {
    if (value >= 1000000) return `$${(value / 1000000).toFixed(2)}M`;
    if (value >= 1000) return `$${(value / 1000).toFixed(2)}K`;
    return `$${value.toFixed(2)}`;
  };

  return (
    <Card className={`bg-gradient-to-br from-primary/10 via-background to-primary/5 border-primary/20 ${className}`}>
      <CardContent className="p-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-full bg-primary/20 flex items-center justify-center overflow-hidden">
              {rewardToken.logo ? (
                <img src={rewardToken.logo} alt={rewardToken.symbol} className="w-full h-full object-cover" />
              ) : (
                <Wallet className="w-5 h-5 text-primary" weight="fill" />
              )}
            </div>
            <div>
              <p className="text-xs text-muted-foreground">Reward Token Balance</p>
              <p className="font-semibold text-foreground">{rewardToken.symbol}</p>
            </div>
          </div>

          <div className="text-right flex items-center gap-2">
            {loading ? (
              <SpinnerGap className="w-5 h-5 text-muted-foreground animate-spin" />
            ) : error ? (
              <span className="text-xs text-destructive">{error}</span>
            ) : balanceData ? (
              <div>
                <p className="font-bold text-lg text-foreground">
                  {formatBalance(balanceData.balance)}
                </p>
                <p className="text-sm text-muted-foreground">
                  {formatUSD(balanceData.usdValue)}
                </p>
              </div>
            ) : (
              <span className="text-muted-foreground">--</span>
            )}
            <Button 
              variant="ghost" 
              size="icon" 
              className="h-8 w-8"
              onClick={fetchBalance}
              disabled={loading}
            >
              <ArrowsClockwise className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            </Button>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
