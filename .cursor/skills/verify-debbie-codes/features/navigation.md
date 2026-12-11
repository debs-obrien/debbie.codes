# Navigation

Header Flat order: Videos, Blog, Prompts, Podcasts, About, then Hire me as a button. Speaking and Courses are off the desktop bar; they live in the footer, the About "Talks and courses" cards, and a mobile-menu group. Now stays hidden.

## Sub-features

- `nav-header` follows each desktop header link to the matching URL.
- `nav-footer` follows each footer link (desktop), including Speaking and Courses.
- `nav-logo` returns to `/`.
- `nav-mobile` opens and closes the overlay, shows the Talks and courses group, and follows a link.

## How to get to it (user POV)

- Use the header `navigation` named Main on viewports `lg` and up.
- Use the footer `contentinfo` list of page links.
- On a 375-wide viewport, choose `Open menu`, then a header link or Speaking / Courses under Talks and courses.

## Driving it with control-debbie-codes

Preconditions:

- Doctor reports healthy.
- Scope links to `navigation` or `contentinfo`. The same names exist in both.

- **Desktop tour.** Run `node .cursor/skills/verify-debbie-codes/control-debbie-codes.mjs drive navigation --json`. After Videos, Blog, Prompts, Podcasts, About, and Hire me, the URL is `/hire-me`.
- **Logo.** Choose `Debbie O'Brien Debbie O'Brien`. The URL is `/`.
- **Mobile open.** Set viewport 375×667. Choose `Open menu` until `Close menu` with text `✕` is visible, then choose `Videos`. The URL is `/videos` and the hamburger name is `Open menu` again.
- **Isolated driver.** `.cursor/skills/verify-debbie-codes/bin/verify drive navigation` walks the same header links, then logo home.
- **Proof.** `navigation-proof.png` and `navigation-proof.aria.txt` list the header links.

## Gotchas

- Clicks before hydration no-op. Retry until the URL or overlay actually changes (`tests/mobile-navigation.spec.ts`).
- Desktop bar does not include Speaking or Courses. Assert Flat order only; prove those pages via footer, About cards, or the mobile Talks group.
- Footer mobile coverage is skipped in `tests/navigation.spec.ts`; still prove footer on desktop.
