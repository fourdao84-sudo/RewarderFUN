-- Allow admins to update wallets (for claiming on behalf of users)
CREATE POLICY "Admins can update all wallets"
ON public.wallets
FOR UPDATE
USING (public.has_role(auth.uid(), 'admin'));