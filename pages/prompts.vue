<script setup lang="ts">
import type { PromptItem } from '~/utils/prompts'
import { DEFAULT_OG_IMAGE } from '~/utils/og-image'
import {
  capitalizeTag,
  derivePromptChips,
  sortPrompts,
} from '~/utils/prompts'

const pageTitle = 'Grok Bot Prompts'
const h1 = 'Prompts'
const description = 'The prompts I actually use with my Grok Bot team. Copy one, send it to your bot and see what comes back.'
const seoDescription = 'The Grok Bot prompts I actually use with my bot team, from usage checks to setting up a chief of staff. Copy one and try it.'
const guideUrl = 'https://dev.to/debs_obrien/how-to-get-started-with-grok-bot-4f5n'
// Site page for that getting-started video (content/videos has no per-slug route).
const videoUrl = '/blog/how-to-get-started-with-grok-bot'
const xProfileUrl = 'https://x.com/debs_obrien'
const MOBILE_GRID_LIMIT = 6

const { data: prompts } = await useAsyncData('prompts', () =>
  queryCollection('prompts').all())

const route = useRoute()
const router = useRouter()

const allPrompts = computed(() => sortPrompts((prompts.value || []) as PromptItem[]))
const chips = computed(() => derivePromptChips(allPrompts.value))
const totalCount = computed(() => allPrompts.value.length)

function tagFromQuery(value: unknown): string {
  if (typeof value !== 'string' || !value || value.toLowerCase() === 'all')
    return 'all'
  const match = chips.value.find(chip => chip.tag === value.toLowerCase())
  return match ? match.tag : 'all'
}

const activeTag = ref(tagFromQuery(route.query.tag))
const copiedKey = ref<string | null>(null)
const liveMessage = ref('')
const expandedSlugs = ref(new Set<string>())
const showAllMobile = ref(false)
const isMobile = ref(false)

provide('promptsCopiedKey', copiedKey)
provide('promptsLiveMessage', liveMessage)
provide('promptsExpandedSlugs', expandedSlugs)
provide('promptsActiveTag', activeTag)

function updateIsMobile() {
  if (import.meta.client)
    isMobile.value = window.matchMedia('(max-width: 767px)').matches
}

watch(() => route.query.tag, (value) => {
  activeTag.value = tagFromQuery(value)
})

watch(chips, () => {
  activeTag.value = tagFromQuery(route.query.tag)
})

watch(activeTag, (tag) => {
  if (tag !== 'all')
    showAllMobile.value = false
})

onMounted(() => {
  updateIsMobile()
  window.addEventListener('resize', updateIsMobile)
})

onBeforeUnmount(() => {
  window.removeEventListener('resize', updateIsMobile)
})

const featuredPrompt = computed(() =>
  allPrompts.value.find(item => item.featured) || null)

const filteredPrompts = computed(() => {
  if (activeTag.value === 'all')
    return allPrompts.value.filter(item => !item.featured)
  return allPrompts.value.filter(item =>
    item.tags.map(tag => tag.toLowerCase()).includes(activeTag.value))
})

const showFeatured = computed(() => activeTag.value === 'all' && featuredPrompt.value)

const useMobileCutoff = computed(() =>
  isMobile.value && activeTag.value === 'all' && !showAllMobile.value)

const visibleGridPrompts = computed(() => {
  if (!useMobileCutoff.value)
    return filteredPrompts.value
  return filteredPrompts.value.slice(0, MOBILE_GRID_LIMIT)
})

const showCutoffToggle = computed(() =>
  isMobile.value
  && activeTag.value === 'all'
  && filteredPrompts.value.length > MOBILE_GRID_LIMIT)

const filterCount = computed(() => filteredPrompts.value.length)

const activeTagLabel = computed(() => capitalizeTag(activeTag.value))

async function setTag(tag: string) {
  activeTag.value = tag
  const nextQuery = { ...route.query }
  if (tag === 'all')
    delete nextQuery.tag
  else
    nextQuery.tag = tag
  router.replace({ query: nextQuery })
  liveMessage.value = tag === 'all'
    ? 'Showing all prompts'
    : `Showing ${filteredPrompts.value.length} prompt${filteredPrompts.value.length === 1 ? '' : 's'} tagged ${capitalizeTag(tag)}`

  if (!import.meta.client)
    return
  // Topic pills unmount when the filter changes; move focus to the matching chip
  // without scrolling the page to the top.
  await nextTick()
  const nav = document.querySelector('[aria-label="Filter prompts by tag"]')
  const pressed = nav?.querySelector<HTMLButtonElement>('button[aria-pressed="true"]')
  pressed?.focus({ preventScroll: true })
}

function toggleShowAll() {
  showAllMobile.value = !showAllMobile.value
  liveMessage.value = showAllMobile.value
    ? `Showing all ${totalCount.value} prompts`
    : 'Showing fewer prompts'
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
  <PageLayout :title="h1" :description="description" class="prompts-page">
    <p class="prompts-whatis text-center text-[15px] text-gray-600 dark:text-gray-300">
      Grok Bot lets you build a team of AI assistants, each with its own job, like a chief of staff that looks after your inbox and calendar.
    </p>
    <p class="prompts-newto text-center text-[15px] text-gray-600 dark:text-gray-300">
      New to Grok Bot?
      <a
        :href="guideUrl"
        target="_blank"
        rel="noopener noreferrer"
        class="prompts-link"
      >
        Read my getting started guide
        <span class="sr-only">(opens in a new tab)</span>
      </a>
    </p>

    <div class="max-w-4xl mx-auto">
      <PromptFilterChips
        :model-value="activeTag"
        :chips="chips"
        @update:model-value="setTag"
      />

      <p
        v-if="activeTag !== 'all'"
        class="prompts-filter-status text-center text-[15px] text-gray-600 dark:text-gray-300 -mt-3 mb-6"
      >
        {{ filterCount }} prompt{{ filterCount === 1 ? '' : 's' }} tagged {{ activeTagLabel }}.
        <button
          type="button"
          class="prompts-show-all font-semibold text-primary underline"
          @click="setTag('all')"
        >
          Show all
        </button>
      </p>

      <PromptCard
        v-if="showFeatured && featuredPrompt"
        :item="featuredPrompt"
        featured
        @select-tag="setTag"
      />

      <section aria-labelledby="all-prompts-heading">
        <h2 id="all-prompts-heading" class="sr-only">
          All prompts
        </h2>
        <div id="prompts-grid" class="prompts-grid grid gap-6 grid-cols-1">
          <PromptCard
            v-for="item in visibleGridPrompts"
            :key="item.slug"
            :item="item"
            @select-tag="setTag"
          />
        </div>

        <div v-if="showCutoffToggle" class="prompts-cutoff">
          <button
            type="button"
            class="prompts-cutoff__btn"
            :aria-expanded="showAllMobile"
            aria-controls="prompts-grid"
            @click="toggleShowAll"
          >
            {{ showAllMobile ? `Show fewer prompts` : `Show all ${totalCount} prompts` }}
          </button>
        </div>
      </section>

      <section
        class="prompts-closing"
        aria-labelledby="prompts-closing-heading"
      >
        <h2 id="prompts-closing-heading" class="prompts-closing__title">
          Want to try it?
        </h2>
        <p class="prompts-closing__links">
          <a
            :href="guideUrl"
            target="_blank"
            rel="noopener noreferrer"
            class="prompts-link"
          >
            Getting started guide
            <span class="sr-only">(opens in a new tab)</span>
          </a>
          <span aria-hidden="true"> · </span>
          <NuxtLink :to="videoUrl" class="prompts-link">
            How to Get Started with Grok Bot
          </NuxtLink>
        </p>
        <p class="prompts-closing__follow">
          <a
            :href="xProfileUrl"
            target="_blank"
            rel="noopener noreferrer"
            class="prompts-link"
          >
            Follow me on X
            <span class="sr-only">(opens in a new tab)</span>
          </a>
        </p>
      </section>
    </div>

    <p class="sr-only" aria-live="polite">
      {{ liveMessage }}
    </p>
  </PageLayout>
</template>

<style scoped>
/* Hide AppIntro's red divider on this page only (all widths). */
.prompts-page :deep(header .flex.mt-6.justify-center) {
  display: none;
}

.prompts-whatis {
  margin-top: 1.25rem;
}

.prompts-newto {
  margin-top: 0.75rem;
}

.prompts-link {
  font-weight: 600;
  color: rgb(var(--color-primary));
  text-decoration: underline;
  text-underline-offset: 2px;
}

.prompts-link:focus-visible {
  outline: 3px solid #d8002d;
  outline-offset: 2px;
}

.dark .prompts-link:focus-visible {
  outline-color: #ff5a73;
}

.prompts-closing {
  margin-top: 2.5rem;
  padding-top: 0.5rem;
  text-align: center;
}

.prompts-closing__title {
  margin: 0 0 0.75rem;
  font-size: 1.25rem;
  font-weight: 700;
  line-height: 1.4;
  color: inherit;
}

.prompts-closing__links,
.prompts-closing__follow {
  margin: 0;
  font-size: 15px;
  line-height: 1.5;
  color: #4b5563;
}

.dark .prompts-closing__links,
.dark .prompts-closing__follow {
  color: #d1d5db;
}

.prompts-closing__follow {
  margin-top: 0.5rem;
}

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

.prompts-cutoff {
  margin-top: 20px;
}

.prompts-cutoff__btn {
  font: inherit;
  font-size: 16px;
  font-weight: 600;
  width: 100%;
  min-height: 44px;
  padding: 12px 16px;
  border-radius: 10px;
  cursor: pointer;
  background: #ffffff;
  border: 1px solid #e5e7eb;
  color: #0d2538;
  box-shadow: 0 4px 6px -1px rgb(0 0 0 / 0.08), 0 2px 4px -2px rgb(0 0 0 / 0.06);
}

.dark .prompts-cutoff__btn {
  background: #1f2937;
  border-color: #374151;
  color: #f3f4f6;
}

.prompts-cutoff__btn:focus-visible {
  outline: 3px solid rgb(var(--color-primary));
  outline-offset: 2px;
}

@media (max-width: 767px) {
  .prompts-page :deep(h1) {
    font-size: 2rem;
    line-height: 2.25rem;
    margin-bottom: 0.5rem;
  }

  .prompts-whatis {
    margin-top: 0.5rem;
  }

  .prompts-newto {
    margin-top: 0.35rem;
  }

  .prompts-closing {
    margin-top: 1.75rem;
  }

  .prompts-grid {
    gap: 12px;
  }
}
</style>
