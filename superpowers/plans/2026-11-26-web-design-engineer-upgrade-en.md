# Web Design Engineer Upgrade Implementation Plan

> **For agentic workers:** Use superpowers:subagent-driven-development for independent tasks; track progress here.

**Goal:** Keep web-design-engineer as the primary skill while adding optional art direction, factual copy and asset workflows, and runnable browser quality checks.

**Architecture:** Keep the entrypoint small and route to conditional references. Add an original, dependency-free Node/Chrome checker rather than importing Taste's kit or its opinionated finish hook. Adapt principles with source attribution; no third-party photos, fonts or logos are bundled without provenance.

**Tech Stack:** Markdown, existing JSX examples, Node.js 22+ built-ins, installed Chromium-family browser through CDP.

**Spec:** Improve the original skill with optional art direction, sourced copy/assets, automated quality checks and reusable-example fixes while preserving the supplied brand, content and framework. Concrete decisions are recorded below.

## Global Constraints

- Preserve the skill name, supported output types, existing framework/dependencies/design system, and user-provided facts/assets.
- No hard bans on fonts/colors/captions, compulsory screen-height sections, animations, static exports or automatic Stop hooks.
- Marketing art direction is optional; local fixes read and check only the affected surface.
- Do not invent hours, prices, contacts, proof, testimonials or product imagery. Record stand-ins and their replacement status.
- Browser tooling installs nothing; missing browser or incomplete checks produce an explicit unverified/error outcome, never a visual pass.
- Quality failures and advisory design findings are separate. Automated checks do not establish complete accessibility, functional flow correctness or subjective visual quality.
- New browser checks use only local files/loopback URLs by default; remote targets require an explicit CLI option and existing task authorization.
- Preserve unrelated current edits and scope repository integration to this upgrade.
- Verify the canonical skill before synchronizing an installed copy, preserving a recoverable backup and respecting the host's filesystem permissions.

## Review Focus

- A branded dashboard with system fonts/purple/captions remains valid: style preferences never become quality failures.
- Missing facts/photographs in a Traditional Chinese cafe brief stay missing or visibly identified as draft, never invented.
- Errors, unknown CLI arguments, missing browser, invalid sizes and navigation failures cannot return a false PASS.
- Local file serving cannot escape the selected root through traversal or symlinks; Chrome uses its own temporary profile and owned process cleanup.
- Browser probes report limited coverage honestly; successful probes cannot silently stand in for forms, dialogs, screen readers or real-user performance.

## Task 1: Browser quality tool

**Files:** Create `skills/web-design-engineer/scripts/audit-ui.mjs`, a focused browser probe module if useful, and `scripts/check-audit.mjs`.

**Interface:** `node scripts/audit-ui.mjs <file-or-local-url> [--root <directory>] [--sizes 1440x900,768x1024,390x844,320x640] [--out <directory>] [--json] [--chrome <path>] [--allow-remote] [--preset marketing]`. Provide `--help`. Exit 0 for completed automated checks with no FAIL, 1 for observed quality failures, 2 for setup/incomplete checks. Design advice does not change the exit code. Store machine-readable findings with check id, severity, viewport, selector, message; screenshots when an output directory is requested. Include coverage/unverified fields. Do not submit forms or click actions.

- [x] Create failing tests for argument parsing, exit status, root confinement and quality/style distinction before implementation.
- [x] Implement bounded Chrome/CDP execution, safe local HTTP serving and cleanup.
- [x] Probe rendered overflow, images, labels/control names, headings/lang/title, runtime errors/broken resources, reasonable tap targets, and measurable image/font/CLS performance observations without claiming lab-grade metrics. Include reduced-motion observation and keyboard/focus probes where supported; report remaining manual checks.
- [x] Verify against passing and failing real HTML fixtures, including a legitimate purple/system-font/caption page. No package downloads.

## Task 2: Repair reusable examples

**Files:** Modify `references/advanced-patterns.md` and relevant checks in `scripts/check-examples.mjs`.

- [x] Demonstrate the existing unassociated Tweaks labels and lack of narrow-layout adaptation as the baseline.
- [x] Give Tweaks inputs stable unique ids/label associations; make panels and comparison canvas adapt to narrow widths. Wrap the fixed-size device canvas in a responsive viewport without distorting its intended content.
- [x] Provide an explicit reduced-motion host example with an accessible manual playback control; retain the existing timeline hook's contract and checks.
- [x] Run existing behavioral checks and meaningful targeted checks. Document what still requires React/browser verification.

## Task 3: Skill workflow, content and assets

**Files:** Modify `SKILL.md`, `references/workflow-and-design.md`, `README.md`; create `references/content-and-assets.md`, `references/visual-quality.md`, `references/browser-audit.md`, and useful original structured asset/copy brief examples under `assets/`.

**Content tool:** Add `scripts/check-content.mjs <brief.json> <manifest.json> [--root <directory>] [--release] [--json]` and meaningful `scripts/check-content.test.mjs` tests. Examples under `assets/` define schemaVersion 1. Facts and primaryAction use verified/draft/missing; assets use client/licensed/stand-in/missing. Verified facts/actions require nonempty source and value/label/target. All supplied asset files must exist inside root, with source/license and meaningful alt unless decorative. Draft/missing/stand-in material WARNs during drafting; requiredForRelease unresolved material FAILs in release mode. Missing files, invalid records, unsafe paths and duplicate ids FAIL; JSON/CLI/setup errors exit 2, observed validation failures 1, completed draft validation 0. No fetching, inferred factual truth or publishing. Source references are records, not independently verified evidence. Validate locale/audience/offer/voice shape; keep unfinished example templates valid drafts.

- [x] Run an independent baseline retrieval/application scenario against the current skill before edits, recording observed gaps rather than assuming missing capabilities.
- [x] Add explicit precedence and task routing, preserving existing constraints and progressive disclosure.
- [x] Add factual copy/voice workflow, asset provenance/stand-in records, accessible labels/alt guidance and release readiness decisions; keep example data visibly fictitious and no real third-party imagery bundled.
- [x] Add optional business/page art direction, a short visual review contract, CJK/long-content handling, and contextual image/font/motion performance guidance.
- [x] Document the exact checker CLI, coverage and exit semantics after Task 1 settles; distinguish automated, visual and manual functional checks.
- [x] Attribute Taste Skill's inspiration and pinned upstream reference without claiming its scripts or assets were copied.

## Task 4: Verification and installation

- [x] Run skill-creator `quick_validate.py`, existing example checks, new audit checks and real-browser fixtures.
- [x] Independently review changed instructions and code; fix material issues and rerun affected checks.
- [x] Forward-test retrieval/application with a realistic user brief in an isolated temporary directory.
- [x] Check diff whitespace, internal links and changed-file scope.
- [x] Back up the installed web-design-engineer, synchronize this canonical directory with the required filesystem permissions, and verify exact equality.
- [x] Report changed capabilities, actual checks and remaining coverage limits.

## Execution Notes

- Baseline: existing `check-examples.mjs` passes 15 behavior checks; it does not render React or CSS.
- Implementation is scoped to web-design-engineer, its attribution/verification notes and this plan.
- Taste reference pinned to `d1a2bb41d927083ac7118f60cfc9cdf711810ea0` (2.5.1). Its code, mandatory artistic gate and asset kit will not be vendored wholesale.

## Final Verification

- Skill frontmatter/scaffold validator: passed using an existing cached PyYAML, with no installation.
- Content checker: 15 tests passed, including source/structured values, CJK alt, action links and file confinement.
- Example behavior: 18 tests passed. React 18 rendering assertions passed at 320, 700 and 1300px over loopback HTTP, including labels, responsive layout, playback and cleanup.
- Audit CLI/browser suite: 7 tests passed with real Chrome, including passing branded/captioned content, failed resources and runtime errors, computed image names, Tab-triggered HTTP errors, root confinement, blocked requests and evidence output.
- Baseline and forward application: dedicated fact/voice/asset/audit resources were missing before the update; the revised skill produced usable zh-Hant content records without invented facts.
- Independent reviews: all material workflow/example/content and browser-tool findings addressed and scoped re-review clean.
- Installed all 18 skill files and verified them byte-for-byte against canonical source. The previous installed directory was preserved in a recoverable backup.
- Limits retained: initial page-session browser sample; full interaction journeys, subjective visual quality, screen-reader conformance, worker/cross-frame activity and field performance need appropriate separate checks.
