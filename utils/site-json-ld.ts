import { GITHUB_URL, LINKEDIN_URL, X_URL } from '~/utils/site-contact'

/** Stable Person @id referenced by WebSite and Article JSON-LD. */
export const PERSON_ID = 'https://debbie.codes/#person'

export const SITE_URL = 'https://debbie.codes'
export const SITE_NAME = 'Debbie Codes'

/** Same profile image used on the home hero and about page. */
export const PERSON_IMAGE_URL = `${SITE_URL}/images/debbie-thumb.webp`

/** YouTube channel URL already linked from the footer and social nav. */
export const YOUTUBE_CHANNEL_URL = 'https://www.youtube.com/c/DebbieOBrien'

export const SITE_DESCRIPTION
  = 'Debbie O\'Brien, Developer Educator focused on AI agents, Playwright & testing, with over 15 years experience in Frontend development. Google Developer Expert in web technologies, Former Microsoft Most Valuable Professional in developer technologies, GitHub Star Alumni, Nuxt Ambassador and Cloudinary Media Developer Expert.'

/** Topics that match the site's real content focus (no invented skills). */
export const KNOWS_ABOUT = [
  'AI agents',
  'Playwright',
  'testing',
  'MCP',
  'Nuxt',
  'React',
  'frontend development',
  'developer education',
] as const

/**
 * Build schema.org Person JSON-LD for Debbie.
 * Hard copy: jobTitle is always "Developer Educator" (never "independent").
 */
export function buildPersonJsonLd() {
  return {
    '@type': 'Person',
    '@id': PERSON_ID,
    'name': 'Debbie O\'Brien',
    'url': SITE_URL,
    'jobTitle': 'Developer Educator',
    'image': PERSON_IMAGE_URL,
    'sameAs': [
      LINKEDIN_URL,
      X_URL,
      GITHUB_URL,
      YOUTUBE_CHANNEL_URL,
    ],
    'knowsAbout': [...KNOWS_ABOUT],
  }
}

/** Build schema.org WebSite JSON-LD for the homepage. */
export function buildWebSiteJsonLd() {
  return {
    '@type': 'WebSite',
    'name': SITE_NAME,
    'url': SITE_URL,
    'description': SITE_DESCRIPTION,
    'author': { '@id': PERSON_ID },
  }
}

/**
 * Homepage JSON-LD graph (WebSite + Person) for crawlers / honeyguide.
 * Emitted via useHead as application/ld+json in static HTML.
 */
export function buildHomeJsonLd() {
  return {
    '@context': 'https://schema.org',
    '@graph': [
      buildPersonJsonLd(),
      buildWebSiteJsonLd(),
    ],
  }
}
