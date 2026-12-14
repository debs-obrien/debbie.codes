/**
 * Unit checks for publish auto-merge eligibility.
 * Run: node --test scripts/publish-eligibility.test.mjs
 */
import assert from 'node:assert/strict'
import { Buffer } from 'node:buffer'
// eslint-disable-next-line test/no-import-node-test -- intentional: content-check runs node --test
import { describe, it } from 'node:test'
import {
  BANNED_YOUTUBE_IDS,
  CONTENT_PATH_RE,
  evaluateEligibility,
  findBannedYouTubeIds,
  IMAGE_PATH_RE,
  isAllowedBodyLinkTarget,
  isAllowedPath,
  MAX_CHANGED_FILES,
  parseFrontmatter,
  parseGitDiffRaw,
  validateHttpsAllowlistedUrl,
  validateImageMagicBytes,
  validateMarkdownBody,
  VIDEO_ID_RE,
} from './publish-eligibility.mjs'

const AUTHOR = 'debs-obrien'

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

/** @param {Partial<Parameters<typeof evaluateEligibility>[0]>} overrides */
function baseInput(overrides = {}) {
  return {
    sameRepo: true,
    authorLogin: AUTHOR,
    headBranch: 'content/new-video',
    files: [
      { filename: 'content/videos/grok-bot-now-wakes-up.md', status: 'added' },
    ],
    fileContents: {
      'content/videos/grok-bot-now-wakes-up.md': videoMd,
    },
    changedFiles: 1,
    ...overrides,
  }
}

describe('isAllowedPath', () => {
  it('allows flat video and podcast markdown', () => {
    assert.equal(isAllowedPath('content/videos/new-talk.md'), true)
    assert.equal(isAllowedPath('content/podcasts/guest-show.md'), true)
    assert.equal(CONTENT_PATH_RE.test('content/videos/new-talk.md'), true)
  })

  it('rejects nested content paths', () => {
    assert.equal(isAllowedPath('content/podcasts/sub/deep.md'), false)
    assert.equal(isAllowedPath('content/videos/.github/workflows/x.md'), false)
  })

  it('allows flat thumbnail images and rejects svg / nested', () => {
    assert.equal(
      isAllowedPath('public/images/content/podcasts/cover.webp'),
      true,
    )
    assert.equal(
      isAllowedPath('public/images/podcasts/coffee-with-debbie-cover-600.webp'),
      true,
    )
    assert.equal(isAllowedPath('public/images/podcasts/cover.svg'), false)
    assert.equal(isAllowedPath('public/images/podcasts/nested/cover.webp'), false)
    assert.equal(IMAGE_PATH_RE.test('public/images/videos/poster.jpg'), true)
  })

  it('rejects blog posts and other paths', () => {
    assert.equal(isAllowedPath('content/blog/my-post.md'), false)
    assert.equal(isAllowedPath('.github/workflows/publish-check.yml'), false)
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

describe('parseFrontmatter (yaml package)', () => {
  it('reads quoted title and video id', () => {
    const fm = parseFrontmatter(`---
title: "Hello World"
video: abc123XYZ_1
tags: [a]
---
body
`)
    assert.equal(fm.ok, true)
    assert.equal(fm.data.title, 'Hello World')
    assert.equal(fm.data.video, 'abc123XYZ_1')
  })

  it('keeps nested chapters without clobbering title', () => {
    const fm = parseFrontmatter(`---
title: "Order Food Directly From Your AI Agent"
video: DG1HUFsekyc
tags: [ai]
chapters:
  - time: 308
    title: "Cart & checkout right from the chat"
---
`)
    assert.equal(fm.ok, true)
    assert.equal(fm.data.title, 'Order Food Directly From Your AI Agent')
    assert.equal(fm.data.video, 'DG1HUFsekyc')
    assert.equal(Array.isArray(fm.data.chapters), true)
  })

  it('decodes YAML \\u and \\x escapes (banned-id bypass fixtures)', () => {
    const hex = parseFrontmatter(`---
title: "Hex"
date: "2026-01-01"
description: "d"
video: "A8Gu\\x2Dayw6dM"
tags: [t]
image: https://img.youtube.com/vi/cNdGFqDz2kI/sddefault.jpg
---
`)
    assert.equal(hex.ok, true)
    assert.equal(hex.data.video, 'A8Gu-ayw6dM')

    const uni = parseFrontmatter(`---
title: "Uni"
date: "2026-01-01"
description: "d"
video: "yi8b55MLLl\\u0067"
tags: [t]
image: https://img.youtube.com/vi/cNdGFqDz2kI/sddefault.jpg
---
`)
    assert.equal(uni.ok, true)
    assert.equal(uni.data.video, 'yi8b55MLLlg')
  })
})

describe('validateHttpsAllowlistedUrl', () => {
  it('accepts https spotify and rejects javascript:/http:', () => {
    assert.equal(
      validateHttpsAllowlistedUrl('https://open.spotify.com/episode/x').ok,
      true,
    )
    assert.equal(
      validateHttpsAllowlistedUrl('javascript:alert(1)').ok,
      false,
    )
    assert.equal(
      validateHttpsAllowlistedUrl('data:text/html,hi').ok,
      false,
    )
    assert.equal(
      validateHttpsAllowlistedUrl('http://open.spotify.com/episode/x').ok,
      false,
    )
    assert.equal(
      validateHttpsAllowlistedUrl('https://evil.example/episode/x').ok,
      false,
    )
  })

  it('regression M-b: rejects podcast URLs with username, password, or port', () => {
    assert.equal(
      validateHttpsAllowlistedUrl('https://user:pass@open.spotify.com/episode/x').ok,
      false,
    )
    assert.equal(
      validateHttpsAllowlistedUrl('https://open.spotify.com:8443/episode/x').ok,
      false,
    )
  })
})

describe('validateMarkdownBody / magic bytes / duplicates', () => {
  it('regression M-c: rejects raw HTML and javascript: in body', () => {
    assert.equal(validateMarkdownBody('hello').ok, true)
    assert.equal(validateMarkdownBody('see [x](https://example.com)').ok, true)
    assert.equal(validateMarkdownBody('see [docs](/blog/hello)').ok, true)
    assert.equal(validateMarkdownBody('x <script>').ok, false)
    assert.equal(validateMarkdownBody('go javascript:alert(1)').ok, false)
  })

  it('body links: only https:// or site-relative /; reject data/vbscript/encoded', () => {
    assert.equal(isAllowedBodyLinkTarget('https://example.com/a'), true)
    assert.equal(isAllowedBodyLinkTarget('/relative/path'), true)
    assert.equal(isAllowedBodyLinkTarget('//evil.example/x'), false)
    assert.equal(isAllowedBodyLinkTarget('/\\evil.com'), false)
    assert.equal(isAllowedBodyLinkTarget('http://example.com'), false)
    assert.equal(isAllowedBodyLinkTarget('data:text/html,hi'), false)
    assert.equal(validateMarkdownBody('see [x](data:text/html,hi)').ok, false)
    assert.equal(validateMarkdownBody('see [x](vbscript:msgbox(1))').ok, false)
    assert.equal(validateMarkdownBody('see [x](http://example.com)').ok, false)
    assert.equal(validateMarkdownBody('see [x](/\\evil.com)').ok, false)
    assert.equal(validateMarkdownBody('go javascript%3Aalert(1)').ok, false)
    assert.equal(validateMarkdownBody('go %6Aavascript:alert(1)').ok, false)
    assert.equal(validateMarkdownBody('go &#106;avascript:alert(1)').ok, false)
    assert.equal(validateMarkdownBody('go data%3Atext/html,hi').ok, false)
    assert.equal(validateMarkdownBody('[x]: https://example.com/ok\n\nsee [x]').ok, true)
    assert.equal(validateMarkdownBody('[x]: data:text/html,hi\n\nsee [x]').ok, false)
    assert.equal(validateMarkdownBody('[x]: /\\evil.com\n\nsee [x]').ok, false)
  })

  it('regression M-e: magic-byte check matches png/jpeg/webp', () => {
    const png = Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 0, 0, 0, 0])
    assert.equal(validateImageMagicBytes(png, 'x.png').ok, true)
    const jpeg = Buffer.from([0xFF, 0xD8, 0xFF, 0xE0, 0, 0, 0, 0, 0, 0, 0, 0])
    assert.equal(validateImageMagicBytes(jpeg, 'x.jpg').ok, true)
    const webp = Buffer.alloc(12)
    webp.write('RIFF', 0)
    webp.write('WEBP', 8)
    assert.equal(validateImageMagicBytes(webp, 'x.webp').ok, true)
    assert.equal(validateImageMagicBytes(jpeg, 'x.png').ok, false)
  })
})

describe('VIDEO_ID_RE', () => {
  it('requires exactly 11 [A-Za-z0-9_-] chars', () => {
    assert.equal(VIDEO_ID_RE.test('cNdGFqDz2kI'), true)
    assert.equal(VIDEO_ID_RE.test('"><script>'), false)
    assert.equal(VIDEO_ID_RE.test('short'), false)
    assert.equal(VIDEO_ID_RE.test('toolongvideoid1'), false)
  })
})

describe('parseGitDiffRaw', () => {
  it('parses added regular files', () => {
    const raw = [
      ':000000 100644 0000000 abcdef0 A',
      'content/videos/new.md',
      '',
    ].join('\0')
    const rows = parseGitDiffRaw(raw)
    assert.equal(rows.length, 1)
    assert.equal(rows[0].status, 'A')
    assert.equal(rows[0].newMode, '100644')
    assert.equal(rows[0].path, 'content/videos/new.md')
  })
})

describe('evaluateEligibility', () => {
  it('marks a same-repo pure-add video PR eligible', () => {
    const result = evaluateEligibility(baseInput())
    assert.equal(result.eligible, true)
    assert.match(result.reason, /Eligible/)
    assert.equal(result.entries.length, 1)
    assert.equal(result.entries[0].videoId, 'cNdGFqDz2kI')
  })

  it('rejects title with control characters (workflow-command inject shape)', () => {
    const path = 'content/videos/grok-bot-now-wakes-up.md'
    const badTitle = 'Nice\n::warning::X'
    const md = `---
title: ${JSON.stringify(badTitle)}
date: 2026-12-11
description: "Event triggers"
video: cNdGFqDz2kI
tags: [ai, grok-bot]
host: Debbie O'Brien
image: https://img.youtube.com/vi/cNdGFqDz2kI/sddefault.jpg
---
`
    const result = evaluateEligibility(baseInput({
      fileContents: { [path]: md },
      fileSizes: { [path]: Buffer.byteLength(md) },
      treeModes: { [path]: '100644' },
      strictMeta: true,
    }))
    assert.equal(result.eligible, false)
    assert.match(result.reason, /title must not contain control characters|Schema\/validation failed/)
  })

  it('allows podcast markdown plus a flat thumbnail image', () => {
    const result = evaluateEligibility(baseInput({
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
      changedFiles: 2,
    }))
    assert.equal(result.eligible, true)
    assert.equal(result.entries[0].kind, 'podcast')
  })

  it('regression: edit to existing content entry is ineligible', () => {
    const result = evaluateEligibility(baseInput({
      files: [
        { filename: 'content/videos/grok-bot-now-wakes-up.md', status: 'modified' },
      ],
    }))
    assert.equal(result.eligible, false)
    assert.match(result.reason, /edits wait for Debbie|Only newly added/i)
  })

  it('rejects changed (mode-change) status', () => {
    const result = evaluateEligibility(baseInput({
      files: [
        { filename: 'content/videos/grok-bot-now-wakes-up.md', status: 'changed' },
      ],
    }))
    assert.equal(result.eligible, false)
  })

  it('rejects fork PRs', () => {
    const result = evaluateEligibility(baseInput({ sameRepo: false }))
    assert.equal(result.eligible, false)
    assert.match(result.reason, /Fork/)
  })

  it('rejects blog posts', () => {
    const result = evaluateEligibility(baseInput({
      files: [{ filename: 'content/blog/new-post.md', status: 'added' }],
      fileContents: {},
      changedFiles: 1,
    }))
    assert.equal(result.eligible, false)
    assert.match(result.reason, /Blog posts are never eligible/)
  })

  it('rejects mixed PRs that touch non-allowlisted files', () => {
    const result = evaluateEligibility(baseInput({
      files: [
        { filename: 'content/videos/grok-bot-now-wakes-up.md', status: 'added' },
        { filename: 'package.json', status: 'added' },
      ],
      changedFiles: 2,
    }))
    assert.equal(result.eligible, false)
  })

  it('rejects deletions and renames', () => {
    assert.equal(evaluateEligibility(baseInput({
      files: [{ filename: 'content/videos/old.md', status: 'removed' }],
      fileContents: {},
      changedFiles: 1,
    })).eligible, false)

    assert.equal(evaluateEligibility(baseInput({
      files: [{
        filename: 'content/videos/new-name.md',
        status: 'renamed',
        previous_filename: 'content/videos/old-name.md',
      }],
      fileContents: {},
      changedFiles: 1,
    })).eligible, false)
  })

  it('hard-rejects banned YouTube IDs in raw text', () => {
    const bannedBody = videoMd.replace('cNdGFqDz2kI', 'A8Gu-ayw6dM')
    const result = evaluateEligibility(baseInput({
      fileContents: { 'content/videos/grok-bot-now-wakes-up.md': bannedBody },
    }))
    assert.equal(result.eligible, false)
    assert.deepEqual(result.bannedIds, ['A8Gu-ayw6dM'])
  })

  it('regression: banned video ID with YAML escaping is still caught', () => {
    const body = `---
title: "Escape"
date: 2026-12-11
description: "d"
video: "A8Gu\\x2Dayw6dM"
tags: [ai]
image: https://img.youtube.com/vi/cNdGFqDz2kI/sddefault.jpg
---
`
    const result = evaluateEligibility(baseInput({
      fileContents: { 'content/videos/grok-bot-now-wakes-up.md': body },
    }))
    assert.equal(result.eligible, false)
    assert.ok(result.bannedIds.includes('A8Gu-ayw6dM') || /banned YouTube|Schema/i.test(result.reason))
  })

  it('hard-rejects banned IDs hidden behind YAML \\u0067 escapes', () => {
    const body = `---
title: "Escape"
date: 2026-12-11
description: "d"
video: "yi8b55MLLl\\u0067"
tags: [ai]
image: https://img.youtube.com/vi/cNdGFqDz2kI/sddefault.jpg
---
`
    const result = evaluateEligibility(baseInput({
      fileContents: { 'content/videos/grok-bot-now-wakes-up.md': body },
    }))
    assert.equal(result.eligible, false)
    assert.ok(
      result.bannedIds.includes('yi8b55MLLlg')
      || /banned YouTube/i.test(result.reason),
    )
  })

  it('regression: podcast URL with javascript: or non-https scheme is rejected', () => {
    for (const bad of [
      'javascript:alert(document.domain)',
      'data:text/html,hi',
      'http://open.spotify.com/episode/35ofJFdyBhDlZQDE91iaq9',
    ]) {
      const body = podcastMd.replace(
        'https://open.spotify.com/episode/35ofJFdyBhDlZQDE91iaq9',
        bad,
      )
      const result = evaluateEligibility(baseInput({
        files: [
          { filename: 'content/podcasts/dotnet-rocks-playwright.md', status: 'added' },
        ],
        fileContents: {
          'content/podcasts/dotnet-rocks-playwright.md': body,
        },
        changedFiles: 1,
      }))
      assert.equal(result.eligible, false, `expected reject for ${bad}`)
      assert.match(result.reason, /javascript|data:|https|url|Schema|host/i)
    }
  })

  it('rejects script-like video ids', () => {
    const body = videoMd.replace('cNdGFqDz2kI', '"><script>x')
    const result = evaluateEligibility(baseInput({
      fileContents: { 'content/videos/grok-bot-now-wakes-up.md': body },
    }))
    assert.equal(result.eligible, false)
  })

  it('regression: SVG thumbnail is rejected', () => {
    const result = evaluateEligibility(baseInput({
      files: [
        { filename: 'content/podcasts/dotnet-rocks-playwright.md', status: 'added' },
        { filename: 'public/images/podcasts/cover.svg', status: 'added' },
      ],
      fileContents: {
        'content/podcasts/dotnet-rocks-playwright.md': podcastMd,
      },
      changedFiles: 2,
    }))
    assert.equal(result.eligible, false)
  })

  it('rejects nested podcast paths', () => {
    const result = evaluateEligibility(baseInput({
      files: [
        { filename: 'content/podcasts/sub/deep.md', status: 'added' },
      ],
      fileContents: {},
      changedFiles: 1,
    }))
    assert.equal(result.eligible, false)
  })

  it('rejects files.length != changed_files and oversize file lists', () => {
    const mismatch = evaluateEligibility(baseInput({ changedFiles: 99 }))
    assert.equal(mismatch.eligible, false)
    assert.match(mismatch.reason, /changed_files/)

    const many = Array.from({ length: MAX_CHANGED_FILES + 1 }, (_, i) => ({
      filename: `content/videos/v${i}.md`,
      status: 'added',
    }))
    const oversized = evaluateEligibility(baseInput({
      files: many,
      fileContents: {},
      changedFiles: many.length,
    }))
    assert.equal(oversized.eligible, false)
    assert.match(oversized.reason, /Too many files/)
  })

  it('regression: symlink or non-100644 mode is ineligible', () => {
    const symlink = evaluateEligibility(baseInput({
      files: [
        {
          filename: 'content/videos/grok-bot-now-wakes-up.md',
          status: 'added',
          new_mode: '120000',
        },
      ],
    }))
    assert.equal(symlink.eligible, false)
    assert.match(symlink.reason, /mode/)

    const tree = evaluateEligibility(baseInput({
      treeModes: { 'content/videos/grok-bot-now-wakes-up.md': '100755' },
    }))
    assert.equal(tree.eligible, false)
  })

  it('rejects authors outside the allowlist and App bot / revert branches', () => {
    assert.equal(evaluateEligibility(baseInput({
      authorLogin: 'random-user',
    })).eligible, false)

    assert.equal(evaluateEligibility(baseInput({
      authorLogin: 'debbie.codes-bot[bot]',
    })).eligible, false)

    assert.equal(evaluateEligibility(baseInput({
      headBranch: 'revert-publish-pr-751-abc1234',
    })).eligible, false)
  })

  it('rejects oversize markdown bodies', () => {
    const big = `${videoMd}${'x'.repeat(25 * 1024)}`
    const result = evaluateEligibility(baseInput({
      fileContents: { 'content/videos/grok-bot-now-wakes-up.md': big },
      fileSizes: { 'content/videos/grok-bot-now-wakes-up.md': big.length },
    }))
    assert.equal(result.eligible, false)
    assert.match(result.reason, /bytes/)
  })

  it('regression: PR that edits the gate (workflow or script files) is ineligible', () => {
    const result = evaluateEligibility(baseInput({
      files: [
        { filename: '.github/workflows/publish-check.yml', status: 'added' },
        { filename: 'scripts/publish-eligibility.mjs', status: 'added' },
      ],
      fileContents: {},
      changedFiles: 2,
    }))
    assert.equal(result.eligible, false)
  })

  it('regression M-d: fails closed when mode or size missing under strictMeta', () => {
    const noMode = evaluateEligibility(baseInput({
      strictMeta: true,
      files: [{ filename: 'content/videos/grok-bot-now-wakes-up.md', status: 'added' }],
      fileSizes: { 'content/videos/grok-bot-now-wakes-up.md': 100 },
    }))
    assert.equal(noMode.eligible, false)
    assert.match(noMode.reason, /missing mode/)

    const noSize = evaluateEligibility(baseInput({
      strictMeta: true,
      files: [{
        filename: 'content/videos/grok-bot-now-wakes-up.md',
        status: 'added',
        new_mode: '100644',
      }],
      fileSizes: {},
    }))
    assert.equal(noSize.eligible, false)
    assert.match(noSize.reason, /missing size/)

    const truncated = evaluateEligibility(baseInput({
      strictMeta: true,
      treeTruncated: true,
      files: [{
        filename: 'content/videos/grok-bot-now-wakes-up.md',
        status: 'added',
        new_mode: '100644',
      }],
      fileSizes: { 'content/videos/grok-bot-now-wakes-up.md': 100 },
    }))
    assert.equal(truncated.eligible, false)
    assert.match(truncated.reason, /truncated/)
  })

  it('regression M-e: rejects duplicate video ids in PR and against existing', () => {
    const dupExisting = evaluateEligibility(baseInput({
      files: [{
        filename: 'content/videos/grok-bot-now-wakes-up.md',
        status: 'added',
        new_mode: '100644',
      }],
      fileSizes: { 'content/videos/grok-bot-now-wakes-up.md': videoMd.length },
      existingVideoIds: ['cNdGFqDz2kI'],
    }))
    assert.equal(dupExisting.eligible, false)
    assert.match(dupExisting.reason, /already exists/)
  })

  it('regression M-c: rejects body with raw HTML', () => {
    const body = `${videoMd}<p>hi</p>\n`
    const result = evaluateEligibility(baseInput({
      files: [{
        filename: 'content/videos/grok-bot-now-wakes-up.md',
        status: 'added',
        new_mode: '100644',
      }],
      fileContents: { 'content/videos/grok-bot-now-wakes-up.md': body },
      fileSizes: { 'content/videos/grok-bot-now-wakes-up.md': body.length },
    }))
    assert.equal(result.eligible, false)
    assert.match(result.reason, /HTML|Schema/i)
  })
})
