/**
 * Unit checks for publish QA helpers (oEmbed, preview URL trust, banned HTML).
 * Run: node --test scripts/publish-qa-checks.test.mjs
 */
import assert from 'node:assert/strict'
// eslint-disable-next-line test/no-import-node-test -- intentional: content-check runs node --test
import { describe, it } from 'node:test'
import {
  checkYoutubeOembed,
  findBannedIdsInHtml,
  isAllowedPreviewUrl,
  isTrustedNetlifyPreviewStatus,
  validatePodcastUrlForQa,
} from './publish-qa-checks.mjs'

describe('regression: wrong video id fails oEmbed (qa-4 / M1 companion)', () => {
  it('rejects oEmbed when mocked fetch returns 404', async () => {
    const result = await checkYoutubeOembed('dQw4w9WgXcQ', async () => ({ status: 404 }))
    assert.equal(result.ok, false)
    assert.equal(result.status, 404)
  })

  it('rejects oEmbed when mocked fetch returns 401', async () => {
    const result = await checkYoutubeOembed('aaaaaaaaaaa', async () => ({ status: 401 }))
    assert.equal(result.ok, false)
    assert.equal(result.status, 401)
  })

  it('accepts oEmbed when mocked fetch returns 200', async () => {
    const result = await checkYoutubeOembed('cNdGFqDz2kI', async () => ({ status: 200 }))
    assert.equal(result.ok, true)
    assert.equal(result.status, 200)
  })
})

describe('regression: preview URL + Netlify bot trust (M4)', () => {
  it('allows only deploy-preview-N--debbiecodes.netlify.app URLs', () => {
    assert.equal(
      isAllowedPreviewUrl('https://deploy-preview-751--debbiecodes.netlify.app'),
      true,
    )
    assert.equal(
      isAllowedPreviewUrl('https://deploy-preview-751--debbiecodes.netlify.app/'),
      true,
    )
    assert.equal(
      isAllowedPreviewUrl('https://evil.example/deploy-preview-751'),
      false,
    )
    assert.equal(
      isAllowedPreviewUrl('http://deploy-preview-751--debbiecodes.netlify.app'),
      false,
    )
  })

  it('requires netlify[bot] creator and success state', () => {
    assert.equal(isTrustedNetlifyPreviewStatus({
      state: 'success',
      target_url: 'https://deploy-preview-751--debbiecodes.netlify.app',
      creator: { login: 'netlify[bot]' },
    }), true)
    assert.equal(isTrustedNetlifyPreviewStatus({
      state: 'success',
      target_url: 'https://deploy-preview-751--debbiecodes.netlify.app',
      creator: { login: 'attacker' },
    }), false)
    assert.equal(isTrustedNetlifyPreviewStatus({
      state: 'pending',
      target_url: 'https://deploy-preview-751--debbiecodes.netlify.app',
      creator: { login: 'netlify[bot]' },
    }), false)
  })
})

describe('regression: banned ids absent from HTML (qa-4)', () => {
  it('finds banned ids in rendered HTML', () => {
    assert.deepEqual(findBannedIdsInHtml('<div data-id="A8Gu-ayw6dM"></div>'), ['A8Gu-ayw6dM'])
    assert.deepEqual(findBannedIdsInHtml('<div>ok</div>'), [])
  })
})

describe('regression M-e: bot-block host path patterns', () => {
  it('accepts known episode paths and rejects wrong paths', () => {
    assert.equal(
      validatePodcastUrlForQa('https://open.spotify.com/episode/35ofJFdyBhDlZQDE91iaq9').ok,
      true,
    )
    assert.equal(
      validatePodcastUrlForQa('https://open.spotify.com/show/only').ok,
      false,
    )
    assert.equal(
      validatePodcastUrlForQa('https://www.youtube.com/watch?v=j2n58sSZheo').ok,
      true,
    )
    assert.equal(
      validatePodcastUrlForQa('https://www.youtube.com/watch').ok,
      false,
    )
  })
})
