export type Sections = 'blog' | 'podcasts' | 'videos' | 'courses'

interface BaseContent {
  title: string
  date: string
  description: string
  tags: string[]
  image?: string
  url?: string
  path?: string
}

export interface Video extends BaseContent {
  video: string
  start?: number
  host?: string
  conference?: string
  chapters?: { time: number, title: string }[]
  featured?: boolean
  featuredOrder?: number
}

export interface Podcast extends BaseContent {
  host: string
  provider?: string
}

export interface Course extends BaseContent {
  provider: string
  platform: string
}

export interface BlogPost extends BaseContent {
  ogImage?: string
  provider?: string
  published: boolean
  canonical?: string
  body?: string
  content?: string
  /** Whole minutes from content:file:afterParse; list queries select this instead of body. */
  readingMinutes?: number
}

export type BlogPostPreview = BlogPost
export type PodcastPreview = Podcast
export type VideoPreview = Video
export type CoursePreview = Course

export interface PrevNext {
  title?: string
  path?: string
}

export interface Navigation {
  url: string
  link: string
  /** When true, omit from header/footer/mobile nav. Page + sitemap stay as-is. */
  hidden?: boolean
  /** When true, show in the footer only (not top or mobile nav). */
  footerOnly?: boolean
}
