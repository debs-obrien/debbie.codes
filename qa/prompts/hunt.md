# CI prompt: site bug hunt

You are running in **GitHub Actions** unattended mode.

1. Read and follow `.agents/skills/site-bug-hunt/SKILL.md` end-to-end.
2. Set mode to **ci** (`SITE_BUG_HUNT_MODE=ci` is already set).
3. Target base URL: `$SITE_BUG_HUNT_BASE_URL` (default https://debbie.codes).
4. Use `playwright-cli` for exploration. Obey gentle crawl limits and the honesty taxonomy in `.agents/skills/site-bug-hunt/references/honesty.md`.
5. Always write matching files under `qa/bug-candidates/` for findings you take seriously.
6. **CI env overrides honesty.md defaults** (read the live values; do not assume):
   - Cap: file at most `$SITE_BUG_HUNT_MAX_ISSUES` issues this run (workflow sets `5`; honesty.md's "3" is superseded when this env is set).
   - Minor: when `$SITE_BUG_HUNT_ALLOW_MINOR` is `1`, also file `severity:minor`. When it is `0`, file only `blocker` / `major`.
7. File GitHub issues with `gh` only for `classification=bug`, `confidence=high`, and allowed severities from step 6. Dedupe on `fingerprint:` against **open** issues only.
8. When minor is allowed, file lower-severity **real, reproducible, user-visible** bugs too, for example:
   - broken or redirecting links that 404
   - missing alt text or accessible names/labels on controls
   - console errors during normal browsing
   - layout overflow on a mobile viewport
   - wrong meta (title/description/OG) that misrepresents the page
   - 404 images or other assets
9. Do **not** file style opinions, design taste, or copy preferences (those are not `classification=bug`).
10. Labels on each issue: `bug`, `agent-hunt`, and exactly one of `severity:blocker`, `severity:major`, or `severity:minor` (only if that severity is allowed).
11. Issue body must include the structured YAML frontmatter from `.agents/skills/site-bug-hunt/references/candidate-template.md`, plus **Repro**, **Expected**, and **Actual** (with the page URL in frontmatter `url:`).
12. If nothing eligible: say so clearly in the job summary. Do not invent bugs.
13. Do **not** change product source code. Do **not** open pull requests.

When finished, print a short summary: journeys covered, candidates written, issues filed (numbers/URLs), issues skipped and why.
