# Visual Quality and Optional Art Direction

Read for a new marketing site, substantial redesign or visual review. Local corrections keep the nearby design vocabulary. The brief, actual content and existing system choose the design; the following directions are starting points, not compulsory presets or a random deal.

## Choose a Direction by the Job

| Context | Material and composition to consider | Decisions to verify |
| --- | --- | --- |
| Software or developer product | A real product state or an explicitly draft UI built from supplied capabilities; a task-focused visual paired with its explanation | Can the visitor understand what the product does? Is the shown interaction supported? |
| Hardware or physical product | The actual product, details and use; a large informative photograph when available | Do images support the claimed feature, scale and variants? Are substitutes visibly identified in drafts? |
| Service or studio | Real work, people or process, with the relevant service scope and contact action | Is the evidence attributable? Does the page explain what can be commissioned? |
| Shop, cafe or place | Supplied photographs, location, offer and verified visiting/ordering information | Can a visitor find the actual next action without invented hours, prices or premises? |
| Dashboard, editor or workflow | Existing components, task density, persistent navigation, real status and error states | Does the affected task work with keyboard and pointer, including empty/loading/error states? |
| Reading site or analytical page | Readable type, navigation, figures and their captions, appropriate data density | Can readers navigate and understand the evidence without unnecessary scrolling or effects? |

For a new marketing design, state one rationale for its type, imagery, composition and interaction character. Reuse tokens in an existing app. Where exploration is requested, compare a few justified alternatives; keep the selected values in the project rather than redealing them on every edit.

An interesting layout can use proportion, text hierarchy, material and contrast. Screen-height sections, fixed navigation, unusual fonts, dark heroes, shaders and cinematic scenes are optional. A simple local business site usually benefits from its actual photographs and clear information; a technical subject does not itself require WebGL. Use meaningful figures, captions and legends wherever the subject calls for them.

## Visual Review

For substantial work, review the rendered result against five observable criteria:

1. **Purpose and action:** the visitor can identify the offer or task and its next action; links and buttons correspond to real destinations or clearly marked draft states.
2. **Hierarchy and reading:** headings, supporting copy, numbers and controls can be scanned in a useful order; approved captions and essential information remain available.
3. **Alignment and rhythm:** related content shares intentional edges and spacing; different section compositions support different content rather than repeating the same card grid mechanically.
4. **Density and material:** content height follows content, important visuals are legible at the actual rendered size, and whitespace clarifies relationships. Do not add filler imagery or sections just to meet a screen-height rule.
5. **Adaptation and feedback:** at the target widths, long labels, captions and mixed-language copy wrap; primary controls remain reachable; focus, loading, errors, themes and motion preferences work for the affected paths.

Report located observations and their impact, not a subjective showcase score. An existing brand colour, system font, asymmetric composition or static hero is not itself a defect. For a local fix, review only relevant criteria and compare with the surrounding UI.

If the main action is hard to find, [test what can be removed](interface-review.md#the-next-action-gets-lost). If the screen looks correct only after loading, [check moving controls](interface-review.md#a-control-moves-during-loading-or-interaction) and [measure the initial load](interface-review.md#initial-load-is-slow).

## Language, Media and Performance

- Prefer available brand fonts with the necessary glyphs. Verify Chinese glyph fallback, mixed-script baseline/weight and long strings; a Latin font loading successfully does not prove CJK coverage. System fonts remain a valid choice. Keep the actual text rather than shortening essential facts to pass a screenshot check.
- Give images intrinsic dimensions/aspect ratio; select appropriate source sizes and formats. Keep important hero material available without waiting for a heavy effect; lazy-load off-screen images where appropriate. Inspect both initial and settled rendering for layout shifts.
- Reuse the project's font-loading strategy. Limit new weights/files to what the content needs and retain a readable fallback. Offline or blocked fonts should not hide the text.
- Start with CSS feedback for simple state changes. Add costly blur, filters, shaders or scroll work only when their effect serves the brief and the target device can sustain it. Avoid repeated layout reads/writes inside animation loops; clean up listeners, observers and frames on unmount.
- Honour `prefers-reduced-motion`, stop nonessential automatic movement, and provide pause/stop controls for persistent motion. The [timeline host example](advanced-patterns.md#animation-timeline-engine) shows a reusable pattern; verify its integration in the actual host.
- Use existing project performance budgets. The [browser checker](browser-audit.md) supplies observations, not real-user measurements or universal asset-size budgets. Compare equivalent builds and viewports; inspect target-device behaviour when effects make it relevant.

This optional approach is informed by [Taste Skill 2.5.1](https://github.com/Leonxlnx/taste-skill/tree/d1a2bb41d927083ac7118f60cfc9cdf711810ea0/skills/taste-skill), while retaining this skill's contextual scope, brand and architecture rules.
