/**
 * Assignment instructions must name the selected issue and must not include
 * the CLI fix.md "skip if open PR" selection rule (that rule false-positives
 * on Copilot's own draft PR).
 *
 * Run: node --test qa/scripts/build-fix-assign-instructions.test.mjs
 */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
// eslint-disable-next-line test/no-import-node-test -- intentional: content-check runs node --test
import { describe, it } from 'node:test'
import { fileURLToPath } from 'node:url'
import {
  buildFixAssignInstructions,
  SKIP_IF_OPEN_PR_RULE,
} from './build-fix-assign-instructions.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const fixMd = readFileSync(join(here, '../prompts/fix.md'), 'utf8')
const fixAssignMd = readFileSync(join(here, '../prompts/fix-assign.md'), 'utf8')
const workflow = readFileSync(
  join(here, '../../.github/workflows/agent-bug-fix.yml'),
  'utf8',
)

describe('buildFixAssignInstructions', () => {
  it('names the assigned issue and omits the skip-if-open-PR selection rule', () => {
    const out = buildFixAssignInstructions(766)
    assert.match(out, /#766/)
    assert.equal(out.includes(SKIP_IF_OPEN_PR_RULE), false)
    assert.match(out, /already selected/i)
    assert.match(out, /draft PR you (just )?opened|working in/i)
  })

  it('rejects invalid issue numbers', () => {
    assert.throws(() => buildFixAssignInstructions(''), /invalid issue number/)
    assert.throws(() => buildFixAssignInstructions('12ab'), /invalid issue number/)
  })

  it('refuses a template that still contains the CLI open-PR skip rule', () => {
    assert.throws(
      () => buildFixAssignInstructions(1, `Work on #{{ISSUE}}. ${SKIP_IF_OPEN_PR_RULE}.`),
      /must not contain/,
    )
  })
})

describe('prompt + workflow wiring', () => {
  it('keeps the open-PR skip rule in CLI fix.md only', () => {
    assert.match(fixMd, new RegExp(SKIP_IF_OPEN_PR_RULE.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')))
    assert.equal(fixAssignMd.includes(SKIP_IF_OPEN_PR_RULE), false)
    assert.match(fixAssignMd, /\{\{ISSUE\}\}/)
  })

  it('assignment step builds fix-assign instructions; CLI fallback still uses fix.md', () => {
    assert.match(workflow, /build-fix-assign-instructions\.mjs/)
    assert.match(workflow, /qa\/prompts\/fix\.md/)
    // Prefer assign prompt path over raw fix.md for custom_instructions.
    const assignStep = workflow.slice(
      workflow.indexOf('Assign Copilot coding agent'),
      workflow.indexOf('Install GitHub Copilot CLI'),
    )
    const cliStep = workflow.slice(workflow.indexOf('Fix via Copilot CLI'))
    assert.match(assignStep, /build-fix-assign-instructions\.mjs/)
    assert.match(assignStep, /--rawfile instructions \/tmp\/copilot-assign-instructions\.md/)
    assert.equal(/--rawfile instructions qa\/prompts\/fix\.md/.test(assignStep), false)
    assert.match(cliStep, /cat qa\/prompts\/fix\.md/)
  })
})
