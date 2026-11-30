import type { Navigation } from '~/types'

const allNavLinks: Navigation[] = [
  {
    url: '/about',
    link: 'About',
  },
  {
    url: '/speaking',
    link: 'Speaking',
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
  },
  {
    url: '/blog',
    link: 'Blog',
  },
  {
    url: '/prompts',
    link: 'Prompts',
    // Footer only (same call as Coffee with Debbie: no top nav item).
    footerOnly: true,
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
    footerOnly: true,
  },
]

/** Links shown in desktop top bar and mobile dialog nav. */
export const NavLinks: Navigation[] = allNavLinks.filter(nav => !nav.hidden && !nav.footerOnly)

/** Links shown in the site footer (includes footer-only entries such as CV). */
export const FooterLinks: Navigation[] = allNavLinks.filter(nav => !nav.hidden)
