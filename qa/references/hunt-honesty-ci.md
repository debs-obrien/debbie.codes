# CI hunt honesty (authoritative for GitHub Actions)

`.agents/skills/site-bug-hunt/references/honesty.md` may still show older prose defaults.
For CI, these values win (and are enforced by `qa/scripts/file-hunt-issue.mjs`):

| Setting | CI default |
|---------|------------|
| Max issues per run | **5** (`SITE_BUG_HUNT_MAX_ISSUES`) |
| `severity:minor` | **Allowed** when `SITE_BUG_HUNT_ALLOW_MINOR=1` (scheduled default) |
| Classification | Must be `bug` with `confidence=high` |
| Body | Frontmatter + Repro + Expected + Actual |
| Dedupe | Same `fingerprint:` or same route + similar title among open `agent-hunt` issues |

In CI the hunt agent has no `GH_TOKEN` and only writes `qa/bug-candidates/*.md`.
A trusted workflow step then runs:

```bash
node qa/scripts/file-hunt-candidates.mjs --dir qa/bug-candidates
```

which calls `file-hunt-issue.mjs` (lock + classification + minor + dedupe + cap).
Post-run: `node qa/scripts/enforce-hunt-run.mjs` fails the job if the run filed more than the cap (gh count is fail-closed).
