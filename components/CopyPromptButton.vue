<script setup lang="ts">
const props = defineProps<{
  prompt: string
  title: string
  slug?: string
  featured?: boolean
  /** Overrides the default `Copy prompt: ${title}` accessible name. */
  ariaLabel?: string
}>()

const copiedKey = inject<Ref<string | null>>('promptsCopiedKey', ref(null))
const liveMessage = inject<Ref<string>>('promptsLiveMessage', ref(''))

const isCopied = computed(() => copiedKey.value === props.title)

let resetTimer: ReturnType<typeof setTimeout> | null = null

onBeforeUnmount(() => {
  if (resetTimer)
    clearTimeout(resetTimer)
  // Avoid a stuck "Copied" label if the card remounts after a filter change.
  if (copiedKey.value === props.title)
    copiedKey.value = null
})

async function announceCopied() {
  // Force a live-region change so repeated copies are reannounced.
  if (liveMessage.value === 'Copied') {
    liveMessage.value = ''
    await nextTick()
  }
  liveMessage.value = 'Copied'
}

function scheduleReset() {
  if (resetTimer)
    clearTimeout(resetTimer)
  resetTimer = setTimeout(() => {
    if (copiedKey.value === props.title)
      copiedKey.value = null
    if (liveMessage.value === 'Copied')
      liveMessage.value = ''
    resetTimer = null
  }, 2000)
}

async function copyPrompt() {
  const text = props.prompt
  let ok = false

  try {
    await navigator.clipboard.writeText(text)
    ok = true
  }
  catch {
    const selection = window.getSelection()
    const id = `prompt-text-${props.slug || props.title.replace(/[^\w-]+/g, '-').toLowerCase()}`
    const block = document.getElementById(id)
    if (selection && block) {
      const range = document.createRange()
      range.selectNodeContents(block)
      selection.removeAllRanges()
      selection.addRange(range)
    }
    liveMessage.value = 'Press Ctrl+C or Cmd+C to copy'
  }

  if (!ok)
    return

  copiedKey.value = props.title
  await announceCopied()
  scheduleReset()
}
</script>

<template>
  <button
    type="button"
    class="copy-btn"
    :class="[
      featured && 'copy-btn--featured',
      isCopied && 'copy-btn--copied',
    ]"
    :aria-label="ariaLabel || `Copy prompt: ${title}`"
    @click="copyPrompt"
  >
    <svg
      v-if="!isCopied"
      class="copy-btn__icon"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      stroke-width="2"
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-hidden="true"
    >
      <rect x="9" y="9" width="13" height="13" rx="2" ry="2" />
      <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
    </svg>
    <svg
      v-else
      class="copy-btn__icon"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      stroke-width="2"
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-hidden="true"
    >
      <path d="M20 6L9 17l-5-5" />
    </svg>
    <span>{{ isCopied ? 'Copied' : 'Copy' }}</span>
  </button>
</template>

<style scoped>
.copy-btn {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font: inherit;
  font-size: 14px;
  font-weight: 600;
  letter-spacing: 0.2px;
  min-height: 36px;
  padding: 6px 12px;
  border-radius: 8px;
  cursor: pointer;
  background: #ffffff;
  color: #0d2538;
  border: 1px solid #d1d5db;
  transition: color 0.15s ease, background-color 0.15s ease, border-color 0.15s ease;
}

@media (max-width: 767px) {
  .copy-btn {
    min-height: 44px;
  }
}

.copy-btn:hover {
  border-color: rgb(var(--color-primary));
}

.copy-btn:focus-visible {
  outline: 3px solid rgb(var(--color-primary));
  outline-offset: 2px;
}

.copy-btn__icon {
  width: 16px;
  height: 16px;
  flex-shrink: 0;
}

.dark .copy-btn {
  background: #1f2937;
  border-color: #6b7280;
  color: #f3f4f6;
}

.copy-btn--featured {
  background: #ffffff;
  color: #0d2538;
  border-color: #ffffff;
}

.dark .copy-btn--featured {
  background: #ffffff;
  color: #0d2538;
  border-color: #ffffff;
}

.copy-btn--copied {
  background: #ecfdf5;
  color: #047857;
  border-color: #047857;
}

.dark .copy-btn--copied {
  background: #064e3b;
  color: #d1fae5;
  border-color: #6ee7b7;
}

.copy-btn--featured.copy-btn--copied {
  background: #ecfdf5;
  color: #047857;
  border-color: #ecfdf5;
}

.dark .copy-btn--featured.copy-btn--copied {
  background: #ecfdf5;
  color: #047857;
  border-color: #ecfdf5;
}
</style>
