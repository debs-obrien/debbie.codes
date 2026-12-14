/**
 * N2 policy tests: no false reverts.
 * Run: node --test scripts/publish-smoke-policy.test.mjs
 */
import assert from 'node:assert/strict'
// eslint-disable-next-line test/no-import-node-test -- intentional
import { describe, it } from 'node:test'
import {
  decideSmokeFailureActions,
  isDeployMetaAcceptable,
  isProdShaAcceptable,
} from './publish-smoke-policy.mjs'

describe('N2: production SHA includes merge (compare ahead|identical)', () => {
  it('accepts identical and ahead; rejects behind/diverged/missing', () => {
    assert.equal(isProdShaAcceptable('identical'), true)
    assert.equal(isProdShaAcceptable('ahead'), true)
    assert.equal(isProdShaAcceptable('behind'), false)
    assert.equal(isProdShaAcceptable('diverged'), false)
    assert.equal(isProdShaAcceptable('missing'), false)
  })

  it('exact meta match or descendant compare is acceptable', () => {
    assert.equal(isDeployMetaAcceptable('abc', 'abc', null).ok, true)
    assert.equal(isDeployMetaAcceptable('abc', 'def', 'ahead').ok, true)
    assert.equal(isDeployMetaAcceptable('abc', 'def', 'identical').ok, true)
    assert.equal(isDeployMetaAcceptable('abc', 'def', 'behind').ok, false)
    assert.equal(isDeployMetaAcceptable('abc', '', 'ahead').ok, false)
  })
})

describe('N2: wait timeout alerts only; revert only after two smoke failures', () => {
  it('wait-prod failure => alertOnly, never openRevert', () => {
    const d = decideSmokeFailureActions({
      waitProdOutcome: 'failure',
      smokeOutcome: '',
      smokeRetryOutcome: '',
      entriesOutcome: 'success',
    })
    assert.equal(d.openRevert, false)
    assert.equal(d.alertOnly, true)
    assert.match(d.reason, /ci-alert only|no revert/i)
  })

  it('two smoke failures after successful wait => openRevert', () => {
    const d = decideSmokeFailureActions({
      waitProdOutcome: 'success',
      smokeOutcome: 'failure',
      smokeRetryOutcome: 'failure',
      entriesOutcome: 'success',
    })
    assert.equal(d.openRevert, true)
    assert.equal(d.alertOnly, false)
    assert.match(d.reason, /both failed/i)
  })

  it('smoke success after wait => success, no revert', () => {
    const d = decideSmokeFailureActions({
      waitProdOutcome: 'success',
      smokeOutcome: 'success',
      smokeRetryOutcome: 'skipped',
      entriesOutcome: 'success',
    })
    assert.equal(d.success, true)
    assert.equal(d.openRevert, false)
    assert.equal(d.alertOnly, false)
  })

  it('first smoke fail + retry success => success, no revert', () => {
    const d = decideSmokeFailureActions({
      waitProdOutcome: 'success',
      smokeOutcome: 'failure',
      smokeRetryOutcome: 'success',
      entriesOutcome: 'success',
    })
    assert.equal(d.success, true)
    assert.equal(d.openRevert, false)
  })
})
