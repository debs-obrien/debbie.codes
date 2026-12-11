<script setup lang="ts">
import { MobileTalksLinks, NavLinks } from '~/utils/navigation'

const props = withDefaults(defineProps<{
  /** Desktop bar omits the Talks group; mobile dialog includes it. */
  variant?: 'desktop' | 'mobile'
}>(), {
  variant: 'desktop',
})

const emit = defineEmits<{
  (e: 'navigate'): void
}>()

const route = useRoute()

const leadLinks = computed(() => NavLinks.filter(nav => nav.url !== '/hire-me'))
const hireMe = computed(() => NavLinks.find(nav => nav.url === '/hire-me'))

function handleClick() {
  emit('navigate')
}

/** Podcasts stays active on the Coffee with Debbie show page (sibling route). */
function isPodcastsSection(path: string) {
  return path === '/podcasts'
    || path.startsWith('/podcasts/')
    || path === '/coffee-with-debbie'
    || path.startsWith('/coffee-with-debbie/')
}

function isNavActive(url: string) {
  const path = route.path.replace(/\/$/, '') || '/'
  if (url === '/podcasts')
    return isPodcastsSection(path)
  if (url === '/')
    return path === '/'
  return path === url || path.startsWith(`${url}/`)
}
</script>

<template>
  <nav :class="props.variant === 'mobile' ? 'nav-mobile' : 'nav-desktop'" aria-label="Main">
    <ul class="nav-lead">
      <li
        v-for="nav in leadLinks"
        :key="nav.url"
        class="nav-item"
      >
        <NuxtLink
          :to="nav.url"
          class="nav-link"
          :class="{ 'is-active': isNavActive(nav.url) }"
          :aria-current="isNavActive(nav.url) ? 'page' : undefined"
          @click="handleClick"
        >
          {{ nav.link }}
        </NuxtLink>
      </li>
    </ul>

    <div
      v-if="props.variant === 'mobile'"
      class="talks-group"
      role="group"
      aria-labelledby="mobile-talks-heading"
    >
      <p id="mobile-talks-heading" class="talks-heading">
        Talks and courses
      </p>
      <ul class="nav-lead nav-talks">
        <li
          v-for="nav in MobileTalksLinks"
          :key="nav.url"
          class="nav-item"
        >
          <NuxtLink
            :to="nav.url"
            class="nav-link talks-link"
            :class="{ 'is-active': isNavActive(nav.url) }"
            :aria-current="isNavActive(nav.url) ? 'page' : undefined"
            @click="handleClick"
          >
            {{ nav.link }}
          </NuxtLink>
        </li>
      </ul>
    </div>

    <p v-if="hireMe" class="nav-cta">
      <NuxtLink
        :to="hireMe.url"
        class="hire-me-btn"
        :aria-current="isNavActive(hireMe.url) ? 'page' : undefined"
        @click="handleClick"
      >
        {{ hireMe.link }}
      </NuxtLink>
    </p>
  </nav>
</template>

<style scoped>
.nav-desktop .nav-lead {
  display: flex;
  align-items: stretch;
  height: 50px;
  gap: 28px;
  margin: 0;
  padding: 0;
  list-style: none;
}

@media (min-width: 1280px) {
  .nav-desktop .nav-lead {
    gap: 32px;
  }
}

.nav-desktop .nav-item {
  display: flex;
  align-items: center;
}

.nav-desktop .nav-link {
  color: #fff;
  font-size: 16px;
  line-height: 24px;
  display: inline-flex;
  align-items: center;
  border-radius: 4px;
  text-decoration: none;
}

.nav-desktop .nav-link:hover {
  text-decoration: underline;
  text-decoration-thickness: 2px;
  text-underline-offset: 6px;
  text-decoration-color: #fff;
}

.nav-desktop .nav-link.is-active {
  color: #ff5a73;
  text-decoration: underline;
  text-decoration-thickness: 2px;
  text-underline-offset: 6px;
  text-decoration-color: #ff5a73;
}

.nav-desktop .nav-cta {
  display: flex;
  align-items: center;
  margin: 0 0 0 28px;
}

@media (min-width: 1280px) {
  .nav-desktop .nav-cta {
    margin-left: 32px;
  }
}

.nav-desktop {
  display: flex;
  align-items: stretch;
  height: 50px;
}

.hire-me-btn {
  background: #d8002d;
  color: #fff;
  padding: 8px 16px;
  border-radius: 6px;
  font-weight: 500;
  font-size: 16px;
  line-height: 24px;
  text-decoration: none !important;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: 40px;
}

.hire-me-btn:hover {
  background: #b80026;
}

.hire-me-btn[aria-current="page"] {
  color: #fff;
  box-shadow: inset 0 0 0 2px #fff;
}

.nav-desktop .hire-me-btn:focus-visible,
.nav-mobile .hire-me-btn:focus-visible,
.nav-desktop .nav-link:focus-visible,
.nav-mobile .nav-link:focus-visible {
  outline: 2px solid #fff;
  outline-offset: 4px;
}

.nav-desktop .hire-me-btn:focus-visible {
  outline-offset: 3px;
}

/* Mobile dialog */
.nav-mobile {
  display: block;
  text-align: center;
}

.nav-mobile .nav-lead {
  margin: 0;
  padding: 0;
  list-style: none;
}

.nav-mobile .nav-item {
  padding-bottom: 8px;
}

.nav-mobile .nav-link {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-size: 24px;
  line-height: 32px;
  padding: 6px 16px;
  min-height: 44px;
  color: #fff;
  border-radius: 6px;
  text-decoration: none;
}

.nav-mobile .nav-link.is-active {
  color: #ff5a73;
  text-decoration: underline;
  text-decoration-thickness: 2px;
  text-underline-offset: 6px;
  text-decoration-color: #ff5a73;
}

.talks-group {
  margin: 8px 0;
  padding-top: 16px;
  border-top: 1px solid #4a6a82;
}

.talks-heading {
  margin: 0 0 8px;
  font-size: 14px;
  line-height: 20px;
  letter-spacing: 0.1em;
  text-transform: uppercase;
  color: #c9d6df;
  font-weight: 600;
}

.nav-talks .talks-link {
  font-size: 22px;
}

.nav-mobile .nav-cta {
  margin: 16px auto 0;
}

.nav-mobile .hire-me-btn {
  display: block;
  max-width: 300px;
  margin: 0 auto;
  padding: 12px 16px;
  border-radius: 8px;
  font-size: 20px;
  line-height: 28px;
  min-height: 44px;
}
</style>
