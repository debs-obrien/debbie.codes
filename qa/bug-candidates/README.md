# Bug candidates

Exploratory findings from the `site-bug-hunt` skill land here - one markdown file per suspected bug.

Use the structured frontmatter template in [`.agents/skills/site-bug-hunt/references/candidate-template.md`](../../.agents/skills/site-bug-hunt/references/candidate-template.md).

For visual bugs set `visual: true` (optional `screenshot:` / `screenshot_selector:`). Non-visual bugs (dead link, 404 URL) omit screenshots.

Fix with `site-bugfix` (reproduce → fix → verify → Playwright regression when useful).

In CI, high-confidence blocker/major/minor user-visible bugs are also filed as GitHub issues (`bug` + `agent-hunt` + `severity:*`), with inline screenshots for visual findings. Local hunts write candidates only unless you ask to file issues.

Safe to commit candidates you want to track; delete or update once fixed.
