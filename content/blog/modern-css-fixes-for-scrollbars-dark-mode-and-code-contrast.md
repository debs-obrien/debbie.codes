---
title: Modern CSS Fixes for Scrollbars, Dark Mode and Code Contrast
date: 2026-12-15
description: I ran Chrome's Modern Web Guidance on debbie.codes. Here are the scrollbar, dark mode, theme toggle and code contrast fixes that came out of it.
tags: [webdev, nuxt]
published: true
image: /images/blog/covers/modern-css-fixes-for-scrollbars-dark-mode-and-code-contrast.webp
ogImage: /images/blog/covers/modern-css-fixes-for-scrollbars-dark-mode-and-code-contrast.webp
---

When Chrome released [Modern Web Guidance 1.0](https://developer.chrome.com/blog/modern-web-guidance-v1), a set of skills that gives coding agents up to date web platform best practices and browser support data, I wanted to try it on my own site, so I asked my agent to run it on [debbie.codes](https://debbie.codes). This post is about what it is, what it found and the fixes that came out of it.

## What Modern Web Guidance is

It is an npm package called `modern-web-guidance`, described as "Keep your agent up to date on the latest web best practices". You install it with npx as a set of skills for your coding agent, and the agent then writes code using current web platform guidance instead of old habits. There are two parts that matter here. The `legacy-scan` command pairs fast local checks with your agent's review, as part of its modernization workflow. It looks through your HTML, CSS, JavaScript and `package.json` for outdated patterns. In this first release it uses static analysis and only checks a limited set of patterns. Then there are the guides, more than 200 of them written by Chrome experts, which the agent checks your code against. They include browser support data from Baseline.

You can read more in the [docs](https://developer.chrome.com/docs/modern-web-guidance).

## What it found

- The code block scrollbars used old, non-standard `::-webkit-scrollbar` rules. I ran Modern Web Guidance on the site, and the scrollbar change came out of that. The old thumb colour was also only about 1.6 to 1 against its track.
- Dark mode never set `color-scheme`.
- The theme toggle had dead clicks.

The last two also came out of running Modern Web Guidance on the site.

axe, the accessibility checker, also reported low contrast on some code block colours. Modern Web Guidance did not find that one. axe did.

A Cursor cloud agent made the changes and I merged them. Now I will go through each one.

## Scrollbars on code blocks

**The problem.** My code blocks had a custom scrollbar built with `::-webkit-scrollbar` rules. Those pseudo-elements are non-standard, so they only work in some browsers. The old thumb colour, `#c1c1c1` on a `#f1f1f1` track, is also only about 1.6 to 1 contrast, which is hard to see.

**The fix.** There are now two standard properties for this, [`scrollbar-width`](https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/Properties/scrollbar-width) and [`scrollbar-color`](https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/Properties/scrollbar-color). The fix sets them on the code block and keeps the colours in custom properties, so light and dark mode only change the variables:

```css
.prose pre {
  --scrollbar-thumb: #6b7280;
  --scrollbar-track: #f1f1f1;
  overflow-x: auto;
  scrollbar-width: thin;
  scrollbar-color: var(--scrollbar-thumb) var(--scrollbar-track);
}

.dark .prose pre {
  --scrollbar-thumb: #9ca3af;
  --scrollbar-track: #2d2d2d;
}
```

(shortened; the rule also sets the background, border and padding)

The first colour in `scrollbar-color` is the thumb and the second is the track. The new thumb colours have at least 3 to 1 contrast against the track and the code block background: 4.28 and 4.59 to 1 in light mode, 5.42 and 6.57 to 1 in dark mode. That is above the 3 to 1 ratio that [WCAG 1.4.11 Non-text Contrast](https://www.w3.org/WAI/WCAG22/Understanding/non-text-contrast.html) uses for interface parts. MDN also tells authors to give `scrollbar-color` enough contrast and points to the 3 to 1 technique.

**The fallback.** Browsers ignore the `::-webkit-scrollbar` rules once `scrollbar-width` or `scrollbar-color` is set to anything other than `auto`. So the old rules now only apply in browsers that do not support `scrollbar-color`, and `scrollbar-width` is reset there:

```css
@supports not (scrollbar-color: auto) {
  .prose pre {
    scrollbar-width: auto;
  }

  .prose pre::-webkit-scrollbar-thumb {
    background: var(--scrollbar-thumb);
  }
}
```

(shortened; the real block also has the track and the hover colours)

The reset matters because Safari 18.2 to 26.1 support `scrollbar-width` but not `scrollbar-color`, according to [MDN's browser compatibility data](https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/Properties/scrollbar-color#browser_compatibility). Without it, `thin` would switch off the WebKit colours.

**Browser support.** As of December 2026, MDN lists `scrollbar-width` as Baseline 2024, newly available, and `scrollbar-color` as Baseline 2025, newly available since December 2025. MDN also says to avoid `scrollbar-width: none`, because hiding a scrollbar hurts accessibility.

## color-scheme for dark mode

**The problem.** My dark mode changed the colours but never told the browser the page was dark. So the browser's own UI stayed light, like the page scrollbar on Windows and Linux and form controls.

**The fix.** The [`color-scheme`](https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/Properties/color-scheme) property tells the browser which scheme the page uses, so it can match scrollbars, form controls and other built-in UI. My theme module, [@nuxtjs/color-mode](https://color-mode.nuxtjs.org/), puts a `light` or `dark` class on the `html` element, so the fix sets it from those:

```css
:root {
  color-scheme: light;
}

.dark {
  color-scheme: dark;
}
```

If your theme only follows the OS setting, `color-scheme: light dark` does the job. [web.dev has a good article](https://web.dev/articles/color-scheme) on it. MDN lists `color-scheme` as Baseline widely available, and it has worked across browsers since January 2022.

**How you could go further.** My site does not use this yet, so treat it as an idea. Once `color-scheme` is set, the [`light-dark()`](https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/Values/color_value/light-dark) function picks its first colour when the page is light and its second when the page is dark. The scrollbar colours could then be one declaration each, and the `.dark` override for them would not be needed:

```css
.prose pre {
  --scrollbar-thumb: light-dark(#6b7280, #9ca3af);
  --scrollbar-track: light-dark(#f1f1f1, #2d2d2d);
}
```

Without a `color-scheme` set, `light-dark()` picks the first colour. For colour values it is Baseline widely available, and it has worked across all major browsers since May 2024. MDN's example sets `color-scheme: light dark` on `:root`. On my site the `light` and `dark` classes set it.

## A theme toggle where CSS owns the icon and label

**The problem.** My theme button cycled through three states: system, dark, light, then system again. If your OS was set to dark, the first click did nothing you could see, because system already meant dark. On a light OS the third click did nothing. With a dark OS the button also showed the wrong icon on first load, because the server and the browser disagreed about the theme. The old Playwright test was asserting the dead click, so it passed while the bug was there.

**The fix.** The button is now two-state. Every click switches to the opposite of what is on screen, and if that matches the OS setting it goes back to `system` instead of pinning a theme that looks the same. The part that matters for the UI is that the icon and the screen reader label now come from CSS, using the `dark` class on `html`, not from JavaScript state. So the icon and label in the server render can no longer disagree with the browser:

```html
<span class="sr-only dark:hidden">Switch to dark theme</span>
<span class="sr-only hidden dark:inline">Switch to light theme</span>
<svg aria-hidden="true" class="hidden dark:block ..."> ... </svg>
```

(shortened; the real button has a second icon and more classes)

One trade-off: you can no longer pin a theme that is the same as your OS setting. Toggling back follows the system.

## Code block colours and contrast

**The problem.** axe found code block text that did not meet [WCAG 1.4.3 Contrast (Minimum)](https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html), which asks for at least 4.5 to 1 for normal text. In light mode, the `github-light` keyword colour `#d73a49` on my `#f8f9fa` code background is 4.34 to 1. axe reported 22 failing nodes on one post and 6 on another.

**The fix.** The fix keeps `github-light` and `github-dark` and changes only the colours that fail:

| Mode | Token | Before | After | Ratio now |
|------|-------|--------|-------|-----------|
| Light | keyword | `#d73a49` | `#cf222e` | 5.08 to 1 on #f8f9fa |
| Light | variable and changed lines | `#e36209` | `#af4f05` | 5.05 to 1 on #f8f9fa, 4.60 to 1 on #ffebda (the changed line background) |
| Light | tag and inserted | `#22863a` | `#1b6f30` | 5.92 to 1 on #f8f9fa |
| Dark | comment | `#6a737d` | `#8b949e` | 5.42 to 1 on #1e1e1e |

The patch is a small map from the failing colour to the safe one. A helper copies the Shiki theme and swaps only those colours:

```ts
const LIGHT_FG_FIXES: Record<string, string> = {
  '#d73a49': '#cf222e', // keyword / storage
  '#e36209': '#af4f05', // variable / changed markup
  '#22863a': '#1b6f30', // tag / inserted markup
}

const DARK_FG_FIXES: Record<string, string> = {
  '#6a737d': '#8b949e', // comments
}
```

One thing to know: in Nuxt Content v3 the highlight setting lives under `content.build.markdown.highlight`, not `content.highlight`. After the change, an axe run on the code blocks of those two posts found no colour contrast violations, in light and dark mode.

## What I would take from this

- Use `scrollbar-width` and `scrollbar-color` for scrollbars, and keep the old WebKit rules only as a fallback.
- Set `color-scheme` so the browser's own UI matches your theme.
- Once `color-scheme` is set, `light-dark()` can replace separate dark overrides for colours. My site does not use it yet.
- Let CSS own a theme button's icon and label, so the first paint is right.
- Check contrast on the code colours too, not only the page text.

## Try Modern Web Guidance on your own site

Modern Web Guidance is what got the first three fixes started, so I recommend trying it. You install it in your project with one command. It needs Node.js 22 or later, and it walks you through an interactive setup:

```bash
npx modern-web-guidance@latest install
```

It also works with Claude Code, Copilot CLI and other coding agents, and the [docs](https://developer.chrome.com/docs/modern-web-guidance/get-started) show how to set each one up. If you have an older site like mine, start with the legacy scan:

```bash
npx modern-web-guidance@latest legacy-scan .
```

And if you are building something new, having it installed means your agent reaches for modern CSS and HTML from the start instead of old habits.

## Sources

- [MDN: scrollbar-width](https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/Properties/scrollbar-width)
- [MDN: scrollbar-color](https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/Properties/scrollbar-color)
- [MDN: color-scheme](https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/Properties/color-scheme)
- [MDN: light-dark()](https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/Values/color_value/light-dark)
- [web.dev: Improve dark mode default with color-scheme and a meta tag](https://web.dev/articles/color-scheme)
- [WCAG 2.2 Understanding 1.4.3 Contrast (Minimum)](https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html)
- [WCAG 2.2 Understanding 1.4.11 Non-text Contrast](https://www.w3.org/WAI/WCAG22/Understanding/non-text-contrast.html)
- [Deque: axe color-contrast rule](https://dequeuniversity.com/rules/axe/html/4.14/color-contrast)
- [Chrome: Modern Web Guidance launch post](https://developer.chrome.com/blog/modern-web-guidance-v1)
- [Chrome: Modern Web Guidance docs](https://developer.chrome.com/docs/modern-web-guidance)
- [@nuxtjs/color-mode](https://color-mode.nuxtjs.org/)
- [debbie.codes on GitHub](https://github.com/debs-obrien/debbie.codes)
