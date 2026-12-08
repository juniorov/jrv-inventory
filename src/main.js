import { createApp } from 'vue'
import { createPinia } from 'pinia'
import '@fontsource-variable/archivo/wdth.css'
import './style.css'
import App from './App.vue'
import router from './router'
import { useAuthStore } from './stores/auth'
import { registerSW } from 'virtual:pwa-register'

const app = createApp(App)
const pinia = createPinia()

app.use(pinia)

const authStore = useAuthStore()
authStore.init().then(() => {
  app.use(router)
  app.mount('#app')
})

// Actualización de la PWA: con registerType 'autoUpdate' la página se recarga sola
// cuando el service worker nuevo toma control. Además de la revisión normal del
// navegador, se busca una versión nueva cada vez que la app vuelve a primer plano
// (en el celular las PWAs quedan suspendidas y casi nunca se "abren" de cero).
registerSW({
  immediate: true,
  onRegisteredSW(_swUrl, registration) {
    if (!registration) return
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible' && navigator.onLine) registration.update()
    })
  },
})
