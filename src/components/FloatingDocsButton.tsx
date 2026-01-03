import { BookOpen } from "lucide-react";
import { Link } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { TelegramLogo, XLogo, GithubLogo } from "@phosphor-icons/react";

const FloatingDocsButton = () => {
  return (
    <div className="fixed bottom-4 right-4 z-50 flex items-center gap-2">
      <a 
        href="https://t.me/rewarderfun" 
        target="_blank" 
        rel="noopener noreferrer"
      >
        <Button
          variant="outline"
          size="icon"
          className="h-9 w-9 bg-background/80 backdrop-blur-sm border-border/50 hover:bg-secondary shadow-lg"
        >
          <TelegramLogo className="h-4 w-4" weight="fill" />
        </Button>
      </a>
      <a 
        href="https://x.com/RewarderFun" 
        target="_blank" 
        rel="noopener noreferrer"
      >
        <Button
          variant="outline"
          size="icon"
          className="h-9 w-9 bg-background/80 backdrop-blur-sm border-border/50 hover:bg-secondary shadow-lg"
        >
          <XLogo className="h-4 w-4" weight="fill" />
        </Button>
      </a>
      <a 
        href="#" 
        target="_blank" 
        rel="noopener noreferrer"
        className="opacity-50 pointer-events-none"
      >
        <Button
          variant="outline"
          size="icon"
          className="h-9 w-9 bg-background/80 backdrop-blur-sm border-border/50 hover:bg-secondary shadow-lg"
        >
          <GithubLogo className="h-4 w-4" weight="fill" />
        </Button>
      </a>
      <Link to="/docs">
        <Button
          variant="outline"
          size="sm"
          className="gap-2 bg-background/80 backdrop-blur-sm border-border/50 hover:bg-secondary shadow-lg"
        >
          <BookOpen className="h-4 w-4" />
          Docs
        </Button>
      </Link>
    </div>
  );
};

export default FloatingDocsButton;
