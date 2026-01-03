-- Add auto_run field to flywheel_configs for automatic 24h distributions
ALTER TABLE public.flywheel_configs 
ADD COLUMN IF NOT EXISTS auto_run_enabled boolean NOT NULL DEFAULT false;

ALTER TABLE public.flywheel_configs 
ADD COLUMN IF NOT EXISTS auto_run_amount_sol numeric NOT NULL DEFAULT 0.1;

ALTER TABLE public.flywheel_configs 
ADD COLUMN IF NOT EXISTS auto_run_started_at timestamp with time zone;

ALTER TABLE public.flywheel_configs 
ADD COLUMN IF NOT EXISTS last_auto_run_at timestamp with time zone;