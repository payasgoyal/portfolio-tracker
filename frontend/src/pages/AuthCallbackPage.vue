<script lang="ts">
import { defineComponent } from 'vue';
import { supabase } from '../lib/supabase';
import { useAuthStore } from '../store/authStore';

export default defineComponent({
  name: 'AuthCallbackPage',
  data() {
    return {
      loading: true,
      error: '',
    };
  },
  async mounted() {
    try {
      const authStore = useAuthStore();
      
      // Get the session from the URL hash (Supabase OAuth redirect)
      const { data: { session }, error } = await supabase.auth.getSession();
      
      if (error || !session) {
        throw new Error('OAuth callback failed - no session');
      }
      
      // Update auth store
      authStore.accessToken = session.access_token;
      authStore.email = session.user?.email ?? null;
      
      // Redirect to dashboard
      this.$router.push('/');
    } catch (error) {
      this.error = error instanceof Error ? error.message : 'Authentication failed';
      this.loading = false;
      
      // Redirect to login after 3 seconds
      setTimeout(() => {
        this.$router.push('/login');
      }, 3000);
    }
  },
});
</script>

<template>
  <main class="flex min-h-screen items-center justify-center bg-slate-100">
    <div class="text-center">
      <div v-if="loading" class="space-y-4">
        <div class="h-12 w-12 animate-spin rounded-full border-4 border-slate-300 border-t-slate-900 mx-auto"></div>
        <p class="text-slate-600">Completing sign in...</p>
      </div>
      <div v-else class="space-y-4">
        <p class="text-rose-600 font-medium">{{ error }}</p>
        <p class="text-sm text-slate-600">Redirecting to login...</p>
      </div>
    </div>
  </main>
</template>
