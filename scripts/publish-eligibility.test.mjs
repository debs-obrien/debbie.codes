/**
 * Unit checks for publish auto-merge eligibility.
 * Run: node --test scripts/publish-eligibility.test.mjs
 */
import assert from 'node:assert/strict'
// eslint-disable-next-line test/no-import-node-test -- intentional: content-check runs node --test
import { describe, it } from 'node:test'
import {
  BANNED_YOUTUBE_IDS,
  evaluateEligibility,
  findBannedYouTubeIds,
  isAllowedPath,
  parseFrontmatter,
} from './publish-eligibility.mjs'

describe('isAllowedPath', () => {
  it('allows video and podcast markdown under content/', () => {
    assert.equal(isAllowedPath('content/videos/new-talk.md'), true)
    assert.equal(isAllowedPath('content/podcasts/guest-show.md'), true)
  })

  it('allows thumbnail images under known public image dirs', () => {
    assert.equal(
      isAllowedPath('public/images/content/podcasts/cover.webp'),
      true,
    )
    assert.equal(
      isAllowedPath('public/images/podcasts/coffee-with-debbie-cover-600.webp'),
      true,
    )
    assert.equal(
      isAllowedPath('public/images/content/videos/poster.jpg'),
      true,
    )
  })

  it('rejects blog posts and other paths', () => {
    assert.equal(isAllowedPath('content/blog/my-post.md'), false)
    assert.equal(isAllowedPath('content/courses/foo.md'), false)
    assert.equal(isAllowedPath('.github/workflows/publish-auto-merge.yml'), false)
    assert.equal(isAllowedPath('public/images/blog/covers/x.webp'), false)
    assert.equal(isAllowedPath('content/videos/note.txt'), false)
  })
})

describe('banned YouTube IDs', () => {
  it('lists the two hard-banned IDs', () => {
    assert.deepEqual([...BANNED_YOUTUBE_IDS].sort(), [
      'A8Gu-ayw6dM',
      'yi8b55MLLlg',
    ].sort())
  })

  it('findBannedYouTubeIds detects either banned id', () => {
    assert.deepEqual(findBannedYouTubeIds('video: A8Gu-ayw6dM'), ['A8Gu-ayw6dM'])
    assert.deepEqual(findBannedYouTubeIds('watch?v=yi8b55MLLlg'), ['yi8b55MLLlg'])
    assert.deepEqual(findBannedYouTubeIds('video: cNdGFqDz2kI'), [])
  })
})

describe('evaluateEligibility', () => {
  const videoMd = `---
title: "Grok Bot Now Wakes Up the Moment an Event Happens"
date: 2026-12-11
description: "Event triggers"
video: cNdGFqDz2kI
tags: [ai, grok-bot]
host: Debbie O'Brien
image: https://img.youtube.com/vi/cNdGFqDz2kI/sddefault.jpg
---
`

  it('marks a same-repo video-only PR eligible', () => {
    const result = evaluateEligibility({
      sameRepo: true,
      files: [
        { filename: 'content/videos/grok-bot-now-wakes-up-the-moment-an-event-happens.md', status: 'added' },
      ],
      fileContents: {
        'content/videos/grok-bot-now-wakes-up-the-moment-an-event-happens.md': videoMd,
      },
    })
    assert.equal(result.eligible, true)
    assert.match(result.reason, /Eligible/)
    assert.equal(result.entries.length, 1)
    assert.equal(result.entries[0].videoId, 'cNdGFqDz2kI')
    assert.equal(result.entries[0].kind, 'video')
  })

  it('allows podcast markdown plus a thumbnail image', () => {
    const podcastMd = `---
title: Testing Web Apps using Playwright
date: 2022-10-13
description: A chat
url: https://open.spotify.com/episode/35ofJFdyBhDlZQDE91iaq9
image: /images/content/podcasts/dotnet-rocks_ui02cg--c_thumb-w_800.webp
tags: [playwright, testing]
host: .NET Rocks
---
`
    const result = evaluateEligibility({
      sameRepo: true,
      files: [
        { filename: 'content/podcasts/dotnet-rocks-playwright.md', status: 'added' },
        {
          filename: 'public/images/content/podcasts/dotnet-rocks_ui02cg--c_thumb-w_800.webp',
          status: 'added',
        },
      ],
      fileContents: {
        'content/podcasts/dotnet-rocks-playwright.md': podcastMd,
      },
    })
    assert.equal(result.eligible, true)
    assert.equal(result.entries[0].kind, 'podcast')
    assert.equal(result.entries[0].url.includes('spotify'), true)
  })

  it('rejects fork PRs without failing the concept of eligibility', () => {
    const result = evaluateEligibility({
      sameRepo: false,
      files: [
        { filename: 'content/videos/ok.md', status: 'added' },
      ],
      fileContents: { 'content/videos/ok.md': videoMd },
    })
    assert.equal(result.eligible, false)
    assert.match(result.reason, /Fork/)
  })

  it('rejects blog posts', () => {
    const result = evaluateEligibility({
      sameRepo: true,
      files: [
        { filename: 'content/blog/new-post.md', status: 'added' },
      ],
      fileContents: {},
    })
    assert.equal(result.eligible, false)
    assert.match(result.reason, /Blog posts are never eligible/)
  })

  it('rejects mixed PRs that touch non-allowlisted files', () => {
    const result = evaluateEligibility({
      sameRepo: true,
      files: [
        { filename: 'content/videos/ok.md', status: 'added' },
        { filename: 'package.json', status: 'modified' },
      ],
      fileContents: { 'content/videos/ok.md': videoMd },
    })
    assert.equal(result.eligible, false)
    assert.match(result.reason, /allowlist|Waits for Debbie/)
  })

  it('rejects deletions and renames', () => {
    const deleted = evaluateEligibility({
      sameRepo: true,
      files: [
        { filename: 'content/videos/old.md', status: 'removed' },
      ],
    })
    assert.equal(deleted.eligible, false)

    const renamed = evaluateEligibility({
      sameRepo: true,
      files: [
        {
          filename: 'content/videos/new-name.md',
          status: 'renamed',
          previous_filename: 'content/videos/old-name.md',
        },
      ],
    })
    assert.equal(renamed.eligible, false)
  })

  it('hard-rejects banned YouTube IDs', () => {
    const bannedBody = videoMd.replace('cNdGFqDz2kI', 'A8Gu-ayw6dM')
    const result = evaluateEligibility({
      sameRepo: true,
      files: [
        { filename: 'content/videos/banned.md', status: 'added' },
      ],
      fileContents: { 'content/videos/banned.md': bannedBody },
    })
    assert.equal(result.eligible, false)
    assert.deepEqual(result.bannedIds, ['A8Gu-ayw6dM'])
    assert.match(result.reason, /banned YouTube/)
  })

  it('rejects workflow-only PRs (this publish loop PR shape)', () => {
    const result = evaluateEligibility({
      sameRepo: true,
      files: [
        { filename: '.github/workflows/publish-auto-merge.yml', status: 'added' },
        { filename: 'scripts/publish-eligibility.mjs', status: 'added' },
      ],
    })
    assert.equal(result.eligible, false)
    assert.match(result.reason, /Waits for Debbie/)
  })
})

describe('parseFrontmatter', () => {
  it('reads quoted title and video id', () => {
    const fm = parseFrontmatter(`---
title: "Hello World"
video: abc123XYZ_
---
body
`)
    assert.equal(fm.title, 'Hello World')
    assert.equal(fm.video, 'abc123XYZ_')
  })

  it('ignores nested chapter titles so the root title wins', () => {
    const fm = parseFrontmatter(`---
title: "Order Food Directly From Your AI Agent"
video: DG1HUFsekyc
chapters:
  - time: 308
    title: "Cart & checkout right from the chat"
---
`)
    assert.equal(fm.title, 'Order Food Directly From Your AI Agent')
    assert.equal(fm.video, 'DG1HUFsekyc')
  })

  it('decodes YAML unicode escapes in quoted titles', () => {
    const fm = parseFrontmatter(`---
title: "Order Food Directly From Your AI Agent \\U0001F37D\\uFE0F Goose"
video: DG1HUFsekyc
---
`)
    assert.equal(fm.title, 'Order Food Directly From Your AI Agent \u{1F37D}\uFE0F Goose')
  })
})
