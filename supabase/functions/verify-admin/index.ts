import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.89.0";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

serve(async (req) => {
  // Handle CORS preflight
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const supabaseServiceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    
    // Get user from Authorization header
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) {
      console.log("[verify-admin] No authorization header");
      return new Response(JSON.stringify({ is_admin: false, error: "No authorization" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const token = authHeader.replace("Bearer ", "");
    
    // Reject service key as user token - this endpoint is for user verification only
    if (token === supabaseServiceKey) {
      console.log("[verify-admin] Service key cannot be used for admin verification");
      return new Response(JSON.stringify({ is_admin: false, error: "Invalid token type" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }
    
    // Create client and verify user
    const supabase = createClient(supabaseUrl, supabaseServiceKey);
    
    const { data: { user }, error: authError } = await supabase.auth.getUser(token);
    
    if (authError || !user) {
      console.log("[verify-admin] Invalid user token:", authError?.message);
      return new Response(JSON.stringify({ is_admin: false, error: "Invalid token" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    console.log(`[verify-admin] Checking admin status for user: ${user.id}`);

    // Check admin role in user_roles table
    const { data: roleData, error: roleError } = await supabase
      .from("user_roles")
      .select("role")
      .eq("user_id", user.id)
      .eq("role", "admin")
      .maybeSingle();

    if (roleError) {
      console.error("[verify-admin] Error checking role:", roleError.message);
      return new Response(JSON.stringify({ is_admin: false, error: "Role check failed" }), {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const isAdmin = !!roleData;
    console.log(`[verify-admin] User ${user.id} is_admin: ${isAdmin}`);

    return new Response(JSON.stringify({ 
      is_admin: isAdmin,
      user_id: user.id,
      verified_at: new Date().toISOString()
    }), {
      status: 200,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });

  } catch (err: any) {
    console.error("[verify-admin] Error:", err);
    return new Response(JSON.stringify({ is_admin: false, error: err.message }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
