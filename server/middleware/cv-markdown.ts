import { defineEventHandler, getRequestURL, setHeader } from 'h3'
import { cvMeta } from '../../utils/cv-content'
import { renderCvMarkdown } from '../../utils/cv-markdown'

/**
 * Serve /cv.md as text/markdown for agents.
 * Middleware (not a Nitro *.md route) matches the blog markdown pattern.
 */
export default defineEventHandler((event) => {
  const pathname = getRequestURL(event).pathname.replace(/\/$/, '')
  if (pathname !== '/cv.md')
    return

  setHeader(event, 'Content-Type', 'text/markdown; charset=utf-8')
  setHeader(event, 'Link', `<${cvMeta.canonical}>; rel="canonical"`)
  setHeader(event, 'X-Robots-Tag', 'noindex')
  setHeader(event, 'Cache-Control', 'public, max-age=3600')
  return renderCvMarkdown()
})
