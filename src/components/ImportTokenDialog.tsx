import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "@/hooks/use-toast";
import { Plus, Loader2, CheckCircle, XCircle, Wallet } from "lucide-react";

interface WalletInfo {
  id: string;
  wallet_address: string;
  network: string;
}

interface ImportTokenDialogProps {
  wallets: WalletInfo[];
  userId: string;
  onTokenImported: () => void;
}

export const ImportTokenDialog = ({ 
  wallets, 
  userId, 
  onTokenImported 
}: ImportTokenDialogProps) => {
  const [open, setOpen] = useState(false);
  const [mintAddress, setMintAddress] = useState("");
  const [verifying, setVerifying] = useState(false);
  const [importing, setImporting] = useState(false);
  const [verificationResult, setVerificationResult] = useState<{
    isOwner: boolean;
    ownerWallet?: WalletInfo;
    creator?: string;
    error?: string;
    metadata?: {
      name?: string;
      symbol?: string;
      description?: string;
      image_uri?: string;
    };
    checkedWallets?: number;
  } | null>(null);

  const handleVerify = async () => {
    if (!mintAddress.trim()) {
      toast({
        title: "Error",
        description: "Please enter a token contract address",
        variant: "destructive",
      });
      return;
    }

    if (wallets.length === 0) {
      toast({
        title: "No Wallets",
        description: "Please import a wallet first",
        variant: "destructive",
      });
      return;
    }

    setVerifying(true);
    setVerificationResult(null);

    try {
      // Check ownership against ALL wallets
      let ownerWallet: WalletInfo | null = null;
      let lastCreator: string | undefined;
      let metadata: any = null;

      for (const wallet of wallets) {
        const { data, error } = await supabase.functions.invoke("verify-token-ownership", {
          body: { mint: mintAddress.trim(), wallet: wallet.wallet_address },
        });

        if (error) {
          console.error(`Error checking wallet ${wallet.wallet_address}:`, error);
          continue;
        }

        lastCreator = data.creator;

        if (data.isOwner) {
          ownerWallet = wallet;
          metadata = data.metadata;
          break; // Found the owner, no need to check more
        }
      }

      if (ownerWallet) {
        setVerificationResult({
          isOwner: true,
          ownerWallet,
          creator: lastCreator,
          metadata,
          checkedWallets: wallets.length,
        });
        toast({
          title: "Ownership Verified!",
          description: `Wallet ${ownerWallet.wallet_address.slice(0, 8)}... is the creator`,
        });
      } else {
        setVerificationResult({
          isOwner: false,
          creator: lastCreator,
          checkedWallets: wallets.length,
        });
        toast({
          title: "Not Owner",
          description: `None of your ${wallets.length} wallet(s) created this token`,
          variant: "destructive",
        });
      }
    } catch (err: any) {
      console.error("Verification error:", err);
      toast({
        title: "Error",
        description: err?.message || "Failed to verify ownership",
        variant: "destructive",
      });
    } finally {
      setVerifying(false);
    }
  };

  const handleImport = async () => {
    if (!verificationResult?.isOwner || !verificationResult.ownerWallet) return;

    setImporting(true);
    
    try {
      // Check if token already exists GLOBALLY (by mint_address, not just for this wallet)
      const { data: existingGlobal } = await supabase
        .from("tokens")
        .select("id, name, symbol")
        .eq("mint_address", mintAddress.trim())
        .limit(1)
        .maybeSingle();

      if (existingGlobal) {
        toast({
          title: "Token Already Exists",
          description: `${existingGlobal.name || existingGlobal.symbol || 'This token'} is already registered in the system. You can manage it from your dashboard.`,
        });
        // Close dialog and reload to show the existing token
        setImporting(false);
        setOpen(false);
        window.location.reload();
        return;
      }

      // Insert token with the correct owner wallet
      const { error } = await supabase.from("tokens").insert({
        wallet_id: verificationResult.ownerWallet.id,
        user_id: userId,
        mint_address: mintAddress.trim(),
        name: verificationResult.metadata?.name || `Token ${mintAddress.slice(0, 6)}...`,
        symbol: verificationResult.metadata?.symbol || "???",
        description: verificationResult.metadata?.description || null,
        image_url: verificationResult.metadata?.image_uri || null,
      });

      if (error) throw error;

      toast({
        title: "Token Imported!",
        description: `${verificationResult.metadata?.name || mintAddress.slice(0, 8)} added successfully`,
      });

      // Close dialog and reload immediately - don't wait
      setImporting(false);
      setOpen(false);
      window.location.reload();
    } catch (err: any) {
      console.error("Import error:", err);
      toast({
        title: "Error",
        description: err?.message || "Failed to import token",
        variant: "destructive",
      });
      setImporting(false);
    }
  };

  const handleOpenChange = (newOpen: boolean) => {
    setOpen(newOpen);
    if (!newOpen) {
      setMintAddress("");
      setVerificationResult(null);
    }
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm" className="gap-2">
          <Plus className="w-4 h-4" />
          Import Token
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Import Token</DialogTitle>
          <DialogDescription>
            Enter a pump.fun token contract address. Ownership will be verified against all your {wallets.length} connected wallet(s).
          </DialogDescription>
        </DialogHeader>
        
        <div className="space-y-4 py-4">
          <div className="space-y-2">
            <Label htmlFor="mint">Token Contract Address (Mint)</Label>
            <Input
              id="mint"
              placeholder="Enter mint address..."
              value={mintAddress}
              onChange={(e) => {
                setMintAddress(e.target.value);
                setVerificationResult(null);
              }}
              className="font-mono text-sm"
            />
          </div>

          {verificationResult && (
            <div className={`p-4 rounded-lg border ${
              verificationResult.isOwner 
                ? "bg-green-500/10 border-green-500/30" 
                : "bg-destructive/10 border-destructive/30"
            }`}>
              <div className="flex items-center gap-2 mb-2">
                {verificationResult.isOwner ? (
                  <>
                    <CheckCircle className="w-5 h-5 text-green-500" />
                    <span className="font-medium text-green-500">Ownership Verified</span>
                  </>
                ) : (
                  <>
                    <XCircle className="w-5 h-5 text-destructive" />
                    <span className="font-medium text-destructive">Not Owner</span>
                  </>
                )}
              </div>
              
              {verificationResult.isOwner && verificationResult.ownerWallet && (
                <div className="flex items-center gap-2 text-sm text-muted-foreground mb-3">
                  <Wallet className="w-4 h-4" />
                  <span>Owner: <span className="font-mono text-foreground">{verificationResult.ownerWallet.wallet_address.slice(0, 12)}...</span></span>
                </div>
              )}
              
              {verificationResult.isOwner && verificationResult.metadata && (
                <div className="mt-3 flex items-center gap-3">
                  {verificationResult.metadata.image_uri && (
                    <img 
                      src={verificationResult.metadata.image_uri} 
                      alt={verificationResult.metadata.name || "Token"}
                      className="w-12 h-12 rounded-lg object-cover"
                    />
                  )}
                  <div>
                    <p className="font-medium text-foreground">
                      {verificationResult.metadata.name || "Unknown Token"}
                    </p>
                    <p className="text-sm text-muted-foreground">
                      ${verificationResult.metadata.symbol || "???"}
                    </p>
                  </div>
                </div>
              )}
              
              {verificationResult.creator && !verificationResult.isOwner && (
                <p className="text-sm text-muted-foreground mt-2">
                  Creator: <span className="font-mono">{verificationResult.creator.slice(0, 12)}...</span>
                </p>
              )}
              
              <p className="text-xs text-muted-foreground mt-2">
                Checked {verificationResult.checkedWallets} wallet(s)
              </p>
            </div>
          )}

          <div className="flex gap-2">
            <Button 
              onClick={handleVerify} 
              disabled={verifying || !mintAddress.trim() || wallets.length === 0}
              variant={verificationResult?.isOwner ? "outline" : "default"}
              className="flex-1"
            >
              {verifying ? (
                <>
                  <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                  Checking {wallets.length} wallet(s)...
                </>
              ) : (
                "Verify Ownership"
              )}
            </Button>
            
            {verificationResult?.isOwner && (
              <Button onClick={handleImport} disabled={importing} className="flex-1">
                {importing ? (
                  <>
                    <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                    Importing...
                  </>
                ) : (
                  <>
                    <Plus className="w-4 h-4 mr-2" />
                    Import Token
                  </>
                )}
              </Button>
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
};
