<script lang="ts">
import { defineComponent } from 'vue';

export default defineComponent({
  name: 'ErrorBanner',
  props: {
    message: {
      type: String,
      required: true,
    },
  },
});
</script>

<template>
  <div class="rounded-md border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">
    {{ message }}
  </div>
</template>
