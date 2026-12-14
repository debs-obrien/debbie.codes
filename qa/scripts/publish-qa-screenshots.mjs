#!/usr/bin/env node
/**
 * Push validated PNGs to the orphan `qa-screenshots` branch.
 *
 * Never writes to main. Expects images already validated (or validates here).
 * Uses git + GH_TOKEN / GITHUB_TOKEN. Does not print the token.
 *
 * Usage:
 *   node qa/scripts/publish-qa-screenshots.mjs \
 *     --dir /tmp/shots \
 *     --prefix hunt/abc123 \
 *     --repo owner/name
 *
 * Env:
 *   GH_TOKEN or GITHUB_TOKEN - required unless --dry-run
 *   GITHUB_REPOSITORY - fallback for --repo
 *
 * Prints JSON: { ok, sha, branch, files: [{ basename, relPath, rawUrl }] }
 */
import { execFileSync } from 'node:child_process'
import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, join } from 'node:path'
import process from 'node:process'
import { pathToFileURL } from 'node:url'
import {
  buildRawScreenshotUrl,
  sanitizeScreenshotBasename,
  SCREENSHOT_BRANCH,
  validateScreenshotBatch,
} from './qa-screenshots.mjs'

function parseArgs(argv) {
  const out = {
    dir: '',
    prefix: '',
    repo: '',
    branch: SCREENSHOT_BRANCH,
    dryRun: false,
    help: false,
    message: 'chore(qa): add screenshots',
  }
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    if (a === '--help' || a === '-h')
      out.help = true
    else if (a === '--dry-run')
      out.dryRun = true
    else if (a === '--dir')
      out.dir = argv[++i] || ''
    else if (a === '--prefix')
      out.prefix = argv[++i] || ''
    else if (a === '--repo')
      out.repo = argv[++i] || ''
    else if (a === '--branch')
      out.branch = argv[++i] || SCREENSHOT_BRANCH
    else if (a === '--message')
      out.message = argv[++i] || out.message
  }
  return out
}

/** Prefix must be hunt/<id> or fix/pr-<n> with safe segments. */
export function sanitizePrefix(prefix = '') {
  const p = String(prefix || '').replace(/^\/+|\/+$/g, '')
  if (!p)
    return ''
  const parts = p.split('/')
  if (parts.length < 2 || parts.length > 4)
    return ''
  if (parts[0] !== 'hunt' && parts[0] !== 'fix')
    return ''
  for (const part of parts) {
    if (!/^[a-z0-9][a-z0-9._-]{0,64}$/.test(part))
      return ''
    if (part.includes('..'))
      return ''
  }
  return parts.join('/')
}

function ghToken(env = process.env) {
  return String(env.GH_TOKEN || env.GITHUB_TOKEN || '').trim()
}

function runGit(args, opts = {}) {
  return execFileSync('git', args, {
    encoding: 'utf8',
    cwd: opts.cwd,
    env: opts.env || process.env,
    stdio: opts.stdio || ['ignore', 'pipe', 'pipe'],
  }).trim()
}

function isNonFastForwardError(err) {
  const text = `${err && err.stderr ? err.stderr : ''}\n${err && err.message ? err.message : err}`
  return /non-fast-forward|fetch first|rejected.*\[rejected\]|failed to push/i.test(text)
}

/**
 * Publish PNGs from dir under prefix/ on the screenshots branch.
 * @param {{ dir: string, prefix: string, repo: string, branch?: string, dryRun?: boolean, message?: string, token?: string, maxPushAttempts?: number }} opts
 */
export function publishQaScreenshots(opts) {
  const dir = String(opts.dir || '')
  const prefix = sanitizePrefix(opts.prefix)
  const repo = String(opts.repo || '').trim()
  const branch = String(opts.branch || SCREENSHOT_BRANCH).trim() || SCREENSHOT_BRANCH
  const dryRun = Boolean(opts.dryRun)
  const maxPushAttempts = Number(opts.maxPushAttempts) > 0 ? Number(opts.maxPushAttempts) : 5

  if (!dir || !prefix || !repo) {
    return { ok: false, reason: 'missing-args', files: [] }
  }
  if (branch !== SCREENSHOT_BRANCH) {
    return { ok: false, reason: 'branch-not-allowed', files: [] }
  }
  if (!/^[\w.-]+\/[\w.-]+$/.test(repo)) {
    return { ok: false, reason: 'bad-repo', files: [] }
  }

  const batch = validateScreenshotBatch(dir)
  if (!batch.ok) {
    return { ok: false, reason: batch.reason, errors: batch.errors, files: [] }
  }
  if (batch.files.length === 0) {
    return { ok: true, reason: 'nothing-to-publish', sha: '', branch, files: [] }
  }

  const [owner, name] = repo.split('/')
  /** @type {{ basename: string, relPath: string, rawUrl: string, source: string }[]} */
  const planned = []
  for (const full of batch.files) {
    const base = sanitizeScreenshotBasename(basename(full))
    if (!base) {
      return { ok: false, reason: 'unsafe-basename', files: [] }
    }
    const relPath = `${prefix}/${base}`
    planned.push({
      basename: base,
      relPath,
      rawUrl: '',
      source: full,
    })
  }

  if (dryRun) {
    const fakeSha = 'dryrun0000000000000000000000000000000000'
    for (const row of planned) {
      row.rawUrl = buildRawScreenshotUrl({
        owner,
        repo: name,
        sha: fakeSha,
        relPath: row.relPath,
      })
    }
    return {
      ok: true,
      reason: 'dry-run',
      sha: fakeSha,
      branch,
      files: planned.map(({ basename: b, relPath, rawUrl }) => ({ basename: b, relPath, rawUrl })),
    }
  }

  const token = String(opts.token || ghToken()).trim()
  if (!token) {
    return { ok: false, reason: 'missing-token', files: [] }
  }

  // Avoid leaking token via thrown error messages that include the command URL:
  // use insteadOf so git never sees the token in argv that tools might log.
  const gitEnv = {
    ...process.env,
    GIT_TERMINAL_PROMPT: '0',
    // Safe: token only in env consumed by git, not printed by this script.
    GIT_CONFIG_COUNT: '1',
    GIT_CONFIG_KEY_0: `url.https://x-access-token:${token}@github.com/.insteadOf`,
    GIT_CONFIG_VALUE_0: 'https://github.com/',
  }
  const publicRemote = `https://github.com/${repo}.git`

  let lastError = null
  for (let attempt = 1; attempt <= maxPushAttempts; attempt++) {
    const work = mkdtempSync(join(tmpdir(), 'qa-shots-publish-'))
    try {
      let haveBranch = true
      try {
        runGit(['ls-remote', '--exit-code', '--heads', publicRemote, branch], { env: gitEnv })
      }
      catch {
        haveBranch = false
      }

      if (haveBranch) {
        runGit(['clone', '--depth', '1', '--branch', branch, publicRemote, work], { env: gitEnv })
      }
      else {
        runGit(['clone', '--depth', '1', publicRemote, work], { env: gitEnv })
        runGit(['checkout', '--orphan', branch], { cwd: work, env: gitEnv })
        try {
          runGit(['rm', '-rf', '.'], { cwd: work, env: gitEnv })
        }
        catch {
          // empty tree is fine
        }
        runGit(['clean', '-fdx'], { cwd: work, env: gitEnv })
        writeFileSync(join(work, 'README.md'), '# qa-screenshots\n\nOrphan branch for agent-hunt/fix PNG evidence. Do not merge to main.\n', 'utf8')
        runGit(['add', 'README.md'], { cwd: work, env: gitEnv })
        runGit(['-c', 'user.name=github-actions[bot]', '-c', 'user.email=41898282+github-actions[bot]@users.noreply.github.com', 'commit', '-m', 'chore(qa): init qa-screenshots branch'], { cwd: work, env: gitEnv })
      }

      const destDir = join(work, prefix)
      mkdirSync(destDir, { recursive: true })
      for (const row of planned) {
        copyFileSync(row.source, join(work, row.relPath))
      }
      runGit(['add', '--', ...planned.map(r => r.relPath)], { cwd: work, env: gitEnv })
      const status = runGit(['status', '--porcelain'], { cwd: work, env: gitEnv })
      if (!status) {
        const sha = runGit(['rev-parse', 'HEAD'], { cwd: work, env: gitEnv })
        for (const row of planned) {
          row.rawUrl = buildRawScreenshotUrl({
            owner,
            repo: name,
            sha,
            relPath: row.relPath,
          })
        }
        return {
          ok: true,
          reason: 'unchanged',
          sha,
          branch,
          files: planned.map(({ basename: b, relPath, rawUrl }) => ({ basename: b, relPath, rawUrl })),
        }
      }

      runGit([
        '-c',
        'user.name=github-actions[bot]',
        '-c',
        'user.email=41898282+github-actions[bot]@users.noreply.github.com',
        'commit',
        '-m',
        opts.message || 'chore(qa): add screenshots',
      ], { cwd: work, env: gitEnv })
      runGit(['push', publicRemote, `HEAD:refs/heads/${branch}`], { cwd: work, env: gitEnv })
      const sha = runGit(['rev-parse', 'HEAD'], { cwd: work, env: gitEnv })
      for (const row of planned) {
        row.rawUrl = buildRawScreenshotUrl({
          owner,
          repo: name,
          sha,
          relPath: row.relPath,
        })
      }
      return {
        ok: true,
        reason: 'published',
        sha,
        branch,
        files: planned.map(({ basename: b, relPath, rawUrl }) => ({ basename: b, relPath, rawUrl })),
      }
    }
    catch (err) {
      lastError = err
      if (!isNonFastForwardError(err) || attempt >= maxPushAttempts) {
        return {
          ok: false,
          reason: 'push-failed',
          files: [],
          detail: String(err && err.message ? err.message : err).slice(0, 200),
        }
      }
      // Bounded retry: re-clone tip and re-apply files (never force-push).
      execFileSync('sleep', ['1'])
    }
    finally {
      rmSync(work, { recursive: true, force: true })
    }
  }

  return {
    ok: false,
    reason: 'push-failed',
    files: [],
    detail: String(lastError && lastError.message ? lastError.message : lastError).slice(0, 200),
  }
}

function main() {
  const args = parseArgs(process.argv.slice(2))
  if (args.help || !args.dir || !args.prefix) {
    console.error('Usage: node qa/scripts/publish-qa-screenshots.mjs --dir DIR --prefix hunt/RUN [--repo owner/name] [--dry-run]')
    process.exit(args.help ? 0 : 2)
  }
  const repo = args.repo || process.env.GITHUB_REPOSITORY || ''
  const result = publishQaScreenshots({
    dir: args.dir,
    prefix: args.prefix,
    repo,
    branch: args.branch,
    dryRun: args.dryRun,
    message: args.message,
  })
  // Never dump env / token; JSON result only.
  console.log(JSON.stringify(result, null, 2))
  if (!result.ok)
    process.exit(1)
}

const isDirectRun = process.argv[1]
  && import.meta.url === pathToFileURL(process.argv[1]).href
if (isDirectRun)
  main()
