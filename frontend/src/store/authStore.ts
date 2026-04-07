import { defineStore } from 'pinia';
import { supabase } from '../lib/supabase';

interface AuthState {
  accessToken: string | null;
  email: string | null;
}

export const useAuthStore = defineStore('auth', {
  state: (): AuthState => ({
    accessToken: null,
    email: null,
  }),
  getters: {
    isAuthenticated: (state) => !!state.accessToken,
  },
  actions: {
    async login(email: string, password: string): Promise<void> {
      const { data, error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) throw new Error(error.message);

      this.accessToken = data.session?.access_token ?? null;
      this.email = data.user?.email ?? null;
    },
    async logout(): Promise<void> {
      await supabase.auth.signOut();
      this.accessToken = null;
      this.email = null;
    },
    async loadFromStorage(): Promise<void> {
      const { data: { session } } = await supabase.auth.getSession();
      if (session) {
        this.accessToken = session.access_token;
        this.email = session.user?.email ?? null;
      }
    },
  },
});
