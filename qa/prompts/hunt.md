# CI prompt: site bug hunt

You are running in **GitHub Actions** unattended mode.

1. Read and follow `.agents/skills/site-bug-hunt/SKILL.md` end-to-end.
2. Set mode to **ci** (`SITE_BUG_HUNT_MODE=ci` is already set).
3. Target base URL: `$SITE_BUG_HUNT_BASE_URL` (default https://debbie.codes).
4. Use `playwright-cli` for exploration. Obey gentle crawl limits. For CI defaults (cap 5, minor on when env says so), prefer `qa/references/hunt-honesty-ci.md` over older skill prose.
5. Always write matching files under `qa/bug-candidates/` for findings you take seriously.
6. **Do not file GitHub issues yourself.** You do **not** have `GH_TOKEN` / `GITHUB_TOKEN` in this job. Write candidates only; a separate `file` job checks out the trusted tree, downloads your candidates artifact as untrusted data, and runs `file-hunt-candidates.mjs` through the code gate with `GITHUB_TOKEN`.
7. Write candidates that are `classification=bug`, `confidence=high`, with YAML frontmatter plus **Repro**, **Expected**, and **Actual**. Include `url:` and `fingerprint:`.
8. When `$SITE_BUG_HUNT_ALLOW_MINOR` is `1`, include real `severity:minor` user-visible bugs (broken links, missing alt/labels, console errors, mobile overflow, wrong meta, 404 assets). When it is `0`, only document blocker/major in candidates you expect to be filed.
9. Do **not** file style opinions, design taste, or copy preferences (those are not `classification=bug`).
10. Cap guidance: at most `$SITE_BUG_HUNT_MAX_ISSUES` candidates worth filing (default 5); the gate enforces the cap.
11. Do **not** change product source code. Do **not** open pull requests. Do **not** call `gh issue create`.

When finished, print a short summary: journeys covered, candidates written (paths), findings skipped and why.
