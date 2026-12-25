# Mobile Web App Layout and Interaction

Use for a page or task running in iPhone Safari or Android Chrome. Start with the [supported browsers](mobile-browser-compatibility.md) and the real component. Keep device frames in design previews.

## Fit the visible screen

- Keep one viewport declaration with `width=device-width, initial-scale=1`. Preserve pinch zoom and text enlargement. Let the document scroll unless the task needs a dedicated scroll region. When a data table needs horizontal scrolling, keep it local to the table. Check long labels and mixed scripts in both orientations.
- Let content set the height. If the page must fill the screen, use `min-height` so long content can grow. Choose `100svh` for a stable minimum with browser controls expanded, or `100dvh` when the layout should follow the moving toolbar. A plain `100vh` can extend below the visible area. See [viewport units](https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/Values/length).
- Use `viewport-fit=cover` only for intentional edge-to-edge layouts. Keep backgrounds full width and protect content at the top, bottom and both sides. Assign each inset to one container. Check the [iPhone safe areas](https://webkit.org/blog/7929/designing-websites-for-iphone-x/) and [Android gesture navigation bar](https://developer.chrome.com/docs/css-ui/edge-to-edge) after rotating and scrolling.

For an existing floating action at the physical bottom right, keep ordinary offsets as fallbacks. This example preserves a gap beyond both insets. Allow space in the scrollable content for the actual control, its gap and the bottom inset. If it obscures a field or grows too large at increased text sizes, move the action into the document flow.

```css
.floating-action {
  position: fixed;
  right: 1rem;
  bottom: 1rem;
  right: calc(env(safe-area-inset-right, 0px) + 1rem);
  bottom: calc(env(safe-area-inset-bottom, 0px) + 1rem);
}
```

Opening the keyboard can shrink the [visual viewport](https://developer.mozilla.org/en-US/docs/Web/API/VisualViewport) while the layout viewport stays the same. Neither safe-area insets nor `dvh` guarantee that a focused field stays visible. Test the [last field, its errors and the submit button](mobile-forms-and-input.md) with the keyboard open. If an overlay must track the visible area, feature-detect `window.visualViewport`, handle its scroll and resize events, account for offsets and zoom, and remove listeners on teardown. A height change alone cannot identify a keyboard.

## Make the task work by touch

- Use a link for navigation and a button for an action. Handle ordinary activation once through `click`. Keep actions available without hover, a long press or a precise swipe.
- On new mobile static sites, give navigation and primary controls a hit area of at least 44 × 44 CSS px in both orientations. For other mobile UI, follow the project's [size conventions](workflow-and-design.md#decide-what-to-show) or start at 44 × 44 CSS px. Inspect actual hit areas and the spacing between adjacent controls.
- For a custom drag, use Pointer Events. Track the initiating pointer, handle `pointercancel` and lost capture, and discard an interrupted move without committing it. Scope [touch-action](https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/Properties/touch-action) to the gesture surface. For a horizontal drag, `pan-y pinch-zoom` leaves vertical scrolling and zoom to the browser. Keep edge navigation and browser Back usable.
- Give a sortable list **Move up** and **Move down** buttons or another [single-pointer alternative](https://www.w3.org/WAI/WCAG22/Understanding/dragging-movements.html). Check the resulting order and focus after both a drag and a tap.

## Keep overlays and feedback accessible

Use the project's accessible [modal dialog](https://www.w3.org/WAI/ARIA/apg/patterns/dialog-modal/) for a blocking bottom sheet. Give it a name and a visible close button, move focus inside, contain Tab navigation, make the background inert and let long content scroll inside. Test Escape, dismissal and reopening. Restore scroll position and focus to the opener or the next logical control. A nonmodal disclosure should expose its expanded state and leave the rest of the page operable.

With VoiceOver on iPhone and TalkBack on Android, follow the reading order, open and close the overlay and listen for changed state or results. Announce meaningful asynchronous updates once through an appropriate status region. Check enlarged text, visible keyboard focus, and reduced motion on the same path. Record [which checks ran on each device](mobile-testing.md).
