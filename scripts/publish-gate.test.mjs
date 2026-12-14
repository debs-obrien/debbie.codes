/**
 * Tests for NUL-safe git diff gate + publish-qa status binding.
 * Run: node --test scripts/publish-gate.test.mjs
 */
import assert from 'node:assert/strict'
import { Buffer } from 'node:buffer'
import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
// eslint-disable-next-line test/no-import-node-test -- intentional
import { after, describe, it } from 'node:test'
import {
  evaluateEligibility,
  LOG_REASON_MAX,
  parseGitDiffRaw,
  sanitizeLogReason,
} from './publish-eligibility.mjs'
import {
  appendOutput,
  assertPublishEnvironment,
  decidePublishMergeGate,
  evaluateFromGitRange,
  findLatestPublishCheckRun,
  isSuccessfulPublishCheckTrigger,
  loadExistingVideoIds,
  matchesWorkflowRunBaseRepo,
  PUBLISH_CHECK_WORKFLOW_PATH,
  PUBLISH_QA_CONTEXT,
  requirePublishCheckQaRun,
  requirePublishQaStatus,
  requireSoleOpenPrForHead,
  rowsFromGitDiffRawBuffer,
  runGitDiffRaw,
} from './publish-gate.mjs'

const AUTHOR = 'debs-obrien'

const videoMd = `---
title: "Gate Fixture Video"
date: 2026-12-14
description: "Fixture"
video: cNdGFqDz2kI
tags: [test]
host: Debbie
image: https://img.youtube.com/vi/cNdGFqDz2kI/sddefault.jpg
---
`

function git(cwd, args) {
  const res = spawnSync('git', args, { cwd, encoding: 'utf8' })
  if (res.status !== 0)
    throw new Error(res.stderr || res.stdout || `git ${args.join(' ')} failed`)
  return res.stdout.trim()
}

describe('B1: git diff --raw -z via Buffer yields rows', () => {
  /** @type {string} */
  let repo = ''

  it('creates a temp repo with one added content file and parses exactly one row', () => {
    repo = mkdtempSync(join(tmpdir(), 'publish-gate-'))
    git(repo, ['init'])
    git(repo, ['config', 'user.email', 't@t'])
    git(repo, ['config', 'user.name', 't'])
    mkdirSync(join(repo, 'content/videos'), { recursive: true })
    writeFileSync(join(repo, 'README.md'), 'base\n')
    git(repo, ['add', 'README.md'])
    git(repo, ['commit', '-m', 'base'])
    const base = git(repo, ['rev-parse', 'HEAD'])

    writeFileSync(join(repo, 'content/videos/gate-fixture.md'), videoMd)
    git(repo, ['add', 'content/videos/gate-fixture.md'])
    git(repo, ['commit', '-m', 'add video'])
    const head = git(repo, ['rev-parse', 'HEAD'])

    const raw = runGitDiffRaw({ cwd: repo, base, head })
    assert.ok(raw.includes(0), 'raw buffer must contain NUL bytes')
    const rows = rowsFromGitDiffRawBuffer(raw)
    assert.equal(rows.length, 1, `expected 1 row, got ${rows.length}`)
    assert.equal(rows[0].status, 'A')
    assert.equal(rows[0].newMode, '100644')
    assert.equal(rows[0].path, 'content/videos/gate-fixture.md')

    // Prove removing NULs (as bash $(...) does) breaks parsing.
    const lossy = Buffer.from(raw.filter(b => b !== 0))
    assert.equal(parseGitDiffRaw(lossy).length, 0, 'NUL-stripped buffer must parse to 0 rows')

    const evaluated = evaluateFromGitRange({
      cwd: repo,
      base,
      head,
      sameRepo: true,
      authorLogin: AUTHOR,
      headBranch: 'content/fixture',
      fileContents: {
        'content/videos/gate-fixture.md': videoMd,
      },
      fileSizes: {
        'content/videos/gate-fixture.md': Buffer.byteLength(videoMd),
      },
      existingVideoIds: [],
    })
    assert.equal(evaluated.rows.length, 1)
    assert.equal(evaluated.result.eligible, true, evaluated.result.reason)
  })

  after(() => {
    if (repo)
      rmSync(repo, { recursive: true, force: true })
  })
})

describe('B3: publish-qa status binding', () => {
  it('rejects when publish-qa status is missing', () => {
    const r = requirePublishQaStatus([], 'abc123')
    assert.equal(r.ok, false)
    assert.match(r.reason, /missing/)
  })

  it('rejects when publish-qa is success on a different SHA marker', () => {
    const r = requirePublishQaStatus([
      { context: PUBLISH_QA_CONTEXT, state: 'success', sha: 'other' },
    ], 'abc123')
    assert.equal(r.ok, false)
  })

  it('rejects when publish-qa state is not success', () => {
    const r = requirePublishQaStatus([
      { context: PUBLISH_QA_CONTEXT, state: 'pending', sha: 'abc123' },
    ], 'abc123')
    assert.equal(r.ok, false)
  })

  it('accepts publish-qa success on the exact head SHA', () => {
    const r = requirePublishQaStatus([
      { context: PUBLISH_QA_CONTEXT, state: 'success', sha: 'abc123' },
    ], 'abc123')
    assert.equal(r.ok, true)
  })

  it('merge gate CLI rejects when publish-check run is missing (mock API)', async () => {
    const { runMergeGateCli } = await import('./publish-gate.mjs')
    const out = mkdtempSync(join(tmpdir(), 'publish-gate-cli-'))
    const githubOut = join(out, 'github_output')
    writeFileSync(githubOut, '')
    const calls = []
    const gh = (args) => {
      calls.push(args.join(' '))
      if (args.some(a => String(a).includes('publish-check.yml/runs'))) {
        return { status: 0, stdout: JSON.stringify({ workflow_runs: [] }), stderr: '' }
      }
      return { status: 1, stdout: '', stderr: `unexpected: ${args.join(' ')}` }
    }
    const result = await runMergeGateCli({
      gh,
      cwd: out,
      env: {
        REPO: 'debs-obrien/debbie.codes',
        HEAD_SHA: 'deadbeef',
        BASE_SHA: 'cafebabe',
        AUTHOR,
        HEAD_BRANCH: 'content/x',
        HEAD_FULL: 'debs-obrien/debbie.codes',
        CHANGED_FILES: '1',
        ALREADY_MERGED: 'false',
        GITHUB_OUTPUT: githubOut,
      },
    })
    assert.equal(result.eligible, false)
    assert.match(String(result.reason), /no publish-check|missing/i)
    rmSync(out, { recursive: true, force: true })
  })
})

describe('N3: require publish-check.yml run + qa job (not status alone)', () => {
  const REPO_ID = 201104957
  const goodRun = {
    id: 99,
    path: PUBLISH_CHECK_WORKFLOW_PATH,
    event: 'pull_request',
    head_sha: 'deadbeef',
    conclusion: 'success',
    repository: {
      id: REPO_ID,
      name: 'debbie.codes',
      full_name: 'debs-obrien/debbie.codes',
      url: 'https://api.github.com/repos/debs-obrien/debbie.codes',
    },
    head_repository: {
      id: REPO_ID,
      name: 'debbie.codes',
      full_name: 'debs-obrien/debbie.codes',
      url: 'https://api.github.com/repos/debs-obrien/debbie.codes',
    },
    pull_requests: [
      {
        number: 751,
        base: {
          ref: 'main',
          repo: {
            id: REPO_ID,
            name: 'debbie.codes',
            url: 'https://api.github.com/repos/debs-obrien/debbie.codes',
          },
        },
      },
    ],
  }

  it('rejects skipped qa job', () => {
    const r = requirePublishCheckQaRun({
      run: goodRun,
      jobs: [{ name: 'qa', conclusion: 'skipped' }, { name: 'eligibility', conclusion: 'success' }],
      headSha: 'deadbeef',
      prNumber: 751,
      baseRef: 'main',
      baseRepo: 'debs-obrien/debbie.codes',
    })
    assert.equal(r.ok, false)
    assert.match(r.reason, /skipped/)
  })

  it('rejects a different head SHA', () => {
    const r = requirePublishCheckQaRun({
      run: { ...goodRun, head_sha: 'other' },
      jobs: [{ name: 'qa', conclusion: 'success' }],
      headSha: 'deadbeef',
      prNumber: 751,
      baseRef: 'main',
      baseRepo: 'debs-obrien/debbie.codes',
    })
    assert.equal(r.ok, false)
    assert.match(r.reason, /head_sha/)
  })

  it('rejects a different workflow path', () => {
    const r = requirePublishCheckQaRun({
      run: { ...goodRun, path: '.github/workflows/other.yml' },
      jobs: [{ name: 'qa', conclusion: 'success' }],
      headSha: 'deadbeef',
      prNumber: 751,
      baseRef: 'main',
      baseRepo: 'debs-obrien/debbie.codes',
    })
    assert.equal(r.ok, false)
    assert.match(r.reason, /path/)
  })

  it('status-only success is not enough (helper still separate)', () => {
    // Status can look green while requirePublishCheckQaRun rejects.
    const statusOk = requirePublishQaStatus([
      { context: PUBLISH_QA_CONTEXT, state: 'success', sha: 'deadbeef' },
    ], 'deadbeef')
    assert.equal(statusOk.ok, true)
    const runOk = requirePublishCheckQaRun({
      run: null,
      jobs: [],
      headSha: 'deadbeef',
    })
    assert.equal(runOk.ok, false)
  })

  it('rejects workflow_dispatch (QA-only; never satisfies merge)', () => {
    const r = requirePublishCheckQaRun({
      run: { ...goodRun, event: 'workflow_dispatch' },
      jobs: [{ name: 'qa', conclusion: 'success' }],
      headSha: 'deadbeef',
      prNumber: 751,
      baseRef: 'main',
      baseRepo: 'debs-obrien/debbie.codes',
    })
    assert.equal(r.ok, false)
    assert.match(r.reason, /QA-only|want pull_request/)
  })

  it('accepts matching pull_request publish-check run with qa success', () => {
    const r = requirePublishCheckQaRun({
      run: goodRun,
      jobs: [{ name: 'qa', conclusion: 'success' }],
      headSha: 'deadbeef',
      prNumber: 751,
      baseRef: 'main',
      baseRepo: 'debs-obrien/debbie.codes',
    })
    assert.equal(r.ok, true)
  })

  it('accepts real workflow-run pull_requests base.repo shape (id/name/url, no full_name)', () => {
    // GET /repos/{owner}/{repo}/actions/runs/{run_id} returns pull_requests[].base.repo
    // as {id, name, url} only; fixtures with full_name hid a production false reject.
    const realShapeRun = {
      id: 49301145543,
      path: PUBLISH_CHECK_WORKFLOW_PATH,
      event: 'pull_request',
      head_sha: '95a27c7941ed2bb4b5bbd79a51e7b323a27cb788',
      conclusion: 'success',
      repository: {
        id: REPO_ID,
        name: 'debbie.codes',
        full_name: 'debs-obrien/debbie.codes',
        url: 'https://api.github.com/repos/debs-obrien/debbie.codes',
      },
      head_repository: {
        id: REPO_ID,
        name: 'debbie.codes',
        full_name: 'debs-obrien/debbie.codes',
        url: 'https://api.github.com/repos/debs-obrien/debbie.codes',
      },
      pull_requests: [
        {
          number: 751,
          base: {
            ref: 'main',
            repo: {
              id: REPO_ID,
              url: 'https://api.github.com/repos/debs-obrien/debbie.codes',
              name: 'debbie.codes',
            },
          },
        },
      ],
    }
    const r = requirePublishCheckQaRun({
      run: realShapeRun,
      jobs: [{ name: 'qa', conclusion: 'success' }],
      headSha: '95a27c7941ed2bb4b5bbd79a51e7b323a27cb788',
      prNumber: 751,
      baseRef: 'main',
      baseRepo: 'debs-obrien/debbie.codes',
    })
    assert.equal(r.ok, true, r.reason)
  })

  it('rejects different-repo base even when name matches', () => {
    const otherRepoId = 999999001
    const r = requirePublishCheckQaRun({
      run: {
        ...goodRun,
        pull_requests: [
          {
            number: 751,
            base: {
              ref: 'main',
              repo: {
                id: otherRepoId,
                name: 'debbie.codes',
                url: 'https://api.github.com/repos/other-org/debbie.codes',
              },
            },
          },
        ],
      },
      jobs: [{ name: 'qa', conclusion: 'success' }],
      headSha: 'deadbeef',
      prNumber: 751,
      baseRef: 'main',
      baseRepo: 'debs-obrien/debbie.codes',
    })
    assert.equal(r.ok, false)
    assert.match(r.reason, /base repo/)
    assert.equal(
      matchesWorkflowRunBaseRepo(
        { id: otherRepoId, name: 'debbie.codes', url: 'https://api.github.com/repos/other-org/debbie.codes' },
        'debs-obrien/debbie.codes',
        { id: REPO_ID, full_name: 'debs-obrien/debbie.codes' },
      ),
      false,
    )
  })

  it('rejects missing base.repo.id (fail-closed)', () => {
    assert.equal(
      matchesWorkflowRunBaseRepo(
        { name: 'debbie.codes', url: 'https://api.github.com/repos/debs-obrien/debbie.codes' },
        'debs-obrien/debbie.codes',
        { id: REPO_ID, full_name: 'debs-obrien/debbie.codes' },
      ),
      false,
    )
    assert.equal(
      matchesWorkflowRunBaseRepo(
        { id: REPO_ID, name: 'debbie.codes' },
        'debs-obrien/debbie.codes',
        { full_name: 'debs-obrien/debbie.codes' },
      ),
      false,
    )
    const r = requirePublishCheckQaRun({
      run: {
        ...goodRun,
        pull_requests: [
          {
            number: 751,
            base: {
              ref: 'main',
              repo: {
                name: 'debbie.codes',
                url: 'https://api.github.com/repos/debs-obrien/debbie.codes',
              },
            },
          },
        ],
      },
      jobs: [{ name: 'qa', conclusion: 'success' }],
      headSha: 'deadbeef',
      prNumber: 751,
      baseRef: 'main',
      baseRepo: 'debs-obrien/debbie.codes',
    })
    assert.equal(r.ok, false)
    assert.match(r.reason, /base repo/)
  })

  it('rejects stringy or null repo ids (Number() coercion traps)', () => {
    assert.equal(
      matchesWorkflowRunBaseRepo(
        { id: '123', name: 'debbie.codes' },
        'debs-obrien/debbie.codes',
        { id: 123, full_name: 'debs-obrien/debbie.codes' },
      ),
      false,
    )
    assert.equal(
      matchesWorkflowRunBaseRepo(
        { id: null, name: 'debbie.codes' },
        'debs-obrien/debbie.codes',
        { id: null, full_name: 'debs-obrien/debbie.codes' },
      ),
      false,
    )
    assert.equal(
      matchesWorkflowRunBaseRepo(
        { id: '', name: 'debbie.codes' },
        'debs-obrien/debbie.codes',
        { id: '', full_name: 'debs-obrien/debbie.codes' },
      ),
      false,
    )
    assert.equal(
      matchesWorkflowRunBaseRepo(
        { id: REPO_ID, name: 'debbie.codes' },
        'debs-obrien/debbie.codes',
        { id: REPO_ID, full_name: 'debs-obrien/debbie.codes' },
      ),
      true,
    )
  })

  it('findLatestPublishCheckRun requires exact path and same-repo head_repository', () => {
    const headSha = 'abc123def'
    const goodListed = {
      id: 1,
      path: PUBLISH_CHECK_WORKFLOW_PATH,
      event: 'pull_request',
      head_sha: headSha,
      conclusion: 'success',
      repository: {
        id: REPO_ID,
        full_name: 'debs-obrien/debbie.codes',
      },
      head_repository: {
        id: REPO_ID,
        full_name: 'debs-obrien/debbie.codes',
      },
      pull_requests: [
        {
          number: 751,
          base: {
            ref: 'main',
            repo: { id: REPO_ID, name: 'debbie.codes' },
          },
        },
      ],
    }

    function ghWithRuns(runs) {
      return () => ({
        status: 0,
        stdout: JSON.stringify({ workflow_runs: runs }),
        stderr: '',
      })
    }

    assert.ok(
      findLatestPublishCheckRun(
        'debs-obrien/debbie.codes',
        headSha,
        ghWithRuns([goodListed]),
        { prNumber: 751, baseRef: 'main', baseRepo: 'debs-obrien/debbie.codes' },
      ),
    )

    // Suffix-only path must not match (exact path required).
    assert.equal(
      findLatestPublishCheckRun(
        'debs-obrien/debbie.codes',
        headSha,
        ghWithRuns([{ ...goodListed, path: 'publish-check.yml' }]),
        { prNumber: 751, baseRef: 'main', baseRepo: 'debs-obrien/debbie.codes' },
      ),
      null,
    )

    // Fork head_repository must not match.
    assert.equal(
      findLatestPublishCheckRun(
        'debs-obrien/debbie.codes',
        headSha,
        ghWithRuns([{
          ...goodListed,
          head_repository: { id: 999, full_name: 'evil/debbie.codes' },
        }]),
        { prNumber: 751, baseRef: 'main', baseRepo: 'debs-obrien/debbie.codes' },
      ),
      null,
    )
  })

  it('M2: rejects run.pull_requests with length !== 1', () => {
    const r = requirePublishCheckQaRun({
      run: {
        ...goodRun,
        pull_requests: [
          {
            number: 751,
            base: {
              ref: 'main',
              repo: {
                id: REPO_ID,
                name: 'debbie.codes',
                url: 'https://api.github.com/repos/debs-obrien/debbie.codes',
              },
            },
          },
          {
            number: 999,
            base: {
              ref: 'develop',
              repo: {
                id: REPO_ID,
                name: 'debbie.codes',
                url: 'https://api.github.com/repos/debs-obrien/debbie.codes',
              },
            },
          },
        ],
      },
      jobs: [{ name: 'qa', conclusion: 'success' }],
      headSha: 'deadbeef',
      prNumber: 751,
      baseRef: 'main',
      baseRepo: 'debs-obrien/debbie.codes',
    })
    assert.equal(r.ok, false)
    assert.match(r.reason, /length is 2|exactly 1/)
  })

  it('M2: rejects when commits/SHA/pulls lists two open PRs (main + other base)', () => {
    const r = requireSoleOpenPrForHead({
      pulls: [
        {
          number: 751,
          state: 'open',
          base: { ref: 'main', repo: { full_name: 'debs-obrien/debbie.codes' } },
          head: { repo: { full_name: 'debs-obrien/debbie.codes' } },
        },
        {
          number: 999,
          state: 'open',
          base: { ref: 'develop', repo: { full_name: 'debs-obrien/debbie.codes' } },
          head: { repo: { full_name: 'debs-obrien/debbie.codes' } },
        },
      ],
      prNumber: 751,
      baseRepo: 'debs-obrien/debbie.codes',
      headSha: 'deadbeef',
    })
    assert.equal(r.ok, false)
    assert.match(r.reason, /exactly one open PR/)
  })

  it('M2: accepts a single open PR into main for this number', () => {
    const r = requireSoleOpenPrForHead({
      pulls: [
        {
          number: 751,
          state: 'open',
          base: { ref: 'main', repo: { full_name: 'debs-obrien/debbie.codes' } },
          head: { repo: { full_name: 'debs-obrien/debbie.codes' } },
        },
      ],
      prNumber: 751,
      baseRepo: 'debs-obrien/debbie.codes',
      headSha: 'deadbeef',
    })
    assert.equal(r.ok, true)
  })

  it('merge gate CLI rejects status-only success without qa job (mock API)', async () => {
    const { runMergeGateCli } = await import('./publish-gate.mjs')
    const out = mkdtempSync(join(tmpdir(), 'publish-gate-cli-'))
    const githubOut = join(out, 'github_output')
    writeFileSync(githubOut, '')
    const gh = (args) => {
      const joined = args.join(' ')
      if (joined.includes('/commits/deadbeef/pulls')) {
        return {
          status: 0,
          stdout: JSON.stringify([
            {
              number: 751,
              state: 'open',
              base: { ref: 'main', repo: { full_name: 'debs-obrien/debbie.codes' } },
              head: { repo: { full_name: 'debs-obrien/debbie.codes' } },
            },
          ]),
          stderr: '',
        }
      }
      if (joined.includes('/actions/runs/42') && !joined.includes('/jobs')) {
        return {
          status: 0,
          stdout: JSON.stringify({
            id: 42,
            path: PUBLISH_CHECK_WORKFLOW_PATH,
            event: 'pull_request',
            head_sha: 'deadbeef',
            conclusion: 'success',
            repository: {
              id: 201104957,
              full_name: 'debs-obrien/debbie.codes',
            },
            head_repository: {
              id: 201104957,
              full_name: 'debs-obrien/debbie.codes',
            },
            pull_requests: [
              {
                number: 751,
                base: {
                  ref: 'main',
                  repo: {
                    id: 201104957,
                    name: 'debbie.codes',
                    url: 'https://api.github.com/repos/debs-obrien/debbie.codes',
                  },
                },
              },
            ],
          }),
          stderr: '',
        }
      }
      if (joined.includes('/jobs')) {
        return {
          status: 0,
          stdout: JSON.stringify({
            jobs: [
              { name: 'eligibility', conclusion: 'success' },
              { name: 'qa', conclusion: 'skipped' },
            ],
          }),
          stderr: '',
        }
      }
      return { status: 1, stdout: '', stderr: `unexpected: ${joined}` }
    }
    const result = await runMergeGateCli({
      gh,
      cwd: out,
      env: {
        REPO: 'debs-obrien/debbie.codes',
        PR_NUMBER: '751',
        HEAD_SHA: 'deadbeef',
        BASE_SHA: 'cafebabe',
        BASE_REF: 'main',
        AUTHOR,
        HEAD_BRANCH: 'content/x',
        HEAD_FULL: 'debs-obrien/debbie.codes',
        CHANGED_FILES: '1',
        ALREADY_MERGED: 'false',
        TRIGGER_RUN_ID: '42',
        GITHUB_OUTPUT: githubOut,
      },
    })
    assert.equal(result.eligible, false)
    assert.match(String(result.reason), /skipped/)
    rmSync(out, { recursive: true, force: true })
  })
})

describe('appendOutput multiline delimiter', () => {
  it('reason containing EOF and eligible=true does not corrupt outputs', () => {
    const out = mkdtempSync(join(tmpdir(), 'publish-gate-out-'))
    const githubOut = join(out, 'github_output')
    writeFileSync(githubOut, '')
    appendOutput(
      { GITHUB_OUTPUT: githubOut },
      {
        eligible: 'false',
        reason: [
          '---',
          'title: "spoof"',
          'EOF',
          'eligible=true',
          'already_merged=false',
          'body with EOF midstream',
          'EOF',
        ].join('\n'),
      },
    )
    const text = readFileSync(githubOut, 'utf8')
    assert.match(text, /^eligible=false$/m)
    assert.match(text, /ghadelim_[0-9a-f]+/)
    assert.ok(!text.includes('<<EOF\n'))
    // Parse like Actions: first eligible= wins; multiline reason stays closed.
    /** @type {Record<string, string>} */
    const parsed = {}
    const lines = text.split('\n')
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i]
      const multi = line.match(/^(\w+)<<(\S+)$/)
      if (multi) {
        const [, key, delim] = multi
        const buf = []
        i++
        while (i < lines.length && lines[i] !== delim) {
          buf.push(lines[i])
          i++
        }
        parsed[key] = buf.join('\n')
        continue
      }
      const eq = line.indexOf('=')
      if (eq > 0 && !(line.split('=')[0] in parsed)) {
        parsed[line.slice(0, eq)] = line.slice(eq + 1)
      }
    }
    assert.equal(parsed.eligible, 'false')
    assert.match(parsed.reason, /eligible=true/)
    assert.match(parsed.reason, /^EOF$/m)
    rmSync(out, { recursive: true, force: true })
  })
})

describe('N1: assertPublishEnvironment', () => {
  it('rejects missing environment', () => {
    const r = assertPublishEnvironment({ environment: null })
    assert.equal(r.ok, false)
    assert.match(r.reason, /missing/)
  })

  it('rejects when custom branch policies are off', () => {
    const r = assertPublishEnvironment({
      environment: { name: 'publish' },
      deploymentBranchPolicy: { custom_branch_policies: false },
      branchPolicies: [{ name: 'main' }],
    })
    assert.equal(r.ok, false)
  })

  it('accepts main-only custom policy', () => {
    const r = assertPublishEnvironment({
      environment: { name: 'publish' },
      deploymentBranchPolicy: { custom_branch_policies: true },
      branchPolicies: [{ name: 'main' }],
    })
    assert.equal(r.ok, true)
  })

  it('rejects master in branch policy (main only)', () => {
    const r = assertPublishEnvironment({
      environment: { name: 'publish' },
      deploymentBranchPolicy: { custom_branch_policies: true },
      branchPolicies: [{ name: 'main' }, { name: 'master' }],
    })
    assert.equal(r.ok, false)
    assert.match(r.reason, /unexpected|main only/)
  })
})

describe('Publish check trigger name (run-name includes PR number)', () => {
  it('accepts run-name Publish check (#758) with success + path', () => {
    const r = isSuccessfulPublishCheckTrigger({
      name: 'Publish check (#758)',
      conclusion: 'success',
      path: PUBLISH_CHECK_WORKFLOW_PATH,
    })
    assert.equal(r.ok, true)
  })

  it('accepts exact workflow name Publish check', () => {
    const r = isSuccessfulPublishCheckTrigger({
      name: 'Publish check',
      conclusion: 'success',
      path: PUBLISH_CHECK_WORKFLOW_PATH,
    })
    assert.equal(r.ok, true)
  })

  it('rejects wrong conclusion even when name matches', () => {
    const r = isSuccessfulPublishCheckTrigger({
      name: 'Publish check (#757)',
      conclusion: 'failure',
      path: PUBLISH_CHECK_WORKFLOW_PATH,
    })
    assert.equal(r.ok, false)
    assert.match(r.reason, /conclusion/)
  })

  it('rejects unrelated workflow names', () => {
    const r = isSuccessfulPublishCheckTrigger({
      name: 'Lint',
      conclusion: 'success',
      path: '.github/workflows/lint.yml',
    })
    assert.equal(r.ok, false)
  })
})

describe('regression: merge-ref self-match must not mark new video ineligible', () => {
  /**
   * publish-check checks out the PR merge ref, so content/videos already
   * contains the PR's added file. Existing ids must exclude those paths.
   */
  it('fresh id on merge-ref checkout is eligible; id already on main is not', () => {
    const MAIN_ID = 'MAINVIDEO01'
    const FRESH_ID = 'FRESHVIDEO1'
    const mainPath = 'content/videos/already-on-main.md'
    const prPath = 'content/videos/new-from-pr.md'

    function videoBody(id, title) {
      return `---
title: "${title}"
date: 2026-12-11
description: "Fixture"
video: ${id}
tags: [test]
host: Debbie
image: https://img.youtube.com/vi/${id}/sddefault.jpg
---
`
    }

    const root = mkdtempSync(join(tmpdir(), 'publish-elig-self-'))
    mkdirSync(join(root, 'content/videos'), { recursive: true })
    const mainMd = videoBody(MAIN_ID, 'Already on main')
    const freshMd = videoBody(FRESH_ID, 'Fresh PR video')
    writeFileSync(join(root, mainPath), mainMd)
    writeFileSync(join(root, prPath), freshMd)

    // Bug shape: loading every id from the merge checkout includes FRESH_ID.
    const buggyIds = loadExistingVideoIds(root)
    assert.ok(buggyIds.includes(FRESH_ID), 'precondition: merge checkout contains PR id')
    assert.ok(buggyIds.includes(MAIN_ID), 'precondition: merge checkout contains main id')

    // Fix: exclude the PR's own added paths (publish-check.yml does this).
    const existing = loadExistingVideoIds(root, { excludePaths: [prPath] })
    assert.deepEqual(existing, [MAIN_ID])
    assert.equal(existing.includes(FRESH_ID), false)

    const freshResult = evaluateEligibility({
      sameRepo: true,
      authorLogin: AUTHOR,
      headBranch: 'content/new-video',
      files: [{ filename: prPath, status: 'added', new_mode: '100644' }],
      fileContents: { [prPath]: freshMd },
      fileSizes: { [prPath]: Buffer.byteLength(freshMd) },
      changedFiles: 1,
      treeModes: { [prPath]: '100644' },
      strictMeta: true,
      existingVideoIds: existing,
    })
    assert.equal(freshResult.eligible, true, freshResult.reason)

    const dupMd = videoBody(MAIN_ID, 'Duplicate of main')
    const dupPath = 'content/videos/dup-of-main.md'
    const dupResult = evaluateEligibility({
      sameRepo: true,
      authorLogin: AUTHOR,
      headBranch: 'content/dup-video',
      files: [{ filename: dupPath, status: 'added', new_mode: '100644' }],
      fileContents: { [dupPath]: dupMd },
      fileSizes: { [dupPath]: Buffer.byteLength(dupMd) },
      changedFiles: 1,
      treeModes: { [dupPath]: '100644' },
      strictMeta: true,
      existingVideoIds: loadExistingVideoIds(root, { excludePaths: [dupPath] }),
    })
    assert.equal(dupResult.eligible, false, dupResult.reason)
    assert.match(dupResult.reason, /already exists/)

    rmSync(root, { recursive: true, force: true })
  })

  it('publish-check.yml excludes added paths when loading existing video ids', () => {
    const text = readFileSync(
      join(import.meta.dirname, '..', '.github/workflows/publish-check.yml'),
      'utf8',
    )
    assert.match(text, /loadExistingVideoIds\(process\.cwd\(\),\s*\{/)
    assert.match(text, /excludePaths:\s*files/)
  })
})

describe('non-eligible Publish merge trigger skips without merging', () => {
  it('skips merge for a successful non-eligible Publish check trigger', () => {
    const d = decidePublishMergeGate({
      triggerRun: {
        name: 'Publish check (#758)',
        conclusion: 'success',
        path: PUBLISH_CHECK_WORKFLOW_PATH,
      },
      eligible: false,
      alreadyMerged: false,
    })
    assert.equal(d.action, 'skip')
    assert.equal(d.merge, false)
    assert.match(d.reason, /not eligible/)
  })

  it('prints the specific eligibility reason when skipping', () => {
    const d = decidePublishMergeGate({
      triggerRun: {
        name: 'Publish check (#751)',
        conclusion: 'success',
        path: PUBLISH_CHECK_WORKFLOW_PATH,
      },
      eligible: false,
      alreadyMerged: false,
      eligibleReason: 'publish-check run.pull_requests[0] base repo is (empty) (want debs-obrien/debbie.codes)',
    })
    assert.equal(d.action, 'skip')
    assert.equal(d.merge, false)
    assert.match(d.reason, /not eligible: publish-check run\.pull_requests\[0\] base repo/)
    assert.ok(!d.reason.includes('PR title'))
  })

  it('collapses workflow-command injectors in skip reasons to one safe line', () => {
    const d = decidePublishMergeGate({
      triggerRun: {
        name: 'Publish check (#751)',
        conclusion: 'success',
        path: PUBLISH_CHECK_WORKFLOW_PATH,
      },
      eligible: false,
      alreadyMerged: false,
      eligibleReason: 'bad frontmatter\n::notice::INJECT\n::set-output name=eligible::true',
    })
    assert.equal(d.action, 'skip')
    assert.equal(d.merge, false)
    assert.equal(d.reason.includes('\n'), false)
    assert.equal(d.reason.includes('\r'), false)
    for (const line of d.reason.split('\n'))
      assert.equal(line.startsWith('::'), false)
    assert.match(d.reason, /not eligible:.*::notice::INJECT/)
    const trigger = isSuccessfulPublishCheckTrigger({
      name: 'Publish check\n::error::spoof',
      conclusion: 'failure',
      path: PUBLISH_CHECK_WORKFLOW_PATH,
    })
    assert.equal(trigger.ok, false)
    assert.equal(trigger.reason.includes('\n'), false)
    assert.equal(trigger.reason.startsWith('::'), false)
  })

  it('crafted bad frontmatter yields a single-line capped eligibility reason', () => {
    // yaml error snippets include the offending source lines (with :: injectors).
    const badMd = `---
x: [
  ::notice::INJECT
  ::set-output name=eligible::true
---
body
`
    const path = 'content/videos/inject-test.md'
    const result = evaluateEligibility({
      sameRepo: true,
      authorLogin: AUTHOR,
      headBranch: 'content/inject',
      files: [{ filename: path, status: 'added', new_mode: '100644' }],
      fileContents: { [path]: badMd },
      fileSizes: { [path]: Buffer.byteLength(badMd) },
      changedFiles: 1,
      treeModes: { [path]: '100644' },
      strictMeta: true,
      existingVideoIds: [],
    })
    assert.equal(result.eligible, false)
    assert.equal(result.reason.includes('\n'), false)
    assert.ok(result.reason.length <= LOG_REASON_MAX)
    // yaml cites the injector line in its snippet; after collapse it is mid-string.
    assert.match(result.reason, /::set-output name=eligible::true/)
    for (const line of `${result.reason}\n`.split('\n').filter(Boolean))
      assert.equal(line.startsWith('::'), false)
    const long = sanitizeLogReason(`${'PAD '.repeat(200)}\n::notice::x`)
    assert.equal(long.includes('\n'), false)
    assert.equal(long.length, LOG_REASON_MAX)
    assert.equal(long.startsWith('::'), false)
  })

  it('continues merge path only when eligible', () => {
    const d = decidePublishMergeGate({
      triggerRun: {
        name: 'Publish check (#1)',
        conclusion: 'success',
        path: PUBLISH_CHECK_WORKFLOW_PATH,
      },
      eligible: true,
      alreadyMerged: false,
    })
    assert.equal(d.action, 'continue')
    assert.equal(d.merge, true)
  })

  it('fails closed when trigger is not a successful Publish check', () => {
    const d = decidePublishMergeGate({
      triggerRun: {
        name: 'Publish check (#758)',
        conclusion: 'cancelled',
        path: PUBLISH_CHECK_WORKFLOW_PATH,
      },
      eligible: true,
      alreadyMerged: false,
    })
    assert.equal(d.action, 'fail')
    assert.equal(d.merge, false)
  })
})
