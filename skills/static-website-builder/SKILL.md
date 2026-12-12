---
name: static-website-builder
description: "Builds and maintains text-first static websites for docs, tutorials, knowledge bases and serialized writing. Handles reading order, local Markdown, search and language switching. Excludes prose-only edits and interactive app design."
---

# Static Website Builder

Identify the source of truth, affected pages, reading order, locales and how readers open the site. Inspect nearby HTML, styles and shared components. Keep the existing generator, framework and design system. For a new site, default to HTML, CSS and JavaScript with local dependencies. Introduce build tools, frameworks or CDNs only when already used or requested.

For advice or review alone, return the affected paths, proposed changes and a way to verify them. Leave files untouched.

## Follow the change through the site

For a local fix, edit the source and follow its dependencies. For example, when renaming an indexed heading, check its generated anchor, inbound links, section list and search result. Leave unrelated pages and styling alone.

| Change | Guidance and required result |
| --- | --- |
| New site or shared structure | Use [site authoring](references/site-authoring.md) to plan routes and share navigation. Adapt the [starter](assets/static-site-template/) only if no structure exists. Keep vendor licences and only the requested locales. |
| Layout or controls | Apply [layout and accessibility](references/layout-principles.md) to the affected elements. Keep chapters or sections easy to follow, body text at least 16px and mobile targets at least 44px. |
| Markdown or syntax highlighting | Follow [Markdown pages](references/markdown-pages.md). In the template, run `node scripts/sync-markdown.cjs <shell.html> <source.md>` from this skill directory to regenerate safe inline JSON. Rerun with `--check`. Sanitize rendered HTML with DOMPurify before insertion. |
| Language routing | Follow [multilingual sites](references/multilingual-sites.md). Localize content and controls. Switch by page ID, falling back to the destination locale's homepage if needed. |

Preserve facts, names, commands, paths, APIs, code and fence labels. Use visuals when requested or informative. Label missing material and keep unsupported claims and invented assets out of the site.

## Verify the reader's path

Choose [checks](references/verification.md) for the actual opening mode. In the starter, `pages` drives navigation and the pager. Update `searchIndex` separately. For `file://`, keep Markdown and search data inline and test without a server.

Check the changed page and relevant project tests. For new sites or shared changes, follow affected routes, inspect each distinct shell at desktop and mobile widths, and exercise navigation, focus and relevant failure paths. Run `scripts/check-template.cjs` only on trusted copies of the bundled template. It executes site code.

Fix regressions and rerun affected checks. Deliver the site or requested review with tested routes, results and any remaining blocker. If a browser or dependency is unavailable, state which behavior still needs verification. Static checks alone cannot establish rendering or sanitization.
