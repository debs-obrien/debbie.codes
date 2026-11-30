<script setup lang="ts">
import type { PodcastPreview } from '~/types'

const props = withDefaults(defineProps<{
  list: PodcastPreview[]
  /** When true, search is active: show every match, no cutoff button. */
  searchActive?: boolean
  /**
   * When true (podcasts index), collapse to the newest 8 rows
   * until expanded. Tag pages pass false to show every match.
   */
  cutoff?: boolean
  /** Non-search heading. Defaults to Guest appearances. */
  heading?: string
}>(), {
  searchActive: false,
  cutoff: true,
  heading: 'Guest appearances',
})

const INITIAL_COUNT = 8

const expanded = ref(false)

const totalCount = computed(() => props.list.length)

const showCutoff = computed(() =>
  props.cutoff && !props.searchActive && totalCount.value > INITIAL_COUNT,
)

const visibleList = computed(() => {
  if (props.searchActive || !props.cutoff || expanded.value)
    return props.list
  return props.list.slice(0, INITIAL_COUNT)
})

const yearGroups = computed(() => {
  const groups: { year: string, items: PodcastPreview[] }[] = []
  const indexByYear = new Map<string, number>()

  for (const item of visibleList.value) {
    const year = calendarYear(item.date) || 'Unknown'
    const existing = indexByYear.get(year)
    if (existing === undefined) {
      indexByYear.set(year, groups.length)
      groups.push({ year, items: [item] })
    }
    else {
      const group = groups[existing]
      if (group)
        group.items.push(item)
    }
  }

  return groups
})

const headingText = computed(() => {
  if (props.searchActive)
    return `Search results (${totalCount.value})`
  return props.heading
})

const countText = computed(() => {
  if (props.searchActive)
    return ''
  if (!showCutoff.value || expanded.value)
    return `${totalCount.value} appearances, grouped by year`
  return `Showing ${INITIAL_COUNT} of ${totalCount.value} appearances`
})

const buttonLabel = computed(() =>
  expanded.value
    ? `Show latest ${INITIAL_COUNT} only`
    : `Show all ${totalCount.value} appearances`,
)

function toggleExpanded() {
  expanded.value = !expanded.value
}

watch(() => props.searchActive, (active) => {
  if (active)
    expanded.value = false
})
</script>

<template>
  <section
    class="animated-section mb-16 max-w-4xl mx-auto"
    aria-labelledby="guest-heading"
    data-testid="guest-appearances"
  >
    <h2
      id="guest-heading"
      class="text-2xl font-bold text-[#0d2538] dark:text-white mb-2"
    >
      {{ headingText }}
    </h2>

    <template v-if="searchActive && totalCount === 0">
      <p class="m-0 mt-4 text-base text-[#243746] dark:text-[#ebf4f1]">
        No appearances match your search.
      </p>
      <p class="m-0 mt-2 text-base text-[#4b5563] dark:text-[#9ca3af]">
        Try another word, or clear the search to see the latest appearances.
      </p>
    </template>

    <template v-else>
      <p
        v-if="countText"
        class="m-0 mb-6 text-sm text-[#4b5563] dark:text-[#d1d5db]"
      >
        {{ countText }}
      </p>

      <div
        v-for="group in yearGroups"
        :key="group.year"
        class="mb-8"
      >
        <h3 class="text-lg font-semibold text-[#4b5563] dark:text-[#d1d5db] mb-3">
          {{ group.year }}
        </h3>
        <ul role="list" class="list-none m-0 p-0 space-y-1">
          <li
            v-for="(item, index) in group.items"
            :key="item.url || item.path || `${group.year}-${index}`"
          >
            <GuestAppearanceRow
              :item="item"
              :priority="group === yearGroups[0] && index === 0"
            />
          </li>
        </ul>
      </div>

      <button
        v-if="showCutoff"
        type="button"
        class="mt-2 px-5 py-2.5 text-base font-semibold text-[#0d2538] dark:text-[#ebf4f1] bg-transparent border border-[#0d2538]/30 dark:border-[#ebf4f1]/30 rounded-lg hover:bg-[#eef1f0] dark:hover:bg-[#152536] transition-colors focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-offset-2 focus-visible:outline-[#d8002d] dark:focus-visible:outline-[#ff5a73]"
        :aria-expanded="expanded"
        data-testid="guest-appearances-toggle"
        @click="toggleExpanded"
      >
        {{ buttonLabel }}
      </button>
    </template>
  </section>
</template>
