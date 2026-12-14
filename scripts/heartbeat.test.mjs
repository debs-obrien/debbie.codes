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
  HEARTBEAT_ISSUE_TITLE,
  HEARTBEAT_MARKER,
  INTERVAL_BY_CRON,
  intervalMsForCron,
  isHeartbeatIssue,
  openOrUpdateHeartbeatIssue,
  resolveOpenHeartbeatIssue,
  runHeartbeat,
  WEEK_MS,
} from './heartbeat.mjs'

const __dirname = dirname(fileURLToPath(import.meta.url))
const FIX = join(__dirname, 'fixtures/heartbeat')

function loadJson(name) {
  return JSON.parse(readFileSync(join(FIX, name), 'utf8'))
}

const workflows = loadJson('workflows.json')
const workflowsDisabled = loadJson('workflows-disabled-hunt.json')
const runsHunt = loadJson('runs-agent-bug-hunt.json')
const runsFix = loadJson('runs-agent-bug-fix.json')
const runsEndform = loadJson('runs-endform-tests.json')
const runsEmpty = loadJson('runs-agent-bug-hunt-empty.json')
const openHeartbeatIssue = loadJson('issue-heartbeat-open.json')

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

function fixtureIo() {
  return {
    readdir: () => Object.keys(WORKFLOW_SOURCES),
    readFile: (path) => {
      const base = path.split(/[/\\]/).pop()
      if (!WORKFLOW_SOURCES[base])
        throw new Error(`missing fixture source for ${path}`)
      return WORKFLOW_SOURCES[base]
    },
  }
}

/**
 * @param {{
 *   workflowsPayload?: object,
 *   runsByWorkflowId?: Record<number, object>,
 *   openIssues?: object[],
 * }} [state]
 */
function makeGh(state = {}) {
  const workflowsPayload = state.workflowsPayload || workflows
  const runsByWorkflowId = state.runsByWorkflowId || {
    341424566: runsHunt,
    348248504: runsFix,
    310738809: runsEndform,
  }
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

    if (path.includes('/actions/workflows?') || /\/actions\/workflows$/.test(path.split('?')[0])) {
      return { status: 0, stdout: JSON.stringify(workflowsPayload), stderr: '' }
    }

    const runsMatch = path.match(/\/actions\/workflows\/(\d+)\/runs/)
    if (runsMatch) {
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
    assert.equal(intervalMsForCron('0 6 * * 0'), WEEK_MS)
    assert.equal(intervalMsForCron('0 6 * * 1'), WEEK_MS)
    assert.equal(intervalMsForCron('0 7 * * *'), DAY_MS)
    assert.equal(INTERVAL_BY_CRON['0 7 * * *'], DAY_MS)
  })

  it('falls back to weekly when day-of-week is pinned', () => {
    assert.equal(intervalMsForCron('15 3 * * 5'), WEEK_MS)
  })

  it('rejects monthly and annual cadences instead of guessing an interval', () => {
    assert.throws(() => intervalMsForCron('0 6 1 * *'), /day-of-month/)
    assert.throws(() => intervalMsForCron('0 6 1 1 *'), /day-of-month/)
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
})

describe('evaluateWorkflow', () => {
  const workflow = workflows.workflows.find(w => w.path.includes('agent-bug-fix'))
  const latest = runsFix.workflow_runs[0]

  it('marks healthy when the latest schedule run is within interval + grace', () => {
    const now = new Date('2026-12-14T08:00:00Z')
    const result = evaluateWorkflow({
      workflow,
      latestScheduleRun: latest,
      now,
      intervalMs: DAY_MS,
    })
    assert.equal(result.ok, true)
  })

  it('flags a missing schedule run', () => {
    const result = evaluateWorkflow({
      workflow,
      latestScheduleRun: null,
      now: new Date('2026-12-14T08:00:00Z'),
      intervalMs: DAY_MS,
    })
    assert.equal(result.ok, false)
    assert.match(result.reason, /no schedule run/)
  })

  it('flags a disabled workflow', () => {
    const disabled = workflowsDisabled.workflows.find(w => w.path.includes('agent-bug-hunt'))
    const result = evaluateWorkflow({
      workflow: disabled,
      latestScheduleRun: runsHunt.workflow_runs[0],
      now: new Date('2026-12-14T08:00:00Z'),
      intervalMs: WEEK_MS,
    })
    assert.equal(result.ok, false)
    assert.match(result.reason, /disabled_inactivity/)
  })
})

describe('issue helpers', () => {
  it('recognizes heartbeat issues by marker or exact title', () => {
    assert.equal(isHeartbeatIssue(openHeartbeatIssue), true)
    assert.equal(isHeartbeatIssue({ title: HEARTBEAT_ISSUE_TITLE, body: '' }), true)
    assert.equal(isHeartbeatIssue({ title: 'ci-alert: other', body: 'nope' }), false)
  })

  it('builds a body that includes the marker and flagged paths', () => {
    const body = buildIssueBody({
      checkedAt: '2026-12-14T08:00:00.000Z',
      flags: [{
        path: '.github/workflows/agent-bug-hunt.yml',
        name: 'Agent bug hunt',
        reason: 'no schedule run found',
      }],
      healthy: [],
    })
    assert.match(body, new RegExp(HEARTBEAT_MARKER))
    assert.match(body, /agent-bug-hunt\.yml/)
  })
})

describe('runHeartbeat behaviour', () => {
  it('healthy: all schedule runs fresh, no issue opened', () => {
    const { gh, calls } = makeGh()
    const logs = []
    const report = runHeartbeat({
      gh,
      repo: 'debs-obrien/debbie.codes',
      now: new Date('2026-12-14T08:00:00Z'),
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
      now: new Date('2026-12-14T08:00:00Z'),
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

  it('disabled workflow: flags even when a recent schedule run exists', () => {
    const { gh } = makeGh({ workflowsPayload: workflowsDisabled })
    const report = runHeartbeat({
      gh,
      repo: 'debs-obrien/debbie.codes',
      now: new Date('2026-12-14T08:00:00Z'),
      workflowsDir: '/virtual/workflows',
      io: fixtureIo(),
      log: () => {},
    })
    assert.equal(report.ok, false)
    const hunt = report.flags.find(f => f.path.includes('agent-bug-hunt'))
    assert.ok(hunt)
    assert.match(hunt.reason, /disabled_inactivity/)
  })

  it('already-open issue: updates the canonical issue and does not open a second', () => {
    const existing = structuredClone(openHeartbeatIssue)
    existing.number = 755
    existing.state = 'open'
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
      now: new Date('2026-12-14T08:00:00Z'),
      workflowsDir: '/virtual/workflows',
      io: fixtureIo(),
      log: () => {},
    })
    assert.equal(report.ok, false)
    assert.equal(report.issueAction.action, 'update')
    assert.equal(report.issueAction.number, 755)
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

  it('recovery: comments on and closes the open heartbeat issue when healthy', () => {
    const existing = structuredClone(openHeartbeatIssue)
    existing.number = 755
    existing.state = 'open'
    const { gh, calls, getOpenIssues } = makeGh({
      openIssues: [existing],
    })
    const report = runHeartbeat({
      gh,
      repo: 'debs-obrien/debbie.codes',
      now: new Date('2026-12-14T08:00:00Z'),
      workflowsDir: '/virtual/workflows',
      io: fixtureIo(),
      log: () => {},
    })
    assert.equal(report.ok, true)
    assert.equal(report.issueAction.action, 'close')
    assert.deepEqual(report.issueAction.numbers, [755])
    assert.equal(getOpenIssues().length, 0)
    assert.equal(
      calls.some(c => c.method === 'POST' && c.path.endsWith('/issues/755/comments')),
      true,
    )
    assert.equal(
      calls.some(c => c.method === 'PATCH' && c.path.endsWith('/issues/755') && c.body?.state === 'closed'),
      true,
    )
  })
})

describe('openOrUpdateHeartbeatIssue dedupe', () => {
  it('closes duplicate open heartbeat issues while updating the oldest', () => {
    const a = structuredClone(openHeartbeatIssue)
    a.number = 10
    const b = structuredClone(openHeartbeatIssue)
    b.number = 20
    const { gh, calls, getOpenIssues } = makeGh({ openIssues: [b, a] })
    const result = openOrUpdateHeartbeatIssue({
      gh,
      repo: 'debs-obrien/debbie.codes',
      dryRun: false,
      log: () => {},
      report: {
        checkedAt: '2026-12-14T08:00:00.000Z',
        flags: [{ path: 'x', name: 'x', reason: 'missing' }],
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
      checkedAt: '2026-12-14T08:00:00.000Z',
    })
    assert.equal(result.action, 'close-dry-run')
    assert.equal(getOpenIssues().length, 1)
    assert.equal(calls.filter(c => c.method === 'PATCH').length, 0)
  })
})
