-- Enable realtime payloads for flywheel_transactions
ALTER TABLE public.flywheel_transactions REPLICA IDENTITY FULL;

-- Add flywheel_transactions to realtime publication
ALTER PUBLICATION supabase_realtime ADD TABLE public.flywheel_transactions;