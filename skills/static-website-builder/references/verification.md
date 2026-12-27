# Scope-Based Verification

Always run the [desktop, tablet and phone review](design-system.md#render-inspect-repair-and-repeat) for page changes. Select additional checks below by behavior and opening mode.

| Change | Checks to select |
| --- | --- |
| Local text or link | Changed page, affected links/anchors and known new search content if indexed; source/payload sync for Markdown edits. |
| Local styling | Changed page at all three widths in relevant states; inspect overflow and affected keyboard/focus behavior. |
| Shared assets or navigation | All affected page links and metadata, plus representative HTML/Markdown/home shells at desktop, tablet and phone widths; exercise affected shared components. |
| New site or architecture | All page routes and each distinct shell in a browser; desktop, tablet, phone, navigation, search, intended opening modes and applicable repository checks. |
| Markdown or localization | Select the relevant Markdown/library/fallback/source or language-routing checks below. |
| Mobile reading or navigation | Select [phone checks](#phone-checks) for the affected route and a neighboring working path. |
| Chapter with an interactive tool | Open the chapter from the index, try an invalid entry, correct it and verify the result. Return to the intended chapter. For local delivery, repeat with network access blocked. |

Run relevant repository checks when defined. A targeted edit does not require adding a server, build system, search, another locale, or a new architecture to satisfy an unrelated checklist item. When file opening is a requirement, verify `file://`; otherwise use the project's actual preview/hosted mode.

## Completion and Failure Boundary

For Playwright, start in the project's test directory or a trusted directory where the package has already worked. In a separate command, check whether Node can resolve `playwright` or `@playwright/test` there. A lookup miss in a temporary site only describes that environment. Record it separately from skill reads. Use another available harness where appropriate and mark any required checks that could not run as unverified. Package discovery alone does not verify browser launch.

Report the implemented result, concrete checks actually run and their results, then any failed or unverified checks with a reason and practical next step. Syntax/link checks support only those claims, never a browser, responsive or sanitizer claim. Treat newly introduced console errors/warnings and broken relevant paths as failures; identify existing unrelated diagnostics rather than claiming the whole console is clean.

If browser tools, a required dependency or the normal preview are unavailable, use available static/runtime checks, record the missing verification, and stop that validation branch. If a relevant check fails, fix within the authorized scope and rerun it. If blocked by permissions, missing source or an external service, preserve completed work and state the specific blocker; do not retry unchanged conditions indefinitely or claim the blocked behavior passed.

## Phone checks

Use the [mobile reading guide](mobile-reading.md) to diagnose failures. Reproduce the task in both iPhone Safari and Android Chrome when verifying support for both platforms.

| Exercise | Expected result |
| --- | --- |
| Open the menu halfway down a chapter. Tap the original button position. Try the close button, backdrop and Escape on separate openings. | No accidental trip home. While open, the drawer holds focus and the background stays still. Dismissal restores focus and reading position. |
| Rotate with results open, expand and retract the address bar, enlarge text to 200% and zoom. Try short landscape and wide touch layouts. | All links, language options and controls remain reachable. Measure the real hit areas. No heading hides behind the top bar. |
| Search for `程式碼` using a Chinese keyboard. Choose a candidate, cancel another composition, paste and clear. | No interim empty message or duplicate update. Results remain reachable above the keyboard or by scrolling. |
| Check the site's [search mode](mobile-reading.md#search-with-the-keyboard-open). Follow a result by keyboard and by touch. | Local filtering updates once per changed, settled query. Submitted search runs once per explicit keyboard or button submission and never on candidate selection. |
| Delay the Markdown response and follow a cross-page search result. Repeat after scrolling away during loading. Try Back and Forward. | The first visit shows the requested heading. Late rendering respects a newer reading position. History navigation preserves the intended chapter. |
| Navigate with VoiceOver on iPhone and TalkBack on Android. Check dark mode, reduced motion and focus visibility. | The drawer, close button and result links have meaningful localized names. Hidden links stay out of navigation. |

Record the route, opening mode, OS and browser versions, orientation, input method, expected result and observed result. Distinguish desktop resizing, touch emulation, simulator or emulator runs and physical phones. [Playwright WebKit](https://playwright.dev/docs/browsers#webkit) is a separate build from Safari. Mark unavailable targets unverified.

## Bundled template tests

From the skill directory, use Node.js 22+ and a trusted copy of the bundled starter. The checks execute its JavaScript.

```sh
node scripts/check-all.mjs
```

The full run includes `check-template.cjs`, the three-size screenshot checks in `check-review.mjs` and Playwright tests in Chromium and WebKit. It prepares Playwright 1.61.1 in a temporary directory and installs matching browsers as needed. Confirm both engines ran and no tests failed or were skipped.

To avoid downloads, run `node scripts/check-all.mjs --no-install` with `playwright` or `@playwright/test` available from the working directory and matching browser binaries installed. Use the script's absolute path if running from another directory. For browser tests alone, run `node scripts/check-mobile.mjs` with the same prerequisites. These exercise the bundled site over local HTTP and `file://`. Run the consuming project's own checks against its actual pages.

## Full Check Catalog

For each selected check, verify the site in the way a reader will actually open it:

- Open affected HTML pages in a browser through the project's normal preview surface. For a new site, cover every page route and each distinct shell.
- Inspect screenshots at desktop, tablet and phone widths.
- Confirm the change introduces no browser console errors or warnings; identify any existing unrelated diagnostics.
- Confirm `index.html` links to all site pages and intended Markdown support files, with shared component files omitted from the homepage file index.
- For multilingual sites, confirm root `index.html` routes `zh*` locales to `zh-TW/index.html` and all other locales to `en/index.html`.
- Confirm each locale has separate content files and that localized pages set the correct `lang` and `data-locale` attributes.
- Confirm framework text and document content both change when switching languages.
- Confirm language-switcher links map to the matching page id in the other locale.
- Confirm the `LANGUAGE` block appears below the `SITE PAGES` sidebar block.
- Confirm sidebar current-page state, page section links, and sidebar hide/show behavior.
- Scroll long pages at all three widths and confirm the top bar stays fixed, with the menu toggle and page title visible.
- Confirm both accordion buttons collapse and expand their panels. Check independent scrolling with visible headings where space permits and whole-sidebar scrolling when height is limited.
- Collapse the current-page section panel and confirm the site-page panel moves up immediately, with no empty section block left behind.
- Confirm whole-site search returns results from the inline index when opened from `file://`.
- Confirm rendered Markdown pages load local `vendor/marked.umd.js` and `vendor/purify.min.js`, render headings, lists, links, tables, and code fences, and show a clear error if a Markdown source cannot be loaded.
- Confirm syntax-highlighted pages load local highlighting assets such as `vendor/prismjs/prism-nearloop.min.js`, code blocks use `language-*` classes or Markdown fence language labels, and keywords, variables, strings, comments, numbers, and punctuation are visibly colorized.
- Confirm Markdown pages that must work from `file://` include inline `data-markdown-source` content rather than depending only on `fetch()` for a neighboring `.md` file.
- Confirm previous/next order exactly matches the requested site map.
- Confirm each content page can return to `index.html`.
- Confirm text, code blocks, tables, and buttons do not widen the page at any of the three widths.
- Run repository checks when the repo defines them.
- When source changes, confirm `.md` and safe inline JSON decode to identical text, including technical examples and trailing newlines. Exercise body-read failure fallback when modifying the loader.
- Confirm search entries point to existing pages/anchors and can find known newly added content; updating `pages` does not regenerate `searchIndex`.
- Close the mobile drawer and confirm hidden controls leave the Tab order, `aria-hidden`/`aria-expanded` agree, and focus returns to the toggle when closing from inside the drawer.
- Confirm mobile touch targets, including navigation and primary actions, measure at least 44 × 44 CSS px.
- Inspect sanitized Markdown output containing raw HTML; script/handler/unsafe-URL payloads must not execute. A parser smoke check alone does not prove sanitization.
