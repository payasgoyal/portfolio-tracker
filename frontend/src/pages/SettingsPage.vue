<script lang="ts">
import { defineComponent } from 'vue';
import { supabase } from '../lib/supabase';
import { useMarketStore } from '../store/marketStore';
import { usePortfolioStore } from '../store/portfolioStore';

export default defineComponent({
  name: 'SettingsPage',
  data() {
    return {
      newPassword: '',
      message: '',
      error: '',
      loading: false,
    };
  },
  methods: {
    async changePassword(): Promise<void> {
      this.loading = true;
      this.message = '';
      this.error = '';
      try {
        const { error } = await supabase.auth.updateUser({ password: this.newPassword });
        if (error) throw error;
        this.message = 'Password updated successfully.';
        this.newPassword = '';
      } catch (error) {
        this.error = error instanceof Error ? error.message : 'Failed to change password';
      } finally {
        this.loading = false;
      }
    },
    async forceRefreshAll(): Promise<void> {
      const marketStore = useMarketStore();
      const portfolioStore = usePortfolioStore();
      await marketStore.refresh();
      await portfolioStore.fetchSummary();
      this.message = 'Data refreshed successfully.';
    },
  },
});
</script>

<template>
  <main class="min-h-screen bg-slate-100 px-4 py-6">
    <section class="mx-auto max-w-3xl space-y-4">
      <header class="flex items-center justify-between">
        <h1 class="text-2xl font-semibold">Settings</h1>
        <router-link class="rounded-md bg-white px-3 py-2 text-sm shadow-sm" to="/">Back</router-link>
      </header>

      <section class="rounded-xl bg-white p-4 shadow-sm">
        <h2 class="text-lg font-semibold">Change Password</h2>
        <form class="mt-3 grid gap-3 md:grid-cols-2" @submit.prevent="changePassword">
          <input
            v-model="newPassword"
            type="password"
            required
            minlength="6"
            class="rounded-md border border-slate-300 px-3 py-2"
            placeholder="New password"
          />
          <button type="submit" :disabled="loading" class="rounded-md bg-slate-900 px-3 py-2 text-sm text-white">
            {{ loading ? 'Updating...' : 'Update Password' }}
          </button>
        </form>
      </section>

      <section class="rounded-xl bg-white p-4 shadow-sm">
        <h2 class="text-lg font-semibold">API Data Sources</h2>
        <ul class="mt-3 list-disc space-y-1 pl-6 text-sm text-slate-700">
          <li>Gold: Yahoo Finance (GC=F)</li>
          <li>Stocks: yahoo-finance2 package</li>
          <li>Crypto: Yahoo Finance</li>
          <li>FX: Frankfurter API</li>
        </ul>
      </section>

      <section class="rounded-xl bg-white p-4 shadow-sm">
        <h2 class="text-lg font-semibold">Force Refresh</h2>
        <button class="mt-3 rounded-md bg-blue-600 px-3 py-2 text-sm text-white" @click="forceRefreshAll">
          Force Refresh All Data
        </button>
      </section>

      <p v-if="message" class="text-sm text-emerald-600">{{ message }}</p>
      <p v-if="error" class="text-sm text-rose-600">{{ error }}</p>
    </section>
  </main>
</template>
