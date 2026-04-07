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
import { defineComponent, type PropType } from 'vue';
import api from '../api';

ChartJS.register(LineElement, PointElement, LinearScale, CategoryScale, Filler, Tooltip, Legend);

type AssetKey = 'gold' | 'stocks' | 'fd' | 'crypto';

interface HistoryResponse {
  dates: string[];
  series: Record<AssetKey | 'total', number[]>;
}

export default defineComponent({
  name: 'AssetGrowthChart',
  components: { Line },
  props: {
    assetKey: { type: String as PropType<AssetKey>, required: true },
    color: { type: String, default: '#3b82f6' },
    label: { type: String, default: 'Value' },
  },
  data() {
    return {
      period: '3m',
      loading: false,
      history: null as HistoryResponse | null,
    };
  },
  computed: {
    chartData() {
      if (!this.history || this.history.dates.length === 0) {
        return { labels: [], datasets: [] };
      }

      const labels = this.history.dates.map((d) => {
        const date = new Date(d + 'T00:00:00');
        return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
      });

      const assetValues = this.history.series[this.assetKey] ?? [];

      return {
        labels,
        datasets: [
          {
            label: this.label,
            data: assetValues,
            borderColor: this.color,
            backgroundColor: this.color + '12',
            borderWidth: 2,
            fill: true,
            tension: 0.3,
            pointRadius: 0,
            pointHitRadius: 10,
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
              label: (ctx: { dataset: { label?: string }; parsed: { y: number | null } }) =>
                `${ctx.dataset.label}: $${(ctx.parsed.y ?? 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`,
            },
          },
        },
        scales: {
          x: {
            grid: { display: false },
            ticks: { maxRotation: 0, maxTicksLimit: 6, font: { size: 11 }, color: '#94a3b8' },
          },
          y: {
            grid: { color: 'rgba(148, 163, 184, 0.1)' },
            ticks: {
              callback: (val: number | string) => '$' + Number(val).toLocaleString(),
              font: { size: 11 },
              color: '#94a3b8',
            },
          },
        },
      };
    },
  },
  mounted() {
    this.fetchHistory();
  },
  methods: {
    async fetchHistory(): Promise<void> {
      this.loading = true;
      try {
        const { data } = await api.get<HistoryResponse>(`/portfolio/history?period=${this.period}`);
        this.history = data;
      } catch {
        this.history = null;
      } finally {
        this.loading = false;
      }
    },
    async setPeriod(p: string): Promise<void> {
      this.period = p;
      await this.fetchHistory();
    },
  },
});
</script>

<template>
  <article class="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
    <div class="mb-4 flex items-center justify-between">
      <h2 class="text-base font-semibold text-slate-900">{{ label }} Value Over Time (USD)</h2>
      <div class="flex gap-1">
        <button
          v-for="p in ['1m', '3m', '6m', '1y']"
          :key="p"
          class="rounded-md px-3 py-1.5 text-xs font-medium transition"
          :class="period === p ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'"
          @click="setPeriod(p)"
        >
          {{ p.toUpperCase() }}
        </button>
      </div>
    </div>
    <div class="relative" style="height: 260px">
      <p v-if="loading" class="absolute inset-0 flex items-center justify-center text-sm text-slate-400">
        Loading chart...
      </p>
      <Line
        v-else-if="history && history.dates.length > 0"
        :data="chartData"
        :options="chartOptions"
      />
      <p v-else class="absolute inset-0 flex items-center justify-center text-sm text-slate-400">
        No historical data available
      </p>
    </div>
  </article>
</template>
