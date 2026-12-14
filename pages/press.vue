<script setup lang="ts">
import { DEFAULT_OG_IMAGE } from '~/utils/og-image'
import {
  GITHUB_URL,
  LINKEDIN_URL,
  X_URL,
} from '~/utils/site-contact'

const pageTitle = 'Press kit | Debbie O\'Brien'
const seoDescription = 'Photos, bios and facts for conference organisers, podcasts and press. Copy-ready bios and an emcee intro for Debbie O\'Brien.'
const pageUrl = 'https://debbie.codes/press'

const HEADSHOT_URL = 'https://res.cloudinary.com/debsobrien/image/upload/f_jpg,q_95/v1589118478/debbie.codes/debbie-thumb_clt00n.jpg'
const YOUTUBE_URL = 'https://www.youtube.com/c/DebbieOBrien'
const SITE_URL = 'https://debbie.codes'

interface BioBlock {
  id: string
  label: string
  paragraphs: string[]
}

const thirdPersonBios: BioBlock[] = [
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

const firstPersonBios: BioBlock[] = [
  {
    id: 'first-short',
    label: 'Short',
    paragraphs: [
      'I\'m a Developer Educator based in Palma de Mallorca, Spain. I teach developers to build with AI agents, MCP and Playwright, and I build it myself first. I was a TPM on Playwright at Microsoft, where I led developer education and community, and I have spoken at conferences since 2018 in more than 15 countries.',
    ],
  },
  {
    id: 'first-medium',
    label: 'Medium',
    paragraphs: [
      'I\'m Debbie O\'Brien, a Developer Educator based in Palma de Mallorca, Spain. I teach developers to build with AI agents, MCP and Playwright, and I build the work myself first so I can teach from what actually worked. I am a Google Developer Expert in web technologies, a former Microsoft MVP, a Nuxt Ambassador, and a GitHub Star Alumni.',
      'I was a TPM on Playwright at Microsoft, where I led developer education and community for three and a half years. I have spoken at conferences since 2018, given over 60 talks and workshops, and spoken in more than 15 countries, including Antarctica. I am Irish and I work in English and Spanish.',
    ],
  },
]

const emceeIntro = 'Our next speaker is Debbie O\'Brien, a Developer Educator based in Palma de Mallorca, Spain. Debbie teaches developers to build with AI agents, MCP and Playwright, and she builds the work herself first. She is a former Microsoft TPM on Playwright, where she led developer education and community, and has spoken at conferences since 2018 in more than 15 countries. Please welcome Debbie O\'Brien.'

const talkThemes = [
  'Playwright',
  'Testing',
  'Building with AI agents',
  'MCP and agent skills',
]

const factSheet: Array<{ term: string, value: string, href?: string }> = [
  { term: 'Name', value: 'Debbie O\'Brien' },
  { term: 'Title', value: 'Developer Educator' },
  {
    term: 'Microsoft',
    value: 'A former Microsoft TPM on Playwright, where she led developer education and community (May 2022 to Dec 2025).',
  },
  { term: 'Location', value: 'Palma de Mallorca, Spain' },
  { term: 'Languages', value: 'English and Spanish' },
  {
    term: 'Recognitions',
    value: 'Google Developer Expert in web technologies; former Microsoft MVP; GitHub Star Alumni; Nuxt Ambassador; Cloudinary Media Developer Expert',
  },
  {
    term: 'Speaking',
    value: 'Conferences since 2018; over 60 talks and workshops; more than 15 countries, including Antarctica',
  },
  { term: 'Contact', value: 'debbie.codes/contact', href: '/contact' },
  { term: 'Website', value: SITE_URL, href: SITE_URL },
  { term: 'X', value: X_URL, href: X_URL },
  { term: 'LinkedIn', value: LINKEDIN_URL, href: LINKEDIN_URL },
  { term: 'YouTube', value: YOUTUBE_URL, href: YOUTUBE_URL },
  { term: 'GitHub', value: GITHUB_URL, href: GITHUB_URL },
]

function bioText(paragraphs: string[]) {
  return paragraphs.join('\n\n')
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

    <section class="mb-12" aria-labelledby="third-person-heading">
      <h2
        id="third-person-heading"
        class="text-2xl sm:text-3xl font-bold mb-3 text-gray-900 dark:text-white"
      >
        Third-person bios
      </h2>
      <p class="text-gray-600 dark:text-gray-300 mb-6">
        For event pages, programmes and podcast show notes. Written so they can be copied as they are.
      </p>
      <ul class="space-y-4">
        <li
          v-for="bio in thirdPersonBios"
          :key="bio.id"
          class="rounded-xl border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800/60 p-5 sm:p-6"
          :data-testid="`bio-${bio.id}`"
        >
          <div class="flex items-center justify-between gap-3 mb-3">
            <h3 class="text-lg font-bold text-gray-900 dark:text-white">
              {{ bio.label }}
            </h3>
            <CopyPromptButton
              :prompt="bioText(bio.paragraphs)"
              :title="bio.id"
              :aria-label="`Copy ${bio.label.toLowerCase()} third-person bio`"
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

    <section class="mb-12" aria-labelledby="first-person-heading">
      <h2
        id="first-person-heading"
        class="text-2xl sm:text-3xl font-bold mb-3 text-gray-900 dark:text-white"
      >
        First-person bios
      </h2>
      <p class="text-gray-600 dark:text-gray-300 mb-6">
        For introductions Debbie writes herself, or for pages that already use a first-person voice.
      </p>
      <ul class="space-y-4">
        <li
          v-for="bio in firstPersonBios"
          :key="bio.id"
          class="rounded-xl border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800/60 p-5 sm:p-6"
          :data-testid="`bio-${bio.id}`"
        >
          <div class="flex items-center justify-between gap-3 mb-3">
            <h3 class="text-lg font-bold text-gray-900 dark:text-white">
              {{ bio.label }}
            </h3>
            <CopyPromptButton
              :prompt="bioText(bio.paragraphs)"
              :title="bio.id"
              :aria-label="`Copy ${bio.label.toLowerCase()} first-person bio`"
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

    <section class="mb-12" aria-labelledby="fact-sheet-heading">
      <h2
        id="fact-sheet-heading"
        class="text-2xl sm:text-3xl font-bold mb-6 text-gray-900 dark:text-white"
      >
        Fact sheet
      </h2>
      <dl class="divide-y divide-gray-200 dark:divide-gray-700 border border-gray-200 dark:border-gray-700 rounded-xl overflow-hidden">
        <div
          v-for="fact in factSheet"
          :key="fact.term"
          class="grid grid-cols-1 sm:grid-cols-[10rem_1fr] gap-1 sm:gap-4 px-4 py-3 bg-gray-50 dark:bg-gray-800/60"
        >
          <dt class="font-semibold text-gray-900 dark:text-white">
            {{ fact.term }}
          </dt>
          <dd class="text-gray-700 dark:text-gray-200 leading-relaxed break-words">
            <a
              v-if="fact.href"
              :href="fact.href"
              :target="fact.href.startsWith('http') ? '_blank' : undefined"
              :rel="fact.href.startsWith('http') ? 'noopener noreferrer' : undefined"
              class="text-primary font-medium hover:underline"
            >
              {{ fact.value }}
            </a>
            <template v-else>
              {{ fact.value }}
            </template>
          </dd>
        </div>
      </dl>
    </section>

    <section class="mb-12" aria-labelledby="talk-themes-heading">
      <h2
        id="talk-themes-heading"
        class="text-2xl sm:text-3xl font-bold mb-4 text-gray-900 dark:text-white"
      >
        Talk themes
      </h2>
      <ul class="list-disc pl-5 mb-8 space-y-1 text-gray-700 dark:text-gray-200">
        <li v-for="theme in talkThemes" :key="theme">
          {{ theme }}
        </li>
      </ul>
      <h3 class="text-xl font-bold mb-3 text-gray-900 dark:text-white">
        Where to find more
      </h3>
      <ul class="list-disc pl-5 space-y-2 text-gray-700 dark:text-gray-200">
        <li>
          <NuxtLink to="/videos" class="text-primary font-medium hover:underline">Videos</NuxtLink>:
          conference talks, interviews and live streams.
        </li>
        <li>
          <NuxtLink to="/podcasts" class="text-primary font-medium hover:underline">Podcasts</NuxtLink>:
          guest appearances.
        </li>
        <li>
          <NuxtLink to="/speaking" class="text-primary font-medium hover:underline">Speaking</NuxtLink>:
          talks page, with slide decks on GitHub.
        </li>
      </ul>
    </section>

    <section class="mb-4" aria-labelledby="photos-heading">
      <h2
        id="photos-heading"
        class="text-2xl sm:text-3xl font-bold mb-4 text-gray-900 dark:text-white"
      >
        Photos
      </h2>
      <p class="text-gray-600 dark:text-gray-300 mb-6">
        Main headshot (use by default).
      </p>
      <figure class="max-w-xs">
        <NuxtImg
          src="/images/debbie-thumb.webp"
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
        <figcaption class="mt-3">
          <a
            :href="HEADSHOT_URL"
            target="_blank"
            rel="noopener noreferrer"
            class="text-primary font-medium hover:underline"
            data-testid="press-headshot-download"
          >
            Download full size
          </a>
        </figcaption>
      </figure>
    </section>

    <p class="sr-only" aria-live="polite">
      {{ liveMessage }}
    </p>
  </main>
</template>
