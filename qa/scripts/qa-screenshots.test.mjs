/**
 * Screenshot helpers: validation, filename sanitisation, comment upsert plan,
 * issue body injection. These tests must fail when the logic is broken.
 *
 * Run: node --test qa/scripts/qa-screenshots.test.mjs
 */
import assert from 'node:assert/strict'
import { Buffer } from 'node:buffer'
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
// eslint-disable-next-line test/no-import-node-test -- intentional: content-check runs node --test
import { describe, it } from 'node:test'
import { attachHuntScreenshots, mapCandidateScreenshotUrls } from './attach-hunt-screenshots.mjs'
import { isSafeCssSelector } from './capture-qa-screenshot.mjs'
import { resolveCandidateScreenshotPath } from './prepare-hunt-screenshots.mjs'
import { publishQaScreenshots, sanitizePrefix } from './publish-qa-screenshots.mjs'
import {
  buildFixScreenshotComment,
  buildRawScreenshotUrl,
  deployPreviewUrl,
  findFixScreenshotComment,
  findUnquotedGhJqArgs,
  FIX_COMMENT_MARKER,
  injectScreenshotMarkdown,
  isAllowedCaptureUrl,
  isPngBuffer,
  isScreenshotBotUser,
  isVisualCandidate,
  joinPreviewPath,
  normalizeSitePath,
  parseClosingIssueNumbers,
  parsePrNumber,
  PNG_MAGIC,
  sanitizeScreenshotBasename,
  SCREENSHOT_BOT_ID,
  SCREENSHOT_BOT_LOGIN,
  SCREENSHOT_BRANCH,
  validatePngFile,
  validateScreenshotBatch,
} from './qa-screenshots.mjs'
import { selectFixScreenshotTarget } from './select-fix-screenshot-target.mjs'
import { planFixScreenshotCommentUpsert, upsertFixScreenshotComment } from './upsert-fix-screenshot-comment.mjs'

const tinyPng = Buffer.concat([
  PNG_MAGIC,
  Buffer.from([0x00, 0x00, 0x00, 0x0D, 0x49, 0x48, 0x44, 0x52]),
])

describe('sanitizeScreenshotBasename', () => {
  it('accepts simple slugs and forces .png', () => {
    assert.equal(sanitizeScreenshotBasename('Home-Hero'), 'home-hero.png')
    assert.equal(sanitizeScreenshotBasename('a.png'), 'a.png')
  })

  it('strips path traversal and separators', () => {
    assert.equal(sanitizeScreenshotBasename('../etc/passwd'), 'etc-passwd.png')
    assert.equal(sanitizeScreenshotBasename('a/b/c'), 'a-b-c.png')
    assert.equal(sanitizeScreenshotBasename('..'), '')
  })

  it('rejects empty / unsafe leftovers', () => {
    assert.equal(sanitizeScreenshotBasename(''), '')
    assert.equal(sanitizeScreenshotBasename('!!!'), '')
  })
})

describe('PNG validation', () => {
  it('detects magic bytes', () => {
    assert.equal(isPngBuffer(tinyPng), true)
    assert.equal(isPngBuffer(Buffer.from('#!/bin/sh\n')), false)
    assert.equal(isPngBuffer(Buffer.from('notpng')), false)
  })

  it('validatePngFile accepts a real PNG head and rejects non-png / bad names', () => {
    const dir = mkdtempSync(join(tmpdir(), 'qa-shot-val-'))
    try {
      const good = join(dir, 'ok.png')
      writeFileSync(good, tinyPng)
      assert.equal(validatePngFile(good).ok, true)

      const badName = join(dir, 'BAD NAME.png')
      writeFileSync(badName, tinyPng)
      assert.equal(validatePngFile(badName).ok, false)
      assert.equal(validatePngFile(badName).reason, 'unsafe-basename')

      const notPng = join(dir, 'evil.png')
      writeFileSync(notPng, Buffer.from('#!/bin/bash\necho hi\n'))
      assert.equal(validatePngFile(notPng).ok, false)
      assert.equal(validatePngFile(notPng).reason, 'not-png')
    }
    finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('validateScreenshotBatch enforces count cap and collects errors', () => {
    const dir = mkdtempSync(join(tmpdir(), 'qa-shot-batch-'))
    try {
      writeFileSync(join(dir, 'a.png'), tinyPng)
      writeFileSync(join(dir, 'b.png'), tinyPng)
      const ok = validateScreenshotBatch(dir, { maxCount: 5 })
      assert.equal(ok.ok, true)
      assert.equal(ok.files.length, 2)

      const capped = validateScreenshotBatch(dir, { maxCount: 1 })
      assert.equal(capped.ok, false)
      assert.equal(capped.reason, 'too-many')

      writeFileSync(join(dir, 'c.png'), Buffer.from('nope'))
      const bad = validateScreenshotBatch(dir, { maxCount: 5 })
      assert.equal(bad.ok, false)
      assert.equal(bad.reason, 'invalid-files')
      assert.ok(bad.errors.some(e => e.file === 'c.png' && e.reason === 'not-png'))
    }
    finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('validateScreenshotBatch requiredBasenames rejects extras and missing', () => {
    const dir = mkdtempSync(join(tmpdir(), 'qa-shot-exact-'))
    try {
      writeFileSync(join(dir, 'before-desktop.png'), tinyPng)
      writeFileSync(join(dir, 'after-desktop.png'), tinyPng)
      const ok = validateScreenshotBatch(dir, {
        maxCount: 2,
        requiredBasenames: ['before-desktop.png', 'after-desktop.png'],
      })
      assert.equal(ok.ok, true)

      writeFileSync(join(dir, 'extra.png'), tinyPng)
      const extra = validateScreenshotBatch(dir, {
        maxCount: 3,
        requiredBasenames: ['before-desktop.png', 'after-desktop.png'],
      })
      assert.equal(extra.ok, false)
      assert.equal(extra.reason, 'unexpected-files')
    }
    finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })
})

describe('raw URLs and paths', () => {
  it('builds commit-pinned raw URLs and rejects traversal', () => {
    const url = buildRawScreenshotUrl({
      owner: 'debs-obrien',
      repo: 'debbie.codes',
      sha: 'abc123',
      relPath: 'hunt/run1/home.png',
    })
    assert.equal(
      url,
      'https://raw.githubusercontent.com/debs-obrien/debbie.codes/abc123/hunt/run1/home.png',
    )
    assert.equal(buildRawScreenshotUrl({
      owner: 'x',
      repo: 'y',
      sha: 'z',
      relPath: '../main/secret',
    }), '')
  })

  it('sanitizePrefix allows hunt/fix only', () => {
    assert.equal(sanitizePrefix('hunt/abc'), 'hunt/abc')
    assert.equal(sanitizePrefix('fix/pr-12'), 'fix/pr-12')
    assert.equal(sanitizePrefix('main/evil'), '')
    assert.equal(sanitizePrefix('hunt/../x'), '')
    assert.equal(SCREENSHOT_BRANCH, 'qa-screenshots')
  })

  it('publishQaScreenshots rejects destinations other than qa-screenshots', () => {
    const dir = mkdtempSync(join(tmpdir(), 'qa-shot-branch-'))
    try {
      writeFileSync(join(dir, 'a.png'), tinyPng)
      const result = publishQaScreenshots({
        dir,
        prefix: 'hunt/x',
        repo: 'debs-obrien/debbie.codes',
        branch: 'main',
        dryRun: true,
      })
      assert.equal(result.ok, false)
      assert.equal(result.reason, 'branch-not-allowed')
    }
    finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('parsePrNumber and deployPreviewUrl reject non-digit PR numbers', () => {
    assert.equal(parsePrNumber(751), 751)
    assert.equal(parsePrNumber('751'), 751)
    assert.equal(parsePrNumber('772abc'), 0)
    assert.equal(parsePrNumber('0'), 0)
    assert.equal(parsePrNumber('-3'), 0)
    assert.equal(parsePrNumber(' 12 '), 12)
    assert.equal(
      deployPreviewUrl(751),
      'https://deploy-preview-751--debbiecodes.netlify.app',
    )
    assert.equal(deployPreviewUrl('nope'), '')
    assert.equal(deployPreviewUrl('772abc'), '')
  })

  it('normalizeSitePath and joinPreviewPath block host overrides', () => {
    assert.equal(normalizeSitePath('//example.org/path'), '/example.org/path')
    assert.equal(normalizeSitePath('https://evil.test/a'), '/a')
    assert.equal(
      joinPreviewPath('https://deploy-preview-9--debbiecodes.netlify.app', '//example.org/path'),
      'https://deploy-preview-9--debbiecodes.netlify.app/example.org/path',
    )
    assert.equal(
      joinPreviewPath('https://deploy-preview-9--debbiecodes.netlify.app', '/videos/'),
      'https://deploy-preview-9--debbiecodes.netlify.app/videos',
    )
    assert.equal(joinPreviewPath('https://evil.example/', '/x'), '')
  })

  it('isAllowedCaptureUrl allowlists production and preview only', () => {
    assert.equal(isAllowedCaptureUrl('https://debbie.codes/videos/'), true)
    assert.equal(isAllowedCaptureUrl('https://deploy-preview-1--debbiecodes.netlify.app/'), true)
    assert.equal(isAllowedCaptureUrl('https://example.org/'), false)
    assert.equal(isAllowedCaptureUrl('http://debbie.codes/'), false)
  })
})

describe('visual candidate + issue body injection', () => {
  it('isVisualCandidate respects visual flag and screenshot path', () => {
    assert.equal(isVisualCandidate({ visual: 'true' }), true)
    assert.equal(isVisualCandidate({ visual: 'false' }), false)
    assert.equal(isVisualCandidate({ screenshot: 'assets/a.png' }), true)
    assert.equal(isVisualCandidate({}), false)
    // Infer visual from fingerprint / body so image bugs get HAS_SHOTS without
    // relying on the agent remembering visual: true.
    assert.equal(isVisualCandidate({ fingerprint: 'prod|/blog/x|netlify-image-400' }), true)
    assert.equal(isVisualCandidate({ fingerprint: 'prod|/videos|youtube-thumb-404' }), true)
    assert.equal(
      isVisualCandidate({}, 'Images have naturalWidth: 0 via Image CDN'),
      true,
    )
    assert.equal(isVisualCandidate({ fingerprint: 'prod|/|nuxt-ambassador-dead-link' }), false)
  })

  it('injectScreenshotMarkdown inserts before Suggested next step', () => {
    const body = `---
url: https://debbie.codes/
---

# Title

## Actual

broken

## Suggested next step

- [ ] Fix
`
    const next = injectScreenshotMarkdown(
      body,
      'https://raw.githubusercontent.com/o/r/sha/hunt/x.png',
      { alt: 'Production screenshot' },
    )
    assert.match(next, /## Screenshot\n\n!\[Production screenshot\]\(https:\/\/raw\.githubusercontent\.com\/o\/r\/sha\/hunt\/x\.png\)/)
    assert.ok(next.indexOf('## Screenshot') < next.indexOf('## Suggested next step'))
  })

  it('injectScreenshotMarkdown replaces an existing Screenshot section', () => {
    const body = '# T\n\n## Screenshot\n\n![old](http://old)\n\n## Actual\n\nx\n'
    const next = injectScreenshotMarkdown(body, 'https://example.com/new.png', { alt: 'Bug screenshot' })
    assert.match(next, /example\.com\/new\.png/)
    assert.doesNotMatch(next, /http:\/\/old/)
  })
})

describe('path traversal for agent-provided screenshots', () => {
  it('resolveCandidateScreenshotPath stays under root', () => {
    const dir = mkdtempSync(join(tmpdir(), 'qa-shot-root-'))
    try {
      mkdirSync(join(dir, 'assets'))
      writeFileSync(join(dir, 'assets', 'a.png'), tinyPng)
      assert.ok(resolveCandidateScreenshotPath(dir, 'assets/a.png'))
      assert.equal(resolveCandidateScreenshotPath(dir, '../a.png'), null)
      assert.equal(resolveCandidateScreenshotPath(dir, '/etc/passwd'), null)
      assert.equal(resolveCandidateScreenshotPath(dir, 'assets/../../etc/passwd'), null)
    }
    finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('isSafeCssSelector rejects script-like input', () => {
    assert.equal(isSafeCssSelector('main'), true)
    assert.equal(isSafeCssSelector('.hero img'), true)
    assert.equal(isSafeCssSelector('a[href="/x"]'), true)
    assert.equal(isSafeCssSelector('div;alert(1)'), false)
    assert.equal(isSafeCssSelector(''), false)
  })
})

describe('fix comment upsert planning', () => {
  it('parseClosingIssueNumbers finds Closes/Fixes refs', () => {
    assert.deepEqual(
      parseClosingIssueNumbers('Fixes #42 and closes #7. Also Resolve #9.'),
      [7, 9, 42],
    )
    assert.deepEqual(parseClosingIssueNumbers('no refs'), [])
  })

  it('isScreenshotBotUser requires login, Bot type, and github-actions id', () => {
    assert.equal(isScreenshotBotUser({
      login: SCREENSHOT_BOT_LOGIN,
      type: 'Bot',
      id: SCREENSHOT_BOT_ID,
    }), true)
    assert.equal(isScreenshotBotUser({
      login: SCREENSHOT_BOT_LOGIN,
      type: 'User',
      id: SCREENSHOT_BOT_ID,
    }), false)
    assert.equal(isScreenshotBotUser({
      login: SCREENSHOT_BOT_LOGIN,
      type: 'Bot',
      id: 1,
    }), false)
    assert.equal(isScreenshotBotUser({
      login: 'other[bot]',
      type: 'Bot',
      id: SCREENSHOT_BOT_ID,
    }), false)
  })

  it('findFixScreenshotComment matches marker only on github-actions bot', () => {
    const bot = { login: SCREENSHOT_BOT_LOGIN, type: 'Bot', id: SCREENSHOT_BOT_ID }
    const comments = [
      { id: 1, body: 'hello', user: bot },
      {
        id: 9,
        body: `${FIX_COMMENT_MARKER}\nquoted by a human`,
        user: { login: 'debs-obrien', type: 'User', id: 1 },
      },
      {
        id: 8,
        body: `${FIX_COMMENT_MARKER}\nfake login only`,
        user: { login: SCREENSHOT_BOT_LOGIN, type: 'User', id: SCREENSHOT_BOT_ID },
      },
      {
        id: 2,
        body: `${FIX_COMMENT_MARKER}\n## Agent fix screenshots\n`,
        user: bot,
      },
    ]
    assert.equal(findFixScreenshotComment(comments).id, 2)
    assert.equal(findFixScreenshotComment([{ id: 1, body: 'x' }]), null)
  })

  it('planFixScreenshotCommentUpsert updates in place when marker exists', () => {
    const bot = { login: SCREENSHOT_BOT_LOGIN, type: 'Bot', id: SCREENSHOT_BOT_ID }
    const body = buildFixScreenshotComment({
      beforeUrl: 'https://raw.githubusercontent.com/o/r/sha/fix/pr-1/before.png',
      afterUrl: 'https://raw.githubusercontent.com/o/r/sha/fix/pr-1/after.png',
      issueNumber: 42,
      productionUrl: 'https://debbie.codes/videos/',
      previewUrl: deployPreviewUrl(99),
    })
    assert.match(body, new RegExp(FIX_COMMENT_MARKER))
    assert.match(body, /Before \(production\)/)
    assert.match(body, /After \(deploy preview\)/)

    const createPlan = planFixScreenshotCommentUpsert([], body)
    assert.equal(createPlan.action, 'create')

    const updatePlan = planFixScreenshotCommentUpsert(
      [{ id: 55, body: `${FIX_COMMENT_MARKER}\nold`, user: bot }],
      body,
    )
    assert.equal(updatePlan.action, 'update')
    assert.equal(updatePlan.commentId, 55)

    const bad = planFixScreenshotCommentUpsert([], 'no marker')
    assert.equal(bad.ok, false)
  })

  it('upsertFixScreenshotComment uses update when comment exists (mocked)', () => {
    const body = `${FIX_COMMENT_MARKER}\nshot`
    /** @type {string[]} */
    const calls = []
    const result = upsertFixScreenshotComment({
      repo: 'debs-obrien/debbie.codes',
      pr: 12,
      body,
      listComments: () => [{
        id: 77,
        body: `${FIX_COMMENT_MARKER}\nold`,
        user: { login: SCREENSHOT_BOT_LOGIN, type: 'Bot', id: SCREENSHOT_BOT_ID },
      }],
      updateComment: (id, next) => {
        calls.push(`update:${id}:${next.includes(FIX_COMMENT_MARKER)}`)
      },
      createComment: () => {
        calls.push('create')
        return { id: 1 }
      },
    })
    assert.equal(result.action, 'update')
    assert.equal(result.commentId, 77)
    assert.deepEqual(calls, ['update:77:true'])
  })

  it('upsertFixScreenshotComment creates once when none exist (mocked)', () => {
    const body = `${FIX_COMMENT_MARKER}\nshot`
    const result = upsertFixScreenshotComment({
      repo: 'debs-obrien/debbie.codes',
      pr: 12,
      body,
      listComments: () => [],
      createComment: () => ({ id: 88 }),
      updateComment: () => {
        throw new Error('should not update')
      },
    })
    assert.equal(result.action, 'create')
    assert.equal(result.commentId, 88)
  })
})

describe('selectFixScreenshotTarget', () => {
  it('selects agent-hunt issue URL and skips others', () => {
    const issue = {
      number: 42,
      labels: ['bug', 'agent-hunt', 'severity:minor'],
      body: `---
fingerprint: prod|/videos|x
url: https://debbie.codes/videos/
severity: minor
confidence: high
classification: bug
---

# broken thumbs
`,
    }
    const hit = selectFixScreenshotTarget({
      body: 'Fixes #42',
      issues: [issue],
    })
    assert.equal(hit.ok, true)
    assert.equal(hit.issueNumber, 42)
    assert.equal(hit.route, '/videos')
    assert.equal(hit.pageUrl, 'https://debbie.codes/videos')

    const miss = selectFixScreenshotTarget({
      body: 'Fixes #99',
      issues: [issue],
    })
    assert.equal(miss.skip, true)

    const noHunt = selectFixScreenshotTarget({
      body: 'Fixes #1',
      issues: [{ number: 1, labels: ['bug'], body: issue.body }],
    })
    assert.equal(noHunt.skip, true)
  })
})

describe('gh --jq quoting helper', () => {
  it('flags unquoted jq expressions that split into multiple argv tokens', () => {
    const bad = findUnquotedGhJqArgs(
      'HEAD_REPO="$(gh api "repos/x/y/pulls/1" --jq .head.repo.full_name // empty)"',
    )
    assert.ok(bad.length >= 1)

    const good = findUnquotedGhJqArgs(
      'HEAD_REPO="$(gh api "repos/x/y/pulls/1" --jq \'.head.repo.full_name // empty\')"',
    )
    assert.deepEqual(good, [])

    const alsoGood = findUnquotedGhJqArgs(
      'SHA="$(gh api "repos/x/y/pulls/1" --jq \'.head.sha\')"',
    )
    assert.deepEqual(alsoGood, [])
  })
})

describe('attachHuntScreenshots mapping', () => {
  it('maps prepare shots to published raw URLs and rewrites bodies', () => {
    const goodUrl = 'https://raw.githubusercontent.com/debs-obrien/debbie.codes/abc1234deadbeef/hunt/r/videos.png'
    const urls = mapCandidateScreenshotUrls(
      {
        files: [
          { basename: 'videos.png', rawUrl: goodUrl },
          { basename: 'evil.png', rawUrl: 'https://evil.example/x.png' },
        ],
      },
      {
        shots: [
          { candidate: 'videos.md', basename: 'videos.png' },
          'not-an-object',
          null,
        ],
      },
      { repository: 'debs-obrien/debbie.codes' },
    )
    assert.equal(urls['videos.md'], goodUrl)
    assert.equal(urls['evil.png'], undefined)

    const dir = mkdtempSync(join(tmpdir(), 'qa-attach-in-'))
    const out = mkdtempSync(join(tmpdir(), 'qa-attach-out-'))
    try {
      writeFileSync(join(dir, 'videos.md'), `# Title\n\n## Suggested next step\n\n- x\n`)
      writeFileSync(join(dir, 'note.txt'), 'ignore me')
      const result = attachHuntScreenshots({ dir, outDir: out, urlByCandidate: urls })
      assert.equal(result.attached, 1)
      const body = readFileSync(join(out, 'videos.md'), 'utf8')
      assert.match(body, /## Screenshot/)
      assert.match(body, /raw\.githubusercontent\.com/)
      // Non-markdown artifacts must not be copied into the filing staging dir.
      assert.equal(existsSync(join(out, 'note.txt')), false)
    }
    finally {
      rmSync(dir, { recursive: true, force: true })
      rmSync(out, { recursive: true, force: true })
    }
  })

  it('still stages candidates when screenshot URLs are missing', () => {
    const dir = mkdtempSync(join(tmpdir(), 'qa-attach-empty-'))
    const out = mkdtempSync(join(tmpdir(), 'qa-attach-empty-out-'))
    try {
      writeFileSync(join(dir, 'plain.md'), '# Title\n\nbody\n')
      const result = attachHuntScreenshots({ dir, outDir: out, urlByCandidate: {} })
      assert.equal(result.copied, 1)
      assert.equal(result.attached, 0)
      assert.equal(existsSync(join(out, 'plain.md')), true)
    }
    finally {
      rmSync(dir, { recursive: true, force: true })
      rmSync(out, { recursive: true, force: true })
    }
  })
})
