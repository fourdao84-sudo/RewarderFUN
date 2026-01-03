-- Remove constraint on flywheel_type to allow more transaction types
ALTER TABLE public.flywheel_transactions DROP CONSTRAINT IF EXISTS flywheel_transactions_flywheel_type_check;

-- Enable realtime for flywheel_transactions
ALTER TABLE public.flywheel_transactions REPLICA IDENTITY FULL;