<script setup lang="ts">
const props = defineProps<{
  modelValue: string
  chips: Array<{ tag: string, label: string, count: number }>
}>()

const emit = defineEmits<{
  'update:modelValue': [value: string]
}>()

const listEl = ref<HTMLElement | null>(null)
const canScrollLeft = ref(false)
const canScrollRight = ref(false)

function select(tag: string) {
  emit('update:modelValue', tag)
}

function isPressed(tag: string) {
  return props.modelValue === tag
}

function updateScrollFades() {
  const list = listEl.value
  if (!list || !import.meta.client) {
    canScrollLeft.value = false
    canScrollRight.value = false
    return
  }
  // Desktop wraps; fades are mobile-only affordances.
  if (window.matchMedia('(min-width: 768px)').matches) {
    canScrollLeft.value = false
    canScrollRight.value = false
    return
  }
  const maxScroll = list.scrollWidth - list.clientWidth
  if (maxScroll <= 1) {
    canScrollLeft.value = false
    canScrollRight.value = false
    return
  }
  // Leading list padding + scroll-snap park the resting start at offsetLeft of
  // the first chip (typically 4px), not 0. Treat that rest position as "at start"
  // so fade-left is not wrongly shown before the user scrolls.
  const startOffset = Math.max(0, (list.firstElementChild as HTMLElement | null)?.offsetLeft ?? 0)
  canScrollLeft.value = list.scrollLeft > startOffset + 1
  canScrollRight.value = list.scrollLeft < maxScroll - 1
}

function isFullyVisibleInList(el: HTMLElement, list: HTMLElement) {
  const listRect = list.getBoundingClientRect()
  const elRect = el.getBoundingClientRect()
  return elRect.left >= listRect.left - 1 && elRect.right <= listRect.right + 1
}

/**
 * Keep the pressed chip on-screen on mobile.
 * Prefer `auto` on mount so hydration / tests are not racing a smooth scroll
 * that can leave `scrollLeft > 0` (and fade-left) after the list should be at rest.
 */
function scrollPressedIntoView(behavior: ScrollBehavior = 'auto') {
  const list = listEl.value
  if (!list || window.matchMedia('(min-width: 768px)').matches)
    return
  const pressed = list.querySelector<HTMLElement>('button[aria-pressed="true"]')
  if (!pressed || isFullyVisibleInList(pressed, list))
    return
  pressed.scrollIntoView({ inline: 'center', block: 'nearest', behavior })
}

function scheduleScrollFadeUpdate() {
  requestAnimationFrame(() => updateScrollFades())
}

/** Keep keyboard-focused chips on-screen at desktop widths (wrap / sticky header). */
function onChipFocus(event: FocusEvent) {
  const target = event.currentTarget
  if (!(target instanceof HTMLElement))
    return
  if (!window.matchMedia('(min-width: 768px)').matches)
    return
  target.scrollIntoView({ block: 'nearest', inline: 'nearest' })
}

watch(() => props.modelValue, async () => {
  await nextTick()
  // User-driven filter changes can smooth-scroll; refresh fades after motion settles.
  scrollPressedIntoView('smooth')
  updateScrollFades()
  const list = listEl.value
  if (list) {
    const onEnd = () => {
      updateScrollFades()
      list.removeEventListener('scrollend', onEnd)
    }
    list.addEventListener('scrollend', onEnd)
  }
  scheduleScrollFadeUpdate()
})

watch(() => props.chips, async () => {
  await nextTick()
  updateScrollFades()
}, { deep: true })

onMounted(() => {
  listEl.value?.addEventListener('scroll', updateScrollFades, { passive: true })
  window.addEventListener('resize', updateScrollFades)
  // Measure first. Only nudge if the pressed chip is clipped, and never with smooth
  // scrolling on mount (that raced the Playwright fade assertion).
  updateScrollFades()
  scrollPressedIntoView('auto')
  scheduleScrollFadeUpdate()
})

onBeforeUnmount(() => {
  listEl.value?.removeEventListener('scroll', updateScrollFades)
  window.removeEventListener('resize', updateScrollFades)
})
</script>

<template>
  <nav
    class="prompt-chips animated-section"
    :class="{
      'prompt-chips--fade-left': canScrollLeft,
      'prompt-chips--fade-right': canScrollRight,
    }"
    aria-label="Filter prompts by tag"
  >
    <ul ref="listEl" class="prompt-chips__list">
      <li>
        <button
          type="button"
          class="prompt-chip"
          :aria-pressed="isPressed('all')"
          @focus="onChipFocus"
          @click="select('all')"
        >
          All
        </button>
      </li>
      <li v-for="chip in chips" :key="chip.tag">
        <button
          type="button"
          class="prompt-chip"
          :aria-pressed="isPressed(chip.tag)"
          @focus="onChipFocus"
          @click="select(chip.tag)"
        >
          {{ chip.label }}
          <span class="prompt-chip__count">{{ chip.count }}</span>
        </button>
      </li>
    </ul>
  </nav>
</template>

<style scoped>
.prompt-chips {
  margin: 36px 0 32px;
}

.prompt-chips__list {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
  justify-content: center;
  margin: 0;
  padding: 0;
  list-style: none;
}

.prompt-chip {
  font: inherit;
  font-size: 0.75rem;
  font-weight: 500;
  letter-spacing: 0.5px;
  line-height: 1.6;
  padding: 0.25rem 0.65rem;
  border-radius: 9999px;
  cursor: pointer;
  border: 1px solid rgb(209 213 219);
  background: rgb(249 250 251);
  color: rgb(55 65 81);
  transition: color 0.15s ease, background-color 0.15s ease, border-color 0.15s ease;
  min-height: 28px;
}

.prompt-chip__count {
  opacity: 0.8;
  margin-left: 4px;
  font-weight: 400;
}

.prompt-chip:hover {
  border-color: rgb(var(--color-primary));
  color: rgb(var(--color-primary));
}

.prompt-chip:focus-visible {
  outline: 3px solid rgb(var(--color-primary));
  outline-offset: 2px;
}

.prompt-chip[aria-pressed="true"] {
  background: rgb(var(--color-primary-fill));
  border-color: rgb(var(--color-primary-fill));
  color: #fff;
}

.dark .prompt-chip {
  border-color: rgb(75 85 99);
  background: rgb(30 41 59);
  color: rgb(243 244 246);
}

.dark .prompt-chip:hover {
  border-color: rgb(var(--color-primary));
  color: rgb(var(--color-primary));
}

.dark .prompt-chip[aria-pressed="true"] {
  background: rgb(var(--color-primary-fill));
  border-color: rgb(var(--color-primary-fill));
  color: #fff;
}

@media (max-width: 767px) {
  .prompt-chips {
    position: relative;
    margin: 12px 0 14px;
  }

  .prompt-chips::before,
  .prompt-chips::after {
    content: '';
    position: absolute;
    top: 0;
    bottom: 0;
    width: 20px;
    z-index: 1;
    pointer-events: none;
    opacity: 0;
    transition: opacity 0.15s ease;
  }

  .prompt-chips--fade-left::before,
  .prompt-chips--fade-right::after {
    opacity: 1;
  }

  .prompt-chips::before {
    left: 0;
    background: linear-gradient(to right, var(--bg, #f3f5f4), transparent);
  }

  .prompt-chips::after {
    right: 0;
    background: linear-gradient(to left, var(--bg, #f3f5f4), transparent);
  }

  .dark .prompt-chips::before {
    background: linear-gradient(to right, var(--bg, #091a28), transparent);
  }

  .dark .prompt-chips::after {
    background: linear-gradient(to left, var(--bg, #091a28), transparent);
  }

  .prompt-chips__list {
    flex-wrap: nowrap;
    justify-content: flex-start;
    overflow-x: auto;
    overflow-y: hidden;
    gap: 8px;
    padding: 0 4px;
    scroll-snap-type: x proximity;
    -webkit-overflow-scrolling: touch;
    scrollbar-width: none;
  }

  .prompt-chips__list::-webkit-scrollbar {
    display: none;
  }

  .prompt-chips__list > li {
    flex: 0 0 auto;
    scroll-snap-align: start;
  }

  .prompt-chip {
    min-height: 44px;
    padding: 0.5rem 0.85rem;
  }

  .prompt-chip__count {
    display: none;
  }
}
</style>
