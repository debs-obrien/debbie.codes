# About

About is the biography, the awards grid, and a Talks and courses section linking to `/speaking` and `/courses`.

## Sub-features

- `about-hero` shows the About label and `I'm Debbie O'Brien` heading.
- `about-bio` renders the markdown biography, including the YouTube Channel link.
- `about-awards` lists eight award cards under Awards & Achievements (Nuxt Ambassador is text-only).
- `about-talks` lists Speaking and Courses cards under Talks and courses.

## How to get to it (user POV)

- Choose `About` in the header or footer.
- Open `/about`.

## Driving it with control-debbie-codes

Preconditions:

- `control-debbie-codes.mjs doctor` reports healthy.

- **Open about.** Run `node .cursor/skills/verify-debbie-codes/control-debbie-codes.mjs goto /about`. The h1 matches `/I'm Debbie O'Brien/i`.
- **Awards.** The h2 `Awards & Achievements` is visible. `main article` count is 8.
- **One-shot recipe.** Run `node .cursor/skills/verify-debbie-codes/control-debbie-codes.mjs drive about --json`. Evidence: `about-proof.png`, `about-proof.aria.txt`, `about-proof.json`.
- **Isolated driver.** `.cursor/skills/verify-debbie-codes/bin/verify drive about` is the same path on port 8010.

## Gotchas

- Bio leads with AI agents and Microsoft TPM / GDE track record (no Zephyr, no Independent Developer Educator title). Assert structure and current copy, not a remembered sentence from an older PR.
- Most award cards are `article` items with visible `About {name}` links; Nuxt Ambassador is text-only (no href). Count roles from the page you launched.
- Bio and awards both mention Google Developer Expert. Scope GDE sentences to `.prose` when the text appears twice.
