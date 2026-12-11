<script setup lang="ts">
import type { PodcastPreview } from '~/types'

const props = defineProps<{
  item: PodcastPreview
  /** Eager-load the cover (first visible row). */
  priority?: boolean
}>()

const href = computed(() => props.item.url || props.item.path || '#')
const isExternal = computed(() => Boolean(props.item.url))

const formattedDate = computed(() => formatDate(props.item.date))

const ariaLabel = computed(() => {
  const parts = [props.item.title, props.item.host, formattedDate.value].filter(Boolean)
  const base = parts.join(', ')
  return isExternal.value ? `${base} (opens in a new tab)` : base
})

const visibleTags = computed(() => (props.item.tags || []).slice(0, 2))
</script>

<template>
  <a
    :href="href"
    :target="isExternal ? '_blank' : undefined"
    :rel="isExternal ? 'noopener noreferrer' : undefined"
    :aria-label="ariaLabel"
    class="guest-row group flex gap-4 items-start p-3 -mx-3 rounded-lg no-underline transition-colors hover:bg-[#eef1f0] dark:hover:bg-[#152536] focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-offset-2 focus-visible:outline-[#d8002d] dark:focus-visible:outline-[#ff5a73]"
  >
    <NuxtImg
      :src="item.image"
      alt=""
      width="64"
      height="64"
      fit="cover"
      format="webp"
      sizes="64px"
      densities="x1 x2"
      :loading="priority ? 'eager' : 'lazy'"
      :fetchpriority="priority ? 'high' : undefined"
      decoding="async"
      class="w-16 h-16 rounded-md object-cover shrink-0 bg-gray-200 dark:bg-slate-700 border border-gray-200 dark:border-gray-700"
    />
    <div class="min-w-0 flex-1">
      <p class="m-0 text-sm font-medium text-[#d8002d] dark:text-[#ff5a73]">
        {{ item.host }}
      </p>
      <p class="m-0 mt-0.5 text-base font-semibold text-[#0d2538] dark:text-white group-hover:text-[#d8002d] dark:group-hover:text-[#ff5a73] transition-colors">
        {{ item.title }}
      </p>
      <div class="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1">
        <Date
          :date="item.date"
          inline
          class="text-sm text-[#4b5563] dark:text-[#9ca3af]"
        />
        <span
          v-for="tag in visibleTags"
          :key="tag"
          class="text-sm text-[#4b5563] dark:text-[#9ca3af]"
        >#{{ getTagDisplayName(tag) }}</span>
      </div>
    </div>
  </a>
</template>
