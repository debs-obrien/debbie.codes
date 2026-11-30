<script setup lang="ts">
import type { PromptItem } from '~/components/PromptCard.vue'
import type { PromptTagFilter } from '~/components/PromptFilterChips.vue'
import { DEFAULT_OG_IMAGE } from '~/utils/og-image'

const pageTitle = 'Grok Bot Prompts'
const h1 = 'Prompts'
const description = 'The prompts I actually use with my Grok Bot team. Copy one, send it to your bot and see what comes back.'
const seoDescription = 'The Grok Bot prompts I actually use with my bot team, for usage checks, team updates, inboxes and Alexa. Copy one and try it.'
const guideUrl = 'https://dev.to/debs_obrien/how-to-get-started-with-grok-bot-4f5n'

const { data: prompts } = await useAsyncData('prompts', () =>
  queryCollection('prompts').order('order', 'ASC').all())

const route = useRoute()
const router = useRouter()

const TAGS: PromptTagFilter[] = ['Usage', 'Team', 'Inbox', 'Setup', 'Alexa']

function tagFromQuery(value: unknown): PromptTagFilter {
  if (typeof value !== 'string')
    return 'All'
  const match = TAGS.find(tag => tag.toLowerCase() === value.toLowerCase())
  return match || 'All'
}

const activeTag = ref<PromptTagFilter>(tagFromQuery(route.query.tag))
const copiedKey = ref<string | null>(null)
const liveMessage = ref('')

provide('promptsCopiedKey', copiedKey)
provide('promptsLiveMessage', liveMessage)

watch(() => route.query.tag, (value) => {
  activeTag.value = tagFromQuery(value)
})

const allPrompts = computed(() => (prompts.value || []) as PromptItem[])

const featuredPrompt = computed(() =>
  allPrompts.value.find(item => item.featured) || null)

const filteredPrompts = computed(() => {
  if (activeTag.value === 'All')
    return allPrompts.value.filter(item => !item.featured)
  return allPrompts.value.filter(item => item.tags.includes(activeTag.value as Exclude<PromptTagFilter, 'All'>))
})

const showFeatured = computed(() => activeTag.value === 'All' && featuredPrompt.value)

const filterCount = computed(() => {
  if (activeTag.value === 'All')
    return allPrompts.value.length
  return filteredPrompts.value.length
})

function setTag(tag: PromptTagFilter) {
  activeTag.value = tag
  const nextQuery = { ...route.query }
  if (tag === 'All')
    delete nextQuery.tag
  else
    nextQuery.tag = tag.toLowerCase()
  router.replace({ query: nextQuery })
  liveMessage.value = tag === 'All'
    ? 'Showing all prompts'
    : `Showing ${filteredPrompts.value.length} prompt${filteredPrompts.value.length === 1 ? '' : 's'} tagged ${tag}`
}

useHead({
  title: pageTitle,
  meta: [
    { name: 'description', content: seoDescription },
    { property: 'og:site_name', content: 'Debbie Codes' },
    { property: 'og:type', content: 'website' },
    { property: 'og:url', content: 'https://debbie.codes/prompts' },
    { property: 'og:title', content: pageTitle },
    { property: 'og:description', content: seoDescription },
    { property: 'og:image', content: DEFAULT_OG_IMAGE },
    { name: 'twitter:card', content: 'summary_large_image' },
    { name: 'twitter:title', content: pageTitle },
    { name: 'twitter:description', content: seoDescription },
    { name: 'twitter:image', content: DEFAULT_OG_IMAGE },
  ],
  link: [{ rel: 'canonical', href: 'https://debbie.codes/prompts' }],
})
</script>

<template>
  <PageLayout :title="h1" :description="description">
    <p class="prompts-newto text-center text-[15px] text-gray-600 dark:text-gray-300 mt-5">
      New to Grok Bot?
      <a
        :href="guideUrl"
        target="_blank"
        rel="noopener noreferrer"
        class="font-semibold text-primary hover:underline focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-offset-2 focus-visible:outline-[#d8002d] dark:focus-visible:outline-[#ff5a73]"
      >
        Read my getting started guide
        <span class="sr-only">(opens in a new tab)</span>
      </a>
    </p>

    <div class="max-w-4xl mx-auto">
      <PromptFilterChips
        :model-value="activeTag"
        @update:model-value="setTag"
      />

      <p
        v-if="activeTag !== 'All'"
        class="prompts-filter-status text-center text-[15px] text-gray-600 dark:text-gray-300 -mt-3 mb-6"
      >
        {{ filterCount }} prompt{{ filterCount === 1 ? '' : 's' }} tagged {{ activeTag }}.
        <button
          type="button"
          class="prompts-show-all font-semibold text-primary underline"
          @click="setTag('All')"
        >
          Show all
        </button>
      </p>

      <PromptCard
        v-if="showFeatured && featuredPrompt"
        :item="featuredPrompt"
        featured
      />

      <section aria-labelledby="all-prompts-heading">
        <h2 id="all-prompts-heading" class="sr-only">
          All prompts
        </h2>
        <div class="grid gap-6 md:grid-cols-2">
          <PromptCard
            v-for="item in filteredPrompts"
            :key="item.stem || item.title"
            :item="item"
          />
        </div>
      </section>
    </div>

    <p class="sr-only" aria-live="polite">
      {{ liveMessage }}
    </p>
  </PageLayout>
</template>

<style scoped>
.prompts-show-all {
  font: inherit;
  background: none;
  border: 0;
  padding: 0;
  cursor: pointer;
}

.prompts-show-all:focus-visible {
  outline: 3px solid rgb(var(--color-primary));
  outline-offset: 2px;
}
</style>
