/**
 * Pure policy helpers for publish-smoke (N2: no false reverts).
 *
 * - Production is ready when deploy SHA equals the merge SHA or is a
 *   descendant of it (GitHub compare status ahead | identical).
 * - Wait-prod timeout → ci-alert only (never revert).
 * - Revert only after two real smoke failures on a deploy that includes the merge.
 */

/** @typedef {'identical' | 'ahead' | 'behind' | 'diverged' | string} CompareStatus */

/**
 * Whether production's commit includes the merge commit.
 * Uses GitHub compare MERGE_SHA...prodSha (base...head).
 * @param {CompareStatus | null | undefined} compareStatus
 * @returns {boolean} true when prod includes the merge commit
 */
export function isProdShaAcceptable(compareStatus) {
  const s = String(compareStatus || '')
  return s === 'identical' || s === 'ahead'
}

/**
 * Decide post-smoke actions from step outcomes.
 * @param {{
 *   waitProdOutcome: string,
 *   smokeOutcome?: string,
 *   smokeRetryOutcome?: string,
 *   entriesOutcome?: string,
 * }} input
 * @returns {{
 *   openRevert: boolean,
 *   alertOnly: boolean,
 *   success: boolean,
 *   reason: string,
 * }} smoke failure action decision
 */
export function decideSmokeFailureActions(input) {
  const entriesOk = (input.entriesOutcome || 'success') === 'success'
  const waitOk = input.waitProdOutcome === 'success'
  const smokeFailed = input.smokeOutcome === 'failure'
  const retryFailed = input.smokeRetryOutcome === 'failure'
  // smoke-retry is skipped when first smoke succeeds; treat missing as not-failed.
  const smokeRan = input.smokeOutcome === 'success' || input.smokeOutcome === 'failure'
  const retryRan = input.smokeRetryOutcome === 'success' || input.smokeRetryOutcome === 'failure'

  if (!entriesOk) {
    return {
      openRevert: false,
      alertOnly: false,
      success: false,
      reason: 'entries step did not succeed; no revert or alert from smoke policy',
    }
  }

  if (!waitOk) {
    return {
      openRevert: false,
      alertOnly: true,
      success: false,
      reason: 'wait-prod timed out or failed; ci-alert only (no revert)',
    }
  }

  if (smokeRan && smokeFailed && retryRan && retryFailed) {
    return {
      openRevert: true,
      alertOnly: false,
      success: false,
      reason: 'smoke and smoke-retry both failed on a deploy that includes the merge',
    }
  }

  if (input.smokeOutcome === 'success' || input.smokeRetryOutcome === 'success') {
    return {
      openRevert: false,
      alertOnly: false,
      success: true,
      reason: 'smoke passed',
    }
  }

  return {
    openRevert: false,
    alertOnly: false,
    success: false,
    reason: 'incomplete smoke outcomes; no revert',
  }
}

/**
 * Accept meta SHA when it equals mergeSha or compare(mergeSha...meta) is ahead/identical.
 * @param {string} mergeSha
 * @param {string} metaSha
 * @param {CompareStatus | null | undefined} compareStatus when meta !== merge
 */
export function isDeployMetaAcceptable(mergeSha, metaSha, compareStatus) {
  const want = String(mergeSha || '')
  const got = String(metaSha || '')
  if (!want || !got)
    return { ok: false, reason: 'missing merge or meta SHA' }
  if (want === got)
    return { ok: true, reason: 'exact match' }
  if (isProdShaAcceptable(compareStatus))
    return { ok: true, reason: `meta ${got} is ${compareStatus} of merge ${want}` }
  return {
    ok: false,
    reason: `meta ${got} does not include merge ${want} (compare=${compareStatus || 'missing'})`,
  }
}
