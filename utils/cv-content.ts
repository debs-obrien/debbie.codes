/**
 * Single source for the /cv page and /cv.md markdown copy.
 * The PDF still uses cv/cv.html (unifying that is a larger refactor).
 */

export type CvInlinePart
  = | string
    | { text: string, href: string }

export interface CvLink {
  label: string
  href: string
}

export interface CvRole {
  id: string
  company: string
  years: string
  title: string
  intro?: string
  bullets: CvInlinePart[][]
}

export interface CvTalk {
  event: string
  title: string
  href: string
}

export interface CvSkill {
  label: string
  detail: string
}

export const cvMeta = {
  pageTitle: 'CV | Debbie O\'Brien',
  description:
    'Debbie O\'Brien\'s CV: Developer Advocate and Educator for AI agents and developer tools. Former Principal Technical Program Manager at Microsoft. Read it here or download the PDF.',
  pdfHref: '/debbie-obrien-cv.pdf',
  pdfDownload: 'debbie-obrien-cv.pdf',
  pdfAriaLabel: 'Download PDF, Debbie O\'Brien CV, 2 pages, updated 6 December 2026',
  updatedIso: '2026-12-06',
  updatedLabel: 'Dec 2026',
  canonical: 'https://debbie.codes/cv',
  markdownPath: '/cv.md',
} as const

export const cvProfile = {
  name: 'Debbie O\'Brien',
  headline: 'Developer Advocate and Educator for AI agents and developer tools',
  location: 'Remote',
  links: [
    { label: 'debbie.codes', href: 'https://debbie.codes' },
    { label: 'linkedin.com/in/debbie-obrien', href: 'https://www.linkedin.com/in/debbie-obrien' },
    { label: 'github.com/debs-obrien', href: 'https://github.com/debs-obrien' },
    { label: 'x.com/debs_obrien', href: 'https://x.com/debs_obrien' },
  ] as CvLink[],
  contactNoteParts: [
    'To get in touch, use ',
    { text: 'the contact page', href: '/contact' },
    '.',
  ] as CvInlinePart[],
}

export const cvSummary = {
  lead:
    'I help developers adopt AI agents and developer tools by meeting them where they already work, in their coding agents and frameworks. At Microsoft I led developer education and community for Playwright and pushed for the official Playwright MCP server. Today I build with agents, MCP and agent skills every day and teach what I learn through videos, blog posts, talks and workshops, in English and Spanish.',
  lookingFor:
    'Looking for: Developer Relations, Developer Education or DX roles at companies building AI agents, developer tools or testing tools. Remote from Spain, happy to work US hours.',
}

export const cvExperience: CvRole[] = [
  {
    id: 'zephyr',
    company: 'Zephyr Cloud',
    years: '(2026)',
    title: 'Platform Engineer, Applied AI',
    bullets: [
      [
        'Built a Playwright agent inside Zephyr\'s AI Platform that drives Playwright over CDP, runs test requests in an embedded browser and returns an HTML report and trace.',
      ],
      [
        'Wrote 55 pages of end-user documentation with 59 screenshots in four days, using an AI agent and three reusable agent skills. ',
        { text: 'Write-up', href: 'https://debbie.codes/blog/documenting-product-with-ai-agent' },
        '.',
      ],
      [
        'Built an agent that tests the real app every hour and files bug reports, and end-to-end chat tests that run without paid model calls. Write-ups: ',
        { text: 'agent bug hunter', href: 'https://debbie.codes/blog/an-agent-that-hunts-bugs-while-i-sleep' },
        ' and ',
        { text: 'testing without model costs', href: 'https://debbie.codes/blog/testing-an-ai-product-without-burning-credit' },
        '.',
      ],
    ],
  },
  {
    id: 'block',
    company: 'Block',
    years: '(2026)',
    title: 'Senior Staff Developer Relations Engineer, Applied AI',
    bullets: [
      [
        'Wrote the goose v1.25.0 release blog post and produced its ',
        { text: 'release video', href: 'https://www.youtube.com/watch?v=9tbYbUkvxW0' },
        ' using goose, Remotion and a reusable agent skill. Role ended in a company-wide layoff.',
      ],
    ],
  },
  {
    id: 'ms',
    company: 'Microsoft',
    years: '(2022 to 2025)',
    title: 'Principal Technical Program Manager (Developer Relations)',
    intro: 'Led developer education and community for Playwright, in the Developer Division.',
    bullets: [
      [
        'Advocated for Playwright end-to-end testing, Playwright MCP and Playwright Agents through talks, documentation and learn content.',
      ],
      [
        'Pushed for the official Playwright MCP server and created its launch tutorials and demos. By Dec 2025 it had about 24K GitHub stars and 1M weekly npm downloads.',
      ],
      [
        'Grew Playwright\'s YouTube channel to 27K subscribers and launched its Discord, which reached 18K members. LinkedIn reached 44K followers, and Playwright\'s dev.to posts reached 269K views.',
      ],
      [
        'Built the Playwright Ambassador program, which grew to 10 ambassadors in 5 countries.',
      ],
      [
        'Weekly npm downloads of Playwright grew from about 570K to over 25M while I led its developer education.',
      ],
    ],
  },
  {
    id: 'bit',
    company: 'Bit',
    years: '(2021 to 2022)',
    title: 'Head Developer Advocate',
    bullets: [
      [
        'Advocated for component-driven development through demos built in the product, conference talks, podcasts, video, documentation and community outreach. Talk: ',
        { text: 'DevFest Nantes 2021', href: 'https://www.youtube.com/watch?v=nuDwgjkRNSI' },
        '.',
      ],
    ],
  },
  {
    id: 'nuxt',
    company: 'NuxtLabs',
    years: '(2020 to 2021)',
    title: 'Head of Learning and Developer Advocate',
    bullets: [
      [
        'Advocated for Nuxt through documentation, examples, videos, conference talks, podcasts and community outreach. Created the Nuxt Ambassadors program and managed the open source documentation site.',
      ],
    ],
  },
  {
    id: 'patterson',
    company: 'Patterson Agency',
    years: '(2018 to 2020)',
    title: 'Frontend Tech Lead',
    bullets: [
      [
        'Led a team of frontend developers on Vue and Angular projects, gave workshops to clients and applied performance best practices on large projects.',
      ],
    ],
  },
  {
    id: 'bluekiri',
    company: 'Bluekiri',
    years: '(2017 to 2018)',
    title: 'Frontend Architect',
    bullets: [
      [
        'Designed modular, scalable front-end architecture and led and mentored a team of front-end developers.',
      ],
    ],
  },
]

export const cvExperienceNote
  = 'Also taught and mentored for Vue School, Jamstack Explorers, OpenClassrooms and Treehouse.'

export const cvRecentProjects: CvInlinePart[][] = [
  [
    'Added ',
    { text: 'WebMCP', href: 'https://debbie.codes/blog/webmcp-on-my-site' },
    ' to debbie.codes, so AI agents that open the site in a browser can use tools on the page to find videos, posts, podcasts and courses.',
  ],
  [
    { text: 'Coffee with Debbie', href: 'https://debbie.codes/coffee-with-debbie' },
    ', a weekly solo video podcast about life in tech.',
  ],
  [
    'Built publishing skills in Grok Bot that write YouTube titles, descriptions and posts, publish blog posts, build conference slide decks and make tutorial videos with Remotion.',
  ],
]

export const cvTalks: CvTalk[] = [
  {
    event: 'Vue Amsterdam 2026',
    title: 'The Agentic Developer: Orchestrating AI Workflows with MCPs',
    href: 'https://www.youtube.com/watch?v=PbC5m-4P4hU',
  },
  {
    event: 'NDC 2026',
    title: 'Supercharged Testing: AI-Powered Workflows with Playwright + MCP',
    href: 'https://www.youtube.com/watch?v=Numb52aJkJw',
  },
  {
    event: 'Microsoft Build 2025',
    title: 'Advanced Playwright Debugging and Test Resilience',
    href: 'https://www.youtube.com/watch?v=zyOJfGtJ3Rw',
  },
  {
    event: 'Azure Dev Summit 2025',
    title: 'From Prompt to Context Engineering',
    href: 'https://www.youtube.com/watch?v=-7o0S1V4lKg',
  },
  {
    event: 'Frontend Nation 2025',
    title: 'AI-Powered Debugging and Browser Automation with Playwright MCP',
    href: 'https://www.youtube.com/watch?v=rrrklkDzQ1M',
  },
  {
    event: 'MiduConf 2022',
    title: 'Aprende Tests End to End con Playwright (in Spanish)',
    href: 'https://www.youtube.com/watch?v=WlDkXteR8io',
  },
]

export const cvTalksNoteParts: CvInlinePart[] = [
  'Speaking at conferences since 2018. Full list: ',
  {
    text: 'debbie.codes/videos/tags/conference-talk',
    href: 'https://debbie.codes/videos/tags/conference-talk',
  },
]

export const cvSkills: CvSkill[] = [
  {
    label: 'Developer education',
    detail: 'videos, blog posts, talks, workshops, documentation, sample code',
  },
  {
    label: 'AI and testing',
    detail: 'agents, MCP, agent skills, Playwright, end-to-end testing',
  },
  {
    label: 'Engineering',
    detail: 'TypeScript, JavaScript, React, Vue, Nuxt, CSS, web performance',
  },
  {
    label: 'Languages',
    detail: 'English, Spanish (talks and workshops in both)',
  },
]

export const cvAwards: string[] = [
  'Google Developer Expert, web technologies, 2019 to present',
  'Former Microsoft MVP, awarded 2020',
  'GitHub Star alumni',
  'Cloudinary Media Developer Expert',
  'Anthropic certificates, March 2026: Claude Code in Action, Building with the Claude API, Introduction to Model Context Protocol, Introduction to agent skills',
]

export const cvEducation = {
  school: 'University of Dundee',
  detail: 'Postgraduate, 2016 to 2018',
}

/** Section headings shown on /cv and /cv.md (drift-check targets). */
export const cvSectionHeadings = [
  'Summary',
  'Experience',
  'Recent projects',
  'Selected talks',
  'Skills',
  'Awards and recognition',
  'Education',
] as const

export function cvJobTitles() {
  return cvExperience.map(role => role.title)
}

export function inlinePlainText(parts: CvInlinePart[]) {
  return parts.map(part => (typeof part === 'string' ? part : part.text)).join('')
}

/** llms.txt role blurb opener (kept in sync with the CV headline). */
export function cvLlmsSummaryLead() {
  return `Debbie O'Brien is a ${cvProfile.headline}, known for Playwright, testing, and DevRel.`
}

/**
 * Plain-text strings that must appear on both /cv and /cv.md.
 * Used by the drift behaviour test (not a copy-pinning snapshot).
 */
export function cvExpectedPlainStrings() {
  const strings: string[] = [
    cvProfile.name,
    cvProfile.headline,
    cvSummary.lead,
    cvSummary.lookingFor,
    ...cvSectionHeadings,
    cvExperienceNote,
    `${cvEducation.school}, ${cvEducation.detail}`,
  ]

  for (const role of cvExperience) {
    strings.push(role.company, role.years, role.title)
    if (role.intro)
      strings.push(role.intro)
    for (const bullet of role.bullets)
      strings.push(inlinePlainText(bullet))
  }

  for (const project of cvRecentProjects)
    strings.push(inlinePlainText(project))

  for (const talk of cvTalks)
    strings.push(talk.event, talk.title)

  strings.push(inlinePlainText(cvTalksNoteParts))

  for (const skill of cvSkills)
    strings.push(skill.label, skill.detail)

  strings.push(...cvAwards)

  return strings
}
