/**
 * Eligibility contract: hunt new-format bugs are fix-eligible; style opinions are not.
 * Run: node --test qa/scripts/agent-issue-eligibility.test.mjs
 */
import assert from 'node:assert/strict'
// eslint-disable-next-line test/no-import-node-test -- intentional: content-check runs node --test
import { describe, it } from 'node:test'
import {
  decideFileIssue,
  enforceHuntCap,
  evaluateFixIssue,
  evaluateHuntCandidate,
  findDedupeMatch,
  HUNT_DEFAULTS,
  pickFixIssue,
  resolveHuntEnv,
  routeFromUrl,
  titlesSimilar,
} from './agent-issue-eligibility.mjs'

const minorBrokenLinkBody = `---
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

1. Open https://debbie.codes/
2. Click the Nuxt Ambassador badge
3. Observe the destination 404s

## Expected

Badge opens a live ambassador page.

## Actual

Destination returns 404 after redirects.
`

const styleOpinionBody = `---
fingerprint: prod|/|prefer-serif-hero
url: https://debbie.codes/
target: production
severity: minor
confidence: high
classification: expected-bad-ux
area: home
fix_surface: app
---

# Prefer a serif hero font

## Repro

1. Open the home page
2. Look at the hero headline

## Expected

A serif display font (style opinion / copy preference).

## Actual

Current sans stack; design taste only, not a functional bug.
`

describe('HUNT_DEFAULTS', () => {
  it('allows minor severity and caps at 5 issues', () => {
    assert.equal(HUNT_DEFAULTS.allowMinor, true)
    assert.equal(HUNT_DEFAULTS.maxIssues, 5)
  })
})

describe('evaluateHuntCandidate', () => {
  it('files a minor real bug under default CI settings', () => {
    const result = evaluateHuntCandidate({ body: minorBrokenLinkBody })
    assert.equal(result.eligible, true)
    assert.deepEqual(result.labels, ['bug', 'agent-hunt', 'severity:minor'])
  })

  it('rejects the same minor bug when allowMinor is false (legacy gate)', () => {
    const result = evaluateHuntCandidate(
      { body: minorBrokenLinkBody },
      { allowMinor: false },
    )
    assert.equal(result.eligible, false)
    assert.equal(result.reason, 'minor-not-allowed')
  })

  it('does not file style opinions or copy preferences', () => {
    const result = evaluateHuntCandidate({ body: styleOpinionBody })
    assert.equal(result.eligible, false)
    assert.equal(result.reason, 'classification-not-bug')
  })

  it('still files major bugs', () => {
    const body = minorBrokenLinkBody.replace('severity: minor', 'severity: major')
    const result = evaluateHuntCandidate({ body })
    assert.equal(result.eligible, true)
    assert.equal(result.severity, 'major')
  })

  it('accepts quoted YAML scalars in frontmatter', () => {
    const body = minorBrokenLinkBody
      .replace('severity: minor', 'severity: "minor"')
      .replace('confidence: high', 'confidence: \'high\'')
      .replace('classification: bug', 'classification: "bug"')
    const result = evaluateHuntCandidate({ body })
    assert.equal(result.eligible, true)
    assert.equal(result.severity, 'minor')
  })
})

describe('evaluateFixIssue / pickFixIssue', () => {
  it('treats a hunt new-format minor issue as fix-eligible', () => {
    const issue = {
      number: 9001,
      title: 'Nuxt Ambassador badge links to a dead teams URL',
      labels: [
        { name: 'bug' },
        { name: 'agent-hunt' },
        { name: 'severity:minor' },
      ],
      assignees: [],
      body: minorBrokenLinkBody,
    }
    const result = evaluateFixIssue(issue)
    assert.equal(result.eligible, true)
    assert.equal(result.rank, 2)
    assert.equal(pickFixIssue([issue])?.number, 9001)
  })

  it('rejects a style-opinion issue even with hunt-ish labels', () => {
    const issue = {
      number: 9002,
      title: 'Prefer a serif hero font',
      labels: [
        { name: 'bug' },
        { name: 'agent-hunt' },
        { name: 'severity:minor' },
      ],
      assignees: [],
      body: styleOpinionBody,
    }
    const result = evaluateFixIssue(issue)
    assert.equal(result.eligible, false)
    assert.equal(result.reason, 'classification-not-bug')
    assert.equal(pickFixIssue([issue]), null)
  })

  it('keeps a real bug eligible when the body says not a style opinion', () => {
    const body = `${minorBrokenLinkBody}\n\nThis is a functional broken link, not a style opinion.\n`
    const issue = {
      number: 9003,
      title: 'Nuxt Ambassador badge links to a dead teams URL',
      labels: [
        { name: 'bug' },
        { name: 'agent-hunt' },
        { name: 'severity:minor' },
      ],
      assignees: [],
      body,
    }
    const result = evaluateFixIssue(issue)
    assert.equal(result.eligible, true)
    assert.equal(pickFixIssue([issue])?.number, 9003)
  })

  it('prefers blocker over minor when both are eligible', () => {
    const minor = {
      number: 10,
      labels: [{ name: 'bug' }, { name: 'agent-hunt' }, { name: 'severity:minor' }],
      assignees: [],
      body: minorBrokenLinkBody,
    }
    const blockerBody = minorBrokenLinkBody
      .replace('severity: minor', 'severity: blocker')
      .replace('nuxt-ambassador-dead-link', 'home-crash')
    const blocker = {
      number: 99,
      labels: [{ name: 'bug' }, { name: 'agent-hunt' }, { name: 'severity:blocker' }],
      assignees: [],
      body: blockerBody,
    }
    assert.equal(pickFixIssue([minor, blocker])?.number, 99)
  })
})

describe('decideFileIssue (hunt filing gate)', () => {
  const title = 'Nuxt Ambassador badge links to a dead teams URL'

  it('allows a valid minor bug when allowMinor is true and under cap', () => {
    const result = decideFileIssue(
      { title, body: minorBrokenLinkBody },
      { allowMinor: true, maxIssues: 5, filedThisRun: 0, openIssues: [] },
    )
    assert.equal(result.ok, true)
    assert.deepEqual(result.labels, ['bug', 'agent-hunt', 'severity:minor'])
  })

  it('refuses minor when SITE_BUG_HUNT_ALLOW_MINOR is off', () => {
    const result = decideFileIssue(
      { title, body: minorBrokenLinkBody },
      { allowMinor: false, maxIssues: 5, filedThisRun: 0, openIssues: [] },
    )
    assert.equal(result.ok, false)
    assert.equal(result.reason, 'minor-not-allowed')
  })

  it('refuses non-bug classification and missing required sections', () => {
    const noBug = decideFileIssue(
      { title: 'Prefer a serif hero font', body: styleOpinionBody },
      { allowMinor: true, maxIssues: 5, filedThisRun: 0, openIssues: [] },
    )
    assert.equal(noBug.ok, false)
    assert.equal(noBug.reason, 'classification-not-bug')

    const missingSections = minorBrokenLinkBody
      .replace('## Repro', '## Steps')
      .replace('## Expected', '## Want')
      .replace('## Actual', '## Got')
    const bad = decideFileIssue(
      { title, body: missingSections },
      { allowMinor: true, maxIssues: 5, filedThisRun: 0, openIssues: [] },
    )
    assert.equal(bad.ok, false)
    assert.equal(bad.reason, 'missing-repro-expected-actual')
  })

  it('dedupes same route + similar title against open issues', () => {
    // Different fingerprint so the match is route+title, not fingerprint.
    const openBody = minorBrokenLinkBody.replace(
      'fingerprint: prod|/|nuxt-ambassador-dead-link',
      'fingerprint: prod|/|ambassador-link-404',
    )
    const open = [{
      number: 42,
      title: 'Nuxt Ambassador badge dead teams URL',
      body: openBody,
    }]
    const result = decideFileIssue(
      { title, body: minorBrokenLinkBody },
      { allowMinor: true, maxIssues: 5, filedThisRun: 0, openIssues: open },
    )
    assert.equal(result.ok, false)
    assert.equal(result.reason, 'dedupe-route-title')
  })

  it('dedupes exact fingerprint matches', () => {
    const open = [{
      number: 43,
      title: 'Completely different wording',
      body: minorBrokenLinkBody,
    }]
    const result = decideFileIssue(
      { title: 'Something else entirely about images', body: minorBrokenLinkBody },
      { allowMinor: true, maxIssues: 5, filedThisRun: 0, openIssues: open },
    )
    assert.equal(result.ok, false)
    assert.equal(result.reason, 'dedupe-fingerprint')
  })

  it('refuses when the run cap is already reached', () => {
    const result = decideFileIssue(
      { title, body: minorBrokenLinkBody },
      { allowMinor: true, maxIssues: 5, filedThisRun: 5, openIssues: [] },
    )
    assert.equal(result.ok, false)
    assert.equal(result.reason, 'cap-exceeded')
  })
})

describe('route/title helpers and cap enforce', () => {
  it('normalizes routes and detects similar titles', () => {
    assert.equal(routeFromUrl('https://debbie.codes/blog/foo/'), '/blog/foo')
    assert.equal(routeFromUrl('https://debbie.codes/'), '/')
    assert.equal(titlesSimilar(
      'Nuxt Ambassador badge links to a dead teams URL',
      'Nuxt Ambassador badge dead teams URL',
    ), true)
    assert.equal(titlesSimilar('Home layout overflow on mobile', 'Broken RSS feed'), false)
  })

  it('findDedupeMatch is deterministic for route+title', () => {
    const openBody = minorBrokenLinkBody.replace(
      'fingerprint: prod|/|nuxt-ambassador-dead-link',
      'fingerprint: prod|/|ambassador-link-404',
    )
    const open = [{
      number: 7,
      title: 'Nuxt Ambassador badge dead teams URL',
      body: openBody,
    }]
    const hit = findDedupeMatch(
      { title: 'Nuxt Ambassador badge links to a dead teams URL', body: minorBrokenLinkBody },
      open,
    )
    assert.equal(hit.reason, 'dedupe-route-title')
    assert.equal(hit.match.number, 7)
  })

  it('enforceHuntCap fails only when over max', () => {
    assert.equal(enforceHuntCap(5, 5).ok, true)
    assert.equal(enforceHuntCap(6, 5).ok, false)
    assert.equal(enforceHuntCap(6, 5).reason, 'cap-exceeded')
  })

  it('resolveHuntEnv reads ALLOW_MINOR and MAX_ISSUES', () => {
    assert.deepEqual(resolveHuntEnv({ SITE_BUG_HUNT_ALLOW_MINOR: '0', SITE_BUG_HUNT_MAX_ISSUES: '5' }), {
      allowMinor: false,
      maxIssues: 5,
    })
    assert.deepEqual(resolveHuntEnv({ SITE_BUG_HUNT_ALLOW_MINOR: '1', SITE_BUG_HUNT_MAX_ISSUES: '5' }), {
      allowMinor: true,
      maxIssues: 5,
    })
  })
})

describe('withHuntLock', () => {
  it('serializes critical sections on the same state file', async () => {
    const { mkdtempSync, writeFileSync, rmSync } = await import('node:fs')
    const { tmpdir } = await import('node:os')
    const { join } = await import('node:path')
    const { withHuntLock } = await import('./file-hunt-issue.mjs')
    const dir = mkdtempSync(join(tmpdir(), 'hunt-lock-'))
    const stateFile = join(dir, 'state.json')
    writeFileSync(stateFile, '{"filed":[]}\n')
    const order = []
    await Promise.all([
      new Promise((resolve, reject) => {
        try {
          withHuntLock(stateFile, () => {
            order.push('a-start')
            const end = Date.now() + 80
            while (Date.now() < end) {
              // hold lock briefly
            }
            order.push('a-end')
          })
          resolve()
        }
        catch (err) {
          reject(err)
        }
      }),
      new Promise((resolve, reject) => {
        setTimeout(() => {
          try {
            withHuntLock(stateFile, () => {
              order.push('b')
            })
            resolve()
          }
          catch (err) {
            reject(err)
          }
        }, 10)
      }),
    ])
    assert.deepEqual(order, ['a-start', 'a-end', 'b'])
    rmSync(dir, { recursive: true, force: true })
  })
})
