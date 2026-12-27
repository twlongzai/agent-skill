# Web design system and visual checks

Read this guide, the [token sheet](../assets/static-site-template/design-tokens.css) and the project's current design rules **before every page build or change**, including a local patch. This guide takes precedence over older skill defaults. Follow explicit user requirements. Keep the project's stack and map existing brand and component values to these roles. Avoid unrelated restyling.

## Choose the layout for the task

Identify the product, audience, primary action, content density and stack from the brief, real pages, components and styles. Choose one base system for the whole product, including tools embedded in reading sites. Record the reason, any overrides and the states to check in a short work note. Keep an established product system when it covers the roles below. Fill gaps with the shared defaults.

These skills serve readers of multilingual offline documents and people using forms, dashboards and prototypes. Their common base is **Fluent 2**, implemented with local CSS custom properties. Its [layout guidance](https://fluent2.microsoft.design/layout) covers single-column reading, multi-column workspaces and a 4px spacing scale. Its [global and alias tokens](https://fluent2.microsoft.design/design-tokens) let HTML and component frameworks share decisions without a UI library. The values below are project choices. Borrow specific patterns when the task calls for them.

| Task | Apply | Check on the rendered page |
| --- | --- | --- |
| Read a chapter or find a section | [Apple HIG layout](https://developer.apple.com/design/human-interface-guidelines/layout) informs ordering, alignment, grouping and safe areas. Give the article one column. Move secondary navigation into a drawer when it crowds the text. | Keep the current heading visible under fixed bars. Test long translations and enlarged text. A short link list should end after its last item. |
| Complete a form or switch panes | [Material 3 Expressive](https://m3.material.io/blog/building-with-m3-expressive) uses color, shape and type to direct attention. Give the next action the strongest contrast. [Adapt panes](https://developer.android.com/codelabs/adaptive-material-guidance) as space changes. | Preserve the draft and focus when panes stack. Show pending, error and recovery with text. Keep focus, hover, pressed, selected and disabled states distinct. |
| Compare records | Use [Carbon spacing](https://www.carbondesignsystem.com/building-blocks/foundations/spacing/overview) to distinguish dense rows from section breaks. Follow the [data table](https://www.carbondesignsystem.com/building-blocks/core/components/data-table/guidelines) pattern for headers, selection and disclosure. | Match header and row density, align numeric columns with tabular digits, label units, and keep the row key visible. Confine horizontal scrolling to the table region. Retain access to every column and action. |

## Use one set of tokens

Load the sheet before component styles, inline it for a single file, or bind the roles to the host theme. Scope imports or use existing equivalents in a mature app. Keep project overrides with the project's tokens. Use the same roles for new components, generated markup, fallback states and subsequent fixes. Do not add a network dependency.

| Role | How to use it |
| --- | --- |
| Type | Use `--font-sans` or `--font-mono`, `--type-body` at 1rem, `--type-title`, `--type-section` and `--type-subtitle` for descending headings. Reserve label and caption sizes for supporting text. Use `--leading-reading` for articles and `--leading-body` for controls. Check CJK and Latin glyphs. |
| Color | Pair `--text` and `--muted` with `--bg` or `--panel`, and `--on-accent` with `--accent`, hover and pressed fills. Check both themes, the focus ring, input boundary, selected surface and danger text. Never rely on hue alone. |
| Space | Use `--space-4` to `--space-12` inside related groups, 16–24px between groups and 32–64px between sections. Use 2, 6 and 10px for optical corrections. Let the parent own the gap so adjacent margins do not double it. |
| Grid and breakpoints | Use the table below. For panels use `repeat(var(--grid-columns), minmax(0, 1fr))`. Cap prose at `--reading-width`, forms at `--form-width` and dashboards at `--workspace-width`. A reading column can span the grid. |
| Radius and shadow | Use `--radius-small` for inline code, `--radius-control` for fields and `--radius-panel` for containers. Start flat, use `--shadow-panel` for a raised surface and `--shadow-drawer` for an overlay. |
| Components | Use `--size-control` (48px) as a minimum for fields and primary buttons. Keep touch targets for navigation and actions at least `--size-touch` (44px) in both dimensions, including wide coarse pointers. Use compact 36px controls for precise pointers only. Rows can start at 40px or 32px for dense read-only data. Let wrapped labels and touch actions increase row height. |

| CSS width | Columns | Gutter / outer margin | Title | Required capture |
| --- | ---: | --- | --- | --- |
| Below 640px | 4 | 12 / 16px | 2rem | Phone 390 × 844 |
| 640 to below 1024px | 8 | 16 / 24px | 2.25rem | Tablet 768 × 1024 |
| 1024px and up | 12 | 24 / 32px | 2.5rem | Desktop 1440 × 900 |

Use `--grid-gutter` and `--grid-margin` for responsive spacing. CSS media conditions need literal thresholds. Keep them and any pre-paint JavaScript in sync with `--breakpoint-tablet` and `--breakpoint-desktop`. When changing a threshold, test just below and at it as well as the three captures. Test touch separately from width.

## Render, inspect, repair and repeat

1. For an existing defect, capture the starting state when reproducible. Implement the change in the source and rebuild the actual output. Use the real opening mode, route, locale and representative test data. Keep private data out of evidence.
2. **Render and save screenshots at all three sizes** for each changed page and affected shared layout. Wait for fonts and the expected content. Capture relevant interaction states, such as an open drawer, search result or validation error. Use the project harness or the [capture script](../scripts/review-page.mjs) below. Inspect below the fold too.
3. **Open the images.** Compare headings, first action, alignment, grouping and empty space across all widths. Trace a misplaced edge to its grid track or padding. Check long labels, clipping, overlap, fixed bars and scroll boundaries. Compare computed styles with the chosen tokens. Exercise the real keyboard, pointer and touch paths. A clean geometry report alone cannot establish visual quality.
4. **Fix confirmed problems automatically within the requested scope.** The agent edits the owning source or token. The capture script only collects evidence. For example, release a fixed height that clips translated labels, use shrinkable grid tracks for overflow, remove a duplicate section gap or demote a competing action. Never hide overflow globally, shrink all text or delete essential content to make a check pass.
5. Rebuild, recapture **all three** in a fresh directory and open the new images after every repair. Repeat until the affected task works and the images have no unresolved defects. For a genuine blocker, report the exact unverified page, state and reason. For review-only requests, leave source untouched. Report routes, sizes, image paths, findings, fixes, retest results and remaining limits. Distinguish browser emulation from physical devices.

### Capture a local page

Use Node.js 22+ from a trusted directory with Playwright or @playwright/test and matching Chromium installed. The helper accepts a local HTML path or a loopback HTTP(S) URL. Use trusted pages with disposable data. Page scripts run on load. Use the project's own harness for authorized external assets, authenticated journeys or post-action states.

```sh
node <skill>/scripts/review-page.mjs ./dist/index.html --out ./output/home-01
node <skill>/scripts/review-page.mjs http://127.0.0.1:5173/search --ready '[data-state="results"]' --out ./output/results-01
```

Choose a fresh output directory outside published assets for each route and pass. Use a unique visible CSS selector for `--ready` on asynchronous pages. Check `review.json` and the PNGs. Exit 0 means capture and automated checks completed without a measured failure. Exit 1 means a defect was detected. Exit 2 means setup or coverage was incomplete. Resolve warnings by inspecting the relevant content. If capture is unavailable, use another real browser and retain equivalent evidence.
