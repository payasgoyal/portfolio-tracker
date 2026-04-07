<script lang="ts">
import { defineComponent } from 'vue';
import api from '../api';
import AssetGrowthChart from '../components/AssetGrowthChart.vue';
import ModalForm from '../components/ModalForm.vue';
import TickerPriceChart from '../components/TickerPriceChart.vue';
import { useMarketStore } from '../store/marketStore';
import type { StockPosition } from '../types/assets';
import { formatCurrency, formatPercent } from '../utils/format';

interface TickerHistoryResponse {
  period: string;
  tickers: Record<string, { dates: string[]; prices: number[] }>;
}

interface StockForm {
  id: number | null;
  ticker: string;
  exchange: string;
  shares: number | null;
  avg_buy_price: number | null;
  currency: string;
  date_added: string;
  notes: string;
}

const emptyForm = (): StockForm => ({
  id: null,
  ticker: '',
  exchange: '',
  shares: null,
  avg_buy_price: null,
  currency: 'USD',
  date_added: new Date().toISOString().slice(0, 10),
  notes: '',
});

export default defineComponent({
  name: 'StocksPage',
  components: { AssetGrowthChart, ModalForm, TickerPriceChart },
  data() {
    return {
      positions: [] as StockPosition[],
      showModal: false,
      form: emptyForm(),
      tickerHistory: null as TickerHistoryResponse | null,
      tickerPeriod: '3m',
      tickerHistoryLoading: false,
    };
  },
  computed: {
    marketStore() {
      return useMarketStore();
    },
    totalValueUSD(): number {
      return this.positions.reduce((sum, row) => sum + this.currentValue(row), 0);
    },
    totalInvested(): number {
      return this.positions.reduce((sum, row) => sum + this.invested(row), 0);
    },
    totalPnl(): number {
      return this.totalValueUSD - this.totalInvested;
    },
    totalPnlPercent(): number {
      return this.totalInvested > 0 ? (this.totalPnl / this.totalInvested) * 100 : 0;
    },
    tickerList(): string[] {
      if (!this.tickerHistory) return [];
      return Object.keys(this.tickerHistory.tickers).sort();
    },
  },
  async mounted() {
    await Promise.all([this.marketStore.refresh(), this.fetchPositions(), this.fetchTickerHistory()]);
  },
  methods: {
    formatCurrency,
    formatPercent,
    async fetchPositions(): Promise<void> {
      const { data } = await api.get<StockPosition[]>('/stocks');
      this.positions = data;
    },
    getQuote(position: StockPosition): { price: number; currency: string } | null {
      return this.marketStore.stocks[position.ticker] ?? null;
    },
    currentValue(position: StockPosition): number {
      const quote = this.getQuote(position);
      if (!quote) return 0;
      return position.shares * quote.price;
    },
    invested(position: StockPosition): number {
      return position.shares * position.avg_buy_price;
    },
    pnl(position: StockPosition): number {
      return this.currentValue(position) - this.invested(position);
    },
    pnlPercent(position: StockPosition): number {
      const invested = this.invested(position);
      if (invested === 0) return 0;
      return (this.pnl(position) / invested) * 100;
    },
    openAdd(): void {
      this.form = emptyForm();
      this.showModal = true;
    },
    openEdit(p: StockPosition): void {
      this.form = {
        id: p.id,
        ticker: p.ticker,
        exchange: p.exchange ?? '',
        shares: p.shares,
        avg_buy_price: p.avg_buy_price,
        currency: p.currency,
        date_added: p.date_added,
        notes: p.notes ?? '',
      };
      this.showModal = true;
    },
    closeModal(): void {
      this.showModal = false;
      this.form = emptyForm();
    },
    async save(): Promise<void> {
      const payload = {
        ticker: this.form.ticker.trim().toUpperCase(),
        exchange: this.form.exchange || null,
        shares: Number(this.form.shares),
        avg_buy_price: Number(this.form.avg_buy_price),
        currency: this.form.currency.toUpperCase(),
        date_added: this.form.date_added,
        notes: this.form.notes || null,
      };

      if (this.form.id) {
        await api.put(`/stocks/${this.form.id}`, payload);
      } else {
        await api.post('/stocks', payload);
      }

      this.closeModal();
      await this.marketStore.refresh();
      await this.fetchPositions();
    },
    async deletePosition(id: number): Promise<void> {
      await api.delete(`/stocks/${id}`);
      await this.marketStore.refresh();
      await this.fetchPositions();
    },
    async fetchTickerHistory(): Promise<void> {
      this.tickerHistoryLoading = true;
      try {
        const { data } = await api.get<TickerHistoryResponse>(`/stocks/history?period=${this.tickerPeriod}`);
        this.tickerHistory = data;
      } catch {
        this.tickerHistory = null;
      } finally {
        this.tickerHistoryLoading = false;
      }
    },
    async setTickerPeriod(p: string): Promise<void> {
      this.tickerPeriod = p;
      await this.fetchTickerHistory();
    },
  },
});
</script>

<template>
  <main class="min-h-screen bg-slate-50 px-4 py-6">
    <section class="mx-auto max-w-6xl space-y-5">
      <header class="flex items-center justify-between">
        <div>
          <h1 class="text-2xl font-bold text-slate-900">Stock Positions</h1>
          <p class="text-sm text-slate-500">Track equities across exchanges</p>
        </div>
        <div class="flex gap-2">
          <button
            class="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white shadow-sm transition hover:bg-blue-700"
            @click="openAdd"
          >
            + Add Position
          </button>
          <router-link class="rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 shadow-sm transition hover:bg-slate-50" to="/">
            Back
          </router-link>
        </div>
      </header>

      <!-- Summary Cards -->
      <section class="grid gap-3 sm:grid-cols-3">
        <article class="rounded-xl border border-slate-200 bg-white p-4">
          <p class="text-xs font-medium uppercase tracking-wide text-slate-400">Total Invested</p>
          <p class="mt-1 text-xl font-bold text-slate-900">{{ formatCurrency(totalInvested, 'USD') }}</p>
        </article>
        <article class="rounded-xl border border-slate-200 bg-white p-4">
          <p class="text-xs font-medium uppercase tracking-wide text-slate-400">Current Value</p>
          <p class="mt-1 text-xl font-bold text-slate-900">{{ formatCurrency(totalValueUSD, 'USD') }}</p>
        </article>
        <article class="rounded-xl border border-slate-200 bg-white p-4">
          <p class="text-xs font-medium uppercase tracking-wide text-slate-400">Total P&L</p>
          <p class="mt-1 text-xl font-bold" :class="totalPnl >= 0 ? 'text-emerald-600' : 'text-rose-600'">
            {{ formatCurrency(totalPnl, 'USD') }}
            <span class="text-sm font-medium">({{ formatPercent(totalPnlPercent) }})</span>
          </p>
        </article>
      </section>

      <!-- Growth Chart -->
      <AssetGrowthChart asset-key="stocks" color="#3b82f6" label="Stocks" />

      <!-- Table -->
      <section class="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm">
        <table class="min-w-full text-sm">
          <thead class="border-b border-slate-100 bg-slate-50/50 text-left">
            <tr>
              <th class="px-4 py-3 font-medium text-slate-500">Ticker</th>
              <th class="px-4 py-3 font-medium text-slate-500">Exchange</th>
              <th class="px-4 py-3 font-medium text-slate-500">Shares</th>
              <th class="px-4 py-3 font-medium text-slate-500">Avg Buy</th>
              <th class="px-4 py-3 font-medium text-slate-500">Current Price</th>
              <th class="px-4 py-3 font-medium text-slate-500">Current Value</th>
              <th class="px-4 py-3 font-medium text-slate-500">P&L</th>
              <th class="px-4 py-3 font-medium text-slate-500">P&L %</th>
              <th class="px-4 py-3 font-medium text-slate-500">Actions</th>
            </tr>
          </thead>
          <tbody>
            <tr v-if="positions.length === 0">
              <td colspan="9" class="px-4 py-8 text-center text-slate-400">No stock positions yet. Click "+ Add Position" to get started.</td>
            </tr>
            <tr v-for="p in positions" :key="p.id" class="border-t border-slate-50 transition hover:bg-slate-50/50">
              <td class="px-4 py-3 font-medium text-slate-900">{{ p.ticker }}</td>
              <td class="px-4 py-3 text-slate-500">{{ p.exchange || '-' }}</td>
              <td class="px-4 py-3 text-slate-700">{{ p.shares }}</td>
              <td class="px-4 py-3 text-slate-700">{{ formatCurrency(p.avg_buy_price, p.currency === 'HKD' ? 'HKD' : 'USD') }}</td>
              <td class="px-4 py-3 text-slate-700">
                {{ formatCurrency(getQuote(p)?.price ?? 0, (getQuote(p)?.currency ?? 'USD') === 'HKD' ? 'HKD' : 'USD') }}
              </td>
              <td class="px-4 py-3 text-slate-700">{{ formatCurrency(currentValue(p), p.currency === 'HKD' ? 'HKD' : 'USD') }}</td>
              <td class="px-4 py-3 font-medium" :class="pnl(p) >= 0 ? 'text-emerald-600' : 'text-rose-600'">
                {{ formatCurrency(pnl(p), p.currency === 'HKD' ? 'HKD' : 'USD') }}
              </td>
              <td class="px-4 py-3 font-medium" :class="pnlPercent(p) >= 0 ? 'text-emerald-600' : 'text-rose-600'">
                {{ formatPercent(pnlPercent(p)) }}
              </td>
              <td class="px-4 py-3">
                <button class="mr-3 text-sm font-medium text-blue-600 hover:text-blue-800" @click="openEdit(p)">Edit</button>
                <button class="text-sm font-medium text-rose-500 hover:text-rose-700" @click="deletePosition(p.id)">Delete</button>
              </td>
            </tr>
          </tbody>
        </table>
      </section>

      <!-- Per-Ticker Price Charts -->
      <section>
        <div class="mb-4 flex items-center justify-between">
          <h2 class="text-lg font-semibold text-slate-900">Individual Stock Performance</h2>
          <div class="flex gap-1">
            <button
              v-for="p in ['1m', '3m', '6m', '1y']"
              :key="p"
              class="rounded-md px-3 py-1.5 text-xs font-medium transition"
              :class="tickerPeriod === p ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'"
              @click="setTickerPeriod(p)"
            >
              {{ p.toUpperCase() }}
            </button>
          </div>
        </div>
        <p v-if="tickerHistoryLoading" class="text-sm text-slate-400">Loading price charts...</p>
        <div v-else-if="tickerList.length > 0" class="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <TickerPriceChart
            v-for="t in tickerList"
            :key="t"
            :ticker="t"
            :dates="tickerHistory?.tickers[t]?.dates ?? []"
            :prices="tickerHistory?.tickers[t]?.prices ?? []"
            color="#3b82f6"
          />
        </div>
        <p v-else class="text-sm text-slate-400">No stock positions to chart.</p>
      </section>

      <!-- Modal -->
      <ModalForm :open="showModal" :title="form.id ? 'Edit Stock Position' : 'Add Stock Position'" @close="closeModal">
        <form class="space-y-4" @submit.prevent="save">
          <div class="grid gap-4 sm:grid-cols-2">
            <div>
              <label class="mb-1 block text-sm font-medium text-slate-700">Ticker Symbol</label>
              <input
                v-model="form.ticker"
                required
                class="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm uppercase transition focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 focus:outline-none"
                placeholder="e.g. AAPL"
              />
            </div>
            <div>
              <label class="mb-1 block text-sm font-medium text-slate-700">Exchange <span class="text-slate-400">(optional)</span></label>
              <input
                v-model="form.exchange"
                class="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm transition focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 focus:outline-none"
                placeholder="e.g. NASDAQ"
              />
            </div>
          </div>

          <div class="grid gap-4 sm:grid-cols-3">
            <div>
              <label class="mb-1 block text-sm font-medium text-slate-700">No. of Shares</label>
              <input
                v-model.number="form.shares"
                type="number"
                step="0.01"
                min="0"
                required
                class="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm transition focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 focus:outline-none"
                placeholder="e.g. 100"
              />
            </div>
            <div>
              <label class="mb-1 block text-sm font-medium text-slate-700">Avg. Buy Price</label>
              <input
                v-model.number="form.avg_buy_price"
                type="number"
                step="0.01"
                min="0"
                required
                class="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm transition focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 focus:outline-none"
                placeholder="e.g. 150.00"
              />
            </div>
            <div>
              <label class="mb-1 block text-sm font-medium text-slate-700">Currency</label>
              <select
                v-model="form.currency"
                required
                class="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm transition focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 focus:outline-none"
              >
                <option value="USD">USD</option>
                <option value="HKD">HKD</option>
                <option value="INR">INR</option>
              </select>
            </div>
          </div>

          <div>
            <label class="mb-1 block text-sm font-medium text-slate-700">Date Added</label>
            <input
              v-model="form.date_added"
              type="date"
              required
              class="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm transition focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 focus:outline-none"
            />
          </div>

          <div>
            <label class="mb-1 block text-sm font-medium text-slate-700">Notes <span class="text-slate-400">(optional)</span></label>
            <input
              v-model="form.notes"
              type="text"
              class="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm transition focus:border-slate-400 focus:ring-2 focus:ring-slate-400/20 focus:outline-none"
              placeholder="e.g. Long-term hold"
            />
          </div>

          <div class="flex justify-end gap-3 pt-2">
            <button
              type="button"
              class="rounded-lg border border-slate-200 px-4 py-2.5 text-sm font-medium text-slate-600 transition hover:bg-slate-50"
              @click="closeModal"
            >
              Cancel
            </button>
            <button
              type="submit"
              class="rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-medium text-white shadow-sm transition hover:bg-blue-700"
            >
              {{ form.id ? 'Update' : 'Add Position' }}
            </button>
          </div>
        </form>
      </ModalForm>
    </section>
  </main>
</template>
