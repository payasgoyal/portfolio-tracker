export interface PerformerInfo {
  ticker: string;
  plPercent: number;
}

export interface GoldMetrics {
  totalToz: number;
  totalCostHKD: number;
  spotPriceUSD: number;
  plHKD: number;
  plPercent: number;
}

export interface StocksMetrics {
  positionCount: number;
  totalInvestedUSD: number;
  plUSD: number;
  plPercent: number;
  topPerformer: PerformerInfo | null;
  worstPerformer: PerformerInfo | null;
}

export interface FdMetrics {
  count: number;
  totalPrincipalINR: number;
  currentValueINR: number;
  interestEarnedINR: number;
  totalMaturityINR: number;
  avgRate: number;
  nextMaturityDate: string | null;
}

export interface CryptoMetrics {
  coinCount: number;
  totalInvestedUSD: number;
  plUSD: number;
  plPercent: number;
  topPerformer: PerformerInfo | null;
  worstPerformer: PerformerInfo | null;
}

export interface PortfolioBreakdownItem {
  valueUSD: number;
  valueHKD: number;
  valueINR: number;
  percentOfTotal: number;
}

export interface GoldBreakdown extends PortfolioBreakdownItem {
  metrics: GoldMetrics;
}

export interface StocksBreakdown extends PortfolioBreakdownItem {
  metrics: StocksMetrics;
}

export interface FdBreakdown extends PortfolioBreakdownItem {
  metrics: FdMetrics;
}

export interface CryptoBreakdown extends PortfolioBreakdownItem {
  metrics: CryptoMetrics;
}

export interface PortfolioSummary {
  totalUSD: number;
  totalHKD: number;
  totalINR: number;
  breakdown: {
    gold: GoldBreakdown;
    stocks: StocksBreakdown;
    fd: FdBreakdown;
    crypto: CryptoBreakdown;
  };
  refreshedAt: string;
}
