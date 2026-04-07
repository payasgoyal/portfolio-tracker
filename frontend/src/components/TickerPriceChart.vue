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

ChartJS.register(LineElement, PointElement, LinearScale, CategoryScale, Filler, Tooltip, Legend);

export default defineComponent({
  name: 'TickerPriceChart',
  components: { Line },
  props: {
    ticker: { type: String, required: true },
    dates: { type: Array as PropType<string[]>, required: true },
    prices: { type: Array as PropType<number[]>, required: true },
    color: { type: String, default: '#3b82f6' },
    currency: { type: String, default: 'USD' },
  },
  computed: {
    hasData(): boolean {
      return this.dates.length > 0 && this.prices.length > 0;
    },
    priceChange(): number {
      if (this.prices.length < 2) return 0;
      return this.prices[this.prices.length - 1] - this.prices[0];
    },
    priceChangePercent(): number {
      if (this.prices.length < 2 || this.prices[0] === 0) return 0;
      return (this.priceChange / this.prices[0]) * 100;
    },
    latestPrice(): number {
      return this.prices.length > 0 ? this.prices[this.prices.length - 1] : 0;
    },
    highPrice(): number {
      return this.prices.length > 0 ? Math.max(...this.prices) : 0;
    },
    lowPrice(): number {
      return this.prices.length > 0 ? Math.min(...this.prices) : 0;
    },
    trendColor(): string {
      return this.priceChange >= 0 ? '#10b981' : '#ef4444';
    },
    chartData() {
      const labels = this.dates.map((d) => {
        const date = new Date(d + 'T00:00:00');
        return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
      });

      return {
        labels,
        datasets: [
          {
            label: this.ticker,
            data: this.prices,
            borderColor: this.trendColor,
            backgroundColor: this.trendColor + '10',
            borderWidth: 2,
            fill: true,
            tension: 0.3,
            pointRadius: 0,
            pointHitRadius: 8,
          },
        ],
      };
    },
    chartOptions() {
      const curr = this.currency;
      return {
        responsive: true,
        maintainAspectRatio: false,
        interaction: { mode: 'index' as const, intersect: false },
        plugins: {
          legend: { display: false },
          tooltip: {
            callbacks: {
              label: (ctx: { parsed: { y: number | null } }) =>
                `${curr} ${(ctx.parsed.y ?? 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`,
            },
          },
        },
        scales: {
          x: {
            grid: { display: false },
            ticks: { maxRotation: 0, maxTicksLimit: 4, font: { size: 10 }, color: '#94a3b8' },
          },
          y: {
            grid: { color: 'rgba(148, 163, 184, 0.08)' },
            ticks: {
              callback: (val: number | string) => Number(val).toLocaleString(),
              font: { size: 10 },
              color: '#94a3b8',
              maxTicksLimit: 5,
            },
          },
        },
      };
    },
  },
});
</script>

<template>
  <article class="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
    <div class="mb-3 flex items-start justify-between">
      <div>
        <h3 class="text-sm font-bold text-slate-900">{{ ticker }}</h3>
        <p class="text-lg font-bold text-slate-900">
          {{ currency }} {{ latestPrice.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) }}
        </p>
      </div>
      <div class="text-right">
        <span
          class="inline-block rounded-full px-2 py-0.5 text-xs font-semibold"
          :class="priceChange >= 0 ? 'bg-emerald-50 text-emerald-700' : 'bg-red-50 text-red-700'"
        >
          {{ priceChange >= 0 ? '+' : '' }}{{ priceChangePercent.toFixed(2) }}%
        </span>
        <p class="mt-1 text-xs text-slate-400">
          H: {{ highPrice.toLocaleString('en-US', { maximumFractionDigits: 2 }) }}
          &middot;
          L: {{ lowPrice.toLocaleString('en-US', { maximumFractionDigits: 2 }) }}
        </p>
      </div>
    </div>
    <div v-if="hasData" style="height: 160px">
      <Line :data="chartData" :options="chartOptions" />
    </div>
    <p v-else class="flex h-[160px] items-center justify-center text-xs text-slate-400">
      No price data available
    </p>
  </article>
</template>
