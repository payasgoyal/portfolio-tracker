<script lang="ts">
import { defineComponent } from 'vue';
import { formatCurrency } from '../utils/format';

export default defineComponent({
  name: 'StatCard',
  props: {
    title: { type: String, required: true },
    valueUSD: { type: Number, required: true },
    valueHKD: { type: Number, required: true },
    valueINR: { type: Number, required: true },
  },
  methods: {
    formatCurrency,
  },
});
</script>

<template>
  <article class="rounded-xl bg-white p-4 shadow-sm">
    <p class="text-sm text-slate-500">{{ title }}</p>
    <div class="mt-2 space-y-1">
      <p class="font-semibold">{{ formatCurrency(valueUSD, 'USD') }}</p>
      <p class="text-sm text-slate-600">{{ formatCurrency(valueHKD, 'HKD') }}</p>
      <p class="text-sm text-slate-600">{{ formatCurrency(valueINR, 'INR') }}</p>
    </div>
  </article>
</template>
