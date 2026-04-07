<script lang="ts">
import { defineComponent } from 'vue';
import api from '../api';
import AssetGrowthChart from '../components/AssetGrowthChart.vue';
import ModalForm from '../components/ModalForm.vue';
import { useMarketStore } from '../store/marketStore';
import type { FixedDeposit } from '../types/assets';
import { formatCurrency } from '../utils/format';

interface FdForm {
  id: number | null;
  fd_number: string;
  principal_inr: number | null;
  interest_rate_percent: number | null;
  compounding_frequency: string;
  start_date: string;
  maturity_date: string;
  notes: string;
}

const emptyForm = (): FdForm => ({
  id: null,
  fd_number: '',
  principal_inr: null,
  interest_rate_percent: null,
  compounding_frequency: 'quarterly',
  start_date: new Date().toISOString().slice(0, 10),
  maturity_date: new Date().toISOString().slice(0, 10),
  notes: '',
});

export default defineComponent({
  name: 'FdPage',
  components: { AssetGrowthChart, ModalForm },
  data() {
    return {
      fds: [] as FixedDeposit[],
      showModal: false,
      form: emptyForm(),
    };
  },
  computed: {
    marketStore() {
      return useMarketStore();
    },
    totalPrincipal(): number {
      return this.fds.reduce((sum, row) => sum + row.principal_inr, 0);
    },
    totalCurrentValue(): number {
      return this.fds.reduce((sum, row) => sum + row.currentValue, 0);
    },
    totalInterest(): number {
      return this.fds.reduce((sum, row) => sum + row.interestEarned, 0);
    },
    totalMaturityValue(): number {
      return this.fds.reduce((sum, row) => sum + row.maturityValue, 0);
    },
    totalUsd(): number {
      return this.marketStore.fx?.INR ? this.totalCurrentValue / this.marketStore.fx.INR : 0;
    },
  },
  async mounted() {
    await Promise.all([this.marketStore.refresh(), this.fetchFds()]);
  },
  methods: {
    formatCurrency,
    async fetchFds(): Promise<void> {
      const { data } = await api.get<FixedDeposit[]>('/fd');
      this.fds = data;
    },
    openAdd(): void {
      this.form = emptyForm();
      this.showModal = true;
    },
    openEdit(fd: FixedDeposit): void {
      this.form = {
        id: fd.id,
        fd_number: fd.fd_number ?? '',
        principal_inr: fd.principal_inr,
        interest_rate_percent: fd.interest_rate_percent,
        compounding_frequency: fd.compounding_frequency,
        start_date: fd.start_date,
        maturity_date: fd.maturity_date,
        notes: fd.notes ?? '',
      };
      this.showModal = true;
    },
    closeModal(): void {
      this.showModal = false;
      this.form = emptyForm();
    },
    async save(): Promise<void> {
      const payload = {
        fd_number: this.form.fd_number || null,
        principal_inr: Number(this.form.principal_inr),
        interest_rate_percent: Number(this.form.interest_rate_percent),
        compounding_frequency: this.form.compounding_frequency,
        start_date: this.form.start_date,
        maturity_date: this.form.maturity_date,
        notes: this.form.notes || null,
      };

      if (this.form.id) {
        await api.put(`/fd/${this.form.id}`, payload);
      } else {
        await api.post('/fd', payload);
      }

      this.closeModal();
      await this.fetchFds();
    },
    async deleteFd(id: number): Promise<void> {
      await api.delete(`/fd/${id}`);
      await this.fetchFds();
    },
  },
});
</script>

<template>
  <main class="min-h-screen bg-slate-50 px-4 py-6">
    <section class="mx-auto max-w-6xl space-y-5">
      <header class="flex items-center justify-between">
        <div>
          <h1 class="text-2xl font-bold text-slate-900">Fixed Deposits</h1>
          <p class="text-sm text-slate-500">Track your FD investments and maturity schedule</p>
        </div>
        <div class="flex gap-2">
          <router-link
            class="rounded-lg border border-indigo-200 bg-indigo-50 px-4 py-2 text-sm font-medium text-indigo-700 shadow-sm transition hover:bg-indigo-100"
            to="/fd/currency-risk"
          >
            Currency Risk
          </router-link>
          <button
            class="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white shadow-sm transition hover:bg-emerald-700"
            @click="openAdd"
          >
            + Add FD
          </button>
          <router-link class="rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 shadow-sm transition hover:bg-slate-50" to="/">
            Back
          </router-link>
        </div>
      </header>

      <!-- Summary Cards -->
      <section class="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <article class="rounded-xl border border-slate-200 bg-white p-4">
          <p class="text-xs font-medium uppercase tracking-wide text-slate-400">Total Principal</p>
          <p class="mt-1 text-xl font-bold text-slate-900">{{ formatCurrency(totalPrincipal, 'INR') }}</p>
        </article>
        <article class="rounded-xl border border-slate-200 bg-white p-4">
          <p class="text-xs font-medium uppercase tracking-wide text-slate-400">Current Value</p>
          <p class="mt-1 text-xl font-bold text-slate-900">{{ formatCurrency(totalCurrentValue, 'INR') }}</p>
        </article>
        <article class="rounded-xl border border-slate-200 bg-white p-4">
          <p class="text-xs font-medium uppercase tracking-wide text-slate-400">Total Maturity Amount</p>
          <p class="mt-1 text-xl font-bold text-slate-900">{{ formatCurrency(totalMaturityValue, 'INR') }}</p>
        </article>
        <article class="rounded-xl border border-slate-200 bg-white p-4">
          <p class="text-xs font-medium uppercase tracking-wide text-slate-400">Interest Earned</p>
          <p class="mt-1 text-xl font-bold text-emerald-600">{{ formatCurrency(totalInterest, 'INR') }}</p>
        </article>
        <article class="rounded-xl border border-slate-200 bg-white p-4">
          <p class="text-xs font-medium uppercase tracking-wide text-slate-400">Value (USD)</p>
          <p class="mt-1 text-xl font-bold text-slate-900">{{ formatCurrency(totalUsd, 'USD') }}</p>
        </article>
      </section>

      <!-- Growth Chart -->
      <AssetGrowthChart asset-key="fd" color="#10b981" label="Fixed Deposits" />

      <!-- Table -->
      <section class="rounded-xl border border-slate-200 bg-white shadow-sm">
        <table class="w-full text-sm">
          <thead class="border-b border-slate-100 bg-slate-50/50 text-left">
            <tr>
              <th class="px-4 py-3 font-medium text-slate-500">FD No.</th>
              <th class="px-4 py-3 font-medium text-slate-500">Principal</th>
              <th class="px-4 py-3 font-medium text-slate-500">Rate</th>
              <th class="px-4 py-3 font-medium text-slate-500">Start</th>
              <th class="px-4 py-3 font-medium text-slate-500">Maturity</th>
              <th class="px-4 py-3 font-medium text-slate-500">Current Value</th>
              <th class="px-4 py-3 font-medium text-slate-500">Interest Earned</th>
              <th class="px-4 py-3 font-medium text-slate-500">Maturity Amount</th>
              <th class="px-4 py-3 font-medium text-slate-500">Days Left</th>
              <th class="px-4 py-3 font-medium text-slate-500">Actions</th>
            </tr>
          </thead>
          <tbody>
            <tr v-if="fds.length === 0">
              <td colspan="10" class="px-4 py-8 text-center text-slate-400">No fixed deposits yet. Click "+ Add FD" to get started.</td>
            </tr>
            <tr v-for="fd in fds" :key="fd.id" class="border-t border-slate-50 transition hover:bg-slate-50/50">
              <td class="px-4 py-3 text-slate-700 whitespace-nowrap">{{ fd.fd_number || '-' }}</td>
              <td class="px-4 py-3 font-medium text-slate-900">{{ formatCurrency(fd.principal_inr, 'INR') }}</td>
              <td class="px-4 py-3 text-slate-700">{{ fd.interest_rate_percent }}%</td>
              <td class="px-4 py-3 text-slate-500 whitespace-nowrap">{{ fd.start_date }}</td>
              <td class="px-4 py-3 text-slate-500 whitespace-nowrap">{{ fd.maturity_date }}</td>
              <td class="px-4 py-3 text-slate-700">{{ formatCurrency(fd.currentValue, 'INR') }}</td>
              <td class="px-4 py-3 text-emerald-600 font-medium">{{ formatCurrency(fd.interestEarned, 'INR') }}</td>
              <td class="px-4 py-3 font-medium text-slate-900">{{ formatCurrency(fd.maturityValue, 'INR') }}</td>
              <td class="px-4 py-3 whitespace-nowrap">
                <span
                  class="inline-block rounded-full px-2 py-0.5 text-xs font-medium"
                  :class="fd.daysToMaturity <= 30 ? 'bg-amber-100 text-amber-700' : 'bg-slate-100 text-slate-600'"
                >{{ fd.daysToMaturity }} days</span>
              </td>
              <td class="px-4 py-3 whitespace-nowrap">
                <button class="mr-3 text-sm font-medium text-blue-600 hover:text-blue-800" @click="openEdit(fd)">Edit</button>
                <button class="text-sm font-medium text-rose-500 hover:text-rose-700" @click="deleteFd(fd.id)">Delete</button>
              </td>
            </tr>
          </tbody>
        </table>
      </section>

      <!-- Modal -->
      <ModalForm :open="showModal" :title="form.id ? 'Edit Fixed Deposit' : 'Add Fixed Deposit'" @close="closeModal">
        <form class="space-y-4" @submit.prevent="save">
          <div>
            <label class="mb-1 block text-sm font-medium text-slate-700">FD Number <span class="text-slate-400">(optional)</span></label>
            <input
              v-model="form.fd_number"
              type="text"
              class="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm transition focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 focus:outline-none"
              placeholder="e.g. FD-2024-001"
            />
          </div>

          <div class="grid gap-4 sm:grid-cols-2">
            <div>
              <label class="mb-1 block text-sm font-medium text-slate-700">Principal Amount (INR)</label>
              <input
                v-model.number="form.principal_inr"
                type="number"
                min="0"
                step="0.01"
                required
                class="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm transition focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 focus:outline-none"
                placeholder="e.g. 500000"
              />
            </div>
            <div>
              <label class="mb-1 block text-sm font-medium text-slate-700">Interest Rate (%)</label>
              <input
                v-model.number="form.interest_rate_percent"
                type="number"
                min="0"
                step="0.01"
                required
                class="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm transition focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 focus:outline-none"
                placeholder="e.g. 7.25"
              />
            </div>
          </div>

          <div>
            <label class="mb-1 block text-sm font-medium text-slate-700">Compounding Frequency</label>
            <select
              v-model="form.compounding_frequency"
              class="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm transition focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 focus:outline-none"
            >
              <option value="monthly">Monthly</option>
              <option value="quarterly">Quarterly</option>
              <option value="annually">Annually</option>
            </select>
          </div>

          <div class="grid gap-4 sm:grid-cols-2">
            <div>
              <label class="mb-1 block text-sm font-medium text-slate-700">Start Date</label>
              <input
                v-model="form.start_date"
                type="date"
                required
                class="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm transition focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 focus:outline-none"
              />
            </div>
            <div>
              <label class="mb-1 block text-sm font-medium text-slate-700">Maturity Date</label>
              <input
                v-model="form.maturity_date"
                type="date"
                required
                class="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm transition focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label class="mb-1 block text-sm font-medium text-slate-700">Notes <span class="text-slate-400">(optional)</span></label>
            <input
              v-model="form.notes"
              type="text"
              class="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm transition focus:border-slate-400 focus:ring-2 focus:ring-slate-400/20 focus:outline-none"
              placeholder="e.g. SBI FD, auto-renew"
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
              class="rounded-lg bg-emerald-600 px-5 py-2.5 text-sm font-medium text-white shadow-sm transition hover:bg-emerald-700"
            >
              {{ form.id ? 'Update' : 'Add FD' }}
            </button>
          </div>
        </form>
      </ModalForm>
    </section>
  </main>
</template>
