/**
 * Structural checks for hunt/fix screenshot workflows.
 * Keeps contents: write off Chromium capture and blocks cache poison on write jobs.
 *
 * Run: node --test qa/scripts/qa-screenshot-workflow-structure.test.mjs
 */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
// eslint-disable-next-line test/no-import-node-test -- intentional: content-check runs node --test
import { describe, it } from 'node:test'
import { parse as parseYaml } from 'yaml'

const ROOT = join(import.meta.dirname, '../..')

/** @param {string} rel */
function loadWorkflow(rel) {
  const text = readFileSync(join(ROOT, rel), 'utf8')
  return { path: rel, doc: parseYaml(text), text }
}

/**
 * @param {unknown} step
 */
function isCheckoutStep(step) {
  if (!step || typeof step !== 'object')
    return false
  return String(/** @type {{ uses?: string }} */ (step).uses || '').includes('actions/checkout@')
}

/**
 * @param {unknown} step
 */
function isSetupNodeStep(step) {
  if (!step || typeof step !== 'object')
    return false
  return String(/** @type {{ uses?: string }} */ (step).uses || '').includes('actions/setup-node@')
}

/**
 * @param {Record<string, unknown> | undefined} perms
 */
function jobHasContentsWrite(perms) {
  if (!perms || typeof perms !== 'object')
    return false
  return String(perms.contents || '') === 'write'
}

describe('qa screenshot workflow structure', () => {
  const hunt = loadWorkflow('.github/workflows/agent-bug-hunt.yml')
  const fix = loadWorkflow('.github/workflows/agent-fix-screenshots.yml')

  it('top-level permissions are empty on both workflows', () => {
    assert.deepEqual(hunt.doc.permissions, {})
    assert.deepEqual(fix.doc.permissions, {})
  })

  it('contents: write only on publish jobs', () => {
    const huntWrite = Object.entries(hunt.doc.jobs || {})
      .filter(([, job]) => jobHasContentsWrite(job?.permissions))
      .map(([name]) => name)
    assert.deepEqual(huntWrite, ['screenshots'])

    const fixWrite = Object.entries(fix.doc.jobs || {})
      .filter(([, job]) => jobHasContentsWrite(job?.permissions))
      .map(([name]) => name)
    assert.deepEqual(fixWrite, ['publish'])
  })

  it('every checkout sets persist-credentials false', () => {
    /** @type {string[]} */
    const failures = []
    for (const { path, doc } of [hunt, fix]) {
      for (const [jobName, job] of Object.entries(doc.jobs || {})) {
        for (const step of job?.steps || []) {
          if (!isCheckoutStep(step))
            continue
          const persist = step?.with?.['persist-credentials']
          if (persist !== false && persist !== 'false') {
            failures.push(`${path} job ${jobName}: checkout missing persist-credentials false`)
          }
        }
      }
    }
    assert.deepEqual(failures, [], failures.join('\n'))
  })

  it('contents: write jobs do not use setup-node cache', () => {
    /** @type {string[]} */
    const failures = []
    for (const { path, doc } of [hunt, fix]) {
      for (const [jobName, job] of Object.entries(doc.jobs || {})) {
        if (!jobHasContentsWrite(job?.permissions))
          continue
        for (const step of job?.steps || []) {
          if (!isSetupNodeStep(step))
            continue
          if (step?.with?.cache != null) {
            failures.push(`${path} job ${jobName}: setup-node must not set cache on write job`)
          }
        }
      }
    }
    assert.deepEqual(failures, [], failures.join('\n'))
  })

  it('fix capture is contents: read and publish is separate', () => {
    assert.equal(String(fix.doc.jobs.capture?.permissions?.contents || ''), 'read')
    assert.equal(String(fix.doc.jobs.publish?.permissions?.contents || ''), 'write')
    assert.match(String(fix.doc.jobs.publish?.needs || ''), /capture/)
    assert.match(fix.text, /upload-artifact@/)
    assert.match(fix.text, /download-artifact@/)
    assert.match(fix.text, /fix-screenshots-pr-/)
  })

  it('fix select fail-closes forks and validates digit-only pr_number', () => {
    assert.match(fix.text, /Skipping non-same-repo head/)
    assert.match(fix.text, /-z "\$\{HEAD_REPO\}"/)
    assert.match(fix.text, /pr_number must be digits only/)
    assert.match(fix.text, /\$\{PR\}" =~ \^\[0-9\]\+\$/)
    assert.doesNotMatch(fix.text, /actions: read/)
  })

  it('fix capture requires netlify[bot] and exact deploy-preview URL', () => {
    assert.match(fix.text, /check-trusted-netlify-preview\.mjs/)
    assert.match(fix.text, /netlify\[bot\]/)
    assert.match(fix.text, /does not match expected/)
    assert.match(fix.text, /deploy-preview/)
  })

  it('hunt file job uses !cancelled() and no dead /tmp manifest elif', () => {
    assert.match(hunt.text, /!cancelled\(\)/)
    assert.doesNotMatch(hunt.text, /elif \[\[ -f \/tmp\/hunt-shots-manifest\.json \]\]/)
  })

  it('publish push never uses --force', () => {
    const publishScript = readFileSync(
      join(ROOT, 'qa/scripts/publish-qa-screenshots.mjs'),
      'utf8',
    )
    assert.doesNotMatch(publishScript, /push[^\n]*--force/)
    assert.doesNotMatch(fix.text, /git push[^\n]*--force/)
    assert.doesNotMatch(hunt.text, /git push[^\n]*--force/)
  })
})
