<script lang="ts">
import { defineComponent } from 'vue';
import api from '../api';
import AssetGrowthChart from '../components/AssetGrowthChart.vue';
import ModalForm from '../components/ModalForm.vue';
import { useMarketStore } from '../store/marketStore';
import type { GoldHolding } from '../types/assets';
import { formatCurrency, formatPercent } from '../utils/format';

interface GoldForm {
  id: number | null;
  quantity_toz: number | null;
  price_per_toz_hkd: number | null;
  purchase_date: string;
  notes: string;
}

const emptyForm = (): GoldForm => ({
  id: null,
  quantity_toz: null,
  price_per_toz_hkd: null,
  purchase_date: new Date().toISOString().slice(0, 10),
  notes: '',
});

export default defineComponent({
  name: 'GoldPage',
  components: { AssetGrowthChart, ModalForm },
  data() {
    return {
      holdings: [] as GoldHolding[],
      loading: false,
      error: '' as string,
      showModal: false,
      form: emptyForm(),
    };
  },
  computed: {
    marketStore() {
      return useMarketStore();
    },
    currentPricePerOzUsd(): number {
      return this.marketStore.gold?.price_per_oz_usd ?? 0;
    },
    currentPricePerOzHkd(): number {
      const hkdRate = this.marketStore.fx?.HKD ?? 0;
      return this.currentPricePerOzUsd * hkdRate;
    },
    totalToz(): number {
      return this.holdings.reduce((sum, h) => sum + h.quantity_toz, 0);
    },
    totalCostHkd(): number {
      return this.holdings.reduce((sum, h) => sum + h.total_cost_hkd, 0);
    },
    totalValueHkd(): number {
      return this.totalToz * this.currentPricePerOzHkd;
    },
    totalPnlHkd(): number {
      return this.totalValueHkd - this.totalCostHkd;
    },
    totalPnlPercent(): number {
      return this.totalCostHkd > 0 ? (this.totalPnlHkd / this.totalCostHkd) * 100 : 0;
    },
    computedTotalCost(): number | null {
      const qty = this.form.quantity_toz;
      const price = this.form.price_per_toz_hkd;
      if (qty && price && qty > 0 && price > 0) {
        return Math.round(qty * price * 100) / 100;
      }
      return null;
    },
  },
  async mounted() {
    await Promise.all([this.marketStore.refresh(), this.fetchHoldings()]);
  },
  methods: {
    formatCurrency,
    formatPercent,
    async fetchHoldings(): Promise<void> {
      this.loading = true;
      this.error = '';
      try {
        const { data } = await api.get<GoldHolding[]>('/gold');
        this.holdings = data;
      } catch (error) {
        this.error = error instanceof Error ? error.message : 'Failed to load gold holdings';
      } finally {
        this.loading = false;
      }
    },
    currentValueHkd(h: GoldHolding): number {
      return h.quantity_toz * this.currentPricePerOzHkd;
    },
    pnlHkd(h: GoldHolding): number {
      return this.currentValueHkd(h) - h.total_cost_hkd;
    },
    pnlPercent(h: GoldHolding): number {
      return h.total_cost_hkd > 0 ? (this.pnlHkd(h) / h.total_cost_hkd) * 100 : 0;
    },
    openAdd(): void {
      this.form = emptyForm();
      this.showModal = true;
    },
    openEdit(h: GoldHolding): void {
      this.form = {
        id: h.id,
        quantity_toz: h.quantity_toz,
        price_per_toz_hkd: h.price_per_toz_hkd,
        purchase_date: h.purchase_date,
        notes: h.notes ?? '',
      };
      this.showModal = true;
    },
    closeModal(): void {
      this.showModal = false;
      this.form = emptyForm();
    },
    async save(): Promise<void> {
      const totalCost = this.computedTotalCost;
      if (!totalCost) return;

      const payload = {
        quantity_toz: Number(this.form.quantity_toz),
        price_per_toz_hkd: Number(this.form.price_per_toz_hkd),
        total_cost_hkd: totalCost,
        purchase_date: this.form.purchase_date,
        notes: this.form.notes || null,
      };

      if (this.form.id) {
        await api.put(`/gold/${this.form.id}`, payload);
      } else {
        await api.post('/gold', payload);
      }

      this.closeModal();
      await this.fetchHoldings();
    },
    async deleteHolding(id: number): Promise<void> {
      await api.delete(`/gold/${id}`);
      await this.fetchHoldings();
    },
  },
});
</script>

<template>
  <main class="min-h-screen bg-slate-50 px-4 py-6">
    <section class="mx-auto max-w-6xl space-y-5">
      <header class="flex items-center justify-between">
        <div>
          <h1 class="text-2xl font-bold text-slate-900">Gold Holdings</h1>
          <p class="text-sm text-slate-500">Track your physical gold in troy ounces</p>
        </div>
        <div class="flex gap-2">
          <button
            class="rounded-lg bg-amber-600 px-4 py-2 text-sm font-medium text-white shadow-sm transition hover:bg-amber-700"
            @click="openAdd"
          >
            + Add Purchase
          </button>
          <router-link class="rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 shadow-sm transition hover:bg-slate-50" to="/">
            Back
          </router-link>
        </div>
      </header>

      <!-- Live Price Cards -->
      <section class="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <article class="rounded-xl border border-slate-200 bg-white p-4">
          <p class="text-xs font-medium uppercase tracking-wide text-slate-400">XAU / toz (USD)</p>
          <p class="mt-1 text-xl font-bold text-slate-900">{{ formatCurrency(currentPricePerOzUsd, 'USD') }}</p>
        </article>
        <article class="rounded-xl border border-slate-200 bg-white p-4">
          <p class="text-xs font-medium uppercase tracking-wide text-slate-400">XAU / toz (HKD)</p>
          <p class="mt-1 text-xl font-bold text-slate-900">{{ formatCurrency(currentPricePerOzHkd, 'HKD') }}</p>
        </article>
        <article class="rounded-xl border border-slate-200 bg-white p-4">
          <p class="text-xs font-medium uppercase tracking-wide text-slate-400">Total Holdings</p>
          <p class="mt-1 text-xl font-bold text-slate-900">{{ totalToz.toFixed(3) }} toz</p>
        </article>
        <article class="rounded-xl border border-slate-200 bg-white p-4">
          <p class="text-xs font-medium uppercase tracking-wide text-slate-400">Total P&L</p>
          <p class="mt-1 text-xl font-bold" :class="totalPnlHkd >= 0 ? 'text-emerald-600' : 'text-rose-600'">
            {{ formatCurrency(totalPnlHkd, 'HKD') }}
            <span class="text-sm font-medium">({{ formatPercent(totalPnlPercent) }})</span>
          </p>
        </article>
      </section>

      <!-- Growth Chart -->
      <AssetGrowthChart asset-key="gold" color="#f59e0b" label="Gold" />

      <!-- Error / Loading -->
      <p v-if="error" class="rounded-lg bg-rose-50 px-4 py-2 text-sm text-rose-600">{{ error }}</p>
      <p v-if="loading" class="text-sm text-slate-500">Loading holdings...</p>

      <!-- Holdings Table -->
      <section class="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm">
        <table class="min-w-full text-sm">
          <thead class="border-b border-slate-100 bg-slate-50/50 text-left">
            <tr>
              <th class="px-4 py-3 font-medium text-slate-500">Date</th>
              <th class="px-4 py-3 font-medium text-slate-500">Qty (toz)</th>
              <th class="px-4 py-3 font-medium text-slate-500">Buy Price (HKD/toz)</th>
              <th class="px-4 py-3 font-medium text-slate-500">Total Cost (HKD)</th>
              <th class="px-4 py-3 font-medium text-slate-500">Current Value (HKD)</th>
              <th class="px-4 py-3 font-medium text-slate-500">P&L (HKD)</th>
              <th class="px-4 py-3 font-medium text-slate-500">P&L %</th>
              <th class="px-4 py-3 font-medium text-slate-500">Actions</th>
            </tr>
          </thead>
          <tbody>
            <tr v-if="holdings.length === 0 && !loading">
              <td colspan="8" class="px-4 py-8 text-center text-slate-400">No gold holdings yet. Click "+ Add Purchase" to get started.</td>
            </tr>
            <tr v-for="h in holdings" :key="h.id" class="border-t border-slate-50 transition hover:bg-slate-50/50">
              <td class="px-4 py-3 text-slate-700">{{ h.purchase_date }}</td>
              <td class="px-4 py-3 font-medium text-slate-900">{{ h.quantity_toz.toFixed(3) }}</td>
              <td class="px-4 py-3 text-slate-700">{{ formatCurrency(h.price_per_toz_hkd, 'HKD') }}</td>
              <td class="px-4 py-3 text-slate-700">{{ formatCurrency(h.total_cost_hkd, 'HKD') }}</td>
              <td class="px-4 py-3 text-slate-700">{{ formatCurrency(currentValueHkd(h), 'HKD') }}</td>
              <td class="px-4 py-3 font-medium" :class="pnlHkd(h) >= 0 ? 'text-emerald-600' : 'text-rose-600'">
                {{ formatCurrency(pnlHkd(h), 'HKD') }}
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
          <tfoot v-if="holdings.length > 0" class="border-t border-slate-200 bg-slate-50/50 font-medium">
            <tr>
              <td class="px-4 py-3 text-slate-600">Total</td>
              <td class="px-4 py-3 text-slate-900">{{ totalToz.toFixed(3) }}</td>
              <td class="px-4 py-3"></td>
              <td class="px-4 py-3 text-slate-900">{{ formatCurrency(totalCostHkd, 'HKD') }}</td>
              <td class="px-4 py-3 text-slate-900">{{ formatCurrency(totalValueHkd, 'HKD') }}</td>
              <td class="px-4 py-3" :class="totalPnlHkd >= 0 ? 'text-emerald-600' : 'text-rose-600'">
                {{ formatCurrency(totalPnlHkd, 'HKD') }}
              </td>
              <td class="px-4 py-3" :class="totalPnlPercent >= 0 ? 'text-emerald-600' : 'text-rose-600'">
                {{ formatPercent(totalPnlPercent) }}
              </td>
              <td></td>
            </tr>
          </tfoot>
        </table>
      </section>

      <!-- Modal -->
      <ModalForm :open="showModal" :title="form.id ? 'Edit Gold Purchase' : 'Add Gold Purchase'" @close="closeModal">
        <form class="space-y-4" @submit.prevent="save">
          <div class="grid gap-4 sm:grid-cols-2">
            <div>
              <label class="mb-1 block text-sm font-medium text-slate-700">Quantity (troy oz)</label>
              <input
                v-model.number="form.quantity_toz"
                type="number"
                step="0.001"
                min="0.001"
                required
                class="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm transition focus:border-amber-500 focus:ring-2 focus:ring-amber-500/20 focus:outline-none"
                placeholder="e.g. 0.121"
              />
            </div>
            <div>
              <label class="mb-1 block text-sm font-medium text-slate-700">Price per toz (HKD)</label>
              <input
                v-model.number="form.price_per_toz_hkd"
                type="number"
                step="0.01"
                min="0"
                required
                class="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm transition focus:border-amber-500 focus:ring-2 focus:ring-amber-500/20 focus:outline-none"
                placeholder="e.g. 37094.54"
              />
            </div>
          </div>

          <div v-if="computedTotalCost" class="rounded-lg bg-amber-50 px-4 py-3">
            <p class="text-sm text-amber-800">
              <span class="font-medium">Total Cost:</span> HK$ {{ computedTotalCost.toLocaleString('en-HK', { minimumFractionDigits: 2 }) }}
            </p>
          </div>

          <div>
            <label class="mb-1 block text-sm font-medium text-slate-700">Purchase Date</label>
            <input
              v-model="form.purchase_date"
              type="date"
              required
              class="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm transition focus:border-amber-500 focus:ring-2 focus:ring-amber-500/20 focus:outline-none"
            />
          </div>

          <div>
            <label class="mb-1 block text-sm font-medium text-slate-700">Notes <span class="text-slate-400">(optional)</span></label>
            <input
              v-model="form.notes"
              type="text"
              class="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm transition focus:border-slate-400 focus:ring-2 focus:ring-slate-400/20 focus:outline-none"
              placeholder="e.g. Bank of China purchase"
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
              class="rounded-lg bg-amber-600 px-5 py-2.5 text-sm font-medium text-white shadow-sm transition hover:bg-amber-700"
            >
              {{ form.id ? 'Update' : 'Add Purchase' }}
            </button>
          </div>
        </form>
      </ModalForm>
    </section>
  </main>
</template>
