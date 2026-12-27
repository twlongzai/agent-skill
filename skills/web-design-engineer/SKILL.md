---
name: web-design-engineer
description: "Design, build or review interactive web apps, forms, calculators, dashboards, prototypes, charts, HTML decks, animations and general site UI. Use for interaction, validation, recovery, accessibility and responsive UI fixes. Excludes reading-only handbook and documentation layout, chapter navigation, document search, prose edits, backend-only and native-only work."
---

# Web Design Engineer

**Check the command that returned this file.** A full `SKILL.md` counts only if its command completed with exit code 0. If the command failed (even a trailing `git status` reporting “not a git repository”) or cut off the file, retry only the affected required file in a fresh `cat` command before opening references or editing. Verify the retry succeeded. Never mask a failure with `|| true`.

**Read each required skill once per task.** Reuse a successful full read even if it included other files. Skip files already read successfully when switching skills, retrying or reviewing fixes.

Run Git, tool and dependency checks in separate commands from skill, design and token reads. If Git information matters, check `git rev-parse --is-inside-work-tree` on its own first. Run `git status` only inside a worktree. Continue page work in ordinary folders without initializing Git. An independent probe failure never invalidates a successful read.

Decide which skills the task requires before opening references.

- **Reading plus a tool** — Use both skills when reading content also involves a separate tool, such as switching recipes and scaling servings, or moving from a lesson to a quiz. If `static-website-builder` is available and you lack a successful full read, read its `SKILL.md` now. Use `static-website-builder` for content and navigation and `web-design-engineer` for the interaction, validation and recovery. Test the path from the text to the tool and back. If the other skill is unavailable, follow project conventions.
- **Reading and finding content** — For a handbook, tutorial or documentation site, use `static-website-builder` alone when available and stop here. This includes visual fixes to headings, tables, mobile overflow, navigation and document search, even when search uses a submit button.
- **Apps and general web UI** — Use this skill alone for standalone tools, forms, dashboards and UI fixes outside reading sites. A calculator or quiz is still a tool when delivered as one offline HTML file.
- Skip both web skills for data extraction or prose edits alone.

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
