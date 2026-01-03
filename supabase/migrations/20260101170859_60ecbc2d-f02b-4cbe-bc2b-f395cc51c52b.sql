-- Allow admins to view all flywheel transactions
CREATE POLICY "Admins can view all flywheel transactions"
ON public.flywheel_transactions
FOR SELECT
USING (has_role(auth.uid(), 'admin'::app_role));