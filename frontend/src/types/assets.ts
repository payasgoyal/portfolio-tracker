export interface GoldHolding {
  id: number;
  quantity_toz: number;
  price_per_toz_hkd: number;
  total_cost_hkd: number;
  purchase_date: string;
  notes: string | null;
  created_at: string;
}

export interface StockPosition {
  id: number;
  ticker: string;
  exchange: string | null;
  shares: number;
  avg_buy_price: number;
  currency: string;
  date_added: string;
  notes: string | null;
  created_at: string;
}

export interface FixedDeposit {
  id: number;
  fd_number: string | null;
  principal_inr: number;
  interest_rate_percent: number;
  compounding_frequency: 'monthly' | 'quarterly' | 'annually' | string;
  start_date: string;
  maturity_date: string;
  notes: string | null;
  created_at: string;
  currentValue: number;
  interestEarned: number;
  daysToMaturity: number;
  maturityValue: number;
}

export interface CryptoHolding {
  id: number;
  coin_id: string;
  coin_ticker: string;
  quantity: number;
  avg_buy_price_usd: number;
  date_added: string;
  notes: string | null;
  created_at: string;
}
