#!/usr/bin/env node
/**
 * Build Copilot coding-agent custom_instructions for the assignment path.
 *
 * The workflow already selected the issue (select-fix-issue.sh). Assignment
 * instructions must name that issue and must not tell the agent to skip when
 * an open PR already closes it (Copilot's own draft PR triggers that).
 *
 * CLI: node qa/scripts/build-fix-assign-instructions.mjs <issue-number>
 * Prints instructions to stdout.
 */
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import process from 'node:process'
import { fileURLToPath, pathToFileURL } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const DEFAULT_TEMPLATE_PATH = join(here, '../prompts/fix-assign.md')

/** Phrase from qa/prompts/fix.md step 3 that must not appear in assign instructions. */
export const SKIP_IF_OPEN_PR_RULE
  = 'no open PR that already closes it'

/**
 * @param {string|number} issueNumber
 * @param {string} [template]
 * @returns {string}
 */
export function buildFixAssignInstructions(issueNumber, template) {
  const n = String(issueNumber ?? '').trim()
  if (!/^\d+$/.test(n)) {
    throw new Error(`buildFixAssignInstructions: invalid issue number '${issueNumber}'`)
  }
  const source = template ?? readFileSync(DEFAULT_TEMPLATE_PATH, 'utf8')
  if (!source.includes('{{ISSUE}}')) {
    throw new Error('buildFixAssignInstructions: template missing {{ISSUE}} placeholder')
  }
  const out = source.replaceAll('{{ISSUE}}', n)
  if (out.includes(SKIP_IF_OPEN_PR_RULE)) {
    throw new Error(
      `buildFixAssignInstructions: assign instructions must not contain '${SKIP_IF_OPEN_PR_RULE}'`,
    )
  }
  if (!out.includes(`#${n}`)) {
    throw new Error(`buildFixAssignInstructions: output must name issue #${n}`)
  }
  return out
}

function main(argv = process.argv.slice(2)) {
  const issue = argv[0]
  if (!issue) {
    console.error('Usage: node qa/scripts/build-fix-assign-instructions.mjs <issue-number>')
    process.exit(1)
  }
  process.stdout.write(buildFixAssignInstructions(issue))
}

const isDirectRun = process.argv[1]
  && import.meta.url === pathToFileURL(process.argv[1]).href
if (isDirectRun) {
  main()
}
