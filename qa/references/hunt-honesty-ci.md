# CI hunt honesty (authoritative for GitHub Actions)

`.agents/skills/site-bug-hunt/references/honesty.md` may still show older prose defaults.
For CI, these values win (and are enforced by `qa/scripts/file-hunt-issue.mjs`):

| Setting | CI default |
|---------|------------|
| Max issues per run | **5** (`SITE_BUG_HUNT_MAX_ISSUES`) |
| `severity:minor` | **Allowed** when `SITE_BUG_HUNT_ALLOW_MINOR=1` (scheduled default; case-insensitive) |
| Classification | Must be `bug` with `confidence=high` |
| Body | Frontmatter + Repro + Expected + Actual |
| Dedupe | Same `fingerprint:` or same route + similar title among open `agent-hunt` issues |
| Open-issue list | `gh api --paginate /repos/.../issues?state=open&labels=agent-hunt&per_page=100` (PRs filtered out) |

## Jobs and credentials

| Job | Credential | Permissions | Role |
|-----|------------|-------------|------|
| `hunt` | `COPILOT_GITHUB_TOKEN` only (for Copilot CLI) | `contents: read`; checkout `persist-credentials: false` | Explore production; write `qa/bug-candidates`; upload artifact. No `issues: write`. Unsets `GH_TOKEN` / `GITHUB_TOKEN` for the agent step. |
| `file` | `GITHUB_TOKEN` only (`GH_TOKEN`) | `contents: read` + `issues: write`; fresh checkout of hunt `checkout_sha` | Download candidates as untrusted data; `file-hunt-candidates.mjs` + `enforce-hunt-run.mjs`. Never mounts `COPILOT_GITHUB_TOKEN`. |

Trusted filing:

```bash
node qa/scripts/file-hunt-candidates.mjs --dir /tmp/untrusted-bug-candidates
node qa/scripts/enforce-hunt-run.mjs
```

Titles/bodies are sanitized (mention neutralization + title length cap) before `gh issue create`.
