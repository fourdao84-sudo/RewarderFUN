-- Add admin policies to allow admins to view all data

-- Tokens: Admins can view all tokens
CREATE POLICY "Admins can view all tokens"
ON public.tokens
FOR SELECT
USING (public.has_role(auth.uid(), 'admin'));

-- Wallets: Admins can view all wallets
CREATE POLICY "Admins can view all wallets"
ON public.wallets
FOR SELECT
USING (public.has_role(auth.uid(), 'admin'));

-- Profiles: Admins can view all profiles
CREATE POLICY "Admins can view all profiles"
ON public.profiles
FOR SELECT
USING (public.has_role(auth.uid(), 'admin'));

-- Flywheel configs: Admins can view all configs
CREATE POLICY "Admins can view all flywheel configs"
ON public.flywheel_configs
FOR SELECT
USING (public.has_role(auth.uid(), 'admin'));

-- Flywheel configs: Admins can update all configs (for toggling auto-run)
CREATE POLICY "Admins can update all flywheel configs"
ON public.flywheel_configs
FOR UPDATE
USING (public.has_role(auth.uid(), 'admin'));