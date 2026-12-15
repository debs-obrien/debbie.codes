#!/usr/bin/env node
/**
 * Trusted CI step: from untrusted hunt candidates, capture/validate screenshots
 * for visual bugs and write a staging dir + manifest for publish + file jobs.
 *
 * Does not push anything and does not use a write token.
 *
 * Usage:
 *   node qa/scripts/prepare-hunt-screenshots.mjs \
 *     --dir /tmp/untrusted-bug-candidates \
 *     --out /tmp/hunt-shots \
 *     --manifest /tmp/hunt-shots-manifest.json \
 *     --run-id abc123
 *
 * For each visual candidate:
 *   1. If frontmatter screenshot: points at a PNG under --dir, validate and copy.
 *   2. Else capture desktop viewport of meta.url (production).
 *
 * Non-visual candidates are skipped (no image).
 */
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs'
import { join, normalize, relative, resolve } from 'node:path'
import process from 'node:process'
import { pathToFileURL } from 'node:url'
import { parseFrontmatter, resolveHuntEnv } from './agent-issue-eligibility.mjs'
import { captureQaScreenshot, isSafeCssSelector } from './capture-qa-screenshot.mjs'
import {
  isAllowedCaptureUrl,
  isVisualCandidate,
  sanitizeScreenshotBasename,
  shortRunId,
  validatePngFile,
} from './qa-screenshots.mjs'

function removeQuiet(path) {
  try {
    unlinkSync(path)
  }
  catch {
    // ignore
  }
}

function parseArgs(argv) {
  const out = {
    dir: 'qa/bug-candidates',
    outDir: '',
    manifest: '',
    runId: '',
    baseUrl: '',
    dryRun: false,
    help: false,
    skipCapture: false,
  }
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    if (a === '--help' || a === '-h')
      out.help = true
    else if (a === '--dry-run')
      out.dryRun = true
    else if (a === '--skip-capture')
      out.skipCapture = true
    else if (a === '--dir')
      out.dir = argv[++i] || out.dir
    else if (a === '--out')
      out.outDir = argv[++i] || ''
    else if (a === '--manifest')
      out.manifest = argv[++i] || ''
    else if (a === '--run-id')
      out.runId = argv[++i] || ''
    else if (a === '--base-url')
      out.baseUrl = argv[++i] || ''
  }
  return out
}

/**
 * Resolve a candidate-relative screenshot path only if it stays under root.
 * @param {string} root
 * @param {string} rel
 */
export function resolveCandidateScreenshotPath(root, rel) {
  const rootAbs = resolve(root)
  const cleaned = String(rel || '').replace(/^(?:\.\/)+/, '')
  if (!cleaned || cleaned.includes('\0'))
    return null
  if (cleaned.startsWith('/') || /^[a-z]:[\\/]/i.test(cleaned))
    return null
  const full = normalize(resolve(rootAbs, cleaned))
  const relToRoot = relative(rootAbs, full)
  if (!relToRoot || relToRoot.startsWith('..') || relToRoot.split(/[/\\]/).includes('..'))
    return null
  return full
}

function slugFromName(name) {
  return String(name).replace(/\.md$/i, '')
}

/**
 * @param {{ dir: string, outDir: string, runId?: string, baseUrl?: string, skipCapture?: boolean, captureFn?: typeof captureQaScreenshot }} opts
 */
export async function prepareHuntScreenshots(opts) {
  const dir = opts.dir
  const outDir = opts.outDir
  const rawRun = String(opts.runId || process.env.GITHUB_RUN_ID || '').trim()
  // Prefer the caller-provided run id when it is already a safe slug; otherwise hash.
  const safeRun = sanitizeScreenshotBasename(`${rawRun || 'run'}.png`).replace(/\.png$/, '')
  const runId = safeRun && rawRun && safeRun.length >= 4
    ? safeRun
    : shortRunId(rawRun || `${Date.now()}`)
  const { maxIssues } = resolveHuntEnv(process.env)

  if (!existsSync(dir)) {
    return { ok: true, reason: 'no-candidates-dir', runId, shots: [] }
  }
  mkdirSync(outDir, { recursive: true })

  const files = readdirSync(dir)
    .filter(f => f.endsWith('.md') && f.toLowerCase() !== 'readme.md')
    .sort()

  // Mapping for publish/file: candidate filename + PNG basename only.
  // Do not carry page URLs or other untrusted frontmatter text into the
  // artifact that later jobs attach into issue bodies.
  /** @type {{ candidate: string, basename: string, source: string }[]} */
  const shots = []
  let considered = 0

  for (const name of files) {
    if (shots.length >= maxIssues)
      break
    // Candidate names are filesystem labels; keep only safe markdown names.
    if (!/^\w[\w.-]{0,120}\.md$/.test(name))
      continue
    const bodyFile = join(dir, name)
    const body = readFileSync(bodyFile, 'utf8')
    const { meta } = parseFrontmatter(body)
    if (!isVisualCandidate(meta, body))
      continue
    considered++
    const slug = sanitizeScreenshotBasename(`${slugFromName(name)}.png`).replace(/\.png$/, '') || `shot-${considered}`
    const outName = sanitizeScreenshotBasename(`${slug}.png`)
    if (!outName)
      continue
    const dest = join(outDir, outName)
    const pageUrl = String(meta.url || opts.baseUrl || '').trim()
    const selector = String(meta.screenshot_selector || meta.selector || '').trim()

    let copied = false
    const shotRel = String(meta.screenshot || '').trim()
    if (shotRel) {
      const src = resolveCandidateScreenshotPath(dir, shotRel)
      if (src && existsSync(src)) {
        const check = validatePngFile(src)
        if (check.ok) {
          copyFileSync(src, dest)
          const again = validatePngFile(dest)
          if (again.ok) {
            shots.push({
              candidate: name,
              basename: outName,
              source: 'artifact',
            })
            copied = true
          }
          else {
            removeQuiet(dest)
          }
        }
      }
    }

    if (!copied) {
      if (!pageUrl) {
        console.log(`prepare-hunt-screenshots: skip ${name} (visual but no url)`)
        continue
      }
      if (!isAllowedCaptureUrl(pageUrl)) {
        console.log(`prepare-hunt-screenshots: skip ${name} (url not allowlisted)`)
        continue
      }
      if (opts.skipCapture) {
        console.log(`prepare-hunt-screenshots: skip capture for ${name}`)
        continue
      }
      const capture = opts.captureFn || captureQaScreenshot
      try {
        await capture({
          url: pageUrl,
          outPath: dest,
          selector: selector && isSafeCssSelector(selector) ? selector : '',
        })
        const check = validatePngFile(dest)
        if (!check.ok) {
          console.log(`prepare-hunt-screenshots: capture invalid for ${name} (${check.reason})`)
          removeQuiet(dest)
          continue
        }
        shots.push({
          candidate: name,
          basename: outName,
          source: 'capture',
        })
      }
      catch (err) {
        removeQuiet(dest)
        console.log(`prepare-hunt-screenshots: capture failed for ${name}: ${err && err.message ? err.message : err}`)
      }
    }
  }

  return { ok: true, reason: 'ok', runId, shots, outDir }
}

async function main() {
  const args = parseArgs(process.argv.slice(2))
  if (args.help || !args.outDir || !args.manifest) {
    console.error('Usage: node qa/scripts/prepare-hunt-screenshots.mjs --dir DIR --out OUT --manifest FILE [--run-id ID]')
    process.exit(args.help ? 0 : 2)
  }
  const result = await prepareHuntScreenshots({
    dir: args.dir,
    outDir: args.outDir,
    runId: args.runId,
    baseUrl: args.baseUrl || process.env.SITE_BUG_HUNT_BASE_URL || '',
    skipCapture: args.skipCapture,
  })
  const manifest = {
    runId: result.runId,
    prefix: `hunt/${result.runId}`,
    shots: result.shots,
    generatedAt: new Date().toISOString(),
  }
  mkdirSync(dirnameSafe(args.manifest), { recursive: true })
  writeFileSync(args.manifest, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8')
  console.log(JSON.stringify({ ok: result.ok, reason: result.reason, count: result.shots.length, runId: result.runId }))
}

function dirnameSafe(p) {
  const i = Math.max(p.lastIndexOf('/'), p.lastIndexOf('\\'))
  return i >= 0 ? p.slice(0, i) : '.'
}

const isDirectRun = process.argv[1]
  && import.meta.url === pathToFileURL(process.argv[1]).href
if (isDirectRun) {
  main().catch((err) => {
    console.error(String(err && err.message ? err.message : err))
    process.exit(1)
  })
}
