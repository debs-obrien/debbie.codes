<script setup lang="ts">
export interface PromptItem {
  title: string
  prompt: string
  sendTo: string
  result: string
  tags: Array<'Usage' | 'Team' | 'Inbox' | 'Setup' | 'Alexa'>
  tweetUrl: string
  views?: string | null
  featured?: boolean
  order: number
  date: string
  stem?: string
}

const props = withDefaults(defineProps<{
  item: PromptItem
  featured?: boolean
}>(), {
  featured: false,
})

const titleId = computed(() => {
  const stem = props.item.stem?.split('/').pop() || props.item.title
  return `prompt-title-${stem.replace(/[^\w-]+/g, '-').toLowerCase()}`
})

const promptTextId = computed(() => {
  return `prompt-text-${props.item.title.replace(/[^\w-]+/g, '-').toLowerCase()}`
})
</script>

<template>
  <article
    class="prompt-card"
    :class="featured && 'prompt-card--featured'"
    :aria-labelledby="titleId"
  >
    <div v-if="featured" class="prompt-card__eyebrow-row">
      <p class="prompt-card__eyebrow">
        Most popular
      </p>
      <p v-if="item.views" class="prompt-card__proof">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
          <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
          <circle cx="12" cy="12" r="3" />
        </svg>
        {{ item.views }} views on X
      </p>
    </div>

    <component
      :is="featured ? 'h2' : 'h3'"
      :id="titleId"
      class="prompt-card__title"
    >
      {{ item.title }}
    </component>

    <figure class="prompt-card__prompt">
      <div class="prompt-card__prompt-row">
        <figcaption class="prompt-card__prompt-label">
          Prompt
        </figcaption>
        <CopyPromptButton
          :prompt="item.prompt"
          :title="item.title"
          :featured="featured"
        />
      </div>
      <blockquote>
        <p :id="promptTextId">
          {{ item.prompt }}
        </p>
      </blockquote>
    </figure>

    <dl class="prompt-card__meta">
      <div>
        <dt>Send to</dt>
        <dd><strong>{{ item.sendTo }}</strong></dd>
      </div>
      <div>
        <dt>You get</dt>
        <dd>{{ item.result }}</dd>
      </div>
    </dl>

    <div class="prompt-card__foot">
      <ul class="prompt-card__tags" aria-label="Tags">
        <li v-for="tag in item.tags" :key="tag">
          {{ tag }}
        </li>
      </ul>
      <a
        class="prompt-card__xlink"
        :href="item.tweetUrl"
        target="_blank"
        rel="noopener noreferrer"
        :aria-label="`View on X: ${item.title} (opens in a new tab)`"
      >
        View on X
        <IconX class="prompt-card__xicon" aria-hidden="true" />
      </a>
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

.prompt-card__proof {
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

.dark .prompt-card__proof {
  color: #d1d5db;
}

.prompt-card__proof svg {
  width: 16px;
  height: 16px;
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

.prompt-card__xlink {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 15px;
  font-weight: 600;
  text-decoration: none;
  color: rgb(var(--color-primary));
}

.prompt-card__xlink:hover {
  text-decoration: underline;
}

.prompt-card__xlink:focus-visible {
  outline: 3px solid rgb(var(--color-primary));
  outline-offset: 2px;
}

.prompt-card__xicon {
  width: 14px;
  height: 14px;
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

.prompt-card--featured .prompt-card__prompt {
  background: #091a28;
  color: #ffffff;
  border-left-color: #ff5a73;
}

.prompt-card--featured .prompt-card__prompt p {
  font-size: 1.2rem;
  line-height: 1.5;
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

.prompt-card--featured .prompt-card__xlink {
  color: #ff5a73;
}

@media (max-width: 480px) {
  .prompt-card {
    padding: 20px;
  }

  .prompt-card--featured {
    padding: 24px 20px;
  }

  .prompt-card--featured .prompt-card__title {
    font-size: 1.5rem;
  }

  .prompt-card--featured .prompt-card__prompt p {
    font-size: 1.1rem;
  }

  .prompt-card__meta > div {
    grid-template-columns: 1fr;
    gap: 0;
  }
}
</style>
