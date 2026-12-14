/**
 * Behaviour tests for the missed-run heartbeat.
 * Run: node --test scripts/heartbeat.test.mjs
 */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
// eslint-disable-next-line test/no-import-node-test -- intentional: content-check runs node --test
import { describe, it } from 'node:test'
import { fileURLToPath } from 'node:url'
import {
  buildIssueBody,
  DAY_MS,
  discoverScheduledWorkflows,
  evaluateWorkflow,
  extractScheduleCrons,
  flagsFingerprint,
  formatDuration,
  GRACE_MS,
  HEARTBEAT_ISSUE_TITLE,
  HEARTBEAT_MARKER,
  HOUR_MS,
  INTERVAL_BY_CRON,
  intervalMsForCron,
  isHeartbeatIssue,
  listOpenHeartbeatIssues,
  openOrUpdateHeartbeatIssue,
  resolveOpenHeartbeatIssue,
  runHeartbeat,
  stateMarker,
  WEEK_MS,
} from './heartbeat.mjs'

const __dirname = dirname(fileURLToPath(import.meta.url))
const FIX = join(__dirname, 'fixtures/heartbeat')

function loadJson(name) {
  return JSON.parse(readFileSync(join(FIX, name), 'utf8'))
}

const workflows = loadJson('workflows.json')
const workflowsDisabledInactivity = loadJson('workflows-disabled-hunt.json')
const workflowsDisabledManually = loadJson('workflows-disabled-manually-hunt.json')
const runsHunt = loadJson('runs-agent-bug-hunt.json')
const runsFix = loadJson('runs-agent-bug-fix.json')
const runsEndform = loadJson('runs-endform-tests.json')
const runsEmpty = loadJson('runs-agent-bug-hunt-empty.json')
const openHeartbeatIssue = loadJson('issue-heartbeat-open.json')
const ciAlertSample = loadJson('issue-ci-alert-sample.json')

const WORKFLOW_SOURCES = {
  'agent-bug-hunt.yml': [
    'name: Agent bug hunt',
    'on:',
    '  schedule:',
    '    - cron: \'0 6 * * 0\'',
  ].join('\n'),
  'agent-bug-fix.yml': [
    'name: Agent bug fix',
    'on:',
    '  schedule:',
    '    - cron: \'0 7 * * *\'',
  ].join('\n'),
  'endform-tests.yml': [
    'name: Endform on Netlify Preview',
    'on:',
    '  schedule:',
    '    - cron: \'0 6 * * 1\'',
  ].join('\n'),
  'heartbeat.yml': [
    'name: Heartbeat',
    'on:',
    '  schedule:',
    '    - cron: \'0 8 * * *\'',
  ].join('\n'),
  'lint.yml': [
    'name: Lint',
    'on:',
    '  pull_request:',
  ].join('\n'),
}

function fixtureIo(extra = {}) {
  const sources = { ...WORKFLOW_SOURCES, ...extra }
  return {
    readdir: () => Object.keys(sources),
    readFile: (path) => {
      const base = path.split(/[/\\]/).pop()
      if (!sources[base])
        throw new Error(`missing fixture source for ${path}`)
      return sources[base]
    },
  }
}

/**
 * @param {{
 *   workflowsPayload?: object,
 *   runsByWorkflowId?: Record<number, object>,
 *   openIssues?: object[],
 *   issuePages?: object[][],
 *   failPaths?: string[],
 * }} [state]
 */
function makeGh(state = {}) {
  const workflowsPayload = state.workflowsPayload || workflows
  const runsByWorkflowId = state.runsByWorkflowId || {
    341424566: runsHunt,
    348248504: runsFix,
    310738809: runsEndform,
  }
  const failPaths = new Set(state.failPaths || [])
  /** @type {object[][] | null} */
  const issuePages = state.issuePages
    ? state.issuePages.map(page => page.map(i => structuredClone(i)))
    : null
  /** @type {object[]} */
  let openIssues = (state.openIssues || []).map(i => structuredClone(i))
  /** @type {{ method: string, path: string, body?: object }[]} */
  const calls = []
  let nextIssueNumber = 9000

  function parsePath(args) {
    const methodIdx = args.indexOf('--method')
    const method = methodIdx >= 0 ? args[methodIdx + 1] : 'GET'
    const skip = new Set()
    if (methodIdx >= 0) {
      skip.add(methodIdx)
      skip.add(methodIdx + 1)
    }
    const inputIdx = args.indexOf('--input')
    if (inputIdx >= 0) {
      skip.add(inputIdx)
      skip.add(inputIdx + 1)
    }
    const apiIdx = args.indexOf('api')
    let path = ''
    for (let i = apiIdx + 1; i < args.length; i++) {
      if (skip.has(i))
        continue
      const part = args[i]
      if (typeof part === 'string' && !part.startsWith('-')) {
        path = part
        break
      }
    }
    return { method, path: String(path || '') }
  }

  function gh(args, opts = {}) {
    const { method, path } = parsePath(args)
    const body = opts.input ? JSON.parse(opts.input) : undefined
    calls.push({ method, path, body })

    for (const needle of failPaths) {
      if (path.includes(needle)) {
        return { status: 1, stdout: '', stderr: `forced failure for ${needle}` }
      }
    }

    if (path.includes('/actions/workflows?') || /\/actions\/workflows$/.test(path.split('?')[0])) {
      return { status: 0, stdout: JSON.stringify(workflowsPayload), stderr: '' }
    }

    const runsMatch = path.match(/\/actions\/workflows\/(\d+)\/runs/)
    if (runsMatch) {
      // Require event=schedule so dropping that filter fails tests.
      assert.match(path, /[?&]event=schedule(?:&|$)/)
      const id = Number(runsMatch[1])
      const payload = runsByWorkflowId[id] || runsEmpty
      return { status: 0, stdout: JSON.stringify(payload), stderr: '' }
    }

    if (path.includes('/labels/ci-alert') || path.endsWith('/labels/ci-alert')) {
      return {
        status: 0,
        stdout: JSON.stringify({ name: 'ci-alert', color: 'd73a4a' }),
        stderr: '',
      }
    }

    if (method === 'POST' && path.endsWith('/labels')) {
      return { status: 0, stdout: JSON.stringify(body), stderr: '' }
    }

    if (path.includes('/issues?') || /\/issues$/.test(path.split('?')[0])) {
      if (method === 'GET') {
        // Require labels=ci-alert so dropping that query fails tests.
        assert.match(path, /[?&]labels=ci-alert(?:&|$)/)
        assert.match(path, /[?&]page=\d+(?:&|$)/)
        const pageMatch = /[?&]page=(\d+)/.exec(path)
        const page = pageMatch ? Number(pageMatch[1]) : 1
        if (issuePages) {
          const batch = issuePages[page - 1] || []
          return { status: 0, stdout: JSON.stringify(batch), stderr: '' }
        }
        if (page > 1)
          return { status: 0, stdout: '[]', stderr: '' }
        return { status: 0, stdout: JSON.stringify(openIssues), stderr: '' }
      }
      if (method === 'POST') {
        const created = {
          ...structuredClone(openHeartbeatIssue),
          number: nextIssueNumber++,
          title: body.title,
          body: body.body,
          state: 'open',
          html_url: `https://github.com/debs-obrien/debbie.codes/issues/${nextIssueNumber - 1}`,
        }
        openIssues.push(created)
        return { status: 0, stdout: JSON.stringify(created), stderr: '' }
      }
    }

    const issueMatch = path.match(/\/issues\/(\d+)(?:\/(comments))?$/)
    if (issueMatch) {
      const number = Number(issueMatch[1])
      const isComment = Boolean(issueMatch[2])
      if (isComment && method === 'POST') {
        return {
          status: 0,
          stdout: JSON.stringify({ id: 1, body: body.body }),
          stderr: '',
        }
      }
      if (method === 'PATCH') {
        openIssues = openIssues
          .map((issue) => {
            if (issue.number !== number)
              return issue
            return {
              ...issue,
              ...body,
              state: body.state || issue.state,
            }
          })
          .filter(issue => issue.state === 'open')
        return {
          status: 0,
          stdout: JSON.stringify({ number, ...body }),
          stderr: '',
        }
      }
    }

    return {
      status: 1,
      stdout: '',
      stderr: `unexpected gh call: ${method} ${path}`,
    }
  }

  return { gh, calls, getOpenIssues: () => openIssues }
}

describe('intervalMsForCron map', () => {
  it('maps the three known scheduled crons to daily/weekly intervals', () => {
    assert.deepEqual(intervalMsForCron('0 6 * * 0'), { ok: true, intervalMs: WEEK_MS })
    assert.deepEqual(intervalMsForCron('0 6 * * 1'), { ok: true, intervalMs: WEEK_MS })
    assert.deepEqual(intervalMsForCron('0 7 * * *'), { ok: true, intervalMs: DAY_MS })
    assert.equal(INTERVAL_BY_CRON['0 7 * * *'], DAY_MS)
  })

  it('falls back to weekly when day-of-week is pinned', () => {
    assert.deepEqual(intervalMsForCron('15 3 * * 5'), { ok: true, intervalMs: WEEK_MS })
  })

  it('marks monthly and unparseable crons as unwatched instead of throwing', () => {
    const monthly = intervalMsForCron('0 6 1 * *')
    assert.equal(monthly.ok, false)
    assert.match(monthly.reason, /unwatched|day-of-month/)
    const bad = intervalMsForCron('not-a-cron')
    assert.equal(bad.ok, false)
    assert.match(bad.reason, /unparseable/)
  })
})

describe('formatDuration', () => {
  it('renders fractional days such as 7.5d', () => {
    assert.equal(formatDuration(7.5 * DAY_MS), '7.5d')
    assert.equal(formatDuration(7 * DAY_MS), '7d')
    assert.equal(formatDuration(36 * HOUR_MS), '36h')
  })
})

describe('extractScheduleCrons / discoverScheduledWorkflows', () => {
  it('finds cron lines and skips heartbeat + non-scheduled workflows', () => {
    assert.deepEqual(extractScheduleCrons(WORKFLOW_SOURCES['agent-bug-fix.yml']), ['0 7 * * *'])
    const found = discoverScheduledWorkflows('/virtual/workflows', fixtureIo())
    assert.deepEqual(
      found.map(f => f.path),
      [
        '.github/workflows/agent-bug-fix.yml',
        '.github/workflows/agent-bug-hunt.yml',
        '.github/workflows/endform-tests.yml',
      ],
    )
    assert.equal(found.find(f => f.path.includes('agent-bug-fix')).intervalMs, DAY_MS)
    assert.equal(found.find(f => f.path.includes('agent-bug-hunt')).intervalMs, WEEK_MS)
    assert.equal(found.find(f => f.path.includes('endform')).intervalMs, WEEK_MS)
  })

  it('accepts trailing comments on cron lines', () => {
    const source = [
      'name: Agent bug fix',
      'on:',
      '  schedule:',
      '    - cron: \'0 7 * * *\' # Daily',
    ].join('\n')
    assert.deepEqual(extractScheduleCrons(source), ['0 7 * * *'])
  })

  it('uses the shortest interval when a workflow has daily and weekly crons', () => {
    const found = discoverScheduledWorkflows('/virtual/workflows', fixtureIo({
      'mixed.yml': [
        'name: Mixed',
        'on:',
        '  schedule:',
        '    - cron: \'0 6 * * 0\'',
        '    - cron: \'0 7 * * *\'',
      ].join('\n'),
    }))
    const mixed = found.find(f => f.path.includes('mixed.yml'))
    assert.ok(mixed)
    assert.equal(mixed.intervalMs, DAY_MS)
  })
})

describe('evaluateWorkflow', () => {
  const workflow = workflows.workflows.find(w => w.path.includes('agent-bug-fix'))
  const latest = runsFix.workflow_runs[0]
  // Fixed clock relative to the fixture run_started_at (2026-12-14T07:13:50Z).
  const startedAt = Date.parse(latest.run_started_at)

  it('marks healthy when the latest schedule run is within interval + grace', () => {
    const now = new Date(startedAt + DAY_MS)
    const result = evaluateWorkflow({
      workflow,
      latestScheduleRun: latest,
      now,
      intervalMs: DAY_MS,
      graceMs: GRACE_MS,
    })
    assert.equal(result.ok, true)
    assert.equal(result.kind, 'healthy')
  })

  it('exactly at the limit is ok; limit plus 1s alarms', () => {
    const maxAge = DAY_MS + GRACE_MS
    const atLimit = evaluateWorkflow({
      workflow,
      latestScheduleRun: latest,
      now: new Date(startedAt + maxAge),
      intervalMs: DAY_MS,
      graceMs: GRACE_MS,
    })
    assert.equal(atLimit.ok, true, atLimit.reason)

    const pastLimit = evaluateWorkflow({
      workflow,
      latestScheduleRun: latest,
      now: new Date(startedAt + maxAge + 1000),
      intervalMs: DAY_MS,
      graceMs: GRACE_MS,
    })
    assert.equal(pastLimit.ok, false, pastLimit.reason)
    assert.equal(pastLimit.kind, 'flag')
  })

  it('grace of zero still distinguishes at-limit vs past-limit', () => {
    const atLimit = evaluateWorkflow({
      workflow,
      latestScheduleRun: latest,
      now: new Date(startedAt + DAY_MS),
      intervalMs: DAY_MS,
      graceMs: 0,
    })
    assert.equal(atLimit.ok, true)

    const past = evaluateWorkflow({
      workflow,
      latestScheduleRun: latest,
      now: new Date(startedAt + DAY_MS + 1000),
      intervalMs: DAY_MS,
      graceMs: 0,
    })
    assert.equal(past.ok, false)
  })

  it('default 12h grace keeps a run between interval and interval+grace healthy', () => {
    assert.equal(GRACE_MS, 12 * HOUR_MS)
    // Age is past the bare interval but still inside interval + default grace.
    const age = DAY_MS + 6 * HOUR_MS
    const result = evaluateWorkflow({
      workflow,
      latestScheduleRun: latest,
      now: new Date(startedAt + age),
      intervalMs: DAY_MS,
      // intentionally omit graceMs so the default GRACE_MS is used
    })
    assert.equal(result.ok, true, result.reason)
    assert.equal(result.kind, 'healthy')
  })

  it('new workflow with no runs is not due while created_at is within interval + grace', () => {
    const created = '2026-12-14T00:00:00Z'
    const createdMs = Date.parse(created)
    const maxAge = DAY_MS + GRACE_MS
    const young = evaluateWorkflow({
      workflow: { ...workflow, created_at: created, state: 'active' },
      latestScheduleRun: null,
      now: new Date(createdMs + maxAge),
      intervalMs: DAY_MS,
      graceMs: GRACE_MS,
    })
    assert.equal(young.ok, true)
    assert.equal(young.kind, 'not_due')

    const old = evaluateWorkflow({
      workflow: { ...workflow, created_at: created, state: 'active' },
      latestScheduleRun: null,
      now: new Date(createdMs + maxAge + 1000),
      intervalMs: DAY_MS,
      graceMs: GRACE_MS,
    })
    assert.equal(old.ok, false)
    assert.match(old.reason, /no schedule run/)
  })

  it('flags a missing schedule run when the workflow is old enough', () => {
    const result = evaluateWorkflow({
      workflow: {
        ...workflow,
        created_at: '2020-01-01T00:00:00Z',
      },
      latestScheduleRun: null,
      now: new Date('2026-12-14T20:00:00Z'),
      intervalMs: DAY_MS,
    })
    assert.equal(result.ok, false)
    assert.match(result.reason, /no schedule run/)
  })

  it('flags disabled_inactivity explicitly', () => {
    const disabled = workflowsDisabledInactivity.workflows.find(w => w.path.includes('agent-bug-hunt'))
    const result = evaluateWorkflow({
      workflow: disabled,
      latestScheduleRun: runsHunt.workflow_runs[0],
      now: new Date('2026-12-14T20:00:00Z'),
      intervalMs: WEEK_MS,
    })
    assert.equal(result.ok, false)
    assert.equal(result.kind, 'flag')
    assert.match(result.reason, /disabled_inactivity/)
  })

  it('treats disabled_manually as paused without failing', () => {
    const disabled = workflowsDisabledManually.workflows.find(w => w.path.includes('agent-bug-hunt'))
    const result = evaluateWorkflow({
      workflow: disabled,
      latestScheduleRun: runsHunt.workflow_runs[0],
      now: new Date('2026-12-14T20:00:00Z'),
      intervalMs: WEEK_MS,
    })
    assert.equal(result.ok, true)
    assert.equal(result.kind, 'paused')
    assert.match(result.reason, /paused/)
  })
})

describe('issue helpers', () => {
  it('recognizes heartbeat issues by marker or exact title only', () => {
    assert.equal(isHeartbeatIssue(openHeartbeatIssue), true)
    assert.equal(isHeartbeatIssue({ title: HEARTBEAT_ISSUE_TITLE, body: '' }), true)
    assert.equal(isHeartbeatIssue({ title: 'ci-alert: other', body: 'nope' }), false)
    assert.equal(
      isHeartbeatIssue({ title: `prefix ${HEARTBEAT_ISSUE_TITLE}`, body: '' }),
      false,
    )
    assert.equal(
      isHeartbeatIssue({
        title: HEARTBEAT_ISSUE_TITLE,
        body: HEARTBEAT_MARKER,
        pull_request: { url: 'https://api.github.com/repos/x/y/pulls/1' },
      }),
      false,
    )
  })

  it('builds a body that includes the marker and flagged paths', () => {
    const body = buildIssueBody({
      checkedAt: '2026-12-14T20:00:00.000Z',
      flags: [{
        path: '.github/workflows/agent-bug-hunt.yml',
        name: 'Agent bug hunt',
        reason: 'no schedule run found',
      }],
      healthy: [],
    })
    assert.match(body, new RegExp(HEARTBEAT_MARKER))
    assert.match(body, /agent-bug-hunt\.yml/)
    assert.match(body, /heartbeat-state:/)
  })
})

describe('runHeartbeat behaviour', () => {
  it('healthy: all schedule runs fresh, no issue opened', () => {
    const { gh, calls } = makeGh()
    const logs = []
    const report = runHeartbeat({
      gh,
      repo: 'debs-obrien/debbie.codes',
      now: new Date('2026-12-14T20:00:00Z'),
      workflowsDir: '/virtual/workflows',
      io: fixtureIo(),
      log: (...args) => logs.push(args.join(' ')),
    })
    assert.equal(report.ok, true)
    assert.equal(report.flags.length, 0)
    assert.equal(report.healthy.length, 3)
    assert.equal(
      calls.some(c => c.method === 'POST' && /\/issues$/.test(c.path)),
      false,
    )
    assert.equal(
      calls.some(c => c.path.includes('event=schedule')),
      true,
    )
  })

  it('missing run: opens one heartbeat issue and reports unhealthy', () => {
    const { gh, calls, getOpenIssues } = makeGh({
      runsByWorkflowId: {
        341424566: runsEmpty,
        348248504: runsFix,
        310738809: runsEndform,
      },
    })
    const report = runHeartbeat({
      gh,
      repo: 'debs-obrien/debbie.codes',
      now: new Date('2026-12-14T20:00:00Z'),
      workflowsDir: '/virtual/workflows',
      io: fixtureIo(),
      log: () => {},
    })
    assert.equal(report.ok, false)
    assert.equal(report.flags.length, 1)
    assert.match(report.flags[0].reason, /no schedule run/)
    assert.equal(report.issueAction.action, 'create')
    assert.equal(getOpenIssues().length, 1)
    assert.equal(getOpenIssues()[0].title, HEARTBEAT_ISSUE_TITLE)
    assert.match(getOpenIssues()[0].body, new RegExp(HEARTBEAT_MARKER))
    assert.equal(
      calls.filter(c => c.method === 'POST' && /\/issues$/.test(c.path)).length,
      1,
    )
  })

  it('disabled_inactivity: flags and fails even when a recent schedule run exists', () => {
    const { gh, getOpenIssues } = makeGh({ workflowsPayload: workflowsDisabledInactivity })
    const report = runHeartbeat({
      gh,
      repo: 'debs-obrien/debbie.codes',
      now: new Date('2026-12-14T20:00:00Z'),
      workflowsDir: '/virtual/workflows',
      io: fixtureIo(),
      log: () => {},
    })
    assert.equal(report.ok, false)
    const hunt = report.flags.find(f => f.path.includes('agent-bug-hunt'))
    assert.ok(hunt)
    assert.match(hunt.reason, /disabled_inactivity/)
    assert.equal(getOpenIssues().length, 1)
  })

  it('disabled_manually: reports paused, opens no issue, stays healthy', () => {
    const { gh, getOpenIssues } = makeGh({ workflowsPayload: workflowsDisabledManually })
    const report = runHeartbeat({
      gh,
      repo: 'debs-obrien/debbie.codes',
      now: new Date('2026-12-14T20:00:00Z'),
      workflowsDir: '/virtual/workflows',
      io: fixtureIo(),
      log: () => {},
    })
    assert.equal(report.ok, true)
    assert.equal(report.flags.length, 0)
    assert.equal(report.paused.length, 1)
    assert.match(report.paused[0].reason, /paused/)
    assert.equal(getOpenIssues().length, 0)
  })

  it('already-open issue: updates the canonical issue and does not open a second', () => {
    const existing = structuredClone(openHeartbeatIssue)
    existing.number = 755
    existing.state = 'open'
    existing.body = `${HEARTBEAT_MARKER}\n${stateMarker('old')}\n\nold body`
    const { gh, calls, getOpenIssues } = makeGh({
      openIssues: [existing],
      runsByWorkflowId: {
        341424566: runsEmpty,
        348248504: runsFix,
        310738809: runsEndform,
      },
    })
    const report = runHeartbeat({
      gh,
      repo: 'debs-obrien/debbie.codes',
      now: new Date('2026-12-14T20:00:00Z'),
      workflowsDir: '/virtual/workflows',
      io: fixtureIo(),
      log: () => {},
    })
    assert.equal(report.ok, false)
    assert.equal(report.issueAction.action, 'update')
    assert.equal(report.issueAction.number, 755)
    assert.equal(report.issueAction.commented, true)
    assert.equal(getOpenIssues().length, 1)
    assert.equal(
      calls.filter(c => c.method === 'POST' && /\/issues$/.test(c.path)).length,
      0,
    )
    assert.equal(
      calls.some(c => c.method === 'PATCH' && c.path.endsWith('/issues/755')),
      true,
    )
  })

  it('does not comment again when the flagged state is unchanged', () => {
    const flags = [{
      path: '.github/workflows/agent-bug-hunt.yml',
      name: 'Agent bug hunt',
      code: 'missing',
      reason: 'no schedule run found',
      runUrl: null,
    }]
    const existing = structuredClone(openHeartbeatIssue)
    existing.number = 755
    existing.state = 'open'
    existing.body = buildIssueBody({
      checkedAt: '2026-12-14T08:00:00.000Z',
      flags,
      healthy: [],
    })
    const { gh, calls } = makeGh({
      openIssues: [existing],
      runsByWorkflowId: {
        341424566: runsEmpty,
        348248504: runsFix,
        310738809: runsEndform,
      },
    })
    const report = runHeartbeat({
      gh,
      repo: 'debs-obrien/debbie.codes',
      now: new Date('2026-12-14T20:00:00Z'),
      workflowsDir: '/virtual/workflows',
      io: fixtureIo(),
      log: () => {},
    })
    assert.equal(report.ok, false)
    assert.equal(report.issueAction.commented, false)
    assert.equal(
      calls.filter(c => c.method === 'POST' && c.path.endsWith('/issues/755/comments')).length,
      0,
    )
  })

  it('does not comment twice for overdue alarms whose age text changed', () => {
    const path = '.github/workflows/agent-bug-fix.yml'
    const firstFlags = [{
      path,
      name: 'Agent bug fix',
      code: 'overdue',
      reason: 'last schedule run is 9.1d old (limit 36h)',
      runUrl: null,
    }]
    const existing = structuredClone(openHeartbeatIssue)
    existing.number = 755
    existing.state = 'open'
    existing.body = buildIssueBody({
      checkedAt: '2026-12-14T08:00:00.000Z',
      flags: firstFlags,
      healthy: [],
    })
    const staleFix = structuredClone(runsFix)
    staleFix.workflow_runs[0].run_started_at = '2026-12-01T07:00:00Z'
    staleFix.workflow_runs[0].created_at = '2026-12-01T07:00:00Z'
    const { gh, calls } = makeGh({
      openIssues: [existing],
      runsByWorkflowId: {
        341424566: runsHunt,
        348248504: staleFix,
        310738809: runsEndform,
      },
    })
    const report = runHeartbeat({
      gh,
      repo: 'debs-obrien/debbie.codes',
      now: new Date('2026-12-14T20:00:00Z'),
      workflowsDir: '/virtual/workflows',
      io: fixtureIo(),
      log: () => {},
    })
    assert.equal(report.ok, false)
    const fixFlag = report.flags.find(f => f.path === path)
    assert.ok(fixFlag)
    assert.equal(fixFlag.code, 'overdue')
    assert.match(fixFlag.reason, /old/)
    assert.notEqual(fixFlag.reason, firstFlags[0].reason)
    assert.equal(report.issueAction.commented, false)
    assert.equal(
      calls.filter(c => c.method === 'POST' && c.path.endsWith('/issues/755/comments')).length,
      0,
    )
  })

  it('closing comment says paused when a workflow is paused', () => {
    const existing = structuredClone(openHeartbeatIssue)
    existing.number = 755
    existing.state = 'open'
    const { gh, calls } = makeGh({
      openIssues: [existing],
      workflowsPayload: workflowsDisabledManually,
    })
    const report = runHeartbeat({
      gh,
      repo: 'debs-obrien/debbie.codes',
      now: new Date('2026-12-14T20:00:00Z'),
      workflowsDir: '/virtual/workflows',
      io: fixtureIo(),
      log: () => {},
    })
    assert.equal(report.ok, true)
    assert.equal(report.paused.length, 1)
    const commentCall = calls.find(c => c.method === 'POST' && c.path.endsWith('/issues/755/comments'))
    assert.ok(commentCall)
    assert.match(commentCall.body.body, /paused/)
    assert.doesNotMatch(commentCall.body.body, /look healthy again/)
  })

  it('warns for unwatched monthly crons without failing', () => {
    const logs = []
    const { gh } = makeGh()
    const report = runHeartbeat({
      gh,
      repo: 'debs-obrien/debbie.codes',
      now: new Date('2026-12-14T20:00:00Z'),
      workflowsDir: '/virtual/workflows',
      io: fixtureIo({
        'monthly.yml': [
          'name: Monthly only',
          'on:',
          '  schedule:',
          '    - cron: \'0 6 1 * *\'',
        ].join('\n'),
      }),
      log: (...args) => logs.push(args.join(' ')),
    })
    assert.equal(report.ok, true)
    assert.ok(report.warnings.some(w => /monthly\.yml/.test(w) && /unwatched|day-of-month/.test(w)))
    assert.ok(logs.some(line => /warn .*monthly\.yml/.test(line)))
  })

  it('recovery: comments on and closes the open heartbeat issue when healthy', () => {
    const existing = structuredClone(openHeartbeatIssue)
    existing.number = 755
    existing.state = 'open'
    const unrelated = structuredClone(ciAlertSample)
    unrelated.number = 900
    unrelated.state = 'open'
    unrelated.title = 'ci-alert: Endform on Netlify Preview failure'
    unrelated.body = '<!-- ci-alert:Endform on Netlify Preview -->\nfailure'
    const { gh, calls, getOpenIssues } = makeGh({
      openIssues: [existing, unrelated],
    })
    const report = runHeartbeat({
      gh,
      repo: 'debs-obrien/debbie.codes',
      now: new Date('2026-12-14T20:00:00Z'),
      workflowsDir: '/virtual/workflows',
      io: fixtureIo(),
      log: () => {},
    })
    assert.equal(report.ok, true)
    assert.equal(report.issueAction.action, 'close')
    assert.deepEqual(report.issueAction.numbers, [755])
    const remaining = getOpenIssues()
    assert.equal(remaining.length, 1)
    assert.equal(remaining[0].number, 900)
    assert.equal(
      calls.some(c => c.method === 'POST' && c.path.endsWith('/issues/755/comments')),
      true,
    )
    assert.equal(
      calls.some(c => c.method === 'PATCH' && c.path.endsWith('/issues/755') && c.body?.state === 'closed'),
      true,
    )
    assert.equal(
      calls.some(c => c.path.includes('/issues/900')),
      false,
    )
  })

  it('throws when a gh api call fails', () => {
    const { gh } = makeGh({ failPaths: ['/actions/workflows?'] })
    assert.throws(() => runHeartbeat({
      gh,
      repo: 'debs-obrien/debbie.codes',
      now: new Date('2026-12-14T20:00:00Z'),
      workflowsDir: '/virtual/workflows',
      io: fixtureIo(),
      log: () => {},
    }), /forced failure|gh exited/)
  })
})

describe('listOpenHeartbeatIssues', () => {
  it('queries labels=ci-alert with pagination and ignores unrelated issues', () => {
    const heartbeat = structuredClone(openHeartbeatIssue)
    heartbeat.number = 1
    heartbeat.state = 'open'
    const unrelated = structuredClone(ciAlertSample)
    unrelated.number = 2
    unrelated.state = 'open'
    unrelated.title = 'ci-alert: Agent bug fix failure'
    unrelated.body = '<!-- ci-alert:Agent bug fix -->'
    const { gh, calls } = makeGh({ openIssues: [heartbeat, unrelated] })
    const found = listOpenHeartbeatIssues({ gh, repo: 'debs-obrien/debbie.codes' })
    assert.equal(found.length, 1)
    assert.equal(found[0].number, 1)
    assert.equal(
      calls.some(c => c.path.includes('labels=ci-alert') && c.path.includes('page=1')),
      true,
    )
  })

  it('stops after page 2 when the second page is a short batch', () => {
    const page1 = Array.from({ length: 100 }, (_, i) => {
      const issue = structuredClone(ciAlertSample)
      issue.number = 1000 + i
      issue.state = 'open'
      issue.title = `ci-alert: filler ${i}`
      issue.body = `<!-- ci-alert:filler ${i} -->`
      return issue
    })
    const heartbeat = structuredClone(openHeartbeatIssue)
    heartbeat.number = 2001
    heartbeat.state = 'open'
    const page2 = [heartbeat]
    const { gh, calls } = makeGh({ issuePages: [page1, page2] })
    const found = listOpenHeartbeatIssues({ gh, repo: 'debs-obrien/debbie.codes' })
    assert.equal(found.length, 1)
    assert.equal(found[0].number, 2001)
    assert.equal(
      calls.filter(c => c.method === 'GET' && c.path.includes('/issues?')).length,
      2,
    )
    assert.equal(
      calls.some(c => c.path.includes('page=2')),
      true,
    )
    assert.equal(
      calls.some(c => c.path.includes('page=3')),
      false,
    )
  })
})

describe('openOrUpdateHeartbeatIssue dedupe', () => {
  it('closes duplicate open heartbeat issues while updating the oldest', () => {
    const a = structuredClone(openHeartbeatIssue)
    a.number = 10
    a.body = `${HEARTBEAT_MARKER}\n${stateMarker('old')}`
    const b = structuredClone(openHeartbeatIssue)
    b.number = 20
    b.body = `${HEARTBEAT_MARKER}\n${stateMarker('old')}`
    const { gh, calls, getOpenIssues } = makeGh({ openIssues: [b, a] })
    const result = openOrUpdateHeartbeatIssue({
      gh,
      repo: 'debs-obrien/debbie.codes',
      dryRun: false,
      log: () => {},
      report: {
        checkedAt: '2026-12-14T20:00:00.000Z',
        flags: [{ path: 'x', name: 'x', code: 'missing', reason: 'no schedule run found' }],
        healthy: [],
      },
    })
    assert.equal(result.action, 'update')
    assert.equal(result.number, 10)
    assert.equal(getOpenIssues().length, 1)
    assert.equal(getOpenIssues()[0].number, 10)
    assert.equal(
      calls.some(c => c.method === 'PATCH' && c.path.endsWith('/issues/20') && c.body?.state === 'closed'),
      true,
    )
  })
})

describe('resolveOpenHeartbeatIssue dry-run', () => {
  it('does not mutate when dryRun is set', () => {
    const existing = structuredClone(openHeartbeatIssue)
    existing.number = 755
    const { gh, calls, getOpenIssues } = makeGh({ openIssues: [existing] })
    const result = resolveOpenHeartbeatIssue({
      gh,
      repo: 'debs-obrien/debbie.codes',
      dryRun: true,
      log: () => {},
      checkedAt: '2026-12-14T20:00:00.000Z',
    })
    assert.equal(result.action, 'close-dry-run')
    assert.equal(getOpenIssues().length, 1)
    assert.equal(calls.filter(c => c.method === 'PATCH').length, 0)
  })
})

describe('flagsFingerprint', () => {
  it('is stable for the same flagged set keyed by path and code', () => {
    const a = flagsFingerprint([
      { path: 'b', code: 'overdue', reason: '9.1d old' },
      { path: 'a', code: 'missing', reason: 'no schedule run found' },
    ])
    const b = flagsFingerprint([
      { path: 'a', code: 'missing', reason: 'no schedule run found' },
      { path: 'b', code: 'overdue', reason: '10.2d old' },
    ])
    assert.equal(a, b)
  })
})
