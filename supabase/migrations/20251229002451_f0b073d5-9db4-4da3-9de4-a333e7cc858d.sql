-- Enable pg_cron and pg_net extensions
CREATE EXTENSION IF NOT EXISTS pg_cron WITH SCHEMA extensions;
CREATE EXTENSION IF NOT EXISTS pg_net WITH SCHEMA extensions;

-- Schedule auto-run rewards every 30 minutes
SELECT cron.schedule(
  'auto-run-rewards-30min',
  '*/30 * * * *',
  $$
  SELECT net.http_post(
    url := 'https://cgkhmoskiaibyeifbpng.supabase.co/functions/v1/auto-run-rewards',
    headers := '{"Content-Type": "application/json", "Authorization": "Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImNna2htb3NraWFpYnllaWZicG5nIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NjY5NTQ3NTksImV4cCI6MjA4MjUzMDc1OX0.QWLLY2n_r9KMOetsfGWNE0P1AfJUUVMWsB0JH5WrasE"}'::jsonb
  ) AS request_id;
  $$
);