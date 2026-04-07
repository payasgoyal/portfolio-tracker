import { defineStore } from 'pinia';
import api from '../api';
import type { PortfolioSummary } from '../types/portfolio';

interface PortfolioState {
  summary: PortfolioSummary | null;
  loading: boolean;
  error: string | null;
}

export const usePortfolioStore = defineStore('portfolio', {
  state: (): PortfolioState => ({
    summary: null,
    loading: false,
    error: null,
  }),
  actions: {
    async fetchSummary(): Promise<void> {
      this.loading = true;
      this.error = null;
      try {
        const { data } = await api.get<PortfolioSummary>('/portfolio/summary');
        this.summary = data;
      } catch (error) {
        this.error =
          error instanceof Error ? error.message : 'Failed to fetch portfolio summary';
      } finally {
        this.loading = false;
      }
    },
  },
});
