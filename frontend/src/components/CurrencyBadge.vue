<script lang="ts">
import { defineComponent } from 'vue';
import { formatCurrency } from '../utils/format';

export default defineComponent({
  name: 'CurrencyBadge',
  props: {
    currency: {
      type: String as () => 'USD' | 'HKD' | 'INR',
      required: true,
    },
    value: {
      type: Number,
      required: true,
    },
  },
  computed: {
    label(): string {
      return formatCurrency(this.value, this.currency);
    },
  },
});
</script>

<template>
  <span class="inline-flex rounded-full bg-slate-100 px-2 py-1 text-xs font-medium text-slate-700">
    {{ label }}
  </span>
</template>
