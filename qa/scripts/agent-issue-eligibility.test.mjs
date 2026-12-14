/**
 * Eligibility contract: hunt new-format bugs are fix-eligible; style opinions are not.
 * Run: node --test qa/scripts/agent-issue-eligibility.test.mjs
 */
import assert from 'node:assert/strict'
// eslint-disable-next-line test/no-import-node-test -- intentional: content-check runs node --test
import { describe, it } from 'node:test'
import {
  evaluateFixIssue,
  evaluateHuntCandidate,
  HUNT_DEFAULTS,
  pickFixIssue,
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
    assert.match(result.reason, /style-opinion|classification-not-bug/)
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
