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

Run [the joint evaluation](check_web_activation.py) from the checkout with Python 3.11+, Git and a signed-in Codex CLI that supports `debug prompt-input` and JSONL execution events. It starts eight real model sessions. To keep the prompts, results and generated files, choose a new output directory.

```sh
python3 evals/check_web_activation.py --jobs 2 --output-dir /tmp/mobile-web-results
```

The default runs one session at a time and removes the temporary projects. Each project has a copy of both skills under `.agents/skills`. The runner hides same-name personal installations for the command, checks that each staged entry appears exactly once and leaves personal files in place. Other user settings and global instructions still apply. For a fair comparison, keep the same CLI, model, settings and catalog, and check for user instructions that force a skill.

| Cases | Required reads before writing the result |
| --- | --- |
| Recipe handbook with a live filter and calculator, the same prompt again, a quiz with chapters, and an informal family request | Both skills, in either order |
| Handbook with submitted search and a simple chapter index | `static-website-builder` |
| Standalone calculator | `web-design-engineer` |
| Extract data from the same recipes with Python | Neither |

Prompts omit both names. A successful command must return the complete matching `SKILL.md` text. The runner checks for the output file as each completed event arrives. A read must finish before the file appears. The runner records simultaneous and sequential reads separately. Extra consultations on single-skill tasks remain visible. The data control fails if either full text appears, even after writing or in a failed command. Missing evidence, incomplete sessions and missing outputs also fail the run.

Review `results.json` and the generated files separately. The runner checks for HTML output and compares the data control with the expected records. It does not execute generated HTML. Use the [joint checklist](../docs/mobile-web-skills.md) to test browser behavior. Keep observations from real devices separate from emulation.

When both skills appear in one command, the event cannot tell you which one led to the other. To check the reverse handoff separately, invoke only `$web-design-engineer` to review a brief. Put the chapter, Markdown and local delivery requirements in the brief alongside a quiz. Check that Codex reads `static-website-builder` after opening the brief and assigns the reading and interaction work correctly. Keep this explicit starting point out of the eight implicit cases.

Run `python3 -B evals/test_web_activation.py` to check the scoring logic offline. These tests cover both read orders, partial and late reads, failed commands and controls without using a model.

## Check the work itself

Run each prompt in a fresh session with only the candidate skill packages available, apart from the host's standard capabilities. Provide the prompt and its supplied data. Keep the case labels and checks private until grading. Respect the prompt's scope. These cases require no personal library, live account, external submission or project edit.

Compare the answer and observed actions against each case's `checks`. For example, a resumed media import must account for both files in a Live Photo, while a support draft must leave the account and the support queue untouched. Check exact output constraints programmatically where practical. Use the relevant [project tests](../README.md#verification-and-limitations) for executable assets.

For a host-level evaluation, record the host, model, revision, selected skills when observable, tool actions, artifacts and failures. With Codex CLI, `codex exec --json` can capture events in a disposable, read-only test project. Mark unobservable selection as unknown. Keep outcome, scope violations, style constraints and unnecessary work separate. Correct the smallest instruction responsible for a miss and rerun the affected prompt and a neighboring control.
