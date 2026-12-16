/**
 * Unit checks for Accept: text/markdown negotiation (Netlify edge parity).
 * Run: npm run test:blog-accept-markdown
 */
import { describe, expect, it } from 'vitest'
import {
  blogHtmlSlug,
  MARKDOWN_NOT_FOUND,
  prefersMarkdown,
  quality,
} from '../utils/blog-accept-markdown.ts'

describe('prefersMarkdown (Netlify edge parity)', () => {
  it('requires an explicit text/markdown token (not */* alone)', () => {
    expect(prefersMarkdown('*/*')).toBe(false)
    expect(prefersMarkdown('text/html,application/xhtml+xml,*/*;q=0.8')).toBe(false)
  })

  it('accepts bare text/markdown', () => {
    expect(prefersMarkdown('text/markdown')).toBe(true)
  })

  it('rejects text/markdown;q=0', () => {
    expect(prefersMarkdown('text/markdown;q=0, */*;q=1')).toBe(false)
    expect(quality('text/markdown;q=0, */*;q=1', 'text/markdown')).toBe(0)
  })

  it('rejects when HTML is preferred over markdown', () => {
    expect(prefersMarkdown('text/html, text/markdown;q=0.5')).toBe(false)
  })

  it('accepts when markdown q >= html q', () => {
    expect(prefersMarkdown('text/markdown, text/html;q=0.9')).toBe(true)
  })
})

describe('blogHtmlSlug', () => {
  it('matches HTML blog slugs only', () => {
    expect(blogHtmlSlug('/blog/webmcp-on-my-site')).toBe('webmcp-on-my-site')
    expect(blogHtmlSlug('/blog/webmcp-on-my-site/')).toBe('webmcp-on-my-site')
  })

  it('rejects .md paths and nested segments', () => {
    expect(blogHtmlSlug('/blog/webmcp-on-my-site.md')).toBeNull()
    expect(blogHtmlSlug('/blog/tags/nuxt')).toBeNull()
    expect(blogHtmlSlug('/blog/page/1')).toBeNull()
  })
})

describe('markdown 404 body', () => {
  it('matches live size (~146 B) with discovery links', () => {
    expect(MARKDOWN_NOT_FOUND.length).toBe(146)
    expect(MARKDOWN_NOT_FOUND).toContain('https://debbie.codes/llms.txt')
    expect(MARKDOWN_NOT_FOUND).toContain('https://debbie.codes/sitemap.xml')
  })
})
