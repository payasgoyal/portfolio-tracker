import { Router } from 'express';
import { supabase } from '../db/supabase';
import { AuthenticatedRequest } from '../middleware/auth';

const router = Router();

interface FdRow {
  id: number;
  user_id: string;
  fd_number: string | null;
  principal_inr: number;
  interest_rate_percent: number;
  compounding_frequency: string;
  start_date: string;
  maturity_date: string;
  notes: string | null;
  created_at: string;
}

interface FdComputed extends FdRow {
  currentValue: number;
  interestEarned: number;
  daysToMaturity: number;
  maturityValue: number;
}

function computeFdValues(fd: FdRow): FdComputed {
  const P = fd.principal_inr;
  const r = fd.interest_rate_percent / 100;
  const startDate = new Date(fd.start_date);
  const today = new Date();
  const maturityDate = new Date(fd.maturity_date);

  const nMap: Record<string, number> = { monthly: 12, quarterly: 4, annually: 1 };
  const n = nMap[fd.compounding_frequency] ?? 4;

  const t = (today.getTime() - startDate.getTime()) / (1000 * 60 * 60 * 24 * 365.25);

  const currentValue = P * Math.pow(1 + r / n, n * t);
  const interestEarned = currentValue - P;
  const daysToMaturity = Math.max(
    0,
    Math.ceil((maturityDate.getTime() - today.getTime()) / (1000 * 60 * 60 * 24)),
  );
  const maturityValue =
    P *
    Math.pow(
      1 + r / n,
      n * ((maturityDate.getTime() - startDate.getTime()) / (1000 * 60 * 60 * 24 * 365.25)),
    );

  return { ...fd, currentValue, interestEarned, daysToMaturity, maturityValue };
}

router.get('/', async (req, res) => {
  const { userId } = req as AuthenticatedRequest;
  const { data, error } = await supabase
    .from('fixed_deposits')
    .select('*')
    .eq('user_id', userId!)
    .order('id', { ascending: false });

  if (error) {
    res.status(500).json({ error: error.message });
    return;
  }
  res.json((data as FdRow[]).map(computeFdValues));
});

router.post('/', async (req, res) => {
  const { userId } = req as AuthenticatedRequest;
  const {
    fd_number,
    principal_inr,
    interest_rate_percent,
    compounding_frequency,
    start_date,
    maturity_date,
    notes,
  } = req.body as {
    fd_number?: string;
    principal_inr?: number;
    interest_rate_percent?: number;
    compounding_frequency?: string;
    start_date?: string;
    maturity_date?: string;
    notes?: string;
  };

  if (
    typeof principal_inr !== 'number' ||
    typeof interest_rate_percent !== 'number' ||
    typeof compounding_frequency !== 'string' ||
    typeof start_date !== 'string' ||
    typeof maturity_date !== 'string'
  ) {
    res.status(400).json({
      error:
        'principal_inr, interest_rate_percent, compounding_frequency, start_date, and maturity_date are required',
    });
    return;
  }

  const { data, error } = await supabase
    .from('fixed_deposits')
    .insert({
      user_id: userId,
      fd_number: fd_number ?? null,
      principal_inr,
      interest_rate_percent,
      compounding_frequency,
      start_date,
      maturity_date,
      notes: notes ?? null,
    })
    .select('id')
    .single();

  if (error) {
    if (error.code === '23505') {
      res.status(409).json({ error: `Fixed deposit "${fd_number}" already exists` });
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
  const {
    fd_number,
    principal_inr,
    interest_rate_percent,
    compounding_frequency,
    start_date,
    maturity_date,
    notes,
  } = req.body as {
    fd_number?: string;
    principal_inr?: number;
    interest_rate_percent?: number;
    compounding_frequency?: string;
    start_date?: string;
    maturity_date?: string;
    notes?: string;
  };

  if (!Number.isFinite(id)) {
    res.status(400).json({ error: 'Invalid id' });
    return;
  }

  if (
    typeof principal_inr !== 'number' ||
    typeof interest_rate_percent !== 'number' ||
    typeof compounding_frequency !== 'string' ||
    typeof start_date !== 'string' ||
    typeof maturity_date !== 'string'
  ) {
    res.status(400).json({
      error:
        'principal_inr, interest_rate_percent, compounding_frequency, start_date, and maturity_date are required',
    });
    return;
  }

  const { data, error } = await supabase
    .from('fixed_deposits')
    .update({
      fd_number: fd_number ?? null,
      principal_inr,
      interest_rate_percent,
      compounding_frequency,
      start_date,
      maturity_date,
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
    res.status(404).json({ error: 'Fixed deposit not found' });
    return;
  }
  res.json({ message: 'Fixed deposit updated' });
});

router.delete('/:id', async (req, res) => {
  const { userId } = req as AuthenticatedRequest;
  const id = Number(req.params.id);
  if (!Number.isFinite(id)) {
    res.status(400).json({ error: 'Invalid id' });
    return;
  }

  const { data, error } = await supabase
    .from('fixed_deposits')
    .delete()
    .eq('id', id)
    .eq('user_id', userId!)
    .select();

  if (error) {
    res.status(500).json({ error: error.message });
    return;
  }
  if (!data || data.length === 0) {
    res.status(404).json({ error: 'Fixed deposit not found' });
    return;
  }
  res.json({ message: 'Fixed deposit deleted' });
});

export default router;
