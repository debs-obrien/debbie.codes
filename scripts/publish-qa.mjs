/**
 * Preview / production QA for publish auto-merge entries.
 *
 * Videos and podcasts on debbie.codes are list-page surfaces (no per-slug
 * routes). This script asserts each entry appears on /videos or /podcasts
 * (using search when needed so pagination/cutoff cannot hide it), the embed
 * or external player link is correct, list-page OG/Twitter meta looks healthy,
 * and captures full-page + entry-card screenshots.
 *
 * Usage:
 *   PUBLISH_QA_ENTRIES='[...]' PUBLISH_QA_BASE_URL=https://... \
 *   PUBLISH_QA_OUT_DIR=./publish-qa-out node scripts/publish-qa.mjs
 *
 * Exit 0 on all pass; exit 1 on any failure. Writes results.json + pngs.
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import process from 'node:process'
import { chromium } from '@playwright/test'

const baseURL = (process.env.PUBLISH_QA_BASE_URL || '').replace(/\/$/, '')
const outDir = process.env.PUBLISH_QA_OUT_DIR || 'publish-qa-out'
const entries = JSON.parse(process.env.PUBLISH_QA_ENTRIES || '[]')
const widths = [1280, 390]

if (!baseURL) {
  console.error('PUBLISH_QA_BASE_URL is required')
  process.exit(2)
}
if (!Array.isArray(entries) || entries.length === 0) {
  console.error('PUBLISH_QA_ENTRIES must be a non-empty JSON array')
  process.exit(2)
}

mkdirSync(outDir, { recursive: true })

/**
 * @param {import('@playwright/test').Page} page
 */
async function readMeta(page) {
  return page.evaluate(() => {
    const prop = (name) => {
      const el = document.querySelector(`meta[property="${name}"]`)
      return el?.getAttribute('content') || ''
    }
    const name = (n) => {
      const el = document.querySelector(`meta[name="${n}"]`)
      return el?.getAttribute('content') || ''
    }
    return {
      ogTitle: prop('og:title'),
      ogImage: prop('og:image'),
      ogUrl: prop('og:url'),
      twitterCard: name('twitter:card'),
    }
  })
}

/**
 * @param {string} url
 */
async function urlReachable(url) {
  try {
    const res = await fetch(url, { method: 'GET', redirect: 'follow' })
    return res.ok
  }
  catch {
    return false
  }
}

function escapeRegExp(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

/**
 * Fill BlogSearch until results activate (hydration retry).
 * @param {import('@playwright/test').Page} page
 * @param {string} query
 * @param {RegExp} searchboxName
 */
async function activateSearch(page, query, searchboxName) {
  const search = page.getByRole('searchbox', { name: searchboxName })
  if (!(await search.count()))
    return false
  const deadline = Date.now() + 12_000
  while (Date.now() < deadline) {
    await search.fill(query)
    const heading = page.getByRole('heading', { level: 2, name: /Search results/i })
    if (await heading.isVisible().catch(() => false))
      return true
    await page.waitForTimeout(400)
  }
  return false
}

/**
 * @param {import('@playwright/test').Page} page
 * @param {object} entry
 */
async function revealEntry(page, entry) {
  if (entry.kind === 'video') {
    // /videos only shows top-row + 24 latest; search finds older edits.
    const query = entry.title || entry.videoId || entry.slug || ''
    const foundOnLoad = entry.videoId
      ? await page.locator(`lite-youtube[videoid="${entry.videoId}"]`).count()
      : 0
    if (foundOnLoad > 0)
      return
    await activateSearch(page, query, /^Search$/i)
    return
  }

  const query = entry.title || entry.slug || ''
  const searched = await activateSearch(page, query, /Search guest appearances/i)
  if (!searched) {
    const toggle = page.getByTestId('guest-appearances-toggle')
    if (await toggle.count())
      await toggle.click().catch(() => {})
  }
}

/**
 * @param {import('@playwright/test').Page} page
 * @param {object} entry
 */
async function assertEntry(page, entry) {
  /** @type {{ check: string, ok: boolean, detail: string }[]} */
  const checks = []
  const listPath = entry.listPath || (entry.kind === 'podcast' ? '/podcasts' : '/videos')
  const listUrl = `${baseURL}${listPath}`

  const listRes = await page.goto(listPath, { waitUntil: 'domcontentloaded' })
  const listStatus = listRes?.status() ?? 0
  checks.push({
    check: 'list_page_http',
    ok: listStatus === 200,
    detail: `${listUrl} -> ${listStatus}`,
  })

  checks.push({
    check: 'entry_surface_http',
    ok: listStatus === 200,
    detail: `list surface used as entry page (${listPath}); no per-slug route`,
  })

  await revealEntry(page, entry)

  if (entry.kind === 'video') {
    const embed = page.locator(`lite-youtube[videoid="${entry.videoId}"]`).first()
    const embedCount = await page.locator(`lite-youtube[videoid="${entry.videoId}"]`).count()
    checks.push({
      check: 'list_has_embed',
      ok: embedCount > 0,
      detail: `lite-youtube videoid=${entry.videoId} count=${embedCount}`,
    })

    if (entry.title) {
      const titleVisible = await page.getByText(entry.title, { exact: false }).first().isVisible().catch(() => false)
      checks.push({
        check: 'list_has_title',
        ok: titleVisible,
        detail: `title "${entry.title}" visible=${titleVisible}`,
      })
    }

    if (embedCount > 0)
      await embed.scrollIntoViewIfNeeded()
  }
  else {
    const titleRe = new RegExp(escapeRegExp(entry.title || entry.slug || ''), 'i')
    let titleLink = page.getByRole('link', { name: titleRe }).first()
    let titleCount = await page.getByRole('link', { name: titleRe }).count()

    if (entry.url) {
      const byHref = page.locator(`a[href="${entry.url}"]`)
      if (await byHref.count()) {
        titleLink = byHref.first()
        titleCount = await byHref.count()
      }
    }

    checks.push({
      check: 'list_has_title',
      ok: titleCount > 0,
      detail: `podcast link for "${entry.title}" count=${titleCount}`,
    })

    if (entry.url && titleCount > 0) {
      const href = await titleLink.getAttribute('href')
      const ok = Boolean(href && (href === entry.url || href.startsWith(entry.url)))
      checks.push({
        check: 'player_or_external_url',
        ok,
        detail: `href=${href || '(none)'} expected=${entry.url}`,
      })
      await titleLink.scrollIntoViewIfNeeded()
    }
    else if (entry.url) {
      checks.push({
        check: 'player_or_external_url',
        ok: false,
        detail: `could not resolve link for ${entry.url}`,
      })
    }
  }

  const meta = await readMeta(page)
  checks.push({
    check: 'og:title',
    ok: Boolean(meta.ogTitle),
    detail: meta.ogTitle || '(empty)',
  })
  checks.push({
    check: 'og:url',
    ok: Boolean(meta.ogUrl),
    detail: meta.ogUrl || '(empty)',
  })
  checks.push({
    check: 'twitter:card',
    ok: Boolean(meta.twitterCard),
    detail: meta.twitterCard || '(empty)',
  })

  let ogImageOk = false
  let ogImageDetail = meta.ogImage || '(empty)'
  if (meta.ogImage) {
    const absolute = meta.ogImage.startsWith('http')
      ? meta.ogImage
      : new URL(meta.ogImage, baseURL).href
    ogImageOk = await urlReachable(absolute)
    ogImageDetail = `${absolute} reachable=${ogImageOk}`
  }
  checks.push({
    check: 'og:image',
    ok: ogImageOk,
    detail: ogImageDetail,
  })

  /** @type {Record<string, string>} */
  const screenshots = {}
  const safeSlug = String(entry.slug || entry.videoId || 'entry').replace(/[^\w.-]+/g, '-')

  for (const width of widths) {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 800 })
    await page.goto(listPath, { waitUntil: 'domcontentloaded' })
    await revealEntry(page, entry)

    const listShot = join(outDir, `${safeSlug}-list-${width}.png`)
    await page.screenshot({ path: listShot, fullPage: true })
    screenshots[`list-${width}`] = listShot

    if (entry.kind === 'video') {
      const embed = page.locator(`lite-youtube[videoid="${entry.videoId}"]`).first()
      if (await embed.count()) {
        await embed.scrollIntoViewIfNeeded()
        const card = embed.locator('xpath=ancestor::article[1]')
        const target = (await card.count()) ? card : embed
        const entryShot = join(outDir, `${safeSlug}-entry-${width}.png`)
        await target.screenshot({ path: entryShot })
        screenshots[`entry-${width}`] = entryShot
      }
    }
    else {
      const link = page.getByRole('link', { name: new RegExp(escapeRegExp(entry.title || entry.slug), 'i') }).first()
      if (await link.count()) {
        await link.scrollIntoViewIfNeeded()
        const row = link.locator('xpath=ancestor::li[1]')
        const target = (await row.count()) ? row : link
        const entryShot = join(outDir, `${safeSlug}-entry-${width}.png`)
        await target.screenshot({ path: entryShot })
        screenshots[`entry-${width}`] = entryShot
      }
    }
  }

  const passed = checks.every(c => c.ok)
  return {
    entry,
    listPath,
    passed,
    checks,
    screenshots,
    meta,
  }
}

const browser = await chromium.launch({
  channel: process.env.CI ? 'chrome' : undefined,
})
const context = await browser.newContext({ baseURL })
const page = await context.newPage()

/** @type {object[]} */
const results = []
let allPassed = true

for (const entry of entries) {
  console.log(`QA ${entry.kind}: ${entry.title || entry.slug}`)
  const result = await assertEntry(page, entry)
  results.push(result)
  if (!result.passed)
    allPassed = false
  for (const check of result.checks) {
    console.log(`  ${check.ok ? 'PASS' : 'FAIL'} ${check.check}: ${check.detail}`)
  }
}

await browser.close()

const payload = {
  baseURL,
  passed: allPassed,
  results,
}
writeFileSync(join(outDir, 'results.json'), `${JSON.stringify(payload, null, 2)}\n`)

if (!allPassed) {
  console.error('Publish QA failed.')
  process.exit(1)
}

console.log('Publish QA passed.')
