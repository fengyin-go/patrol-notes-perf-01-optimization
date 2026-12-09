import { createApp } from 'vue'

import App from './App.vue'
import router from './router'
import './styles/global.css'
import { registerSW } from './pwa/register'
import { startAutoSync } from './pwa/network-status'
import { installWindowApi } from './api/window-api'

const app = createApp(App)
app.use(router)
app.mount('#app')

installWindowApi()

// 注册 PWA Service Worker
void registerSW()

// 启动离线自动同步（每15秒检查一次）
startAutoSync(15000)