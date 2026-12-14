<script setup lang="ts">
import { cloudinaryImageUrl } from '~/utils/cloudinary-assets'
import { DEFAULT_OG_IMAGE } from '~/utils/og-image'
import {
  GITHUB_URL,
  LINKEDIN_URL,
  X_URL,
} from '~/utils/site-contact'

const pageTitle = 'Press kit | Debbie O\'Brien'
const seoDescription = 'Photos, bios and facts for conference organisers, podcasts and press. Copy-ready bios and an emcee intro for Debbie O\'Brien.'
const pageUrl = 'https://debbie.codes/press'

const HEADSHOT_LOCAL = '/images/debbie-thumb.webp'
const HEADSHOT_DOWNLOAD = cloudinaryImageUrl(
  HEADSHOT_LOCAL,
  'f_jpg,q_95,fl_attachment:debbie-obrien-headshot',
)
const YOUTUBE_URL = 'https://www.youtube.com/c/DebbieOBrien'
const SITE_URL = 'https://debbie.codes'

interface BioBlock {
  id: string
  label: string
  paragraphs: string[]
}

const bios: BioBlock[] = [
  {
    id: 'third-short',
    label: 'Short',
    paragraphs: [
      'Debbie O\'Brien is a Developer Educator based in Palma de Mallorca, Spain. She teaches developers to build with AI agents, MCP and Playwright, and she builds it herself first. She is a former Microsoft Principal Technical Program Manager on Playwright, where she led developer education and community, and has spoken at conferences since 2018 in more than 15 countries.',
    ],
  },
  {
    id: 'third-medium',
    label: 'Medium',
    paragraphs: [
      'Debbie O\'Brien is a Developer Educator based in Palma de Mallorca, Spain. She teaches developers to build with AI agents, MCP and Playwright, and she builds the work herself first so she can teach from what actually worked. She is a Google Developer Expert in web technologies, a former Microsoft MVP, a Nuxt Ambassador, and a GitHub Star Alumni.',
      'She is a former Microsoft Principal Technical Program Manager on Playwright, where she led developer education and community. She has spoken at conferences since 2018, given over 60 talks and workshops, and spoken in more than 15 countries, including Antarctica.',
    ],
  },
]

const emceeIntro = 'Our next speaker is Debbie O\'Brien, a Developer Educator based in Palma de Mallorca, Spain. Debbie teaches developers to build with AI agents, MCP and Playwright, and she builds the work herself first. She is a former Microsoft TPM on Playwright, where she led developer education and community, and has spoken at conferences since 2018 in more than 15 countries. Please welcome Debbie O\'Brien.'

const details: Array<{ term: string, value: string }> = [
  { term: 'Name', value: 'Debbie O\'Brien' },
  { term: 'Title', value: 'Developer Educator' },
  { term: 'Based in', value: 'Palma de Mallorca, Spain' },
  { term: 'Languages', value: 'English and Spanish' },
  {
    term: 'Talks',
    value: 'Playwright, testing, building with AI agents, MCP and agent skills',
  },
  {
    term: 'Recognitions',
    value: 'Google Developer Expert in web technologies; former Microsoft MVP; GitHub Star Alumni; Nuxt Ambassador; Cloudinary Media Developer Expert',
  },
]

const socialLinks = [
  { label: 'Website', href: SITE_URL },
  { label: 'X', href: X_URL },
  { label: 'LinkedIn', href: LINKEDIN_URL },
  { label: 'YouTube', href: YOUTUBE_URL },
  { label: 'GitHub', href: GITHUB_URL },
]

function bioText(paragraphs: string[]) {
  return paragraphs.join('\n\n')
}

function wordCount(text: string) {
  return text.trim().split(/\s+/).filter(Boolean).length
}

const copiedKey = ref<string | null>(null)
const liveMessage = ref('')
provide('promptsCopiedKey', copiedKey)
provide('promptsLiveMessage', liveMessage)

useHead({
  title: pageTitle,
  titleTemplate: '%s',
  meta: [
    { name: 'description', content: seoDescription },
    { property: 'og:site_name', content: 'Debbie Codes' },
    { property: 'og:type', content: 'website' },
    { property: 'og:url', content: pageUrl },
    { property: 'og:title', content: pageTitle },
    { property: 'og:description', content: seoDescription },
    { property: 'og:image', content: DEFAULT_OG_IMAGE },
    { name: 'twitter:card', content: 'summary_large_image' },
    { name: 'twitter:title', content: pageTitle },
    { name: 'twitter:description', content: seoDescription },
    { name: 'twitter:image', content: DEFAULT_OG_IMAGE },
  ],
  link: [{ rel: 'canonical', href: pageUrl }],
})
</script>

<template>
  <main class="max-w-3xl mx-auto px-4 sm:px-6 py-10" data-testid="press-page">
    <h1 class="text-4xl sm:text-5xl font-bold mb-6">
      Press kit
    </h1>
    <p class="text-lg text-gray-600 dark:text-gray-300 mb-4">
      Photos, bios and facts for conference organisers, podcasts and press.
    </p>
    <p class="text-gray-700 dark:text-gray-200 leading-relaxed mb-12">
      For speaking invites and press requests, use the
      <NuxtLink to="/contact" class="text-primary font-medium hover:underline">contact page</NuxtLink>.
      Confirmed talks are on the
      <NuxtLink to="/speaking" class="text-primary font-medium hover:underline">speaking page</NuxtLink>.
    </p>

    <section class="mb-12" aria-labelledby="bios-heading">
      <h2
        id="bios-heading"
        class="text-2xl sm:text-3xl font-bold mb-3 text-gray-900 dark:text-white"
      >
        Bios
      </h2>
      <p class="text-gray-600 dark:text-gray-300 mb-6">
        Third-person bios for event pages, programmes and podcast show notes. Written so they can be copied as they are.
      </p>
      <ul class="space-y-4">
        <li
          v-for="bio in bios"
          :key="bio.id"
          class="rounded-xl border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800/60 p-5 sm:p-6"
          :data-testid="`bio-${bio.id}`"
        >
          <div class="flex items-center justify-between gap-3 mb-3">
            <h3 class="text-lg font-bold text-gray-900 dark:text-white">
              {{ bio.label }}
              <span class="font-normal text-gray-500 dark:text-gray-400">
                · {{ wordCount(bioText(bio.paragraphs)) }} words
              </span>
            </h3>
            <CopyPromptButton
              :prompt="bioText(bio.paragraphs)"
              :title="bio.id"
              :aria-label="`Copy ${bio.label.toLowerCase()} bio`"
              :slug="bio.id"
            />
          </div>
          <div
            :id="`prompt-text-${bio.id}`"
            class="space-y-3 text-gray-700 dark:text-gray-200 leading-relaxed"
          >
            <p v-for="(paragraph, index) in bio.paragraphs" :key="index">
              {{ paragraph }}
            </p>
          </div>
        </li>
      </ul>
    </section>

    <section class="mb-12" aria-labelledby="emcee-heading">
      <h2
        id="emcee-heading"
        class="text-2xl sm:text-3xl font-bold mb-3 text-gray-900 dark:text-white"
      >
        Emcee introduction
      </h2>
      <p class="text-gray-600 dark:text-gray-300 mb-6">
        To be read aloud.
      </p>
      <div
        class="rounded-xl border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800/60 p-5 sm:p-6"
        data-testid="bio-emcee"
      >
        <div class="flex items-center justify-between gap-3 mb-3">
          <h3 class="text-lg font-bold text-gray-900 dark:text-white">
            Emcee intro
          </h3>
          <CopyPromptButton
            :prompt="emceeIntro"
            title="emcee"
            aria-label="Copy emcee introduction"
            slug="emcee"
          />
        </div>
        <p
          id="prompt-text-emcee"
          class="text-gray-700 dark:text-gray-200 leading-relaxed"
        >
          {{ emceeIntro }}
        </p>
      </div>
    </section>

    <section class="mb-12" aria-labelledby="photo-heading">
      <h2
        id="photo-heading"
        class="text-2xl sm:text-3xl font-bold mb-4 text-gray-900 dark:text-white"
      >
        Photo
      </h2>
      <p class="text-gray-600 dark:text-gray-300 mb-6">
        Main headshot (use by default).
      </p>
      <figure class="max-w-xs">
        <NuxtImg
          :src="HEADSHOT_LOCAL"
          alt="Debbie O'Brien headshot"
          width="320"
          height="320"
          sizes="320px"
          densities="x1 x2"
          format="webp"
          loading="eager"
          decoding="async"
          class="rounded-xl w-full h-auto object-cover border border-gray-200 dark:border-gray-700"
          data-testid="press-headshot"
        />
        <figcaption class="mt-4">
          <a
            :href="HEADSHOT_DOWNLOAD"
            target="_blank"
            rel="noopener noreferrer"
            class="press-download inline-flex items-center justify-center min-h-11 px-5 py-2.5 font-semibold rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 text-gray-900 dark:text-white hover:border-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 dark:focus-visible:ring-offset-gray-900"
            data-testid="press-headshot-download"
          >
            Download
          </a>
        </figcaption>
      </figure>
    </section>

    <section class="mb-4" aria-labelledby="details-heading">
      <h2
        id="details-heading"
        class="text-2xl sm:text-3xl font-bold mb-6 text-gray-900 dark:text-white"
      >
        Details
      </h2>
      <dl class="divide-y divide-gray-200 dark:divide-gray-700 border border-gray-200 dark:border-gray-700 rounded-xl overflow-hidden mb-6">
        <div
          v-for="fact in details"
          :key="fact.term"
          class="grid grid-cols-1 sm:grid-cols-[10rem_1fr] gap-1 sm:gap-4 px-4 py-3 bg-gray-50 dark:bg-gray-800/60"
        >
          <dt class="font-semibold text-gray-900 dark:text-white">
            {{ fact.term }}
          </dt>
          <dd class="text-gray-700 dark:text-gray-200 leading-relaxed">
            {{ fact.value }}
          </dd>
        </div>
      </dl>

      <div class="flex flex-wrap items-center gap-x-4 gap-y-2 mb-4" data-testid="press-links">
        <a
          v-for="link in socialLinks"
          :key="link.label"
          :href="link.href"
          target="_blank"
          rel="noopener noreferrer"
          class="text-primary font-medium hover:underline"
        >
          {{ link.label }}
        </a>
      </div>

      <p>
        <NuxtLink
          to="/contact"
          class="text-primary font-medium hover:underline"
          data-testid="press-contact-link"
        >
          Contact
        </NuxtLink>
      </p>
    </section>

    <p class="sr-only" aria-live="polite">
      {{ liveMessage }}
    </p>
  </main>
</template>
