---
name: web-design-engineer
description: "Build or improve interactive front ends: pages, dashboards, React prototypes, HTML slide decks, CSS/JS animation, UI mockups, data visualization, and design systems. Not for backend-only tasks."
---

# Web Design Engineer

Build usable, visually coherent web deliverables that meet the brief. In an existing repository, preserve its framework, dependencies, file layout, and design system. This skill applies to visual implementation and review, not unrelated backend or data-processing work.

## Choose the Needed Guidance

| Task | Read / do |
| --- | --- |
| Local UI correction | Inspect the affected component, nearby styles, and relevant checks. Make the smallest complete change; no new design system, variants, or whole-app audit is required. |
| New design, substantial redesign, or visual review | Use [workflow and design](references/workflow-and-design.md) for context, composition, exploration, and collaboration. |
| New marketing site or a substantial visual review | Also use the relevant parts of [visual quality](references/visual-quality.md) for optional art direction and observable review criteria. |
| New copy, image selection, or missing client material | Use [content and assets](references/content-and-assets.md) for sourced facts, voice, licences, stand-ins, and reusable JSON briefs. |
| Automated rendered-page checks | Use [browser audit](references/browser-audit.md) for the bundled Node/Chrome checker, coverage, exit codes, and manual follow-through. |
| Standalone HTML / inline React prototype | Use [standalone prototypes](references/standalone-prototypes.md) for script loading, verified CDN examples, and file organization. These rules do not replace an app's module system. |
| Prototype, HTML deck, dashboard, or animation | Read only the relevant section of [output guides](references/output-guides.md). |
| Reusable component example | Use the contents of [advanced patterns](references/advanced-patterns.md) to find the needed slide, frame, timeline, theme, or chart example. Adapt its stated host assumptions. |

Read supporting material only when the task needs it. For an existing text-first documentation site, preserve its navigation and content structure; a visual task does not authorize a framework or site-architecture migration.

## Resolve Conflicting Guidance

The user's brief, verified content, and existing architecture and brand govern implementation. Meet the affected surface's functional and accessibility requirements within that scope. Treat aesthetic presets as optional suggestions: retain valid brand colours, system fonts, captions, content-driven section heights, and existing motion conventions. Another design skill's starter, font list or checker does not authorize replacing these choices, forcing static export, or adding effects. Explain an actual incompatibility instead of silently changing the brief.

## Constraints That Apply Throughout

- Follow the user's requested scope, supplied assets, and design system. Ask only for missing decisions that materially affect the result and cannot be inferred.
- Preserve real content and facts. Do not invent data, logos, testimonials, or proof. Label missing assets and data clearly.
- For substantial copy or asset work, keep a fact sheet and asset manifest with sources, missing decisions, licence/credit requirements, and stand-in status. Unconfirmed prices, hours and contacts stay unconfirmed; a polished draft is not permission to invent them.
- Keep network-dependent assets within existing authorization. Preserve pinned dependencies and integrity checks; use verified local resources when a CDN cannot be used.
- Font, color, and layout suggestions are contextual. Prioritize readability, language coverage, accessibility, and brand fit over a blanket aesthetic ban.
- Add variants or a Tweaks panel only when useful for requested exploration; do not add them to production UI without a request.
- Preserve user-requested checkpoints. Otherwise continue from a first pass through the agreed implementation and relevant verification without asking permission at every reversible step. This does not authorize publishing, external writes, or unrelated changes.

## Completion and Failure Handling

Define success from the requested deliverable: a local fix corrects the affected behavior; a new artifact includes its agreed content, states, and usable interaction paths; a review returns located findings with impact.

For changed code, run the project's relevant checks and inspect affected UI when a browser is available. Select target viewports and keyboard/focus, loading/error, theme, and motion checks according to the change. Look for overflow, broken links, script errors, inaccessible controls, and unintended differences from the brief. Do not require every page or every possible state for a local change.

Use the project's browser harness when it already covers the task. Otherwise the optional `node scripts/audit-ui.mjs <file-or-local-url>` supplies rendered-page checks without package installation; see [browser audit](references/browser-audit.md) before running it. For structured content records, `node scripts/check-content.mjs <brief.json> <manifest.json> --root <project>` validates provenance fields and draft/release readiness without fetching sources. A successful automated run covers only its reported checks; visually inspect screenshots and exercise the affected interaction paths separately. Design advice does not become a quality failure, and incomplete checks never become a visual pass.

Fix failures caused by the change and rerun affected checks. Distinguish existing unrelated console warnings from new problems. If a browser, dependency, or preview is unavailable, use meaningful static checks, explain the blocker and the unverified behavior, and do not report a visual pass. Stop retries when the same external limitation persists without a new remedy.

Deliver the requested result with a short account of what changed, what was actually checked, and any remaining limitations. A placeholder first pass or subjective showcase score is not the completion criterion.

## Maintaining the Examples

For changes to the timeline or slide code, run `node scripts/check-examples.mjs`. It checks deterministic behavior without a browser; rendered interaction and React integration still need a browser check when affected.

For changes to the audit tool run `node scripts/check-audit.mjs` and its documented real-browser fixtures; for content validation run `node --test scripts/check-content.test.mjs`. Keep the coverage limitations in [browser audit](references/browser-audit.md) accurate. These script paths are relative to this skill folder; use absolute paths when running from a consuming project.
