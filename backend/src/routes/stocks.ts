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
      .from('stock_positions')
      .select('ticker')
      .eq('user_id', userId!);

    const tickers = [...new Set((rows ?? []).map((r: { ticker: string }) => r.ticker))];

    const results = await Promise.all(
      tickers.map(async (ticker) => {
        try {
          const result = await yf.chart(ticker, { period1: startDate, interval: '1d' });
          const dates: string[] = [];
          const prices: number[] = [];
          for (const q of result.quotes as ChartQuote[]) {
            if (q.date && q.close != null) {
              dates.push(q.date.toISOString().slice(0, 10));
              prices.push(Math.round(q.close * 100) / 100);
            }
          }
          return { ticker, dates, prices };
        } catch {
          return { ticker, dates: [] as string[], prices: [] as number[] };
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
    res.status(500).json({ error: `Failed to fetch stock history: ${message}` });
  }
});

router.get('/', async (req, res) => {
  const { userId } = req as AuthenticatedRequest;
  const { data, error } = await supabase
    .from('stock_positions')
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
  const { ticker, exchange, shares, avg_buy_price, currency, date_added, notes } =
    req.body as {
      ticker?: string;
      exchange?: string;
      shares?: number;
      avg_buy_price?: number;
      currency?: string;
      date_added?: string;
      notes?: string;
    };

  if (
    typeof ticker !== 'string' ||
    typeof shares !== 'number' ||
    typeof avg_buy_price !== 'number' ||
    typeof currency !== 'string' ||
    typeof date_added !== 'string'
  ) {
    res.status(400).json({
      error: 'ticker, shares, avg_buy_price, currency, and date_added are required',
    });
    return;
  }

  const { data, error } = await supabase
    .from('stock_positions')
    .insert({
      user_id: userId,
      ticker,
      exchange: exchange ?? null,
      shares,
      avg_buy_price,
      currency,
      date_added,
      notes: notes ?? null,
    })
    .select('id')
    .single();

  if (error) {
    if (error.code === '23505') {
      res.status(409).json({ error: `Stock position for ticker "${ticker}" already exists` });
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
  const { ticker, exchange, shares, avg_buy_price, currency, date_added, notes } =
    req.body as {
      ticker?: string;
      exchange?: string;
      shares?: number;
      avg_buy_price?: number;
      currency?: string;
      date_added?: string;
      notes?: string;
    };

  if (!Number.isFinite(id)) {
    res.status(400).json({ error: 'Invalid id' });
    return;
  }

  if (
    typeof ticker !== 'string' ||
    typeof shares !== 'number' ||
    typeof avg_buy_price !== 'number' ||
    typeof currency !== 'string' ||
    typeof date_added !== 'string'
  ) {
    res.status(400).json({
      error: 'ticker, shares, avg_buy_price, currency, and date_added are required',
    });
    return;
  }

  const { data, error } = await supabase
    .from('stock_positions')
    .update({
      ticker,
      exchange: exchange ?? null,
      shares,
      avg_buy_price,
      currency,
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
    res.status(404).json({ error: 'Stock position not found' });
    return;
  }
  res.json({ message: 'Stock position updated' });
});

router.delete('/:id', async (req, res) => {
  const { userId } = req as AuthenticatedRequest;
  const id = Number(req.params.id);
  if (!Number.isFinite(id)) {
    res.status(400).json({ error: 'Invalid id' });
    return;
  }

  const { data, error } = await supabase
    .from('stock_positions')
    .delete()
    .eq('id', id)
    .eq('user_id', userId!)
    .select();

  if (error) {
    res.status(500).json({ error: error.message });
    return;
  }
  if (!data || data.length === 0) {
    res.status(404).json({ error: 'Stock position not found' });
    return;
  }
  res.json({ message: 'Stock position deleted' });
});

export default router;
