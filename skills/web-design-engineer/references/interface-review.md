# Improving an existing interface

Start with the user's task and the symptom they can reproduce. Pick the relevant checks below. For a review, report the evidence and proposed fix without editing. For an implementation, replay the same steps after the change.

## Establish a comparison

Name the route, starting state, action and observable outcome. For example, after a cart refresh the pointer should still be over the same product's **Remove** button. Use a test cart. Keep the data, viewport, zoom and network profile constant between runs.

Use matching screenshots for visual differences. For a transient failure, capture a short trace, recording or sequence of frames covering the trigger. Two settled screenshots can look identical even when the button moved. Keep private data out of captures. When a baseline is unavailable, say which behavior you could verify.

## A control moves during loading or interaction

1. Reproduce at the affected widths. On a slow connection with the cache disabled, follow the initial render through font, image and data arrival. Then scroll, filter or refresh as the user would. [Some shifts after input](https://web.dev/articles/optimize-cls) are excluded from CLS. Check the actual target even with a good score.
2. Measure the loaded component with representative short, wrapped and localized content. On a second run, pause the relevant response in the project's browser harness. Compare the loaded bounding box, line count, media ratio and adjacent control positions with the loading skeleton at each breakpoint. Find the first box that changed upstream of the displaced control.
3. Reserve predictable space where it belongs. Share grid tracks and padding between placeholders and results, give media dimensions and allow long text to grow. For changing prices, [tabular digits](https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/Properties/font-variant-numeric) can align numerals. Test a change from 99 to 100 too. The extra digit still needs room.
4. Release the delayed response. Hold the scroll and pointer positions steady. If the record stays on screen, verify the original point still hits the same action for that record during and after the update. A locator that follows a moving button can hide this bug. For an empty result or a failure, check the intended empty or recovery state and watch for another row's action moving under the pointer.

In Playwright, choose a unique CSS selector for the action and record in the main document. Bring it fully into view first. This [hit test](https://developer.mozilla.org/en-US/docs/Web/API/Document/elementFromPoint) never clicks the control.

```js
async function sampleTarget(page, selector) {
  const point = await page.locator(selector).evaluate(element => {
    const box = element.getBoundingClientRect();
    return { x: box.left + box.width / 2, y: box.top + box.height / 2 };
  });
  return () => page.evaluate(({ x, y, selector }) =>
    Boolean(document.elementFromPoint(x, y)?.closest(selector)), { ...point, selector });
}
```

Call `const overRemove = await sampleTarget(page, '[data-line="42"] button.remove')` once. Assert `await overRemove()` before refresh, during loading and after the response. Use a trace to catch movement between samples. A passing sample says nothing about a disabled button or its handler.

## A keyboard user cannot finish

Start before the first control and put the mouse aside. Follow Tab and Shift+Tab through the real task. Use the keys appropriate to the widget, including arrow keys inside composite controls. Check activation, validation, correction, dismissal and a successful fixture submission. Record the key, focused element and expected destination at the first divergence.

Check visible focus at scroll boundaries and behind sticky bars. For a [modal dialog](https://www.w3.org/WAI/ARIA/apg/patterns/dialog-modal/), verify focus enters, stays inside while open and returns to the opener or a logical successor on close. Fix the native element, label, DOM order or focus management responsible. Avoid positive `tabindex` values. The [bundled audit](browser-audit.md#coverage-and-limits) samples Tab navigation and leaves task completion to the project tests.

## The next action gets lost

Rank competing elements by what they prevent someone from seeing or doing. Compare nearby screens and map one-off spacing, type and color choices to existing tokens by role. Group related values, make the main action distinct and reduce visual emphasis on secondary actions. Preserve meaningful status differences and brand choices.

Try removing a repeated slogan, decorative container or instruction that merely restates its control. Can a first-time visitor still predict the outcome, understand the units and recover from an error? Keep essential hints, visible labels, disclosures and approved copy. If removing a sentence makes the action ambiguous, improve the label or grouping first. Recheck long translations and enlarged text. Let the result determine how much to cut.

## Initial load is slow

Use comparable production builds and repeat the same [cold and warm measurements](mobile-performance.md#reproduce-the-slow-path). Record the route, compression, transferred JavaScript and font bytes, largest contentful paint (LCP) and time to complete the first important action. Separate measured results from estimates.

- **JavaScript** — Trace the largest initial bundles to their imports. A chart used only after opening a report may be a good [split point](https://web.dev/articles/reduce-javascript-payloads-with-code-splitting). Keep the initial task usable. If prefetching helps, check keyboard focus and direct touch activation as well as hover. Test slow or failed chunk loads, direct links and the first use of deferred features.
- **Fonts** — Record each font's file size and the bytes each route downloads. Inventory scripts, dynamic text, weights, variable axes and OpenType features. Preserve the agreed appearance, fallbacks and loading policy. Check the font license before creating [subsets](https://web.dev/articles/font-best-practices). Use `unicode-range` to tell the browser which characters each file covers. Retain coverage for user content beyond the initial copy. Test unseen names, Traditional Chinese, punctuation and numbers. Preload only a proven critical resource.

Compare the same views during loading and after fonts settle. Inspect differences in glyphs, wraps and control positions. Report before and after values with units and any cost shifted to a later interaction. Treat an ambitious speed target as a hypothesis until measured.

## Close the review

For a recurring problem, compare relevant fixes and [identify the state transition](dynamic-data-and-state.md#find-conflicting-states) that makes the bug possible. Test the failure and a neighboring working path. Prefer the simpler implementation when both preserve those outcomes. Keep uncertain findings separate from reproduced defects.

If asked for a handoff, include the affected files, reproduction, constraints, decision, verification command and remaining unknowns. Label planned checks separately from observed results.

These checks adapt ideas from the [AI for UI prompt collection](https://aiforui.dev/prompts).
