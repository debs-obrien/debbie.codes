<script setup lang="ts">
import type { CvInlinePart } from '~/utils/cv-content'

withDefaults(defineProps<{
  parts: CvInlinePart[]
  /** Use NuxtLink for internal paths (contact note). */
  nuxt?: boolean
}>(), {
  nuxt: false,
})
</script>

<template>
  <template v-for="(part, index) in parts" :key="index">
    <NuxtLink v-if="typeof part !== 'string' && nuxt" :to="part.href">{{ part.text }}</NuxtLink>
    <a v-else-if="typeof part !== 'string'" :href="part.href">{{ part.text }}</a>
    <template v-else>{{ part }}</template>
  </template>
</template>
