import { XLogo, GithubLogo, TelegramLogo } from "@phosphor-icons/react";
import logo from "@/assets/logo.png";

export const Footer = () => {
  return (
    <footer className="border-t border-border py-8 sm:py-12 px-3 sm:px-4">
      <div className="max-w-6xl mx-auto">
        <div className="grid grid-cols-2 sm:grid-cols-2 md:grid-cols-4 gap-6 sm:gap-8">
          {/* Brand */}
          <div className="col-span-2 sm:col-span-2 md:col-span-2">
            <div className="flex items-center gap-2 mb-3 sm:mb-4">
              <img 
                src={logo} 
                alt="Rewarder.Fun Logo" 
                className="w-7 h-7 sm:w-8 sm:h-8 object-contain"
              />
              <span className="font-bold text-base sm:text-lg text-foreground">
                Rewarder<span className="text-gradient">.Fun</span>
              </span>
            </div>
            <p className="text-xs sm:text-sm text-muted-foreground max-w-md mb-3 sm:mb-4">
              Reward your token holders automatically with on-chain distributions. 
              Simple, transparent, and fully automated.
            </p>
            <div className="flex gap-3 sm:gap-4">
              <a 
                href="https://x.com/RewarderFun" 
                target="_blank" 
                rel="noopener noreferrer"
                className="text-muted-foreground hover:text-primary transition-colors"
              >
                <XLogo size={18} weight="fill" className="sm:w-5 sm:h-5" />
              </a>
              <a 
                href="https://t.me/rewarderfun" 
                target="_blank" 
                rel="noopener noreferrer"
                className="text-muted-foreground hover:text-primary transition-colors"
              >
                <TelegramLogo size={18} weight="fill" className="sm:w-5 sm:h-5" />
              </a>
              <a 
                href="#" 
                target="_blank" 
                rel="noopener noreferrer"
                className="text-muted-foreground hover:text-primary transition-colors opacity-50 pointer-events-none"
              >
                <GithubLogo size={18} weight="fill" className="sm:w-5 sm:h-5" />
              </a>
            </div>
          </div>

          {/* Links */}
          <div>
            <h4 className="font-semibold text-sm sm:text-base text-foreground mb-3 sm:mb-4">Product</h4>
            <ul className="space-y-1.5 sm:space-y-2">
              <li><a href="/dashboard" className="text-xs sm:text-sm text-muted-foreground hover:text-primary transition-colors">Dashboard</a></li>
              <li><a href="/docs" className="text-xs sm:text-sm text-muted-foreground hover:text-primary transition-colors">Documentation</a></li>
            </ul>
          </div>

          <div>
            <h4 className="font-semibold text-sm sm:text-base text-foreground mb-3 sm:mb-4">Resources</h4>
            <ul className="space-y-1.5 sm:space-y-2">
              <li><a href="/support" className="text-xs sm:text-sm text-muted-foreground hover:text-primary transition-colors">Support</a></li>
              <li><a href="/terms" className="text-xs sm:text-sm text-muted-foreground hover:text-primary transition-colors">Terms</a></li>
            </ul>
          </div>
        </div>

        {/* Bottom */}
        <div className="mt-8 sm:mt-12 pt-6 sm:pt-8 border-t border-border flex flex-col sm:flex-row justify-between items-center gap-3 sm:gap-4">
          <p className="text-[10px] sm:text-xs text-muted-foreground">
            © 2024 Rewarder.Fun. All rights reserved.
          </p>
          <p className="text-[10px] sm:text-xs text-muted-foreground">
            Built on Solana
          </p>
        </div>
      </div>
    </footer>
  );
};
