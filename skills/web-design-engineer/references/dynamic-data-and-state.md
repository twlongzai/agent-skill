# Dynamic data and state recovery

Trace the action from the actual control through the project's router, API client and cache to the visible result. Reuse their cancellation, retry and session policies. If the integration is missing, document the required response and recovery contract. Exercise a local fixture and keep real submissions outside the test.

## Find conflicting states

When several flags disagree, list the combinations the user can actually see. For each event, record the current state, allowed next state and effect. For example, an editor that can close during a save needs to distinguish the open editor from the write in progress.

| Starting point | Event | Expected outcome |
| --- | --- | --- |
| Editing A | Submit | Mark A pending and send one write. Ignore repeated activation for that operation. |
| Saving A | Close A and open B | Keep tracking A separately. B has its own draft and feedback. |
| Editing B | A's response arrives | Reconcile A. Leave B's content, focus and save status alone. |

Test that sequence with both success and failure. Reopen A with a newer edit to catch code that matches only the record ID. Use the operation or draft version to decide which result still applies. Express mutually exclusive phases with one status where that simplifies the code. Keep independent facts separate.

If several recent fixes protect the same rule, add a regression case at the shared decision point. For many possible event orders, generate sequences and assert an invariant such as “a response for an earlier draft cannot clear a later edit.” A small reproducible counterexample is enough to justify a focused fix.

## Keep reads current

- Identify each read by account, route, filters, sort and page as applicable. Invalidate the previous request as soon as the intent changes, even before a debounce timer fires. Stop timers and cancel obsolete requests on clear, navigation or teardown.
- With [Fetch](https://developer.mozilla.org/en-US/docs/Web/API/Fetch_API/Using_Fetch), pass an `AbortController` signal where supported. Apply the project's timeout and clear any timer when the request settles. Ignore superseded reads and surface timeouts or transport failures. Check `response.ok` before parsing success data. Handle an allowed empty body and validate the response shape.
- Guard **every** UI update by the current request generation, including errors and clearing the pending state. Cancellation alone cannot order work already in progress. The [mobile fixture](../assets/mobile-flow.html) illustrates this with search results.
- Give initial loading, successful empty data, populated data and recoverable failure distinct outcomes. If valid rows remain during a refresh, label stale results and keep them scoped to the same account and query. End pending feedback on failure and offer a bounded retry for the current read. Announce meaningful status changes without moving focus on each keystroke.

Start A and then B. Complete B first, then resolve or reject A. B must remain visible. Repeat with A completing while B is pending and ensure A cannot dismiss B's progress indicator. Clear the query during a request and check that stale rows stay gone.

## Protect writes

Route tap, Enter and assistive activation through one submission path. Guard immediately against concurrent submission for the same operation and expose progress. Capture the submitted version so a late response cannot erase newer edits.

| Observed outcome | UI and recovery |
| --- | --- |
| Confirmed success | Reconcile with the returned record or refetch affected data. Invalidate affected lists and clear only the submitted draft. Show success once. |
| Validation failure or edit conflict | Retain input, associate errors with fields and offer correction or comparison with the current version. Undo optimistic changes only when they still belong to this attempt. |
| Response lost after sending, including during a network switch | Treat the outcome as unknown. Look up the operation by its server reference or reconcile authoritative state. If the service guarantees deduplication, retry the same operation with its original idempotency key and unchanged payload within the supported window. Without a safe recovery contract, show how to check the result and avoid automatic replay. |
| Expired session or lost permission | Pause protected work. Use the app's sign-in flow for expired credentials and show access denial for insufficient permission. Confirm the same account and revalidate before resuming. Never silently resubmit a pending write after sign-in. |

Aborting a browser request cannot guarantee rollback. A disabled button covers only one UI instance. Follow [HTTP retry semantics](https://www.rfc-editor.org/rfc/rfc9110.html#section-9.2.2) and verify duplicate prevention against the service contract. Test a committed write with its response dropped, as well as a request that never arrived.

## Return, resume and restore

1. Preserve meaningful navigation entries. Let the router handle Back and Forward. In a custom [History API](https://developer.mozilla.org/en-US/docs/Web/API/History_API/Working_with_the_History_API) flow, restore state on `popstate` without pushing another entry. Restore list position by record after data is ready if native restoration is insufficient. Avoid sensitive values in URLs and history.
2. Save permitted edits incrementally. On `visibilitychange` to hidden, checkpoint remaining safe state and pause unnecessary work. Use `pagehide` for additional cleanup. [Mobile termination events](https://developer.chrome.com/docs/web-platform/page-lifecycle-api) can be skipped.
3. On return to visible or [back/forward cache restoration](https://web.dev/articles/bfcache) (`pageshow` with `event.persisted`), coalesce refreshes. Guard private views during session checks, refresh stale data and resume listeners once. Also test a fresh load after tab eviction.
4. For permitted drafts, choose `sessionStorage` for small tab-scoped values, `localStorage` for small cross-session values or IndexedDB for larger structured data. Scope by account and record, validate version and expiry, and handle denied access, corrupt records and failed writes. Keep editing usable in memory and disclose unsaved changes. Clear private state on logout or account change.

## Respect the trust boundary

Keep credentials and sensitive records out of browser drafts, diagnostic logs and test artifacts. Preserve the project's cookie and [CSRF defenses](https://cheatsheetseries.owasp.org/cheatsheets/Cross-Site_Request_Forgery_Prevention_Cheat_Sheet.html). Credentialed cross-origin reads require the server to allow the specific origin and credentials via CORS. Server authorization remains necessary even when controls are hidden. To prevent XSS, treat API and [stored values](https://cheatsheetseries.owasp.org/cheatsheets/HTML5_Security_Cheat_Sheet.html) as untrusted. Render text through escaped bindings or `textContent` and use the project's sanitizer for intentional rich HTML.
