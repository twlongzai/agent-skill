---
name: apple-foundation-models-skill-legacy
description: "Implements and reviews Apple Foundation Models (FoundationModels) in SwiftUI apps targeting iOS 26 / macOS 26 or earlier and corresponding iPadOS and visionOS releases. Covers on-device LanguageModelSession, guided generation, streaming, tools and prompts. Excludes OS 27 features and UI-only changes."
---

# Apple Foundation Models (legacy)

Identify the target OS, SDK, calling code and expected model output. For mixed targets, isolate the legacy path and consult [WWDC26 session 241](https://developer.apple.com/videos/play/wwdc2026/241/) for new OS 27 features. Check each API’s actual minimum version and keep fallbacks for earlier targets.

Preserve the app’s architecture, local inference and readiness states. Add network access only for an authorized product requirement. Before adapting an excerpt, check its host dependencies, provenance and license in the [sample map](references/sample-project-map.md).

## Choose the affected behavior

| Task | Decision and evidence |
| --- | --- |
| Model unavailable | Check [availability](references/session-patterns.md#availability-gate) before generation. Map device eligibility, Apple Intelligence settings and model readiness to the appropriate UI. Verify both ready and blocked paths. |
| Session or streaming | Reuse a session for related turns. Serialize requests per session and stream only when partial output helps. Check [lifecycle and errors](references/session-patterns.md#streaming-lifecycle-and-errors) on replacement or exit. Cancel the previous task and prevent late updates from overwriting a newer result. |
| Prompt or schema | Separate stable `Instructions` from request data in `Prompt`. Use [guided generation](references/session-patterns.md#structured-generation) with `@Generable` and `@Guide` for fixed fields and counts, or `GeneratedContent` for dynamic schemas. Follow the [prompt guide](references/prompting-and-adaptation.md) to compare representative inputs on the target model, changing one variable at a time. |
| Latency or context | Inspect [transcript growth](references/session-patterns.md#transcript-and-context). Consider [prewarming](references/session-patterns.md#prewarming) only with at least a second of natural lead time. Measure the same interaction on the target device before claiming a speedup. |
| Adapter proposal | Check [adapter constraints](references/prompting-and-adaptation.md#when-to-consider-adapters). Document the remaining quality gap, compatible model version, evaluation data and deployment requirements before recommending training. |

## Verify tool actions independently

For [tool calls](references/session-patterns.md#tool-calling), enforce permissions and user authorization in app or tool code. Return compact results. Require a receipt or an app-state check before marking an action complete. Keep the input after a failed or unverified action. If the model says it added a reminder but the save timed out, report the action as unverified and reconcile the reminder store before any retry.

## Deliver

For reviews, trace the caller and report the location, evidence and user impact of each finding, or state when none was found. For implementation, build the affected target when APIs change and exercise the relevant success and failure paths. Fix regressions introduced by the change and rerun affected checks.

Report what compiled, what ran on a device and which actions were confirmed. If permissions, model readiness or host dependencies block a check, finish independent work and name the missing evidence and next check. Label untested prompt changes as unvalidated.
