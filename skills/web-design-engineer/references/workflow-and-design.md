# Workflow and design guidance

Use this guide for a new interface, substantial redesign or visual review. For a local correction, follow the [design system](design-system.md) and inspect the affected interaction.

## Choose the right starting point

| Material available | What to use |
| --- | --- |
| Brief, screenshot, design file or UI kit | Extract the task, intended audience, real content, visual hierarchy and required states. A screenshot gives appearance. Clarify consequential interactions that cannot be inferred. |
| Existing product | Read the code for reusable components, tokens and behavior. Compare nearby screens for density, copy, hover, focus, motion and icon treatment. Reuse the existing implementation where it fits. |
| External references | Keep research and network-dependent resources within the approved scope. Confirm permission before adding a dependency or reusing material outside it. |
| Only a goal | State the assumptions that affect the result. Start with the shared tokens and map them to the task, content and devices. |

Ask for missing information only when the answer changes the deliverable. A ten-minute engineering presentation with a supplied project brief can proceed immediately. A request to “make a deck” without a subject needs clarification.

For substantial work, briefly explain the choices that affect the result and any missing material. A dashboard might need compact comparison rows and precise units. A marketing page might rely on a verified product image and a single signup action. Use [visual quality](visual-quality.md) for other starting points.

## Build around the user action

1. Identify the content and controls needed to complete the task. For substantial copy or imagery, record [facts and asset permissions](content-and-assets.md) before building around them.
2. For exploration, show a small viewable first pass that exposes the important design choice. For an existing app, implement the interaction in its real component. Continue to the agreed result unless the user requested a checkpoint.
3. Connect the action, its state changes and recovery. Where the destination is unknown, expose it as a required route or handler, verify the interaction with a fixture and identify the release dependency. Keep real data and submissions outside mock flows.
4. Inspect the rendered states and [review criteria](visual-quality.md#visual-review) at desktop, tablet and phone widths. Save the screenshots, repair defects and repeat the [three-size review](design-system.md#render-inspect-repair-and-repeat). Exercise the action with keyboard and pointer. Pair any [browser audit](browser-audit.md) with manual inspection of the actual task. For a reported regression, [capture the starting behavior](interface-review.md#establish-a-comparison) before editing and repeat the same steps after the fix.

For phone browsers, choose the [target environments](mobile-browser-compatibility.md) from project support and audience data. Exercise [touch and changing viewport heights](mobile-web-apps.md) with the actual controls. For a form backed by an API, follow one edit through [keyboard input](mobile-forms-and-input.md), [submission and recovery](dynamic-data-and-state.md) and [verification](mobile-testing.md). Keep unrelated surfaces out of a local fix.

## Decide what to show

- **Drafts** — Mark missing material explicitly. A labelled image slot can convey its aspect ratio. Initials can represent an unavailable avatar when derived from a supplied name.
- **Release** — Omit optional unavailable material. Use the verified product name in text if the logo is missing. Flag unresolved required facts, assets or destinations. Keep fabricated metrics, endorsements and logos out of every version.
- **Hierarchy** — Group related material with alignment, type scale and whitespace. Fix sparse pages through composition before adding content. Check the actual brand fonts, language coverage and line breaks. Use emoji as icons only where the product already does.
- **Interaction** — Make focus, pending, disabled and error states distinguishable. Use motion or effects only when they clarify a change or support the requested art direction. Check reduced motion and actual rendering costs when relevant.

Use the shared body, field and [touch target sizes](mobile-web-apps.md#make-the-task-work-by-touch) for web pages. For slides and print, start with 24px or larger text in 1920×1080 presentations and 12pt or larger print text. Check readability in the intended format.

## Compare requested variants

Keep the content and task constant. Vary a meaningful dimension such as the layout, typography or navigation. Explain the tradeoff each option exposes. Stop when the requested alternatives are usable and comparable.

- For a static comparison, use a side-by-side [design canvas](advanced-patterns.md#design-canvas).
- For a flow, let the user exercise each option in a clickable prototype. A [Tweaks panel](advanced-patterns.md#tweaks-panel-implementation) can switch variants, density or theme. Keep it hidden when closed, clear of the primary controls and out of production unless expressly requested.
