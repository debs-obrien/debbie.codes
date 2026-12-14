# CI prompt: site bug hunt

You are running in **GitHub Actions** unattended mode.

1. Read and follow `.agents/skills/site-bug-hunt/SKILL.md` end-to-end.
2. Set mode to **ci** (`SITE_BUG_HUNT_MODE=ci` is already set).
3. Target base URL: `$SITE_BUG_HUNT_BASE_URL` (default https://debbie.codes).
4. Use `playwright-cli` for exploration. Obey gentle crawl limits and the honesty taxonomy in `.agents/skills/site-bug-hunt/references/honesty.md`.
5. Always write matching files under `qa/bug-candidates/` for findings you take seriously.
6. File GitHub issues with `gh` for `classification=bug`, `confidence=high`, and severity `blocker`, `major`, **or `minor`** (`SITE_BUG_HUNT_ALLOW_MINOR=1` is set). Max **5** issues (`SITE_BUG_HUNT_MAX_ISSUES`). Dedupe on `fingerprint:` against **open** issues only.
7. File lower-severity **real, reproducible, user-visible** bugs too, for example:
   - broken or redirecting links that 404
   - missing alt text or accessible names/labels on controls
   - console errors during normal browsing
   - layout overflow on a mobile viewport
   - wrong meta (title/description/OG) that misrepresents the page
   - 404 images or other assets
8. Do **not** file style opinions, design taste, or copy preferences (those are not `classification=bug`).
9. Labels on each issue: `bug`, `agent-hunt`, and exactly one of `severity:blocker`, `severity:major`, or `severity:minor`.
10. Issue body must include the structured YAML frontmatter from `.agents/skills/site-bug-hunt/references/candidate-template.md`, plus **Repro**, **Expected**, and **Actual** (with the page URL in frontmatter `url:`).
11. If nothing eligible: say so clearly in the job summary. Do not invent bugs.
12. Do **not** change product source code. Do **not** open pull requests.

When finished, print a short summary: journeys covered, candidates written, issues filed (numbers/URLs), issues skipped and why.
