# Mobile reading on iPhone Safari and Android Chrome

Start with a real route. For example, open a chapter, search for a Chinese heading, follow the result, then go Back. Check the site's actual delivery mode. A desktop `file://` test covers the inline source path. If readers open a downloaded folder on a phone, verify that the intended app can open the page and load its neighboring files.

Use the project's minimum and current OS and browser versions. If there is no support policy, report the versions tested and leave the minimum open. Check CSS, JavaScript syntax and browser APIs separately. Keep essential links usable with baseline styles. Use feature detection for enhancements and test the fallback.

## Fit the available height

- Use one viewport declaration with `width=device-width, initial-scale=1`. Preserve pinch zoom and text enlargement. Wrap long labels and confine horizontal scrolling to wide tables or code blocks.
- Let articles grow and scroll. For a full-height area, choose [viewport units](https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/Values/length) according to the task. Use `100svh` for a stable minimum with browser bars expanded or `100dvh` to follow the moving bars. Keep a usable fallback.
- Use `viewport-fit=cover` only for an intentional edge-to-edge layout. Account for [iPhone safe areas](https://webkit.org/blog/7929/designing-websites-for-iphone-x/) and the [Android gesture bar](https://developer.chrome.com/docs/css-ui/edge-to-edge) on the affected edges. For example, add `env(safe-area-inset-bottom, 0px)` to the bottom gap once. Keep the fixed header, content offset and anchor scroll padding in sync.
- Test the sidebar with search results visible. If the header, search and language switch crowd out the chapter and page links, let both panels grow to their contents and scroll together below the close button. Retain independent scrolling and sticky panel headings where they fit.

## Open and dismiss the menu

Use links for destinations and buttons for actions. Give navigation and primary controls a hit area of at least 44 × 44 CSS px on phones, including wide landscape screens. Measure the tappable area around each icon and check for overlap. Consider [coarse pointers](https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/At-rules/@media/any-pointer) separately from the layout breakpoint. Preserve normal scrolling, zoom and browser edge gestures. Provide a tap path for every action.

Give a [modal drawer](https://www.w3.org/WAI/ARIA/apg/patterns/dialog-modal/) a localized name and a visible close button. Move focus inside, contain Tab and Shift+Tab, make the [background inert](https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Global_attributes/inert) and prevent the article from scrolling underneath. Keep the opener's original screen position clear of unrelated actions.

Support dismissal by close button, backdrop and Escape. Restore the reading position and focus to the opener. When following a link, let its destination take precedence. Release modal behavior on transition to a persistent desktop sidebar. Preserve the desktop visibility preference across mobile use.

## Search with the keyboard open

Use a visible label and readable input text. Keep the caret and draft intact while choosing a candidate. Track `compositionstart` and [`compositionend`](https://developer.mozilla.org/en-US/docs/Web/API/Element/compositionend_event), respect `isComposing` and defer results and empty-state announcements during composition. Keep each result a keyboard-accessible link with a meaningful name.

- **Instant local filtering** — The starter filters its inline index as the reader types. No submit button is required. Compare the settled value with the previous query so cancellation or a trailing `input` event cannot duplicate a search.
- **Submitted search** — Provide a native form, a stable input `name` and a visible submit button. Handle the form's `submit` event once for both keyboard and tap. Choosing an input method candidate with Enter must not trigger a search.

Try queries with no matches, one match and several matches. Check that old links disappear after a new search, all matching chapters are reachable and clearing the query restores the expected view.

The keyboard can shrink the [visual viewport](https://developer.mozilla.org/en-US/docs/Web/API/VisualViewport) while the layout viewport stays the same. Test whether the field, results and close button remain reachable. If a fixed drawer needs to follow the visible area, feature-detect `visualViewport`, account for offsets and zoom, and clean up resize and scroll listeners on close. A height change alone cannot identify the keyboard.

## Reach the intended chapter

Follow a chapter link with Enter as well as by touch. Check that keyboard navigation continues at the destination. For a same-page link, a heading or section with `tabindex="-1"` can receive focus without adding a Tab stop. After a scripted chapter change, move focus to the new heading when needed. Keep focus in the search field during live filtering.

Prefer native links. When a hosted Markdown page loads asynchronously, the browser may look for a fragment before its heading exists. After sanitizing and inserting the article, assigning IDs and laying out code, resolve the pending fragment against the rendered document. Handle encoded Chinese IDs, missing headings and malformed escapes safely. Keep the heading below the fixed bar. Skip a late jump if the reader has already scrolled or changed destinations.

Preserve browser history and scroll restoration. Test Back, Forward, returning from another app and a fresh reload separately. On a [back/forward cache restore](https://web.dev/articles/bfcache), avoid repeating initial navigation or registering listeners twice. Keep navigation functional if saving a sidebar preference fails.

For a long manual, measure first render and search response with representative content. Check repeated filtering and syntax highlighting on the slower target device before changing the index or loading strategy. Retest both hosted and local opening modes when supported.
