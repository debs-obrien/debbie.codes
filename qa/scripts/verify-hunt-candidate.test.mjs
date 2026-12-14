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
import { join } from 'node:path'
// eslint-disable-next-line test/no-import-node-test -- intentional: content-check runs node --test
import { describe, it } from 'node:test'
import {
  decideFileIssue,
  evaluateFixIssue,
  hasBlockingHumanAssignee,
} from './agent-issue-eligibility.mjs'
import { isAllowedHuntScreenshotUrl, mapCandidateScreenshotUrls } from './attach-hunt-screenshots.mjs'
import { fileHuntCandidates } from './file-hunt-candidates.mjs'
import { isVisualCandidate } from './qa-screenshots.mjs'
import {
  claimStillHolds,
  decodeHtmlEntities,
  extractNetlifyImageUrls,
  extractReferencedRepoPaths,
  findMissingReferencedFiles,
  formatProbeEvidence,
  injectReproEvidence,
  isTransportError,
  pageStillLinksTo,
  verifyHuntCandidate,
} from './verify-hunt-candidate.mjs'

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
          { url: 'https://nuxt.com/teams', status: 404, ok: false, claimedStatus: 404 },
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

  it('claimStillHolds matches exact status and non-ok for 4xx claims', () => {
    assert.equal(claimStillHolds(404, { status: 404, ok: false }), true)
    assert.equal(claimStillHolds(404, { status: 200, ok: true }), false)
    assert.equal(claimStillHolds('error', { status: 500, ok: false }), true)
    assert.equal(claimStillHolds('error', { status: 200, ok: true }), false)
  })

  it('excludes transport failures from reproduction', () => {
    assert.equal(isTransportError({ status: 0, ok: false, error: 'getaddrinfo ENOTFOUND' }), true)
    assert.equal(claimStillHolds(404, { status: 0, ok: false, error: 'getaddrinfo ENOTFOUND' }), false)
    assert.equal(claimStillHolds('error', { status: 0, ok: false, error: 'TLS' }), false)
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

  it('requires dead-link destinations to still be linked on the live page', async () => {
    const unlinked = await verifyHuntCandidate(
      { body: deadLinkBody },
      {
        existsFn: () => true,
        pageHtml: '<a href="https://nuxt.com/">Nuxt</a>',
        pageHrefs: ['https://nuxt.com/'],
        probes: [
          {
            url: 'https://nuxt.com/teams',
            status: 404,
            ok: false,
            claimedStatus: 404,
            role: 'claimed-dest',
            stillLinked: false,
          },
        ],
      },
    )
    assert.equal(unlinked.status, 'not-reproduced')
    assert.equal(pageStillLinksTo('https://nuxt.com/teams', ['https://nuxt.com/teams/']), true)
    assert.equal(pageStillLinksTo('https://nuxt.com/teams', ['https://nuxt.com/']), false)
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
          evidence: [{ url: 'https://nuxt.com/teams', status: 404, ok: false }],
          visual: false,
          meta: {},
        }),
        fileIssueFn: ({ title, body }) => {
          bodies.push(body)
          // Simulate file-hunt-issue persisting state
          writeFileSync(
            join(dir, 'state.json'),
            JSON.stringify({ filed: [{ title, bodyFile: 'x', url: 'u', at: 't' }] }, null, 2),
          )
          return { status: 0, stdout: 'https://example/issue/9', stderr: '' }
        },
      })
      assert.equal(summary.filed, 1)
      assert.match(bodies[0], /## Repro verification \(CI\)/)
      assert.match(bodies[0], /HTTP 404/)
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
    assert.equal(
      hasBlockingHumanAssignee([
        { login: 'copilot-swe-agent[bot]' },
        { login: 'debs-obrien' },
      ]),
      false,
    )
    assert.equal(
      hasBlockingHumanAssignee([{ login: 'debs-obrien' }]),
      true,
    )
    assert.equal(
      hasBlockingHumanAssignee([
        { login: 'copilot-swe-agent[bot]' },
        { login: 'debs-obrien' },
        { login: 'someone-else' },
      ]),
      true,
    )

    const issue = {
      number: 9001,
      title: 'Nuxt Ambassador badge links to a dead teams URL',
      labels: [{ name: 'bug' }, { name: 'agent-hunt' }, { name: 'severity:minor' }],
      assignees: [
        { login: 'copilot-swe-agent[bot]' },
        { login: 'debs-obrien' },
      ],
      body: deadLinkBody,
    }
    const result = evaluateFixIssue(issue)
    assert.equal(result.eligible, true)
    assert.equal(result.reason, 'ok')
  })
})
