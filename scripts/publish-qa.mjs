/**
 * Preview / production QA for publish auto-merge entries.
 *
 * Videos and podcasts on debbie.codes are list-page surfaces (no per-slug
 * routes). This script asserts each entry appears on /videos or /podcasts
 * (using search when needed), YouTube oEmbed / podcast URL health, entry
 * image paint, axe a11y on the list page, banned IDs absent from HTML, and
 * no console errors. Captures screenshots at 1280 and 390.
 *
 * Usage:
 *   PUBLISH_QA_ENTRIES='[...]' PUBLISH_QA_BASE_URL=https://... \
 *   PUBLISH_QA_OUT_DIR=./publish-qa-out node scripts/publish-qa.mjs
 *
 * Optional:
 *   PUBLISH_QA_EXPECT_SHA: require <meta name="debbie-git-sha"> to match
 *
 * Exit 0 on all pass; exit 1 on any failure. Writes results.json + pngs.
 */
import { spawnSync } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import process from 'node:process'
import AxeBuilder from '@axe-core/playwright'
import { chromium } from '@playwright/test'
import { sanitizeLogReason } from './publish-eligibility.mjs'
import {
  checkYoutubeOembed,
  findBannedIdsInHtml,
  validatePodcastUrlForQa,
} from './publish-qa-checks.mjs'
import { isDeployMetaAcceptable } from './publish-smoke-policy.mjs'

const baseURL = (process.env.PUBLISH_QA_BASE_URL || '').replace(/\/$/, '')
const outDir = process.env.PUBLISH_QA_OUT_DIR || 'publish-qa-out'
const entries = JSON.parse(process.env.PUBLISH_QA_ENTRIES || '[]')
const expectSha = (process.env.PUBLISH_QA_EXPECT_SHA || '').trim()
const allowDescendant = process.env.PUBLISH_QA_ALLOW_DESCENDANT === 'true'
const widths = [1280, 390]

/**
 * @param {string} base
 * @param {string} head
 * @returns {string} compare status or 'missing'
 */
function compareStatus(base, head) {
  const repo = process.env.GITHUB_REPOSITORY || process.env.REPO || ''
  if (!repo || !base || !head)
    return 'missing'
  const res = spawnSync(
    'gh',
    ['api', `repos/${repo}/compare/${base}...${head}`, '--jq', '.status'],
    { encoding: 'utf8' },
  )
  if (res.status !== 0)
    return 'missing'
  return String(res.stdout || '').trim() || 'missing'
}

const AXE_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']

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
      gitSha: name('debbie-git-sha'),
    }
  })
}

/**
 * @param {string} url
 */
async function fetchHeaders(url) {
  try {
    const res = await fetch(url, { method: 'GET', redirect: 'follow' })
    return {
      ok: res.ok,
      status: res.status,
      contentType: res.headers.get('content-type') || '',
    }
  }
  catch (err) {
    return {
      ok: false,
      status: 0,
      contentType: '',
      error: err instanceof Error ? err.message : String(err),
    }
  }
}

function escapeRegExp(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

/**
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
 * Resolve entry image URL against the QA base.
 * @param {object} entry
 */
function entryImageUrl(entry) {
  const image = String(entry.image || '').trim()
  if (!image)
    return ''
  if (image.startsWith('http://') || image.startsWith('https://'))
    return image
  return new URL(image, baseURL).href
}

/**
 * @param {import('@playwright/test').Page} page
 * @param {object} entry
 * @param {{ check: string, ok: boolean, detail: string }[]} checks
 * @param {string[]} consoleErrors
 */
async function assertEntry(page, entry, checks, consoleErrors) {
  const listPath = entry.listPath || (entry.kind === 'podcast' ? '/podcasts' : '/videos')
  const listUrl = `${baseURL}${listPath}`

  consoleErrors.length = 0
  const listRes = await page.goto(listPath, { waitUntil: 'domcontentloaded' })
  const listStatus = listRes?.status() ?? 0
  checks.push({
    check: 'list_page_http',
    ok: listStatus === 200,
    detail: `${listUrl} -> ${listStatus}`,
  })

  if (expectSha) {
    const meta = await readMeta(page)
    let ok = meta.gitSha === expectSha
    let detail = `meta=${meta.gitSha || '(empty)'} expected=${expectSha}`
    if (!ok && allowDescendant && meta.gitSha) {
      const status = compareStatus(expectSha, meta.gitSha)
      const accepted = isDeployMetaAcceptable(expectSha, meta.gitSha, status)
      ok = accepted.ok
      detail = accepted.reason
    }
    checks.push({
      check: 'debbie_git_sha',
      ok,
      detail,
    })
  }

  await revealEntry(page, entry)

  if (entry.kind === 'video') {
    const embedCount = await page.locator(`lite-youtube[videoid="${entry.videoId}"]`).count()
    checks.push({
      check: 'list_has_embed',
      ok: embedCount > 0,
      detail: `lite-youtube videoid=${entry.videoId} count=${embedCount}`,
    })

    const oembed = await checkYoutubeOembed(entry.videoId)
    checks.push({
      check: 'youtube_oembed',
      ok: oembed.ok,
      detail: oembed.detail,
    })

    if (entry.title) {
      const titleVisible = await page.getByText(entry.title, { exact: false }).first().isVisible().catch(() => false)
      checks.push({
        check: 'list_has_title',
        ok: titleVisible,
        detail: `title "${entry.title}" visible=${titleVisible}`,
      })
    }

    if (embedCount > 0) {
      const embed = page.locator(`lite-youtube[videoid="${entry.videoId}"]`).first()
      await embed.scrollIntoViewIfNeeded()
    }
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

    if (entry.url) {
      const pathCheck = validatePodcastUrlForQa(entry.url)
      checks.push({
        check: 'podcast_url_path',
        ok: pathCheck.ok,
        detail: pathCheck.ok
          ? `${entry.url} path ok (botBlock=${pathCheck.botBlock})`
          : pathCheck.reason || 'path check failed',
      })
      if (pathCheck.ok && !pathCheck.botBlock) {
        const podcastFetch = await fetchHeaders(entry.url)
        checks.push({
          check: 'podcast_url_http',
          ok: podcastFetch.status >= 200 && podcastFetch.status < 300,
          detail: `${entry.url} -> ${podcastFetch.status}`,
        })
      }
      else if (pathCheck.ok && pathCheck.botBlock) {
        checks.push({
          check: 'podcast_url_http',
          ok: true,
          detail: `${entry.url} bot-block host; path pattern verified (skip HTTP)`,
        })
      }
    }
  }

  // Entry image: content-type image/* and paints with naturalWidth > 0.
  const imageUrl = entryImageUrl(entry)
  if (imageUrl) {
    const headers = await fetchHeaders(imageUrl)
    const isImageType = /^image\//i.test(headers.contentType)
    checks.push({
      check: 'entry_image_content_type',
      ok: headers.ok && isImageType,
      detail: `${imageUrl} status=${headers.status} type=${headers.contentType || '(none)'}`,
    })

    const naturalWidth = await page.evaluate(async (src) => {
      return await new Promise((resolve) => {
        const img = new Image()
        img.onload = () => resolve(img.naturalWidth || 0)
        img.onerror = () => resolve(0)
        img.src = src
      })
    }, imageUrl)
    checks.push({
      check: 'entry_image_natural_width',
      ok: naturalWidth > 0,
      detail: `${imageUrl} naturalWidth=${naturalWidth}`,
    })
  }
  else {
    checks.push({
      check: 'entry_image',
      ok: false,
      detail: 'missing entry.image',
    })
  }

  const html = await page.content()
  const bannedHit = findBannedIdsInHtml(html)
  checks.push({
    check: 'banned_ids_absent',
    ok: bannedHit.length === 0,
    detail: bannedHit.length ? `found ${bannedHit.join(',')}` : 'none',
  })

  checks.push({
    check: 'no_console_errors',
    ok: consoleErrors.length === 0,
    detail: consoleErrors.length ? consoleErrors.slice(0, 5).join(' | ') : 'none',
  })

  // axe on the list surface
  const axeResults = await new AxeBuilder({ page })
    .withTags(AXE_TAGS)
    .analyze()
  const violations = axeResults.violations || []
  checks.push({
    check: 'axe_wcag',
    ok: violations.length === 0,
    detail: violations.length
      ? violations.map(v => `${v.id}:${v.nodes.length}`).join(', ')
      : `0 violations (${AXE_TAGS.join(',')})`,
  })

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
    const og = await fetchHeaders(absolute)
    ogImageOk = og.ok && /^image\//i.test(og.contentType)
    ogImageDetail = `${absolute} status=${og.status} type=${og.contentType || '(none)'}`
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

/** @type {string[]} */
const consoleErrors = []
page.on('console', (msg) => {
  if (msg.type() === 'error')
    consoleErrors.push(msg.text())
})
page.on('pageerror', (err) => {
  consoleErrors.push(err.message)
})

/** @type {object[]} */
const results = []
let allPassed = true

for (const entry of entries) {
  const entryLabel = sanitizeLogReason(entry.title || entry.slug || '')
  console.log(`QA ${sanitizeLogReason(entry.kind)}: ${entryLabel}`)
  /** @type {{ check: string, ok: boolean, detail: string }[]} */
  const checks = []
  const result = await assertEntry(page, entry, checks, consoleErrors)
  results.push(result)
  if (!result.passed)
    allPassed = false
  for (const check of result.checks) {
    const detail = sanitizeLogReason(check.detail)
    console.log(`  ${check.ok ? 'PASS' : 'FAIL'} ${sanitizeLogReason(check.check)}: ${detail}`)
  }
}

await browser.close()

const payload = {
  baseURL,
  expectSha: expectSha || null,
  passed: allPassed,
  results,
}
writeFileSync(join(outDir, 'results.json'), `${JSON.stringify(payload, null, 2)}\n`)

if (!allPassed) {
  console.error('Publish QA failed.')
  process.exit(1)
}

console.log('Publish QA passed.')
