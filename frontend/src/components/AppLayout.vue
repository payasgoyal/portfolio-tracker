<script lang="ts">
import { defineComponent } from 'vue';
import { useAuthStore } from '../store/authStore';

export default defineComponent({
  name: 'AppLayout',
  props: {
    title: {
      type: String,
      required: true,
    },
    subtitle: {
      type: String,
      default: '',
    },
  },
  methods: {
    logout(): void {
      const authStore = useAuthStore();
      authStore.logout();
      this.$router.push('/login');
    },
  },
});
</script>

<template>
  <div class="min-h-screen bg-slate-100">
    <div class="mx-auto flex max-w-7xl">
      <aside class="hidden min-h-screen w-56 border-r border-slate-200 bg-white p-4 md:block">
        <h2 class="mb-4 text-lg font-semibold">Portfolio Tracker</h2>
        <nav class="space-y-2 text-sm">
          <router-link class="block rounded-md px-3 py-2 hover:bg-slate-100" to="/">Dashboard</router-link>
          <router-link class="block rounded-md px-3 py-2 hover:bg-slate-100" to="/gold">Gold</router-link>
          <router-link class="block rounded-md px-3 py-2 hover:bg-slate-100" to="/stocks">Stocks</router-link>
          <router-link class="block rounded-md px-3 py-2 hover:bg-slate-100" to="/fd">FD</router-link>
          <router-link class="block rounded-md px-3 py-2 hover:bg-slate-100" to="/crypto">Crypto</router-link>
          <router-link class="block rounded-md px-3 py-2 hover:bg-slate-100" to="/scenarios">Scenarios</router-link>
          <router-link class="block rounded-md px-3 py-2 hover:bg-slate-100" to="/settings">Settings</router-link>
        </nav>
      </aside>

      <div class="w-full">
        <header class="border-b border-slate-200 bg-white px-4 py-3">
          <div class="flex items-center justify-between gap-3">
            <div>
              <h1 class="text-xl font-semibold text-slate-900">{{ title }}</h1>
              <p v-if="subtitle" class="text-sm text-slate-600">{{ subtitle }}</p>
            </div>
            <button class="rounded-md bg-slate-900 px-3 py-2 text-sm text-white" @click="logout">
              Logout
            </button>
          </div>
        </header>
        <main class="p-4">
          <slot />
        </main>
      </div>
    </div>
  </div>
</template>
