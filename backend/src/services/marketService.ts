import axios, { AxiosError } from 'axios';
import YahooFinance from 'yahoo-finance2';
import { supabase } from '../db/supabase';

const FX_URL = 'https://api.frankfurter.app/latest?from=USD&to=HKD,INR';

const yf = new YahooFinance({ suppressNotices: ['yahooSurvey'] });

interface StockQuoteValue {
  price: number;
  currency: string;
}

interface GoldResponse {
  price_per_oz_usd: number | null;
  price_per_gram_usd: number | null;
  error: boolean;
}

export interface RefreshAllMarketDataResponse {
  gold: GoldResponse;
  stocks: Record<string, StockQuoteValue>;
  crypto: Record<string, { usd: number }>;
  fx: {
    HKD: number;
    INR: number;
  };
  refreshedAt: string;
}

const formatError = (error: unknown): string => {
  if (error instanceof AxiosError) {
    const status = error.response?.status ?? 'NO_RESPONSE';
    const statusText = error.response?.statusText ?? '';
    const data = error.response?.data
      ? JSON.stringify(error.response.data).slice(0, 200)
      : 'N/A';
    return `AxiosError [${error.code}] status=${status} ${statusText} | data=${data}`;
  }
  if (error instanceof Error) {
    return `${error.name}: ${error.message}`;
  }
  return String(error);
};

const fetchGoldPrice = async (): Promise<GoldResponse> => {
  const start = Date.now();
  console.log(`[GOLD] Fetching gold price via Yahoo Finance (GC=F)`);
  try {
    const quote = await yf.quote('GC=F') as {
      regularMarketPrice?: number;
      currency?: string;
    };
    console.log(`[GOLD] Response: price=${quote.regularMarketPrice} currency=${quote.currency} elapsed=${Date.now() - start}ms`);

    const pricePerOz = quote.regularMarketPrice;
    if (typeof pricePerOz !== 'number') {
      throw new Error('Gold price missing from Yahoo Finance response');
    }

    const result: GoldResponse = {
      price_per_oz_usd: pricePerOz,
      price_per_gram_usd: pricePerOz / 31.1035,
      error: false,
    };
    console.log(`[GOLD] SUCCESS price_per_oz=$${pricePerOz} price_per_gram=$${result.price_per_gram_usd!.toFixed(2)}`);
    return result;
  } catch (error) {
    console.error(`[GOLD] FAILED elapsed=${Date.now() - start}ms | ${formatError(error)}`);
    return {
      price_per_oz_usd: null,
      price_per_gram_usd: null,
      error: true,
    };
  }
};

const fetchStockPrices = async (): Promise<Record<string, StockQuoteValue>> => {
  const start = Date.now();
  console.log(`[STOCKS] Fetching stock prices via yahoo-finance2`);
  try {
    const { data: rows } = await supabase
      .from('stock_positions')
      .select('ticker');

    const tickers = [...new Set((rows ?? []).map((r: { ticker: string }) => r.ticker.trim()).filter((t: string) => t.length > 0))];

    console.log(`[STOCKS] Found ${tickers.length} ticker(s) in DB: ${tickers.join(', ') || '(none)'}`);

    if (tickers.length === 0) {
      console.log(`[STOCKS] No tickers to fetch, returning empty`);
      return {};
    }

    const quoteResults = await Promise.all(
      tickers.map(async (ticker) => {
        const tickerStart = Date.now();
        try {
          console.log(`[STOCKS] Fetching quote for "${ticker}"...`);
          const quote = (await yf.quote(ticker)) as {
            regularMarketPrice?: number;
            currency?: string;
          };
          console.log(`[STOCKS] "${ticker}" response: price=${quote.regularMarketPrice} currency=${quote.currency} elapsed=${Date.now() - tickerStart}ms`);

          if (
            typeof quote.regularMarketPrice !== 'number' ||
            typeof quote.currency !== 'string'
          ) {
            console.warn(`[STOCKS] "${ticker}" returned invalid data, skipping`);
            return null;
          }

          return [
            ticker,
            {
              price: quote.regularMarketPrice,
              currency: quote.currency,
            },
          ] as const;
        } catch (error) {
          console.error(`[STOCKS] "${ticker}" FAILED elapsed=${Date.now() - tickerStart}ms | ${formatError(error)}`);
          return null;
        }
      }),
    );

    const result = quoteResults.reduce<Record<string, StockQuoteValue>>((acc, item) => {
      if (item) {
        acc[item[0]] = item[1];
      }
      return acc;
    }, {});

    const successCount = Object.keys(result).length;
    console.log(`[STOCKS] SUCCESS ${successCount}/${tickers.length} tickers fetched, total elapsed=${Date.now() - start}ms`);
    return result;
  } catch (error) {
    console.error(`[STOCKS] Outer FAILED elapsed=${Date.now() - start}ms | ${formatError(error)}`);
    return {};
  }
};

const fetchCryptoPrices = async (): Promise<Record<string, { usd: number }>> => {
  const start = Date.now();
  console.log(`[CRYPTO] Fetching crypto prices via Yahoo Finance`);

  const { data: rows } = await supabase
    .from('crypto_holdings')
    .select('coin_id, coin_ticker');

  const uniqueRows = (rows ?? []).reduce<{ coin_id: string; coin_ticker: string }[]>((acc, r) => {
    if (!acc.some((a) => a.coin_id === r.coin_id)) acc.push(r);
    return acc;
  }, []);

  console.log(`[CRYPTO] Found ${uniqueRows.length} coin(s) in DB: ${uniqueRows.map((r) => r.coin_ticker).join(', ') || '(none)'}`);

  if (uniqueRows.length === 0) {
    console.log(`[CRYPTO] No coins to fetch, returning empty`);
    return {};
  }

  try {
    const results = await Promise.all(
      uniqueRows.map(async (row) => {
        const yahooTicker = `${row.coin_ticker.toUpperCase()}-USD`;
        const tickerStart = Date.now();
        try {
          console.log(`[CRYPTO] Fetching quote for "${yahooTicker}" (coin_id: ${row.coin_id})...`);
          const quote = (await yf.quote(yahooTicker)) as {
            regularMarketPrice?: number;
          };
          console.log(`[CRYPTO] "${yahooTicker}" price=${quote.regularMarketPrice} elapsed=${Date.now() - tickerStart}ms`);

          if (typeof quote.regularMarketPrice !== 'number') {
            console.warn(`[CRYPTO] "${yahooTicker}" returned invalid data, skipping`);
            return null;
          }

          return [row.coin_id, { usd: quote.regularMarketPrice }] as const;
        } catch (error) {
          console.error(`[CRYPTO] "${yahooTicker}" FAILED elapsed=${Date.now() - tickerStart}ms | ${formatError(error)}`);
          return null;
        }
      }),
    );

    const result = results.reduce<Record<string, { usd: number }>>((acc, item) => {
      if (item) {
        acc[item[0]] = item[1];
      }
      return acc;
    }, {});

    console.log(`[CRYPTO] SUCCESS ${Object.keys(result).length}/${uniqueRows.length} coins priced, total elapsed=${Date.now() - start}ms`);
    return result;
  } catch (error) {
    console.error(`[CRYPTO] Outer FAILED elapsed=${Date.now() - start}ms | ${formatError(error)}`);
    return {};
  }
};

const fetchFxRates = async (): Promise<{ HKD: number; INR: number }> => {
  const start = Date.now();
  console.log(`[FX] Fetching FX rates from ${FX_URL}`);
  try {
    const { data, status } = await axios.get<{ rates?: { HKD?: number; INR?: number } }>(FX_URL);
    console.log(`[FX] Response status=${status} elapsed=${Date.now() - start}ms`);
    console.log(`[FX] Raw response: ${JSON.stringify(data).slice(0, 300)}`);

    const hkd = data.rates?.HKD;
    const inr = data.rates?.INR;

    if (typeof hkd !== 'number' || typeof inr !== 'number') {
      console.error(`[FX] Missing rates in response: HKD=${hkd} INR=${inr}`);
      throw new Error('Missing FX rates in Frankfurter response');
    }

    console.log(`[FX] SUCCESS HKD=${hkd} INR=${inr}`);
    return { HKD: hkd, INR: inr };
  } catch (error) {
    console.error(`[FX] FAILED elapsed=${Date.now() - start}ms | ${formatError(error)}`);
    return { HKD: 0, INR: 0 };
  }
};

export const refreshAllMarketData = async (): Promise<RefreshAllMarketDataResponse> => {
  const start = Date.now();
  console.log(`\n========== [MARKET REFRESH] Starting ==========`);

  const [gold, stocks, crypto, fx] = await Promise.all([
    fetchGoldPrice(),
    fetchStockPrices(),
    fetchCryptoPrices(),
    fetchFxRates(),
  ]);

  console.log(`========== [MARKET REFRESH] Complete elapsed=${Date.now() - start}ms ==========`);
  console.log(`[MARKET REFRESH] Gold: error=${gold.error} price_per_oz=${gold.price_per_oz_usd}`);
  console.log(`[MARKET REFRESH] Stocks: ${Object.keys(stocks).length} ticker(s)`);
  console.log(`[MARKET REFRESH] Crypto: ${Object.keys(crypto).length} coin(s)`);
  console.log(`[MARKET REFRESH] FX: HKD=${fx.HKD} INR=${fx.INR}\n`);

  return {
    gold,
    stocks,
    crypto,
    fx,
    refreshedAt: new Date().toISOString(),
  };
};
