import { Router } from 'express';
import { supabase } from '../db/supabase';
import { AuthenticatedRequest } from '../middleware/auth';

const router = Router();

router.get('/', async (req, res) => {
  const { userId } = req as AuthenticatedRequest;
  const { data, error } = await supabase
    .from('gold_holdings')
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
  const { quantity_toz, price_per_toz_hkd, total_cost_hkd, purchase_date, notes } = req.body as {
    quantity_toz?: number;
    price_per_toz_hkd?: number;
    total_cost_hkd?: number;
    purchase_date?: string;
    notes?: string;
  };

  if (
    typeof quantity_toz !== 'number' ||
    typeof price_per_toz_hkd !== 'number' ||
    typeof total_cost_hkd !== 'number' ||
    typeof purchase_date !== 'string'
  ) {
    res.status(400).json({
      error: 'quantity_toz, price_per_toz_hkd, total_cost_hkd, and purchase_date are required',
    });
    return;
  }

  const { data, error } = await supabase
    .from('gold_holdings')
    .insert({
      user_id: userId,
      quantity_toz,
      price_per_toz_hkd,
      total_cost_hkd,
      purchase_date,
      notes: notes ?? null,
    })
    .select('id')
    .single();

  if (error) {
    if (error.code === '23505') {
      res.status(409).json({ error: 'A gold holding with the same date and quantity already exists' });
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
  const { quantity_toz, price_per_toz_hkd, total_cost_hkd, purchase_date, notes } = req.body as {
    quantity_toz?: number;
    price_per_toz_hkd?: number;
    total_cost_hkd?: number;
    purchase_date?: string;
    notes?: string;
  };

  if (!Number.isFinite(id)) {
    res.status(400).json({ error: 'Invalid id' });
    return;
  }

  if (
    typeof quantity_toz !== 'number' ||
    typeof price_per_toz_hkd !== 'number' ||
    typeof total_cost_hkd !== 'number' ||
    typeof purchase_date !== 'string'
  ) {
    res.status(400).json({
      error: 'quantity_toz, price_per_toz_hkd, total_cost_hkd, and purchase_date are required',
    });
    return;
  }

  const { data, error } = await supabase
    .from('gold_holdings')
    .update({
      quantity_toz,
      price_per_toz_hkd,
      total_cost_hkd,
      purchase_date,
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
    res.status(404).json({ error: 'Gold holding not found' });
    return;
  }
  res.json({ message: 'Gold holding updated' });
});

router.delete('/:id', async (req, res) => {
  const { userId } = req as AuthenticatedRequest;
  const id = Number(req.params.id);
  if (!Number.isFinite(id)) {
    res.status(400).json({ error: 'Invalid id' });
    return;
  }

  const { data, error } = await supabase
    .from('gold_holdings')
    .delete()
    .eq('id', id)
    .eq('user_id', userId!)
    .select();

  if (error) {
    res.status(500).json({ error: error.message });
    return;
  }
  if (!data || data.length === 0) {
    res.status(404).json({ error: 'Gold holding not found' });
    return;
  }
  res.json({ message: 'Gold holding deleted' });
});

export default router;
