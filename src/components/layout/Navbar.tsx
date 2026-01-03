import { useNavigate } from "react-router-dom";
import { useAuth } from "@/hooks/useAuth";
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { 
  SquaresFour, 
  SignIn, 
  SignOut, 
  User, 
  CaretDown, 
  ShieldCheck,
  Lightning
} from "@phosphor-icons/react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import logo from "@/assets/logo.png";

export const Navbar = () => {
  const { user, signOut } = useAuth();
  const navigate = useNavigate();
  const [username, setUsername] = useState<string | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);

  useEffect(() => {
    if (user) {
      fetchProfile();
      checkAdminRole();
    } else {
      setUsername(null);
      setIsAdmin(false);
    }
  }, [user]);

  const fetchProfile = async () => {
    if (!user) return;
    const { data } = await supabase
      .from("profiles")
      .select("username")
      .eq("user_id", user.id)
      .maybeSingle();
    if (data) setUsername(data.username);
  };

  const checkAdminRole = async () => {
    if (!user) return;
    const { data } = await supabase
      .from("user_roles")
      .select("role")
      .eq("user_id", user.id)
      .eq("role", "admin")
      .maybeSingle();
    setIsAdmin(!!data);
  };

  return (
    <header className="fixed top-0 left-0 right-0 z-50 h-14 sm:h-16 bg-background/80 backdrop-blur-xl border-b border-primary/20">
      <div className="max-w-7xl mx-auto h-full px-3 sm:px-4 flex items-center justify-between">
        {/* Logo */}
        <a href="/" className="flex items-center group">
          <span className="font-black text-2xl sm:text-3xl md:text-4xl text-foreground leading-tight group-hover:scale-105 transition-transform">
            Rewarder<span className="text-gradient">.Fun</span>
          </span>
        </a>

        {/* Navigation */}
        <nav className="flex items-center gap-2 sm:gap-4">
          {/* Test Button - admin only */}
          {isAdmin && (
            <Button
              variant="ghost"
              onClick={() => navigate("/scanner-test")}
              className="hidden sm:flex"
              size="default"
            >
              <Lightning size={18} weight="fill" />
              <span className="ml-2">Test</span>
            </Button>
          )}
          
          <Button
            variant={user ? "ghost" : "outline"}
            onClick={() => user ? navigate("/dashboard") : null}
            disabled={!user}
            className={`${!user ? "opacity-50 cursor-not-allowed" : ""} hidden sm:flex`}
            size="default"
          >
            <SquaresFour size={18} weight="bold" />
            <span className="ml-2">Dashboard</span>
          </Button>
          
          {/* Mobile Test Button - admin only */}
          {isAdmin && (
            <Button
              variant="ghost"
              onClick={() => navigate("/scanner-test")}
              className="sm:hidden"
              size="sm"
            >
              <Lightning size={16} weight="fill" />
            </Button>
          )}
          
          {/* Mobile Dashboard Button */}
          <Button
            variant={user ? "ghost" : "outline"}
            onClick={() => user ? navigate("/dashboard") : null}
            disabled={!user}
            className={`${!user ? "opacity-50 cursor-not-allowed" : ""} sm:hidden`}
            size="sm"
          >
            <SquaresFour size={16} weight="bold" />
          </Button>

          {user ? (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="outline" className="gap-1 sm:gap-2" size="sm">
                  <User size={16} weight="bold" className="sm:w-[18px] sm:h-[18px]" />
                  <span className="max-w-[60px] sm:max-w-[120px] truncate hidden xs:inline">{username || user.email?.split("@")[0]}</span>
                  <CaretDown size={12} weight="bold" className="opacity-50 sm:w-[14px] sm:h-[14px]" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-48">
                <div className="px-2 py-1.5 text-xs text-muted-foreground">
                  {user.email}
                </div>
                <DropdownMenuSeparator />
                {isAdmin && (
                  <>
                    <DropdownMenuItem onClick={() => navigate("/admin")} className="cursor-pointer">
                      <ShieldCheck size={16} weight="fill" className="mr-2 text-red-500" />
                      Admin Panel
                    </DropdownMenuItem>
                    <DropdownMenuSeparator />
                  </>
                )}
                <DropdownMenuItem onClick={() => signOut()} className="cursor-pointer text-red-500">
                  <SignOut size={16} weight="bold" className="mr-2" />
                  Logout
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          ) : (
            <Button
              variant="hero"
              onClick={() => navigate("/auth")}
              size="sm"
              className="text-xs sm:text-sm"
            >
              <SignIn size={16} weight="bold" className="sm:w-[18px] sm:h-[18px]" />
              <span className="ml-1 sm:ml-2 hidden xs:inline">Sign Up</span>
              <span className="ml-1 sm:hidden">Login</span>
            </Button>
          )}
        </nav>
      </div>
    </header>
  );
};
