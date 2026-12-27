---
name: web-design-engineer
description: "Designs, builds and reviews web UI for pages, dashboards, React prototypes, HTML decks, charts and animations. Improves visual hierarchy, layout stability, keyboard access and page speed. Handles responsive web apps on iPhone Safari and Android Chrome, including touch, forms, API-driven states, recovery and cross-browser testing. Uses design tokens and verifies changes with desktop, tablet and phone screenshots. Excludes native-only and backend-only work, prose edits and static documentation structure alone."
---

# Web Design Engineer

Choose by what the user needs to do, before loading references.

- Use this skill alone for an isolated UI fix or standalone tool such as a calculator, quiz or data-entry form, even on static hosting. A mobile layout, single HTML file or offline delivery alone does not require both skills.
- For Markdown chapters, navigation, language links or handbook search alone, use `static-website-builder` when available and skip this skill's references. This includes search submitted by button or keyboard.
- When a reading site also needs a tool, read both available skills before editing. Leave the reading structure, search and local delivery to `static-website-builder`. Handle the tool, validation and recovery here. Verify the path from a chapter through the interaction and back.
- Skip both web skills for data extraction or prose edits alone.

Before editing, use a separate command to read each required `SKILL.md` in full. Keep skill and reference reads separate from environment checks, including Playwright discovery. Reuse successful reads. If a combined command fails, repeat the read alone and check its exit status.

## Before every page build or edit

Read the [design system](references/design-system.md), [design tokens](assets/design-tokens.css) and any project design rules in full before writing page code, even for a small fix. This requirement and the three-size review below override older skill guidance. For a mixed site use one consistent token map. Choose the layout from the product, audience and stack. Map existing theme roles and fill gaps with the Fluent 2 defaults. Load additional guides only for the task at hand.

Identify the target screen, user action, expected result and relevant states from the brief, code and supplied assets. Inspect nearby components and tests. Preserve the project's framework, modules, dependencies and brand. Ask only when a missing decision materially affects the result and cannot be inferred.

## Choose the smallest complete change

- **Local fix** — Reproduce the problem if possible and change the affected component. For a menu hidden behind a sticky header, check stacking, clipping, keyboard access and focus on close before changing global styles.
- **New UI or redesign** — Use [workflow and design](references/workflow-and-design.md) for composition and exploration. Follow requested checkpoints. Otherwise continue from the first preview through working states and verification. Reserve variants and Tweaks for requested exploration or explicit inclusion.
- **Visual review** — Report each issue's location, reproduction conditions, effect and proposed correction. Leave code unchanged for review-only requests. Use the [visual review criteria](references/visual-quality.md) for substantial reviews and marketing pages. Treat presets as suggestions.

## Load only what the deliverable needs

| Need | Reference and decision |
| --- | --- |
| Improve an existing website or verify a UI fix | Select the relevant [interface checks](references/interface-review.md) for moving controls, loading placeholders, keyboard navigation, clutter, JavaScript or fonts. Compare the same task before and after. |
| Substantial copy, imagery or missing client material | Keep [source and asset records](references/content-and-assets.md) with confirmed facts, permissions, credits and visible draft stand-ins. Use `scripts/check-content.mjs` for the bundled record formats. Never invent proof, data or customer endorsements. |
| Standalone HTML or inline React | Use [prototype setup](references/standalone-prototypes.md) for loading order and dependency integrity. Keep pins and hashes. For `file://`, offline use or restricted network access, use verified local or embedded dependencies. |
| Prototype, deck, dashboard or animation | Select the matching [output guide](references/output-guides.md). Consult [component examples](references/advanced-patterns.md) only for a specific pattern, adapting it to the host. |
| Mobile web layout or interaction | Use [mobile layout and touch](references/mobile-web-apps.md) for browser bars, safe areas and gestures. Check [browser compatibility](references/mobile-browser-compatibility.md) when support or device capabilities vary. |
| Mobile form or editable control | Use [forms and input](references/mobile-forms-and-input.md) for soft keyboards, focus, validation and text composition. |
| Conflicting UI states, live data, mutations, navigation or resume | Use [dynamic data and state](references/dynamic-data-and-state.md) for transitions, request ordering, uncertain writes, session changes and recovery. |
| Mobile regression, release check or performance issue | Select the relevant [mobile tests](references/mobile-testing.md) and [performance checks](references/mobile-performance.md). |

Trace the primary action to its destination. If integration details are missing, specify the required route or handler and show the usable interaction up to that boundary. A disabled placeholder cannot satisfy a release requirement. Use fixtures for mock flows and confirm only observed outcomes. Publishing, external writes and real submissions require explicit authorization.

## Verify and deliver

For **every implementation**, render the affected pages and save **desktop 1440 × 900, tablet 768 × 1024 and phone 390 × 844** screenshots. Follow the [visual checks and repair loop](references/design-system.md#render-inspect-repair-and-repeat) with the project harness or [review-page.mjs](scripts/review-page.mjs). Open each image and inspect alignment, whitespace, hierarchy, overlap and overflow. Fix in-scope issues at the source without waiting for a separate request. Rebuild, recapture and inspect all three sizes after each correction. Include evidence paths and remaining limitations in the result. A missing render or visual review leaves verification incomplete.

Run relevant project checks. In a browser, exercise the primary action, keyboard path and applicable loading, empty, failure, theme or reduced-motion states. Check for overflow, broken links, script errors and differences from the brief. Compare against existing behavior before attributing a regression.

Prefer the project's browser harness or a verified Playwright installation. If needed, read [browser audit](references/browser-audit.md) before running `node scripts/audit-ui.mjs <file-or-local-url>` from this skill directory. Inspect screenshots and exercise interactions separately.

For mobile web apps, verify the affected task through its visible outcome and relevant failure or recovery path. Report desktop resizing, touch emulation, browser engine tests and real device results separately. Identify untested target browsers and versions.

Fix new failures and rerun the affected checks. If preview is blocked, run available checks and name the unverified flow and blocker. Deliver the requested artifact or review with observed results and remaining gaps, including any missing material that prevents release.

## Maintaining this skill

Use [focused checks](references/browser-audit.md#maintaining-the-checker) while editing the bundled examples or tools. Before pushing changes to this skill, run `node scripts/check-all.mjs` from this skill directory. Confirm that the final summary includes the Chrome audit and both Playwright engines with no skipped tests. This maintenance command applies only to the skill itself.
