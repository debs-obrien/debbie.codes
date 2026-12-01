<script setup lang="ts">
import type { PromptItem } from '~/utils/prompts'
import { formatDate, toIsoDate } from '~/utils/date'
import { capitalizeTag, sendToLabel } from '~/utils/prompts'

const props = withDefaults(defineProps<{
  item: PromptItem
  featured?: boolean
}>(), {
  featured: false,
})

const expandedSlugs = inject<Ref<Set<string>>>('promptsExpandedSlugs', ref(new Set()))

const titleId = computed(() => `prompt-title-${props.item.slug}`)
const promptTextId = computed(() => `prompt-text-${props.item.slug}`)
const isExpanded = computed(() => expandedSlugs.value.has(props.item.slug))

const promptEl = ref<HTMLElement | null>(null)
const moreBtn = ref<HTMLButtonElement | null>(null)
const overflows = ref(false)

function measureOverflow() {
  const el = promptEl.value
  if (!el || isExpanded.value) {
    // Keep toggle visible while expanded if it was overflowing.
    return
  }
  overflows.value = el.scrollHeight > el.clientHeight + 1
}

async function toggleExpand() {
  const next = new Set(expandedSlugs.value)
  if (next.has(props.item.slug))
    next.delete(props.item.slug)
  else
    next.add(props.item.slug)
  expandedSlugs.value = next
  await nextTick()
  if (!isExpanded.value)
    measureOverflow()
  moreBtn.value?.focus()
}

let resizeObserver: ResizeObserver | null = null

onMounted(() => {
  measureOverflow()
  if (typeof ResizeObserver !== 'undefined' && promptEl.value) {
    resizeObserver = new ResizeObserver(() => measureOverflow())
    resizeObserver.observe(promptEl.value)
  }
  window.addEventListener('resize', measureOverflow)
})

onBeforeUnmount(() => {
  resizeObserver?.disconnect()
  window.removeEventListener('resize', measureOverflow)
})

watch(isExpanded, async () => {
  await nextTick()
  measureOverflow()
})

const showToggle = computed(() => overflows.value || isExpanded.value)

const proofIsQuote = computed(() =>
  Boolean(props.item.proof?.url) || props.item.proof?.label.toLowerCase().startsWith('quoted'))

const datetime = computed(() => toIsoDate(props.item.date))
</script>

<template>
  <article
    class="prompt-card"
    :class="featured && 'prompt-card--featured'"
    :aria-labelledby="titleId"
    :data-slug="item.slug"
  >
    <div v-if="featured" class="prompt-card__eyebrow-row">
      <p class="prompt-card__eyebrow">
        Most popular
      </p>
      <p v-if="item.views" class="prompt-card__views prompt-card__views--desktop">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
          <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
          <circle cx="12" cy="12" r="3" />
        </svg>
        {{ item.views }} views on X
      </p>
    </div>

    <div class="prompt-card__top">
      <component
        :is="featured ? 'h2' : 'h3'"
        :id="titleId"
        class="prompt-card__title"
      >
        {{ item.title }}
      </component>
      <time
        class="prompt-card__date prompt-card__date--desktop"
        :datetime="datetime || undefined"
      >
        {{ formatDate(item.date) }}
      </time>
    </div>

    <div class="prompt-card__under">
      <time
        class="prompt-card__date prompt-card__date--mobile"
        :datetime="datetime || undefined"
      >
        {{ formatDate(item.date, { month: 'short', locale: 'en-GB' }) }}
      </time>
      <p v-if="featured && item.views" class="prompt-card__views prompt-card__views--mobile">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
          <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
          <circle cx="12" cy="12" r="3" />
        </svg>
        {{ item.views }} views on X
      </p>
      <p v-if="item.proof" class="prompt-card__proof-line">
        <svg
          v-if="proofIsQuote"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="2"
          stroke-linecap="round"
          stroke-linejoin="round"
          aria-hidden="true"
        >
          <path d="M21 15a4 4 0 0 1-4 4H7l-4 4V7a4 4 0 0 1 4-4h10a4 4 0 0 1 4 4z" />
        </svg>
        <svg
          v-else
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="2"
          stroke-linecap="round"
          stroke-linejoin="round"
          aria-hidden="true"
        >
          <path d="M17 1l4 4-4 4" />
          <path d="M3 11V9a4 4 0 0 1 4-4h14" />
          <path d="M7 23l-4-4 4-4" />
          <path d="M21 13v2a4 4 0 0 1-4 4H3" />
        </svg>
        <a
          v-if="item.proof.url"
          :href="item.proof.url"
          target="_blank"
          rel="noopener noreferrer"
        >
          {{ item.proof.label }}
          <span class="sr-only">(opens in a new tab)</span>
        </a>
        <span v-else>{{ item.proof.label }}</span>
      </p>
    </div>

    <figure class="prompt-card__prompt">
      <div class="prompt-card__prompt-row">
        <figcaption class="prompt-card__prompt-label">
          Prompt
        </figcaption>
        <CopyPromptButton
          :prompt="item.prompt"
          :title="item.title"
          :slug="item.slug"
          :featured="featured"
        />
      </div>
      <blockquote>
        <p
          :id="promptTextId"
          ref="promptEl"
          :class="!isExpanded && 'is-clamped'"
        >
          {{ item.prompt }}
        </p>
      </blockquote>
      <button
        v-if="showToggle"
        ref="moreBtn"
        type="button"
        class="prompt-card__more"
        :aria-expanded="isExpanded"
        :aria-controls="promptTextId"
        @click="toggleExpand"
      >
        {{ isExpanded ? 'Show less' : 'Show full prompt' }}
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
          <path d="M6 9l6 6 6-6" />
        </svg>
      </button>
    </figure>

    <dl class="prompt-card__meta">
      <div>
        <dt>Send to</dt>
        <dd><strong>{{ sendToLabel(item.bot) }}</strong></dd>
      </div>
      <div>
        <dt>You get</dt>
        <dd>{{ item.outcome }}</dd>
      </div>
    </dl>

    <div class="prompt-card__foot">
      <ul class="prompt-card__tags" aria-label="Tags">
        <li v-for="tag in item.tags" :key="tag">
          {{ capitalizeTag(tag) }}
        </li>
      </ul>
    </div>
  </article>
</template>

<style scoped>
.prompt-card {
  background: #ffffff;
  border: 1px solid #e5e7eb;
  border-radius: 16px;
  padding: 24px;
  box-shadow: 0 4px 6px -1px rgb(0 0 0 / 0.08), 0 2px 4px -2px rgb(0 0 0 / 0.06);
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.dark .prompt-card {
  background: #1f2937;
  border-color: #374151;
}

.prompt-card__top {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  gap: 12px;
  flex-wrap: wrap;
}

.prompt-card__title {
  margin: 0;
  font-size: 1.25rem;
  line-height: 1.3;
  font-weight: 700;
  color: #0d2538;
}

.dark .prompt-card__title {
  color: #ffffff;
}

.prompt-card__date {
  font-size: 12px;
  font-weight: 500;
  letter-spacing: 0.1em;
  color: #4b5563;
}

.dark .prompt-card__date {
  color: #d1d5db;
}

.prompt-card__date--mobile,
.prompt-card__views--mobile {
  display: none;
}

.prompt-card__under {
  display: contents;
}

.prompt-card__eyebrow-row {
  display: flex;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;
  font-size: 13px;
  font-weight: 700;
  letter-spacing: 0.12em;
  text-transform: uppercase;
}

.prompt-card__eyebrow {
  margin: 0;
  color: #ff5a73;
}

.prompt-card__views {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  margin: 0;
  color: #cbd5e1;
  letter-spacing: 0.04em;
  text-transform: none;
  font-weight: 600;
  font-size: 14px;
}

.prompt-card__views.prompt-card__views--mobile {
  display: none;
}

.dark .prompt-card__views {
  color: #d1d5db;
}

.prompt-card__views svg {
  width: 16px;
  height: 16px;
}

.prompt-card__proof-line {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 14px;
  font-weight: 600;
  color: #4b5563;
  margin: -6px 0 0;
}

.dark .prompt-card__proof-line {
  color: #d1d5db;
}

.prompt-card__proof-line svg {
  width: 14px;
  height: 14px;
  flex-shrink: 0;
}

.prompt-card__proof-line a {
  display: inline-flex;
  align-items: center;
  min-height: 24px;
  color: inherit;
  text-decoration: underline;
  text-underline-offset: 3px;
}

.prompt-card__proof-line a:hover {
  color: rgb(var(--color-primary));
}

.prompt-card__prompt {
  position: relative;
  margin: 0;
  background: #f3f5f4;
  color: #0d2538;
  border-left: 3px solid #d8002d;
  border-radius: 8px;
  padding: 14px 16px 14px 18px;
}

.dark .prompt-card__prompt {
  background: #091a28;
  color: #ebf4f1;
  border-left-color: #ff5a73;
}

.prompt-card__prompt-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 12px;
  margin-bottom: 10px;
}

.prompt-card__prompt-label {
  font-size: 12px;
  font-weight: 700;
  letter-spacing: 0.12em;
  text-transform: uppercase;
  color: #4b5563;
}

.dark .prompt-card__prompt-label {
  color: #d1d5db;
}

.prompt-card__prompt p {
  margin: 0;
  font-size: 1rem;
  line-height: 1.55;
  font-weight: 500;
  letter-spacing: 0.2px;
}

.prompt-card__prompt p.is-clamped {
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 6;
  line-clamp: 6;
  overflow: hidden;
}

.prompt-card__more {
  margin-top: 10px;
  font: inherit;
  font-size: 14px;
  font-weight: 600;
  letter-spacing: 0.2px;
  background: none;
  border: 0;
  padding: 4px 0;
  cursor: pointer;
  color: rgb(var(--color-primary));
  display: inline-flex;
  align-items: center;
  gap: 4px;
  text-decoration: underline;
  text-underline-offset: 3px;
  min-height: 36px;
}

.prompt-card__more svg {
  width: 14px;
  height: 14px;
  transition: transform 0.15s ease;
}

.prompt-card__more[aria-expanded="true"] svg {
  transform: rotate(180deg);
}

.prompt-card__more:focus-visible {
  outline: 3px solid rgb(var(--color-primary));
  outline-offset: 2px;
}

.prompt-card__meta {
  margin: 0;
  display: grid;
  gap: 8px;
  font-size: 16px;
  line-height: 1.5;
}

.prompt-card__meta > div {
  display: grid;
  grid-template-columns: 104px 1fr;
  gap: 12px;
}

.prompt-card__meta dt {
  font-size: 12px;
  font-weight: 700;
  letter-spacing: 0.12em;
  text-transform: uppercase;
  color: #4b5563;
  padding-top: 3px;
}

.dark .prompt-card__meta dt {
  color: #d1d5db;
}

.prompt-card__meta dd {
  margin: 0;
}

.prompt-card__meta dd strong {
  color: #0d2538;
  font-weight: 600;
}

.dark .prompt-card__meta dd strong {
  color: #ffffff;
}

.prompt-card__foot {
  margin-top: auto;
  padding-top: 4px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
}

.prompt-card__tags {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
  margin: 0;
  padding: 0;
  list-style: none;
  font-size: 13px;
  font-weight: 600;
  color: #4b5563;
  letter-spacing: 0.04em;
  text-transform: uppercase;
}

.dark .prompt-card__tags {
  color: #d1d5db;
}

.prompt-card--featured {
  background: #0d2538;
  color: #ebf4f1;
  border: 0;
  border-top: 4px solid #d8002d;
  padding: 32px;
  margin-bottom: 40px;
  box-shadow: none;
}

.dark .prompt-card--featured {
  background: #1f2937;
  border: 1px solid #374151;
  border-top: 4px solid #ff5a73;
}

.prompt-card--featured .prompt-card__title {
  color: #ffffff;
  font-size: 1.75rem;
}

.prompt-card--featured .prompt-card__date {
  color: #cbd5e1;
}

.dark .prompt-card--featured .prompt-card__date {
  color: #d1d5db;
}

.prompt-card--featured .prompt-card__proof-line {
  color: #cbd5e1;
}

.dark .prompt-card--featured .prompt-card__proof-line {
  color: #d1d5db;
}

.prompt-card--featured .prompt-card__proof-line a {
  color: #ff5a73;
}

.prompt-card--featured .prompt-card__prompt {
  background: #091a28;
  color: #ffffff;
  border-left-color: #ff5a73;
}

.prompt-card--featured .prompt-card__prompt p {
  font-size: 1.2rem;
  line-height: 1.5;
}

.prompt-card--featured .prompt-card__prompt p.is-clamped {
  -webkit-line-clamp: 5;
  line-clamp: 5;
}

.prompt-card--featured .prompt-card__prompt-label,
.prompt-card--featured .prompt-card__meta dt,
.prompt-card--featured .prompt-card__tags {
  color: #cbd5e1;
}

.dark .prompt-card--featured .prompt-card__prompt-label,
.dark .prompt-card--featured .prompt-card__meta dt,
.dark .prompt-card--featured .prompt-card__tags {
  color: #d1d5db;
}

.prompt-card--featured .prompt-card__meta dd strong {
  color: #ffffff;
}

.prompt-card--featured .prompt-card__more {
  color: #ff5a73;
}

@media (max-width: 767px) {
  .prompt-card {
    padding: 16px;
    gap: 10px;
  }

  .prompt-card--featured {
    padding: 16px;
    margin-bottom: 16px;
  }

  .prompt-card--featured .prompt-card__title {
    font-size: 1.25rem;
  }

  .prompt-card__date--desktop,
  .prompt-card__views--desktop {
    display: none;
  }

  .prompt-card__under {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px 12px;
    margin-top: -4px;
  }

  .prompt-card__date--mobile {
    display: inline-flex;
  }

  .prompt-card__views.prompt-card__views--mobile {
    display: inline-flex;
  }

  .prompt-card__proof-line {
    margin: 0;
  }

  .prompt-card__prompt {
    padding: 10px 12px 10px 14px;
  }

  .prompt-card__prompt-row {
    margin-bottom: 6px;
  }

  .prompt-card__prompt p,
  .prompt-card--featured .prompt-card__prompt p {
    font-size: 1rem;
    line-height: 1.45;
  }

  .prompt-card__prompt p.is-clamped,
  .prompt-card--featured .prompt-card__prompt p.is-clamped {
    -webkit-line-clamp: 3;
    line-clamp: 3;
  }

  .prompt-card__more {
    margin-top: 6px;
    min-height: 44px;
  }

  .prompt-card__meta {
    font-size: 15px;
    line-height: 1.4;
    gap: 6px;
  }

  .prompt-card__meta dt {
    padding-top: 0;
  }

  .prompt-card__meta > div {
    grid-template-columns: auto 1fr;
    gap: 8px;
    align-items: baseline;
  }
}
</style>
