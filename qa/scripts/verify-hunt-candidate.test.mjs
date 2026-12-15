/**
 * Repro gate: stale skip, not-reproduced, closed-not-planned dedupe wiring,
 * visual HAS_SHOTS path, and Copilot+owner eligibility.
 *
 * These tests must fail if the gate is removed or weakened.
 * Run: node --test qa/scripts/verify-hunt-candidate.test.mjs
 */
import assert from 'node:assert/strict'
import {
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
// eslint-disable-next-line test/no-import-node-test -- intentional: content-check runs node --test
import { describe, it } from 'node:test'
import { fileURLToPath } from 'node:url'
import {
  COPILOT_BOT_USER_ID,
  decideFileIssue,
  evaluateFixIssue,
  hasBlockingHumanAssignee,
  isCopilotBotLogin,
  normalizeFingerprint,
} from './agent-issue-eligibility.mjs'
import { isAllowedHuntScreenshotUrl, mapCandidateScreenshotUrls } from './attach-hunt-screenshots.mjs'
import {
  alreadyFiled,
  fileHuntCandidates,
  listTrackedCandidateBasenames,
} from './file-hunt-candidates.mjs'
import { listClosedNotPlannedHuntIssues } from './list-open-hunt-issues.mjs'
import { isVisualCandidate, safeCodeSpan } from './qa-screenshots.mjs'
import {
  claimStillHolds,
  decodeHtmlEntities,
  defaultFetch,
  extractNetlifyImageUrls,
  extractReferencedRepoPaths,
  FETCH_TIMEOUT_MS,
  findMissingReferencedFiles,
  formatProbeEvidence,
  injectReproEvidence,
  isAllowedGateFetchUrl,
  isReproducingClientError,
  isSafeRepoRelativePath,
  isSameHttpsOrigin,
  isTransportError,
  isUnverifiedHttpStatus,
  pageStillLinksTo,
  stripReproVerificationSections,
  verifyHuntCandidate,
} from './verify-hunt-candidate.mjs'

const here = dirname(fileURLToPath(import.meta.url))

const visualImageBody = `---
fingerprint: prod|/blog/demo|netlify-image-400
url: https://debbie.codes/blog/demo/
target: production
severity: major
confidence: high
classification: bug
area: blog
fix_surface: content
---

# Blog images fail via Netlify Image CDN

## Repro

1. Open the post
2. Observe broken images

## Expected

Images load.

## Actual

Netlify Image CDN returns 400 for remote images. Console shows naturalWidth: 0.

## Suggested next step

- [ ] Fix
`

const deadLinkBody = `---
fingerprint: prod|/|nuxt-ambassador-dead-link
url: https://debbie.codes/
target: production
severity: minor
confidence: high
classification: bug
area: home
fix_surface: app
---

# Nuxt Ambassador badge links to a dead teams URL

## Repro

1. Open home
2. Click badge

## Expected

Live page.

## Actual

https://nuxt.com/teams returns 404 after redirects.

## Suggested next step

- [ ] Fix
`

const staleVideosBody = `---
fingerprint: prod|/videos|youtube-thumb-404
url: https://debbie.codes/videos/
target: production
severity: minor
confidence: high
classification: bug
area: videos
fix_surface: content
---

# Broken YouTube thumbnails

## Repro

1. Open videos

## Expected

Valid thumbs.

## Actual

404 thumbs for content in \`content/videos/whats-new-in-sofware-advocacy.md\` and \`content/videos/women-in-tech-panel.md\`.

## Suggested next step

- [ ] Fix
`

describe('stale candidate detection', () => {
  it('extracts repo paths and flags missing content files as stale', () => {
    const paths = extractReferencedRepoPaths(staleVideosBody)
    assert.ok(paths.includes('content/videos/whats-new-in-sofware-advocacy.md'))
    assert.ok(paths.includes('content/videos/women-in-tech-panel.md'))

    const missing = findMissingReferencedFiles(staleVideosBody, {
      existsFn: () => false,
    })
    assert.equal(missing.length, 2)

    const noneMissing = findMissingReferencedFiles(staleVideosBody, {
      existsFn: () => true,
    })
    assert.deepEqual(noneMissing, [])
  })
})

describe('verifyHuntCandidate repro gate', () => {
  it('(a) does not treat cleared claims as reproduced', async () => {
    const result = await verifyHuntCandidate(
      { body: deadLinkBody, title: 'Nuxt Ambassador badge links to a dead teams URL' },
      {
        existsFn: () => true,
        probes: [
          { url: 'https://nuxt.com/teams', status: 200, ok: true, claimedStatus: 404 },
        ],
      },
    )
    assert.equal(result.status, 'not-reproduced')
    assert.equal(result.reason, 'claims-cleared')
  })

  it('(a) marks still-failing claims as reproduced with evidence', async () => {
    const result = await verifyHuntCandidate(
      { body: deadLinkBody },
      {
        existsFn: () => true,
        probes: [
          {
            url: 'https://debbie.codes/missing',
            status: 404,
            ok: false,
            claimedStatus: 404,
            finalHost: 'debbie.codes',
          },
        ],
      },
    )
    assert.equal(result.status, 'reproduced')
    assert.equal(result.evidence.length, 1)
    assert.equal(result.evidence[0].status, 404)
    assert.match(formatProbeEvidence(result.evidence), /HTTP 404/)
  })

  it('(b) skips stale candidates that cite missing files', async () => {
    const result = await verifyHuntCandidate(
      { body: staleVideosBody },
      { existsFn: p => !String(p).includes('content/videos/') },
    )
    assert.equal(result.status, 'stale')
    assert.equal(result.reason, 'stale-missing-file')
    assert.ok(result.missing.length >= 1)
  })

  it('MF1: only exact reproducing 4xx counts; 5xx/401/403/429 do not', () => {
    assert.equal(claimStillHolds(404, { status: 404, ok: false }), true)
    assert.equal(claimStillHolds(404, { status: 200, ok: true }), false)
    assert.equal(claimStillHolds(404, { status: 500, ok: false }), false)
    assert.equal(claimStillHolds('error', { status: 500, ok: false }), false)
    assert.equal(claimStillHolds('error', { status: 403, ok: false }), false)
    assert.equal(claimStillHolds('error', { status: 401, ok: false }), false)
    assert.equal(claimStillHolds('error', { status: 429, ok: false }), false)
    assert.equal(claimStillHolds('error', { status: 404, ok: false }), true)
    assert.equal(claimStillHolds('error', { status: 200, ok: true }), false)
    assert.equal(isReproducingClientError(404), true)
    assert.equal(isReproducingClientError(400), true)
    assert.equal(isReproducingClientError(403), false)
    assert.equal(isUnverifiedHttpStatus(503), true)
    assert.equal(isUnverifiedHttpStatus(403), true)
  })

  it('MF1: 5xx image/page probes are unverified not reproduced', async () => {
    const result = await verifyHuntCandidate(
      { body: visualImageBody },
      {
        existsFn: () => true,
        probes: [
          {
            url: 'https://debbie.codes/.netlify/images?url=https://x.test/a.png',
            status: 503,
            ok: false,
            claimedStatus: 400,
            role: 'netlify-image',
            finalHost: 'debbie.codes',
          },
        ],
      },
    )
    assert.equal(result.status, 'unverified')
    assert.equal(result.reason, 'transient-or-blocked-response')
  })

  it('excludes transport failures from reproduction', () => {
    assert.equal(isTransportError({ status: 0, ok: false, error: 'getaddrinfo ENOTFOUND' }), true)
    assert.equal(claimStillHolds(404, { status: 0, ok: false, error: 'getaddrinfo ENOTFOUND' }), false)
    assert.equal(claimStillHolds('error', { status: 0, ok: false, error: 'TLS' }), false)
  })

  it('restricts gate fetches to base host plus thumb allowlist', () => {
    assert.equal(isAllowedGateFetchUrl('https://debbie.codes/videos/', 'https://debbie.codes'), true)
    assert.equal(isAllowedGateFetchUrl('https://i.ytimg.com/vi/x/hqdefault.jpg', 'https://debbie.codes'), true)
    assert.equal(isAllowedGateFetchUrl('https://img.youtube.com/vi/x/0.jpg', 'https://debbie.codes'), true)
    assert.equal(isAllowedGateFetchUrl('https://nuxt.com/teams', 'https://debbie.codes'), false)
    assert.equal(isAllowedGateFetchUrl('http://debbie.codes/', 'https://debbie.codes'), false)
    assert.equal(isAllowedGateFetchUrl('https://user:pass@debbie.codes/', 'https://debbie.codes'), false)
    assert.equal(isAllowedGateFetchUrl('https://debbie.codes:8443/', 'https://debbie.codes'), false)
  })

  it('MF2: redirects require same https origin (not hostname alone)', () => {
    assert.equal(isSameHttpsOrigin('https://debbie.codes/a', 'https://debbie.codes/b'), true)
    assert.equal(isSameHttpsOrigin('https://debbie.codes/a', 'http://debbie.codes/b'), false)
    assert.equal(isSameHttpsOrigin('https://debbie.codes/a', 'https://debbie.codes:8443/b'), false)
    assert.equal(isSameHttpsOrigin('https://debbie.codes/a', 'https://evil.test/b'), false)
  })

  it('MF2: http downgrade and port change throw (never reproduced)', async () => {
    const realFetch = globalThis.fetch
    try {
      globalThis.fetch = async () => new Response(null, {
        status: 302,
        headers: { location: 'http://debbie.codes/downgrade' },
      })
      await assert.rejects(
        () => defaultFetch('https://debbie.codes/start', { timeoutMs: 1000 }),
        (err) => {
          assert.match(String(err && err.message), /cross-origin-redirect|non-https/i)
          return true
        },
      )

      globalThis.fetch = async () => new Response(null, {
        status: 302,
        headers: { location: 'https://debbie.codes:8443/port' },
      })
      await assert.rejects(
        () => defaultFetch('https://debbie.codes/start', { timeoutMs: 1000 }),
        (err) => {
          assert.match(String(err && err.message), /cross-origin-redirect/i)
          return true
        },
      )
    }
    finally {
      globalThis.fetch = realFetch
    }
  })

  it('MF3: deadline covers body read after headers (stall still aborts)', async () => {
    const realFetch = globalThis.fetch
    globalThis.fetch = async (_url, init = {}) => {
      const signal = init.signal
      const stream = new ReadableStream({
        start(controller) {
          const onAbort = () => {
            try {
              controller.error(new DOMException('The operation was aborted.', 'AbortError'))
            }
            catch {
              // already closed
            }
          }
          if (signal) {
            if (signal.aborted)
              onAbort()
            else
              signal.addEventListener('abort', onAbort, { once: true })
          }
          // Headers returned; body never completes unless aborted.
        },
      })
      return new Response(stream, { status: 200, headers: { 'content-type': 'text/plain' } })
    }
    try {
      const started = Date.now()
      await assert.rejects(
        () => defaultFetch('https://debbie.codes/stall', { timeoutMs: 80 }),
        (err) => {
          const msg = String(err && err.message ? err.message : err)
          assert.match(msg, /abort/i)
          return true
        },
      )
      assert.ok(Date.now() - started < 2000)
      assert.ok(FETCH_TIMEOUT_MS >= 1000)
    }
    finally {
      globalThis.fetch = realFetch
    }
  })

  it('decodes HTML entities in Netlify image URLs before probing', () => {
    assert.equal(decodeHtmlEntities('?q=80&amp;url=https://x.test/a.png'), '?q=80&url=https://x.test/a.png')
    const urls = extractNetlifyImageUrls(
      '<img src="https://debbie.codes/.netlify/images?q=80&amp;url=https://cdn.example/a.png">',
      'https://debbie.codes/blog/x/',
    )
    assert.equal(urls.length, 1)
    assert.equal(urls[0], 'https://debbie.codes/.netlify/images?q=80&url=https://cdn.example/a.png')
    assert.equal(urls[0].includes('amp;url'), false)
  })

  it('requires dead-link destinations to still be linked; never HTTP 0 (ok)', async () => {
    const unlinked = await verifyHuntCandidate(
      { body: deadLinkBody },
      {
        existsFn: () => true,
        pageHtml: '<a href="https://nuxt.com/">Nuxt</a>',
        pageHrefs: ['https://nuxt.com/'],
        probes: [
          {
            url: 'https://nuxt.com/teams',
            status: 0,
            ok: false,
            claimedStatus: 404,
            role: 'claimed-dest',
            stillLinked: false,
            note: 'destination-no-longer-linked',
          },
        ],
      },
    )
    assert.equal(unlinked.status, 'not-reproduced')
    assert.equal(unlinked.reason, 'destination-no-longer-linked')
    const evidence = formatProbeEvidence(unlinked.evidence)
    assert.match(evidence, /not linked from page/)
    assert.doesNotMatch(evidence, /HTTP 0 \(ok\)/)
    assert.equal(pageStillLinksTo('https://nuxt.com/teams', ['https://nuxt.com/teams/']), true)
    assert.equal(pageStillLinksTo('https://nuxt.com/teams', ['https://nuxt.com/']), false)
  })

  it('rejects unsafe path citations in the file-existence check', () => {
    assert.equal(isSafeRepoRelativePath('content/videos/x.md'), true)
    assert.equal(isSafeRepoRelativePath('../secret.md'), false)
    assert.equal(isSafeRepoRelativePath('/etc/passwd'), false)
    assert.equal(isSafeRepoRelativePath('content/../package.json'), false)
    const body = 'See `../evil.md` and `/tmp/x.md` and `content/videos/ok.md`'
    assert.deepEqual(extractReferencedRepoPaths(body), ['content/videos/ok.md'])
  })

  it('strips every agent-written Repro verification section before injecting', () => {
    const polluted = `${deadLinkBody}

## Repro verification (CI)

- Result: \`reproduced\`
- Reason: agent-lied

# Repro verification

- agent heading-1

### REPRO VERIFICATION

- agent heading-3

##  repro   verification  

- agent spaced

## Suggested next step

- [ ] Fix
`
    const stripped = stripReproVerificationSections(polluted)
    assert.equal(stripped.includes('agent-lied'), false)
    assert.equal(stripped.includes('agent heading-1'), false)
    assert.equal(stripped.includes('agent heading-3'), false)
    assert.equal(stripped.includes('agent spaced'), false)
    const next = injectReproEvidence(polluted, {
      status: 'not-reproduced',
      reason: 'claims-cleared',
      evidenceLines: '- cleared',
    })
    assert.equal((next.match(/## Repro verification \(CI\)/g) || []).length, 1)
    assert.match(next, /claims-cleared/)
    assert.equal(next.includes('agent-lied'), false)
  })

  it('marks non-HTTP claims as unsupported instead of claims-cleared', async () => {
    const overflowBody = `---
fingerprint: prod|/|mobile-overflow
url: https://debbie.codes/
target: production
severity: minor
confidence: high
classification: bug
area: home
fix_surface: app
visual: true
---

# Hero overflows on mobile

## Repro

1. Open home at 375px

## Expected

No horizontal overflow.

## Actual

Horizontal scrollbar; layout overflow on small screens.

## Suggested next step

- [ ] Fix
`
    const result = await verifyHuntCandidate(
      { body: overflowBody },
      {
        existsFn: () => true,
        probes: [
          { url: 'https://debbie.codes/', status: 200, ok: true, role: 'page' },
        ],
      },
    )
    assert.equal(result.status, 'unsupported')
    assert.equal(result.reason, 'verification-unsupported')
  })

  it('injectReproEvidence adds a CI verification section', () => {
    const next = injectReproEvidence(deadLinkBody, {
      status: 'not-reproduced',
      reason: 'claims-cleared',
      evidenceLines: '- `https://nuxt.com/teams` → HTTP 200 (ok)',
    })
    assert.match(next, /## Repro verification \(CI\)/)
    assert.match(next, /not-reproduced/)
    assert.ok(next.indexOf('## Repro verification') < next.indexOf('## Suggested next step'))
  })
})

describe('fileHuntCandidates orchestration', () => {
  it('(a)(b) does not file not-reproduced or stale; lists them in summary', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'hunt-file-cand-'))
    const staging = mkdtempSync(join(tmpdir(), 'hunt-file-stage-'))
    const summaryPath = join(dir, 'summary.json')
    try {
      writeFileSync(join(dir, 'cleared.md'), deadLinkBody)
      writeFileSync(join(dir, 'stale.md'), staleVideosBody)
      writeFileSync(join(dir, 'README.md'), '# ignore\n')

      /** @type {string[]} */
      const filedTitles = []
      const summary = await fileHuntCandidates({
        dir,
        stagingDir: staging,
        summaryPath,
        trackedBasenames: new Set(),
        env: {
          SITE_BUG_HUNT_ALLOW_MINOR: '1',
          SITE_BUG_HUNT_MAX_ISSUES: '5',
          SITE_BUG_HUNT_STATE_FILE: join(dir, 'state.json'),
          SITE_BUG_HUNT_BASE_URL: 'https://debbie.codes',
          RUNNER_TEMP: dir,
        },
        existsFn: (p) => {
          return !String(p).includes('content/videos/')
        },
        verifyFn: async ({ body }) => {
          if (body.includes('youtube-thumb')) {
            return {
              status: 'stale',
              reason: 'stale-missing-file',
              missing: ['content/videos/whats-new-in-sofware-advocacy.md'],
              evidence: [],
              visual: false,
              meta: {},
            }
          }
          return {
            status: 'not-reproduced',
            reason: 'claims-cleared',
            missing: [],
            evidence: [{ url: 'https://nuxt.com/teams', status: 200, ok: true }],
            visual: false,
            meta: {},
          }
        },
        fileIssueFn: ({ title }) => {
          filedTitles.push(title)
          return { status: 0, stdout: 'https://example/issue/1', stderr: '' }
        },
      })

      assert.equal(filedTitles.length, 0)
      assert.equal(summary.filed, 0)
      assert.equal(summary.notReproduced.length, 1)
      assert.equal(summary.notReproduced[0].name, 'cleared.md')
      assert.equal(summary.stale.length, 1)
      assert.equal(summary.stale[0].name, 'stale.md')
      const disk = JSON.parse(readFileSync(summaryPath, 'utf8'))
      assert.equal(disk.notReproduced[0].reason, 'claims-cleared')
    }
    finally {
      rmSync(dir, { recursive: true, force: true })
      rmSync(staging, { recursive: true, force: true })
    }
  })

  it('files only when verification says reproduced', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'hunt-file-ok-'))
    const staging = mkdtempSync(join(tmpdir(), 'hunt-file-ok-stage-'))
    try {
      writeFileSync(join(dir, 'real.md'), deadLinkBody)
      writeFileSync(join(dir, 'state.json'), '{"filed":[]}\n')
      /** @type {string[]} */
      const bodies = []
      const summary = await fileHuntCandidates({
        dir,
        stagingDir: staging,
        summaryPath: join(dir, 'summary.json'),
        trackedBasenames: new Set(),
        env: {
          SITE_BUG_HUNT_ALLOW_MINOR: '1',
          SITE_BUG_HUNT_MAX_ISSUES: '5',
          SITE_BUG_HUNT_STATE_FILE: join(dir, 'state.json'),
          RUNNER_TEMP: dir,
        },
        existsFn: () => true,
        verifyFn: async () => ({
          status: 'reproduced',
          reason: 'claim-still-fails',
          missing: [],
          evidence: [{ url: 'https://debbie.codes/x', status: 404, ok: false }],
          visual: false,
          meta: {},
        }),
        fileIssueFn: ({ title, body, candidate }) => {
          bodies.push(body)
          writeFileSync(
            join(dir, 'state.json'),
            JSON.stringify({
              filed: [{
                title,
                bodyFile: join(staging, 'real.md'),
                candidate,
                url: 'u',
                at: 't',
              }],
            }, null, 2),
          )
          return { status: 0, stdout: 'https://example/issue/9', stderr: '' }
        },
      })
      assert.equal(summary.filed, 1)
      assert.match(bodies[0], /## Repro verification \(CI\)/)
      assert.match(bodies[0], /HTTP 404/)
      assert.equal(alreadyFiled(JSON.parse(readFileSync(join(dir, 'state.json'), 'utf8')), 'real.md'), true)
    }
    finally {
      rmSync(dir, { recursive: true, force: true })
      rmSync(staging, { recursive: true, force: true })
    }
  })

  it('skips git-tracked candidate basenames and lists unverified', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'hunt-file-track-'))
    const staging = mkdtempSync(join(tmpdir(), 'hunt-file-track-stage-'))
    try {
      writeFileSync(join(dir, 'tracked.md'), deadLinkBody)
      writeFileSync(join(dir, 'transient.md'), visualImageBody)
      const summary = await fileHuntCandidates({
        dir,
        stagingDir: staging,
        summaryPath: join(dir, 'summary.json'),
        trackedBasenames: new Set(['tracked.md']),
        env: {
          SITE_BUG_HUNT_ALLOW_MINOR: '1',
          SITE_BUG_HUNT_MAX_ISSUES: '5',
          SITE_BUG_HUNT_STATE_FILE: join(dir, 'state.json'),
          RUNNER_TEMP: dir,
        },
        verifyFn: async () => ({
          status: 'unverified',
          reason: 'transient-or-blocked-response',
          missing: [],
          evidence: [{ url: 'https://debbie.codes/x', status: 503, ok: false }],
          visual: true,
          meta: {},
        }),
        fileIssueFn: () => {
          throw new Error('must not file')
        },
      })
      assert.equal(summary.filed, 0)
      assert.deepEqual(summary.skippedTracked, ['tracked.md'])
      assert.equal(summary.unverified.length, 1)
      assert.equal(summary.unverified[0].name, 'transient.md')
    }
    finally {
      rmSync(dir, { recursive: true, force: true })
      rmSync(staging, { recursive: true, force: true })
    }
  })
})

describe('closed not-planned dedupe (c)', () => {
  it('refuses to re-file a fingerprint closed as not_planned', () => {
    const closed = [{
      number: 774,
      title: 'Blog post images fail via Netlify Image CDN (theaiplatform.app not allowed)',
      body: visualImageBody,
      state: 'closed',
      state_reason: 'not_planned',
    }]
    const result = decideFileIssue(
      {
        title: 'Blog images fail via Netlify Image CDN',
        body: visualImageBody,
      },
      {
        allowMinor: true,
        maxIssues: 5,
        filedThisRun: 0,
        openIssues: [],
        closedNotPlannedIssues: closed,
      },
    )
    assert.equal(result.ok, false)
    assert.equal(result.reason, 'dedupe-closed-not-planned')
    assert.equal(result.matchedIssue, 774)
  })
})

describe('visual HAS_SHOTS path (d)', () => {
  it('treats image fingerprint candidates as visual for capture', () => {
    assert.equal(isVisualCandidate({ fingerprint: 'prod|/blog/x|netlify-image-400' }, visualImageBody), true)
  })

  it('maps only allowlisted hunt raw URLs into attach staging', () => {
    const sha = 'be2ddcb99d4cbc0e2d649ba15262aee1bf5794ed'
    const good = `https://raw.githubusercontent.com/debs-obrien/debbie.codes/${sha}/hunt/run1/blog.png`
    assert.equal(isAllowedHuntScreenshotUrl(good, { repository: 'debs-obrien/debbie.codes' }), true)
    assert.equal(
      isAllowedHuntScreenshotUrl('https://raw.githubusercontent.com/evil/x/sha/main/secret.png', {
        repository: 'debs-obrien/debbie.codes',
      }),
      false,
    )
    const urls = mapCandidateScreenshotUrls(
      { files: [{ basename: 'blog.png', rawUrl: good }] },
      { shots: [{ candidate: 'blog.md', basename: 'blog.png' }, 'bad', null] },
      { repository: 'debs-obrien/debbie.codes' },
    )
    assert.equal(urls['blog.md'], good)
  })
})

describe('eligibility Copilot + owner (e)', () => {
  it('does not skip an issue assigned to Copilot + debs-obrien', () => {
    // Real shapes from #767 (login Copilot / Bot / id 198982749).
    const copilot767 = { login: 'Copilot', type: 'Bot', id: COPILOT_BOT_USER_ID }
    assert.equal(hasBlockingHumanAssignee([copilot767]), false)
    assert.equal(
      hasBlockingHumanAssignee([
        copilot767,
        { login: 'debs-obrien', type: 'User', id: 13063165 },
      ]),
      false,
    )
    assert.equal(
      hasBlockingHumanAssignee([{ login: 'debs-obrien' }]),
      true,
    )
    assert.equal(
      hasBlockingHumanAssignee([
        copilot767,
        { login: 'debs-obrien' },
        { login: 'someone-else' },
      ]),
      true,
    )
    // Exact bot logins only (not /copilot/i).
    assert.equal(isCopilotBotLogin('Copilot'), true)
    assert.equal(isCopilotBotLogin('not-a-copilot-user'), false)
    assert.equal(hasBlockingHumanAssignee([{ login: 'mycopilot-helper' }]), true)

    const issue = {
      number: 9001,
      title: 'Nuxt Ambassador badge links to a dead teams URL',
      labels: [{ name: 'bug' }, { name: 'agent-hunt' }, { name: 'severity:minor' }],
      assignees: [
        copilot767,
        { login: 'debs-obrien', type: 'User', id: 13063165 },
      ],
      body: deadLinkBody,
    }
    const result = evaluateFixIssue(issue)
    assert.equal(result.eligible, true)
    assert.equal(result.reason, 'ok')

    const copilotOnly = {
      ...issue,
      number: 767,
      assignees: [copilot767],
    }
    assert.equal(evaluateFixIssue(copilotOnly).eligible, true)
  })
})

describe('mutation guards qa found uncaught', () => {
  it('normalizes fingerprints for dedupe (case + inner whitespace)', () => {
    assert.equal(
      normalizeFingerprint('Prod|/Blog/X|Netlify-Image-400'),
      normalizeFingerprint('prod|/blog/x|netlify-image-400'),
    )
    assert.equal(
      normalizeFingerprint('prod| /blog/x | netlify-image-400'),
      'prod| /blog/x | netlify-image-400'.toLowerCase().replace(/\s+/g, ' ').trim(),
    )
    const bodyA = visualImageBody.replace(
      'fingerprint: prod|/blog/demo|netlify-image-400',
      'fingerprint: PROD|/blog/demo|netlify-image-400',
    )
    const closed = [{
      number: 774,
      title: 'x',
      body: visualImageBody,
      state: 'closed',
      state_reason: 'not_planned',
    }]
    const result = decideFileIssue(
      { title: 'Blog images fail via Netlify Image CDN', body: bodyA },
      {
        allowMinor: true,
        maxIssues: 5,
        filedThisRun: 0,
        openIssues: [],
        closedNotPlannedIssues: closed,
      },
    )
    assert.equal(result.ok, false)
    assert.equal(result.reason, 'dedupe-closed-not-planned')
  })

  it('closed list filter keeps only not_planned (mutation: drop filter must fail)', () => {
    const source = readFileSync(join(here, 'list-open-hunt-issues.mjs'), 'utf8')
    assert.match(source, /listClosedNotPlannedHuntIssues/)
    assert.match(source, /not_planned/)
    const calls = []
    const issues = listClosedNotPlannedHuntIssues({
      repository: 'debs-obrien/debbie.codes',
      execGh: () => {
        calls.push('gh')
        return JSON.stringify([[
          {
            number: 1,
            title: 'a',
            body: 'x',
            state: 'closed',
            state_reason: 'not_planned',
            labels: [{ name: 'agent-hunt' }],
          },
          {
            number: 2,
            title: 'b',
            body: 'y',
            state: 'closed',
            state_reason: 'completed',
            labels: [{ name: 'agent-hunt' }],
          },
        ]])
      },
    })
    assert.equal(calls.length, 1)
    assert.deepEqual(issues.map(i => i.number), [1])
  })

  it('file-hunt-issue fetches closed not_planned issues (mutation: remove call must fail)', () => {
    const source = readFileSync(join(here, 'file-hunt-issue.mjs'), 'utf8')
    assert.match(source, /listClosedNotPlannedHuntIssues/)
    assert.match(source, /closedNotPlannedIssues/)
    assert.match(source, /SITE_BUG_HUNT_CLOSED_DEDUPE_FIXTURE/)
  })

  it('human-assigned skip stays enabled for non-Copilot humans', () => {
    assert.equal(hasBlockingHumanAssignee([{ login: 'alice' }]), true)
    assert.equal(hasBlockingHumanAssignee([]), false)
    const issue = {
      number: 1,
      labels: [{ name: 'bug' }, { name: 'agent-hunt' }, { name: 'severity:minor' }],
      assignees: [{ login: 'alice' }],
      body: deadLinkBody,
    }
    assert.equal(evaluateFixIssue(issue).eligible, false)
    assert.equal(evaluateFixIssue(issue).reason, 'human-assigned')
  })

  it('safeCodeSpan strips backticks so spans cannot break', () => {
    assert.equal(safeCodeSpan('https://x.test/`evil`'), '`https://x.test/evil`')
    assert.equal(safeCodeSpan('a``b'), '`ab`')
  })

  it('alreadyFiled matches original candidate name not staged path', () => {
    const state = {
      filed: [{
        title: 't',
        bodyFile: '/tmp/hunt-repro-staging/bug.md',
        candidate: 'bug.md',
      }],
    }
    assert.equal(alreadyFiled(state, 'bug.md'), true)
    assert.equal(alreadyFiled(state, '/tmp/untrusted/bug.md'), true)
    assert.equal(alreadyFiled(state, 'other.md'), false)
  })

  it('MF4: git ls-files failure fails closed (no empty allow-all)', async () => {
    assert.throws(
      () => listTrackedCandidateBasenames('/tmp', {
        execGit: () => {
          throw new Error('git boom')
        },
      }),
      (err) => {
        assert.match(String(err && err.message), /git-ls-files-failed/)
        assert.equal(err.code, 'GIT_LS_FILES_FAILED')
        return true
      },
    )
    const dir = mkdtempSync(join(tmpdir(), 'hunt-git-fail-'))
    const staging = mkdtempSync(join(tmpdir(), 'hunt-git-fail-stage-'))
    try {
      writeFileSync(join(dir, 'new.md'), deadLinkBody)
      let filed = 0
      await assert.rejects(
        () => fileHuntCandidates({
          dir,
          stagingDir: staging,
          summaryPath: join(dir, 'summary.json'),
          cwd: dir,
          env: {
            SITE_BUG_HUNT_ALLOW_MINOR: '1',
            SITE_BUG_HUNT_MAX_ISSUES: '5',
            SITE_BUG_HUNT_STATE_FILE: join(dir, 'state.json'),
            SITE_BUG_HUNT_BASE_URL: 'https://debbie.codes',
            RUNNER_TEMP: dir,
          },
          execGit: () => {
            throw new Error('ENOENT git')
          },
          verifyFn: async () => ({ status: 'reproduced', reason: 'x', evidence: [], meta: {} }),
          fileIssueFn: () => {
            filed++
            return { status: 0, stdout: 'https://example/1', stderr: '' }
          },
        }),
        (err) => {
          assert.match(String(err && err.message), /git-ls-files-failed/)
          return true
        },
      )
      assert.equal(filed, 0)
    }
    finally {
      rmSync(dir, { recursive: true, force: true })
      rmSync(staging, { recursive: true, force: true })
    }
  })

  it('mutation: file-hunt-issue must fetch closed issues', () => {
    const source = readFileSync(join(here, 'file-hunt-issue.mjs'), 'utf8')
    assert.match(source, /listClosedNotPlannedHuntIssues\s*\(/)
    assert.match(
      source,
      /else if\s*\(\s*!args\.dryRun\s*\)\s*\{\s*closedNotPlannedIssues\s*=\s*listClosedNotPlannedHuntIssues\s*\(\s*\)/,
    )
  })

  it('mutation: redirect check uses https origin not hostname alone', () => {
    const source = readFileSync(join(here, 'verify-hunt-candidate.mjs'), 'utf8')
    assert.match(source, /isSameHttpsOrigin/)
    assert.match(source, /CROSS_ORIGIN_REDIRECT/)
    assert.match(source, /\.origin/)
    assert.doesNotMatch(
      source.slice(source.indexOf('export async function defaultFetch')),
      /next\.hostname\s*!==\s*expectedHost/,
    )
  })

  it('mutation: timeout stays live through body read', () => {
    const source = readFileSync(join(here, 'verify-hunt-candidate.mjs'), 'utf8')
    const fnStart = source.indexOf('export async function defaultFetch')
    const fn = source.slice(fnStart, fnStart + 2500)
    assert.match(fn, /AbortController/)
    assert.match(fn, /FETCH_TIMEOUT_MS|timeoutMs/)
    const textIdx = fn.indexOf('await res.text()')
    const clearIdx = fn.indexOf('clearTimeout(timer)')
    assert.ok(textIdx > 0, 'defaultFetch must read body')
    assert.ok(clearIdx > textIdx, 'clearTimeout must run after body read')
  })

  it('mutation: claimed status must be exact (not any 4xx)', () => {
    assert.equal(claimStillHolds(404, { status: 400, ok: false }), false)
    assert.equal(claimStillHolds(404, { status: 404, ok: false }), true)
    assert.equal(claimStillHolds(400, { status: 404, ok: false }), false)
    const source = readFileSync(join(here, 'verify-hunt-candidate.mjs'), 'utf8')
    assert.match(source, /probe\.status === claimed/)
    assert.doesNotMatch(
      source.slice(source.indexOf('export function claimStillHolds')),
      /claimed\s*>=\s*400\s*&&\s*!probe\.ok/,
    )
  })
})
