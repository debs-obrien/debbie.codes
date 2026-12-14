/**
 * Structural checks for hunt/fix screenshot workflows.
 * Parses YAML (yaml package) and asserts real job/step structure.
 *
 * Run: node --test qa/scripts/qa-screenshot-workflow-structure.test.mjs
 */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
// eslint-disable-next-line test/no-import-node-test -- intentional: content-check runs node --test
import { describe, it } from 'node:test'
import { parse as parseYaml } from 'yaml'
import { findUnquotedGhJqArgs, MAX_PNG_BYTES } from './qa-screenshots.mjs'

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
 * @param {unknown} step
 */
function isCacheActionStep(step) {
  if (!step || typeof step !== 'object')
    return false
  return String(/** @type {{ uses?: string }} */ (step).uses || '').includes('actions/cache@')
}

/**
 * @param {Record<string, unknown> | undefined} perms
 */
function jobHasContentsWrite(perms) {
  if (!perms || typeof perms !== 'object')
    return false
  return String(perms.contents || '') === 'write'
}

/**
 * Collect every shell `run:` script from a job.
 * @param {object} job
 * @returns {string[]} Shell script bodies
 */
function jobRunScripts(job) {
  /** @type {string[]} */
  const out = []
  for (const step of job?.steps || []) {
    if (typeof step?.run === 'string')
      out.push(step.run)
  }
  return out
}

/**
 * @param {string} ref
 */
function checkoutRefLooksLikePrHead(ref) {
  const r = String(ref || '')
  return r.includes('pull_request')
    || r.includes('refs/pull')
    || r.includes('head.sha')
    || r.includes('head_sha')
    || r.includes('github.event.pull_request')
}

/**
 * Env keys that look like secrets/tokens.
 * @param {Record<string, unknown> | undefined} env
 */
function secretishEnvKeys(env) {
  if (!env || typeof env !== 'object')
    return []
  return Object.keys(env).filter((k) => {
    const v = String(env[k] ?? '')
    return /secrets\.|COPILOT_|TOKEN|GITHUB_TOKEN|GH_TOKEN/i.test(`${k}=${v}`)
  })
}

describe('qa screenshot workflow structure', () => {
  const hunt = loadWorkflow('.github/workflows/agent-bug-hunt.yml')
  const fix = loadWorkflow('.github/workflows/agent-fix-screenshots.yml')
  const publishScript = readFileSync(join(ROOT, 'qa/scripts/publish-qa-screenshots.mjs'), 'utf8')

  it('top-level permissions are empty objects', () => {
    assert.deepEqual(hunt.doc.permissions, {})
    assert.deepEqual(fix.doc.permissions, {})
  })

  it('contents: write only on publish jobs', () => {
    const huntWrite = Object.entries(hunt.doc.jobs || {})
      .filter(([, job]) => jobHasContentsWrite(job?.permissions))
      .map(([name]) => name)
    assert.deepEqual(huntWrite, ['screenshot-publish'])

    const fixWrite = Object.entries(fix.doc.jobs || {})
      .filter(([, job]) => jobHasContentsWrite(job?.permissions))
      .map(([name]) => name)
    assert.deepEqual(fixWrite, ['publish'])
  })

  it('per-job permissions: capture is read-only; publish has write', () => {
    assert.equal(fix.doc.jobs.capture.permissions.contents, 'read')
    assert.notEqual(fix.doc.jobs.capture.permissions['pull-requests'], 'write')
    assert.equal(fix.doc.jobs.publish.permissions.contents, 'write')

    assert.equal(hunt.doc.jobs['screenshot-capture'].permissions.contents, 'read')
    assert.equal(hunt.doc.jobs['screenshot-publish'].permissions.contents, 'write')
    assert.equal(hunt.doc.jobs['screenshot-capture'].permissions['pull-requests'], undefined)
  })

  it('every checkout sets persist-credentials false and capture/publish avoid PR head refs', () => {
    /** @type {string[]} */
    const failures = []
    const guardedJobs = new Set([
      'capture',
      'publish',
      'screenshot-capture',
      'screenshot-publish',
    ])
    for (const { path, doc } of [hunt, fix]) {
      for (const [jobName, job] of Object.entries(doc.jobs || {})) {
        for (const step of job?.steps || []) {
          if (!isCheckoutStep(step))
            continue
          const persist = step?.with?.['persist-credentials']
          if (persist !== false && persist !== 'false') {
            failures.push(`${path} job ${jobName}: checkout missing persist-credentials false`)
          }
          const ref = String(step?.with?.ref || '')
          if (guardedJobs.has(jobName) && checkoutRefLooksLikePrHead(ref)) {
            failures.push(`${path} job ${jobName}: checkout ref looks like PR head (${ref})`)
          }
        }
      }
    }
    assert.deepEqual(failures, [], failures.join('\n'))
  })

  it('write jobs have no setup-node cache and no actions/cache', () => {
    /** @type {string[]} */
    const failures = []
    for (const { path, doc } of [hunt, fix]) {
      for (const [jobName, job] of Object.entries(doc.jobs || {})) {
        if (!jobHasContentsWrite(job?.permissions))
          continue
        for (const step of job?.steps || []) {
          if (isCacheActionStep(step)) {
            failures.push(`${path} job ${jobName}: must not use actions/cache`)
          }
          if (isSetupNodeStep(step) && step?.with?.cache != null) {
            failures.push(`${path} job ${jobName}: setup-node must not set cache on write job`)
          }
        }
      }
    }
    assert.deepEqual(failures, [], failures.join('\n'))
  })

  it('file job if uses !cancelled() and not always()', () => {
    const fileIf = String(hunt.doc.jobs.file?.if || '')
    assert.match(fileIf, /!cancelled\(\)/)
    assert.doesNotMatch(fileIf, /\balways\(\)/)
  })

  it('capture jobs do not mount COPILOT tokens or pull-requests: write', () => {
    for (const [name, job] of [
      ['fix.capture', fix.doc.jobs.capture],
      ['hunt.screenshot-capture', hunt.doc.jobs['screenshot-capture']],
    ]) {
      assert.notEqual(job.permissions?.['pull-requests'], 'write', name)
      const jobEnvKeys = secretishEnvKeys(job.env)
      assert.ok(!jobEnvKeys.some(k => /COPILOT_/i.test(k)), `${name} job env: ${jobEnvKeys}`)
      for (const step of job.steps || []) {
        const keys = secretishEnvKeys(step.env)
        assert.ok(!keys.some(k => /COPILOT_/i.test(k)), `${name} step env: ${keys}`)
      }
    }
  })

  it('fix capture only exposes GH_TOKEN on the Netlify wait step', () => {
    const capture = fix.doc.jobs.capture
    /** @type {string[]} */
    const tokenSteps = []
    for (const step of capture.steps || []) {
      const keys = secretishEnvKeys(step.env)
      if (keys.length)
        tokenSteps.push(`${step.name || 'unnamed'}:${keys.join(',')}`)
    }
    assert.deepEqual(
      tokenSteps,
      ['Wait for Netlify deploy-preview readiness:GH_TOKEN'],
    )
  })

  it('hunt screenshot-capture has no secrets in job or step env', () => {
    const job = hunt.doc.jobs['screenshot-capture']
    assert.deepEqual(secretishEnvKeys(job.env), [])
    for (const step of job.steps || []) {
      assert.deepEqual(secretishEnvKeys(step.env), [], step.name || 'unnamed')
    }
  })

  it('gh --jq arguments are always a single quoted expression', () => {
    /** @type {string[]} */
    const bad = []
    for (const { path, doc } of [hunt, fix]) {
      for (const [jobName, job] of Object.entries(doc.jobs || {})) {
        for (const script of jobRunScripts(job)) {
          for (const hit of findUnquotedGhJqArgs(script)) {
            bad.push(`${path} job ${jobName}: ${hit}`)
          }
        }
      }
    }
    assert.deepEqual(bad, [], bad.join('\n'))
  })

  it('fix select fail-closes empty forks and requires digit-only pr_number', () => {
    const selectRun = jobRunScripts(fix.doc.jobs.select).join('\n')
    assert.match(selectRun, /Skipping non-same-repo head/)
    assert.match(selectRun, /-z "\$\{HEAD_REPO\}"/)
    assert.match(selectRun, /pr_number must be digits only/)
    assert.match(selectRun, /\$\{PR\}" =~ \^\[0-9\]\+\$/)
    assert.equal(fix.doc.jobs.select.permissions.actions, undefined)
  })

  it('fix capture trusts netlify[bot] and exact deploy-preview URL from select outputs', () => {
    const captureRun = jobRunScripts(fix.doc.jobs.capture).join('\n')
    assert.match(captureRun, /check-trusted-netlify-preview\.mjs/)
    assert.match(captureRun, /netlify\[bot\]/)
    assert.match(captureRun, /does not match expected/)
    const publishRun = jobRunScripts(fix.doc.jobs.publish).join('\n')
    assert.doesNotMatch(publishRun, /preview-url\.txt/)
    assert.doesNotMatch(publishRun, /after-page-url\.txt/)
    const previewEnv = String(
      fix.doc.jobs.publish.steps.find(s => s.name === 'Upsert PR comment')?.env?.PREVIEW_URL || '',
    )
    assert.match(previewEnv, /needs\.select\.outputs\.preview_url/)
    assert.ok(previewEnv.includes('needs.select.outputs.preview_url'))
  })

  it('publish push args never use force or + refspecs', () => {
    assert.doesNotMatch(publishScript, /push[^\n]*--force/)
    assert.doesNotMatch(publishScript, /push[^\n]*\s-f\b/)
    assert.doesNotMatch(publishScript, /:\+refs\//)
    assert.doesNotMatch(publishScript, /'\+refs\/heads/)
    assert.match(publishScript, /HEAD:refs\/heads\/\$\{branch\}/)
    for (const { path, doc } of [hunt, fix]) {
      for (const [jobName, job] of Object.entries(doc.jobs || {})) {
        for (const script of jobRunScripts(job)) {
          assert.doesNotMatch(script, /git\s+push[^\n]*--force/, `${path} ${jobName}`)
          assert.doesNotMatch(script, /git\s+push[^\n]*\s-f\b/, `${path} ${jobName}`)
        }
      }
    }
  })

  it('validator exposes the 2 MiB PNG cap constant', () => {
    assert.equal(MAX_PNG_BYTES, 2 * 1024 * 1024)
  })

  it('fix publish validates an exact before/after PNG set', () => {
    const validateStep = (fix.doc.jobs.publish.steps || [])
      .find(s => String(s.name || '').includes('Validate exact PNG'))
    assert.ok(validateStep, 'missing exact PNG validate step')
    assert.match(String(validateStep.run || ''), /requiredBasenames/)
    assert.match(String(validateStep.run || ''), /before-desktop\.png/)
    assert.match(String(validateStep.run || ''), /after-desktop\.png/)
  })
})
