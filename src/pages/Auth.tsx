import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "@/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { ArrowUpRight, Envelope as Mail, Lock, User, ShieldCheck as Shield, SpinnerGap as Loader2 } from "@phosphor-icons/react";
import { toast } from "@/hooks/use-toast";
import { z } from "zod";
import { supabase } from "@/integrations/supabase/client";

const signUpSchema = z.object({
  username: z.string().min(3, "Username must be at least 3 characters").max(20, "Username must be less than 20 characters"),
  email: z.string().email("Invalid email address"),
  password: z.string().min(8, "Password must be at least 8 characters"),
});

const signInSchema = z.object({
  email: z.string().email("Invalid email address"),
  password: z.string().min(1, "Password is required"),
});

type AuthStep = "credentials" | "2fa-verify";

const Auth = () => {
  const [isSignUp, setIsSignUp] = useState(false);
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [enable2FA, setEnable2FA] = useState(true);
  const [loading, setLoading] = useState(false);
  const [authStep, setAuthStep] = useState<AuthStep>("credentials");
  const [twoFACode, setTwoFACode] = useState("");
  const [pendingCredentials, setPendingCredentials] = useState<{ email: string; password: string } | null>(null);
  const { user, signUp, signIn } = useAuth();
  const navigate = useNavigate();

  useEffect(() => {
    if (user) {
      navigate("/dashboard");
    }
  }, [user, navigate]);

  const send2FACode = async (userEmail: string) => {
    try {
      const { data, error } = await supabase.functions.invoke("send-2fa-code", {
        body: { email: userEmail, action: "send" },
      });

      if (error) throw error;

      toast({
        title: "Code Sent",
        description: "Check your email for the verification code",
      });
      return true;
    } catch (err: any) {
      toast({
        title: "Error",
        description: err.message || "Failed to send verification code",
        variant: "destructive",
      });
      return false;
    }
  };

  const verify2FACode = async (userEmail: string, code: string) => {
    try {
      const { data, error } = await supabase.functions.invoke("send-2fa-code", {
        body: { email: userEmail, action: "verify", code },
      });

      if (error) throw error;

      return data?.valid === true;
    } catch (err: any) {
      toast({
        title: "Error",
        description: err.message || "Failed to verify code",
        variant: "destructive",
      });
      return false;
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);

    try {
      if (isSignUp) {
        const validation = signUpSchema.safeParse({ username, email, password });
        if (!validation.success) {
          toast({
            title: "Validation Error",
            description: validation.error.errors[0].message,
            variant: "destructive",
          });
          setLoading(false);
          return;
        }

        const { error } = await signUp(email, password, username, enable2FA);
        if (error) {
          toast({
            title: "Sign Up Failed",
            description: error.message,
            variant: "destructive",
          });
        } else {
          // If 2FA enabled, update profile and send code
          if (enable2FA) {
            // Profile will be created by trigger, we'll update 2FA setting after login
            toast({
              title: "Account Created",
              description: "Please verify your email to enable 2FA on next login.",
            });
          } else {
            toast({
              title: "Account Created",
              description: "Welcome to Rewarder.Fun! You can now import your tokens.",
            });
          }
        }
      } else {
        // Sign In flow
        const validation = signInSchema.safeParse({ email, password });
        if (!validation.success) {
          toast({
            title: "Validation Error",
            description: validation.error.errors[0].message,
            variant: "destructive",
          });
          setLoading(false);
          return;
        }

        // First check if user has 2FA enabled
        const { error: signInError, data: signInData } = await supabase.auth.signInWithPassword({
          email,
          password,
        });

        if (signInError) {
          toast({
            title: "Sign In Failed",
            description: signInError.message,
            variant: "destructive",
          });
          setLoading(false);
          return;
        }

        // Check if 2FA is enabled for this user
        const { data: profileData } = await supabase
          .from("profiles")
          .select("email_2fa_enabled")
          .eq("user_id", signInData.user.id)
          .single();

        if (profileData?.email_2fa_enabled) {
          // Sign out temporarily and require 2FA
          await supabase.auth.signOut();
          setPendingCredentials({ email, password });
          
          // Send 2FA code
          const sent = await send2FACode(email);
          if (sent) {
            setAuthStep("2fa-verify");
          }
        }
        // If 2FA not enabled, user is already signed in
      }
    } catch (err) {
      toast({
        title: "Error",
        description: "An unexpected error occurred",
        variant: "destructive",
      });
    }

    setLoading(false);
  };

  const handle2FAVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pendingCredentials) return;
    
    setLoading(true);

    const isValid = await verify2FACode(pendingCredentials.email, twoFACode);

    if (isValid) {
      // Code verified, complete sign in
      const { error } = await supabase.auth.signInWithPassword({
        email: pendingCredentials.email,
        password: pendingCredentials.password,
      });

      if (error) {
        toast({
          title: "Sign In Failed",
          description: error.message,
          variant: "destructive",
        });
      } else {
        toast({
          title: "Welcome Back",
          description: "Successfully signed in with 2FA",
        });
      }
    } else {
      toast({
        title: "Invalid Code",
        description: "The verification code is invalid or expired",
        variant: "destructive",
      });
    }

    setLoading(false);
  };

  const handleResendCode = async () => {
    if (!pendingCredentials) return;
    setLoading(true);
    await send2FACode(pendingCredentials.email);
    setLoading(false);
  };

  const handleBack = () => {
    setAuthStep("credentials");
    setTwoFACode("");
    setPendingCredentials(null);
  };

  // 2FA Verification Step
  if (authStep === "2fa-verify") {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center p-4">
        <div className="w-full max-w-md">
          {/* Logo */}
          <div className="flex items-center justify-center gap-3 mb-8">
            <div className="w-12 h-12 rounded-xl bg-gradient-primary flex items-center justify-center shadow-[0_0_30px_hsl(142_76%_45%/0.4)]">
              <Shield className="w-7 h-7 text-primary-foreground" />
            </div>
            <div className="flex flex-col">
              <span className="font-bold text-2xl text-foreground leading-tight">
                2FA <span className="text-gradient">Verification</span>
              </span>
            </div>
          </div>

          {/* 2FA Card */}
          <div className="rounded-2xl border border-primary/30 bg-background/40 backdrop-blur-xl p-8 shadow-[0_0_50px_hsl(142_76%_45%/0.1)]">
            <h2 className="text-xl font-bold text-foreground mb-2 text-center">
              Enter Verification Code
            </h2>
            <p className="text-sm text-muted-foreground mb-6 text-center">
              We sent a 6-digit code to <span className="text-primary">{pendingCredentials?.email}</span>
            </p>

            <form onSubmit={handle2FAVerify} className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="code" className="text-sm text-foreground">
                  Verification Code
                </Label>
                <Input
                  id="code"
                  type="text"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  maxLength={6}
                  placeholder="000000"
                  value={twoFACode}
                  onChange={(e) => setTwoFACode(e.target.value.replace(/\D/g, ""))}
                  className="text-center text-2xl tracking-[0.5em] font-mono bg-background/50 border-primary/30 focus:border-primary"
                  required
                />
              </div>

              <Button
                type="submit"
                className="w-full"
                variant="hero"
                disabled={loading || twoFACode.length !== 6}
              >
                {loading ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin mr-2" />
                    Verifying...
                  </>
                ) : (
                  "Verify & Sign In"
                )}
              </Button>
            </form>

            <div className="mt-6 flex flex-col gap-2 text-center">
              <button
                type="button"
                onClick={handleResendCode}
                disabled={loading}
                className="text-sm text-primary hover:text-primary/80 transition-colors"
              >
                Didn't receive the code? Resend
              </button>
              <button
                type="button"
                onClick={handleBack}
                className="text-sm text-muted-foreground hover:text-foreground transition-colors"
              >
                ← Back to login
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background flex items-center justify-center p-4">
      <div className="w-full max-w-md">
        {/* Logo */}
        <div className="flex items-center justify-center gap-3 mb-8">
          <div className="w-12 h-12 rounded-xl bg-gradient-primary flex items-center justify-center shadow-[0_0_30px_hsl(142_76%_45%/0.4)]">
            <ArrowUpRight className="w-7 h-7 text-primary-foreground" />
          </div>
          <div className="flex flex-col">
            <span className="font-bold text-2xl text-foreground leading-tight">
              Rewarder<span className="text-gradient">.Fun</span>
            </span>
          </div>
        </div>

        {/* Auth Card */}
        <div className="rounded-2xl border border-primary/30 bg-background/40 backdrop-blur-xl p-8 shadow-[0_0_50px_hsl(142_76%_45%/0.1)]">
          <h2 className="text-xl font-bold text-foreground mb-2 text-center">
            {isSignUp ? "Create Account" : "Welcome Back"}
          </h2>
          <p className="text-sm text-muted-foreground mb-6 text-center">
            {isSignUp 
              ? "Sign up to start managing your tokens" 
              : "Sign in to access your dashboard"}
          </p>

          <form onSubmit={handleSubmit} className="space-y-4">
            {isSignUp && (
              <div className="space-y-2">
                <Label htmlFor="username" className="text-sm text-foreground">
                  Username
                </Label>
                <div className="relative">
                  <User className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                  <Input
                    id="username"
                    type="text"
                    placeholder="Choose a username"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    className="pl-10 bg-background/50 border-primary/30 focus:border-primary"
                    required
                  />
                </div>
              </div>
            )}

            <div className="space-y-2">
              <Label htmlFor="email" className="text-sm text-foreground">
                Email
              </Label>
              <div className="relative">
                <Mail className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                <Input
                  id="email"
                  type="email"
                  placeholder="Enter your email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="pl-10 bg-background/50 border-primary/30 focus:border-primary"
                  required
                />
              </div>
            </div>

            <div className="space-y-2">
              <Label htmlFor="password" className="text-sm text-foreground">
                Password
              </Label>
              <div className="relative">
                <Lock className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                <Input
                  id="password"
                  type="password"
                  placeholder={isSignUp ? "Create a password" : "Enter your password"}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="pl-10 bg-background/50 border-primary/30 focus:border-primary"
                  required
                />
              </div>
            </div>

            {isSignUp && (
              <div className="flex items-start gap-3 p-3 rounded-lg bg-primary/5 border border-primary/20">
                <Checkbox
                  id="2fa"
                  checked={enable2FA}
                  onCheckedChange={(checked) => setEnable2FA(checked as boolean)}
                  className="mt-0.5"
                />
                <div className="flex-1">
                  <Label htmlFor="2fa" className="text-sm text-foreground flex items-center gap-2 cursor-pointer">
                    <Shield className="w-4 h-4 text-primary" />
                    Enable Email 2FA
                  </Label>
                  <p className="text-xs text-muted-foreground mt-1">
                    Receive a verification code via email on each login
                  </p>
                </div>
              </div>
            )}

            <Button
              type="submit"
              className="w-full"
              variant="hero"
              disabled={loading}
            >
              {loading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin mr-2" />
                  Loading...
                </>
              ) : (
                isSignUp ? "Create Account" : "Sign In"
              )}
            </Button>
          </form>

          <div className="mt-6 text-center">
            <button
              type="button"
              onClick={() => setIsSignUp(!isSignUp)}
              className="text-sm text-primary hover:text-primary/80 transition-colors"
            >
              {isSignUp 
                ? "Already have an account? Sign in" 
                : "Don't have an account? Sign up"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export default Auth;
