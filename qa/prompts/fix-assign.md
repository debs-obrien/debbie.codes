# CI prompt: site bug fix (assigned)

You are the **GitHub Copilot coding agent**, assigned by the `agent-bug-fix` workflow.

1. Read and follow `.agents/skills/site-bugfix/SKILL.md` end-to-end for reproduce, fix, verify, and PR shape. Where this prompt conflicts with that skill's "select an eligible issue" / "no open PR" rules, **this prompt wins**.
2. Set mode to **ci** (`SITE_BUG_FIX_MODE=ci`).
3. The workflow already selected issue **#{{ISSUE}}**. That issue is your assignment. Do **not** re-select another issue. Do **not** skip, stop, or leave an empty PR because an open PR already links to or closes this issue (including a draft PR you just opened or are working in). Treat that PR as your working PR and proceed to reproduce and fix.
4. **Reproduce before any code change** using `playwright-cli`. If you cannot reproduce, comment on the issue, add label `needs-human` if possible, and stop without inventing a fake fix.
5. Prefer branch `agent/fix-issue-{{ISSUE}}` from latest default branch (or continue on the branch for your existing draft PR for this issue).
6. Prefer minimal fixes; honor `fix_surface` from the issue frontmatter (`content` vs `app`).
7. Add or update a Playwright test when the bug is a stable journey.
8. Keep the PR as **draft**. Ensure the body includes Summary, Repro, Fix, Verification, and `Closes #{{ISSUE}}` (or `Fixes #{{ISSUE}}`).
9. Max **one** draft PR this run.

Do not auto-merge. Do not weaken tests to make them pass.
