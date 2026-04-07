import axios from 'axios';
import { Router } from 'express';
import YahooFinance from 'yahoo-finance2';
import { supabase } from '../db/supabase';
import { AuthenticatedRequest } from '../middleware/auth';
import { refreshAllMarketData } from '../services/marketService';

const router = Router();
const yf = new YahooFinance({ suppressNotices: ['yahooSurvey'] });

const FX_URL = 'https://api.frankfurter.app/latest?from=USD&to=HKD,INR';

interface GoldRow {
  quantity_toz: number;
  price_per_toz_hkd: number;
  total_cost_hkd: number;
}

interface StockRow {
  ticker: string;
  shares: number;
  avg_buy_price: number;
  currency: string;
}

interface FdRow {
  principal_inr: number;
  interest_rate_percent: number;
  compounding_frequency: string;
  start_date: string;
  maturity_date: string;
}

interface CryptoRow {
  coin_id: string;
  coin_ticker: string;
  quantity: number;
  avg_buy_price_usd: number;
}

interface ChartQuote {
  date: Date;
  close: number | null;
}

const convertToUSD = (amount: number, currency: string, fx: { HKD: number; INR: number }): number => {
  const code = currency.toUpperCase();
  if (code === 'USD') return amount;
  if (code === 'HKD') return amount / fx.HKD;
  if (code === 'INR') return amount / fx.INR;
  return amount;
};

const computeFdValueInInr = (fd: FdRow, asOf: Date): number => {
  const P = fd.principal_inr;
  const r = fd.interest_rate_percent / 100;
  const fdStart = new Date(fd.start_date);
  if (asOf < fdStart) return P;
  const nMap: Record<string, number> = { monthly: 12, quarterly: 4, annually: 1 };
  const n = nMap[fd.compounding_frequency] ?? 4;
  const t = (asOf.getTime() - fdStart.getTime()) / (1000 * 60 * 60 * 24 * 365.25);
  return P * Math.pow(1 + r / n, n * t);
};

async function fetchHistory(ticker: string, period1: Date): Promise<Map<string, number>> {
  const priceMap = new Map<string, number>();
  try {
    const result = await yf.chart(ticker, { period1, interval: '1d' });
    for (const q of (result.quotes as ChartQuote[])) {
      if (q.date && q.close != null) {
        priceMap.set(q.date.toISOString().slice(0, 10), q.close);
      }
    }
  } catch (_error) {
    console.error(`[HISTORY] Failed to fetch chart for ${ticker}`);
  }
  return priceMap;
}

router.get('/history', async (req, res) => {
  try {
    const { userId } = req as AuthenticatedRequest;
    const period = (req.query.period as string) || '3m';

    const now = new Date();
    const startDate = new Date(now);
    switch (period) {
      case '1m': startDate.setMonth(now.getMonth() - 1); break;
      case '3m': startDate.setMonth(now.getMonth() - 3); break;
      case '6m': startDate.setMonth(now.getMonth() - 6); break;
      case '1y': startDate.setFullYear(now.getFullYear() - 1); break;
      default: startDate.setMonth(now.getMonth() - 3);
    }

    const [goldRes, stockRes, cryptoRes, fdRes] = await Promise.all([
      supabase.from('gold_holdings').select('quantity_toz').eq('user_id', userId!),
      supabase.from('stock_positions').select('ticker, shares, currency').eq('user_id', userId!),
      supabase.from('crypto_holdings').select('coin_id, coin_ticker, quantity').eq('user_id', userId!),
      supabase.from('fixed_deposits').select('principal_inr, interest_rate_percent, compounding_frequency, start_date, maturity_date').eq('user_id', userId!),
    ]);

    const goldHoldings = (goldRes.data ?? []) as { quantity_toz: number }[];
    const stockHoldings = (stockRes.data ?? []) as StockRow[];
    const cryptoHoldings = (cryptoRes.data ?? []) as CryptoRow[];
    const fdHoldings = (fdRes.data ?? []) as FdRow[];

    const totalGoldToz = goldHoldings.reduce((sum, h) => sum + h.quantity_toz, 0);

    const stockTickers = [...new Set(stockHoldings.map((s) => s.ticker))];
    const cryptoTickers = [...new Set(cryptoHoldings.map((c) => `${c.coin_ticker.toUpperCase()}-USD`))];

    const allTickers = ['GC=F', ...stockTickers, ...cryptoTickers];
    if (!allTickers.includes('^GSPC')) allTickers.push('^GSPC');
    if (!allTickers.includes('BTC-USD')) allTickers.push('BTC-USD');
    const historyResults = await Promise.all(
      allTickers.map(async (ticker) => ({ ticker, prices: await fetchHistory(ticker, startDate) })),
    );

    const priceMaps = new Map<string, Map<string, number>>();
    for (const { ticker, prices } of historyResults) {
      priceMaps.set(ticker, prices);
    }

    let fxHKD = 7.8;
    let fxINR = 84;
    try {
      const { data } = await axios.get<{ rates?: { HKD?: number; INR?: number } }>(FX_URL);
      if (typeof data.rates?.HKD === 'number') fxHKD = data.rates.HKD;
      if (typeof data.rates?.INR === 'number') fxINR = data.rates.INR;
    } catch (_error) { /* use defaults */ }
    const fx = { HKD: fxHKD, INR: fxINR };

    const dateSet = new Set<string>();
    for (const [, pm] of priceMaps) {
      for (const d of pm.keys()) dateSet.add(d);
    }
    const dates = Array.from(dateSet).sort();

    if (dates.length === 0) {
      res.json({ dates: [], series: { gold: [], stocks: [], fd: [], crypto: [], total: [] } });
      return;
    }

    const ffPrice = (ticker: string): number[] => {
      const pm = priceMaps.get(ticker);
      const out: number[] = [];
      let last = 0;
      for (const d of dates) {
        const v = pm?.get(d);
        if (v != null) last = v;
        out.push(last);
      }
      return out;
    };

    const goldArr = ffPrice('GC=F');
    const stockArrs = stockTickers.map((t) => ({ ticker: t, prices: ffPrice(t) }));
    const cryptoArrs = cryptoTickers.map((t) => ({ ticker: t, prices: ffPrice(t) }));

    const series = { gold: [] as number[], stocks: [] as number[], fd: [] as number[], crypto: [] as number[], total: [] as number[] };

    for (let i = 0; i < dates.length; i++) {
      const goldValue = totalGoldToz * goldArr[i];

      let stocksValue = 0;
      for (const stock of stockHoldings) {
        const sa = stockArrs.find((s) => s.ticker === stock.ticker);
        if (sa) {
          stocksValue += convertToUSD(stock.shares * sa.prices[i], stock.currency, fx);
        }
      }

      let cryptoValue = 0;
      for (const crypto of cryptoHoldings) {
        const ca = cryptoArrs.find((c) => c.ticker === `${crypto.coin_ticker.toUpperCase()}-USD`);
        if (ca) {
          cryptoValue += crypto.quantity * ca.prices[i];
        }
      }

      const dateObj = new Date(dates[i]);
      let fdValueINR = 0;
      for (const fd of fdHoldings) {
        fdValueINR += computeFdValueInInr(fd, dateObj);
      }
      const fdValue = fxINR > 0 ? fdValueINR / fxINR : 0;

      const total = goldValue + stocksValue + cryptoValue + fdValue;

      series.gold.push(Math.round(goldValue * 100) / 100);
      series.stocks.push(Math.round(stocksValue * 100) / 100);
      series.fd.push(Math.round(fdValue * 100) / 100);
      series.crypto.push(Math.round(cryptoValue * 100) / 100);
      series.total.push(Math.round(total * 100) / 100);
    }

    const sp500Arr = ffPrice('^GSPC');
    const btcArr = ffPrice('BTC-USD');

    res.json({
      dates,
      series,
      benchmarks: {
        sp500: sp500Arr.map(v => Math.round(v * 100) / 100),
        btc: btcArr.map(v => Math.round(v * 100) / 100),
      },
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown error';
    res.status(500).json({ error: `Failed to compute history: ${message}` });
  }
});

router.get('/summary', async (req, res) => {
  try {
    const { userId } = req as AuthenticatedRequest;

    const [goldRes, stockRes, fdRes, cryptoRes] = await Promise.all([
      supabase.from('gold_holdings').select('quantity_toz, price_per_toz_hkd, total_cost_hkd').eq('user_id', userId!),
      supabase.from('stock_positions').select('ticker, shares, avg_buy_price, currency').eq('user_id', userId!),
      supabase.from('fixed_deposits').select('principal_inr, interest_rate_percent, compounding_frequency, start_date, maturity_date').eq('user_id', userId!),
      supabase.from('crypto_holdings').select('coin_id, coin_ticker, quantity, avg_buy_price_usd').eq('user_id', userId!),
    ]);

    const goldRows = (goldRes.data ?? []) as GoldRow[];
    const stockRows = (stockRes.data ?? []) as StockRow[];
    const fdRows = (fdRes.data ?? []) as FdRow[];
    const cryptoRows = (cryptoRes.data ?? []) as CryptoRow[];

    const market = await refreshAllMarketData();
    const now = new Date();

    const goldPricePerOz = market.gold.price_per_oz_usd ?? 0;
    const goldTotalToz = goldRows.reduce((s, r) => s + r.quantity_toz, 0);
    const goldTotalCostHKD = goldRows.reduce((s, r) => s + r.total_cost_hkd, 0);
    const goldValueUSD = goldTotalToz * goldPricePerOz;
    const goldCurrentValueHKD = goldValueUSD * market.fx.HKD;
    const goldPlHKD = goldCurrentValueHKD - goldTotalCostHKD;
    const goldPlPercent = goldTotalCostHKD > 0 ? (goldPlHKD / goldTotalCostHKD) * 100 : 0;

    const stockPerformers: { ticker: string; plPercent: number }[] = [];
    let stocksTotalInvestedUSD = 0;
    let stocksValueUSD = 0;

    for (const row of stockRows) {
      const investedInCurrency = row.shares * row.avg_buy_price;
      const investedUSD = convertToUSD(investedInCurrency, row.currency, market.fx);
      stocksTotalInvestedUSD += investedUSD;

      const quote = market.stocks[row.ticker];
      if (quote && typeof quote.price === 'number') {
        const quoteCurrency = quote.currency || row.currency || 'USD';
        const currentUSD = convertToUSD(row.shares * quote.price, quoteCurrency, market.fx);
        stocksValueUSD += currentUSD;
        const pl = investedUSD > 0 ? ((currentUSD - investedUSD) / investedUSD) * 100 : 0;
        stockPerformers.push({ ticker: row.ticker, plPercent: Math.round(pl * 100) / 100 });
      }
    }

    const stocksPlUSD = stocksValueUSD - stocksTotalInvestedUSD;
    const stocksPlPercent = stocksTotalInvestedUSD > 0 ? (stocksPlUSD / stocksTotalInvestedUSD) * 100 : 0;
    stockPerformers.sort((a, b) => b.plPercent - a.plPercent);

    const fdTotalPrincipalINR = fdRows.reduce((s, r) => s + r.principal_inr, 0);
    const fdCurrentValueINR = fdRows.reduce((s, r) => s + computeFdValueInInr(r, now), 0);
    const fdInterestEarnedINR = fdCurrentValueINR - fdTotalPrincipalINR;
    const fdValueUSD = market.fx.INR > 0 ? fdCurrentValueINR / market.fx.INR : 0;

    const fdTotalMaturityINR = fdRows.reduce((s, r) => {
      return s + computeFdValueInInr(r, new Date(r.maturity_date));
    }, 0);

    const fdAvgRate = fdRows.length > 0
      ? fdRows.reduce((s, r) => s + r.interest_rate_percent, 0) / fdRows.length
      : 0;

    let fdNextMaturity: string | null = null;
    for (const fd of fdRows) {
      const mat = fd.maturity_date;
      if (mat > now.toISOString().slice(0, 10)) {
        if (!fdNextMaturity || mat < fdNextMaturity) fdNextMaturity = mat;
      }
    }

    const cryptoPerformers: { ticker: string; plPercent: number }[] = [];
    let cryptoTotalInvestedUSD = 0;
    let cryptoValueUSD = 0;

    for (const row of cryptoRows) {
      const investedUSD = row.quantity * row.avg_buy_price_usd;
      cryptoTotalInvestedUSD += investedUSD;

      const quote = market.crypto[row.coin_id];
      if (quote && typeof quote.usd === 'number') {
        const currentUSD = row.quantity * quote.usd;
        cryptoValueUSD += currentUSD;
        const pl = investedUSD > 0 ? ((currentUSD - investedUSD) / investedUSD) * 100 : 0;
        cryptoPerformers.push({ ticker: row.coin_ticker.toUpperCase(), plPercent: Math.round(pl * 100) / 100 });
      }
    }

    const cryptoPlUSD = cryptoValueUSD - cryptoTotalInvestedUSD;
    const cryptoPlPercent = cryptoTotalInvestedUSD > 0 ? (cryptoPlUSD / cryptoTotalInvestedUSD) * 100 : 0;
    cryptoPerformers.sort((a, b) => b.plPercent - a.plPercent);

    const totalUSD = goldValueUSD + stocksValueUSD + fdValueUSD + cryptoValueUSD;
    const totalHKD = totalUSD * market.fx.HKD;
    const totalINR = totalUSD * market.fx.INR;

    const toBreakdown = (valueUSD: number) => ({
      valueUSD,
      valueHKD: valueUSD * market.fx.HKD,
      valueINR: valueUSD * market.fx.INR,
      percentOfTotal: totalUSD > 0 ? (valueUSD / totalUSD) * 100 : 0,
    });

    res.json({
      totalUSD,
      totalHKD,
      totalINR,
      breakdown: {
        gold: {
          ...toBreakdown(goldValueUSD),
          metrics: {
            totalToz: Math.round(goldTotalToz * 1000) / 1000,
            totalCostHKD: Math.round(goldTotalCostHKD * 100) / 100,
            spotPriceUSD: Math.round(goldPricePerOz * 100) / 100,
            plHKD: Math.round(goldPlHKD * 100) / 100,
            plPercent: Math.round(goldPlPercent * 100) / 100,
          },
        },
        stocks: {
          ...toBreakdown(stocksValueUSD),
          metrics: {
            positionCount: stockRows.length,
            totalInvestedUSD: Math.round(stocksTotalInvestedUSD * 100) / 100,
            plUSD: Math.round(stocksPlUSD * 100) / 100,
            plPercent: Math.round(stocksPlPercent * 100) / 100,
            topPerformer: stockPerformers[0] ?? null,
            worstPerformer: stockPerformers.length > 1 ? stockPerformers[stockPerformers.length - 1] : null,
          },
        },
        fd: {
          ...toBreakdown(fdValueUSD),
          metrics: {
            count: fdRows.length,
            totalPrincipalINR: Math.round(fdTotalPrincipalINR * 100) / 100,
            currentValueINR: Math.round(fdCurrentValueINR * 100) / 100,
            interestEarnedINR: Math.round(fdInterestEarnedINR * 100) / 100,
            totalMaturityINR: Math.round(fdTotalMaturityINR * 100) / 100,
            avgRate: Math.round(fdAvgRate * 100) / 100,
            nextMaturityDate: fdNextMaturity,
          },
        },
        crypto: {
          ...toBreakdown(cryptoValueUSD),
          metrics: {
            coinCount: cryptoRows.length,
            totalInvestedUSD: Math.round(cryptoTotalInvestedUSD * 100) / 100,
            plUSD: Math.round(cryptoPlUSD * 100) / 100,
            plPercent: Math.round(cryptoPlPercent * 100) / 100,
            topPerformer: cryptoPerformers[0] ?? null,
            worstPerformer: cryptoPerformers.length > 1 ? cryptoPerformers[cryptoPerformers.length - 1] : null,
          },
        },
      },
      refreshedAt: market.refreshedAt,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown error';
    res.status(500).json({ error: `Failed to compute portfolio summary: ${message}` });
  }
});

export default router;
