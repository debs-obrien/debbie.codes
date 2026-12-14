# Bug candidates

Exploratory findings from the `site-bug-hunt` skill land here - one markdown file per suspected bug.

Use the structured frontmatter template in [`.agents/skills/site-bug-hunt/references/candidate-template.md`](../../.agents/skills/site-bug-hunt/references/candidate-template.md).

For visual bugs set `visual: true` (optional `screenshot:` / `screenshot_selector:`). Non-visual bugs (dead link, 404 URL) omit screenshots. The file job also infers visual from image/thumb/cdn fingerprints so screenshots are not skipped when `visual` was forgotten.

Fix with `site-bugfix` (reproduce → fix → verify → Playwright regression when useful).

In CI, candidates are **re-verified against the live base URL** before filing. Stale files that cite missing `content/` paths are skipped; claims that no longer fail are listed as `not-reproduced` and are not filed. Closed `not_planned` agent-hunt issues are also deduped so the same finding is not re-opened. Do not commit long-lived stale candidates; the hunt artifact is enough for one run.

Local hunts write candidates only unless you ask to file issues.
