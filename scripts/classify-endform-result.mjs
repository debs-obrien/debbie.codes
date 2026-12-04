#!/usr/bin/env node
/**
 * Classify an Endform CLI run from its exit code and captured output.
 *
 * Usage: node scripts/classify-endform-result.mjs <exitCode> <outputFile>
 * Prints one of: pass | skip | fail
 *
 * skip = failed only because the org hit Endform's free usage limit (402)
 */
import { readFileSync } from 'node:fs'
import process from 'node:process'
import { pathToFileURL } from 'node:url'

/** Distinctive Endform free-limit failure text (HTTP 402). */
export const ENDFORM_FREE_LIMIT_RE
  = /402\s+Payment Required[\s\S]*free usage limit/i

/**
 * @param {number|string} exitCode
 * @param {string} output
 * @returns {'pass' | 'skip' | 'fail'} Classification verdict for the Endform run.
 */
export function classifyEndformResult(exitCode, output) {
  const code = Number(exitCode)
  if (Number.isNaN(code)) {
    throw new TypeError(`exitCode must be a number, got: ${exitCode}`)
  }
  if (code === 0) {
    return 'pass'
  }
  const text = String(output ?? '')
  if (ENDFORM_FREE_LIMIT_RE.test(text)) {
    return 'skip'
  }
  return 'fail'
}

function main(argv) {
  const [, , exitCodeArg, outputFile] = argv
  if (exitCodeArg === undefined || outputFile === undefined) {
    console.error(
      'Usage: node scripts/classify-endform-result.mjs <exitCode> <outputFile>',
    )
    process.exit(2)
  }
  const output = readFileSync(outputFile, 'utf8')
  const verdict = classifyEndformResult(exitCodeArg, output)
  process.stdout.write(`${verdict}\n`)
  process.exit(0)
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  main(process.argv)
}
