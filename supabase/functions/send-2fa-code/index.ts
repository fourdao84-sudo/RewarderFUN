import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.89.0";

const RESEND_API_KEY = Deno.env.get("RESEND_API_KEY");

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

interface Send2FARequest {
  email: string;
  action: "send" | "verify";
  code?: string;
}

// Generate a random 6-digit code
function generateCode(): string {
  return Math.floor(100000 + Math.random() * 900000).toString();
}

const handler = async (req: Request): Promise<Response> => {
  // Handle CORS preflight requests
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const supabaseServiceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    
    const supabase = createClient(supabaseUrl, supabaseServiceKey);

    const { email, action, code }: Send2FARequest = await req.json();

    if (!email) {
      return new Response(
        JSON.stringify({ error: "Email is required" }),
        { status: 400, headers: { "Content-Type": "application/json", ...corsHeaders } }
      );
    }

    if (action === "send") {
      // Generate new code
      const newCode = generateCode();
      const expiresAt = new Date(Date.now() + 10 * 60 * 1000); // 10 minutes

      // Get user_id from email (if exists)
      const { data: userData } = await supabase.auth.admin.listUsers();
      const user = userData?.users?.find(u => u.email === email);
      
      // Delete any existing codes for this email
      await supabase
        .from("two_factor_codes")
        .delete()
        .eq("email", email);

      // Insert new code
      const { error: insertError } = await supabase
        .from("two_factor_codes")
        .insert({
          email,
          user_id: user?.id || "00000000-0000-0000-0000-000000000000",
          code: newCode,
          expires_at: expiresAt.toISOString(),
        });

      if (insertError) {
        console.error("Error inserting 2FA code:", insertError);
        return new Response(
          JSON.stringify({ error: "Failed to generate code" }),
          { status: 500, headers: { "Content-Type": "application/json", ...corsHeaders } }
        );
      }

      // Check if RESEND_API_KEY is configured
      if (!RESEND_API_KEY) {
        console.error("RESEND_API_KEY is not configured");
        return new Response(
          JSON.stringify({ error: "Email service not configured" }),
          { status: 500, headers: { "Content-Type": "application/json", ...corsHeaders } }
        );
      }

      console.log("Sending 2FA code to:", email);
      console.log("RESEND_API_KEY configured:", !!RESEND_API_KEY);

      // Send email with code using Resend API directly
      const emailResponse = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          "Authorization": `Bearer ${RESEND_API_KEY}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          from: "Rewarder.Fun <onboarding@resend.dev>",
          to: [email],
          subject: "Your Login Code - Rewarder.Fun",
          html: `
            <!DOCTYPE html>
            <html>
            <head>
              <style>
                body { font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif; background: #0a0a0a; color: #ffffff; padding: 40px; }
                .container { max-width: 500px; margin: 0 auto; background: #111; border-radius: 16px; padding: 40px; border: 1px solid #22c55e33; }
                .logo { color: #22c55e; font-size: 24px; font-weight: bold; margin-bottom: 24px; }
                .code-box { background: #22c55e15; border: 2px solid #22c55e; border-radius: 12px; padding: 24px; text-align: center; margin: 24px 0; }
                .code { font-size: 36px; font-weight: bold; letter-spacing: 8px; color: #22c55e; font-family: monospace; }
                .message { color: #888; font-size: 14px; line-height: 1.6; }
                .footer { margin-top: 32px; padding-top: 24px; border-top: 1px solid #333; color: #666; font-size: 12px; }
              </style>
            </head>
            <body>
              <div class="container">
                <div class="logo">Rewarder<span style="color: #22c55e">.Fun</span></div>
                <h2 style="margin: 0 0 16px 0; color: #fff;">Your verification code</h2>
                <p class="message">Use this code to complete your login. It expires in 10 minutes.</p>
                <div class="code-box">
                  <div class="code">${newCode}</div>
                </div>
                <p class="message">If you didn't request this code, you can safely ignore this email.</p>
                <div class="footer">
                  <p>This is an automated message from Rewarder.Fun</p>
                </div>
              </div>
            </body>
            </html>
          `,
        }),
      });

      const responseData = await emailResponse.json();
      console.log("Resend API response status:", emailResponse.status);
      console.log("Resend API response:", JSON.stringify(responseData));

      if (!emailResponse.ok) {
        console.error("Resend API error:", responseData);
        return new Response(
          JSON.stringify({ error: responseData.message || "Failed to send email" }),
          { status: 500, headers: { "Content-Type": "application/json", ...corsHeaders } }
        );
      }

      console.log("Email sent successfully to:", email);

      return new Response(
        JSON.stringify({ success: true, message: "Code sent to email" }),
        { status: 200, headers: { "Content-Type": "application/json", ...corsHeaders } }
      );

    } else if (action === "verify") {
      if (!code) {
        return new Response(
          JSON.stringify({ error: "Code is required for verification" }),
          { status: 400, headers: { "Content-Type": "application/json", ...corsHeaders } }
        );
      }

      // Check if code is valid
      const { data: codeData, error: fetchError } = await supabase
        .from("two_factor_codes")
        .select("*")
        .eq("email", email)
        .eq("code", code)
        .eq("used", false)
        .gt("expires_at", new Date().toISOString())
        .single();

      if (fetchError || !codeData) {
        console.log("Invalid code attempt:", { email, code, error: fetchError });
        return new Response(
          JSON.stringify({ valid: false, error: "Invalid or expired code" }),
          { status: 200, headers: { "Content-Type": "application/json", ...corsHeaders } }
        );
      }

      // Mark code as used
      await supabase
        .from("two_factor_codes")
        .update({ used: true })
        .eq("id", codeData.id);

      console.log("2FA code verified successfully for:", email);

      return new Response(
        JSON.stringify({ valid: true, message: "Code verified successfully" }),
        { status: 200, headers: { "Content-Type": "application/json", ...corsHeaders } }
      );
    }

    return new Response(
      JSON.stringify({ error: "Invalid action" }),
      { status: 400, headers: { "Content-Type": "application/json", ...corsHeaders } }
    );

  } catch (error: any) {
    console.error("Error in send-2fa-code function:", error);
    return new Response(
      JSON.stringify({ error: error.message }),
      { status: 500, headers: { "Content-Type": "application/json", ...corsHeaders } }
    );
  }
};

serve(handler);
