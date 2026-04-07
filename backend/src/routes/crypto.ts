import { Router } from 'express';
import YahooFinance from 'yahoo-finance2';
import { supabase } from '../db/supabase';
import { AuthenticatedRequest } from '../middleware/auth';

const router = Router();
const yf = new YahooFinance({ suppressNotices: ['yahooSurvey'] });

interface ChartQuote { date: Date; close: number | null }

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

    const { data: rows } = await supabase
      .from('crypto_holdings')
      .select('coin_ticker')
      .eq('user_id', userId!);

    const uniqueTickers = [...new Set((rows ?? []).map((r: { coin_ticker: string }) => r.coin_ticker))];

    const results = await Promise.all(
      uniqueTickers.map(async (coin_ticker) => {
        const yahooTicker = `${coin_ticker.toUpperCase()}-USD`;
        try {
          const result = await yf.chart(yahooTicker, { period1: startDate, interval: '1d' });
          const dates: string[] = [];
          const prices: number[] = [];
          for (const q of result.quotes as ChartQuote[]) {
            if (q.date && q.close != null) {
              dates.push(q.date.toISOString().slice(0, 10));
              prices.push(Math.round(q.close * 100) / 100);
            }
          }
          return { ticker: coin_ticker.toUpperCase(), dates, prices };
        } catch {
          return { ticker: coin_ticker.toUpperCase(), dates: [] as string[], prices: [] as number[] };
        }
      }),
    );

    const tickers_data: Record<string, { dates: string[]; prices: number[] }> = {};
    for (const r of results) {
      tickers_data[r.ticker] = { dates: r.dates, prices: r.prices };
    }

    res.json({ period, tickers: tickers_data });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown error';
    res.status(500).json({ error: `Failed to fetch crypto history: ${message}` });
  }
});

router.get('/', async (req, res) => {
  const { userId } = req as AuthenticatedRequest;
  const { data, error } = await supabase
    .from('crypto_holdings')
    .select('*')
    .eq('user_id', userId!)
    .order('id', { ascending: false });

  if (error) {
    res.status(500).json({ error: error.message });
    return;
  }
  res.json(data);
});

router.post('/', async (req, res) => {
  const { userId } = req as AuthenticatedRequest;
  const { coin_id, coin_ticker, quantity, avg_buy_price_usd, date_added, notes } =
    req.body as {
      coin_id?: string;
      coin_ticker?: string;
      quantity?: number;
      avg_buy_price_usd?: number;
      date_added?: string;
      notes?: string;
    };

  if (
    typeof coin_id !== 'string' ||
    typeof coin_ticker !== 'string' ||
    typeof quantity !== 'number' ||
    typeof avg_buy_price_usd !== 'number' ||
    typeof date_added !== 'string'
  ) {
    res.status(400).json({
      error:
        'coin_id, coin_ticker, quantity, avg_buy_price_usd, and date_added are required',
    });
    return;
  }

  const { data, error } = await supabase
    .from('crypto_holdings')
    .insert({
      user_id: userId,
      coin_id,
      coin_ticker,
      quantity,
      avg_buy_price_usd,
      date_added,
      notes: notes ?? null,
    })
    .select('id')
    .single();

  if (error) {
    if (error.code === '23505') {
      res.status(409).json({ error: `Crypto holding for "${coin_ticker}" already exists` });
      return;
    }
    res.status(500).json({ error: error.message });
    return;
  }
  res.status(201).json({ id: data.id });
});

router.put('/:id', async (req, res) => {
  const { userId } = req as AuthenticatedRequest;
  const id = Number(req.params.id);
  const { coin_id, coin_ticker, quantity, avg_buy_price_usd, date_added, notes } =
    req.body as {
      coin_id?: string;
      coin_ticker?: string;
      quantity?: number;
      avg_buy_price_usd?: number;
      date_added?: string;
      notes?: string;
    };

  if (!Number.isFinite(id)) {
    res.status(400).json({ error: 'Invalid id' });
    return;
  }

  if (
    typeof coin_id !== 'string' ||
    typeof coin_ticker !== 'string' ||
    typeof quantity !== 'number' ||
    typeof avg_buy_price_usd !== 'number' ||
    typeof date_added !== 'string'
  ) {
    res.status(400).json({
      error:
        'coin_id, coin_ticker, quantity, avg_buy_price_usd, and date_added are required',
    });
    return;
  }

  const { data, error } = await supabase
    .from('crypto_holdings')
    .update({
      coin_id,
      coin_ticker,
      quantity,
      avg_buy_price_usd,
      date_added,
      notes: notes ?? null,
    })
    .eq('id', id)
    .eq('user_id', userId!)
    .select();

  if (error) {
    res.status(500).json({ error: error.message });
    return;
  }
  if (!data || data.length === 0) {
    res.status(404).json({ error: 'Crypto holding not found' });
    return;
  }
  res.json({ message: 'Crypto holding updated' });
});

router.delete('/:id', async (req, res) => {
  const { userId } = req as AuthenticatedRequest;
  const id = Number(req.params.id);
  if (!Number.isFinite(id)) {
    res.status(400).json({ error: 'Invalid id' });
    return;
  }

  const { data, error } = await supabase
    .from('crypto_holdings')
    .delete()
    .eq('id', id)
    .eq('user_id', userId!)
    .select();

  if (error) {
    res.status(500).json({ error: error.message });
    return;
  }
  if (!data || data.length === 0) {
    res.status(404).json({ error: 'Crypto holding not found' });
    return;
  }
  res.json({ message: 'Crypto holding deleted' });
});

export default router;
