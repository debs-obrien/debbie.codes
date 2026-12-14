<script setup lang="ts">
import { FooterLinks, footerLinks } from '~/utils/navigation'
</script>

<template>
  <footer class="w-full bg-dark py-12 overflow-hidden sm:px-6 lg:px-8 mt-12">
    <ul class="-mx-5 -my-2 flex flex-wrap justify-center text-white px-6">
      <li
        v-for="(nav, index) in FooterLinks"
        :key="index"
        class="pb-6 lg:pb-0 pr-6"
      >
        <NuxtLink :to="nav.url" class="hover:no-underline">
          {{ nav.link }}
        </NuxtLink>
      </li>
    </ul>

    <ul class="mt-8 flex flex-wrap justify-center space-x-6 mb-6 px-6">
      <li>
        <a
          href="https://x.com/debs_obrien"
          target="_blank"
          rel="noopener"
          aria-label="x"
          class="
            text-white
            transition
            hover:text-primary
          "
        >
          <IconX class="h-10 w-10 mb-6" />
        </a>
      </li>

      <li>
        <a
          href="https://www.linkedin.com/in/debbie-obrien"
          target="_blank"
          rel="nofollow noopener noreferrer"
          aria-label="LinkedIn"
          class="
            text-white
            transition
            hover:text-primary
          "
        >
          <IconLinkedIn class="h-10 w-10" />
        </a>
      </li>

      <li>
        <a
          href="https://www.youtube.com/c/DebbieOBrien"
          target="_blank"
          rel="nofollow noopener noreferrer"
          aria-label="YouTube"
          class="
            text-white
            transition
            hover:text-primary
          "
        >
          <IconYouTube class="h-10 w-10" />
        </a>
      </li>
      <li>
        <a
          href="https://www.twitch.tv/debs_obrien"
          target="_blank"
          rel="nofollow noopener noreferrer"
          aria-label="Twitch"
          class="
            text-white
            transition
            hover:text-primary
          "
        >
          <IconTwitch class="h-10 w-10" />
        </a>
      </li>

      <li>
        <a
          href="https://github.com/debs-obrien"
          aria-label="GitHub"
          target="_blank"
          rel="nofollow noopener noreferrer"
          class="
            text-white
            transition
            hover:text-primary
          "
        >
          <IconGitHub class="h-10 w-10" />
        </a>
      </li>
      <li>
        <a
          href="https://dev.to/debs_obrien"
          aria-label="Devto"
          target="_blank"
          rel="nofollow noopener noreferrer"
          class="
            text-white
            transition
            hover:text-primary
          "
        >
          <IconDevto class="h-10 w-10" />
        </a>
      </li>

      <li>
        <a
          href="https://www.buymeacoffee.com/debbieobrien"
          aria-label="buy me a coffee"
          target="_blank"
          rel="nofollow noopener noreferrer"
          class="text-white transition hover:text-primary"
        >
          <IconCoffee class="h-10 w-10" />
        </a>
      </li>
    </ul>

    <nav aria-label="Utility links" class="mt-2 px-6">
      <ul class="flex flex-wrap items-center justify-center text-sm text-[#d1d5db]">
        <li
          v-for="(item, index) in footerLinks"
          :key="item.url"
          class="flex items-center"
        >
          <span
            v-if="index > 0"
            class="mx-2 select-none"
            aria-hidden="true"
          >·</span>
          <a
            v-if="item.type"
            :href="item.url"
            :type="item.type"
            class="inline-flex min-h-6 items-center gap-1 rounded-sm hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-[#ff5a73]"
          >
            <IconRss class="h-3.5 w-3.5 shrink-0" />
            {{ item.link }}
          </a>
          <NuxtLink
            v-else
            :to="item.url"
            class="inline-flex min-h-6 items-center rounded-sm hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-[#ff5a73]"
          >
            {{ item.link }}
          </NuxtLink>
        </li>
      </ul>
    </nav>

    <p class="mt-8 text-center text-gray-400">
      &copy; Debbie O'Brien, Palma de Mallorca, Spain
      <span class="mx-2 select-none" aria-hidden="true">·</span>
      <NuxtLink
        to="/press"
        class="rounded-sm hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-[#ff5a73]"
      >
        Press
      </NuxtLink>
    </p>
  </footer>
</template>

<style scoped>
.github {
  width: 2.25rem;
}
</style>
