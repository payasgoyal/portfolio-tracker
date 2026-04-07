import { createApp } from 'vue';
import App from './App.vue';
import router from './router';
import { pinia } from './store';
import { useAuthStore } from './store/authStore';
import './style.css';

const app = createApp(App);
app.use(pinia);
app.use(router);

const authStore = useAuthStore();
authStore.loadFromStorage();

app.mount('#app');
