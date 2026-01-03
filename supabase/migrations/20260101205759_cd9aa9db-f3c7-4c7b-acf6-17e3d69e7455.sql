-- Add policy to allow public read access to tokens for the homepage
CREATE POLICY "Anyone can view tokens for public display"
ON public.tokens
FOR SELECT
USING (true);

-- Add policy to allow public read access to flywheel_transactions for stats
CREATE POLICY "Anyone can view distribution stats"
ON public.flywheel_transactions
FOR SELECT
USING (flywheel_type = 'distribution' AND status = 'success');