import axios from 'axios';
import { Router } from 'express';
import { refreshAllMarketData } from '../services/marketService';

const router = Router();

router.get('/fx/history', async (req, res) => {
  try {
    const from = (req.query.from as string) || 'HKD';
    const to = (req.query.to as string) || 'INR';
    const months = parseInt((req.query.months as string) || '24', 10);

    const endDate = new Date();
    const startDate = new Date();
    startDate.setMonth(startDate.getMonth() - months);

    const fmt = (d: Date) => d.toISOString().slice(0, 10);
    const url = `https://api.frankfurter.app/${fmt(startDate)}..${fmt(endDate)}?from=${from}&to=${to}`;

    const { data } = await axios.get<{
      base: string;
      rates: Record<string, Record<string, number>>;
    }>(url);

    const sortedDates = Object.keys(data.rates).sort();
    const rates = sortedDates.map((d) => data.rates[d][to] ?? 0);

    res.json({ from, to, dates: sortedDates, rates });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown error';
    res.status(500).json({ error: `Failed to fetch FX history: ${message}` });
  }
});

router.get('/refresh', async (_req, res) => {
  console.log(`[ROUTE /api/market/refresh] Incoming request`);
  try {
    const payload = await refreshAllMarketData();
    console.log(`[ROUTE /api/market/refresh] Sending 200 response`);
    res.json(payload);
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown error';
    const stack = error instanceof Error ? error.stack : '';
    console.error(`[ROUTE /api/market/refresh] UNCAUGHT ERROR: ${message}`);
    console.error(`[ROUTE /api/market/refresh] Stack: ${stack}`);
    res.status(500).json({ error: `Failed to refresh market data: ${message}` });
  }
});

export default router;
