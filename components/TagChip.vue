<script setup lang="ts">
withDefaults(defineProps<{
  to: string
  label: string
  hash?: boolean
  active?: boolean
  variant?: 'pill' | 'text'
}>(), {
  hash: false,
  active: false,
  variant: 'pill',
})
</script>

<template>
  <NuxtLink
    :to="to"
    class="tag-chip focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-offset-2 focus-visible:outline-[#d8002d] dark:focus-visible:outline-[#ff5a73]"
    :class="[
      variant === 'pill' ? 'tag-chip--pill' : 'tag-chip--text',
      active && 'tag-chip--active',
    ]"
  >
    {{ hash ? `#${label}` : label }}
  </NuxtLink>
</template>

<style scoped>
.tag-chip {
  display: inline-flex;
  align-items: center;
  white-space: nowrap;
  font-weight: 500;
  transition: color 0.15s ease, background-color 0.15s ease, border-color 0.15s ease;
}

.tag-chip--pill {
  padding: 0.25rem 0.65rem;
  font-size: 0.75rem;
  border-radius: 9999px;
  border: 1px solid rgb(209 213 219);
  background: rgb(249 250 251);
  color: rgb(55 65 81);
}

.tag-chip--pill:hover {
  border-color: rgb(var(--color-primary));
  color: rgb(var(--color-primary));
  background: rgb(var(--color-primary) / 0.06);
}

.dark .tag-chip--pill {
  border-color: rgb(75 85 99);
  background: rgb(30 41 59);
  color: rgb(243 244 246);
}

.dark .tag-chip--pill:hover {
  border-color: rgb(var(--color-primary));
  color: #fff;
  background: rgb(var(--color-primary) / 0.15);
}

/* Active chip is a solid fill with white text — keep brand red */
.tag-chip--pill.tag-chip--active,
.tag-chip--pill.router-link-exact-active {
  border-color: rgb(var(--color-primary-fill));
  background: rgb(var(--color-primary-fill));
  color: #fff;
}

.tag-chip--text {
  font-size: 0.875rem;
  color: rgb(75 85 99);
}

.tag-chip--text:hover {
  color: rgb(var(--color-primary));
}

.dark .tag-chip--text {
  color: rgb(156 163 175);
}

.dark .tag-chip--text:hover {
  color: rgb(var(--color-primary));
}

.tag-chip--text.tag-chip--active,
.tag-chip--text.router-link-exact-active {
  color: rgb(var(--color-primary));
}
</style>
