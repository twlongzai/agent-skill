---
name: static-website-builder
description: "Builds and maintains text-first static websites for docs, tutorials, knowledge bases and serialized writing. Handles reading order, local Markdown, search, language switching and mobile reading on iPhone Safari and Android Chrome. Applies design tokens and checks rendered pages on desktop, tablet and phone. Excludes prose-only edits and interactive app design."
---

# Static Website Builder

Choose by what readers do, before loading references.

- For Markdown chapters, navigation, language links or handbook search, use this skill alone. A search field with a submit button still belongs to the handbook.
- For a standalone calculator, quiz, data-entry workflow or isolated UI fix, use `web-design-engineer` when available and skip this skill's references. A mobile layout, single HTML file or offline delivery alone does not require both skills.
- When a reading site also needs a tool, handle the text, navigation, search and local delivery here. Read `web-design-engineer` once if available for the tool, validation and recovery. Otherwise follow the project's UI conventions. Test the path from a chapter to the tool and back.
- Skip both web skills for data extraction or prose edits alone.

Before editing, use a separate command to read each required `SKILL.md` in full. Keep skill and reference reads separate from environment checks, including Playwright discovery. Reuse successful reads. If a combined command fails, repeat the read alone and check its exit status.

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
