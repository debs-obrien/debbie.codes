#!/usr/bin/env node
/**
 * Capture a desktop viewport PNG of a URL with Playwright.
 *
 * Usage:
 *   node qa/scripts/capture-qa-screenshot.mjs --url https://debbie.codes/ --out /tmp/shot.png
 *   node qa/scripts/capture-qa-screenshot.mjs --url https://debbie.codes/ --out /tmp/shot.png --selector "main"
 *
 * Selector is optional and must look like a simple CSS selector (no JS).
 */
import { mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import process from 'node:process'
import { pathToFileURL } from 'node:url'
import { chromium } from 'playwright'
import {
  DESKTOP_VIEWPORT,
  isAllowedCaptureUrl,
  sanitizeScreenshotBasename,
} from './qa-screenshots.mjs'

/** Allow only simple CSS selectors (no functions / attrs with scripts). */
export function isSafeCssSelector(selector = '') {
  const s = String(selector || '').trim()
  if (!s || s.length > 200)
    return false
  if (/javascript:|expression\s*\(/i.test(s))
    return false
  // Printable ASCII only; reject statement/block separators.
  for (const ch of s) {
    const code = ch.codePointAt(0) ?? 0
    if (code < 0x20 || code > 0x7E)
      return false
    if (ch === ';' || ch === '{' || ch === '}')
      return false
  }
  return true
}

function parseArgs(argv) {
  const out = { url: '', outPath: '', selector: '', help: false, timeoutMs: 30_000 }
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    if (a === '--help' || a === '-h')
      out.help = true
    else if (a === '--url')
      out.url = argv[++i] || ''
    else if (a === '--out')
      out.outPath = argv[++i] || ''
    else if (a === '--selector')
      out.selector = argv[++i] || ''
    else if (a === '--timeout-ms')
      out.timeoutMs = Number.parseInt(argv[++i] || '', 10) || 30_000
  }
  return out
}

/**
 * Host for a request/ws URL, or empty when unparseable.
 * @param {string} raw
 */
function hostOf(raw) {
  try {
    return new URL(raw).hostname
  }
  catch {
    return ''
  }
}

/**
 * @param {{ url: string, outPath: string, selector?: string, timeoutMs?: number }} opts
 */
export async function captureQaScreenshot(opts) {
  const url = String(opts.url || '').trim()
  const outPath = String(opts.outPath || '').trim()
  if (!url || !outPath)
    throw new Error('url and outPath are required')
  let parsed
  try {
    parsed = new URL(url)
  }
  catch {
    throw new Error('invalid url')
  }
  if (parsed.protocol !== 'https:')
    throw new Error('url must be https')
  if (!isAllowedCaptureUrl(url))
    throw new Error('url host not allowlisted for capture')

  const base = sanitizeScreenshotBasename(outPath.split('/').pop() || 'shot.png')
  if (!base)
    throw new Error('unsafe out basename')

  const selector = String(opts.selector || '').trim()
  if (selector && !isSafeCssSelector(selector))
    throw new Error('unsafe selector')

  mkdirSync(dirname(outPath), { recursive: true })

  const expectedHost = parsed.hostname
  const browser = await chromium.launch({
    channel: process.env.CI ? 'chrome' : undefined,
  })
  try {
    const context = await browser.newContext({
      viewport: DESKTOP_VIEWPORT,
      serviceWorkers: 'block',
    })
    // Context-level lock so popups inherit the same host allowlist.
    await context.route('**/*', async (route) => {
      const host = hostOf(route.request().url())
      if (!host || host !== expectedHost)
        return route.abort()
      return route.continue()
    })
    await context.routeWebSocket(/.*/, (ws) => {
      const host = hostOf(ws.url())
      if (!host || host !== expectedHost) {
        ws.close()
        return
      }
      ws.connectToServer()
    })

    const page = await context.newPage()
    context.on('page', (popup) => {
      if (popup !== page) {
        popup.close().catch(() => {})
      }
    })

    await page.goto(url, {
      waitUntil: 'domcontentloaded',
      timeout: opts.timeoutMs ?? 30_000,
    })
    const finalHost = hostOf(page.url())
    if (!finalHost)
      throw new Error('capture landed on invalid url')
    if (finalHost !== expectedHost)
      throw new Error(`capture navigated away from ${expectedHost} to ${finalHost}`)
    // Brief settle for fonts / late layout without a full networkidle wait.
    await new Promise(r => setTimeout(r, 500))
    if (selector) {
      const loc = page.locator(selector).first()
      await loc.waitFor({ state: 'visible', timeout: opts.timeoutMs ?? 30_000 })
      await loc.screenshot({ path: outPath, type: 'png' })
    }
    else {
      await page.screenshot({ path: outPath, type: 'png', fullPage: false })
    }
    await context.close()
  }
  finally {
    await browser.close()
  }
  return outPath
}

async function main() {
  const args = parseArgs(process.argv.slice(2))
  if (args.help || !args.url || !args.outPath) {
    console.error('Usage: node qa/scripts/capture-qa-screenshot.mjs --url URL --out path.png [--selector CSS]')
    process.exit(args.help ? 0 : 2)
  }
  await captureQaScreenshot(args)
  console.log(args.outPath)
}

const isDirectRun = process.argv[1]
  && import.meta.url === pathToFileURL(process.argv[1]).href
if (isDirectRun) {
  main().catch((err) => {
    console.error(String(err && err.message ? err.message : err))
    process.exit(1)
  })
}
