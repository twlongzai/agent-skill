# Static Website Layout Principles

Use this reference when the task changes or reviews site architecture, layout, shared components or accessibility. Use the [design system](design-system.md) for tokens and the required three-size review. These reading patterns supplement it.

Jump to [architecture](#site-architecture), [navigation](#navigation-model), [reading layout](#content-first-layout), [visual system](#visual-system), [components](#component-responsibilities), [HTML shell](#page-shell-contract), [accessibility](#accessibility) or [verification](#verification).

## Site Architecture

- Make `index.html` the canonical entrance.
- For multilingual sites, make root `index.html` the canonical language entrance and put localized content homepages under locale folders such as `en/index.html` and `zh-TW/index.html`.
- Keep site order explicit in one shared data structure.
- Keep page metadata in one shared data structure: id, href, label, title, description, and section anchors.
- For multilingual sites, key page metadata, framework strings, support files, and search indexes by locale while keeping page ids aligned across locales.
- Render shared UI from shared components: sidebar, top bar, footer, homepage file index, reading order, and previous/next pager.
- Keep the homepage file index reader-facing: show site pages and Markdown support files only, not shared implementation files.
- Keep whole-site search in an inline JavaScript index when the site must work from `file://`.
- Keep locale-specific search indexes inline when the site must work from `file://`; do not fetch external JSON just to switch languages.
- Keep content pages free of duplicated navigation markup.
- Keep localized content in separate files. Do not mix English and Traditional Chinese article content in the same HTML body unless the page itself is a language chooser.
- Keep page content as durable HTML: headings, paragraphs, lists, tables, code blocks, figures, and notes.
- When content is authored in Markdown, keep the reader-facing page as an HTML shell that renders the Markdown inside the shared layout.
- For `file://` support, put the Markdown source inline in the HTML shell with `data-markdown-source`; use `data-markdown-src` only when the site is opened through localhost or static hosting, or when an inline fallback is also present.
- Load Markdown parser and sanitizer files locally from `vendor/`, not from runtime CDNs.
- Load syntax-highlighting plugins locally from `vendor/`, not from runtime CDNs. Use language-labeled Markdown fences or `language-*` code classes so keywords, variables, strings, comments, and punctuation can be colorized by the shared theme.
- Prefer relative links so the site can work from `file://`, localhost, or static hosting.

## Navigation Model

Prefer ordinary section anchors. Test focus, scroll position and fixed-header offsets. If `scrollIntoView` also scrolls the parent of an embedded preview, target the intended container with `scrollTop` or its window with `window.scrollTo`. Keep working implementations intact.

Use a two-level navigation model:

1. Page navigation: anchors for the current page's major sections.
2. Site navigation: pages in reading order.

Expected behavior:

- Desktop: fixed left sidebar plus fixed top bar.
- On narrow screens, open a [modal drawer](mobile-reading.md#open-and-dismiss-the-menu) from a top-bar button. Provide a visible close button and support backdrop dismissal.
- The top bar stays fixed to the viewport top while the page scrolls, so the menu button and current page title remain visible. Offset page content and anchor scroll padding by the top-bar height so headings are not covered.
- Sidebar order: current-page section links first, then the full site page list, then the language switcher for multilingual sites.
- Give current-page sections and site pages separate accordion panels. When height permits, scroll each body independently with its heading fixed above it. If space runs short in landscape or with enlarged text, let the sidebar contents scroll together so both sets of links remain reachable.
- Collapsing a sidebar panel removes that panel body's scroll region from layout. The collapsed panel should be heading-only, and the next panel should move up without a retained blank section.
- Whole-site search is client-side and powered by inline `searchIndex` data in `site-components.js`.
- All pages: previous/next pager at the bottom.
- Content pages: direct return link to `index.html`.
- Homepage: file index of `Page` and `Markdown` entries plus reading order.
- Markdown-rendered pages appear in the normal page navigation with `.html` links. Raw `.md` support files appear in the homepage file index only when they should be exposed as source files.
- Multilingual pages: language switcher linking to the corresponding page id in the other locale, falling back to that locale's homepage if missing. In the sidebar, place it below the full site page list.

## Content-First Layout

For technical docs, tutorials, essays, and fiction, optimize for sustained reading:

- Make the next topic easy to find in a manual. For serialized writing, show chapter order and reading progress.
- Prefer Grid or Flexbox for layout and `text-wrap: pretty` for prose and headings where supported.
- Limit the reading column with `--reading-width` and leave `--grid-margin` on both sides.
- Use `--leading-reading` for prose and `--leading-title` for headings.
- Keep paragraphs readable; avoid full-width prose on wide monitors.
- Set localized page language explicitly: `<html lang="en">` for English and `<html lang="zh-Hant">` for Taiwan Traditional Chinese.
- Use stable type sizes with breakpoint changes instead of viewport-driven scaling.
- Keep headings large enough to create hierarchy but not so large that they feel like marketing copy.
- Use tables and code blocks with horizontal overflow protection.
- Prefer inline code backgrounds that are subtle and readable in both light and dark mode.
- Keep fenced-code color themes centralized in `site.css`, and let the highlighter add token spans after static HTML or Markdown has rendered.

## Visual System

Match the surrounding pages' color balance, type scale, spacing, radii and density. Use emoji as icons only when that convention belongs to the site. For new documentation, avoid decorative purple-pink-blue gradients and unrelated artwork that compete with the text.

Use a restrained design system:

- Background: neutral page background.
- Sidebar: slightly tinted panel distinct from content.
- Text: high-contrast foreground plus muted secondary text.
- Accent: one meaningful accent color for active nav, metadata, and key links.
- Use `--radius-control` for fields and `--radius-panel` for panels.
- Borders: use hairline borders instead of heavy shadows for documentation sites.
- Cards: use for repeated file/index entries, not for every section.
- Motion: keep transitions short and purposeful; disable them under `prefers-reduced-motion`.

Avoid:

- Decorative gradient blobs, bokeh, or unrelated background art.
- Large marketing hero sections when the site is a reference or tutorial.
- One-note palettes dominated by a single saturated hue.
- Fake stats, logos, testimonials, or decorative icon rows.
- SVG illustrations that do not add information.

## Component Responsibilities

### `design-tokens.css`

Defines the shared type, color, spacing, grid, radius, shadow, size and breakpoint tokens. The language chooser links it directly. Include it beside `site.css` for offline use.

### `site.css`

Imports the token sheet and owns the reading layout.

- base typography,
- sidebar/topbar layout,
- content width,
- tables and code blocks,
- syntax-token color variables and `.token.*` theme selectors,
- cards and file index,
- previous/next pager,
- responsive rules,
- dark mode,
- reduced motion.

### `site-init.js`

Owns only initial state that must happen before paint, such as adding `sidebar-visible` or `sidebar-hidden` to `<html>`.

Keep it tiny. Do not put component rendering here.

### `site-components.js`

Owns:

- locale-keyed page lists,
- localized framework strings,
- Markdown support file lists,
- sidebar rendering,
- top bar rendering,
- footer rendering,
- homepage file index for pages and Markdown support files,
- inline whole-site search index and results per locale,
- reading order,
- previous/next pager,
- language switcher,
- sidebar toggle behavior,
- browser-side Markdown rendering when the site uses Markdown-authored pages.
- browser-side syntax highlighting after static HTML renders and after Markdown content is inserted.

Search index entries should include `title`, `section`, `href`, and searchable `text`. Do not depend on `fetch("search-index.json")` when direct local file opening is a requirement. For multilingual sites, keep one search index per locale.

Keep the data structure easy to edit. When adding a new page, one update to `pages` should update all shared navigation.

### `vendor/`

Owns local third-party browser files required at runtime:

- `marked.umd.js` for parsing Markdown.
- `purify.min.js` for sanitizing rendered Markdown before insertion.
- `prismjs/prism-nearloop.min.js` or an equivalent local syntax-highlighting plugin for colorizing code blocks.
- third-party licenses for the vendored parser, sanitizer, and highlighter.

Do not list these files in the homepage file index.

## Page Shell Contract

Each localized HTML page should use this shape:

```html
<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Page title</title>
  <script src="../site-init.js"></script>
  <link rel="stylesheet" href="../site.css">
</head>
<body data-page="page-id" data-locale="en">
  <a class="skip-link" href="#content">Skip to content</a>
  <div data-site-sidebar></div>

  <div class="page-wrapper">
    <div data-site-topbar></div>

    <main id="content" class="content">
      <!-- page content -->
      <div data-site-pager></div>
    </main>

    <div data-site-footer></div>
  </div>
  <script src="../vendor/prismjs/prism-nearloop.min.js"></script>
  <script src="../site-components.js"></script>
</body>
</html>
```

Use `lang="zh-Hant"` and `data-locale="zh-TW"` for Taiwan Traditional Chinese pages.

Markdown-rendered pages use the same shell and add the parser, sanitizer, and a Markdown mount before `site-components.js`:

```html
<main id="content" class="content">
  <article class="markdown-page" data-markdown-page data-markdown-src="article.md">
    <script type="application/json" data-markdown-source data-markdown-encoding="json">"# Page title\n\n## Section\n\nMarkdown content goes here.\n"</script>
  </article>
  <div data-site-pager></div>
</main>
<script src="../vendor/marked.umd.js"></script>
<script src="../vendor/purify.min.js"></script>
<script src="../vendor/prismjs/prism-nearloop.min.js"></script>
<script src="../site-components.js"></script>
```

## Accessibility

- Add a skip link.
- Use semantic landmarks: `nav`, `main`, `footer`, headings in order.
- Keep the sidebar toggle as a real `button`.
- Keep `aria-current="page"` on the active page link.
- Update `aria-expanded` on the sidebar toggle and `aria-hidden` on the sidebar.
- Ensure keyboard focus is visible.
- Style hover, `:focus-visible`, active and disabled states wherever the controls support them.
- Keep closed drawer controls out of the Tab order. Restore them on opening and focus the close button. On dismissal, restore the reading position and return focus to the toggle. When navigating, follow the selected link.

## Verification

After the three-size review, select applicable checks from [verification.md](verification.md) based on changed behavior and intended opening mode. For Markdown source serialization and synchronization, read [markdown-pages.md](markdown-pages.md).
