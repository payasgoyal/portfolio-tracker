import { defineStore } from 'pinia';
import api from '../api';
import type { MarketRefreshResponse } from '../types/market';

interface MarketState {
  gold: MarketRefreshResponse['gold'] | null;
  stocks: MarketRefreshResponse['stocks'];
  crypto: MarketRefreshResponse['crypto'];
  fx: MarketRefreshResponse['fx'] | null;
  refreshedAt: string | null;
  loading: boolean;
  error: string | null;
}

export const useMarketStore = defineStore('market', {
  state: (): MarketState => ({
    gold: null,
    stocks: {},
    crypto: {},
    fx: null,
    refreshedAt: null,
    loading: false,
    error: null,
  }),
  getters: {
    isStale(state): boolean {
      if (!state.refreshedAt) {
        return true;
      }

      const thirtyMinutesMs = 30 * 60 * 1000;
      return Date.now() - new Date(state.refreshedAt).getTime() > thirtyMinutesMs;
    },
  },
  actions: {
    async refresh(): Promise<void> {
      this.loading = true;
      this.error = null;
      try {
        const { data } = await api.get<MarketRefreshResponse>('/market/refresh');
        this.gold = data.gold;
        this.stocks = data.stocks;
        this.crypto = data.crypto;
        this.fx = data.fx;
        this.refreshedAt = data.refreshedAt;
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Failed to refresh market data';
        this.error = message;
      } finally {
        this.loading = false;
      }
    },
  },
});
