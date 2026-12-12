---
name: swiftui-expert-skill
description: "Builds, fixes and reviews SwiftUI views, state flow, navigation, layout, accessibility and rendering performance. Covers requested or existing Liquid Glass styling. Excludes Swift logic and model prompts unrelated to the UI."
---

# SwiftUI implementation and review

Identify the affected view, expected user interaction and observed behavior. Check supported platforms, minimum OS versions, Swift version and actor isolation in the project. If project settings are missing, state assumptions that affect the solution. Respect existing architecture and deployment targets.

## Follow the affected interaction

Trace the event from its control through state changes to the rendered result. Select only the references needed for that path.

| Symptom or change | Decisions and checks |
| --- | --- |
| Stale data, reset draft or misplaced selection | Trace [state ownership](references/state-management.md). Keep owned state private. Use plain or observable inputs for live reads and bindings for writes. Distinguish a one-time draft from synchronized input. For [dynamic lists](references/list-patterns.md), reorder or filter rows and check that state follows stable IDs. |
| Sheet, save or route | Check [presentation and navigation](references/sheet-navigation-patterns.md). For example, a failed save should leave the draft visible and allow retry. Dismiss after confirmed success or explicit cancellation. |
| Visual or accessibility issue | Use [layout and controls](references/layout-best-practices.md), [scrolling](references/scroll-patterns.md) or [localized text and search](references/text-formatting.md). Exercise the affected sizes, access methods and content in a preview or on a device. |
| Slow updates or stale async results | Follow [performance and cancellation](references/performance-patterns.md) or [image loading](references/image-optimization.md). Exercise loading, success, failure, input changes and cancellation where relevant. Guard against late results from noncooperative or detached work. Profile before claiming gains. Consider downsampling only when image decoding is a concrete concern. |
| Refactor | Preserve identity when [extracting views](references/view-structure.md). Keep `body` focused on presentation. For multi-step business operations or data access, use [feature boundaries](references/scalable-architecture.md) proportionate to the change. |
| API or styling change | Check [API availability](references/modern-apis.md). Prefer Observation for supported new UI models, isolate mutations appropriately and keep compatible legacy code outside migration scope. Limit [Liquid Glass](references/liquid-glass.md) to explicit requests and maintenance of existing uses. Check helper declarations and fallbacks on every supported platform. |

## Deliver and verify

For a review, report findings with a code location, evidence, user impact and suggested correction. Leave the code unchanged unless edits were requested. Use the [review guide](references/review-guide.md) for a broad review. Distinguish API preferences from documented deprecations.

For an implementation, run the smallest relevant project build or test under the project’s concurrency settings. Replay the interaction, including the failure that motivated the fix. Repair regressions from the change and rerun those checks. Report the outcome and checks performed. Where a build, preview, device or profile is unavailable, identify the specific unverified behavior and how to check it.
