/**
 * Structural checks for trusted publish workflows (M1).
 * Every trusted job that runs a node repo script must first check out the
 * default branch with persist-credentials: false, and must never check out
 * a PR head.
 *
 * Run: node --test scripts/publish-workflow-structure.test.mjs
 */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
// eslint-disable-next-line test/no-import-node-test -- intentional
import { describe, it } from 'node:test'
import { parse as parseYaml } from 'yaml'

const ROOT = join(import.meta.dirname, '..')

/** @param {string} rel */
function loadWorkflow(rel) {
  const text = readFileSync(join(ROOT, rel), 'utf8')
  return { path: rel, doc: parseYaml(text), text }
}

/**
 * @param {unknown} step
 * @returns {boolean} whether the step runs a repo node script
 */
function stepRunsRepoNode(step) {
  if (!step || typeof step !== 'object')
    return false
  const run = /** @type {{ run?: string }} */ (step).run
  if (typeof run !== 'string')
    return false
  return /node\s+(?:--input-type=module\s+)?(?:<<|'|")/.test(run)
    || /node\s+scripts\//.test(run)
}

/**
 * @param {unknown} step
 * @returns {boolean} whether the step is actions/checkout
 */
function isCheckoutStep(step) {
  if (!step || typeof step !== 'object')
    return false
  const uses = String(/** @type {{ uses?: string }} */ (step).uses || '')
  return uses.includes('actions/checkout@')
}

/**
 * @param {unknown} step
 * @returns {boolean} whether checkout is default-branch / main-safe
 */
function checkoutIsSafeMainOnly(step) {
  const s = /** @type {{ with?: Record<string, unknown> }} */ (step)
  const withBlock = s.with || {}
  if (withBlock['persist-credentials'] !== false && withBlock['persist-credentials'] !== 'false')
    return false
  const ref = withBlock.ref != null ? String(withBlock.ref) : ''
  // Empty ref on push-to-main is the push SHA (main). Explicit default_branch is required
  // for workflow_run jobs that must not follow the triggering head.
  if (!ref)
    return true
  if (ref.includes('pull_request') || ref.includes('refs/pull') || ref.includes('head.sha') || ref.includes('head_sha'))
    return false
  if (ref.includes('default_branch') || ref === 'main' || ref === 'master')
    return true
  // github.sha on push to main is acceptable for smoke
  if (ref.includes('github.sha'))
    return true
  return false
}

describe('M1: trusted jobs that run node scripts check out main safely', () => {
  const trusted = [
    loadWorkflow('.github/workflows/publish-merge.yml'),
    loadWorkflow('.github/workflows/publish-smoke.yml'),
    loadWorkflow('.github/workflows/app-token-smoke.yml'),
    loadWorkflow('.github/workflows/scheduled-failure-alert.yml'),
  ]

  it('every node-script job has a prior safe checkout and never checks out a PR head', () => {
    /** @type {string[]} */
    const failures = []
    for (const { path, doc } of trusted) {
      const jobs = doc?.jobs || {}
      for (const [jobName, job] of Object.entries(jobs)) {
        const steps = Array.isArray(job?.steps) ? job.steps : []
        const nodeIdx = steps.findIndex(stepRunsRepoNode)
        if (nodeIdx < 0)
          continue
        const prior = steps.slice(0, nodeIdx)
        const checkouts = prior.filter(isCheckoutStep)
        if (checkouts.length === 0) {
          failures.push(`${path} job ${jobName}: runs node script without a prior checkout`)
          continue
        }
        for (const c of checkouts) {
          if (!checkoutIsSafeMainOnly(c)) {
            failures.push(`${path} job ${jobName}: checkout is not main-only / persist-credentials false`)
          }
        }
        // No checkout of PR head anywhere in the job
        for (const step of steps.filter(isCheckoutStep)) {
          const ref = String((/** @type {{ with?: { ref?: string } }} */ (step).with || {}).ref || '')
          if (ref.includes('pull_request') || ref.includes('refs/pull') || ref.includes('head.sha')) {
            failures.push(`${path} job ${jobName}: checks out PR head (${ref})`)
          }
        }
      }
    }
    assert.deepEqual(failures, [], failures.join('\n'))
  })

  it('publish-merge merge job checks out default_branch with persist-credentials false', () => {
    const { doc } = loadWorkflow('.github/workflows/publish-merge.yml')
    const steps = doc.jobs.merge.steps
    const checkout = steps.find(isCheckoutStep)
    assert.ok(checkout, 'merge job must check out')
    assert.equal(checkout.with['persist-credentials'], false)
    assert.match(String(checkout.with.ref), /default_branch/)
    const nodeIdx = steps.findIndex(stepRunsRepoNode)
    const checkoutIdx = steps.findIndex(isCheckoutStep)
    assert.ok(checkoutIdx >= 0 && nodeIdx > checkoutIdx)
  })

  it('app-token-smoke env assert imports publish-env (no yaml / eligibility)', () => {
    const { text } = loadWorkflow('.github/workflows/app-token-smoke.yml')
    assert.match(text, /from '\.\/scripts\/publish-env\.mjs'/)
    assert.doesNotMatch(text, /from '\.\/scripts\/publish-gate\.mjs'/)
    assert.doesNotMatch(text, /from '\.\/scripts\/publish-eligibility\.mjs'/)
    assert.doesNotMatch(text, /npm ci/)
  })
})
