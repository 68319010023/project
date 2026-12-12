import { onMounted, onBeforeUnmount } from 'vue'

// Touch browsers can delay :active until the tap is released. Delegate once so
// cards in dialogs and dynamically loaded lists also respond on contact.
export function useCardPress() {
  let pressedCard = null

  function release(event) {
    if (event?.isPrimary === false) return
    pressedCard?.removeAttribute('data-touch-pressed')
    pressedCard = null
  }

  function press(event) {
    if (!event.isPrimary || event.pointerType === 'mouse' || event.button !== 0) return
    release()
    if (!(event.target instanceof Element)) return
    const target = event.target.closest('.interactive-card, button, a, input, select, textarea')
    if (!target?.matches('.interactive-card')) return
    if (target.matches(':disabled, [aria-disabled="true"], input:disabled + .interactive-card')) return
    pressedCard = target
    pressedCard.setAttribute('data-touch-pressed', '')
  }

  onMounted(() => {
    window.addEventListener('pointerdown', press, true)
    window.addEventListener('pointerup', release, true)
    window.addEventListener('pointercancel', release, true)
    window.addEventListener('blur', release)
  })

  onBeforeUnmount(() => {
    release()
    window.removeEventListener('pointerdown', press, true)
    window.removeEventListener('pointerup', release, true)
    window.removeEventListener('pointercancel', release, true)
    window.removeEventListener('blur', release)
  })
}
