<script lang="ts">
import {
  CategoryScale,
  Chart as ChartJS,
  Filler,
  Legend,
  LineElement,
  LinearScale,
  PointElement,
  Tooltip,
} from 'chart.js';
import { Line } from 'vue-chartjs';
import { defineComponent } from 'vue';
import api from '../api';
import { useMarketStore } from '../store/marketStore';

ChartJS.register(LineElement, PointElement, LinearScale, CategoryScale, Filler, Tooltip, Legend);

const LS_KEY = 'fd-currency-risk-overrides';
const NRO_TDS_RATE = 0.10;

interface FxHistoryResponse {
  from: string;
  to: string;
  dates: string[];
  rates: number[];
}

interface FdFromApi {
  id: number;
  fd_number: string | null;
  principal_inr: number;
  interest_rate_percent: number;
  compounding_frequency: string;
  start_date: string;
  maturity_date: string;
  notes: string | null;
  currentValue: number;
  interestEarned: number;
  daysToMaturity: number;
  maturityValue: number;
}

interface TabOverride {
  currentRate: number;
  fees: number;
  hkdRate: number;
}

function parseFdType(fdNumber: string | null): 'NRE' | 'NRO' {
  if (!fdNumber) return 'NRE';
  return fdNumber.toUpperCase().startsWith('NRO') ? 'NRO' : 'NRE';
}

function compoundingToN(freq: string): number {
  const m: Record<string, number> = { monthly: 12, quarterly: 4, annually: 1 };
  return m[freq] ?? 4;
}

function calcTenureYears(start: string, end: string): number {
  return (new Date(end).getTime() - new Date(start).getTime()) / (365.25 * 24 * 60 * 60 * 1000);
}

function calcMaturityINR(P: number, r: number, t: number, n: number): number {
  return P * Math.pow(1 + r / 100 / n, n * t);
}

function fmtNum(v: number, decimals = 2): string {
  return v.toLocaleString('en-US', { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
}

function fmtINR(v: number): string {
  return '₹' + v.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function fmtHKD(v: number): string {
  return 'HK$' + fmtNum(v);
}

export default defineComponent({
  name: 'FdCurrencyRiskPage',
  components: { Line },
  data() {
    return {
      fds: [] as FdFromApi[],
      activeTabIdx: 0,
      tabOverrides: {} as Record<string, TabOverride>,
      fxHistory: null as FxHistoryResponse | null,
      fxLoading: false,
      showResults: false,
      recalculating: false,
    };
  },
  computed: {
    marketStore() {
      return useMarketStore();
    },
    liveHkdInr(): number {
      const fx = this.marketStore.fx;
      if (!fx || !fx.HKD || !fx.INR) return 0;
      return fx.INR / fx.HKD;
    },

    activeFd(): FdFromApi | null {
      return this.fds[this.activeTabIdx] ?? null;
    },
    activeFdKey(): string {
      return String(this.activeFd?.id ?? 0);
    },
    activeOverride(): TabOverride {
      return this.tabOverrides[this.activeFdKey] ?? { currentRate: 0, fees: 0, hkdRate: 3.5 };
    },
    fdType(): 'NRE' | 'NRO' {
      return parseFdType(this.activeFd?.fd_number ?? null);
    },
    isNRO(): boolean {
      return this.fdType === 'NRO';
    },
    tdsRate(): number {
      return this.isNRO ? NRO_TDS_RATE : 0;
    },

    principal(): number {
      return this.activeFd?.principal_inr ?? 0;
    },
    rate(): number {
      return this.activeFd?.interest_rate_percent ?? 0;
    },
    compounding(): number {
      return compoundingToN(this.activeFd?.compounding_frequency ?? 'quarterly');
    },
    tenureYears(): number {
      if (!this.activeFd) return 0;
      return Math.round(calcTenureYears(this.activeFd.start_date, this.activeFd.maturity_date) * 100) / 100;
    },
    fdStartDate(): string {
      return this.activeFd?.start_date ?? '';
    },
    maturityDateStr(): string {
      return this.activeFd?.maturity_date ?? '';
    },
    currentRate(): number {
      return this.activeOverride.currentRate;
    },
    fees(): number {
      return this.activeOverride.fees;
    },
    hkdRate(): number {
      return this.activeOverride.hkdRate ?? 3.5;
    },

    maturityINR(): number {
      return calcMaturityINR(this.principal, this.rate, this.tenureYears, this.compounding);
    },
    interestEarnedINR(): number {
      return this.maturityINR - this.principal;
    },
    tdsAmount(): number {
      return this.interestEarnedINR * this.tdsRate;
    },
    netMaturityINR(): number {
      return this.maturityINR - this.tdsAmount;
    },
    maturityHKD(): number {
      if (!this.currentRate) return 0;
      return this.netMaturityINR / this.currentRate - this.fees;
    },
    principalHKD(): number {
      if (!this.currentRate) return 0;
      return this.principal / this.currentRate;
    },
    hkdAlternativeHKD(): number {
      return this.principalHKD * Math.pow(1 + this.hkdRate / 100, this.tenureYears);
    },
    hkdAlternativeGain(): number {
      return this.hkdAlternativeHKD - this.principalHKD;
    },
    excessVsHKD(): number {
      return this.maturityHKD - this.hkdAlternativeHKD;
    },
    breakEvenPct(): number {
      if (!this.currentRate || !this.principal) return 0;
      const target = this.hkdAlternativeHKD + this.fees;
      if (target <= 0) return 0;
      const breakEvenRate = this.netMaturityINR / target;
      return ((breakEvenRate - this.currentRate) / this.currentRate) * 100;
    },

    depreciation1M(): number | null {
      return this.calcDepreciationForMonths(1);
    },
    depreciation3M(): number | null {
      return this.calcDepreciationForMonths(3);
    },
    depreciation12M(): number | null {
      return this.calcDepreciationForMonths(12);
    },
    depreciationSinceStart(): number | null {
      if (!this.fxHistory || !this.fdStartDate) return null;
      return this.calcDepreciationFromDate(this.fdStartDate);
    },

    statusChip(): { label: string; color: string } {
      const dep12 = this.depreciation12M;
      const be = this.breakEvenPct;
      if (dep12 == null || be === 0) return { label: 'N/A', color: 'slate' };
      if (dep12 < 0) return { label: 'Safe', color: 'emerald' };
      if (dep12 < be / 2) return { label: 'Safe', color: 'emerald' };
      if (dep12 < be) return { label: 'Caution', color: 'amber' };
      return { label: 'Risk', color: 'red' };
    },

    showAlert(): boolean {
      if (!this.showResults) return false;
      const dep12 = this.depreciation12M;
      if (dep12 == null) return false;
      return dep12 >= this.rate;
    },

    scenarios() {
      const rate = this.currentRate;
      if (!rate || !this.principal) return [];
      const hkdAlt = this.hkdAlternativeHKD;
      const bePct = this.breakEvenPct;

      const raw: { label: string; depPct: number; isBreakEven: boolean; isCurrent?: boolean }[] = [
        { label: 'INR flat (0%)', depPct: 0, isBreakEven: false },
        { label: 'INR down 5%', depPct: 5, isBreakEven: false },
        { label: 'INR down 10%', depPct: 10, isBreakEven: false },
      ];

      const actualDep = this.depreciationSinceStart;
      if (actualDep != null) {
        const tooCloseToExisting = raw.some(s => Math.abs(s.depPct - actualDep) < 0.5);
        if (!tooCloseToExisting) {
          raw.push({
            label: `Current (${actualDep >= 0 ? '+' : ''}${fmtNum(actualDep)}%)`,
            depPct: actualDep,
            isBreakEven: false,
            isCurrent: true,
          });
        }
      }

      if (bePct > 0.5) {
        const tooClose = raw.some(s => Math.abs(s.depPct - bePct) < 0.5);
        if (!tooClose) {
          raw.push({
            label: `INR down ${fmtNum(bePct)}% (break-even)`,
            depPct: bePct,
            isBreakEven: true,
          });
        }
      }

      raw.sort((a, b) => a.depPct - b.depPct);

      return raw.map(s => {
        const futureRate = rate * (1 + s.depPct / 100);
        const matHKD = this.netMaturityINR / futureRate - this.fees;
        const excessHKD = matHKD - hkdAlt;
        const excessPct = hkdAlt > 0 ? (excessHKD / hkdAlt) * 100 : 0;
        let status: 'green' | 'amber' | 'red' = 'green';
        if (excessHKD < 0) status = 'red';
        else if (excessPct < 1) status = 'amber';
        return {
          label: s.label,
          depPct: s.depPct,
          isBreakEven: s.isBreakEven,
          isCurrent: s.isCurrent ?? false,
          maturityINR: this.netMaturityINR,
          futureRate,
          maturityHKD: matHKD,
          hkdAlt,
          excessHKD,
          excessPct,
          status,
        };
      });
    },

    chartData() {
      if (!this.fxHistory || this.fxHistory.dates.length === 0) {
        return { labels: [], datasets: [] };
      }

      const labels = this.fxHistory.dates.map((d) => {
        const dt = new Date(d + 'T00:00:00');
        return dt.toLocaleDateString('en-US', { month: 'short', year: '2-digit' });
      });

      const fdStart = this.fdStartDate;
      const today = new Date().toISOString().slice(0, 10);
      const maturity = this.maturityDateStr;

      const findClosest = (target: string) => {
        let best = 0;
        let bestDiff = Infinity;
        for (let i = 0; i < this.fxHistory!.dates.length; i++) {
          const diff = Math.abs(new Date(this.fxHistory!.dates[i]).getTime() - new Date(target).getTime());
          if (diff < bestDiff) { bestDiff = diff; best = i; }
        }
        return best;
      };

      const startIdx = findClosest(fdStart);
      const todayIdx = findClosest(today);
      const matIdx = findClosest(maturity);

      const markerData: (number | null)[] = new Array(this.fxHistory.dates.length).fill(null);
      markerData[startIdx] = this.fxHistory.rates[startIdx];
      markerData[todayIdx] = this.fxHistory.rates[todayIdx];
      if (matIdx < this.fxHistory.dates.length) {
        markerData[matIdx] = this.fxHistory.rates[matIdx];
      }

      return {
        labels,
        datasets: [
          {
            label: 'HKD/INR',
            data: this.fxHistory.rates,
            borderColor: '#6366f1',
            backgroundColor: 'rgba(99, 102, 241, 0.08)',
            borderWidth: 2,
            fill: true,
            tension: 0.3,
            pointRadius: 0,
            pointHitRadius: 8,
          },
          {
            label: 'Key Dates',
            data: markerData,
            borderColor: 'transparent',
            backgroundColor: '#0f172a',
            pointRadius: 6,
            pointStyle: 'circle' as const,
            pointBorderColor: '#fff',
            pointBorderWidth: 2,
            showLine: false,
          },
        ],
      };
    },

    chartOptions() {
      return {
        responsive: true,
        maintainAspectRatio: false,
        interaction: { mode: 'index' as const, intersect: false },
        plugins: {
          legend: { display: false },
          tooltip: {
            callbacks: {
              title: (items: { dataIndex: number }[]) => {
                if (!this.fxHistory || !items[0]) return '';
                return this.fxHistory.dates[items[0].dataIndex];
              },
              label: (ctx: { dataset: { label?: string }; parsed: { y: number | null } }) => {
                if (ctx.parsed.y == null) return '';
                return `${ctx.dataset.label}: ${ctx.parsed.y.toFixed(4)} INR/HKD`;
              },
            },
            filter: (item: { parsed: { y: number | null } }) => item.parsed.y != null,
          },
        },
        scales: {
          x: {
            grid: { display: false },
            ticks: { maxRotation: 0, maxTicksLimit: 8, font: { size: 11 }, color: '#94a3b8' },
          },
          y: {
            grid: { color: 'rgba(148, 163, 184, 0.1)' },
            ticks: {
              callback: (val: number | string) => Number(val).toFixed(2),
              font: { size: 11 },
              color: '#94a3b8',
            },
          },
        },
      };
    },
  },

  async mounted() {
    await Promise.all([
      this.marketStore.refresh(),
      this.fetchFds(),
      this.fetchFxHistory(),
    ]);
    this.initOverrides();
    this.showResults = true;
  },

  methods: {
    parseFdType,
    fmtNum,
    fmtINR,
    fmtHKD,

    async fetchFds(): Promise<void> {
      try {
        const { data } = await api.get<FdFromApi[]>('/fd');
        this.fds = data;
      } catch {
        this.fds = [];
      }
    },

    initOverrides(): void {
      const saved = this.loadSavedOverrides();
      const liveRate = this.liveHkdInr > 0
        ? Math.round(this.liveHkdInr * 10000) / 10000
        : 0;
      for (const fd of this.fds) {
        const key = String(fd.id);
        if (!this.tabOverrides[key]) {
          const s = saved[key];
          this.tabOverrides[key] = s
            ? { currentRate: s.currentRate, fees: s.fees, hkdRate: s.hkdRate ?? 3.5 }
            : { currentRate: liveRate, fees: 0, hkdRate: 3.5 };
        }
      }
    },

    switchTab(idx: number): void {
      this.activeTabIdx = idx;
    },

    onRateInput(e: Event): void {
      const val = parseFloat((e.target as HTMLInputElement).value) || 0;
      this.setOverrideField('currentRate', val);
    },

    onFeesInput(e: Event): void {
      const val = parseFloat((e.target as HTMLInputElement).value) || 0;
      this.setOverrideField('fees', val);
    },

    onHkdRateInput(e: Event): void {
      const val = parseFloat((e.target as HTMLInputElement).value) || 0;
      this.setOverrideField('hkdRate', val);
    },

    setOverrideField(field: 'currentRate' | 'fees' | 'hkdRate', val: number): void {
      const key = this.activeFdKey;
      if (!key || key === '0') return;
      const existing = this.tabOverrides[key] ?? { currentRate: 0, fees: 0, hkdRate: 3.5 };
      this.tabOverrides[key] = { ...existing, [field]: val };
      this.saveOverrides();
    },

    calcDepreciationForMonths(months: number): number | null {
      if (!this.fxHistory || this.fxHistory.dates.length === 0) return null;
      const latest = this.fxHistory.rates[this.fxHistory.rates.length - 1];
      const target = new Date();
      target.setMonth(target.getMonth() - months);
      let closestIdx = 0;
      let closestDiff = Infinity;
      for (let i = 0; i < this.fxHistory.dates.length; i++) {
        const diff = Math.abs(new Date(this.fxHistory.dates[i]).getTime() - target.getTime());
        if (diff < closestDiff) { closestDiff = diff; closestIdx = i; }
      }
      const older = this.fxHistory.rates[closestIdx];
      if (!older) return null;
      return ((latest - older) / older) * 100;
    },

    calcDepreciationFromDate(dateStr: string): number | null {
      if (!this.fxHistory || this.fxHistory.dates.length === 0) return null;
      const latest = this.fxHistory.rates[this.fxHistory.rates.length - 1];
      const target = new Date(dateStr);
      let closestIdx = 0;
      let closestDiff = Infinity;
      for (let i = 0; i < this.fxHistory.dates.length; i++) {
        const diff = Math.abs(new Date(this.fxHistory.dates[i]).getTime() - target.getTime());
        if (diff < closestDiff) { closestDiff = diff; closestIdx = i; }
      }
      const older = this.fxHistory.rates[closestIdx];
      if (!older) return null;
      return ((latest - older) / older) * 100;
    },

    async fetchFxHistory(): Promise<void> {
      this.fxLoading = true;
      try {
        const { data } = await api.get<FxHistoryResponse>('/market/fx/history?from=HKD&to=INR&months=24');
        this.fxHistory = data;
      } catch {
        this.fxHistory = null;
      } finally {
        this.fxLoading = false;
      }
    },

    async recalculate(): Promise<void> {
      this.recalculating = true;
      try {
        await this.marketStore.refresh();
        const liveRate = this.liveHkdInr > 0
          ? Math.round(this.liveHkdInr * 10000) / 10000
          : 0;
        if (liveRate > 0) {
          const key = this.activeFdKey;
          if (key && key !== '0') {
            const existing = this.tabOverrides[key] ?? { currentRate: 0, fees: 0, hkdRate: 3.5 };
            this.tabOverrides[key] = { ...existing, currentRate: liveRate };
          }
        }
        await this.fetchFxHistory();
        this.showResults = true;
        this.saveOverrides();
      } finally {
        this.recalculating = false;
      }
    },

    saveOverrides(): void {
      localStorage.setItem(LS_KEY, JSON.stringify(this.tabOverrides));
    },

    loadSavedOverrides(): Record<string, TabOverride> {
      const raw = localStorage.getItem(LS_KEY);
      if (raw) {
        try { return JSON.parse(raw); } catch { /* ignore */ }
      }
      return {};
    },

    statusBg(s: 'green' | 'amber' | 'red'): string {
      if (s === 'green') return 'bg-emerald-50 text-emerald-700';
      if (s === 'amber') return 'bg-amber-50 text-amber-700';
      return 'bg-red-50 text-red-700';
    },

    chipClasses(color: string): string {
      if (color === 'emerald') return 'bg-emerald-100 text-emerald-800';
      if (color === 'amber') return 'bg-amber-100 text-amber-800';
      if (color === 'red') return 'bg-red-100 text-red-800';
      return 'bg-slate-100 text-slate-600';
    },
  },
});
</script>

<template>
  <main class="min-h-screen bg-slate-50 px-4 py-6">
    <section class="mx-auto max-w-6xl space-y-5">
      <!-- Header -->
      <header class="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 class="text-2xl font-bold text-slate-900">FD Currency Risk Dashboard</h1>
          <p class="text-sm text-slate-500">
            <template v-if="activeFd">{{ fdType }} Fixed Deposit</template>
            <template v-else>Fixed Deposit</template>
            &middot; HKD &rarr; INR exposure analysis
          </p>
        </div>
        <router-link
          class="rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 shadow-sm transition hover:bg-slate-50"
          to="/fd"
        >
          Back to FDs
        </router-link>
      </header>

      <!-- Tab Bar -->
      <div v-if="fds.length > 1" class="flex gap-1 rounded-xl bg-slate-100 p-1">
        <button
          v-for="(fd, idx) in fds"
          :key="fd.id"
          class="flex items-center gap-2 rounded-lg px-4 py-2.5 text-sm font-medium transition"
          :class="idx === activeTabIdx
            ? 'bg-white text-slate-900 shadow-sm'
            : 'text-slate-500 hover:text-slate-700'"
          @click="switchTab(idx)"
        >
          <span class="truncate max-w-[160px]">{{ fd.fd_number || `FD #${fd.id}` }}</span>
          <span
            class="shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold uppercase"
            :class="parseFdType(fd.fd_number) === 'NRE'
              ? 'bg-indigo-100 text-indigo-700'
              : 'bg-amber-100 text-amber-700'"
          >
            {{ parseFdType(fd.fd_number) }}
          </span>
        </button>
      </div>

      <!-- Empty state -->
      <div v-if="fds.length === 0 && showResults" class="rounded-xl border border-slate-200 bg-white p-12 text-center">
        <p class="text-slate-500">No fixed deposits found. Add FDs from the Fixed Deposits page first.</p>
        <router-link class="mt-3 inline-block text-sm font-medium text-indigo-600 hover:text-indigo-800" to="/fd">
          Go to Fixed Deposits
        </router-link>
      </div>

      <!-- Alert Banner -->
      <div
        v-if="showResults && showAlert && activeFd"
        class="rounded-xl border border-red-200 bg-red-50 px-5 py-3 text-sm font-medium text-red-800"
      >
        Warning: INR has depreciated {{ fmtNum(depreciation12M ?? 0) }}% against HKD over the past 12 months, which exceeds your FD interest rate of {{ fmtNum(rate) }}%.
        <template v-if="isNRO"> After 10% TDS, the effective return is even lower.</template>
        Currency loss may outweigh interest income.
      </div>

      <!-- FD Info & Inputs -->
      <article v-if="activeFd" class="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <div class="mb-4 flex flex-wrap items-center gap-3">
          <h2 class="text-base font-semibold text-slate-900">
            {{ activeFd.fd_number || `FD #${activeFd.id}` }}
          </h2>
          <span
            class="rounded-full px-2.5 py-0.5 text-xs font-bold uppercase"
            :class="fdType === 'NRE'
              ? 'bg-indigo-100 text-indigo-700'
              : 'bg-amber-100 text-amber-700'"
          >
            {{ fdType }}
          </span>
          <span v-if="activeFd.notes" class="text-xs text-slate-400">{{ activeFd.notes }}</span>
          <span class="ml-auto text-xs text-slate-400">{{ activeFd.daysToMaturity }} days to maturity</span>
        </div>

        <!-- Read-only FD params -->
        <div class="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <p class="mb-0.5 text-xs font-medium text-slate-400">Principal (INR)</p>
            <p class="text-sm font-semibold text-slate-900">{{ fmtINR(principal) }}</p>
          </div>
          <div>
            <p class="mb-0.5 text-xs font-medium text-slate-400">Interest Rate</p>
            <p class="text-sm font-semibold text-slate-900">{{ fmtNum(rate) }}% p.a.</p>
          </div>
          <div>
            <p class="mb-0.5 text-xs font-medium text-slate-400">Tenure</p>
            <p class="text-sm font-semibold text-slate-900">
              {{ fmtNum(tenureYears, 1) }} years ({{ activeFd.compounding_frequency }})
            </p>
          </div>
          <div>
            <p class="mb-0.5 text-xs font-medium text-slate-400">Period</p>
            <p class="text-sm font-semibold text-slate-900">{{ fdStartDate }} &rarr; {{ maturityDateStr }}</p>
          </div>
        </div>

        <!-- NRO TDS notice -->
        <div
          v-if="isNRO && showResults"
          class="mt-4 rounded-lg border border-amber-100 bg-amber-50 px-4 py-3 text-sm text-amber-800"
        >
          <strong>NRO Account:</strong> 10% TDS applies on interest income under India-HK DTAA.
          TDS: {{ fmtINR(tdsAmount) }} on {{ fmtINR(interestEarnedINR) }} interest.
          Net maturity after tax: <strong>{{ fmtINR(netMaturityINR) }}</strong>.
        </div>

        <!-- Editable inputs -->
        <div class="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <label class="mb-1 block text-xs font-medium text-slate-500">Current HKD/INR Rate</label>
            <input
              :value="currentRate"
              type="number"
              min="0"
              step="0.0001"
              class="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 focus:outline-none"
              @input="onRateInput($event)"
            />
          </div>
          <div>
            <label class="mb-1 block text-xs font-medium text-slate-500">HKD Savings Rate (% p.a.)</label>
            <input
              :value="hkdRate"
              type="number"
              min="0"
              step="0.1"
              placeholder="3.5"
              class="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 focus:outline-none"
              @input="onHkdRateInput($event)"
            />
            <p class="mt-0.5 text-[10px] text-slate-400">HKD time deposit / savings rate</p>
          </div>
          <div>
            <label class="mb-1 block text-xs font-medium text-slate-500">Fees (HKD, optional)</label>
            <input
              :value="fees"
              type="number"
              min="0"
              step="1"
              class="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 focus:outline-none"
              @input="onFeesInput($event)"
            />
          </div>
          <div class="flex items-end">
            <button
              class="w-full rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white shadow-sm transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-60"
              :disabled="recalculating"
              @click="recalculate"
            >
              <span v-if="recalculating" class="flex items-center justify-center gap-2">
                <svg class="h-4 w-4 animate-spin" viewBox="0 0 24 24" fill="none">
                  <circle cx="12" cy="12" r="10" stroke="currentColor" stroke-width="3" class="opacity-25" />
                  <path d="M4 12a8 8 0 018-8" stroke="currentColor" stroke-width="3" stroke-linecap="round" class="opacity-75" />
                </svg>
                Updating…
              </span>
              <span v-else>Recalculate</span>
            </button>
          </div>
        </div>
      </article>

      <!-- Summary Cards -->
      <section v-if="showResults && activeFd" class="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <article class="rounded-xl border border-slate-200 bg-white p-4">
          <p class="text-xs font-medium uppercase tracking-wide text-slate-400">HKD/INR Rate</p>
          <p class="mt-1 text-lg font-bold text-slate-900">{{ fmtNum(currentRate, 4) }}</p>
          <p class="text-xs text-slate-400">
            12M move:
            <span :class="(depreciation12M ?? 0) > 0 ? 'text-red-600' : 'text-emerald-600'">
              {{ depreciation12M != null ? ((depreciation12M > 0 ? '+' : '') + fmtNum(depreciation12M) + '%') : 'N/A' }}
            </span>
          </p>
        </article>
        <article class="rounded-xl border border-slate-200 bg-white p-4">
          <p class="text-xs font-medium uppercase tracking-wide text-slate-400">
            {{ isNRO ? 'Net Maturity (INR)' : 'Maturity (INR)' }}
          </p>
          <p class="mt-1 text-lg font-bold text-slate-900">{{ fmtINR(netMaturityINR) }}</p>
          <p v-if="isNRO" class="text-xs text-amber-600">
            {{ fmtINR(maturityINR) }} gross &minus; {{ fmtINR(tdsAmount) }} TDS
          </p>
          <p v-else class="text-xs text-emerald-600">+{{ fmtINR(interestEarnedINR) }} interest</p>
        </article>
        <article class="rounded-xl border border-slate-200 bg-white p-4">
          <p class="text-xs font-medium uppercase tracking-wide text-slate-400">India FD (HKD)</p>
          <p class="mt-1 text-lg font-bold text-slate-900">{{ fmtHKD(maturityHKD) }}</p>
          <p
            class="text-xs"
            :class="excessVsHKD >= 0 ? 'text-emerald-600' : 'text-red-600'"
          >
            {{ excessVsHKD >= 0 ? '+' : '' }}{{ fmtHKD(excessVsHKD) }} vs HKD savings
          </p>
        </article>
        <article class="rounded-xl border border-slate-200 bg-white p-4">
          <p class="text-xs font-medium uppercase tracking-wide text-slate-400">HKD Savings Alt.</p>
          <p class="mt-1 text-lg font-bold text-blue-600">{{ fmtHKD(hkdAlternativeHKD) }}</p>
          <p class="text-xs text-slate-400">
            @ {{ fmtNum(hkdRate, 1) }}% p.a. &middot; +{{ fmtHKD(hkdAlternativeGain) }}
          </p>
        </article>
      </section>

      <section v-if="showResults && activeFd" class="grid gap-3 sm:grid-cols-3">
        <article class="rounded-xl border border-slate-200 bg-white p-4">
          <p class="text-xs font-medium uppercase tracking-wide text-slate-400">Break-even INR Dep.</p>
          <p class="mt-1 text-lg font-bold text-indigo-600">{{ fmtNum(breakEvenPct) }}%</p>
          <p class="text-xs text-slate-400">INR can weaken this much before HKD savings wins</p>
        </article>
        <article class="rounded-xl border border-slate-200 bg-white p-4">
          <p class="text-xs font-medium uppercase tracking-wide text-slate-400">Status</p>
          <span
            class="mt-1 inline-block rounded-full px-3 py-1 text-sm font-semibold"
            :class="chipClasses(statusChip.color)"
          >
            {{ statusChip.label }}
          </span>
        </article>
        <article class="rounded-xl border border-slate-200 bg-white p-4">
          <p class="text-xs font-medium uppercase tracking-wide text-slate-400">INR Depreciation</p>
          <p class="text-xs text-slate-500 mt-1">
            1M: {{ depreciation1M != null ? fmtNum(depreciation1M) + '%' : '-' }}
            &middot; 3M: {{ depreciation3M != null ? fmtNum(depreciation3M) + '%' : '-' }}
            &middot; 12M: {{ depreciation12M != null ? fmtNum(depreciation12M) + '%' : '-' }}
            <template v-if="depreciationSinceStart != null">
              &middot; Since start: {{ fmtNum(depreciationSinceStart) }}%
            </template>
          </p>
        </article>
      </section>

      <!-- Chart -->
      <article v-if="activeFd" class="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <div class="mb-4 flex items-center justify-between">
          <h2 class="text-base font-semibold text-slate-900">HKD/INR Exchange Rate (24 months)</h2>
          <div class="flex items-center gap-3 text-xs text-slate-400">
            <span class="flex items-center gap-1">
              <span class="inline-block h-2.5 w-2.5 rounded-full bg-slate-900"></span> Key dates
            </span>
          </div>
        </div>
        <div class="relative" style="height: 300px">
          <p v-if="fxLoading" class="absolute inset-0 flex items-center justify-center text-sm text-slate-400">
            Loading FX data...
          </p>
          <Line
            v-else-if="fxHistory && fxHistory.dates.length > 0"
            :data="chartData"
            :options="chartOptions"
          />
          <p v-else class="absolute inset-0 flex items-center justify-center text-sm text-slate-400">
            No FX data available
          </p>
        </div>
        <div v-if="fxHistory" class="mt-3 flex flex-wrap gap-4 text-xs text-slate-500">
          <span>FD Start: <strong class="text-slate-700">{{ fdStartDate }}</strong></span>
          <span>Today: <strong class="text-slate-700">{{ new Date().toISOString().slice(0, 10) }}</strong></span>
          <span>Maturity: <strong class="text-slate-700">{{ maturityDateStr }}</strong></span>
        </div>
      </article>

      <!-- Break-even Panel -->
      <article v-if="showResults && activeFd" class="rounded-xl border border-indigo-100 bg-indigo-50/50 p-5">
        <h2 class="mb-3 text-base font-semibold text-slate-900">Break-even Analysis: India FD vs HKD Savings</h2>
        <div class="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <p class="text-xs font-medium text-slate-500">India FD Maturity (HKD)</p>
            <p class="text-lg font-bold text-slate-900">{{ fmtHKD(maturityHKD) }}</p>
          </div>
          <div>
            <p class="text-xs font-medium text-slate-500">HKD Savings Alternative</p>
            <p class="text-lg font-bold text-blue-600">{{ fmtHKD(hkdAlternativeHKD) }}</p>
            <p class="text-[10px] text-slate-400">{{ fmtHKD(principalHKD) }} @ {{ fmtNum(hkdRate, 1) }}% for {{ fmtNum(tenureYears, 1) }}yr</p>
          </div>
          <div>
            <p class="text-xs font-medium text-slate-500">Excess vs HKD Savings</p>
            <p class="text-lg font-bold" :class="excessVsHKD >= 0 ? 'text-emerald-600' : 'text-red-600'">
              {{ excessVsHKD >= 0 ? '+' : '' }}{{ fmtHKD(excessVsHKD) }}
            </p>
          </div>
          <div>
            <p class="text-xs font-medium text-slate-500">Break-even INR Depreciation</p>
            <p class="text-lg font-bold text-indigo-600">{{ fmtNum(breakEvenPct) }}%</p>
          </div>
        </div>
        <div class="mt-4 space-y-2 rounded-lg bg-white p-4 text-sm text-slate-700">
          <p v-if="isNRO">
            <strong class="text-amber-700">NRO Account:</strong>
            After 10% TDS on interest ({{ fmtINR(tdsAmount) }}), your net maturity is {{ fmtINR(netMaturityINR) }}.
          </p>
          <p>
            Your India FD yields {{ fmtHKD(maturityHKD) }} in HKD terms. A HKD time deposit at
            <strong>{{ fmtNum(hkdRate, 1) }}% p.a.</strong> would yield {{ fmtHKD(hkdAlternativeHKD) }}.
          </p>
          <p>
            If INR weakens by
            <strong class="text-emerald-700">less than {{ fmtNum(breakEvenPct) }}%</strong>
            against HKD, the India FD still beats HKD savings.
          </p>
          <p>
            If INR weakens by
            <strong class="text-red-700">more than {{ fmtNum(breakEvenPct) }}%</strong>,
            you would have been better off keeping HKD in a time deposit{{ isNRO ? ' (after accounting for TDS)' : '' }}.
          </p>
        </div>
      </article>

      <!-- Scenario Table -->
      <article v-if="showResults && scenarios.length > 0" class="rounded-xl border border-slate-200 bg-white shadow-sm">
        <div class="p-5 pb-0">
          <h2 class="text-base font-semibold text-slate-900">Scenario Analysis</h2>
          <p class="text-sm text-slate-500">
            India FD vs HKD savings ({{ fmtNum(hkdRate, 1) }}% p.a.) under different INR depreciation levels
            <span v-if="isNRO" class="text-amber-600">&middot; Amounts net of 10% TDS</span>
          </p>
        </div>
        <div class="overflow-x-auto p-5 pt-3">
          <table class="w-full text-sm">
            <thead class="border-b border-slate-100 text-left">
              <tr>
                <th class="whitespace-nowrap px-3 py-2.5 font-medium text-slate-500">Scenario</th>
                <th class="whitespace-nowrap px-3 py-2.5 font-medium text-slate-500">HKD/INR</th>
                <th class="whitespace-nowrap px-3 py-2.5 font-medium text-slate-500">FD Maturity (HKD)</th>
                <th class="whitespace-nowrap px-3 py-2.5 font-medium text-slate-500">HKD Savings</th>
                <th class="whitespace-nowrap px-3 py-2.5 font-medium text-slate-500">Excess vs HKD</th>
                <th class="whitespace-nowrap px-3 py-2.5 font-medium text-slate-500">Excess %</th>
                <th class="whitespace-nowrap px-3 py-2.5 font-medium text-slate-500">Verdict</th>
              </tr>
            </thead>
            <tbody>
              <tr
                v-for="s in scenarios"
                :key="s.label"
                class="border-t transition"
                :class="s.isCurrent
                  ? 'border-emerald-200 bg-emerald-50/60'
                  : s.isBreakEven
                    ? 'border-indigo-200 bg-indigo-50/60'
                    : 'border-slate-50 hover:bg-slate-50/50'"
              >
                <td
                  class="whitespace-nowrap px-3 py-3 font-medium"
                  :class="s.isCurrent ? 'text-emerald-700' : s.isBreakEven ? 'text-indigo-700' : 'text-slate-900'"
                >
                  {{ s.label }}
                </td>
                <td class="px-3 py-3 text-slate-700">{{ fmtNum(s.futureRate, 4) }}</td>
                <td class="px-3 py-3 font-medium text-slate-900">{{ fmtHKD(s.maturityHKD) }}</td>
                <td class="px-3 py-3 text-blue-600">{{ fmtHKD(s.hkdAlt) }}</td>
                <td
                  class="px-3 py-3 font-semibold"
                  :class="s.excessHKD >= 0 ? 'text-emerald-600' : 'text-red-600'"
                >
                  {{ s.excessHKD >= 0 ? '+' : '' }}{{ fmtHKD(s.excessHKD) }}
                </td>
                <td
                  class="px-3 py-3 font-medium"
                  :class="s.excessPct >= 0 ? 'text-emerald-600' : 'text-red-600'"
                >
                  {{ s.excessPct >= 0 ? '+' : '' }}{{ fmtNum(s.excessPct) }}%
                </td>
                <td class="px-3 py-3">
                  <span
                    class="inline-block whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold"
                    :class="statusBg(s.status)"
                  >
                    {{ s.status === 'green' ? 'FD Wins' : s.status === 'amber' ? 'Marginal' : 'HKD Wins' }}
                  </span>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </article>
    </section>
  </main>
</template>
