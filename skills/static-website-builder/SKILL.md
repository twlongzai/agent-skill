---
name: static-website-builder
description: "Build, fix or review reading sites, including HTML or Markdown handbooks, documentation, tutorials, knowledge bases and serialized writing. Use for chapter navigation, book search, language links, offline delivery and mobile reading layout, including tables, typography and overflow. Excludes standalone apps, calculators and prose-only edits."
---

# Static Website Builder

**Check the command that returned this file.** A full `SKILL.md` counts only if its command completed with exit code 0. If the command failed (even a trailing `git status` reporting “not a git repository”) or cut off the file, retry only the affected required file in a fresh `cat` command before opening references or editing. Verify the retry succeeded. Never mask a failure with `|| true`.

**Read each required skill once per task.** Reuse a successful full read even if it included other files. Skip files already read successfully when switching skills, retrying or reviewing fixes.

Run Git, tool and dependency checks in separate commands from skill, design and token reads. If Git information matters, check `git rev-parse --is-inside-work-tree` on its own first. Run `git status` only inside a worktree. Continue page work in ordinary folders without initializing Git. An independent probe failure never invalidates a successful read.

Decide which skills the task requires before opening references.

- **Reading plus a tool** — Use both skills when reading content also involves a separate tool, such as switching recipes and scaling servings, or moving from a lesson to a quiz. If `web-design-engineer` is available and you lack a successful full read, read its `SKILL.md` now. Use `static-website-builder` for content and navigation and `web-design-engineer` for the interaction, validation and recovery. Test the path from the text to the tool and back. If the other skill is unavailable, follow project conventions.
- **Reading and finding content** — Use this skill alone, including for a small layout fix in an existing handbook. Chapter links, drawers, language switches, search buttons and tables of facts all serve reading. Keep responsive design, visual review and overflow fixes here.
- **Standalone tool or unrelated UI fix** — Use `web-design-engineer` when available and skip this skill's references. Static hosting, offline use and a single HTML file do not make a tool a reading site.
- Skip both web skills for data extraction or prose edits alone.

## Before every page build or edit

Read the [design system](references/design-system.md), [design tokens](assets/static-site-template/design-tokens.css) and any project design rules in full before writing page code, even for a small fix. This requirement and the three-size review below override older skill guidance. For a mixed site use one consistent token map. Choose the layout from the product, audience and stack. Map existing theme roles and fill gaps with the Fluent 2 defaults. Load additional guides only for the task at hand.

Identify the source of truth, affected pages, reading order, locales and how readers open the site. Inspect nearby HTML, styles and shared components. Keep the existing generator and framework. For a new site, default to HTML, CSS and JavaScript with local dependencies. Introduce build tools, frameworks or CDNs only when already used or requested.

For advice or review alone, return the affected paths, proposed changes and a way to verify them. Leave files untouched.

For direct `file://` use, bundle required scripts, styles, fonts and images locally. Inline them for single-file delivery. Keep required offline features usable without a CDN or server. Test offline reopening of a hosted site and PWA installation separately when requested.

## Follow the change through the site

For a local fix, edit the source and follow its dependencies. For example, when renaming an indexed heading, check its generated anchor, inbound links, section list and search result. Leave unrelated pages and styling alone.

| Change | Guidance and required result |
| --- | --- |
| New site or shared structure | Use [site authoring](references/site-authoring.md) to plan routes and share navigation. Adapt the [starter](assets/static-site-template/) only if no structure exists. Keep vendor licences and only the requested locales. |
| Layout or controls | Apply [layout and accessibility](references/layout-principles.md) to the affected elements. Keep chapters or sections easy to follow, body text at least 16px and mobile touch targets at least 44 × 44 CSS px, including navigation and primary actions. |
| Mobile reading or navigation | Follow [mobile reading](references/mobile-reading.md) for short screens, touch, search during text composition, delayed section links and returning to a chapter. |
| Markdown or syntax highlighting | Follow [Markdown pages](references/markdown-pages.md). In the template, run `node scripts/sync-markdown.cjs <shell.html> <source.md>` from this skill directory to regenerate safe inline JSON. Rerun with `--check`. Sanitize rendered HTML with DOMPurify before insertion. |
| Language routing | Follow [multilingual sites](references/multilingual-sites.md). Localize content and controls. Switch by page ID, falling back to the destination locale's homepage if needed. |

Preserve facts, names, commands, paths, APIs, code and fence labels. Use visuals when requested or informative. Label missing material and keep unsupported claims and invented assets out of the site.

## Verify the reader's path

For **every implementation**, render the affected pages and save **desktop 1440 × 900, tablet 768 × 1024 and phone 390 × 844** screenshots. Follow the [visual checks and repair loop](references/design-system.md#render-inspect-repair-and-repeat) with the project harness or [review-page.mjs](scripts/review-page.mjs). Open each image and inspect alignment, whitespace, hierarchy, overlap and overflow. Fix in-scope issues at the source without waiting for a separate request. Rebuild, recapture and inspect all three sizes after each correction. Include evidence paths and remaining limitations in the result. A missing render or visual review leaves verification incomplete.

Choose [checks](references/verification.md) for the actual opening mode. Prefer the project's browser harness or a verified Playwright installation. In the starter, `pages` drives navigation and the pager. Update `searchIndex` separately. For `file://`, keep Markdown and search data inline and test without a server.

Check the changed page and relevant project tests. For new sites or shared changes, follow affected routes, inspect each distinct shell at all three widths, and exercise navigation, focus and relevant failure paths. Run `scripts/check-template.cjs` only on trusted copies of the bundled template. It executes site code.

Fix regressions and rerun affected checks. Deliver the site or requested review with tested routes, results and any remaining blocker. If a browser or dependency is unavailable, state which behavior still needs verification. Static checks alone cannot establish rendering or sanitization.

When maintaining the bundled starter, run [the full template checks](references/verification.md#bundled-template-tests). Verify the consuming site's own paths separately. Distinguish emulated browsers, simulators and physical phones in results.
