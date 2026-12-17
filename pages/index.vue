<script setup lang="ts">
import { buildHomeJsonLd } from '~/utils/site-json-ld'

const { data: articles } = await useAsyncData('articles-home', () =>
  onlyPublished(queryCollection('blog')).select(...blogPreviewFields).order('date', 'DESC').limit(6).all())

const { data: videos } = await useAsyncData('videos-home', () =>
  queryCollection('videos').select(...videoPreviewFields).order('date', 'DESC').limit(5).all())

const { data: podcasts } = await useAsyncData('podcasts-home', () =>
  queryCollection('podcasts').select(...podcastPreviewFields).order('date', 'DESC').limit(2).all())

const homeBody = ref<HTMLElement | null>(null)
useScrollReveal(homeBody)

const homeJsonLd = buildHomeJsonLd()

useHead({
  script: [
    {
      key: 'home-json-ld',
      type: 'application/ld+json',
      // children (not innerHTML) is the Nuxt/unhead-safe way to emit JSON-LD
      children: JSON.stringify(homeJsonLd),
    },
  ],
})
</script>

<template>
  <main>
    <CreativeHero />
    <div ref="homeBody" class="home-body relative pb-12 px-4 sm:px-6 lg:px-8 bg-white dark:bg-gray-900">
      <div class="home-fade absolute inset-x-0 top-0 h-16 pointer-events-none" aria-hidden="true" />
      <div class="relative max-w-6xl mx-auto pt-8">
        <section
          aria-labelledby="home-prompts-heading"
          class="animated-section mb-10 sm:mb-12"
          data-testid="home-prompts"
        >
          <NuxtLink
            to="/prompts"
            class="home-prompts-card block rounded-xl border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800/60 px-4 py-4 sm:px-5 sm:py-5 hover:border-primary hover:no-underline focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-offset-2 focus-visible:outline-primary"
          >
            <h2
              id="home-prompts-heading"
              class="font-sans text-xl sm:text-2xl font-semibold tracking-tight text-gray-900 dark:text-white"
            >
              The prompts I actually use
            </h2>
            <p class="mt-1.5 text-sm sm:text-base text-gray-600 dark:text-gray-300 max-w-2xl">
              Copy the prompts I use with Grok Bot every day.
            </p>
            <span class="mt-2.5 inline-flex text-sm sm:text-base font-semibold text-primary">
              Browse prompts
            </span>
          </NuxtLink>
        </section>

        <div class="grid grid-cols-1 lg:grid-cols-2 gap-x-12 gap-y-14">
          <section
            aria-labelledby="recent-videos"
            class="animated-section lg:col-span-2"
          >
            <NuxtLink to="/videos">
              <AppSubtitle id="recent-videos">
                Recent Videos
              </AppSubtitle>
            </NuxtLink>
            <FeaturedVideoSection v-if="videos" :list="videos" />
          </section>

          <section
            aria-labelledby="featured-podcast"
            class="animated-section"
          >
            <AppSubtitle id="featured-podcast">
              Featured Podcast
            </AppSubtitle>
            <FeaturedPodcast />
          </section>

          <section
            aria-labelledby="recent-podcasts"
            class="animated-section"
          >
            <NuxtLink to="/podcasts">
              <AppSubtitle id="recent-podcasts">
                Recent Podcasts
              </AppSubtitle>
            </NuxtLink>
            <div class="mt-8">
              <PodcastGrid v-if="podcasts" :list="podcasts" />
            </div>
          </section>

          <section
            aria-labelledby="recent-posts"
            class="lg:col-span-2 animated-section"
          >
            <NuxtLink to="/blog">
              <AppSubtitle id="recent-posts">
                Recent Blog Posts
              </AppSubtitle>
            </NuxtLink>
            <BlogPostList v-if="articles" :list="articles" />
          </section>
        </div>
      </div>
    </div>
  </main>
</template>

<style scoped>
.home-fade {
  background: linear-gradient(
    to bottom,
    rgba(9, 26, 40, 0.08),
    transparent
  );
}

:global(.dark) .home-fade {
  background: linear-gradient(
    to bottom,
    rgba(9, 26, 40, 0.45),
    transparent
  );
}
</style>
