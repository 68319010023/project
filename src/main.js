import { createApp } from 'vue'
import App from './App.vue'
import router from './router'
import './style.css'
import { useAuth } from './composables/useAuth'
import { initTheme } from './composables/useTheme'

initTheme()

const app = createApp(App)

app.config.errorHandler = (err, instance, info) => {
  const componentName =
    instance?.$options?.name || instance?.$?.type?.__name || 'AnonymousComponent'
  console.error('[Vue error]', { component: componentName, info, err })

  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent('app:error', {
        detail: {
          message: err instanceof Error ? err.message : String(err),
          component: componentName,
          info,
        },
      })
    )
  }
}

if (typeof window !== 'undefined') {
  window.addEventListener('unhandledrejection', (event) => {
    console.error('[Unhandled rejection]', event.reason)
  })
}

const prefersReducedMotion = () =>
  typeof window !== 'undefined' &&
  window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

app.directive('reveal', {
  mounted(el) {
    if (prefersReducedMotion() || typeof IntersectionObserver === 'undefined') {
      el.classList.add('reveal', 'is-visible')
      return
    }

    el.classList.add('reveal')
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add('is-visible')
            observer.unobserve(entry.target)
          }
        })
      },
      { threshold: 0 }
    )
    el._revealObserver = observer
    observer.observe(el)
  },
  unmounted(el) {
    el._revealObserver?.disconnect()
    delete el._revealObserver
  },
})

const { initAuth } = useAuth()

initAuth()
  .catch((err) => {
    console.error('initAuth failed during bootstrap:', err)
  })
  .finally(() => {
    app.use(router).mount('#app')
  })
