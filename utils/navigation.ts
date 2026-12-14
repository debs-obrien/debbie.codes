import type { Navigation } from '~/types'

/**
 * Canonical link list. Footer order is preserved here.
 * Header (NavLinks) and mobile talks group are derived separately.
 */
const allNavLinks: Navigation[] = [
  {
    url: '/about',
    link: 'About',
  },
  {
    url: '/speaking',
    link: 'Speaking',
    // Flat nav: reachable via footer, About page cards, and mobile talks group.
    footerOnly: true,
  },
  {
    url: '/videos',
    link: 'Videos',
  },
  {
    url: '/podcasts',
    link: 'Podcasts',
  },
  {
    url: '/courses',
    link: 'Courses',
    // Flat nav: reachable via footer, About page cards, and mobile talks group.
    footerOnly: true,
  },
  {
    url: '/blog',
    link: 'Blog',
  },
  {
    url: '/prompts',
    link: 'Prompts',
  },
  {
    url: '/now',
    link: 'Now',
    // Temporarily hide from nav; revert by removing `hidden` (page + sitemap stay live).
    hidden: true,
  },
  {
    url: '/hire-me',
    link: 'Hire me',
  },
  {
    url: '/cv',
    link: 'CV',
    // Same as main (#744): footer only, not top bar. Packet does not place CV in Flat nav.
    footerOnly: true,
  },
]

/** Desktop top bar and mobile lead links, Flat order. Hire me is styled as the CTA. */
export const NavLinks: Navigation[] = [
  { url: '/videos', link: 'Videos' },
  { url: '/blog', link: 'Blog' },
  { url: '/prompts', link: 'Prompts' },
  { url: '/podcasts', link: 'Podcasts' },
  { url: '/about', link: 'About' },
  { url: '/hire-me', link: 'Hire me' },
]

/** Speaking and Courses for the mobile "Talks and courses" group only. */
export const MobileTalksLinks: Navigation[] = [
  { url: '/speaking', link: 'Speaking' },
  { url: '/courses', link: 'Courses' },
]

/** Links shown in the site footer (includes footer-only entries such as CV). */
export const FooterLinks: Navigation[] = allNavLinks.filter(nav => !nav.hidden)

/** Quieter utility links in the footer only (below social icons). Not in top nav. */
export interface FooterLink {
  url: string
  link: string
  /** Optional MIME type, e.g. application/rss+xml for the feed. */
  type?: string
}

export const footerLinks: FooterLink[] = [
  {
    url: '/contact',
    link: 'Contact',
  },
  {
    url: '/privacy',
    link: 'Privacy',
  },
  {
    url: '/feed.xml',
    link: 'RSS',
    type: 'application/rss+xml',
  },
]
