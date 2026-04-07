export interface GoldMarketData {
  price_per_oz_usd: number | null;
  price_per_gram_usd: number | null;
  error?: boolean;
}

export interface StockMarketEntry {
  price: number;
  currency: string;
}

export interface CryptoMarketEntry {
  usd: number;
}

export interface FxRates {
  HKD: number;
  INR: number;
}

export interface MarketRefreshResponse {
  gold: GoldMarketData;
  stocks: Record<string, StockMarketEntry>;
  crypto: Record<string, CryptoMarketEntry>;
  fx: FxRates;
  refreshedAt: string;
}
