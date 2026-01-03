-- Remove status check constraint to allow more statuses
ALTER TABLE public.flywheel_transactions DROP CONSTRAINT IF EXISTS flywheel_transactions_status_check;