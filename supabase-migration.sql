-- Run this in the Supabase SQL Editor after creating your project

CREATE TABLE gold_holdings (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id UUID REFERENCES auth.users(id) NOT NULL,
  quantity_toz DOUBLE PRECISION NOT NULL,
  price_per_toz_hkd DOUBLE PRECISION NOT NULL,
  total_cost_hkd DOUBLE PRECISION NOT NULL,
  purchase_date TEXT NOT NULL,
  notes TEXT,
  created_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE stock_positions (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id UUID REFERENCES auth.users(id) NOT NULL,
  ticker TEXT NOT NULL,
  exchange TEXT,
  shares DOUBLE PRECISION NOT NULL,
  avg_buy_price DOUBLE PRECISION NOT NULL,
  currency TEXT NOT NULL DEFAULT 'USD',
  date_added TEXT NOT NULL,
  notes TEXT,
  created_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE fixed_deposits (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id UUID REFERENCES auth.users(id) NOT NULL,
  fd_number TEXT,
  principal_inr DOUBLE PRECISION NOT NULL,
  interest_rate_percent DOUBLE PRECISION NOT NULL,
  compounding_frequency TEXT NOT NULL DEFAULT 'quarterly',
  start_date TEXT NOT NULL,
  maturity_date TEXT NOT NULL,
  notes TEXT,
  created_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE crypto_holdings (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id UUID REFERENCES auth.users(id) NOT NULL,
  coin_id TEXT NOT NULL,
  coin_ticker TEXT NOT NULL,
  quantity DOUBLE PRECISION NOT NULL,
  avg_buy_price_usd DOUBLE PRECISION NOT NULL,
  date_added TEXT NOT NULL,
  notes TEXT,
  created_at TIMESTAMPTZ DEFAULT now()
);

ALTER TABLE gold_holdings ENABLE ROW LEVEL SECURITY;
ALTER TABLE stock_positions ENABLE ROW LEVEL SECURITY;
ALTER TABLE fixed_deposits ENABLE ROW LEVEL SECURITY;
ALTER TABLE crypto_holdings ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users see own data" ON gold_holdings FOR ALL USING (auth.uid() = user_id);
CREATE POLICY "Users see own data" ON stock_positions FOR ALL USING (auth.uid() = user_id);
CREATE POLICY "Users see own data" ON fixed_deposits FOR ALL USING (auth.uid() = user_id);
CREATE POLICY "Users see own data" ON crypto_holdings FOR ALL USING (auth.uid() = user_id);
