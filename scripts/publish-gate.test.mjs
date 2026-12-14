/**
 * Tests for NUL-safe git diff gate + publish-qa status binding.
 * Run: node --test scripts/publish-gate.test.mjs
 */
import assert from 'node:assert/strict'
import { Buffer } from 'node:buffer'
import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
// eslint-disable-next-line test/no-import-node-test -- intentional
import { after, describe, it } from 'node:test'
import { parseGitDiffRaw } from './publish-eligibility.mjs'
import {
  evaluateFromGitRange,
  PUBLISH_QA_CONTEXT,
  requirePublishQaStatus,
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

  it('merge gate CLI rejects when publish-qa is missing (mock API)', async () => {
    const { runMergeGateCli } = await import('./publish-gate.mjs')
    const out = mkdtempSync(join(tmpdir(), 'publish-gate-cli-'))
    const githubOut = join(out, 'github_output')
    writeFileSync(githubOut, '')
    const calls = []
    const gh = (args) => {
      calls.push(args.join(' '))
      if (args.some(a => String(a).includes('/statuses'))) {
        return { status: 0, stdout: '[]', stderr: '' }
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
    assert.match(String(result.reason), /missing publish-qa/)
    assert.ok(calls.some(c => c.includes('statuses')))
    rmSync(out, { recursive: true, force: true })
  })

  it('merge gate CLI rejects publish-qa on a different SHA (mock API)', async () => {
    const { runMergeGateCli } = await import('./publish-gate.mjs')
    const out = mkdtempSync(join(tmpdir(), 'publish-gate-cli-'))
    const githubOut = join(out, 'github_output')
    writeFileSync(githubOut, '')
    const gh = (args) => {
      if (args.some(a => String(a).includes('/statuses'))) {
        return {
          status: 0,
          stdout: JSON.stringify([
            { context: PUBLISH_QA_CONTEXT, state: 'success', sha: 'other-sha' },
          ]),
          stderr: '',
        }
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
    assert.match(String(result.reason), /missing publish-qa|different|other/i)
    rmSync(out, { recursive: true, force: true })
  })
})
