# Mobile Forms and Input

Use for data entry, search, sign-in or uploads. Test the controls with the phone's keyboard, autofill and actual input languages.

## Choose useful controls

- For an immediate local filter, label the search field and update results and empty-state announcements only after the text settles. A form and submit button are optional when there is no separate submit action.
- For explicit search or data submission, use a native form, visible labels, stable field names and a visible submit button. Route taps and keyboard submission through the same `submit` handler. Confirming an input method candidate must never submit.
- Choose `type` for the value, [autocomplete](https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Attributes/autocomplete) for its purpose, [inputmode](https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Global_attributes/inputmode) for the keyboard and [enterkeyhint](https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Global_attributes/enterkeyhint) for the action label. The last two are hints. Implement validation and the action separately.
- Preserve leading zeroes in identifiers with `type="text"`. Add `inputmode="numeric"` only for digits-only formats. Use `type="tel"` for phone numbers. Allow paste and password managers. For a one-time code, try `autocomplete="one-time-code"` and retain manual entry.
- Start with readable field text, for example 16 CSS px. Check focus zoom, keyboard Next and Done, native pickers and autofill on both targets. Keep values intact while moving between fields, rotating, dismissing the keyboard or returning from a picker.

## Respect input method editors

Keep the editable value and caret intact during composition. Delay formatting, remote search and disruptive validation until the text settles. Let the form handle submission. A global Enter handler can mistake selecting a Chinese candidate for confirming a transaction. Guard any custom shortcut during composition and verify candidate selection on the target keyboards.

For live search, bind this helper to one field on mount and call the returned cleanup on unmount. In a controlled component, update the draft normally and apply this guard to the search side effect. [Composition can finish or be cancelled](https://developer.mozilla.org/en-US/docs/Web/API/Element/compositionend_event). Compare the resulting value to avoid a duplicate query if a trailing [input event](https://developer.mozilla.org/en-US/docs/Web/API/InputEvent/isComposing) carries the same text.

```js
function bindLiveSearch(field, onQuery) {
  let composing = false;
  let previous = field.value;
  function start() { composing = true; }
  function publish(event) {
    if (composing || event.isComposing || field.value === previous) return;
    previous = field.value;
    onQuery(previous);
  }
  function finish(event) {
    composing = false;
    publish(event);
  }
  field.addEventListener('compositionstart', start);
  field.addEventListener('compositionend', finish);
  field.addEventListener('input', publish);
  return () => {
    field.removeEventListener('compositionstart', start);
    field.removeEventListener('compositionend', finish);
    field.removeEventListener('input', publish);
  };
}
```

Type `高雄` with a Chinese keyboard. Verify that provisional text starts no search. A live filter should update once per changed committed value. An explicit search should wait for submission and run once per submit. Test candidate selection, cancellation, paste and clear. For remote search, retry a failed query with a separate action and [ignore stale responses](dynamic-data-and-state.md).

## Recover from errors and interruptions

- For quantities, validate the entire value and test both ends of the allowed range. Where users enter full-width digits, convert just those digits in a copy for validation after composition. Keep the original draft visible. For a calculator, preserve the last valid result on errors, distinguish it from the rejected draft and verify the next valid submission updates it.
- On validation failure, preserve input, mark invalid fields with `aria-invalid` and [associate each message](https://www.w3.org/WAI/tutorials/forms/notifications/) using `aria-describedby`. Keep existing hint IDs. Focus the first invalid field or a linked error summary on submit. Clear stale errors when corrected. Check that the [keyboard and fixed bars](mobile-web-apps.md) leave the field, message and action reachable.
- Use a single submit path for tapping and keyboard submission. Show pending feedback, prevent repeated sends and reconcile an unknown outcome before offering another write. Confirm success only when the operation is confirmed.
- For uploads, offer a labelled [file input](https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Elements/input/file). Match `accept` to allowed types and keep library selection available if offering [camera capture](https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Attributes/capture). Show selected names, validate size and format for feedback, and require server validation. Handle cancellation, unsupported phone photo formats, removal, reselection and interrupted transfers. Release preview object URLs when replaced or removed.
- For live capture or location, follow the [permission and fallback guidance](mobile-browser-compatibility.md). Verify denial and return from settings without losing the draft. Use fixture files and authorised test endpoints for upload checks.
