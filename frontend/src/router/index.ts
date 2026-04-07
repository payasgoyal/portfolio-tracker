import { createRouter, createWebHistory } from 'vue-router';
import { supabase } from '../lib/supabase';
import AuthCallbackPage from '../pages/AuthCallbackPage.vue';
import CryptoPage from '../pages/CryptoPage.vue';
import DashboardPage from '../pages/DashboardPage.vue';
import FdCurrencyRiskPage from '../pages/FdCurrencyRiskPage.vue';
import FdPage from '../pages/FdPage.vue';
import GoldPage from '../pages/GoldPage.vue';
import LoginPage from '../pages/LoginPage.vue';
import ScenariosPage from '../pages/ScenariosPage.vue';
import SettingsPage from '../pages/SettingsPage.vue';
import StocksPage from '../pages/StocksPage.vue';

const router = createRouter({
  history: createWebHistory(),
  routes: [
    { path: '/login', component: LoginPage },
    { path: '/auth/callback', component: AuthCallbackPage },
    { path: '/', component: DashboardPage, meta: { requiresAuth: true } },
    { path: '/gold', component: GoldPage, meta: { requiresAuth: true } },
    { path: '/stocks', component: StocksPage, meta: { requiresAuth: true } },
    { path: '/fd/currency-risk', component: FdCurrencyRiskPage, meta: { requiresAuth: true } },
    { path: '/fd', component: FdPage, meta: { requiresAuth: true } },
    { path: '/crypto', component: CryptoPage, meta: { requiresAuth: true } },
    { path: '/scenarios', component: ScenariosPage, meta: { requiresAuth: true } },
    { path: '/settings', component: SettingsPage, meta: { requiresAuth: true } },
  ],
});

router.beforeEach(async (to, _from, next) => {
  const { data: { session } } = await supabase.auth.getSession();

  if (to.meta.requiresAuth && !session) {
    next('/login');
    return;
  }

  if (to.path === '/login' && session) {
    next('/');
    return;
  }

  next();
});

export default router;
