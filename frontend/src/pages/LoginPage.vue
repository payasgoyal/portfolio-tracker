<script lang="ts">
import { defineComponent } from 'vue';
import { supabase } from '../lib/supabase';
import { useAuthStore } from '../store/authStore';

export default defineComponent({
  name: 'LoginPage',
  data() {
    return {
      isSignup: false,
      email: '',
      password: '',
      confirmPassword: '',
      loading: false,
      error: '' as string,
      successMessage: '' as string,
    };
  },
  methods: {
    async submitLogin(): Promise<void> {
      this.loading = true;
      this.error = '';
      this.successMessage = '';
      const authStore = useAuthStore();

      try {
        await authStore.login(this.email, this.password);
        this.$router.push('/');
      } catch (error) {
        this.error = error instanceof Error ? error.message : 'Login failed';
      } finally {
        this.loading = false;
      }
    },
    async submitSignup(): Promise<void> {
      this.loading = true;
      this.error = '';
      this.successMessage = '';

      if (this.password !== this.confirmPassword) {
        this.error = 'Passwords do not match';
        this.loading = false;
        return;
      }

      if (this.password.length < 6) {
        this.error = 'Password must be at least 6 characters';
        this.loading = false;
        return;
      }

      try {
        const { error } = await supabase.auth.signUp({
          email: this.email,
          password: this.password,
        });

        if (error) throw error;

        this.successMessage = 'Account created! Please check your email to confirm your account.';
        this.email = '';
        this.password = '';
        this.confirmPassword = '';
        setTimeout(() => {
          this.isSignup = false;
        }, 2000);
      } catch (error) {
        this.error = error instanceof Error ? error.message : 'Signup failed';
      } finally {
        this.loading = false;
      }
    },
    toggleMode(): void {
      this.isSignup = !this.isSignup;
      this.error = '';
      this.successMessage = '';
      this.email = '';
      this.password = '';
      this.confirmPassword = '';
    },
    async signInWithGoogle(): Promise<void> {
      this.loading = true;
      this.error = '';
      try {
        const { error } = await supabase.auth.signInWithOAuth({
          provider: 'google',
          options: {
            redirectTo: `${window.location.origin}/auth/callback`,
          },
        });
        if (error) throw error;
      } catch (error) {
        this.error = error instanceof Error ? error.message : 'Google sign-in failed';
        this.loading = false;
      }
    },
  },
});
</script>

<template>
  <main class="flex min-h-screen items-center justify-center bg-slate-100 px-4">
    <section class="w-full max-w-sm rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
      <h1 class="text-xl font-semibold text-slate-900">Portfolio Tracker</h1>
      <p class="mt-1 text-sm text-slate-600">{{ isSignup ? 'Create a new account' : 'Sign in to access your portfolio dashboard' }}</p>

      <form class="mt-5 space-y-3" @submit.prevent="isSignup ? submitSignup() : submitLogin()">
        <label class="block">
          <span class="mb-1 block text-sm text-slate-700">Email</span>
          <input
            v-model="email"
            type="email"
            required
            placeholder="you@example.com"
            class="w-full rounded-md border border-slate-300 px-3 py-2 outline-none ring-slate-400 focus:ring-2"
          />
        </label>

        <label class="block">
          <span class="mb-1 block text-sm text-slate-700">Password</span>
          <input
            v-model="password"
            type="password"
            required
            :minlength="isSignup ? 6 : 1"
            class="w-full rounded-md border border-slate-300 px-3 py-2 outline-none ring-slate-400 focus:ring-2"
          />
        </label>

        <label v-if="isSignup" class="block">
          <span class="mb-1 block text-sm text-slate-700">Confirm Password</span>
          <input
            v-model="confirmPassword"
            type="password"
            required
            minlength="6"
            class="w-full rounded-md border border-slate-300 px-3 py-2 outline-none ring-slate-400 focus:ring-2"
          />
        </label>

        <p v-if="error" class="text-sm text-rose-600">{{ error }}</p>
        <p v-if="successMessage" class="text-sm text-emerald-600">{{ successMessage }}</p>

        <button
          type="submit"
          :disabled="loading"
          class="w-full rounded-md bg-slate-900 px-3 py-2 text-white disabled:cursor-not-allowed disabled:opacity-60"
        >
          {{ loading ? (isSignup ? 'Creating account...' : 'Signing in...') : (isSignup ? 'Create Account' : 'Login') }}
        </button>
      </form>

      <div v-if="!isSignup" class="mt-4 border-t border-slate-200 pt-4">
        <button
          type="button"
          :disabled="loading"
          @click="signInWithGoogle"
          class="w-full flex items-center justify-center gap-2 rounded-md border border-slate-300 bg-white px-3 py-2 text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60"
        >
          <svg class="h-5 w-5" viewBox="0 0 24 24" fill="currentColor">
            <path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" fill="#4285F4"/>
            <path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853"/>
            <path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" fill="#FBBC05"/>
            <path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" fill="#EA4335"/>
          </svg>
          {{ loading ? 'Signing in...' : 'Sign in with Google' }}
        </button>
      </div>

      <div class="mt-4 border-t border-slate-200 pt-4 text-center">
        <p class="text-sm text-slate-600">
          {{ isSignup ? 'Already have an account?' : "Don't have an account?" }}
          <button
            type="button"
            class="font-medium text-blue-600 hover:text-blue-800"
            @click="toggleMode"
          >
            {{ isSignup ? 'Login' : 'Sign up' }}
          </button>
        </p>
      </div>
    </section>
  </main>
</template>
