# Browser Audit

Read before using the bundled checker. Prefer the consuming project's browser/interaction harness when it already covers the task. This optional Chrome tool can supply screenshots for the [required three-size review](design-system.md#render-inspect-repair-and-repeat). Include `--out` and all three sizes. It does not install dependencies, alter app code or submit forms.

## Run Against What a Browser Can Open

Requires Node.js 22+ with built-in WebSocket and an installed Chrome, Edge or Chromium. Use `--chrome` for a nonstandard browser path. Existing frameworks keep their usual dev server or build output; no static-export migration is required.

```bash
node <skill>/scripts/audit-ui.mjs --help
node <skill>/scripts/audit-ui.mjs ./dist/index.html --root ./dist --out ./output/ui-audit
node <skill>/scripts/audit-ui.mjs http://127.0.0.1:5173/ --sizes 1440x900,768x1024,390x844,320x640 --out ./output/ui-audit --json
```

For file input, set `--root` to the built/static site's root so absolute asset URLs resolve correctly. The file server is local and confines reads to that root, including symlinks. Supply compiled output for a framework; the checker does not transpile source files. For a local correction, check the affected page at all three sizes and any width needed to reproduce the defect.

By default both the target and fetched resources must be local/loopback. Remote targets, redirects and external assets require `--allow-remote` and existing authorisation for the network access. A blocked request observed in the attached page session is reported as incomplete coverage. The rejecting proxy also applies to off-session traffic, but worker, pop-up and cross-frame runtime/network activity is not fully attributed by the probe and remains unverified. Do not remove dependency integrity or fetch unrelated assets to make a check green. Never use a personal browser profile; the tool creates and cleans up its own temporary profile and owned browser process. Browser launch may require the host's normal sandbox permission.

## Mobile Emulation and Asynchronous Pages

Use a read-only route with known test data. Loading a page can run its own scripts. Choose a selector that appears only after the expected state is rendered. For example, a search fixture might expose `data-state="results"` on its results list.

```bash
node <skill>/scripts/audit-ui.mjs http://127.0.0.1:5173/search --mobile --sizes 390x844,360x800 --dpr 2 --require-visible '[data-state="results"]' --fail-on-api-error --out ./output/mobile-audit --json
```

- **Device settings.** The default is desktop Chromium at device pixel ratio (DPR) 1, even for narrow windows. `--mobile` enables Chromium mobile layout and touch emulation with DPR 2. It keeps the same size list unless you pass `--sizes`. Use `--dpr` only with `--mobile` and choose a decimal value from 1 to 4. A 390×844 CSS viewport at DPR 2 produces a 780×1688 PNG named `390x844.png`. Allow for pixel rounding at fractional DPR. With `--out`, each scaled width and height is rounded up for a 24 million pixel limit per image. Use separate output directories for different profiles.
- **Visible state.** `--require-visible` works independently of `--mobile`. After the usual 400 ms settling delay following page load, the checker polls the main document for up to five additional seconds before sampling. At least one matching element must have positive width and height and pass Chromium's `checkVisibility()` with CSS visibility and opacity checks enabled. A missing or hidden match yields `FAIL`. Invalid selector syntax yields `ERROR`. Other findings are still collected. A match can be offscreen or obscured. This check does not scroll, tap, validate the content or prove task completion.
- **API failures.** `--fail-on-api-error` raises observed Fetch and XMLHttpRequest HTTP errors (400 or higher) and uncancelled network failures from `WARN` to `FAIL`. The checker cannot infer expected error responses. Use the default warning policy when testing an intentional error state. It does not wait for network idle, require a request, inspect response payloads or catch all late failures. Service workers are bypassed.

When these options are used, compare the requested `options` in the JSON report with each viewport's `observations`. The optional `mobile` record includes the measured DPR, touch points, pointer and hover media queries, viewport metadata and visual viewport width. Compare this with `layout.viewportWidth`. A missing or empty viewport meta tag triggers a warning in mobile mode. The `requiredVisible` record reports the selector, visibility and wait time. In strict API mode, `apiRequests` counts observed Fetch and XMLHttpRequest entries, including requests still in flight.

Mobile mode retains the desktop browser and user agent. Confirm the primary journey separately in iPhone Safari and Android Chrome, including touch gestures, on-screen keyboard, browser bars, device rotation and background recovery when relevant. Report the actual device and browser versions or mark the untested paths explicitly.

## Results and Evidence

Default viewports are `1440x900,768x1024,390x844,320x640`; a run accepts up to twelve distinct sizes from 1 to 4096 CSS pixels per dimension. `--out` saves `audit.json` and viewport PNGs; use a task-specific output directory outside distributable app assets. `--json` emits the machine-readable report on stdout. Findings identify `checkId`, `severity`, `viewport`, `selector` when applicable, and `message`; coverage, remaining unverified items and elapsed time travel with the report.

| Exit | Meaning | Next action |
| --- | --- | --- |
| 0 | Requested automated checks completed without observed FAILs; warnings/advice may remain | Read findings, inspect screenshots, and finish the relevant manual checks |
| 1 | Observed quality failures | Fix new failures caused by the change and rerun the affected checks |
| 2 | Setup, navigation or coverage was incomplete | Explain the blocker and unverified behaviour; do not report a visual pass |

Exit 2 takes precedence when a run has both observed failures and incomplete coverage; the report retains both kinds of finding.

`FAIL` covers observable quality faults. `WARN` and `ADVICE` call for review, and `ERROR` means a check could not complete. `--preset marketing` adds advisory composition cues; it never makes a font, colour, caption, static hero, section height or missing effect a quality failure. The report's `status` is `pass`, `fail` or `unverified`, not an automatic permission to publish.

## Coverage and Limits

The probe checks the rendered page for overflow, failed images/resources, basic names/labels and heading/language metadata, runtime errors, and selected touch/focus/motion observations. Its actual `coverage` and `unverified` fields define what ran at each viewport. Image/font/layout-shift observations describe this local run, not real-user performance, a complete Core Web Vitals assessment, or GPU frame-rate measurements. See `--help` and the report for supported checks; do not describe planned checks as executed ones.

Automated names/labels and a limited keyboard probe do not establish accessibility conformance. Contrast over complex backgrounds, meaningful alternative text, full keyboard task completion, modal focus trapping/return, screen-reader reading order, menus, validation and successful real form submission still need appropriate manual/project checks. The checker does not follow every link, click buttons or exercise all application states. Reduced-motion observations cannot prove that every scripted or scroll-triggered effect rests.

After a successful run:

1. Open the screenshots and inspect the relevant [visual criteria](visual-quality.md#visual-review), initial/settled layouts, long content and supplied assets.
2. Exercise the affected paths and actual states using the project's tools. Check focus visibility/occlusion, labels, error association and dialog/menu behaviour when present. Avoid sending real messages or orders just to verify a mockup.
3. Compare existing and changed behaviour so unrelated baseline issues are distinguished from regressions. Confirm the page agrees with its sourced fact/asset records.
4. Report what changed, exact automated checks/viewports, actual manual checks, and remaining limits. No Stop hook, arbitrary retry gate or subjective score is required.

## Maintaining the Checker

Before pushing changes to this skill, run `node <skill>/scripts/check-all.mjs`. It runs all 61 checks across examples, content, Chrome (with `--browser`), page capture and [both Playwright engines](mobile-testing.md#maintain-the-bundled-example). Only a final pass and exit code 0 indicate a complete run. Skips, cancellations, pending tests, missing results and setup failures block a pass.

Use Node.js 22+, npm and a supported Chrome executable. Pass `--chrome "/path/to/Chrome"` if needed. The runner installs Playwright 1.61.1 temporarily and caches the matching browsers. Use this mode when downloads are authorized. Pass `--no-install` to use the current directory's existing Playwright package and browser binaries without installation. Keep the individual checks below for diagnosis.

For changes to the mobile book search fixture or its Playwright suite, run the [cross-browser fixture checks](mobile-testing.md#maintain-the-bundled-example). They use separate browser dependencies. The Chrome audit below remains independent of Playwright.

Run the checks for the changed component. Audit changes need both the CLI tests and the browser fixtures. Keep coverage notes aligned with the observed results. For record validation, run the content tests. For slide or timeline changes, run the example checks and verify affected rendering and React integration in a browser.

```bash
node <skill>/scripts/check-audit.mjs
node <skill>/scripts/check-audit.mjs --browser --chrome "/path/to/Chrome"
node --test <skill>/scripts/check-content.test.mjs
node <skill>/scripts/check-examples.mjs
```

The first command runs browserless setup/CLI tests and skips browser fixtures. Add `--browser` to exercise passing and failing rendered pages, mobile emulation, scaled screenshots, delayed and hidden controls, API errors, network limits and file confinement. Use `--chrome` when automatic detection cannot find the intended browser. Run the tool against the affected served page as well. If a browser is unavailable, report that limitation and use meaningful available static checks without installing new packages just for this audit.
