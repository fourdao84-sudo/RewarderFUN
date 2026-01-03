import { useState } from "react";
import { ChevronDown, ChevronUp, BarChart3, ExternalLink } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";

interface CollapsibleChartProps {
  pairAddress?: string;
  mintAddress: string;
}

export const CollapsibleChart = ({ pairAddress, mintAddress }: CollapsibleChartProps) => {
  const [isOpen, setIsOpen] = useState(false);

  return (
    <Collapsible open={isOpen} onOpenChange={setIsOpen}>
      <CollapsibleTrigger asChild>
        <Button
          variant="outline"
          className="w-full justify-between h-12 border-primary/20 bg-background/40 hover:bg-background/60"
        >
          <div className="flex items-center gap-2">
            <BarChart3 className="w-4 h-4 text-primary" />
            <span className="font-medium">Price Chart</span>
            {pairAddress && (
              <span className="text-xs text-muted-foreground px-2 py-0.5 rounded bg-primary/10">
                DexScreener
              </span>
            )}
          </div>
          {isOpen ? (
            <ChevronUp className="w-4 h-4 text-muted-foreground" />
          ) : (
            <ChevronDown className="w-4 h-4 text-muted-foreground" />
          )}
        </Button>
      </CollapsibleTrigger>
      
      <CollapsibleContent className="overflow-hidden data-[state=open]:animate-accordion-down data-[state=closed]:animate-accordion-up">
        <div className="mt-2 rounded-xl border border-primary/20 overflow-hidden">
          {pairAddress ? (
            <iframe
              src={`https://dexscreener.com/solana/${pairAddress}?embed=1&theme=dark&trades=0&info=0`}
              className="w-full h-[400px] border-0"
              title="Price Chart"
            />
          ) : (
            <div className="w-full h-[300px] flex flex-col items-center justify-center bg-background/50">
              <BarChart3 className="w-12 h-12 text-muted-foreground/50 mb-4" />
              <p className="text-muted-foreground text-sm mb-2">Chart not available on DexScreener</p>
              <p className="text-xs text-muted-foreground mb-4">
                Token may be too new or not yet indexed
              </p>
              <Button
                variant="outline"
                size="sm"
                onClick={() => window.open(`https://pump.fun/${mintAddress}`, "_blank")}
              >
                <ExternalLink className="w-3 h-3 mr-1" />
                View on Pump.fun
              </Button>
            </div>
          )}
        </div>
      </CollapsibleContent>
    </Collapsible>
  );
};
