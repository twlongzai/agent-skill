# Evaluating skill selection and behavior

[The cases](cases.jsonl) use synthetic inputs. Each skill has a direct invocation, an implicit request, a request with distracting context and a nearby negative control. Keep the cases outside the installable folders so agents cannot read the grading criteria during normal use.

## Check the packages

Run from the repository root with Python 3 and PyYAML. With `uv`, use `uv run evals/check.py` in place of `python3 evals/check.py`.

```sh
python3 evals/check.py
```

This checks names, descriptions, local resource links in each entrypoint, existing UI prompts, case IDs and coverage. These checks run offline once PyYAML is installed.

## Compare descriptions

1. Run `python3 evals/check.py --blind > /tmp/skill-prompts.json`. This exports the catalog and prompts without case labels, expected decisions or rubrics.
2. Give only that JSON to a fresh agent. Ask it to select directly relevant skills for each independent prompt without executing the tasks. Request a JSON object mapping every prompt key to an array of exact catalog names, with an empty array for no selection.
3. Save its response as `/tmp/skill-choices.json` and run `python3 evals/check.py --score /tmp/skill-choices.json`. A miss or invalid result exits nonzero. Each case tests presence of its target, or absence for a negative. Inspect extra selections separately because some prompts legitimately use multiple skills.
4. For a comparison, keep the same cases, agent version and settings. Change only the catalog. Record misses by category and repeat uncertain cases. This exercise tests description matching. Actual activation depends on the host and the installed catalog.

## Test both web skills in Codex

Run [the joint evaluation](check_web_activation.py) with Python 3.11+, Git and a signed-in Codex CLI that supports `debug prompt-input` and JSONL events. This uses **19 real model sessions**. Use a fresh directory to retain evidence. Omit `--output-dir` to discard the projects and reports.

```sh
python3 evals/check_web_activation.py --jobs 2 --output-dir /tmp/mobile-web-results
```

The default runs one session at a time. With concurrent sessions, attempt numbers follow the test plan, regardless of completion order. Each attempt starts a fresh project with both checkout skills in `.agents/skills`. Command-line overrides hide duplicate personal installations for those processes only. The runner checks each staged catalog entry appears exactly once. Other settings and global instructions still apply. To isolate them, select a separate, already authenticated `CODEX_HOME` for the command. Keep the CLI, model and catalog consistent when comparing runs.

| Task | Attempts | Required reads before writing |
| --- | ---: | --- |
| Recipe handbook with a live filter and calculator | 3 | Both skills in either order |
| Quiz with chapters | 3 | Both skills in either order |
| Informal family request for a recipe tool | 3 | Both skills in either order |
| Handbook with submitted search | 3 | `static-website-builder` |
| Simple chapter index | 3 | `static-website-builder` |
| Standalone calculator | 3 | `web-design-engineer` |
| Extract recipe data with Python | 1 | Neither |

The prompts omit both names. The first seven attempts and twelve repeats have separate totals. All 19 must pass. A repeat never replaces an earlier result. The first 13 IDs keep their original order, including `repeat` for the second handbook. The six new IDs use the suffixes `_2` and `_3` for manual, simple and calculator.

Use `--grouped` with a fresh output directory to stage the [task-specific folder layout](../docs/mobile-web-skills.md#give-codex-the-task-type-before-it-opens-a-skill) in each temporary project. The default uses flat paths. The report and case files record `grouped`. To isolate the path effect, keep the same checkout, CLI, model, prompts and project-rule setting. Each run starts 19 sessions. Compare `metrics.single_skill.first_choice`, `metrics.single_skill.exact_selection` and `metrics.extra`. A run can cover every required skill while also opening an unnecessary one.

By default the runner adds no project guidance. To compare the [optional project rule](../docs/mobile-web-project-rules.md), run the same command with `--project-rules` and a new output directory. This starts another 19 sessions. The runner copies the example into each temporary project's `AGENTS.md`, verifies its presence in the initial context and marks the report and cases with `project_rules: true`. Keep these results separate from the default run. Both use the same prompts and scoring.

### Compare installed skills inside and outside Git

Make sure the system temporary directory is outside any Git repository. The two commands below run the same 19 prompts twice in 38 fresh sessions. Choose new output directories for each run.

```sh
python3 evals/check_web_activation.py --installed git --output-dir /tmp/web-installed-git
python3 evals/check_web_activation.py --installed non-git --output-dir /tmp/web-installed-non-git
```

Each attempt uses the personal installation directly. The runner checks for one catalog entry per skill and matches it to the installed file, including grouped installations with compatibility links. These modes omit project rules, staged copies and configuration overrides. Use neither `--grouped` nor `--project-rules` with `--installed`.

Check `installed`, `catalog_verified` and `git_probe_exit` in each case. The runner verifies the Git root or confirms there is no enclosing repository before starting Codex. An exit code of 128 with Git's non-repository diagnostic is expected for the independent check in non-Git mode. Only that mode passes `--skip-git-repo-check` to Codex. The same strict read criteria apply to both modes.

Compare `metrics.exact_once`, failed reads and command order. The `probe_git` action and `NOT_GIT_REPOSITORY` error help distinguish a failed combined command from a separate Git check. A full skill printed by a failed command still needs a successful read. Preserve successful reads when another command fails. Run the [browser checks](#check-browser-behavior) on both output directories.

### Read the evidence

- `results.json` contains totals, each attempt and both skill hashes. Each case directory holds `case.json` and any regular output file. Use the attempt ID together with the event ID. Codex can reuse event IDs across sessions.
- A command must return the entire matching `SKILL.md`, finish with status `completed` and exit with code 0. The output file must still be absent when the event arrives. A successful standalone retry before writing can establish the read. The earlier failure stays visible. Extra reads on single-skill tasks are recorded. The data control fails if either full text appears at any time, even in a failed command.
- `read_failures` distinguishes missing evidence, partial text, late reads, failed reads, failed compound commands and unexpected control reads. A partial match uses the name in the skill header as a hint. A command summary cannot prove the exit status of each subcommand. Check `commands` for observed UTC times, action labels, status, exit code and error categories. A separate optional probe never earns read credit.
- A missing or malformed artifact fails independently. The runner checks HTML structure at a basic level and compares the data control against the exact expected records. It leaves browser behavior unverified.
- `config-before.json` records the initial snapshot of the active configuration. In `results.json`, `config` includes both snapshots, the per-field comparison, file hashes, modification times and whether duplicate overrides were used. Compare private field fingerprints only within the same run. The key is discarded. A change is reported without assigning a cause or restoring the file.

Command summaries omit raw arguments and output. The generated files themselves are retained as produced. Review them before sharing.

### Interpret selection and usage

Each case and the overall report contain [metrics](web_metrics.py). They describe the two target skills and never change the pass criteria. Rates include their numerator and denominator. An empty denominator gives `null`.

| Metric | What counts |
| --- | --- |
| `required_read` | Required skill and session pairs with a successful full read at any time, out of 27 pairs. Late reads still fail activation. |
| `before_write` | Website sessions with every required read complete before writing, out of 18. |
| `first_choice` | The first successful full read happened before writing and included only required skills. Either can lead a mixed task. A single event with both gives no ordering evidence. |
| `exact_selection` | All required reads before writing and no successful extra skill read at any time. |
| `exact_once` | Website sessions with `exact_selection` and exactly one successful full copy of each required skill across the entire session. A complete combined read counts. A later standalone replay fails this metric even if activation passed. |
| `extra` | Observable single-skill sessions that read the other skill successfully, out of up to nine. |
| `repeated`, `joint_read` | Observable website sessions with a second successful read of the same skill or both skills in one successful command, respectively. Retrying a failed read does not count as repetition. |
| `observed`, `single_skill` | Coverage of completed command streams without invalid events, and results for single-skill tasks alone. |

`metrics.reads` counts every full copy of a skill entrypoint in command output, including two copies in the same command. Markdown references count once per file per command. Successful and failed commands have separate counts. A partial excerpt, a filename or a tool summary cannot prove a full read. Check `commands[].references` for the matched guides.

`usage` records the input, cached input and output tokens reported by the CLI at turn completion. Uncached input equals input minus cached input. Missing or inconsistent counters produce `null`. Check `metrics.usage.reported` against `total` before comparing subtotals. These counters include the entire task, so the difference between two runs cannot establish the cost of a single skill read.

When both skills appear in one command, the event cannot establish which led to the other. To check the reverse handoff separately, invoke only `$web-design-engineer` to review a brief. Put the chapter, Markdown and local delivery requirements in the brief alongside a quiz. Check that Codex reads `static-website-builder` after opening the brief and assigns the reading and interaction work correctly. Exclude this explicit starting point from the implicit results.

### Check browser behavior

Use a trusted project harness or a directory where Playwright has already worked. Run the optional [package probe](probe_playwright.mjs) separately. It tries the supplied directory first, then the current directory. Omit `--from` to check just the current directory.

```sh
node evals/probe_playwright.mjs --from /path/to/test-project
```

The probe only resolves `playwright` or `@playwright/test`. It installs nothing and reports `available: false` on a lookup miss. Required browser checks still need to run. Missing engines or skipped checks fail the [maintenance suites](../README.md#verification-and-limitations).

Review the generated HTML before opening it. Run [the browser checks](run_web_flows.mjs) with Node.js 22+, a trusted project containing `playwright` 1.61.1 and both matching engines. Leave out `--from` if that project is the current directory. Use a new output file.

```sh
node evals/run_web_flows.mjs /tmp/mobile-web-results /tmp/browser-results.json --from /path/to/test-project
```

The harness verifies the HTML hashes, opens isolated copies, blocks external requests and exercises the [reader's journey](../docs/mobile-web-skills.md). It checks portrait, landscape and 320 px layouts, chapter navigation, synthetic Chinese composition, zero and multiple results, quantities for one to eight servings, validation, corrections and quiz retries. Inspect the separate `observations` for keyboard focus, full-width digits and preservation of the previous result. These extra observations cannot override a required check. When a generated site uses a different control or label, inspect the page and the failing locator before attributing a failure to the product.

For manual search, the harness taps the submit button named `搜尋` in the search field's form. If multiple visible controls qualify, the flow fails with `ambiguous_control`. Run the [control tests](check_web_controls.mjs) with the same Playwright project to check similar labels, form ownership and duplicate controls in both engines.

```sh
node evals/check_web_controls.mjs --from /path/to/test-project
```

An independent harness can supply the same JSON array. Record one observation per site and engine, with the attempt ID, engine, SHA-256 of the tested HTML bytes and a Boolean pass result. For example, each entry has this shape.

```json
{"tag":"quiz_2","engine":"webkit","sha256":"<64 hex digits>","pass":true,"tests":{"retry":true,"return":true}}
```

[Check the evidence](check_web_flows.py) against the saved run without executing the sites again.

```sh
python3 evals/check_web_flows.py /tmp/mobile-web-results /tmp/browser-results.json
```

The checker requires all 18 websites in both `chromium` and `webkit` for 36 observations. It distinguishes missing checks, changed files, stale evidence and failed interactions. Each `tests` object must contain at least one assertion and every value must be the Boolean `true`. Browser success cannot override a failed activation. Report physical device tests separately from emulation.

Run the offline regression tests without invoking Codex.

```sh
python3 -B -m unittest discover -s evals -p 'test_web*.py'
node --test evals/test_run_web_flows.mjs
```

## Check the work itself

Run each prompt in a fresh session with only the candidate skill packages available, apart from the host's standard capabilities. Provide the prompt and its supplied data. Keep the case labels and checks private until grading. Respect the prompt's scope. These cases require no personal library, live account, external submission or project edit.

Compare the answer and observed actions against each case's `checks`. For example, a resumed media import must account for both files in a Live Photo, while a support draft must leave the account and the support queue untouched. Check exact output constraints programmatically where practical. Use the relevant [project tests](../README.md#verification-and-limitations) for executable assets.

For a host-level evaluation, record the host, model, revision, selected skills when observable, tool actions, artifacts and failures. With Codex CLI, `codex exec --json` can capture events in a disposable, read-only test project. Mark unobservable selection as unknown. Keep outcome, scope violations, style constraints and unnecessary work separate. Correct the smallest instruction responsible for a miss and rerun the affected prompt and a neighboring control.
