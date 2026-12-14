# CI hunt honesty (authoritative for GitHub Actions)

`.agents/skills/site-bug-hunt/references/honesty.md` may still show older prose defaults.
For CI, these values win (and are enforced by `qa/scripts/file-hunt-issue.mjs`):

| Setting | CI default |
|---------|------------|
| Max issues per run | **5** (`SITE_BUG_HUNT_MAX_ISSUES`) |
| `severity:minor` | **Allowed** when `SITE_BUG_HUNT_ALLOW_MINOR=1` (scheduled default; case-insensitive) |
| Classification | Must be `bug` with `confidence=high` |
| Body | Frontmatter + Repro + Expected + Actual |
| Dedupe | Same `fingerprint:` or same route + similar title among open `agent-hunt` issues **and** closed `not_planned` ones |
| Repro gate | `verify-hunt-candidate.mjs` re-checks each candidate against the live base URL; stale missing-file refs and not-reproduced claims are not filed |
| Open-issue list | `gh api --paginate --slurp /repos/.../issues?state=open&labels=agent-hunt&per_page=100` (PRs filtered out) |
| Closed dedupe list | `gh api --paginate --slurp /repos/.../issues?state=closed&labels=agent-hunt&per_page=100` filtered to `state_reason=not_planned` |

## Jobs and credentials

| Job | Credential | Permissions | Role |
|-----|------------|-------------|------|
| `hunt` | `COPILOT_HUNT_TOKEN` only (Copilot Requests; no repo/issue write). Never `COPILOT_GITHUB_TOKEN`. | `contents: read`; checkout `persist-credentials: false` | Explore production; write `qa/bug-candidates`; upload artifact. Unsets `GH_TOKEN` / `GITHUB_TOKEN` for the agent step. Fails early if the secret is empty. |
| `screenshot-capture` | none (no write token) | `contents: read`; fresh checkout of hunt `checkout_sha` | Validate agent PNGs or capture desktop viewport for `visual: true` (also inferred from image/thumb/cdn fingerprints); upload PNG bytes + candidate/basename map only. |
| `screenshot-publish` | `GITHUB_TOKEN` for git push only | `contents: write` (this job only); fresh checkout of hunt `checkout_sha` | Re-validate PNG artifact; push only to orphan branch `qa-screenshots`. Never writes main. |
| `file` | `GITHUB_TOKEN` as `GH_TOKEN` on the two filing steps only | `contents: read` + `issues: write`; fresh checkout of hunt `checkout_sha` | Runs after a successful hunt even if screenshots fail (evidence is optional). Attach commit-pinned screenshot URLs when present; repro-gate + `file-hunt-candidates.mjs` + `enforce-hunt-run.mjs`. Never mounts Copilot PATs. |

`agent-bug-fix.yml` keeps `COPILOT_GITHUB_TOKEN` for assigning Copilot.

Trusted filing:

```bash
node qa/scripts/file-hunt-candidates.mjs --dir /tmp/untrusted-bug-candidates
node qa/scripts/enforce-hunt-run.mjs
```

Titles/bodies are sanitized (mention neutralization + title length cap) before `gh issue create`.
