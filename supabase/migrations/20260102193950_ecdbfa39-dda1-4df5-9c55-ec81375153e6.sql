-- Add reward allocation percentage and dev wallet for split rewards
ALTER TABLE public.flywheel_configs
ADD COLUMN IF NOT EXISTS reward_allocation_percentage numeric NOT NULL DEFAULT 100,
ADD COLUMN IF NOT EXISTS dev_split_wallet_address text;

-- Add check constraint for percentage range (10-100)
ALTER TABLE public.flywheel_configs
ADD CONSTRAINT reward_allocation_percentage_range CHECK (reward_allocation_percentage >= 10 AND reward_allocation_percentage <= 100);

-- Comment for documentation
COMMENT ON COLUMN public.flywheel_configs.reward_allocation_percentage IS 'Percentage of claimed SOL to use for rewards (10-100). Remaining goes to dev_split_wallet_address.';
COMMENT ON COLUMN public.flywheel_configs.dev_split_wallet_address IS 'Wallet address to receive the non-reward portion of claimed SOL when reward_allocation_percentage < 100.';