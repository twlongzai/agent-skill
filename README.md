# Agent Skills

This repository collects reusable skills for Codex, Claude Code and Claude Cowork, Gemini CLI and Google Antigravity, and GitHub Copilot. Each skill follows the open Agent Skills format: a folder under `skills/` with a required `SKILL.md` and optional references, assets, scripts, or agent-specific metadata.

The canonical copy of every skill lives under `skills/`. Install or link those folders into the discovery directory used by your agent; do not maintain separate edited copies for each product.

The instructions are maintained for **GPT-6 Astra, GPT-6 Sol, and GPT-6 Luna** as the agents using these skills. This scope does not replace the Apple on-device models discussed by the Foundation Models skill. The other installation guides below describe portable packaging, not validation of other models.

Each `SKILL.md` provides task routing, essential constraints, and completion criteria. Read detailed references only for the task at hand. A local correction does not require a new architecture, every reference, or a full-project audit. Keep useful examples and operational safeguards even when simplifying an entrypoint.

## Installation and Usage

Choose your agent and language. Each guide includes project and personal installation, configuration, verification, invocation examples, updates, and removal.

| Agent | English | 繁體中文（台灣） |
| --- | --- | --- |
| OpenAI Codex | [Codex guide](docs/CODEX-en.md) | [Codex 安裝與使用](docs/CODEX-tw.md) |
| Claude Code or Claude Cowork | [Claude guide](docs/CLAUDE-en.md) | [Claude 安裝與使用](docs/CLAUDE-tw.md) |
| Gemini CLI or Google Antigravity | [Gemini and Antigravity guide](docs/GEMINI-en.md) | [Gemini 與 Antigravity 安裝與使用](docs/GEMINI-tw.md) |
| GitHub Copilot | [Copilot guide](docs/COPILOT-en.md) | [Copilot 安裝與使用](docs/COPILOT-tw.md) |

The shared `name` and `description` frontmatter is intentionally portable. Files under a skill's `agents/` directory are optional product metadata; an agent that does not recognize one of those files can ignore it and still use the skill through `SKILL.md`.

## Skills

| Skill | Purpose |
| --- | --- |
| [`skills/apple-foundation-models-skill-legacy`](skills/apple-foundation-models-skill-legacy/SKILL.md) | Helps build, review, and refactor legacy Apple Foundation Models features in SwiftUI apps for iOS 26 / macOS 26 or earlier only. |
| [`skills/macos-gcp-incident-response`](skills/macos-gcp-incident-response/SKILL.md) | Guides authorized macOS malware investigations and related Google Cloud credential or billing abuse, with evidence preservation and approval-gated response. |
| [`skills/macos-media-library`](skills/macos-media-library/SKILL.md) | Guides photo and video inventory, verified copy into one folder, and development of a native SwiftUI macOS library app. |
| [`skills/macos-photos-video-covers`](skills/macos-photos-video-covers/SKILL.md) | Finds, improves, and restores video covers in Photos.app, with local frame analysis and concurrency sized to available memory. |
| [`skills/static-website-builder`](skills/static-website-builder/SKILL.md) | Builds text-first sites with HTML, CSS and JavaScript. Includes a reusable template with local Markdown, multilingual search and navigation for desktop, iPhone Safari and Android Chrome. |
| [`skills/swiftui-expert-skill`](skills/swiftui-expert-skill/SKILL.md) | Guides SwiftUI implementation, review, architecture, state management, performance, and modern API usage. |
| [`skills/web-design-engineer`](skills/web-design-engineer/SKILL.md) | Guides visual and interactive front-end work for pages, prototypes, dashboards, slide decks, UI mockups and mobile web apps in iPhone Safari and Android Chrome. |
| [`skills/write-like-human`](skills/write-like-human/SKILL.md) | Guides drafting, rewriting, polishing, summarizing, tone adaptation, and prose review so writing stays natural, specific, and credible. |

The Apple Foundation Models skill is limited to iOS 26 / macOS 26 or earlier. This is a limit on the skill's guidance; each API still has its own minimum OS requirement. For new features in iOS 27 / macOS 27, refer to [What's new in the Foundation Models framework — WWDC26 session 241](https://developer.apple.com/videos/play/wwdc2026/241/).

Choose by the requested work:

- Use `macos-gcp-incident-response` for explicitly authorized macOS investigations and related Google Cloud credential or billing abuse. The skill does not itself authorize access, containment, or communications.
- Use `macos-media-library` to preview or consolidate media from selected local, external, or cloud sources, or to build a SwiftUI app for an existing media folder.
- Use `macos-photos-video-covers` to find or replace video poster frames in Photos.app.
- Use `static-website-builder` for handbooks, tutorials and other reading sites. Its [mobile reading guide](skills/static-website-builder/references/mobile-reading.md) covers touch navigation, short screens, Chinese search input and delayed chapter links. Keep the project's existing tools and structure.
- For a [mobile site with both reading and interaction](docs/mobile-web-skills.md), either skill can bring in the other. In a recipe handbook, `static-website-builder` handles chapters, search and local files. `web-design-engineer` handles portion calculations, validation and error recovery. A standalone calculator only needs the latter, even on static hosting.
- For mobile web apps, use `web-design-engineer` for [touch and safe areas](skills/web-design-engineer/references/mobile-web-apps.md), [forms and input methods](skills/web-design-engineer/references/mobile-forms-and-input.md), [API state and recovery](skills/web-design-engineer/references/dynamic-data-and-state.md), [browser support](skills/web-design-engineer/references/mobile-browser-compatibility.md) and [performance](skills/web-design-engineer/references/mobile-performance.md). Native-only and backend-only tasks stay outside this skill.
- Use `apple-foundation-models-skill-legacy` for Foundation Models integration targeting iOS 26 / macOS 26 or earlier; add `swiftui-expert-skill` when the work also needs SwiftUI-specific state, layout, navigation, or rendering guidance.
- Use `write-like-human` for an actual prose drafting or editing task. A small correction may leave already suitable wording unchanged.

Combine skills only when their distinct capabilities help the request. Shared constraints may intentionally appear in independently installable skills; do not remove them solely because another skill contains similar wording.

## Maintaining the skills

| Decision | How to apply it here |
| --- | --- |
| When should the skill trigger? | Lead the description with the task and distinguish the closest alternative. An offline manual and an interactive dashboard need different guidance. |
| Which details are needed now? | Keep essential decisions in the entrypoint. Link the relevant section for paths such as streaming, localization or restoring a batch. |
| How much discretion is safe? | Leave tone and composition flexible. For external effects, identify the authorized target, previous state, verification and recovery path. |
| What counts as done? | Check the primary outcome and the relevant failure path. Fix new regressions, rerun checks and identify unverified work. |

Run `python3 evals/check.py` with PyYAML to check the packages and fixtures, then test selection and behavior separately.

## Verification and Limitations

Completion depends on the requested outcome and the affected behavior. Run relevant available checks, fix failures caused by the change, and report checks that could not run. Static inspection is not a browser pass, a snippet parse is not a full app build, and a model response is not proof that a tool action succeeded.

The static-site assets are a reusable template with local dependencies. The Apple examples include host-dependent excerpts, not complete buildable applications; consult their [sample map](skills/apple-foundation-models-skill-legacy/references/sample-project-map.md) for dependencies, provenance, and limits. Browser/OS compatibility and device behavior must be checked in the consuming project.

Maintenance checks do not establish faster execution or better output from Astra, Sol, or Luna. Compare representative tasks separately on each model before claiming a model-specific improvement. Preserve a recoverable copy before replacing or removing existing skill files.

### Design tokens and visual checks for web pages

Before every page build or edit, read the design guide for [reading sites](skills/static-website-builder/references/design-system.md) or [interactive UI](skills/web-design-engineer/references/design-system.md), the linked CSS tokens and the project's own design rules. Both skills use Fluent 2 as a base for spacing, responsive layout and component roles. Map the roles to the product's brand and existing stack.

After implementation, open desktop (1440 × 900), tablet (768 × 1024) and phone (390 × 844) screenshots. Inspect alignment, whitespace, hierarchy, clipping and the primary task. The agent fixes the source and repeats all three captures until the affected page works. Report any remaining gaps.

For local pages, use the project harness or either skill's `review-page.mjs` with Node.js 22+, Playwright and its Chromium browser. The helper writes PNGs and `review.json`. Use a fresh directory per run and open the images even when the command succeeds.

```sh
node skills/static-website-builder/scripts/review-page.mjs skills/static-website-builder/assets/static-site-template/zh-TW/markdown.html --ready 'main h1' --out /tmp/handbook-review-01
node skills/web-design-engineer/scripts/review-page.mjs skills/web-design-engineer/assets/mobile-flow.html --ready '#query' --out /tmp/search-review-01
```

Each skill can be installed alone. Maintain the [tokens](skills/web-design-engineer/assets/design-tokens.css), design guide, capture script and capture tests in `web-design-engineer`. Review the static copy for local changes, then run `python3 evals/sync_web_design.py --write` to refresh it. The [package check](evals/check.py) fails on drift. Run both complete suites after changing shared files.

### Using both mobile web skills

The [joint guide](docs/mobile-web-skills.md) follows a reader from a search result to a calculator and back. Local filters can update as the reader types. Searches that wait for submission need a native form and a visible submit button. Both should wait for Chinese text composition to finish. On new mobile static sites, give navigation and primary actions at least 44 × 44 CSS px of touch space. Bundle required resources locally for direct file opening and test hosted offline access separately.

If Codex opens both skills for a single task, [group the installed packages by task](docs/mobile-web-skills.md#give-codex-the-task-type-before-it-opens-a-skill) to make the distinction visible in the initial skill list. This keeps both names and requires no configuration change. For guidance specific to one website, you can also copy this optional [project rule](docs/mobile-web-project-rules.md) into its `AGENTS.md`. Keep existing project instructions.

> Choose web skills by the task. For reading sites with chapters, navigation, search or language links, use only `static-website-builder`. For standalone tools, forms or UI fixes, use only `web-design-engineer`. Use both when a reading site also needs a tool. Mobile, single-file and offline delivery alone do not require a second skill. Skip both for data extraction or prose edits alone. Before editing, read each required skill in full once. Keep Git, tool and dependency checks in separate commands. Reuse a full read from a command that exited 0, even if it included other files. If a command failed or cut off a required file, retry only files without a successful full read. Open only relevant references.

A failed `git status` or [Playwright lookup](evals/README.md#check-browser-behavior) can invalidate a combined command even if the full skill appeared first. [Check the worktree separately](docs/mobile-web-skills.md#keep-environment-checks-separate) when Git information is needed.

To [test automatic selection in Codex](evals/README.md#test-both-web-skills-in-codex), use Python 3.11+, Git and a signed-in Codex CLI. The live check uses **19 model sessions**. Choose a new output directory to keep evidence.

```bash
python3 evals/check_web_activation.py --output-dir /tmp/mobile-web-results
```

By default, the runner stages both skills in fresh projects. To [test the installed skills](evals/README.md#compare-installed-skills-inside-and-outside-git), run it separately with `--installed git` and `--installed non-git`. Each of three mixed tasks and three single-skill tasks runs three times, plus one data-only control. All seven first attempts and twelve repeats must pass. Only successful commands that return the full instructions before the first write count. The control allows neither skill. The default run omits the project rule. To test it separately, add `--project-rules` and use a different output directory.

Check `metrics.exact_once` in the [report](evals/README.md#read-the-evidence) to see how often Codex read just the required skills once each before editing. The report separates strict pass results from first choices, extra or repeated reads, reference reads and CLI token counts, including cached and uncached input. It also records redacted command summaries, invalid outputs and changes to the active configuration. Duplicate skill overrides apply only to the test processes. The runner never writes the user configuration.

Run `python3 -B -m unittest discover -s evals -p 'test_web*.py'` and `node --test evals/test_run_web_flows.mjs` for the offline evaluation tests. Run both suites below for the bundled code. Review the generated HTML before [checking all 18 sites in Chromium and WebKit](evals/README.md#check-browser-behavior). The 36 browser results are separate from the 19 activation results.

### Static Website Builder template checks

Run the [complete check](skills/static-website-builder/scripts/check-all.mjs) from the repository root when maintaining the bundled starter.

```bash
node skills/static-website-builder/scripts/check-all.mjs
```

The **54 tests** include 27 template checks, 3 screenshot checks and 12 browser tests each in Chromium and WebKit. They cover local HTTP and `file://`, both locales, touch dismissal and focus, rotation, large text, Chinese composition events, delayed Markdown headings, sanitization, inline fallback, history and desktop navigation. A missing engine, failed test or skipped check makes the command fail.

Use Node.js 22+ and npm. The runner prepares Playwright 1.61.1 in a temporary directory, caches matching browser binaries and removes the temporary directory afterward. To avoid downloads, add `--no-install` from a directory with `playwright` or `@playwright/test` and both browsers already installed. With those dependencies, `node skills/static-website-builder/scripts/check-mobile.mjs` runs just the browser tests.

The tests exercise the starter. Follow the [phone checklist](skills/static-website-builder/references/verification.md#phone-checks) on the actual site for the supported Safari and Chrome versions, the phone keyboard, VoiceOver and TalkBack. Report emulation, simulators and physical devices separately.

### Web Design Engineer pre-push check

Before pushing changes to `web-design-engineer`, run this command from the repository root.

```bash
node skills/web-design-engineer/scripts/check-all.mjs
```

It runs all **61 tests** in sequence, including 18 example checks, 15 content tests, 11 Chrome audit checks with `--browser` enabled, 3 screenshot checks and 14 Playwright tests (7 Chromium and 7 WebKit). The [runner](skills/web-design-engineer/scripts/check-all.mjs) stops at the first unsuccessful suite. Only a complete run prints the final pass total and exits with code 0. Missing prerequisites, failed, cancelled, skipped or pending tests and incomplete counts return a nonzero exit code.

Use Node.js 22+, npm and an installed Chrome, Edge or Chromium. Add `--chrome "/path/to/Chrome"` for a nonstandard executable. The command prepares Playwright 1.61.1 in a temporary directory, downloads missing browser binaries to the Playwright cache and removes the temporary directory afterward. The first run needs access to the package and browser downloads. It leaves the repository dependencies unchanged.

To use existing dependencies without downloading anything, add `--no-install`. Run from a directory with `playwright` or `@playwright/test` and matching Chromium and WebKit binaries. Use the script's absolute path when running outside the repository. Both modes require all four test groups. This is a manual command and does not install a Git hook.

### Focused checks

For development, these individual checks require Node.js and no package installation. The last command skips browser tests and covers only part of the pre-push check.

```bash
node skills/static-website-builder/scripts/check-template.cjs
node skills/web-design-engineer/scripts/check-examples.mjs
node --test skills/web-design-engineer/scripts/check-content.test.mjs
node skills/web-design-engineer/scripts/check-audit.mjs
```

They exercise source synchronization, navigation/search contracts, failure handling, timeline/slide behavior, content-record validation and audit-tool behaviour. The audit checker also has real-browser fixtures; see [browser audit](skills/web-design-engineer/references/browser-audit.md) for prerequisites, exact coverage and limitations. The web-design skill includes reusable [content and asset records](skills/web-design-engineer/references/content-and-assets.md) and optional art-direction guidance, without changing a consuming app's design system or framework. These checks do not replace relevant browser-flow or Swift project checks. The static-site skill also includes `sync-markdown.cjs` to safely regenerate a specified HTML shell's inline Markdown; see its `--help` and the skill's Markdown reference before use.

The entrypoint and routing approach follows [OpenAI's guidance on rethinking skills and prompts](https://developers.openai.com/blog/rethinking-skills-and-prompts-for-gpt-6-astra), with detailed support retained for all three target models.

### Mobile web verification

From the repository root, use Node.js 22+ and an installed Chrome or Chromium to run the browser fixtures and check the [sample search form](skills/web-design-engineer/assets/mobile-flow.html).

```bash
node skills/web-design-engineer/scripts/check-audit.mjs --browser
node skills/web-design-engineer/scripts/audit-ui.mjs skills/web-design-engineer/assets/mobile-flow.html \
  --mobile --sizes 390x844,360x800 --dpr 2 --require-visible '#search'
```

The [browser audit](skills/web-design-engineer/references/browser-audit.md#mobile-emulation-and-asynchronous-pages) defaults to desktop Chromium, including at narrow widths. Use `--mobile` for touch emulation and `--require-visible` to wait for a rendered state. For a project route expected to load successfully, `--fail-on-api-error` makes observed Fetch and XHR failures fail the audit. The audit does not tap controls or submit forms.

With Playwright and matching Chromium and WebKit binaries available, run `node skills/web-design-engineer/scripts/check-mobile.mjs` to exercise touch, synthetic text composition, failed reads, out-of-order results and repeated saves in the bundled fixture. The [mobile testing guide](skills/web-design-engineer/references/mobile-testing.md) includes isolated setup and a device checklist. Run the consuming app's own journeys separately. Record simulated results separately from physical iPhone Safari and Android Chrome tests.

## Attribution

Some skills were adapted from public work or inspired by published case reports:

| Skill | Source |
| --- | --- |
| `skills/macos-gcp-incident-response` | Inspired by [林佑儒's first-person account of suspected Mac credential theft and Google Cloud billing abuse](https://www.bnext.com.tw/article/92902/google-cloud-hacked-fake-claude-code-site-mac-trojan), published by BusinessNext (數位時代) on November 4, 2026. The article informed the skill's incident scenario and illustrative file indicators. |
| `skills/macos-media-library` | Draws on Autopilot人生’s [照片盤點與整理順序](https://docs.google.com/document/d/1mMXxpFgEqT-P0clBjrFmZJ_AEPrgRCQPB-giBmyRvXQ/edit), [照片整理成正本](https://docs.google.com/document/d/1O6eEvf6s-HbQ1cLnTBlnpRvSRtZK8Lrzigfsys3h0X4/edit), and [那年今日](https://docs.google.com/document/d/1yofmdTTeEC58G2kqy5BREkK0F9VBJZ4dtsepn7yNn-M/edit) prompts. The supplied [video](https://youtu.be/f-EX_turYY4?si=9c4jhy8nICi1y6ko) was unavailable for content verification. |
| `skills/web-design-engineer` | Originally adapted from [ConardLi/garden-skills](https://github.com/ConardLi/garden-skills). Source-aware assets, fact/voice-first copy and browser-audit workflows are also informed by [Leonxlnx/taste-skill 2.5.1](https://github.com/Leonxlnx/taste-skill/tree/d1a2bb41d927083ac7118f60cfc9cdf711810ea0) ([MIT](https://github.com/Leonxlnx/taste-skill/blob/d1a2bb41d927083ac7118f60cfc9cdf711810ea0/LICENSE)). The added records and tools are original implementations, with no upstream asset kit bundled. The [interface review guide](skills/web-design-engineer/references/interface-review.md) adapts ideas from [AI for UI](https://aiforui.dev/prompts). |
| `skills/swiftui-expert-skill` | Based on [AvdLee/SwiftUI-Agent-Skill](https://github.com/AvdLee/SwiftUI-Agent-Skill), with added references such as scalable architecture guidance. |
| Apple Foundation Models example excerpts | See the [sample provenance and dependency notes](skills/apple-foundation-models-skill-legacy/references/sample-project-map.md); retain their upstream notices and sample-specific licenses. |

## Original Work

These skill instructions were created for this repository; bundled third-party examples and libraries retain their own attribution:

- `skills/apple-foundation-models-skill-legacy`
- `skills/macos-gcp-incident-response`
- `skills/macos-media-library`
- `skills/static-website-builder`
- `skills/write-like-human`

The reusable template in `skills/static-website-builder` includes local copies of Marked, DOMPurify, and PrismJS. See the [vendor notes](skills/static-website-builder/assets/static-site-template/vendor/README.md) for versions and license details.
