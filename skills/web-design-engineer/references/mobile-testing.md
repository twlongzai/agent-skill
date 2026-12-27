# Testing a mobile web task

Choose checks for the changed path. Name the action, starting data, expected visible result, side effect count and relevant failure case. Use a disposable fixture or an authorized test environment. A real browser can still submit a real order. Keep credentials and private data out of evidence.

## Choose the evidence

For Playwright, start in the project's test directory or a trusted directory where the package has already worked. In a separate command, check whether Node can resolve `playwright` or `@playwright/test` there. A lookup miss in a temporary site only describes that environment. Record it separately from skill reads. Use another available harness where appropriate and mark any required checks that could not run as unverified. Package discovery alone does not verify browser launch.

| Level | How to test | What to report |
| --- | --- | --- |
| Layout and rendered state | Use the project's existing checks or the [Chrome audit](browser-audit.md#mobile-emulation-and-asynchronous-pages). Set representative CSS sizes. Add `--mobile` for touch emulation, `--require-visible` for an expected state and `--fail-on-api-error` for an expected successful load. | Report the actual options, findings and unverified steps. Width alone tests desktop layout. Visibility does not establish that a button can be tapped. |
| Automated journey | Exercise the app in Chromium and WebKit with [mobile profiles](https://playwright.dev/docs/emulation). Use touch activation, accessible names and controlled responses. Assert the resulting data, URL, focus and number of writes where relevant. | Record the engine, profile and tested flow. [Playwright WebKit](https://playwright.dev/docs/browsers#webkit) uses its own build. An iPhone profile cannot establish Safari compatibility. |
| Target browsers | Repeat the relevant tasks in Safari on iPhone and Chrome on Android across the [support range](mobile-browser-compatibility.md). Simulators and emulators help isolate browser behavior. Identify them explicitly. | For physical tests, record the device, OS, browser version, keyboard or assistive technology, orientation and result. Mark unavailable targets unverified. |

Use [Safari Web Inspector](https://webkit.org/web-inspector/enabling-web-inspector/) or [Chrome remote debugging](https://developer.chrome.com/docs/devtools/remote-debugging/) on authorized test devices to inspect layout and network events. Repeat timing-sensitive paths without the inspector attached. Use [performance traces](mobile-performance.md) for slow interactions.

## Acceptance cases

Run both target browsers for a dual-platform release review. For a focused correction, select the relevant rows and a neighboring working path. Use the project's own expected states and support policy.

| Exercise | Evidence of success |
| --- | --- |
| Scroll the address bar in and out, rotate, zoom and increase text size. Open the last editable field and trigger its validation error. | The field, message and submit action remain reachable without losing edits. Fixed controls clear the safe areas and keyboard. Check again after dismissal. |
| Compose Chinese text, select a candidate, cancel, paste, clear and submit using the phone keyboard and a tap. | No partial query or accidental submission. Each intended submission occurs once. Verify with the actual input method. |
| Swipe a row, scroll vertically, cancel a drag and use edge Back. Open and dismiss a sheet. | Scrolling and browser navigation survive. The background stays still for a modal. Focus returns to the opener. A simple tap alternative works. |
| Use VoiceOver on iPhone and TalkBack on Android. Navigate by controls and activate the main action. | Names, roles and order are meaningful. Errors and changed results are announced without unexpected focus jumps. |
| Delay search A, resolve B first, then return a result or error for A. Try an empty result, a 503 and a timeout. | Only B owns its data and loading indicator. Empty and failure states differ. Explicit retry keeps the current query and can succeed. |
| Double tap a write, interrupt the test connection after it reaches the service, then resume. | Verify the server-side count or mock ledger. An unknown result stays unconfirmed until reconciled. No automatic duplicate or fabricated success. |
| Open a detail view, go Back and Forward, switch apps and return. Test a restored page and a fresh load after eviction. Expire the test session or switch accounts. | Restore the appropriate list, scroll and permitted draft. Recheck stale data and permissions. No other account's data, duplicate listeners or silent replay. |
| Deny camera or location, cancel selection and return from settings when in scope. | The supported fallback or explanation remains usable. The draft survives and resources are released. |

For each run, record **build · environment and versions · steps and data · expected · observed · pass/fail/unverified · evidence or blocker**. Empty fields are not passes. Separate fixture, project, simulator and physical-device results.

## Maintain the bundled example

For the [full pre-push check](browser-audit.md#maintaining-the-checker), run `node <skill>/scripts/check-all.mjs`. It includes both engines and the other maintenance checks. The commands below run only the Playwright portion.

The [book search fixture](../assets/mobile-flow.html) loads [local tokens](../assets/design-tokens.css) and uses synthetic titles and in-memory saves. Keep both files together. Try `海`, `山` or a missing title. The [optional suite](../scripts/check-mobile.mjs) exercises the fixture and the [live search example](mobile-forms-and-input.md#respect-input-method-editors). It accepts no app URL. The following command uses Node.js 22+, a local `playwright` or `@playwright/test` package and its matching Chromium and WebKit binaries from the repository root.

```bash
node skills/web-design-engineer/scripts/check-mobile.mjs
```

The script resolves the package from the **current working directory**. An isolated test directory can instead invoke the script by absolute path. Use existing tooling when possible. For a separate temporary setup with authorized downloads, run the following from the repository root in a POSIX shell.

```bash
skill="$PWD/skills/web-design-engineer"
work="$(mktemp -d)"
(
  set -e
  cd "$work"
  export PLAYWRIGHT_BROWSERS_PATH="$work/browsers"
  npm install --prefix "$work" --no-save --no-audit --no-fund --ignore-scripts playwright@1.61.1
  ./node_modules/.bin/playwright install --only-shell chromium webkit
  node "$skill/scripts/check-mobile.mjs"
)
```

Remove the temporary directory after the run. The suite makes no app submissions and blocks HTTP(S) from the fixture. A missing dependency or engine makes the run incomplete. Check both engine results before reporting success.

The tests verify layout width, a touch pointer event and synthetic text composition. Controlled promises exercise 503 recovery, response ordering and repeated taps. In the consuming project, replace fixture responses with the project's test API or [request mocks](https://playwright.dev/docs/mock), wait for the user-visible outcome and count actual requests. Exercise navigation, real keyboards, permissions, lifecycle and server reconciliation separately.
