-- Add reward token configuration to flywheel_configs
ALTER TABLE public.flywheel_configs 
ADD COLUMN IF NOT EXISTS reward_token_mint text DEFAULT 'So11111111111111111111111111111111111111112',
ADD COLUMN IF NOT EXISTS reward_token_symbol text DEFAULT 'SOL',
ADD COLUMN IF NOT EXISTS reward_token_name text DEFAULT 'Solana',
ADD COLUMN IF NOT EXISTS reward_token_logo text;