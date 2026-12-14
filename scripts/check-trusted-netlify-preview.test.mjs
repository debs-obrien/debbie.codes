/**
 * Regression: Resolve Netlify deploy preview trust check must not rely on
 * indented workflow heredocs (bash never finds the end marker).
 *
 * Run: node --test scripts/check-trusted-netlify-preview.test.mjs
 */
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
// eslint-disable-next-line test/no-import-node-test -- intentional
import { describe, it } from 'node:test'

const ROOT = join(import.meta.dirname, '..')
const SCRIPT = join(ROOT, 'scripts/check-trusted-netlify-preview.mjs')

const trustedStatus = {
  state: 'success',
  target_url: 'https://deploy-preview-751--debbiecodes.netlify.app',
  creator: { login: 'netlify[bot]' },
}

describe('check-trusted-netlify-preview.mjs (resolve preview trust)', () => {
  it('prints yes for a trusted netlify[bot] deploy-preview status', () => {
    const r = spawnSync(process.execPath, [SCRIPT], {
      encoding: 'utf8',
      env: { ...process.env, STATUS_JSON: JSON.stringify(trustedStatus) },
    })
    assert.equal(r.status, 0, r.stderr)
    assert.equal(r.stdout, 'yes')
  })

  it('prints no for an untrusted creator', () => {
    const r = spawnSync(process.execPath, [SCRIPT], {
      encoding: 'utf8',
      env: {
        ...process.env,
        STATUS_JSON: JSON.stringify({
          ...trustedStatus,
          creator: { login: 'attacker' },
        }),
      },
    })
    assert.equal(r.status, 0, r.stderr)
    assert.equal(r.stdout, 'no')
  })
})

describe('regression: indented NODE heredoc fails under bash (class of bug)', () => {
  it('fails closed when the heredoc terminator is indented (pre-fix pattern)', () => {
    // Mirrors the broken workflow pattern: terminator indented deeper than
    // the script body so bash never matches <<'NODE'.
    const broken = [
      'set -euo pipefail',
      'TRUSTED=$(node --input-type=module <<\'NODE\'',
      'process.stdout.write(\'yes\')',
      '                NODE',
      ')',
      'echo "trusted=$TRUSTED"',
    ].join('\n')
    const r = spawnSync('bash', ['-c', broken], { encoding: 'utf8' })
    assert.notEqual(r.status, 0, 'indented NODE heredoc must fail under bash')
    assert.match(
      `${r.stderr}\n${r.stdout}`,
      /here-document|delimited by end-of-file|unexpected EOF/i,
    )
  })

  it('passes when trust is evaluated via the script file (post-fix)', () => {
    const r = spawnSync('bash', ['-c', [
      'set -euo pipefail',
      `TRUSTED=$(${process.execPath} ${JSON.stringify(SCRIPT)})`,
      'test "$TRUSTED" = "yes"',
      'echo ok',
    ].join('\n')], {
      encoding: 'utf8',
      env: { ...process.env, STATUS_JSON: JSON.stringify(trustedStatus) },
    })
    assert.equal(r.status, 0, r.stderr)
    assert.match(r.stdout, /^ok$/m)
  })
})

describe('publish workflows call the script (no indented NODE heredoc)', () => {
  const files = [
    '.github/workflows/publish-check.yml',
    '.github/workflows/publish-merge.yml',
  ]

  for (const rel of files) {
    it(`${rel} resolve step uses check-trusted-netlify-preview.mjs`, () => {
      const text = readFileSync(join(ROOT, rel), 'utf8')
      assert.match(
        text,
        /check-trusted-netlify-preview\.mjs/,
        `${rel} must call the trust script`,
      )
      // The resolve block must not keep the broken inline heredoc pattern.
      assert.doesNotMatch(
        text,
        /TRUSTED=\$\(STATUS_JSON="\$STATUS_JSON" node --input-type=module <<'NODE'/,
      )
    })
  }
})
