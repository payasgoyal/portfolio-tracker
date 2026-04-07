<script lang="ts">
import {
  ArcElement,
  BarElement,
  CategoryScale,
  Chart as ChartJS,
  Filler,
  Legend,
  LineElement,
  LinearScale,
  PointElement,
  Tooltip,
} from 'chart.js';
import { Bar, Doughnut, Line } from 'vue-chartjs';
import { defineComponent } from 'vue';
import api from '../api';
import { useAuthStore } from '../store/authStore';
import { useMarketStore } from '../store/marketStore';
import { usePortfolioStore } from '../store/portfolioStore';
import { formatCurrency, formatPercent } from '../utils/format';
import { firstNonZero, calcReturn, calcCAGR, calcAnnualVol, calcMaxDrawdown } from '../utils/portfolio-math';

ChartJS.register(ArcElement, BarElement, Tooltip, Legend, LineElement, PointElement, LinearScale, CategoryScale, Filler);

interface HistoryResponse {
  dates: string[];
  series: {
    gold: number[];
    stocks: number[];
    fd: number[];
    crypto: number[];
    total: number[];
  };
  benchmarks?: {
    sp500: number[];
    btc: number[];
  };
}

interface TickerHistoryResponse {
  period: string;
  tickers: Record<string, { dates: string[]; prices: number[] }>;
}

interface HoldingBenchmarkRow {
  ticker: string;
  type: 'stock' | 'crypto';
  yourReturn: number;
  benchmarkLabel: string;
  benchmarkReturn: number;
  alpha: number;
  underperforming: boolean;
}

const ASSET_COLORS = {
  gold: '#f59e0b',
  stocks: '#3b82f6',
  fd: '#10b981',
  crypto: '#8b5cf6',
};

const RISK_FREE_RATE = 5.0;

interface PerfRow {
  label: string;
  color: string;
  totalReturn: number;
  cagr: number;
  volatility: number;
  sharpe: number;
  maxDrawdown: number;
}

export default defineComponent({
  name: 'DashboardPage',
  components: { Bar, Doughnut, Line },
  data() {
    return {
      loading: false,
      historyPeriod: '3m' as string,
      historyLoading: false,
      historyData: null as HistoryResponse | null,
      stockTickerHist: null as TickerHistoryResponse | null,
      cryptoTickerHist: null as TickerHistoryResponse | null,
      RISK_FREE_RATE,
    };
  },
  computed: {
    marketStore() {
      return useMarketStore();
    },
    portfolioStore() {
      return usePortfolioStore();
    },
    summary() {
      return this.portfolioStore.summary;
    },
    isNewUser(): boolean {
      const summary = this.portfolioStore.summary;
      if (!summary) return true;
      const totalValue = summary.totalUSD ?? 0;
      return totalValue === 0 || totalValue < 0.01;
    },
    refreshedAtLabel(): string {
      const timestamp = this.marketStore.refreshedAt || this.summary?.refreshedAt;
      if (!timestamp) return 'Never';
      return new Date(timestamp).toLocaleString();
    },

    fxHKD(): number {
      return this.marketStore.fx?.HKD ?? 1;
    },
    fxINR(): number {
      return this.marketStore.fx?.INR ?? 1;
    },

    totalInvestedUSD(): number {
      const s = this.summary;
      if (!s) return 0;
      const goldCostUSD = (s.breakdown.gold.metrics?.totalCostHKD ?? 0) / this.fxHKD;
      const stocksInvested = s.breakdown.stocks.metrics?.totalInvestedUSD ?? 0;
      const fdPrincipalUSD = (s.breakdown.fd.metrics?.totalPrincipalINR ?? 0) / this.fxINR;
      const cryptoInvested = s.breakdown.crypto.metrics?.totalInvestedUSD ?? 0;
      return goldCostUSD + stocksInvested + fdPrincipalUSD + cryptoInvested;
    },
    totalPLUSD(): number {
      return (this.summary?.totalUSD ?? 0) - this.totalInvestedUSD;
    },
    totalPLPercent(): number {
      if (!this.totalInvestedUSD) return 0;
      return (this.totalPLUSD / this.totalInvestedUSD) * 100;
    },
    totalPositions(): number {
      const s = this.summary;
      if (!s) return 0;
      return (
        (s.breakdown.stocks.metrics?.positionCount ?? 0) +
        (s.breakdown.crypto.metrics?.coinCount ?? 0) +
        (s.breakdown.fd.metrics?.count ?? 0) +
        (s.breakdown.gold.metrics?.totalToz ? 1 : 0)
      );
    },

    // Doughnut
    doughnutData() {
      const b = this.summary?.breakdown;
      const values = b
        ? [b.gold.valueUSD, b.stocks.valueUSD, b.fd.valueUSD, b.crypto.valueUSD]
        : [0, 0, 0, 0];
      return {
        labels: ['Gold', 'Stocks', 'FD', 'Crypto'],
        datasets: [
          {
            data: values,
            backgroundColor: [ASSET_COLORS.gold, ASSET_COLORS.stocks, ASSET_COLORS.fd, ASSET_COLORS.crypto],
            borderWidth: 3,
            borderColor: '#fff',
            hoverBorderWidth: 0,
            hoverOffset: 6,
          },
        ],
      };
    },
    doughnutOptions() {
      return {
        responsive: true,
        maintainAspectRatio: false,
        cutout: '68%',
        plugins: {
          legend: { display: false },
          tooltip: {
            callbacks: {
              label: (ctx: { label: string; parsed: number; dataset: { data: number[] } }) => {
                const total = ctx.dataset.data.reduce((a: number, b: number) => a + b, 0);
                const pct = total > 0 ? ((ctx.parsed / total) * 100).toFixed(1) : '0';
                return `${ctx.label}: $${ctx.parsed.toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 0 })} (${pct}%)`;
              },
            },
          },
        },
      };
    },

    // Horizontal bar chart
    barChartData() {
      const b = this.summary?.breakdown;
      if (!b) return { labels: [], datasets: [] };
      return {
        labels: ['Gold', 'Stocks', 'Fixed Deposits', 'Crypto'],
        datasets: [
          {
            data: [b.gold.valueUSD, b.stocks.valueUSD, b.fd.valueUSD, b.crypto.valueUSD],
            backgroundColor: [
              ASSET_COLORS.gold + 'cc',
              ASSET_COLORS.stocks + 'cc',
              ASSET_COLORS.fd + 'cc',
              ASSET_COLORS.crypto + 'cc',
            ],
            borderColor: [ASSET_COLORS.gold, ASSET_COLORS.stocks, ASSET_COLORS.fd, ASSET_COLORS.crypto],
            borderWidth: 1,
            borderRadius: 6,
            barThickness: 32,
          },
        ],
      };
    },
    barChartOptions() {
      const total = this.summary?.totalUSD ?? 1;
      return {
        indexAxis: 'y' as const,
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { display: false },
          tooltip: {
            callbacks: {
              label: (ctx: { parsed: { x: number | null } }) => {
                const val = ctx.parsed.x ?? 0;
                const pct = total > 0 ? ((val / total) * 100).toFixed(1) : '0';
                return `$${val.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} (${pct}%)`;
              },
            },
          },
        },
        scales: {
          x: {
            grid: { color: 'rgba(148, 163, 184, 0.08)' },
            ticks: {
              callback: (val: number | string) => '$' + Number(val).toLocaleString('en-US', { maximumFractionDigits: 0 }),
              font: { size: 11 },
              color: '#94a3b8',
            },
          },
          y: {
            grid: { display: false },
            ticks: { font: { size: 12, weight: 500 }, color: '#334155' },
          },
        },
      };
    },

    // Growth line chart
    growthChartData() {
      if (!this.historyData) return { labels: [], datasets: [] };
      const labels = this.historyData.dates.map((d) => {
        const dt = new Date(d + 'T00:00:00');
        return dt.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
      });
      return {
        labels,
        datasets: [
          {
            label: 'Total',
            data: this.historyData.series.total,
            borderColor: '#0f172a',
            backgroundColor: 'rgba(15, 23, 42, 0.04)',
            borderWidth: 2.5,
            fill: true,
            tension: 0.3,
            pointRadius: 0,
            pointHitRadius: 10,
          },
          {
            label: 'Gold',
            data: this.historyData.series.gold,
            borderColor: ASSET_COLORS.gold,
            borderWidth: 1.5,
            tension: 0.3,
            pointRadius: 0,
            pointHitRadius: 10,
          },
          {
            label: 'Stocks',
            data: this.historyData.series.stocks,
            borderColor: ASSET_COLORS.stocks,
            borderWidth: 1.5,
            tension: 0.3,
            pointRadius: 0,
            pointHitRadius: 10,
          },
          {
            label: 'FD',
            data: this.historyData.series.fd,
            borderColor: ASSET_COLORS.fd,
            borderWidth: 1.5,
            tension: 0.3,
            pointRadius: 0,
            pointHitRadius: 10,
          },
          {
            label: 'Crypto',
            data: this.historyData.series.crypto,
            borderColor: ASSET_COLORS.crypto,
            borderWidth: 1.5,
            tension: 0.3,
            pointRadius: 0,
            pointHitRadius: 10,
          },
        ],
      };
    },
    growthChartOptions() {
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
                `${ctx.dataset.label}: $${(ctx.parsed.y ?? 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`,
            },
          },
        },
        scales: {
          x: {
            grid: { display: false },
            ticks: { maxRotation: 0, maxTicksLimit: 8, font: { size: 11 }, color: '#94a3b8' },
          },
          y: {
            grid: { color: 'rgba(148, 163, 184, 0.08)' },
            ticks: {
              callback: (val: number | string) => '$' + Number(val).toLocaleString(),
              font: { size: 11 },
              color: '#94a3b8',
            },
          },
        },
      };
    },

    // Custom doughnut legend data
    allocationItems() {
      const b = this.summary?.breakdown;
      if (!b) return [];
      return [
        { label: 'Gold', value: b.gold.valueUSD, pct: b.gold.percentOfTotal, color: ASSET_COLORS.gold },
        { label: 'Stocks', value: b.stocks.valueUSD, pct: b.stocks.percentOfTotal, color: ASSET_COLORS.stocks },
        { label: 'FD', value: b.fd.valueUSD, pct: b.fd.percentOfTotal, color: ASSET_COLORS.fd },
        { label: 'Crypto', value: b.crypto.valueUSD, pct: b.crypto.percentOfTotal, color: ASSET_COLORS.crypto },
      ];
    },

    perfMetrics(): PerfRow[] | null {
      if (!this.historyData || this.historyData.dates.length < 5) return null;
      const dates = this.historyData.dates;
      const s = this.historyData.series;

      const row = (values: number[], label: string, color: string): PerfRow => {
        const cagr = calcCAGR(values, dates);
        const vol = calcAnnualVol(values);
        return {
          label,
          color,
          totalReturn: calcReturn(values),
          cagr,
          volatility: vol,
          sharpe: vol > 0.01 ? (cagr - RISK_FREE_RATE) / vol : 0,
          maxDrawdown: calcMaxDrawdown(values),
        };
      };

      return [
        row(s.total, 'Total Portfolio', '#0f172a'),
        row(s.gold, 'Gold', ASSET_COLORS.gold),
        row(s.stocks, 'Stocks', ASSET_COLORS.stocks),
        row(s.fd, 'Fixed Deposits', ASSET_COLORS.fd),
        row(s.crypto, 'Crypto', ASSET_COLORS.crypto),
      ];
    },

    benchmarkChartData() {
      if (!this.historyData?.benchmarks) return { labels: [], datasets: [] };

      const labels = this.historyData.dates.map((d) => {
        const dt = new Date(d + 'T00:00:00');
        return dt.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
      });

      const rebase = (values: number[]): number[] => {
        const idx = firstNonZero(values);
        if (idx < 0) return values.map(() => 100);
        const base = values[idx];
        return values.map((v, i) => (i < idx ? 100 : (v / base) * 100));
      };

      return {
        labels,
        datasets: [
          {
            label: 'Your Stocks',
            data: rebase(this.historyData.series.stocks),
            borderColor: '#0077BB',
            backgroundColor: '#0077BB',
            borderWidth: 2.5,
            tension: 0.3,
            pointRadius: 0,
            pointHitRadius: 10,
          },
          {
            label: 'S&P 500',
            data: rebase(this.historyData.benchmarks.sp500),
            borderColor: '#EE7733',
            backgroundColor: '#EE7733',
            borderDash: [6, 3],
            borderWidth: 2,
            tension: 0.3,
            pointRadius: 0,
            pointHitRadius: 10,
          },
          {
            label: 'Your Crypto',
            data: rebase(this.historyData.series.crypto),
            borderColor: '#009988',
            backgroundColor: '#009988',
            borderWidth: 2.5,
            tension: 0.3,
            pointRadius: 0,
            pointHitRadius: 10,
          },
          {
            label: 'BTC',
            data: rebase(this.historyData.benchmarks.btc),
            borderColor: '#CC3311',
            backgroundColor: '#CC3311',
            borderDash: [6, 3],
            borderWidth: 2,
            tension: 0.3,
            pointRadius: 0,
            pointHitRadius: 10,
          },
        ],
      };
    },

    benchmarkChartOptions() {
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
              label: (ctx: { dataset: { label?: string }; parsed: { y: number | null } }) => {
                const val = ctx.parsed.y ?? 100;
                return `${ctx.dataset.label}: ${(val - 100).toFixed(2)}%`;
              },
            },
          },
        },
        scales: {
          x: {
            grid: { display: false },
            ticks: { maxRotation: 0, maxTicksLimit: 8, font: { size: 11 }, color: '#94a3b8' },
          },
          y: {
            grid: { color: 'rgba(148, 163, 184, 0.08)' },
            ticks: {
              callback: (val: number | string) => (Number(val) - 100).toFixed(0) + '%',
              font: { size: 11 },
              color: '#94a3b8',
            },
          },
        },
      };
    },

    sp500Return(): number {
      if (!this.historyData?.benchmarks?.sp500) return 0;
      return calcReturn(this.historyData.benchmarks.sp500);
    },

    btcReturn(): number {
      if (!this.historyData?.benchmarks?.btc) return 0;
      return calcReturn(this.historyData.benchmarks.btc);
    },

    holdingsBenchmark(): HoldingBenchmarkRow[] {
      const result: HoldingBenchmarkRow[] = [];

      if (this.stockTickerHist) {
        for (const [ticker, data] of Object.entries(this.stockTickerHist.tickers) as [string, { dates: string[]; prices: number[] }][]) {
          if (data.prices.length < 2) continue;
          const ret = calcReturn(data.prices);
          result.push({
            ticker,
            type: 'stock',
            yourReturn: ret,
            benchmarkLabel: 'S&P 500',
            benchmarkReturn: this.sp500Return,
            alpha: ret - this.sp500Return,
            underperforming: ret < this.sp500Return,
          });
        }
      }

      if (this.cryptoTickerHist) {
        for (const [ticker, data] of Object.entries(this.cryptoTickerHist.tickers) as [string, { dates: string[]; prices: number[] }][]) {
          if (data.prices.length < 2) continue;
          const ret = calcReturn(data.prices);
          result.push({
            ticker,
            type: 'crypto',
            yourReturn: ret,
            benchmarkLabel: 'BTC',
            benchmarkReturn: this.btcReturn,
            alpha: ret - this.btcReturn,
            underperforming: ret < this.btcReturn,
          });
        }
      }

      result.sort((a, b) => a.alpha - b.alpha);
      return result;
    },
  },

  async mounted() {
    await Promise.all([this.refreshData(), this.fetchHistory(), this.fetchTickerHistories()]);
  },

  methods: {
    formatCurrency,
    formatPercent,
    async refreshData(): Promise<void> {
      this.loading = true;
      await this.marketStore.refresh();
      await this.portfolioStore.fetchSummary();
      this.loading = false;
    },
    async fetchHistory(): Promise<void> {
      this.historyLoading = true;
      try {
        const { data } = await api.get<HistoryResponse>(`/portfolio/history?period=${this.historyPeriod}`);
        this.historyData = data;
      } catch {
        this.historyData = null;
      } finally {
        this.historyLoading = false;
      }
    },
    async fetchTickerHistories(): Promise<void> {
      try {
        const [stocks, crypto] = await Promise.all([
          api.get<TickerHistoryResponse>(`/stocks/history?period=${this.historyPeriod}`),
          api.get<TickerHistoryResponse>(`/crypto/history?period=${this.historyPeriod}`),
        ]);
        this.stockTickerHist = stocks.data;
        this.cryptoTickerHist = crypto.data;
      } catch {
        this.stockTickerHist = null;
        this.cryptoTickerHist = null;
      }
    },
    async setPeriod(period: string): Promise<void> {
      this.historyPeriod = period;
      await Promise.all([this.fetchHistory(), this.fetchTickerHistories()]);
    },
    logout(): void {
      const authStore = useAuthStore();
      authStore.logout();
      this.$router.push('/login');
    },
  },
});
</script>

<template>
  <main class="min-h-screen bg-slate-50 px-4 py-6">
    <section class="mx-auto max-w-6xl space-y-5">
      <!-- Header -->
      <header class="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <div>
          <h1 class="text-2xl font-bold text-slate-900">Portfolio Dashboard</h1>
          <p class="text-sm text-slate-500">Last updated: {{ refreshedAtLabel }}</p>
        </div>
        <div class="flex items-center gap-2">
          <button
            class="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50"
            @click="refreshData"
          >
            {{ loading ? 'Refreshing...' : 'Refresh Prices' }}
          </button>
          <button
            class="rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white transition hover:bg-slate-800"
            @click="logout"
          >
            Logout
          </button>
        </div>
      </header>

      <!-- Nav -->
      <nav class="flex flex-wrap gap-2 text-sm">
        <router-link class="rounded-lg border border-slate-200 bg-white px-4 py-2 font-medium text-slate-700 shadow-sm transition hover:bg-slate-50" to="/gold">Gold</router-link>
        <router-link class="rounded-lg border border-slate-200 bg-white px-4 py-2 font-medium text-slate-700 shadow-sm transition hover:bg-slate-50" to="/stocks">Stocks</router-link>
        <router-link class="rounded-lg border border-slate-200 bg-white px-4 py-2 font-medium text-slate-700 shadow-sm transition hover:bg-slate-50" to="/fd">FD</router-link>
        <router-link class="rounded-lg border border-slate-200 bg-white px-4 py-2 font-medium text-slate-700 shadow-sm transition hover:bg-slate-50" to="/crypto">Crypto</router-link>
        <router-link class="rounded-lg border border-slate-200 bg-white px-4 py-2 font-medium text-slate-700 shadow-sm transition hover:bg-slate-50" to="/scenarios">Scenarios</router-link>
        <router-link class="rounded-lg border border-slate-200 bg-white px-4 py-2 font-medium text-slate-700 shadow-sm transition hover:bg-slate-50" to="/settings">Settings</router-link>
      </nav>

      <!-- Empty State Banner -->
      <div v-if="isNewUser" class="rounded-lg border-l-4 border-l-blue-500 bg-blue-50 p-4 shadow-sm">
        <div class="flex items-start gap-3">
          <div class="flex-1">
            <h3 class="font-medium text-blue-900">Welcome! Start building your portfolio</h3>
            <p class="mt-1 text-sm text-blue-800">Add your positions to reflect your portfolio data. Click on any asset class below to get started.</p>
          </div>
          <div class="flex gap-2">
            <router-link to="/gold" class="inline-flex items-center rounded-md bg-blue-600 px-3 py-1.5 text-sm font-medium text-white transition hover:bg-blue-700">
              Add Gold
            </router-link>
            <router-link to="/stocks" class="inline-flex items-center rounded-md bg-blue-600 px-3 py-1.5 text-sm font-medium text-white transition hover:bg-blue-700">
              Add Stocks
            </router-link>
          </div>
        </div>
      </div>

      <!-- ═══ NET WORTH HERO ═══ -->
      <section class="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <article class="rounded-xl border border-slate-200 bg-gradient-to-br from-slate-900 to-slate-800 p-5 text-white shadow-lg sm:col-span-2 lg:col-span-1">
          <p class="text-xs font-medium uppercase tracking-wider text-slate-400">Net Worth</p>
          <p class="mt-2 text-3xl font-extrabold tracking-tight">
            {{ formatCurrency(summary?.totalUSD ?? 0, 'USD') }}
          </p>
          <div class="mt-3 space-y-0.5 text-sm text-slate-300">
            <p>{{ formatCurrency(summary?.totalHKD ?? 0, 'HKD') }}</p>
            <p>{{ formatCurrency(summary?.totalINR ?? 0, 'INR') }}</p>
          </div>
        </article>

        <article class="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <p class="text-xs font-medium uppercase tracking-wide text-slate-400">Total Invested</p>
          <p class="mt-2 text-xl font-bold text-slate-900">
            {{ formatCurrency(totalInvestedUSD, 'USD') }}
          </p>
          <p class="mt-1 text-xs text-slate-400">Cost basis across all assets</p>
        </article>

        <article class="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <p class="text-xs font-medium uppercase tracking-wide text-slate-400">Total P&L</p>
          <p
            class="mt-2 text-xl font-bold"
            :class="totalPLUSD >= 0 ? 'text-emerald-600' : 'text-red-600'"
          >
            {{ totalPLUSD >= 0 ? '+' : '' }}{{ formatCurrency(totalPLUSD, 'USD') }}
          </p>
          <p
            class="mt-1 text-sm font-semibold"
            :class="totalPLPercent >= 0 ? 'text-emerald-500' : 'text-red-500'"
          >
            {{ totalPLPercent >= 0 ? '+' : '' }}{{ formatPercent(totalPLPercent) }}
          </p>
        </article>

        <article class="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <p class="text-xs font-medium uppercase tracking-wide text-slate-400">Portfolio</p>
          <p class="mt-2 text-xl font-bold text-slate-900">{{ totalPositions }} positions</p>
          <p class="mt-1 text-xs text-slate-400">Across 4 asset classes</p>
        </article>
      </section>

      <!-- ═══ NET WORTH OVER TIME ═══ -->
      <article class="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <div class="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 class="text-base font-semibold text-slate-900">Net Worth Over Time</h2>
            <p class="text-xs text-slate-400">Total portfolio value in USD with asset-class breakdown</p>
          </div>
          <div class="flex gap-1">
            <button
              v-for="p in ['1m', '3m', '6m', '1y']"
              :key="p"
              class="rounded-md px-3 py-1.5 text-xs font-medium transition"
              :class="historyPeriod === p ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'"
              @click="setPeriod(p)"
            >
              {{ p.toUpperCase() }}
            </button>
          </div>
        </div>
        <div class="relative" style="height: 340px">
          <p v-if="historyLoading" class="absolute inset-0 flex items-center justify-center text-sm text-slate-400">
            Loading chart data...
          </p>
          <Line
            v-else-if="historyData && historyData.dates.length > 0"
            :data="growthChartData"
            :options="growthChartOptions"
          />
          <p v-else class="absolute inset-0 flex items-center justify-center text-sm text-slate-400">
            No historical data available
          </p>
        </div>
      </article>

      <!-- ═══ ASSET ALLOCATION: DOUGHNUT + BAR ═══ -->
      <section class="grid gap-4 lg:grid-cols-3">
        <!-- Doughnut with custom legend -->
        <article class="rounded-xl border border-slate-200 bg-white p-5 shadow-sm lg:col-span-1">
          <h2 class="mb-1 text-base font-semibold text-slate-900">Asset Allocation</h2>
          <p class="mb-4 text-xs text-slate-400">Where your money lives</p>
          <div class="relative mx-auto" style="height: 200px; max-width: 200px">
            <Doughnut :data="doughnutData" :options="doughnutOptions" />
            <div class="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
              <p class="text-[10px] font-medium uppercase tracking-wide text-slate-400">Total</p>
              <p class="text-lg font-bold text-slate-900">
                {{ formatCurrency(summary?.totalUSD ?? 0, 'USD') }}
              </p>
            </div>
          </div>
          <!-- Custom legend -->
          <div class="mt-5 space-y-2.5">
            <div
              v-for="item in allocationItems"
              :key="item.label"
              class="flex items-center justify-between text-sm"
            >
              <div class="flex items-center gap-2">
                <span class="inline-block h-2.5 w-2.5 rounded-full" :style="{ backgroundColor: item.color }"></span>
                <span class="font-medium text-slate-700">{{ item.label }}</span>
              </div>
              <div class="flex items-center gap-3">
                <span class="font-semibold text-slate-900">
                  {{ formatCurrency(item.value, 'USD') }}
                </span>
                <span class="w-12 text-right text-xs text-slate-400">
                  {{ formatPercent(item.pct) }}
                </span>
              </div>
            </div>
          </div>
        </article>

        <!-- Horizontal bar chart -->
        <article class="rounded-xl border border-slate-200 bg-white p-5 shadow-sm lg:col-span-2">
          <h2 class="mb-1 text-base font-semibold text-slate-900">Asset Distribution</h2>
          <p class="mb-4 text-xs text-slate-400">Current value by asset class (USD)</p>
          <div class="relative" style="height: 220px">
            <Bar
              v-if="summary"
              :data="barChartData"
              :options="barChartOptions"
            />
            <p v-else class="absolute inset-0 flex items-center justify-center text-sm text-slate-400">
              Loading...
            </p>
          </div>
          <!-- Quick stats below bar -->
          <div v-if="summary" class="mt-5 grid grid-cols-2 gap-3 border-t border-slate-100 pt-4 sm:grid-cols-4">
            <div v-for="item in allocationItems" :key="item.label" class="text-center">
              <p class="text-[10px] font-medium uppercase tracking-wider text-slate-400">{{ item.label }}</p>
              <p class="mt-0.5 text-sm font-bold" :style="{ color: item.color }">
                {{ formatPercent(item.pct) }}
              </p>
            </div>
          </div>
        </article>
      </section>

      <!-- ═══ PERFORMANCE METRICS ═══ -->
      <article v-if="perfMetrics" class="rounded-xl border border-slate-200 bg-white shadow-sm">
        <div class="p-5 pb-0">
          <h2 class="text-base font-semibold text-slate-900">Performance Metrics</h2>
          <p class="text-xs text-slate-400">
            Based on {{ historyPeriod.toUpperCase() }} data &middot; Risk-free rate: {{ RISK_FREE_RATE }}% p.a.
          </p>
        </div>
        <div class="overflow-x-auto p-5 pt-3">
          <table class="w-full text-sm">
            <thead class="border-b border-slate-100 text-left">
              <tr>
                <th class="px-3 py-2.5 font-medium text-slate-500">Asset Class</th>
                <th class="px-3 py-2.5 font-medium text-slate-500">Period Return</th>
                <th class="px-3 py-2.5 font-medium text-slate-500">CAGR</th>
                <th class="px-3 py-2.5 font-medium text-slate-500">Volatility</th>
                <th class="px-3 py-2.5 font-medium text-slate-500">Sharpe Ratio</th>
                <th class="px-3 py-2.5 font-medium text-slate-500">Max Drawdown</th>
              </tr>
            </thead>
            <tbody>
              <tr
                v-for="(m, idx) in perfMetrics"
                :key="m.label"
                class="transition hover:bg-slate-50/50"
                :class="idx === 0 ? 'border-t-2 border-slate-200 bg-slate-50/30' : 'border-t border-slate-50'"
              >
                <td class="px-3 py-3">
                  <div class="flex items-center gap-2">
                    <span
                      class="inline-block h-2.5 w-2.5 rounded-full"
                      :style="{ backgroundColor: m.color }"
                    ></span>
                    <span
                      class="font-medium"
                      :class="idx === 0 ? 'text-slate-900' : 'text-slate-700'"
                    >
                      {{ m.label }}
                    </span>
                  </div>
                </td>
                <td
                  class="px-3 py-3 font-semibold"
                  :class="m.totalReturn >= 0 ? 'text-emerald-600' : 'text-red-600'"
                >
                  {{ m.totalReturn >= 0 ? '+' : '' }}{{ m.totalReturn.toFixed(2) }}%
                </td>
                <td
                  class="px-3 py-3 font-medium"
                  :class="m.cagr >= 0 ? 'text-emerald-600' : 'text-red-600'"
                >
                  {{ m.cagr >= 0 ? '+' : '' }}{{ m.cagr.toFixed(1) }}%
                </td>
                <td class="px-3 py-3 text-slate-700">
                  {{ m.volatility.toFixed(1) }}%
                </td>
                <td class="px-3 py-3">
                  <span
                    v-if="m.volatility > 0.01"
                    class="inline-block rounded-full px-2.5 py-0.5 text-xs font-semibold"
                    :class="
                      m.sharpe >= 1 ? 'bg-emerald-50 text-emerald-700'
                      : m.sharpe >= 0 ? 'bg-amber-50 text-amber-700'
                      : 'bg-red-50 text-red-700'
                    "
                  >
                    {{ m.sharpe.toFixed(2) }}
                  </span>
                  <span v-else class="text-xs text-slate-300">&mdash;</span>
                </td>
                <td class="px-3 py-3 font-medium text-red-600">
                  {{ m.maxDrawdown.toFixed(2) }}%
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <div class="border-t border-slate-100 px-5 py-3">
          <div class="flex flex-wrap gap-x-6 gap-y-1 text-[11px] text-slate-400">
            <span><strong class="text-slate-500">Return</strong> — Total {{ historyPeriod.toUpperCase() }} return</span>
            <span><strong class="text-slate-500">CAGR</strong> — Annualized compounded growth</span>
            <span><strong class="text-slate-500">Volatility</strong> — Annualized std dev of daily returns</span>
            <span><strong class="text-slate-500">Sharpe</strong> — (CAGR &minus; {{ RISK_FREE_RATE }}%) &divide; Volatility</span>
            <span><strong class="text-slate-500">Max DD</strong> — Worst peak-to-trough decline</span>
          </div>
        </div>
      </article>

      <!-- ═══ BENCHMARK COMPARISON ═══ -->
      <article
        v-if="historyData?.benchmarks"
        class="rounded-xl border border-slate-200 bg-white shadow-sm"
      >
        <div class="p-5 pb-0">
          <h2 class="text-base font-semibold text-slate-900">Benchmark Comparison</h2>
          <p class="text-xs text-slate-400">
            Your portfolio vs market indices &middot; Rebased to 0% at period start
          </p>
        </div>
        <div class="p-5 pt-3" style="height: 360px">
          <Line :data="benchmarkChartData" :options="benchmarkChartOptions" />
        </div>
        <div class="border-t border-slate-100 px-5 py-3">
          <div class="flex flex-wrap gap-x-6 gap-y-1 text-[11px] text-slate-400">
            <span><span class="mr-1 inline-block h-0.5 w-4 rounded bg-blue-500"></span> Solid = your portfolio</span>
            <span><span class="mr-1 inline-block h-0.5 w-4 rounded border-t-2 border-dashed border-blue-500"></span> Dashed = benchmark</span>
            <span><strong class="text-slate-500">S&amp;P 500</strong> {{ historyPeriod.toUpperCase() }} return: <span :class="sp500Return >= 0 ? 'text-emerald-600' : 'text-red-600'">{{ sp500Return >= 0 ? '+' : '' }}{{ sp500Return.toFixed(2) }}%</span></span>
            <span><strong class="text-slate-500">BTC</strong> {{ historyPeriod.toUpperCase() }} return: <span :class="btcReturn >= 0 ? 'text-emerald-600' : 'text-red-600'">{{ btcReturn >= 0 ? '+' : '' }}{{ btcReturn.toFixed(2) }}%</span></span>
          </div>
        </div>
      </article>

      <!-- ═══ HOLDINGS vs BENCHMARK ═══ -->
      <article
        v-if="holdingsBenchmark.length > 0"
        class="rounded-xl border border-slate-200 bg-white shadow-sm"
      >
        <div class="p-5 pb-0">
          <h2 class="text-base font-semibold text-slate-900">Holdings vs Benchmark</h2>
          <p class="text-xs text-slate-400">
            Individual {{ historyPeriod.toUpperCase() }} returns compared to their benchmark index
          </p>
        </div>
        <div class="overflow-x-auto p-5 pt-3">
          <table class="w-full text-sm">
            <thead class="border-b border-slate-100 text-left">
              <tr>
                <th class="px-3 py-2.5 font-medium text-slate-500">Ticker</th>
                <th class="px-3 py-2.5 font-medium text-slate-500">Type</th>
                <th class="px-3 py-2.5 font-medium text-slate-500 text-right">Your Return</th>
                <th class="px-3 py-2.5 font-medium text-slate-500 text-right">Benchmark</th>
                <th class="px-3 py-2.5 font-medium text-slate-500 text-right">Alpha</th>
                <th class="px-3 py-2.5 font-medium text-slate-500 text-center">Status</th>
              </tr>
            </thead>
            <tbody>
              <tr
                v-for="h in holdingsBenchmark"
                :key="h.ticker"
                class="border-t border-slate-50 transition hover:bg-slate-50/50"
                :class="h.underperforming ? 'bg-red-50/30' : ''"
              >
                <td class="px-3 py-3 font-semibold text-slate-900">{{ h.ticker }}</td>
                <td class="px-3 py-3">
                  <span
                    class="inline-block rounded-full px-2.5 py-0.5 text-xs font-medium"
                    :class="h.type === 'stock' ? 'bg-blue-50 text-blue-700' : 'bg-violet-50 text-violet-700'"
                  >
                    {{ h.type === 'stock' ? 'Stock' : 'Crypto' }}
                  </span>
                </td>
                <td class="px-3 py-3 text-right font-semibold" :class="h.yourReturn >= 0 ? 'text-emerald-600' : 'text-red-600'">
                  {{ h.yourReturn >= 0 ? '+' : '' }}{{ h.yourReturn.toFixed(2) }}%
                </td>
                <td class="px-3 py-3 text-right text-slate-600">
                  {{ h.benchmarkLabel }}: {{ h.benchmarkReturn >= 0 ? '+' : '' }}{{ h.benchmarkReturn.toFixed(2) }}%
                </td>
                <td class="px-3 py-3 text-right font-bold" :class="h.alpha >= 0 ? 'text-emerald-600' : 'text-red-600'">
                  {{ h.alpha >= 0 ? '+' : '' }}{{ h.alpha.toFixed(2) }}%
                </td>
                <td class="px-3 py-3 text-center">
                  <span
                    class="inline-block rounded-full px-2.5 py-1 text-xs font-semibold"
                    :class="h.underperforming ? 'bg-red-100 text-red-700' : 'bg-emerald-100 text-emerald-700'"
                  >
                    {{ h.underperforming ? 'Underperforming' : 'Outperforming' }}
                  </span>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <div class="border-t border-slate-100 px-5 py-3">
          <div class="flex flex-wrap gap-x-6 gap-y-1 text-[11px] text-slate-400">
            <span><strong class="text-slate-500">Alpha</strong> — Your return minus benchmark return</span>
            <span>Stocks benchmarked against <strong class="text-slate-500">S&amp;P 500</strong></span>
            <span>Crypto benchmarked against <strong class="text-slate-500">BTC</strong></span>
          </div>
        </div>
      </article>

      <!-- ═══ ASSET BREAKDOWN CARDS ═══ -->
      <section class="grid gap-4 sm:grid-cols-2">
        <!-- Gold -->
        <article
          class="cursor-pointer rounded-xl border border-slate-200 bg-white p-5 shadow-sm transition hover:border-amber-300 hover:shadow-md"
          @click="$router.push('/gold')"
        >
          <div class="mb-3 flex items-center justify-between">
            <div class="flex items-center gap-2">
              <span class="inline-block h-3 w-3 rounded-full bg-amber-500"></span>
              <h3 class="font-semibold text-slate-900">Gold</h3>
            </div>
            <span class="rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-medium text-amber-700">
              {{ formatPercent(summary?.breakdown.gold.percentOfTotal ?? 0) }}
            </span>
          </div>
          <p class="text-xl font-bold text-slate-900">{{ formatCurrency(summary?.breakdown.gold.valueUSD ?? 0, 'USD') }}</p>
          <div class="mt-3 space-y-1.5 border-t border-slate-100 pt-3 text-sm">
            <div class="flex justify-between">
              <span class="text-slate-500">Holdings</span>
              <span class="font-medium text-slate-700">{{ summary?.breakdown.gold.metrics?.totalToz ?? 0 }} toz</span>
            </div>
            <div class="flex justify-between">
              <span class="text-slate-500">Cost Basis</span>
              <span class="font-medium text-slate-700">{{ formatCurrency(summary?.breakdown.gold.metrics?.totalCostHKD ?? 0, 'HKD') }}</span>
            </div>
            <div class="flex justify-between">
              <span class="text-slate-500">Spot Price</span>
              <span class="font-medium text-slate-700">{{ formatCurrency(summary?.breakdown.gold.metrics?.spotPriceUSD ?? 0, 'USD') }}/oz</span>
            </div>
            <div class="flex justify-between">
              <span class="text-slate-500">P&L</span>
              <span class="font-semibold" :class="(summary?.breakdown.gold.metrics?.plHKD ?? 0) >= 0 ? 'text-emerald-600' : 'text-red-600'">
                {{ formatCurrency(summary?.breakdown.gold.metrics?.plHKD ?? 0, 'HKD') }}
                ({{ formatPercent(summary?.breakdown.gold.metrics?.plPercent ?? 0) }})
              </span>
            </div>
          </div>
        </article>

        <!-- Stocks -->
        <article
          class="cursor-pointer rounded-xl border border-slate-200 bg-white p-5 shadow-sm transition hover:border-blue-300 hover:shadow-md"
          @click="$router.push('/stocks')"
        >
          <div class="mb-3 flex items-center justify-between">
            <div class="flex items-center gap-2">
              <span class="inline-block h-3 w-3 rounded-full bg-blue-500"></span>
              <h3 class="font-semibold text-slate-900">Stocks</h3>
              <span class="text-xs text-slate-400">({{ summary?.breakdown.stocks.metrics?.positionCount ?? 0 }} positions)</span>
            </div>
            <span class="rounded-full bg-blue-50 px-2.5 py-0.5 text-xs font-medium text-blue-700">
              {{ formatPercent(summary?.breakdown.stocks.percentOfTotal ?? 0) }}
            </span>
          </div>
          <p class="text-xl font-bold text-slate-900">{{ formatCurrency(summary?.breakdown.stocks.valueUSD ?? 0, 'USD') }}</p>
          <div class="mt-3 space-y-1.5 border-t border-slate-100 pt-3 text-sm">
            <div class="flex justify-between">
              <span class="text-slate-500">Invested</span>
              <span class="font-medium text-slate-700">{{ formatCurrency(summary?.breakdown.stocks.metrics?.totalInvestedUSD ?? 0, 'USD') }}</span>
            </div>
            <div class="flex justify-between">
              <span class="text-slate-500">P&L</span>
              <span class="font-semibold" :class="(summary?.breakdown.stocks.metrics?.plUSD ?? 0) >= 0 ? 'text-emerald-600' : 'text-red-600'">
                {{ formatCurrency(summary?.breakdown.stocks.metrics?.plUSD ?? 0, 'USD') }}
                ({{ formatPercent(summary?.breakdown.stocks.metrics?.plPercent ?? 0) }})
              </span>
            </div>
            <div v-if="summary?.breakdown.stocks.metrics?.topPerformer" class="flex justify-between">
              <span class="text-slate-500">Top</span>
              <span class="font-medium text-emerald-600">
                {{ summary.breakdown.stocks.metrics.topPerformer.ticker }}
                ({{ formatPercent(summary.breakdown.stocks.metrics.topPerformer.plPercent) }})
              </span>
            </div>
            <div v-if="summary?.breakdown.stocks.metrics?.worstPerformer" class="flex justify-between">
              <span class="text-slate-500">Worst</span>
              <span class="font-medium text-red-600">
                {{ summary.breakdown.stocks.metrics.worstPerformer.ticker }}
                ({{ formatPercent(summary.breakdown.stocks.metrics.worstPerformer.plPercent) }})
              </span>
            </div>
          </div>
        </article>

        <!-- FD -->
        <article
          class="cursor-pointer rounded-xl border border-slate-200 bg-white p-5 shadow-sm transition hover:border-emerald-300 hover:shadow-md"
          @click="$router.push('/fd')"
        >
          <div class="mb-3 flex items-center justify-between">
            <div class="flex items-center gap-2">
              <span class="inline-block h-3 w-3 rounded-full bg-emerald-500"></span>
              <h3 class="font-semibold text-slate-900">Fixed Deposits</h3>
              <span class="text-xs text-slate-400">({{ summary?.breakdown.fd.metrics?.count ?? 0 }} FDs)</span>
            </div>
            <span class="rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-medium text-emerald-700">
              {{ formatPercent(summary?.breakdown.fd.percentOfTotal ?? 0) }}
            </span>
          </div>
          <p class="text-xl font-bold text-slate-900">{{ formatCurrency(summary?.breakdown.fd.valueUSD ?? 0, 'USD') }}</p>
          <div class="mt-3 space-y-1.5 border-t border-slate-100 pt-3 text-sm">
            <div class="flex justify-between">
              <span class="text-slate-500">Principal</span>
              <span class="font-medium text-slate-700">{{ formatCurrency(summary?.breakdown.fd.metrics?.totalPrincipalINR ?? 0, 'INR') }}</span>
            </div>
            <div class="flex justify-between">
              <span class="text-slate-500">Interest Earned</span>
              <span class="font-semibold text-emerald-600">{{ formatCurrency(summary?.breakdown.fd.metrics?.interestEarnedINR ?? 0, 'INR') }}</span>
            </div>
            <div class="flex justify-between">
              <span class="text-slate-500">Maturity Value</span>
              <span class="font-medium text-slate-700">{{ formatCurrency(summary?.breakdown.fd.metrics?.totalMaturityINR ?? 0, 'INR') }}</span>
            </div>
            <div class="flex justify-between">
              <span class="text-slate-500">Avg Rate</span>
              <span class="font-medium text-slate-700">{{ formatPercent(summary?.breakdown.fd.metrics?.avgRate ?? 0) }}</span>
            </div>
            <div v-if="summary?.breakdown.fd.metrics?.nextMaturityDate" class="flex justify-between">
              <span class="text-slate-500">Next Maturity</span>
              <span class="font-medium text-slate-700">
                {{ new Date(summary.breakdown.fd.metrics.nextMaturityDate + 'T00:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) }}
              </span>
            </div>
          </div>
        </article>

        <!-- Crypto -->
        <article
          class="cursor-pointer rounded-xl border border-slate-200 bg-white p-5 shadow-sm transition hover:border-violet-300 hover:shadow-md"
          @click="$router.push('/crypto')"
        >
          <div class="mb-3 flex items-center justify-between">
            <div class="flex items-center gap-2">
              <span class="inline-block h-3 w-3 rounded-full bg-violet-500"></span>
              <h3 class="font-semibold text-slate-900">Crypto</h3>
              <span class="text-xs text-slate-400">({{ summary?.breakdown.crypto.metrics?.coinCount ?? 0 }} coins)</span>
            </div>
            <span class="rounded-full bg-violet-50 px-2.5 py-0.5 text-xs font-medium text-violet-700">
              {{ formatPercent(summary?.breakdown.crypto.percentOfTotal ?? 0) }}
            </span>
          </div>
          <p class="text-xl font-bold text-slate-900">{{ formatCurrency(summary?.breakdown.crypto.valueUSD ?? 0, 'USD') }}</p>
          <div class="mt-3 space-y-1.5 border-t border-slate-100 pt-3 text-sm">
            <div class="flex justify-between">
              <span class="text-slate-500">Invested</span>
              <span class="font-medium text-slate-700">{{ formatCurrency(summary?.breakdown.crypto.metrics?.totalInvestedUSD ?? 0, 'USD') }}</span>
            </div>
            <div class="flex justify-between">
              <span class="text-slate-500">P&L</span>
              <span class="font-semibold" :class="(summary?.breakdown.crypto.metrics?.plUSD ?? 0) >= 0 ? 'text-emerald-600' : 'text-red-600'">
                {{ formatCurrency(summary?.breakdown.crypto.metrics?.plUSD ?? 0, 'USD') }}
                ({{ formatPercent(summary?.breakdown.crypto.metrics?.plPercent ?? 0) }})
              </span>
            </div>
            <div v-if="summary?.breakdown.crypto.metrics?.topPerformer" class="flex justify-between">
              <span class="text-slate-500">Top</span>
              <span class="font-medium text-emerald-600">
                {{ summary.breakdown.crypto.metrics.topPerformer.ticker }}
                ({{ formatPercent(summary.breakdown.crypto.metrics.topPerformer.plPercent) }})
              </span>
            </div>
            <div v-if="summary?.breakdown.crypto.metrics?.worstPerformer" class="flex justify-between">
              <span class="text-slate-500">Worst</span>
              <span class="font-medium text-red-600">
                {{ summary.breakdown.crypto.metrics.worstPerformer.ticker }}
                ({{ formatPercent(summary.breakdown.crypto.metrics.worstPerformer.plPercent) }})
              </span>
            </div>
          </div>
        </article>
      </section>
    </section>
  </main>
</template>
