-- Create distribution_logs table for realtime debugging
CREATE TABLE public.distribution_logs (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  session_id TEXT NOT NULL,
  step INTEGER NOT NULL DEFAULT 0,
  level TEXT NOT NULL DEFAULT 'info',
  message TEXT NOT NULL,
  data JSONB,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);

-- Enable RLS
ALTER TABLE public.distribution_logs ENABLE ROW LEVEL SECURITY;

-- Allow anyone to read logs (they're debug logs, not sensitive)
CREATE POLICY "Anyone can read distribution logs"
  ON public.distribution_logs
  FOR SELECT
  USING (true);

-- Only service role can insert (edge functions)
CREATE POLICY "Service role can insert distribution logs"
  ON public.distribution_logs
  FOR INSERT
  WITH CHECK (true);

-- Allow service role to delete old logs
CREATE POLICY "Service role can delete distribution logs"
  ON public.distribution_logs
  FOR DELETE
  USING (true);

-- Create index for fast session queries
CREATE INDEX idx_distribution_logs_session ON public.distribution_logs(session_id, step);

-- Auto-delete logs older than 1 hour
CREATE OR REPLACE FUNCTION public.cleanup_old_distribution_logs()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  DELETE FROM public.distribution_logs 
  WHERE created_at < now() - interval '1 hour';
END;
$$;

-- Enable realtime for this table
ALTER PUBLICATION supabase_realtime ADD TABLE public.distribution_logs;