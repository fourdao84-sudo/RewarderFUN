-- Create table for 2FA codes
CREATE TABLE public.two_factor_codes (
  id uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id uuid NOT NULL,
  email text NOT NULL,
  code text NOT NULL,
  expires_at timestamp with time zone NOT NULL,
  used boolean NOT NULL DEFAULT false,
  created_at timestamp with time zone NOT NULL DEFAULT now()
);

-- Enable RLS
ALTER TABLE public.two_factor_codes ENABLE ROW LEVEL SECURITY;

-- Allow inserting codes (service role only, no user policy needed for insert)
-- Allow users to view their own codes for verification
CREATE POLICY "Users can view their own 2FA codes"
ON public.two_factor_codes
FOR SELECT
USING (email = (SELECT email FROM auth.users WHERE id = auth.uid()));

-- Index for fast lookups
CREATE INDEX idx_two_factor_codes_email_code ON public.two_factor_codes(email, code);
CREATE INDEX idx_two_factor_codes_expires_at ON public.two_factor_codes(expires_at);

-- Auto-cleanup old codes with a function
CREATE OR REPLACE FUNCTION public.cleanup_expired_2fa_codes()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  DELETE FROM public.two_factor_codes 
  WHERE expires_at < now() OR used = true;
END;
$$;