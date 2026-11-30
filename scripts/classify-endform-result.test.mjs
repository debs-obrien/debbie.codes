/**
 * Unit checks for Endform free-limit classification.
 * Run: node --test scripts/classify-endform-result.test.mjs
 */
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { classifyEndformResult } from './classify-endform-result.mjs'

const FREE_LIMIT_OUTPUT = [
  'Suite run register request failed with status: 402 Payment Required.',
  'Error: This organization has reached its free usage limit',
].join(' ')

describe('classifyEndformResult', () => {
  it('returns skip for exit non-zero with the 402 free-usage-limit message', () => {
    assert.equal(classifyEndformResult(1, FREE_LIMIT_OUTPUT), 'skip')
  })

  it('returns fail for a real test failure', () => {
    const output = [
      '  1) tests/home.spec.ts:12:3 › home loads',
      '     Error: expect(locator).toBeVisible()',
      '  1 failed',
    ].join('\n')
    assert.equal(classifyEndformResult(1, output), 'fail')
  })

  it('returns pass when exit code is 0', () => {
    assert.equal(classifyEndformResult(0, '26 passed\n'), 'pass')
  })
})
