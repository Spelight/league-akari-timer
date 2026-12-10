import 'reflect-metadata'
import '@renderer-shared/assets/css/tailwind.css'
import '@renderer-shared/assets/css/base-styles.css'
import '@renderer-shared/assets/css/theme-system.css'
import { i18next } from '@renderer-shared/i18n'
import I18nextVue from 'i18next-vue'
import { createPinia } from 'pinia'
import { createApp } from 'vue'
import Providers from './Providers.vue'
import { manager } from './shards'
import './styles.css'

try {
  const app = createApp(Providers).use(createPinia()).use(I18nextVue, { i18next }).use(manager)
  await manager.setup()
  app.mount('#app')
} catch (error) {
  console.error('Akari Analyzer failed to load', error)
  document.getElementById('app')!.textContent =
    '分析工具加载失败，请关闭后重新启动。 / Unable to load. Please restart Akari Analyzer.'
}
