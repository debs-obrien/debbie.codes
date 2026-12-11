<script setup lang="ts">
import type { Sections } from '~/types'

const {
  params: { slug },
} = useRoute()

const { data: podcasts } = await useAsyncData(`podcasts-${slug}`, () => queryCollection('podcasts')
  .select(...podcastPreviewFields)
  .where('tags', 'LIKE', `%${slug}%`)
  .order('date', 'DESC')
  .all())

const filteredPodcasts = ref<any[]>([])
const isSearchActive = ref(false)

// Get all podcasts to extract real tags
const { data: allPodcasts } = await useAsyncData('all-podcasts-for-tags-page', () => queryCollection('podcasts')
  .select(...podcastPreviewFields)
  .all())

const podcastTags = computed(() => {
  if (!allPodcasts.value)
    return []

  const tagCounts = new Map<string, number>()

  allPodcasts.value.forEach((podcast: any) => {
    if (podcast.tags) {
      podcast.tags.forEach((tag: string) => {
        tagCounts.set(tag, (tagCounts.get(tag) || 0) + 1)
      })
    }
  })

  // Sort by count and return top tags
  return Array.from(tagCounts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 12)
    .map(([tag]) => tag)
})

// Match AppTitle's CSS capitalize so heading/meta align with the visible H1.
const topic: string = replaceHyphen(slug as string).replace(/\b\w/g, c => c.toUpperCase())
const title: string = `Podcasts: ${topic}`
const description: string = `Podcasts tagged ${topic}: web development, testing, and technology conversations.`
const section: Sections = 'podcasts'

const listForDisplay = computed(() =>
  (isSearchActive.value ? filteredPodcasts.value : podcasts.value) || [],
)

useHead({
  title,
  meta: [{ name: 'description', content: description }],
})
</script>

<template>
  <PageLayout :title="title" :description="description" :section="section">
    <!-- Search Bar -->
    <BlogSearch
      :articles="allPodcasts || []"
      :default-articles="allPodcasts || []"
      input-aria-label="Search guest appearances"
      @update:filtered-articles="filteredPodcasts = $event"
      @search-active="isSearchActive = $event"
    />

    <!-- Browse by Topic and Tag Section -->
    <section v-if="podcastTags.length > 0" class="animated-section mb-8 max-w-4xl mx-auto">
      <div class="flex flex-wrap gap-3 justify-center items-center">
        <TagChip
          v-for="tag in podcastTags"
          :key="tag"
          :to="`/podcasts/tags/${tag}`"
          :label="tag.replace('-', ' ')"
          hash
        />
      </div>
    </section>

    <GuestAppearanceList
      v-if="isSearchActive || (podcasts && podcasts.length > 0)"
      :list="listForDisplay"
      :search-active="isSearchActive"
      :cutoff="false"
      :heading="`${topic} Episodes`"
    />

    <!-- No results found for this tag -->
    <section v-else-if="podcasts && podcasts.length === 0" class="text-center py-16">
      <TagsNotFound />
    </section>

    <!-- Call to Action -->
    <section class="animated-section bg-gray-50 dark:bg-gray-800 rounded-2xl p-8 text-center max-w-4xl mx-auto">
      <h3 class="text-2xl font-bold text-gray-900 dark:text-white mb-4">
        Want to collaborate?
      </h3>
      <p class="text-gray-600 dark:text-gray-300 mb-6">
        I'm always open to interesting podcast conversations about web development, testing, and technology.
      </p>
      <a
        href="https://www.linkedin.com/in/debbie-obrien"
        target="_blank"
        rel="noopener noreferrer"
        class="inline-flex items-center px-6 py-3 bg-primary-fill text-white font-medium rounded-lg hover:bg-primary-fill/90 transition-colors focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-offset-2 focus-visible:outline-[#d8002d] dark:focus-visible:outline-[#ff5a73]"
      >
        Get in touch
      </a>
    </section>
  </PageLayout>
</template>
