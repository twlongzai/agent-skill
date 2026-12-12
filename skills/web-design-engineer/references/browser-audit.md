# Browser Audit

Read before using the bundled checker. Prefer the consuming project's browser/interaction harness when it already covers the task. This optional tool fills a practical gap for a standalone page or project without such a harness; it does not install dependencies, alter app code, submit forms or enforce an artistic house style.

## Run Against What a Browser Can Open

Requires Node.js 22+ with built-in WebSocket and an installed Chrome, Edge or Chromium. Use `--chrome` for a nonstandard browser path. Existing frameworks keep their usual dev server or build output; no static-export migration is required.

```bash
node <skill>/scripts/audit-ui.mjs --help
node <skill>/scripts/audit-ui.mjs ./dist/index.html --root ./dist --out ./output/ui-audit
node <skill>/scripts/audit-ui.mjs http://127.0.0.1:5173/ --sizes 1440x900,768x1024,390x844,320x640 --out ./output/ui-audit --json
```

For file input, set `--root` to the built/static site's root so absolute asset URLs resolve correctly. The file server is local and confines reads to that root, including symlinks. Supply compiled output for a framework; the checker does not transpile source files. For a local correction, choose the affected page and relevant sizes rather than auditing the entire app.

By default both the target and fetched resources must be local/loopback. Remote targets, redirects and external assets require `--allow-remote` and existing authorisation for the network access. A blocked request observed in the attached page session is reported as incomplete coverage. The rejecting proxy also applies to off-session traffic, but worker, pop-up and cross-frame runtime/network activity is not fully attributed by the probe and remains unverified. Do not remove dependency integrity or fetch unrelated assets to make a check green. Never use a personal browser profile; the tool creates and cleans up its own temporary profile and owned browser process. Browser launch may require the host's normal sandbox permission.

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

Run the checks for the changed component. Audit changes need both the CLI tests and the browser fixtures. Keep coverage notes aligned with the observed results. For record validation, run the content tests. For slide or timeline changes, run the example checks and verify affected rendering and React integration in a browser.

```bash
node <skill>/scripts/check-audit.mjs
node <skill>/scripts/check-audit.mjs --browser --chrome "/path/to/Chrome"
node --test <skill>/scripts/check-content.test.mjs
node <skill>/scripts/check-examples.mjs
```

The first command runs browserless setup/CLI tests and skips browser fixtures. Add `--browser` to exercise passing/failing rendered pages, evidence output, network limits and file confinement; `--chrome` is optional when a supported browser is detected automatically. Unit/record/example checks are not a substitute for running the tool against the affected served page. No new package should be installed merely because a browser is unavailable; report that limitation and use meaningful available static checks.
