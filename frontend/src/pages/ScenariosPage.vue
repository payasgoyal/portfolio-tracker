<script lang="ts">
import {
  ArcElement,
  CategoryScale,
  Chart as ChartJS,
  Filler,
  Legend,
  LineElement,
  LinearScale,
  PointElement,
  Tooltip,
} from 'chart.js';
import { Doughnut, Line } from 'vue-chartjs';
import { defineComponent } from 'vue';
import api from '../api';
import { useMarketStore } from '../store/marketStore';
import { usePortfolioStore } from '../store/portfolioStore';
import { formatCurrency } from '../utils/format';
import {
  calcCAGR,
  calcAnnualVol,
  calcMaxDrawdown,
  dailyReturns,
  pearsonCorrelation,
} from '../utils/portfolio-math';

ChartJS.register(ArcElement, Tooltip, Legend, LineElement, PointElement, LinearScale, CategoryScale, Filler);

const ASSET_KEYS = ['gold', 'stocks', 'fd', 'crypto'] as const;
type AssetKey = (typeof ASSET_KEYS)[number];

const ASSET_LABELS: Record<AssetKey, string> = { gold: 'Gold', stocks: 'Stocks', fd: 'Fixed Deposits', crypto: 'Crypto' };
const ASSET_COLORS: Record<AssetKey, string> = { gold: '#f59e0b', stocks: '#3b82f6', fd: '#10b981', crypto: '#8b5cf6' };
const RISK_FREE_RATE = 5.0;

interface HistoryResponse {
  dates: string[];
  series: Record<AssetKey | 'total', number[]>;
  benchmarks?: { sp500: number[]; btc: number[] };
}

interface AssetStats {
  cagr: number;
  vol: number;
  maxDD: number;
}

interface ComparisonCard {
  label: string;
  current: number;
  whatIf: number;
  unit: string;
  higherIsBetter: boolean;
}

interface SipRow {
  label: string;
  totalInvested: number;
  projectedValue: number;
  gain: number;
  annualReturn: number;
  color: string;
}

export default defineComponent({
  name: 'ScenariosPage',
  components: { Doughnut, Line },
  data() {
    return {
      loading: false,
      historyPeriod: '1y' as string,
      historyData: null as HistoryResponse | null,

      // Reallocation
      weights: { gold: 0, stocks: 0, fd: 0, crypto: 0 } as Record<AssetKey, number>,
      currentWeights: { gold: 0, stocks: 0, fd: 0, crypto: 0 } as Record<AssetKey, number>,

      // SIP
      sipAmount: 500,
      sipAsset: 'sp500' as string,
      sipYears: 5,
      sipCustomCAGR: 10,

      ASSET_KEYS,
      ASSET_LABELS,
      ASSET_COLORS,
    };
  },

  computed: {
    marketStore() { return useMarketStore(); },
    portfolioStore() { return usePortfolioStore(); },
    summary() { return this.portfolioStore.summary; },

    totalNetWorth(): number { return this.summary?.totalUSD ?? 0; },

    assetStats(): Record<AssetKey, AssetStats> | null {
      if (!this.historyData || this.historyData.dates.length < 5) return null;
      const d = this.historyData.dates;
      const s = this.historyData.series;
      const result = {} as Record<AssetKey, AssetStats>;
      for (const k of ASSET_KEYS) {
        result[k] = {
          cagr: calcCAGR(s[k], d),
          vol: calcAnnualVol(s[k]),
          maxDD: calcMaxDrawdown(s[k]),
        };
      }
      return result;
    },

    correlationMatrix(): number[][] | null {
      if (!this.historyData) return null;
      const s = this.historyData.series;
      const rets = ASSET_KEYS.map((k) => dailyReturns(s[k]));
      const minLen = Math.min(...rets.map((r) => r.length));
      if (minLen < 5) return null;
      const trimmed = rets.map((r) => r.slice(r.length - minLen));
      const matrix: number[][] = [];
      for (let i = 0; i < 4; i++) {
        const row: number[] = [];
        for (let j = 0; j < 4; j++) {
          row.push(i === j ? 1 : pearsonCorrelation(trimmed[i], trimmed[j]));
        }
        matrix.push(row);
      }
      return matrix;
    },

    currentPortfolioMetrics(): { expectedReturn: number; volatility: number; sharpe: number; maxDD: number } | null {
      return this.computePortfolioMetrics(this.currentWeights);
    },

    whatIfPortfolioMetrics(): { expectedReturn: number; volatility: number; sharpe: number; maxDD: number } | null {
      return this.computePortfolioMetrics(this.weights);
    },

    comparisonCards(): ComparisonCard[] {
      const c = this.currentPortfolioMetrics;
      const w = this.whatIfPortfolioMetrics;
      if (!c || !w) return [];
      return [
        { label: 'Expected Return', current: c.expectedReturn, whatIf: w.expectedReturn, unit: '%', higherIsBetter: true },
        { label: 'Volatility', current: c.volatility, whatIf: w.volatility, unit: '%', higherIsBetter: false },
        { label: 'Sharpe Ratio', current: c.sharpe, whatIf: w.sharpe, unit: '', higherIsBetter: true },
        { label: 'Est. Max Drawdown', current: c.maxDD, whatIf: w.maxDD, unit: '%', higherIsBetter: false },
      ];
    },

    whatIfDoughnutData() {
      return {
        labels: ASSET_KEYS.map((k) => ASSET_LABELS[k]),
        datasets: [{
          data: ASSET_KEYS.map((k) => this.weights[k]),
          backgroundColor: ASSET_KEYS.map((k) => ASSET_COLORS[k]),
          borderWidth: 3,
          borderColor: '#fff',
        }],
      };
    },

    currentDoughnutData() {
      return {
        labels: ASSET_KEYS.map((k) => ASSET_LABELS[k]),
        datasets: [{
          data: ASSET_KEYS.map((k) => this.currentWeights[k]),
          backgroundColor: ASSET_KEYS.map((k) => ASSET_COLORS[k]),
          borderWidth: 3,
          borderColor: '#fff',
        }],
      };
    },

    doughnutOptions() {
      return {
        responsive: true,
        maintainAspectRatio: true,
        plugins: {
          legend: { display: false },
          tooltip: {
            callbacks: {
              label: (ctx: { label?: string; parsed: number }) =>
                `${ctx.label}: ${ctx.parsed.toFixed(1)}%`,
            },
          },
        },
        cutout: '60%',
      };
    },

    // SIP projection
    sipBaseCAGR(): number {
      if (this.sipAsset === 'custom') return this.sipCustomCAGR;
      if (!this.historyData) return 10;
      const d = this.historyData.dates;
      const s = this.historyData.series;
      const b = this.historyData.benchmarks;
      switch (this.sipAsset) {
        case 'sp500': return b?.sp500 ? calcCAGR(b.sp500, d) : 10;
        case 'gold': return calcCAGR(s.gold, d);
        case 'btc': return b?.btc ? calcCAGR(b.btc, d) : 15;
        default: return 10;
      }
    },

    sipScenarios(): SipRow[] {
      const base = this.sipBaseCAGR;
      const configs = [
        { label: 'Bear Case', cagr: base - 5, color: '#ef4444' },
        { label: 'Base Case', cagr: base, color: '#3b82f6' },
        { label: 'Bull Case', cagr: base + 5, color: '#10b981' },
      ];
      const months = this.sipYears * 12;
      const totalInvested = this.sipAmount * months;

      return configs.map(({ label, cagr, color }) => {
        const monthlyRate = Math.pow(1 + cagr / 100, 1 / 12) - 1;
        let balance = 0;
        for (let m = 0; m < months; m++) {
          balance = (balance + this.sipAmount) * (1 + monthlyRate);
        }
        return {
          label,
          totalInvested,
          projectedValue: balance,
          gain: balance - totalInvested,
          annualReturn: cagr,
          color,
        };
      });
    },

    sipChartData() {
      const base = this.sipBaseCAGR;
      const months = this.sipYears * 12;
      const configs = [
        { label: 'Bear Case', cagr: base - 5, color: '#ef4444', dash: [4, 3] as number[] },
        { label: 'Base Case', cagr: base, color: '#3b82f6', dash: [] as number[] },
        { label: 'Bull Case', cagr: base + 5, color: '#10b981', dash: [4, 3] as number[] },
      ];

      const labels: string[] = [];
      const now = new Date();
      for (let m = 0; m <= months; m++) {
        const d = new Date(now.getFullYear(), now.getMonth() + m, 1);
        labels.push(d.toLocaleDateString('en-US', { month: 'short', year: m % 12 === 0 ? '2-digit' : undefined }));
      }

      const datasets = configs.map(({ label, cagr, color, dash }) => {
        const monthlyRate = Math.pow(1 + cagr / 100, 1 / 12) - 1;
        const data: number[] = [0];
        let balance = 0;
        for (let m = 0; m < months; m++) {
          balance = (balance + this.sipAmount) * (1 + monthlyRate);
          data.push(Math.round(balance));
        }
        return {
          label: `${label} (${cagr.toFixed(1)}%)`,
          data,
          borderColor: color,
          backgroundColor: color,
          borderWidth: label === 'Base Case' ? 2.5 : 1.5,
          borderDash: dash,
          tension: 0.3,
          pointRadius: 0,
          pointHitRadius: 10,
          fill: false,
        };
      });

      // Add total-invested line
      const investedData: number[] = [];
      for (let m = 0; m <= months; m++) investedData.push(this.sipAmount * m);
      datasets.push({
        label: 'Total Invested',
        data: investedData,
        borderColor: '#94a3b8',
        backgroundColor: '#94a3b8',
        borderWidth: 1.5,
        borderDash: [2, 2],
        tension: 0,
        pointRadius: 0,
        pointHitRadius: 10,
        fill: false,
      });

      return { labels, datasets };
    },

    sipChartOptions() {
      return {
        responsive: true,
        maintainAspectRatio: false,
        interaction: { mode: 'index' as const, intersect: false },
        plugins: {
          legend: {
            position: 'top' as const,
            labels: { usePointStyle: true, pointStyle: 'circle', padding: 16, font: { size: 12 } },
          },
          tooltip: {
            callbacks: {
              label: (ctx: { dataset: { label?: string }; parsed: { y: number | null } }) =>
                `${ctx.dataset.label}: $${(ctx.parsed.y ?? 0).toLocaleString()}`,
            },
          },
        },
        scales: {
          x: {
            grid: { display: false },
            ticks: { maxRotation: 0, maxTicksLimit: 10, font: { size: 11 }, color: '#94a3b8' },
          },
          y: {
            grid: { color: 'rgba(148,163,184,0.08)' },
            ticks: {
              callback: (val: number | string) => '$' + Number(val).toLocaleString(),
              font: { size: 11 },
              color: '#94a3b8',
            },
          },
        },
      };
    },

    sipBaseNetWorth(): number {
      const base = this.sipScenarios.find((s) => s.label === 'Base Case');
      return this.totalNetWorth + (base?.projectedValue ?? 0);
    },
  },

  async mounted() {
    this.loading = true;
    await Promise.all([this.marketStore.refresh(), this.portfolioStore.fetchSummary()]);
    this.initWeightsFromSummary();
    await this.fetchHistory();
    this.loading = false;
  },

  methods: {
    formatCurrency,

    initWeightsFromSummary() {
      const b = this.summary?.breakdown;
      if (!b) return;
      const total = this.summary?.totalUSD ?? 1;
      if (total <= 0) return;
      this.currentWeights = {
        gold: (b.gold.valueUSD / total) * 100,
        stocks: (b.stocks.valueUSD / total) * 100,
        fd: (b.fd.valueUSD / total) * 100,
        crypto: (b.crypto.valueUSD / total) * 100,
      };
      this.weights = { ...this.currentWeights };
    },

    async fetchHistory(): Promise<void> {
      try {
        const { data } = await api.get<HistoryResponse>(`/portfolio/history?period=${this.historyPeriod}`);
        this.historyData = data;
      } catch {
        this.historyData = null;
      }
    },

    async setPeriod(period: string): Promise<void> {
      this.historyPeriod = period;
      await this.fetchHistory();
    },

    handleSlider(event: Event, key: AssetKey) {
      const el = event.target as HTMLInputElement;
      this.weights[key] = parseFloat(el.value);
      this.onSliderChange(key);
    },

    onSliderChange(changed: AssetKey) {
      const val = this.weights[changed];
      const others = ASSET_KEYS.filter((k) => k !== changed);
      const othersSum = others.reduce((s, k) => s + this.weights[k], 0);
      const remaining = Math.max(0, 100 - val);

      if (othersSum <= 0) {
        const each = remaining / others.length;
        for (const k of others) this.weights[k] = Math.round(each * 10) / 10;
      } else {
        for (const k of others) {
          this.weights[k] = Math.round(((this.weights[k] / othersSum) * remaining) * 10) / 10;
        }
      }

      const sum = ASSET_KEYS.reduce((s, k) => s + this.weights[k], 0);
      if (Math.abs(sum - 100) > 0.01) {
        const last = others[others.length - 1];
        this.weights[last] = Math.round((this.weights[last] + (100 - sum)) * 10) / 10;
      }
    },

    resetWeights() {
      this.weights = { ...this.currentWeights };
    },

    computePortfolioMetrics(w: Record<AssetKey, number>): { expectedReturn: number; volatility: number; sharpe: number; maxDD: number } | null {
      if (!this.assetStats || !this.correlationMatrix) return null;
      const stats = this.assetStats;
      const corr = this.correlationMatrix;

      const wArr = ASSET_KEYS.map((k) => w[k] / 100);
      const expectedReturn = ASSET_KEYS.reduce((s, k, i) => s + wArr[i] * stats[k].cagr, 0);

      let variance = 0;
      for (let i = 0; i < 4; i++) {
        for (let j = 0; j < 4; j++) {
          variance += wArr[i] * wArr[j] * (stats[ASSET_KEYS[i]].vol / 100) * (stats[ASSET_KEYS[j]].vol / 100) * corr[i][j];
        }
      }
      const volatility = Math.sqrt(Math.max(variance, 0)) * 100;
      const sharpe = volatility > 0.01 ? (expectedReturn - RISK_FREE_RATE) / volatility : 0;
      const maxDD = ASSET_KEYS.reduce((s, k, i) => s + wArr[i] * stats[k].maxDD, 0);

      return { expectedReturn, volatility, sharpe, maxDD };
    },

    deltaClass(card: ComparisonCard): string {
      const diff = card.whatIf - card.current;
      if (Math.abs(diff) < 0.01) return 'text-slate-500';
      const good = card.higherIsBetter ? diff > 0 : diff < 0;
      return good ? 'text-emerald-600' : 'text-red-600';
    },

    deltaLabel(card: ComparisonCard): string {
      const diff = card.whatIf - card.current;
      const sign = diff >= 0 ? '+' : '';
      return `${sign}${diff.toFixed(2)}${card.unit}`;
    },

    formatVal(val: number, unit: string): string {
      if (unit === '%') return `${val.toFixed(2)}%`;
      return val.toFixed(2);
    },
  },
});
</script>

<template>
  <main class="min-h-screen bg-slate-50 px-4 py-6">
    <section class="mx-auto max-w-6xl space-y-5">
      <header class="flex items-center justify-between">
        <div>
          <h1 class="text-2xl font-bold text-slate-900">Scenarios</h1>
          <p class="text-sm text-slate-500">Explore reallocation and SIP projections</p>
        </div>
        <router-link class="rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 shadow-sm transition hover:bg-slate-50" to="/">
          &larr; Dashboard
        </router-link>
      </header>

    <div v-if="loading" class="flex items-center justify-center py-20">
      <div class="h-8 w-8 animate-spin rounded-full border-4 border-slate-300 border-t-slate-900"></div>
    </div>

    <div v-else class="space-y-6">
      <!-- ═══ PERIOD SELECTOR ═══ -->
      <div class="flex items-center gap-2">
        <span class="text-sm font-medium text-slate-500">Historical data period:</span>
        <div class="flex gap-1 rounded-lg bg-slate-100 p-0.5">
          <button
            v-for="p in ['1m', '3m', '6m', '1y']"
            :key="p"
            class="rounded-md px-3 py-1.5 text-xs font-medium transition"
            :class="historyPeriod === p ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-700'"
            @click="setPeriod(p)"
          >
            {{ p.toUpperCase() }}
          </button>
        </div>
      </div>

      <!-- ═══ SECTION 1: ASSET REALLOCATION ═══ -->
      <article class="rounded-xl border border-slate-200 bg-white shadow-sm">
        <div class="border-b border-slate-100 p-5">
          <h2 class="text-lg font-semibold text-slate-900">Asset Reallocation Simulator</h2>
          <p class="text-sm text-slate-400">Adjust weights to see how your risk-return profile changes</p>
        </div>

        <div class="p-5">
          <!-- Sliders -->
          <div class="grid gap-4 sm:grid-cols-2">
            <div v-for="key in ASSET_KEYS" :key="key" class="space-y-1.5">
              <div class="flex items-center justify-between">
                <div class="flex items-center gap-2">
                  <span class="inline-block h-2.5 w-2.5 rounded-full" :style="{ backgroundColor: ASSET_COLORS[key] }"></span>
                  <span class="text-sm font-medium text-slate-700">{{ ASSET_LABELS[key] }}</span>
                </div>
                <span class="text-sm font-bold tabular-nums text-slate-900">{{ weights[key].toFixed(1) }}%</span>
              </div>
              <input
                type="range"
                min="0"
                max="100"
                step="0.5"
                :value="weights[key]"
                class="w-full accent-slate-900"
                @input="handleSlider($event, key)"
              />
              <div class="flex justify-between text-[10px] text-slate-400">
                <span>0%</span>
                <span class="text-slate-500">Current: {{ currentWeights[key].toFixed(1) }}%</span>
                <span>100%</span>
              </div>
            </div>
          </div>

          <div class="mt-4 flex items-center justify-between">
            <span class="text-xs text-slate-400">
              Total: {{ ASSET_KEYS.reduce((s, k) => s + weights[k], 0).toFixed(1) }}%
            </span>
            <button
              class="rounded-md border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-600 transition hover:bg-slate-50"
              @click="resetWeights"
            >
              Reset to Current
            </button>
          </div>
        </div>

        <!-- Comparison -->
        <div v-if="currentPortfolioMetrics && whatIfPortfolioMetrics" class="border-t border-slate-100 p-5">
          <div class="grid gap-6 lg:grid-cols-3">
            <!-- Doughnut charts -->
            <div class="grid grid-cols-2 gap-4 lg:col-span-1">
              <div class="text-center">
                <p class="mb-2 text-xs font-medium text-slate-500">Current</p>
                <div class="mx-auto" style="max-width: 120px">
                  <Doughnut :data="currentDoughnutData" :options="doughnutOptions" />
                </div>
              </div>
              <div class="text-center">
                <p class="mb-2 text-xs font-medium text-slate-500">What-if</p>
                <div class="mx-auto" style="max-width: 120px">
                  <Doughnut :data="whatIfDoughnutData" :options="doughnutOptions" />
                </div>
              </div>
            </div>

            <!-- Metric cards -->
            <div class="grid grid-cols-2 gap-3 lg:col-span-2">
              <div
                v-for="card in comparisonCards"
                :key="card.label"
                class="rounded-lg border border-slate-100 bg-slate-50/50 p-4"
              >
                <p class="text-xs font-medium text-slate-500">{{ card.label }}</p>
                <div class="mt-2 flex items-end gap-3">
                  <div>
                    <p class="text-[10px] text-slate-400">Current</p>
                    <p class="text-lg font-bold tabular-nums text-slate-700">{{ formatVal(card.current, card.unit) }}</p>
                  </div>
                  <div class="text-center">
                    <svg class="mx-auto h-4 w-4 text-slate-300" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M13 7l5 5m0 0l-5 5m5-5H6" />
                    </svg>
                  </div>
                  <div>
                    <p class="text-[10px] text-slate-400">What-if</p>
                    <p class="text-lg font-bold tabular-nums text-slate-900">{{ formatVal(card.whatIf, card.unit) }}</p>
                  </div>
                </div>
                <p class="mt-1 text-xs font-semibold" :class="deltaClass(card)">
                  {{ deltaLabel(card) }}
                </p>
              </div>
            </div>
          </div>
        </div>

        <!-- Correlation matrix -->
        <div v-if="correlationMatrix" class="border-t border-slate-100 p-5">
          <p class="mb-3 text-xs font-medium text-slate-500">Correlation Matrix (used in volatility calculation)</p>
          <div class="overflow-x-auto">
            <table class="w-full text-xs">
              <thead>
                <tr>
                  <th class="px-2 py-1.5 text-left text-slate-500"></th>
                  <th v-for="k in ASSET_KEYS" :key="k" class="px-2 py-1.5 text-center font-medium text-slate-600">{{ ASSET_LABELS[k] }}</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="(row, i) in correlationMatrix" :key="ASSET_KEYS[i]" class="border-t border-slate-50">
                  <td class="px-2 py-1.5 font-medium text-slate-600">{{ ASSET_LABELS[ASSET_KEYS[i]] }}</td>
                  <td
                    v-for="(val, j) in row"
                    :key="j"
                    class="px-2 py-1.5 text-center tabular-nums"
                    :class="i === j ? 'text-slate-400' : val > 0.3 ? 'text-red-600 font-semibold' : val < -0.1 ? 'text-emerald-600 font-semibold' : 'text-slate-600'"
                  >
                    {{ val.toFixed(2) }}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
          <p class="mt-2 text-[10px] text-slate-400">
            High positive correlation means assets move together; low/negative means diversification benefit.
          </p>
        </div>
      </article>

      <!-- ═══ SECTION 2: SIP PROJECTION ═══ -->
      <article class="rounded-xl border border-slate-200 bg-white shadow-sm">
        <div class="border-b border-slate-100 p-5">
          <h2 class="text-lg font-semibold text-slate-900">SIP Projection Calculator</h2>
          <p class="text-sm text-slate-400">Project your net worth with a systematic monthly investment</p>
        </div>

        <!-- Inputs -->
        <div class="grid gap-4 border-b border-slate-100 p-5 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <label class="mb-1.5 block text-xs font-medium text-slate-600">Monthly SIP (USD)</label>
            <input
              v-model.number="sipAmount"
              type="number"
              min="10"
              step="50"
              class="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-slate-400 focus:outline-none"
            />
          </div>
          <div>
            <label class="mb-1.5 block text-xs font-medium text-slate-600">Target Asset</label>
            <select
              v-model="sipAsset"
              class="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-slate-400 focus:outline-none"
            >
              <option value="sp500">S&amp;P 500 Index ETF</option>
              <option value="gold">Gold</option>
              <option value="btc">Bitcoin</option>
              <option value="custom">Custom CAGR</option>
            </select>
          </div>
          <div>
            <label class="mb-1.5 block text-xs font-medium text-slate-600">Horizon (years): {{ sipYears }}</label>
            <input
              v-model.number="sipYears"
              type="range"
              min="1"
              max="10"
              step="1"
              class="mt-1 w-full accent-slate-900"
            />
            <div class="flex justify-between text-[10px] text-slate-400">
              <span>1yr</span><span>5yr</span><span>10yr</span>
            </div>
          </div>
          <div v-if="sipAsset === 'custom'">
            <label class="mb-1.5 block text-xs font-medium text-slate-600">Custom CAGR (%)</label>
            <input
              v-model.number="sipCustomCAGR"
              type="number"
              step="0.5"
              class="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-slate-400 focus:outline-none"
            />
          </div>
          <div v-else>
            <label class="mb-1.5 block text-xs font-medium text-slate-600">Base CAGR (from history)</label>
            <p class="mt-1 text-lg font-bold text-slate-900">{{ sipBaseCAGR.toFixed(1) }}%</p>
          </div>
        </div>

        <!-- Highlight card -->
        <div class="bg-gradient-to-r from-blue-50 to-emerald-50 px-5 py-4">
          <p class="text-sm text-slate-600">
            In <strong class="text-slate-900">{{ sipYears }} years</strong>, with
            <strong class="text-slate-900">${{ sipAmount.toLocaleString() }}/mo</strong> SIP, your total net worth could be:
          </p>
          <p class="mt-1 text-2xl font-bold text-slate-900">{{ formatCurrency(sipBaseNetWorth, 'USD') }}</p>
          <p class="text-xs text-slate-500">
            Current: {{ formatCurrency(totalNetWorth, 'USD') }} + SIP growth (base case)
          </p>
        </div>

        <!-- Chart -->
        <div class="p-5" style="height: 360px">
          <Line :data="sipChartData" :options="sipChartOptions" />
        </div>

        <!-- Summary table -->
        <div class="border-t border-slate-100 p-5">
          <table class="w-full text-sm">
            <thead class="border-b border-slate-100 text-left">
              <tr>
                <th class="px-3 py-2.5 font-medium text-slate-500">Scenario</th>
                <th class="px-3 py-2.5 font-medium text-slate-500 text-right">CAGR</th>
                <th class="px-3 py-2.5 font-medium text-slate-500 text-right">Total Invested</th>
                <th class="px-3 py-2.5 font-medium text-slate-500 text-right">Projected Value</th>
                <th class="px-3 py-2.5 font-medium text-slate-500 text-right">Gain</th>
              </tr>
            </thead>
            <tbody>
              <tr
                v-for="row in sipScenarios"
                :key="row.label"
                class="border-t border-slate-50 transition hover:bg-slate-50/50"
              >
                <td class="px-3 py-3">
                  <div class="flex items-center gap-2">
                    <span class="inline-block h-2.5 w-2.5 rounded-full" :style="{ backgroundColor: row.color }"></span>
                    <span class="font-medium text-slate-700">{{ row.label }}</span>
                  </div>
                </td>
                <td class="px-3 py-3 text-right tabular-nums text-slate-600">{{ row.annualReturn.toFixed(1) }}%</td>
                <td class="px-3 py-3 text-right tabular-nums text-slate-600">{{ formatCurrency(row.totalInvested, 'USD') }}</td>
                <td class="px-3 py-3 text-right tabular-nums font-semibold text-slate-900">{{ formatCurrency(row.projectedValue, 'USD') }}</td>
                <td class="px-3 py-3 text-right tabular-nums font-semibold" :class="row.gain >= 0 ? 'text-emerald-600' : 'text-red-600'">
                  {{ row.gain >= 0 ? '+' : '' }}{{ formatCurrency(row.gain, 'USD') }}
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        <div class="border-t border-slate-100 px-5 py-3">
          <div class="flex flex-wrap gap-x-6 gap-y-1 text-[10px] text-slate-400">
            <span>Bear/Bull = base CAGR &plusmn; 5%</span>
            <span>Assumes fixed monthly contributions at month start</span>
            <span>Does not account for inflation or taxes</span>
          </div>
        </div>
      </article>
    </div>
    </section>
  </main>
</template>
