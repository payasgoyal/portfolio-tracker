<script lang="ts">
import { defineComponent } from 'vue';
import api from '../api';
import AssetGrowthChart from '../components/AssetGrowthChart.vue';
import ModalForm from '../components/ModalForm.vue';
import TickerPriceChart from '../components/TickerPriceChart.vue';
import { useMarketStore } from '../store/marketStore';
import type { CryptoHolding } from '../types/assets';
import { formatCurrency, formatPercent } from '../utils/format';

interface TickerHistoryResponse {
  period: string;
  tickers: Record<string, { dates: string[]; prices: number[] }>;
}

interface CryptoForm {
  id: number | null;
  coin_id: string;
  coin_ticker: string;
  quantity: number | null;
  avg_buy_price_usd: number | null;
  date_added: string;
  notes: string;
}

const emptyForm = (): CryptoForm => ({
  id: null,
  coin_id: '',
  coin_ticker: '',
  quantity: null,
  avg_buy_price_usd: null,
  date_added: new Date().toISOString().slice(0, 10),
  notes: '',
});

export default defineComponent({
  name: 'CryptoPage',
  components: { AssetGrowthChart, ModalForm, TickerPriceChart },
  data() {
    return {
      holdings: [] as CryptoHolding[],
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
    totalInvested(): number {
      return this.holdings.reduce((sum, h) => sum + this.invested(h), 0);
    },
    totalValue(): number {
      return this.holdings.reduce((sum, h) => sum + this.currentValue(h), 0);
    },
    totalPnl(): number {
      return this.totalValue - this.totalInvested;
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
    await Promise.all([this.marketStore.refresh(), this.fetchHoldings(), this.fetchTickerHistory()]);
  },
  methods: {
    formatCurrency,
    formatPercent,
    async fetchHoldings(): Promise<void> {
      const { data } = await api.get<CryptoHolding[]>('/crypto');
      this.holdings = data;
    },
    currentPrice(holding: CryptoHolding): number {
      return this.marketStore.crypto[holding.coin_id]?.usd ?? 0;
    },
    currentValue(holding: CryptoHolding): number {
      return this.currentPrice(holding) * holding.quantity;
    },
    invested(holding: CryptoHolding): number {
      return holding.quantity * holding.avg_buy_price_usd;
    },
    pnl(holding: CryptoHolding): number {
      return this.currentValue(holding) - this.invested(holding);
    },
    pnlPercent(holding: CryptoHolding): number {
      const invested = this.invested(holding);
      if (invested === 0) return 0;
      return (this.pnl(holding) / invested) * 100;
    },
    openAdd(): void {
      this.form = emptyForm();
      this.showModal = true;
    },
    openEdit(h: CryptoHolding): void {
      this.form = {
        id: h.id,
        coin_id: h.coin_id,
        coin_ticker: h.coin_ticker,
        quantity: h.quantity,
        avg_buy_price_usd: h.avg_buy_price_usd,
        date_added: h.date_added,
        notes: h.notes ?? '',
      };
      this.showModal = true;
    },
    closeModal(): void {
      this.showModal = false;
      this.form = emptyForm();
    },
    async saveHolding(): Promise<void> {
      const payload = {
        coin_id: this.form.coin_id.trim().toLowerCase(),
        coin_ticker: this.form.coin_ticker.trim().toUpperCase(),
        quantity: Number(this.form.quantity),
        avg_buy_price_usd: Number(this.form.avg_buy_price_usd),
        date_added: this.form.date_added,
        notes: this.form.notes || null,
      };

      if (this.form.id) {
        await api.put(`/crypto/${this.form.id}`, payload);
      } else {
        await api.post('/crypto', payload);
      }

      this.closeModal();
      await this.marketStore.refresh();
      await this.fetchHoldings();
    },
    async deleteHolding(id: number): Promise<void> {
      await api.delete(`/crypto/${id}`);
      await this.marketStore.refresh();
      await this.fetchHoldings();
    },
    async fetchTickerHistory(): Promise<void> {
      this.tickerHistoryLoading = true;
      try {
        const { data } = await api.get<TickerHistoryResponse>(`/crypto/history?period=${this.tickerPeriod}`);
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
          <h1 class="text-2xl font-bold text-slate-900">Crypto Holdings</h1>
          <p class="text-sm text-slate-500">Track your cryptocurrency portfolio</p>
        </div>
        <div class="flex gap-2">
          <button
            class="rounded-lg bg-violet-600 px-4 py-2 text-sm font-medium text-white shadow-sm transition hover:bg-violet-700"
            @click="openAdd"
          >
            + Add Holding
          </button>
          <router-link class="rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 shadow-sm transition hover:bg-slate-50" to="/">
            Back
          </router-link>
        </div>
      </header>

      <!-- Summary Cards -->
      <section class="grid gap-3 sm:grid-cols-3">
        <article class="rounded-xl border border-slate-200 bg-white p-4">
          <p class="text-xs font-medium uppercase tracking-wide text-slate-400">Total Invested (USD)</p>
          <p class="mt-1 text-xl font-bold text-slate-900">{{ formatCurrency(totalInvested, 'USD') }}</p>
        </article>
        <article class="rounded-xl border border-slate-200 bg-white p-4">
          <p class="text-xs font-medium uppercase tracking-wide text-slate-400">Current Value (USD)</p>
          <p class="mt-1 text-xl font-bold text-slate-900">{{ formatCurrency(totalValue, 'USD') }}</p>
        </article>
        <article class="rounded-xl border border-slate-200 bg-white p-4">
          <p class="text-xs font-medium uppercase tracking-wide text-slate-400">Total P&L (USD)</p>
          <p class="mt-1 text-xl font-bold" :class="totalPnl >= 0 ? 'text-emerald-600' : 'text-rose-600'">
            {{ formatCurrency(totalPnl, 'USD') }}
            <span class="text-sm font-medium">({{ formatPercent(totalPnlPercent) }})</span>
          </p>
        </article>
      </section>

      <!-- Growth Chart -->
      <AssetGrowthChart asset-key="crypto" color="#8b5cf6" label="Crypto" />

      <!-- Table -->
      <section class="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm">
        <table class="min-w-full text-sm">
          <thead class="border-b border-slate-100 bg-slate-50/50 text-left">
            <tr>
              <th class="px-4 py-3 font-medium text-slate-500">Coin</th>
              <th class="px-4 py-3 font-medium text-slate-500">Ticker</th>
              <th class="px-4 py-3 font-medium text-slate-500">Quantity</th>
              <th class="px-4 py-3 font-medium text-slate-500">Avg Buy (USD)</th>
              <th class="px-4 py-3 font-medium text-slate-500">Current Price (USD)</th>
              <th class="px-4 py-3 font-medium text-slate-500">Current Value (USD)</th>
              <th class="px-4 py-3 font-medium text-slate-500">P&L</th>
              <th class="px-4 py-3 font-medium text-slate-500">P&L %</th>
              <th class="px-4 py-3 font-medium text-slate-500">Actions</th>
            </tr>
          </thead>
          <tbody>
            <tr v-if="holdings.length === 0">
              <td colspan="9" class="px-4 py-8 text-center text-slate-400">No crypto holdings yet. Click "+ Add Holding" to get started.</td>
            </tr>
            <tr v-for="h in holdings" :key="h.id" class="border-t border-slate-50 transition hover:bg-slate-50/50">
              <td class="px-4 py-3 font-medium text-slate-900 capitalize">{{ h.coin_id }}</td>
              <td class="px-4 py-3 text-slate-500">{{ h.coin_ticker }}</td>
              <td class="px-4 py-3 text-slate-700">{{ h.quantity }}</td>
              <td class="px-4 py-3 text-slate-700">{{ formatCurrency(h.avg_buy_price_usd, 'USD') }}</td>
              <td class="px-4 py-3 text-slate-700">{{ formatCurrency(currentPrice(h), 'USD') }}</td>
              <td class="px-4 py-3 text-slate-700">{{ formatCurrency(currentValue(h), 'USD') }}</td>
              <td class="px-4 py-3 font-medium" :class="pnl(h) >= 0 ? 'text-emerald-600' : 'text-rose-600'">
                {{ formatCurrency(pnl(h), 'USD') }}
              </td>
              <td class="px-4 py-3 font-medium" :class="pnlPercent(h) >= 0 ? 'text-emerald-600' : 'text-rose-600'">
                {{ formatPercent(pnlPercent(h)) }}
              </td>
              <td class="px-4 py-3">
                <button class="mr-3 text-sm font-medium text-blue-600 hover:text-blue-800" @click="openEdit(h)">Edit</button>
                <button class="text-sm font-medium text-rose-500 hover:text-rose-700" @click="deleteHolding(h.id)">Delete</button>
              </td>
            </tr>
          </tbody>
        </table>
      </section>

      <!-- Per-Coin Price Charts -->
      <section>
        <div class="mb-4 flex items-center justify-between">
          <h2 class="text-lg font-semibold text-slate-900">Individual Coin Performance</h2>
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
            color="#8b5cf6"
          />
        </div>
        <p v-else class="text-sm text-slate-400">No crypto holdings to chart.</p>
      </section>

      <!-- Modal -->
      <ModalForm :open="showModal" :title="form.id ? 'Edit Crypto Holding' : 'Add Crypto Holding'" @close="closeModal">
        <form class="space-y-4" @submit.prevent="saveHolding">
          <div class="grid gap-4 sm:grid-cols-2">
            <div>
              <label class="mb-1 block text-sm font-medium text-slate-700">Coin ID <span class="text-slate-400">(CoinGecko)</span></label>
              <input
                v-model="form.coin_id"
                required
                class="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm transition focus:border-violet-500 focus:ring-2 focus:ring-violet-500/20 focus:outline-none"
                placeholder="e.g. bitcoin"
              />
              <p class="mt-1 text-xs text-slate-400">Use the CoinGecko API ID (lowercase)</p>
            </div>
            <div>
              <label class="mb-1 block text-sm font-medium text-slate-700">Ticker Symbol</label>
              <input
                v-model="form.coin_ticker"
                required
                class="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm uppercase transition focus:border-violet-500 focus:ring-2 focus:ring-violet-500/20 focus:outline-none"
                placeholder="e.g. BTC"
              />
            </div>
          </div>

          <div class="grid gap-4 sm:grid-cols-2">
            <div>
              <label class="mb-1 block text-sm font-medium text-slate-700">Quantity</label>
              <input
                v-model.number="form.quantity"
                type="number"
                min="0"
                step="0.00000001"
                required
                class="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm transition focus:border-violet-500 focus:ring-2 focus:ring-violet-500/20 focus:outline-none"
                placeholder="e.g. 0.5"
              />
            </div>
            <div>
              <label class="mb-1 block text-sm font-medium text-slate-700">Avg. Buy Price (USD)</label>
              <input
                v-model.number="form.avg_buy_price_usd"
                type="number"
                min="0"
                step="0.01"
                required
                class="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm transition focus:border-violet-500 focus:ring-2 focus:ring-violet-500/20 focus:outline-none"
                placeholder="e.g. 45000.00"
              />
            </div>
          </div>

          <div>
            <label class="mb-1 block text-sm font-medium text-slate-700">Date Added</label>
            <input
              v-model="form.date_added"
              type="date"
              required
              class="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm transition focus:border-violet-500 focus:ring-2 focus:ring-violet-500/20 focus:outline-none"
            />
          </div>

          <div>
            <label class="mb-1 block text-sm font-medium text-slate-700">Notes <span class="text-slate-400">(optional)</span></label>
            <input
              v-model="form.notes"
              type="text"
              class="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm transition focus:border-slate-400 focus:ring-2 focus:ring-slate-400/20 focus:outline-none"
              placeholder="e.g. Bought on Binance"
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
              class="rounded-lg bg-violet-600 px-5 py-2.5 text-sm font-medium text-white shadow-sm transition hover:bg-violet-700"
            >
              {{ form.id ? 'Update' : 'Add Holding' }}
            </button>
          </div>
        </form>
      </ModalForm>
    </section>
  </main>
</template>
