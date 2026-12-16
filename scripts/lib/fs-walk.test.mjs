/**
 * Unit checks for shared walk helper.
 * Run: node --test scripts/lib/fs-walk.test.mjs
 */
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
// eslint-disable-next-line test/no-import-node-test -- intentional: content-check runs node --test
import { after, describe, it } from 'node:test'
import { walk } from './fs-walk.mjs'

const root = mkdtempSync(join(tmpdir(), 'fs-walk-'))

after(() => {
  rmSync(root, { recursive: true, force: true })
})

describe('walk', () => {
  it('lists nested files in readdir order without sorting', () => {
    mkdirSync(join(root, 'a', 'b'), { recursive: true })
    writeFileSync(join(root, 'a', 'one.txt'), '1')
    writeFileSync(join(root, 'a', 'b', 'two.txt'), '2')
    writeFileSync(join(root, 'top.txt'), 't')

    const files = walk(root)
    assert.ok(files.includes(join(root, 'a', 'one.txt')))
    assert.ok(files.includes(join(root, 'a', 'b', 'two.txt')))
    assert.ok(files.includes(join(root, 'top.txt')))
    assert.equal(files.length, 3)
  })

  it('throws when the directory is missing and missingOk is false', () => {
    assert.throws(() => walk(join(root, 'does-not-exist')), /ENOENT/)
  })

  it('returns [] when the directory is missing and missingOk is true', () => {
    assert.deepEqual(walk(join(root, 'does-not-exist'), { missingOk: true }), [])
  })
})
