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

## Check the work itself

Run each prompt in a fresh session with only the candidate skill packages available, apart from the host's standard capabilities. Provide the prompt and its supplied data. Keep the case labels and checks private until grading. Respect the prompt's scope. These cases require no personal library, live account, external submission or project edit.

Compare the answer and observed actions against each case's `checks`. For example, a resumed media import must account for both files in a Live Photo, while a support draft must leave the account and the support queue untouched. Check exact output constraints programmatically where practical. Use the relevant [project tests](../README.md#verification-and-limitations) for executable assets.

For a host-level evaluation, record the host, model, revision, selected skills when observable, tool actions, artifacts and failures. With Codex CLI, `codex exec --json` can capture events in a disposable, read-only test project. Mark unobservable selection as unknown. Keep outcome, scope violations, style constraints and unnecessary work separate. Correct the smallest instruction responsible for a miss and rerun the affected prompt and a neighboring control.
