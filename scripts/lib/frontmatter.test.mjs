/**
 * Unit checks for shared content frontmatter parser.
 * Run: node --test scripts/lib/frontmatter.test.mjs
 */
import assert from 'node:assert/strict'
// eslint-disable-next-line test/no-import-node-test -- intentional: content-check runs node --test
import { describe, it } from 'node:test'
import { parseFrontmatter } from './frontmatter.mjs'

describe('parseFrontmatter', () => {
  it('returns {} when frontmatter is missing', () => {
    assert.deepEqual(parseFrontmatter('# no fm\n'), {})
  })

  it('parses scalars, booleans, numbers, and inline lists', () => {
    const fm = parseFrontmatter(`---
title: Hello
published: true
count: 3
tags: [nuxt, "play wright"]
---
body
`)
    assert.equal(fm.title, 'Hello')
    assert.equal(fm.published, true)
    assert.equal(fm.count, 3)
    assert.deepEqual(fm.tags, ['nuxt', 'play wright'])
  })

  it('parses chapter blocks', () => {
    const fm = parseFrontmatter(`---
title: Talk
chapters:
  - time: 12
    title: Intro
  - time: 90
    title: "Deep dive"
---
`)
    assert.deepEqual(fm.chapters, [
      { time: 12, title: 'Intro' },
      { time: 90, title: 'Deep dive' },
    ])
  })

  it('decodes double-quoted escapes', () => {
    const fm = parseFrontmatter(`---
title: "line\\nbreak"
---
`)
    assert.equal(fm.title, 'line\nbreak')
  })
})
