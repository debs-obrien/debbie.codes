/**
 * Eligibility contract: hunt new-format bugs are fix-eligible; style opinions are not.
 * Run: node --test qa/scripts/agent-issue-eligibility.test.mjs
 */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
// eslint-disable-next-line test/no-import-node-test -- intentional: content-check runs node --test
import { describe, it } from 'node:test'
import { fileURLToPath } from 'node:url'
import {
  COPILOT_BOT_USER_ID,
  decideFileIssue,
  enforceHuntCap,
  evaluateFixIssue,
  evaluateHuntCandidate,
  findDedupeMatch,
  hasBlockingHumanAssignee,
  HUNT_DEFAULTS,
  isCopilotAssignee,
  isCopilotBotLogin,
  MAX_ISSUE_TITLE_LEN,
  neutralizeMentions,
  normalizeFingerprint,
  pickFixIssue,
  resolveHuntEnv,
  routeFromUrl,
  sanitizeIssueBody,
  sanitizeIssueTitle,
  titlesSimilar,
} from './agent-issue-eligibility.mjs'
import { HUNT_LOCK_OPEN_MODE } from './file-hunt-issue.mjs'
import {
  buildCountHuntIssuesSinceArgv,
  buildListClosedHuntIssuesArgv,
  buildListOpenHuntIssuesArgv,
  filterOutPullRequests,
  listOpenHuntIssues,
  parseGhApiIssuePages,
} from './list-open-hunt-issues.mjs'

const here = dirname(fileURLToPath(import.meta.url))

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

  it('keeps Copilot + debs-obrien co-assignee eligible (not human-assigned)', () => {
    // Real #767 assignee shapes: login Copilot, type Bot, id 198982749.
    const copilot767 = { login: 'Copilot', type: 'Bot', id: COPILOT_BOT_USER_ID }
    assert.equal(isCopilotAssignee(copilot767), true)
    assert.equal(isCopilotBotLogin('Copilot'), true)
    assert.equal(isCopilotBotLogin('random-copilot-fan'), false)
    assert.equal(hasBlockingHumanAssignee([copilot767]), false)
    assert.equal(hasBlockingHumanAssignee([
      copilot767,
      { login: 'debs-obrien', type: 'User', id: 13063165 },
    ]), false)
    const issue = {
      number: 9004,
      title: 'Nuxt Ambassador badge links to a dead teams URL',
      labels: [{ name: 'bug' }, { name: 'agent-hunt' }, { name: 'severity:minor' }],
      assignees: [
        copilot767,
        { login: 'debs-obrien', type: 'User', id: 13063165 },
      ],
      body: minorBrokenLinkBody,
    }
    assert.equal(evaluateFixIssue(issue).eligible, true)
    assert.equal(pickFixIssue([issue])?.number, 9004)
    const copilotOnly = {
      ...issue,
      number: 9005,
      assignees: [copilot767],
    }
    assert.equal(evaluateFixIssue(copilotOnly).eligible, true)
    assert.equal(pickFixIssue([copilotOnly])?.number, 9005)
  })

  it('normalizes fingerprints before dedupe compare', () => {
    assert.equal(
      normalizeFingerprint('PROD|/Blog/X|Y'),
      normalizeFingerprint('prod|/blog/x|y'),
    )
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

  it('refuses fingerprints already closed as not_planned', () => {
    const closed = [{
      number: 775,
      title,
      body: minorBrokenLinkBody,
      state: 'closed',
      state_reason: 'not_planned',
    }]
    const result = decideFileIssue(
      { title, body: minorBrokenLinkBody },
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
    assert.equal(result.matchedIssue, 775)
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

  it('resolveHuntEnv treats allow_minor case-insensitively', () => {
    assert.equal(resolveHuntEnv({ SITE_BUG_HUNT_ALLOW_MINOR: 'FALSE' }).allowMinor, false)
    assert.equal(resolveHuntEnv({ SITE_BUG_HUNT_ALLOW_MINOR: 'False' }).allowMinor, false)
    assert.equal(resolveHuntEnv({ SITE_BUG_HUNT_ALLOW_MINOR: 'NO' }).allowMinor, false)
    assert.equal(resolveHuntEnv({ SITE_BUG_HUNT_ALLOW_MINOR: 'TRUE' }).allowMinor, true)
    assert.equal(resolveHuntEnv({ SITE_BUG_HUNT_ALLOW_MINOR: 'Yes' }).allowMinor, true)
  })
})

describe('sanitizeIssueTitle / sanitizeIssueBody', () => {
  it('neutralizes @mentions and caps title length', () => {
    assert.equal(neutralizeMentions('ping @octocat please'), 'ping @\u200Boctocat please')
    const long = `Broken page @someone ${'x'.repeat(300)}`
    const title = sanitizeIssueTitle(long)
    assert.ok(title.length <= MAX_ISSUE_TITLE_LEN)
    assert.ok(title.includes('@\u200Bsomeone'))
    assert.ok(!title.includes('@someone'))
    assert.equal(sanitizeIssueBody('cc @maintainer\n'), 'cc @\u200Bmaintainer\n')
  })
})

describe('listOpenHuntIssues argv (gh api --paginate --slurp)', () => {
  it('builds argv that real gh accepts (rejects issue list --paginate)', () => {
    const argv = buildListOpenHuntIssuesArgv('debs-obrien/debbie.codes')
    assert.deepEqual(argv.slice(0, 3), ['api', '--paginate', '--slurp'])
    assert.match(argv[3], /^\/repos\/debs-obrien\/debbie\.codes\/issues\?/)
    assert.match(argv[3], /labels=agent-hunt/)
    assert.match(argv[3], /per_page=100/)
    assert.equal(argv.includes('--limit'), false)

    // Stub mimics gh 2.103+: `gh issue list --paginate` is unknown.
    const calls = []
    function ghStub(fullArgv) {
      calls.push(fullArgv)
      if (fullArgv[0] === 'issue' && fullArgv.includes('--paginate')) {
        const err = new Error('unknown flag: --paginate')
        err.status = 1
        throw err
      }
      if (fullArgv[0] === 'api' && fullArgv.includes('--paginate') && fullArgv.includes('--slurp'))
        return '[[]]'
      throw new Error(`unexpected gh argv: ${fullArgv.join(' ')}`)
    }

    // The REAL argv the production code builds must succeed on the stub.
    assert.deepEqual(listOpenHuntIssues({
      repository: 'debs-obrien/debbie.codes',
      execGh: argvFromBuilder => ghStub(argvFromBuilder),
    }), [])
    assert.equal(calls.length, 1)
    assert.deepEqual(calls[0], argv)

    // And the broken old shape must be rejected the way real gh rejects it.
    assert.throws(
      () => ghStub(['issue', 'list', '--label', 'agent-hunt', '--paginate', '--limit', '100']),
      /unknown flag: --paginate/,
    )

    const countArgv = buildCountHuntIssuesSinceArgv('debs-obrien/debbie.codes', '2026-01-01T00:00:00Z')
    assert.deepEqual(countArgv.slice(0, 3), ['api', '--paginate', '--slurp'])
    assert.match(countArgv[3], /since=2026-01-01T00%3A00%3A00Z/)

    const closedArgv = buildListClosedHuntIssuesArgv('debs-obrien/debbie.codes')
    assert.deepEqual(closedArgv.slice(0, 3), ['api', '--paginate', '--slurp'])
    assert.match(closedArgv[3], /state=closed/)
    assert.match(closedArgv[3], /labels=agent-hunt/)
  })

  it('filters pull_request items out of slurped pages (fails if PR filter removed)', () => {
    const slurped = JSON.stringify([
      [
        { number: 1, title: 'Real issue', body: 'x', labels: [{ name: 'agent-hunt' }], created_at: '2026-01-01T00:00:00Z' },
        {
          number: 2,
          title: 'Looks like issue but is a PR',
          body: 'pr',
          labels: [{ name: 'agent-hunt' }],
          created_at: '2026-01-01T00:00:00Z',
          pull_request: { url: 'https://api.github.com/repos/o/r/pulls/2' },
        },
      ],
      [
        { number: 3, title: 'Another issue', body: 'y', labels: [{ name: 'agent-hunt' }], created_at: '2026-01-02T00:00:00Z' },
      ],
    ])
    const parsed = parseGhApiIssuePages(slurped)
    assert.deepEqual(parsed.map(i => i.number), [1, 3])
    assert.equal(parsed.some(i => i.pull_request), false)

    // Direct filter contract: removing !item.pull_request must turn this red.
    const mixed = [
      { number: 10, title: 'issue' },
      { number: 11, title: 'pr', pull_request: {} },
    ]
    assert.deepEqual(filterOutPullRequests(mixed).map(i => i.number), [10])
    const source = readFileSync(join(here, 'list-open-hunt-issues.mjs'), 'utf8')
    assert.match(source, /!item\.pull_request/)
    assert.match(source, /filterOutPullRequests/)
  })
})

describe('withHuntLock', () => {
  it('uses exclusive open mode wx (mutation: wx->w must fail this test)', () => {
    // Changing HUNT_LOCK_OPEN_MODE / openSync mode from 'wx' to 'w' must turn red.
    assert.equal(HUNT_LOCK_OPEN_MODE, 'wx')
    const source = readFileSync(join(here, 'file-hunt-issue.mjs'), 'utf8')
    assert.match(source, /export const HUNT_LOCK_OPEN_MODE = 'wx'/)
    assert.match(source, /openSync\(lockPath, HUNT_LOCK_OPEN_MODE\)/)
    assert.equal(source.includes('openSync(lockPath, \'w\')'), false)
    assert.equal(/openSync\(\s*lockPath\s*,\s*'w'\s*\)/.test(source), false)
  })

  it('serializes critical sections on the same state file', async () => {
    const { mkdtempSync, writeFileSync, rmSync } = await import('node:fs')
    const { tmpdir } = await import('node:os')
    const { join: pathJoin } = await import('node:path')
    const { withHuntLock } = await import('./file-hunt-issue.mjs')
    const dir = mkdtempSync(pathJoin(tmpdir(), 'hunt-lock-'))
    const stateFile = pathJoin(dir, 'state.json')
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
