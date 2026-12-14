# Autonomous site QA (debbie.codes)

Hunt bugs on the live site → file high-confidence GitHub issues (including minor user-visible bugs) → fix with a draft PR.
Inspired by [An Agent That Hunts Bugs While I Sleep](https://debbie.codes/blog/an-agent-that-hunts-bugs-while-i-sleep).

## Selective CI (Playwright)

| Phase | Status | What it does |
|-------|--------|--------------|
| **0** | Done | CI workers = 2; `@smoke` tags on home + nav + one content + one redirect |
| **1** | Done | Path→group mapper + job summary dry-run |
| **2** | Done (retired on PR) | Path-filter enforce on local GHA PRs. PRs now run Playwright once via `preview-tests.yml` (full suite against Netlify deploy preview). Planner remains for local use. |

### What runs where

| Workflow / event | Suite |
|------------------|--------|
| `preview-tests.yml` on **same-repo PR** | **Full** against Netlify deploy preview + `preview-gate` |
| `playwright.yml` on **fork PR** | **Full** local build (preview suite skipped; no bypass secret) |
| `playwright.yml` on **same-repo PR** | Suite **skipped** (preview-only) |
| `playwright.yml` on **push to main** | **`origin-trial` only** (Nuxt generate meta check; not Playwright) |
| `endform-tests.yml` | **Full** on labeled PRs; **weekly Mon 06:00 UTC** against `https://debbie.codes`; manual dispatch |

### Planner (local)

```bash
# Against main (same idea as CI)
node qa/scripts/selective-ci-plan.mjs --base main

# Or origin/main after fetching
git fetch origin main
node qa/scripts/selective-ci-plan.mjs --base origin/main

# Fake a content-only PR without committing:
node qa/scripts/selective-ci-plan.mjs --files content/blog/example.md
# → mode=selective, groups=blog, @smoke files ∪ blog specs, shard_total=1

# Shared layout change → fail closed to full suite:
node qa/scripts/selective-ci-plan.mjs --files layouts/default.vue
# → mode=full, shard_total=4

# Dry-run summary only (Phase 1 behavior; no GITHUB_OUTPUT writes):
node qa/scripts/selective-ci-plan.mjs --files content/blog/example.md --summary

# Enforce outputs (local / tooling; GHA PRs no longer consume this):
node qa/scripts/selective-ci-plan.mjs --files content/blog/example.md --summary --enforce
```

Map: [`qa/selective-ci/path-group-map.json`](./selective-ci/path-group-map.json). Unknown paths and shared surfaces (`components/**`, `layouts/**`, `nuxt.config.*`, CSS/assets, `composables/**`, `server/**`, `public/**`, content helpers, workflows, `tests/**`, ...) always → **full suite**. Selective always unions mapped group files with specs that declare `@smoke`.

PR CI: `preview-tests.yml` runs the **full** suite (4 shards + `preview-gate`) against the Netlify deploy preview. Nothing re-runs the suite on merge; production coverage is Endform’s weekly cron (`0 6 * * 1`) via `npx endform test` against `https://debbie.codes` (includes `tests/webmcp.spec.ts` origin-trial meta on the live host).

### How to verify

1. **Same-repo PR**: `Playwright on Netlify Preview` runs (4 shards + `preview-gate`); `Playwright Tests` suite jobs are skipped.
2. **Fork PR**: local `Playwright Tests` suite runs; preview suite is skipped and `preview-gate` exits success.
3. **Push to main**: only the cheap `origin-trial` job (generate meta check); no Playwright shards.

**Skills are the playbook** (work in Cursor locally).
**GitHub Actions + Copilot** is the scheduled adapter (optional).

```text
site-bug-hunt  →  GitHub Issues (agent-hunt)  →  site-bugfix  →  draft PR  →  you merge
```

## Local (Cursor) - start here

No Copilot token required. You need `playwright-cli` (`npm install -g @playwright/cli`).

### Hunt

```text
Run the site-bug-hunt skill against https://debbie.codes (production).
Write candidates under qa/bug-candidates/. Do not file GitHub issues.
```

Or against local dev (`npm run dev` on port 8000):

```text
Run the site-bug-hunt skill against http://127.0.0.1:8000.
Write candidates under qa/bug-candidates/. Do not file GitHub issues.
```

To file issues from chat (same honesty gates as CI):

```text
Run site-bug-hunt on production and file GitHub issues for high-confidence blocker/major/minor user-visible bugs (not style opinions).
```

### Fix

```text
Fix the bug described in qa/bug-candidates/<file>.md using the site-bugfix skill.
Reproduce in the browser first. Do not open a PR unless I ask.
```

```text
Fix GitHub issue #<n> using site-bugfix. Reproduce first, then open a draft PR with Closes #<n>.
```

Skills live at:

- [`.agents/skills/site-bug-hunt/`](../.agents/skills/site-bug-hunt/)
- [`.agents/skills/site-bugfix/`](../.agents/skills/site-bugfix/)

## CI (GitHub Actions + Copilot)

| Workflow | Schedule | What it does |
|----------|----------|--------------|
| [agent-bug-hunt.yml](../.github/workflows/agent-bug-hunt.yml) | Sundays 06:00 UTC + manual | `hunt` → `screenshot-capture` → `screenshot-publish` (orphan `qa-screenshots`) → `file` (`GITHUB_TOKEN` only) |
| [agent-bug-fix.yml](../.github/workflows/agent-bug-fix.yml) | Daily 07:00 UTC + manual | Assigns Copilot to one issue (CLI fallback) → draft PR |
| [agent-fix-screenshots.yml](../.github/workflows/agent-fix-screenshots.yml) | After preview suite / manual | Before/after desktop shots on PRs that close an `agent-hunt` issue (one upserted comment) |

### Secrets (two Copilot PATs)

Hunt and fix use **different** tokens on purpose. The hunt agent has a shell; a PAT with Issues write would let it file outside the trusted `file` job. Filing always uses `GITHUB_TOKEN` on the `file` job only.

#### 1. `COPILOT_HUNT_TOKEN` (hunt explore only)

Fine-grained PAT with **Copilot Requests** only and **no repository permissions**.

1. GitHub → your avatar → **Settings** → **Developer settings** → **Personal access tokens** → **Fine-grained tokens** → **Generate new token**.
2. Token name: e.g. `debbie-codes-hunt-copilot`.
3. Resource owner: your user.
4. Repository access: **Public repositories** (or **None** if the UI allows; do **not** grant this repo Issues/Contents write).
5. Under **Account permissions**, set **Copilot Requests** to **Read**. Leave repository permissions unset / none.
6. Generate, copy the token.
7. Repo → **Settings** → **Secrets and variables** → **Actions** → **New repository secret**.
8. Name (exact): `COPILOT_HUNT_TOKEN`. Paste the value. Save.

`agent-bug-hunt.yml` fails the `hunt` job early if this secret is empty. It does **not** fall back to `COPILOT_GITHUB_TOKEN`.

#### 2. `COPILOT_GITHUB_TOKEN` (fix / assign only)

Fine-grained PAT with access to this repo plus **Copilot Requests**, and whatever Issues/Contents/PRs the fix workflow needs to assign Copilot. Store as:

```text
COPILOT_GITHUB_TOKEN
```

Used by `agent-bug-fix.yml` only (`GITHUB_TOKEN` alone is usually not enough to assign the Copilot coding agent).

### Labels

Create these labels in the repo (once):

| Label | Purpose |
|-------|---------|
| `bug` | Bug report |
| `agent-hunt` | Filed / claimed by the autonomous loop |
| `severity:blocker` / `severity:major` / `severity:minor` | Severity |
| `needs-human` | Fixer could not reproduce / needs judgment |
| `agent-fix` | Optional manual boost (future use) |

### Dry-run before enabling trust

1. Run hunt **locally** in Cursor against production.
2. Actions → **Agent bug hunt** → Run workflow.
3. Confirm issues look high-signal (not noisy).
4. Actions → **Agent bug fix** → Run workflow (or assign Copilot on one issue).
5. Review the **draft** PR; mark ready and merge yourself.

Schedules are already in the workflow files; hunt fails closed until `COPILOT_HUNT_TOKEN` is set, and fix no-ops until `COPILOT_GITHUB_TOKEN` and labels exist. Public repo schedules pause after ~60 days without repo activity - poke the repo or use `workflow_dispatch`.

## Honesty rules (why this stays trustworthy)

See [`qa/references/hunt-honesty-ci.md`](./references/hunt-honesty-ci.md) and the code gate in [`qa/scripts/agent-issue-eligibility.mjs`](./scripts/agent-issue-eligibility.mjs) / [`file-hunt-issue.mjs`](./scripts/file-hunt-issue.mjs):

- File only `classification=bug` + `confidence=high` with Repro / Expected / Actual
- CI files `blocker` / `major` / `minor` user-visible bugs when `SITE_BUG_HUNT_ALLOW_MINOR=1`. Not style opinions or copy preferences.
- Max 5 issues per hunt (enforced); max 1 draft PR per fix run
- Repro gate: each candidate is re-checked against the live base URL; not-reproduced and stale (missing cited files) are not filed
- Dedupe: fingerprint or same route + similar title among open issues **and** closed `not_planned` agent-hunt issues
- Reproduce before fix, or comment and stop

```bash
node --test qa/scripts/agent-issue-eligibility.test.mjs
node --test qa/scripts/verify-hunt-candidate.test.mjs
node --test qa/scripts/qa-screenshots.test.mjs
```

### Screenshots (orphan branch)

Visual hunt findings (`visual: true`, or inferred image/thumb/cdn fingerprints) and fix PRs that `Fixes`/`Closes` an `agent-hunt` issue get PNG evidence on the orphan branch `qa-screenshots` (never `main`). Issue bodies and the fix PR comment use commit-pinned `raw.githubusercontent.com` URLs. Agent-provided PNGs are validated (PNG magic bytes, size/count caps, safe filenames) before any push; `contents: write` is limited to the screenshot publish jobs. Fix PR capture runs Chromium in a `contents: read` job and hands PNGs to a separate publish job via artifact.

No extra secrets. First successful publish creates `qa-screenshots` if missing (Actions must be allowed to push branches; default for this repo).

## Swap runners later

Replace the Copilot CLI / assign steps with Cursor Automations or Claude Code Action; keep the skills and `qa/prompts/*.md` prompts. The playbook does not depend on Copilot.

## Layout

```text
qa/
├── README.md                 ← you are here
├── bug-candidates/           ← local hunt output
├── prompts/
│   ├── hunt.md               ← CI hunt prompt
│   ├── fix.md                ← CI fix prompt (CLI fallback; includes issue selection)
│   └── fix-assign.md         ← Copilot assign prompt (issue already selected)
├── selective-ci/
│   └── path-group-map.json   ← path→test-group map (Phase 2 enforce on playwright.yml PRs)
└── scripts/
    ├── agent-issue-eligibility.mjs ← hunt/fix eligibility contract (+ tests)
    ├── select-fix-issue.sh/.mjs  ← pick one eligible issue for the fixer
    ├── build-fix-assign-instructions.mjs ← assign-path Copilot custom_instructions
    └── selective-ci-plan.mjs ← planner (--summary dry-run / --enforce for CI)
```
