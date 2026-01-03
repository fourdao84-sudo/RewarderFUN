CREATE EXTENSION IF NOT EXISTS "pg_graphql" WITH SCHEMA "graphql";
CREATE EXTENSION IF NOT EXISTS "pg_stat_statements" WITH SCHEMA "extensions";
CREATE EXTENSION IF NOT EXISTS "pgcrypto" WITH SCHEMA "extensions";
CREATE EXTENSION IF NOT EXISTS "plpgsql" WITH SCHEMA "pg_catalog";
CREATE EXTENSION IF NOT EXISTS "supabase_vault" WITH SCHEMA "vault";
CREATE EXTENSION IF NOT EXISTS "uuid-ossp" WITH SCHEMA "extensions";
BEGIN;

--
-- PostgreSQL database dump
--


-- Dumped from database version 17.6
-- Dumped by pg_dump version 18.1

SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET transaction_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', false);
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;

--
-- Name: public; Type: SCHEMA; Schema: -; Owner: -
--



--
-- Name: handle_new_user(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.handle_new_user() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
BEGIN
  INSERT INTO public.profiles (user_id, username)
  VALUES (new.id, new.raw_user_meta_data ->> 'username');
  RETURN new;
END;
$$;


--
-- Name: update_updated_at_column(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.update_updated_at_column() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;


SET default_table_access_method = heap;

--
-- Name: flywheel_configs; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.flywheel_configs (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    token_id uuid NOT NULL,
    user_id uuid NOT NULL,
    reflections_enabled boolean DEFAULT false NOT NULL,
    reflections_percentage numeric(5,2) DEFAULT 1.00 NOT NULL,
    decay_reflections_enabled boolean DEFAULT false NOT NULL,
    decay_multiplier numeric(4,2) DEFAULT 1.50 NOT NULL,
    decay_period_days integer DEFAULT 7 NOT NULL,
    loyalty_enabled boolean DEFAULT false NOT NULL,
    loyalty_min_hold_days integer DEFAULT 7 NOT NULL,
    loyalty_percentage numeric(5,2) DEFAULT 2.00 NOT NULL,
    reentry_penalty_enabled boolean DEFAULT false NOT NULL,
    reentry_penalty_percentage numeric(5,2) DEFAULT 5.00 NOT NULL,
    reentry_cooldown_hours integer DEFAULT 24 NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    buyback_burn_enabled boolean DEFAULT false NOT NULL,
    buyback_threshold_sol numeric(10,4) DEFAULT 0.5 NOT NULL,
    buyback_burn_percentage numeric(5,2) DEFAULT 50.00 NOT NULL,
    volatility_absorber_enabled boolean DEFAULT false NOT NULL,
    volatility_deviation_threshold numeric(5,2) DEFAULT 10.00 NOT NULL,
    volatility_buyback_percentage numeric(5,2) DEFAULT 30.00 NOT NULL,
    trend_accelerator_enabled boolean DEFAULT false NOT NULL,
    trend_resistance_buffer numeric(5,2) DEFAULT 5.00 NOT NULL,
    trend_boost_percentage numeric(5,2) DEFAULT 25.00 NOT NULL,
    dump_shield_enabled boolean DEFAULT false NOT NULL,
    dump_drop_threshold numeric(5,2) DEFAULT 10.00 NOT NULL,
    dump_recovery_percentage numeric(5,2) DEFAULT 40.00 NOT NULL
);


--
-- Name: flywheel_transactions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.flywheel_transactions (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    token_id uuid NOT NULL,
    user_id uuid NOT NULL,
    flywheel_type text NOT NULL,
    action text NOT NULL,
    amount_sol numeric(20,9),
    amount_tokens numeric(30,0),
    recipient_address text,
    tx_signature text,
    status text DEFAULT 'pending'::text NOT NULL,
    details jsonb,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT flywheel_transactions_flywheel_type_check CHECK ((flywheel_type = ANY (ARRAY['reflections'::text, 'decay_reflections'::text, 'loyalty'::text, 'reentry_penalty'::text, 'buyback_burn'::text, 'volatility_absorber'::text, 'trend_accelerator'::text, 'dump_shield'::text]))),
    CONSTRAINT flywheel_transactions_status_check CHECK ((status = ANY (ARRAY['pending'::text, 'success'::text, 'failed'::text])))
);


--
-- Name: holder_scan_holders; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.holder_scan_holders (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    scan_id uuid NOT NULL,
    wallet_address text NOT NULL,
    balance numeric DEFAULT 0 NOT NULL,
    percentage numeric DEFAULT 0 NOT NULL,
    first_buy_at timestamp with time zone,
    last_buy_at timestamp with time zone,
    last_sell_at timestamp with time zone,
    last_full_exit_at timestamp with time zone,
    holding_since timestamp with time zone,
    last_activity_at timestamp with time zone,
    buy_count integer DEFAULT 0 NOT NULL,
    sell_count integer DEFAULT 0 NOT NULL,
    days_held integer DEFAULT 0 NOT NULL,
    days_since_last_sell integer DEFAULT 0 NOT NULL,
    total_bought numeric DEFAULT 0 NOT NULL,
    total_sold numeric DEFAULT 0 NOT NULL,
    processed boolean DEFAULT false NOT NULL,
    error text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: holder_scans; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.holder_scans (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    mint text NOT NULL,
    token_id uuid,
    min_percentage_threshold numeric DEFAULT 0.05 NOT NULL,
    status text DEFAULT 'pending'::text NOT NULL,
    total_holders integer DEFAULT 0 NOT NULL,
    significant_holders integer DEFAULT 0 NOT NULL,
    processed_holders integer DEFAULT 0 NOT NULL,
    error_holders integer DEFAULT 0 NOT NULL,
    error_message text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT holder_scans_status_check CHECK ((status = ANY (ARRAY['pending'::text, 'running'::text, 'completed'::text, 'failed'::text])))
);


--
-- Name: profiles; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.profiles (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    username text NOT NULL,
    email_2fa_enabled boolean DEFAULT false,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: token_holders; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.token_holders (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    token_id uuid NOT NULL,
    wallet_address text NOT NULL,
    balance numeric DEFAULT 0 NOT NULL,
    percentage numeric DEFAULT 0 NOT NULL,
    first_buy_at timestamp with time zone,
    last_buy_at timestamp with time zone,
    last_sell_at timestamp with time zone,
    last_activity_at timestamp with time zone,
    total_bought numeric DEFAULT 0 NOT NULL,
    total_sold numeric DEFAULT 0 NOT NULL,
    buy_count integer DEFAULT 0 NOT NULL,
    sell_count integer DEFAULT 0 NOT NULL,
    holding_since timestamp with time zone,
    days_held integer DEFAULT 0 NOT NULL,
    last_full_exit_at timestamp with time zone,
    is_dev_wallet boolean DEFAULT false NOT NULL,
    is_contract boolean DEFAULT false NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: token_holder_stats; Type: VIEW; Schema: public; Owner: -
--

CREATE VIEW public.token_holder_stats WITH (security_invoker='true') AS
 SELECT token_id,
    count(*) AS total_holders,
    count(*) FILTER (WHERE (balance > (0)::numeric)) AS active_holders,
    sum(balance) AS total_supply_tracked,
    avg(percentage) AS avg_holding_percentage,
    avg(days_held) AS avg_days_held,
    count(*) FILTER (WHERE (days_held >= 7)) AS holders_7_days_plus,
    count(*) FILTER (WHERE (days_held >= 30)) AS holders_30_days_plus,
    count(*) FILTER (WHERE ((last_sell_at IS NULL) AND (first_buy_at IS NOT NULL))) AS diamond_hands
   FROM public.token_holders
  GROUP BY token_id;


--
-- Name: tokens; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.tokens (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    wallet_id uuid NOT NULL,
    user_id uuid NOT NULL,
    mint_address text NOT NULL,
    name text,
    symbol text,
    description text,
    image_url text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: wallets; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.wallets (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    wallet_address text NOT NULL,
    encrypted_private_key text NOT NULL,
    network text DEFAULT 'devnet'::text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT wallets_network_check CHECK ((network = ANY (ARRAY['devnet'::text, 'mainnet-beta'::text])))
);


--
-- Name: flywheel_configs flywheel_configs_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.flywheel_configs
    ADD CONSTRAINT flywheel_configs_pkey PRIMARY KEY (id);


--
-- Name: flywheel_configs flywheel_configs_token_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.flywheel_configs
    ADD CONSTRAINT flywheel_configs_token_id_key UNIQUE (token_id);


--
-- Name: flywheel_transactions flywheel_transactions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.flywheel_transactions
    ADD CONSTRAINT flywheel_transactions_pkey PRIMARY KEY (id);


--
-- Name: holder_scan_holders holder_scan_holders_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.holder_scan_holders
    ADD CONSTRAINT holder_scan_holders_pkey PRIMARY KEY (id);


--
-- Name: holder_scan_holders holder_scan_holders_scan_id_wallet_address_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.holder_scan_holders
    ADD CONSTRAINT holder_scan_holders_scan_id_wallet_address_key UNIQUE (scan_id, wallet_address);


--
-- Name: holder_scans holder_scans_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.holder_scans
    ADD CONSTRAINT holder_scans_pkey PRIMARY KEY (id);


--
-- Name: profiles profiles_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.profiles
    ADD CONSTRAINT profiles_pkey PRIMARY KEY (id);


--
-- Name: profiles profiles_user_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.profiles
    ADD CONSTRAINT profiles_user_id_key UNIQUE (user_id);


--
-- Name: profiles profiles_username_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.profiles
    ADD CONSTRAINT profiles_username_key UNIQUE (username);


--
-- Name: token_holders token_holders_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.token_holders
    ADD CONSTRAINT token_holders_pkey PRIMARY KEY (id);


--
-- Name: token_holders token_holders_token_id_wallet_address_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.token_holders
    ADD CONSTRAINT token_holders_token_id_wallet_address_key UNIQUE (token_id, wallet_address);


--
-- Name: tokens tokens_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tokens
    ADD CONSTRAINT tokens_pkey PRIMARY KEY (id);


--
-- Name: tokens tokens_wallet_id_mint_address_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tokens
    ADD CONSTRAINT tokens_wallet_id_mint_address_key UNIQUE (wallet_id, mint_address);


--
-- Name: wallets wallets_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.wallets
    ADD CONSTRAINT wallets_pkey PRIMARY KEY (id);


--
-- Name: wallets wallets_user_id_wallet_address_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.wallets
    ADD CONSTRAINT wallets_user_id_wallet_address_key UNIQUE (user_id, wallet_address);


--
-- Name: idx_flywheel_transactions_created; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_flywheel_transactions_created ON public.flywheel_transactions USING btree (created_at DESC);


--
-- Name: idx_flywheel_transactions_token; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_flywheel_transactions_token ON public.flywheel_transactions USING btree (token_id);


--
-- Name: idx_flywheel_transactions_type; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_flywheel_transactions_type ON public.flywheel_transactions USING btree (flywheel_type);


--
-- Name: idx_holder_scan_holders_processed; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_holder_scan_holders_processed ON public.holder_scan_holders USING btree (scan_id, processed);


--
-- Name: idx_holder_scan_holders_scan_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_holder_scan_holders_scan_id ON public.holder_scan_holders USING btree (scan_id);


--
-- Name: idx_holder_scans_mint; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_holder_scans_mint ON public.holder_scans USING btree (mint);


--
-- Name: idx_holder_scans_status; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_holder_scans_status ON public.holder_scans USING btree (status);


--
-- Name: idx_token_holders_percentage; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_token_holders_percentage ON public.token_holders USING btree (token_id, percentage DESC);


--
-- Name: idx_token_holders_token_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_token_holders_token_id ON public.token_holders USING btree (token_id);


--
-- Name: idx_token_holders_wallet; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_token_holders_wallet ON public.token_holders USING btree (wallet_address);


--
-- Name: flywheel_configs update_flywheel_configs_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER update_flywheel_configs_updated_at BEFORE UPDATE ON public.flywheel_configs FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();


--
-- Name: holder_scan_holders update_holder_scan_holders_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER update_holder_scan_holders_updated_at BEFORE UPDATE ON public.holder_scan_holders FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();


--
-- Name: holder_scans update_holder_scans_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER update_holder_scans_updated_at BEFORE UPDATE ON public.holder_scans FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();


--
-- Name: profiles update_profiles_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER update_profiles_updated_at BEFORE UPDATE ON public.profiles FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();


--
-- Name: token_holders update_token_holders_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER update_token_holders_updated_at BEFORE UPDATE ON public.token_holders FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();


--
-- Name: tokens update_tokens_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER update_tokens_updated_at BEFORE UPDATE ON public.tokens FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();


--
-- Name: flywheel_configs flywheel_configs_token_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.flywheel_configs
    ADD CONSTRAINT flywheel_configs_token_id_fkey FOREIGN KEY (token_id) REFERENCES public.tokens(id) ON DELETE CASCADE;


--
-- Name: flywheel_transactions flywheel_transactions_token_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.flywheel_transactions
    ADD CONSTRAINT flywheel_transactions_token_id_fkey FOREIGN KEY (token_id) REFERENCES public.tokens(id) ON DELETE CASCADE;


--
-- Name: holder_scan_holders holder_scan_holders_scan_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.holder_scan_holders
    ADD CONSTRAINT holder_scan_holders_scan_id_fkey FOREIGN KEY (scan_id) REFERENCES public.holder_scans(id) ON DELETE CASCADE;


--
-- Name: holder_scans holder_scans_token_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.holder_scans
    ADD CONSTRAINT holder_scans_token_id_fkey FOREIGN KEY (token_id) REFERENCES public.tokens(id) ON DELETE CASCADE;


--
-- Name: profiles profiles_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.profiles
    ADD CONSTRAINT profiles_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;


--
-- Name: token_holders token_holders_token_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.token_holders
    ADD CONSTRAINT token_holders_token_id_fkey FOREIGN KEY (token_id) REFERENCES public.tokens(id) ON DELETE CASCADE;


--
-- Name: tokens tokens_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tokens
    ADD CONSTRAINT tokens_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;


--
-- Name: tokens tokens_wallet_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tokens
    ADD CONSTRAINT tokens_wallet_id_fkey FOREIGN KEY (wallet_id) REFERENCES public.wallets(id) ON DELETE CASCADE;


--
-- Name: wallets wallets_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.wallets
    ADD CONSTRAINT wallets_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;


--
-- Name: token_holders Users can delete holders of their tokens; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can delete holders of their tokens" ON public.token_holders FOR DELETE USING ((EXISTS ( SELECT 1
   FROM public.tokens
  WHERE ((tokens.id = token_holders.token_id) AND (tokens.user_id = auth.uid())))));


--
-- Name: flywheel_configs Users can delete their own flywheel configs; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can delete their own flywheel configs" ON public.flywheel_configs FOR DELETE USING ((auth.uid() = user_id));


--
-- Name: tokens Users can delete their own tokens; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can delete their own tokens" ON public.tokens FOR DELETE USING ((auth.uid() = user_id));


--
-- Name: wallets Users can delete their own wallets; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can delete their own wallets" ON public.wallets FOR DELETE USING ((auth.uid() = user_id));


--
-- Name: token_holders Users can insert holders for their tokens; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can insert holders for their tokens" ON public.token_holders FOR INSERT WITH CHECK ((EXISTS ( SELECT 1
   FROM public.tokens
  WHERE ((tokens.id = token_holders.token_id) AND (tokens.user_id = auth.uid())))));


--
-- Name: holder_scan_holders Users can insert scan holders for their scans; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can insert scan holders for their scans" ON public.holder_scan_holders FOR INSERT WITH CHECK ((EXISTS ( SELECT 1
   FROM public.holder_scans hs
  WHERE ((hs.id = holder_scan_holders.scan_id) AND ((hs.token_id IS NULL) OR (EXISTS ( SELECT 1
           FROM public.tokens
          WHERE ((tokens.id = hs.token_id) AND (tokens.user_id = auth.uid())))))))));


--
-- Name: holder_scans Users can insert scans for their tokens; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can insert scans for their tokens" ON public.holder_scans FOR INSERT WITH CHECK (((token_id IS NULL) OR (EXISTS ( SELECT 1
   FROM public.tokens
  WHERE ((tokens.id = holder_scans.token_id) AND (tokens.user_id = auth.uid()))))));


--
-- Name: flywheel_configs Users can insert their own flywheel configs; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can insert their own flywheel configs" ON public.flywheel_configs FOR INSERT WITH CHECK ((auth.uid() = user_id));


--
-- Name: flywheel_transactions Users can insert their own flywheel transactions; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can insert their own flywheel transactions" ON public.flywheel_transactions FOR INSERT WITH CHECK ((auth.uid() = user_id));


--
-- Name: profiles Users can insert their own profile; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can insert their own profile" ON public.profiles FOR INSERT WITH CHECK ((auth.uid() = user_id));


--
-- Name: tokens Users can insert their own tokens; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can insert their own tokens" ON public.tokens FOR INSERT WITH CHECK ((auth.uid() = user_id));


--
-- Name: wallets Users can insert their own wallets; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can insert their own wallets" ON public.wallets FOR INSERT WITH CHECK ((auth.uid() = user_id));


--
-- Name: token_holders Users can update holders of their tokens; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can update holders of their tokens" ON public.token_holders FOR UPDATE USING ((EXISTS ( SELECT 1
   FROM public.tokens
  WHERE ((tokens.id = token_holders.token_id) AND (tokens.user_id = auth.uid())))));


--
-- Name: holder_scan_holders Users can update scan holders for their scans; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can update scan holders for their scans" ON public.holder_scan_holders FOR UPDATE USING ((EXISTS ( SELECT 1
   FROM public.holder_scans hs
  WHERE ((hs.id = holder_scan_holders.scan_id) AND ((hs.token_id IS NULL) OR (EXISTS ( SELECT 1
           FROM public.tokens
          WHERE ((tokens.id = hs.token_id) AND (tokens.user_id = auth.uid())))))))));


--
-- Name: holder_scans Users can update scans for their tokens; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can update scans for their tokens" ON public.holder_scans FOR UPDATE USING (((token_id IS NULL) OR (EXISTS ( SELECT 1
   FROM public.tokens
  WHERE ((tokens.id = holder_scans.token_id) AND (tokens.user_id = auth.uid()))))));


--
-- Name: flywheel_configs Users can update their own flywheel configs; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can update their own flywheel configs" ON public.flywheel_configs FOR UPDATE USING ((auth.uid() = user_id));


--
-- Name: profiles Users can update their own profile; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can update their own profile" ON public.profiles FOR UPDATE USING ((auth.uid() = user_id));


--
-- Name: tokens Users can update their own tokens; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can update their own tokens" ON public.tokens FOR UPDATE USING ((auth.uid() = user_id));


--
-- Name: token_holders Users can view holders of their tokens; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can view holders of their tokens" ON public.token_holders FOR SELECT USING ((EXISTS ( SELECT 1
   FROM public.tokens
  WHERE ((tokens.id = token_holders.token_id) AND (tokens.user_id = auth.uid())))));


--
-- Name: holder_scan_holders Users can view scan holders for their scans; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can view scan holders for their scans" ON public.holder_scan_holders FOR SELECT USING ((EXISTS ( SELECT 1
   FROM public.holder_scans hs
  WHERE ((hs.id = holder_scan_holders.scan_id) AND ((hs.token_id IS NULL) OR (EXISTS ( SELECT 1
           FROM public.tokens
          WHERE ((tokens.id = hs.token_id) AND (tokens.user_id = auth.uid())))))))));


--
-- Name: holder_scans Users can view scans for their tokens; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can view scans for their tokens" ON public.holder_scans FOR SELECT USING (((token_id IS NULL) OR (EXISTS ( SELECT 1
   FROM public.tokens
  WHERE ((tokens.id = holder_scans.token_id) AND (tokens.user_id = auth.uid()))))));


--
-- Name: flywheel_configs Users can view their own flywheel configs; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can view their own flywheel configs" ON public.flywheel_configs FOR SELECT USING ((auth.uid() = user_id));


--
-- Name: flywheel_transactions Users can view their own flywheel transactions; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can view their own flywheel transactions" ON public.flywheel_transactions FOR SELECT USING ((auth.uid() = user_id));


--
-- Name: profiles Users can view their own profile; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can view their own profile" ON public.profiles FOR SELECT USING ((auth.uid() = user_id));


--
-- Name: tokens Users can view their own tokens; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can view their own tokens" ON public.tokens FOR SELECT USING ((auth.uid() = user_id));


--
-- Name: wallets Users can view their own wallets; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can view their own wallets" ON public.wallets FOR SELECT USING ((auth.uid() = user_id));


--
-- Name: flywheel_configs; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.flywheel_configs ENABLE ROW LEVEL SECURITY;

--
-- Name: flywheel_transactions; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.flywheel_transactions ENABLE ROW LEVEL SECURITY;

--
-- Name: holder_scan_holders; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.holder_scan_holders ENABLE ROW LEVEL SECURITY;

--
-- Name: holder_scans; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.holder_scans ENABLE ROW LEVEL SECURITY;

--
-- Name: profiles; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

--
-- Name: token_holders; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.token_holders ENABLE ROW LEVEL SECURITY;

--
-- Name: tokens; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.tokens ENABLE ROW LEVEL SECURITY;

--
-- Name: wallets; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.wallets ENABLE ROW LEVEL SECURITY;

--
-- PostgreSQL database dump complete
--




COMMIT;