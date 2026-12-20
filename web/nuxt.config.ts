import { defineNuxtConfig } from 'nuxt/config'

export default defineNuxtConfig({
  compatibilityDate: '2025-07-15',
  devtools: { enabled: false },
  modules: ['@element-plus/nuxt'],
  elementPlus: {
    defaultLocale: 'zh-cn',
    themes: ['dark'],
    // Sidebar icons are imported directly. Do not register the full icon set.
    icon: false,
  },
  runtimeConfig: {
    public: {
      // Runtime override: NUXT_PUBLIC_API_BASE. The web app does not import api/.
      apiBase: '',
    },
  },
  routeRules: {
    '/admin': { ssr: false },
    '/admin/**': { ssr: false },
  },
})
