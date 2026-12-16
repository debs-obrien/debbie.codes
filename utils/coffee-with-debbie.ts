/**
 * Coffee with Debbie show data.
 * Episode 1 chapters match live YouTube player markers
 * from fetchYouTubePlayerChapters('RKdxx2QsWe8') (verified 2026-11-25).
 * Episode 2 chapters are from the episode pack; confirm against the live player.
 * Episode 3 chapters are from the episode pack; confirm against the live player.
 * Episode 4 chapters are from the episode pack; confirm against the live player.
 * COFFEE_SHOW_VIDEO_ID is episode 1's ID. coffeeListenLinks.youtube points at the latest episode.
 */

export const COFFEE_SHOW_VIDEO_ID = 'RKdxx2QsWe8'

export interface ShowChapter {
  time: number
  title: string
}

export interface ShowEpisode {
  number: number
  title: string
  date: string
  duration: string
  short: string
  blogPath: string
  videoId: string
  chapters: ShowChapter[]
}

/** Format seconds as m:ss / mm:ss for chapter labels. */
export function formatChapterTime(seconds: number): string {
  const total = Math.max(0, Math.trunc(seconds))
  const m = Math.floor(total / 60)
  const s = total % 60
  return `${m}:${String(s).padStart(2, '0')}`
}

export const coffeeWithDebbieChapters: ShowChapter[] = [
  { time: 0, title: 'Intro' },
  { time: 33, title: 'Why tech hiring feels broken' },
  { time: 93, title: 'DevRel travel expectations' },
  { time: 263, title: 'The San Francisco bias' },
  { time: 400, title: 'The end of remote work?' },
  { time: 451, title: 'The toll of long interview loops' },
  { time: 545, title: 'Backup plans and staying passionate' },
  { time: 591, title: 'AI is shrinking startup teams' },
  { time: 675, title: 'How I apply for jobs with AI' },
  { time: 882, title: 'Recruiters and empathy' },
  { time: 972, title: 'The future of personal AI assistants' },
  { time: 1040, title: 'Bring back the human touch' },
  { time: 1112, title: 'Advice if you\'re job hunting' },
  { time: 1214, title: 'Outro' },
]

export const coffeeWithDebbieEpisodes: ShowEpisode[] = [
  {
    number: 4,
    title: 'It\'s Okay to Slow Down',
    date: '2026-12-16',
    duration: '16 min 24 sec',
    short: 'What has helped me with hiring, from my network and my career bot to tidying up my profiles, and what a run taught me about slowing down over Christmas and starting again in the new year.',
    blogPath: '/blog/coffee-with-debbie-4-its-okay-to-slow-down',
    videoId: '8oaUDTaCI0Y',
    chapters: [
      { time: 0, title: 'Intro' },
      { time: 4, title: 'Back from a run: hopefully the last one on hiring' },
      { time: 30, title: 'A hard time of year' },
      { time: 61, title: 'Using AI to find the right roles' },
      { time: 102, title: 'Why applications rarely get interviews' },
      { time: 135, title: 'My network and referrals' },
      { time: 174, title: 'All my eggs in one basket' },
      { time: 241, title: 'My career bot and a DevRel week for each company' },
      { time: 279, title: 'An interview question every hour' },
      { time: 332, title: 'Voice chats to prep for interviews' },
      { time: 358, title: 'Tidying up GitHub, LinkedIn and my website' },
      { time: 378, title: 'A CV page, a hire me page and a voice agent' },
      { time: 464, title: 'The industry is crazy, so stay positive' },
      { time: 482, title: 'My hardest year and my most fun year' },
      { time: 541, title: 'Learning from talks and software factories' },
      { time: 607, title: 'What today\'s run taught me' },
      { time: 668, title: 'Is it okay to stop for a bit?' },
      { time: 723, title: 'Thinking about leaving the industry' },
      { time: 766, title: 'Why I\'m not ready to give up' },
      { time: 795, title: 'Slowing down over Christmas' },
      { time: 886, title: 'There\'s still a lot of work to be done' },
      { time: 901, title: 'Keep running at your pace' },
      { time: 952, title: 'Thank you to this community' },
      { time: 970, title: 'Outro' },
    ],
  },
  {
    number: 3,
    title: 'How I Keep Going After Rejection',
    date: '2026-12-09',
    duration: '16 min 0 sec',
    short: 'Another rejection, why I think hiring is all about people right now, and what helps me keep going, from taking a moment when it hurts to what a half marathon taught me.',
    blogPath: '/blog/coffee-with-debbie-3-how-i-keep-going-after-rejection',
    videoId: 'EDINh3G-8gI',
    chapters: [
      { time: 0, title: 'Intro' },
      { time: 4, title: 'Still talking about tech hiring' },
      { time: 30, title: 'Thank you for all the support' },
      { time: 61, title: 'When job loss gets the most reach' },
      { time: 101, title: 'Another rejection' },
      { time: 182, title: 'Checking my phone at 4 a.m.' },
      { time: 251, title: 'Why am I not getting chosen?' },
      { time: 301, title: 'Feedback and the roles that come to me' },
      { time: 345, title: 'How to keep going' },
      { time: 396, title: 'Hiring is all about people right now' },
      { time: 476, title: 'Keeping your spirits up at Christmas' },
      { time: 551, title: 'Take a moment when it hurts' },
      { time: 636, title: 'How do you not give up?' },
      { time: 656, title: 'What a half marathon taught me' },
      { time: 754, title: 'People carry us through' },
      { time: 789, title: 'Talk about it and get support' },
      { time: 854, title: 'Why I still have hope' },
      { time: 946, title: 'Outro' },
    ],
  },
  {
    number: 2,
    title: 'How I\'d Hire in the Age of AI',
    date: '2026-11-30',
    duration: '17 min 56 sec',
    short: 'The take-home challenge that was a week\'s work and why I said no, why I don\'t think CVs help, and how I\'d hire DevRel people instead.',
    blogPath: '/blog/coffee-with-debbie-2-how-id-hire-in-the-age-of-ai',
    videoId: '_Xh-Kx51nYc',
    chapters: [
      { time: 0, title: 'Intro' },
      { time: 24, title: 'How easy it is to start a podcast' },
      { time: 160, title: 'Continuing the hiring conversation' },
      { time: 208, title: 'A take-home that was a week\'s work' },
      { time: 440, title: 'Giving away expertise for free' },
      { time: 537, title: 'How I\'d evaluate candidates' },
      { time: 554, title: 'Why CVs don\'t help' },
      { time: 637, title: 'Better application questions' },
      { time: 682, title: 'Show me your best work' },
      { time: 829, title: 'Treat interviews like a podcast' },
      { time: 877, title: 'Processes are taking too long' },
      { time: 965, title: 'Don\'t walk away' },
      { time: 1046, title: 'Outro' },
    ],
  },
  {
    number: 1,
    title: 'Is Tech Hiring Broken? Here\'s What I\'m Seeing',
    date: '2026-11-24',
    duration: '20 min 40 sec',
    short: 'Why I think hiring in tech is broken, DevRel travel, the San Francisco bias, how I apply for jobs with AI, and why we need the human touch.',
    blogPath: '/blog/coffee-with-debbie-1-is-tech-hiring-broken',
    videoId: COFFEE_SHOW_VIDEO_ID,
    chapters: coffeeWithDebbieChapters,
  },
]

export const coffeeShowCover = {
  src600: '/images/podcasts/coffee-with-debbie-cover-600.webp',
  src1200: '/images/podcasts/coffee-with-debbie-cover-1200.webp',
  jpg600: '/images/podcasts/coffee-with-debbie-cover-600.jpg',
  jpg1200: '/images/podcasts/coffee-with-debbie-cover-1200.jpg',
  og: '/images/podcasts/og-coffee-with-debbie-1200x630.png',
  alt: 'Coffee with Debbie cover art',
}

export const coffeeListenLinks = {
  spotify: 'https://open.spotify.com/show/18L8sfkO2opyo4WKKaLxAA',
  youtube: 'https://youtu.be/8oaUDTaCI0Y',
  apple: 'https://podcasts.apple.com/us/podcast/coffee-with-debbie/id6839372563',
  amazonMusic: 'https://music.amazon.com/podcasts/721f9595-d6f2-4ea0-b159-a3a6eb7d9680',
} as const
