# Choosing skills for a mobile website

A handbook and a calculator can both run from static files. Choose the skill by what the reader needs to do.

| Task | Which skill to use |
| --- | --- |
| Find a chapter, search local Markdown, switch languages or fix a handbook's mobile layout | [`static-website-builder`](../skills/static-website-builder/SKILL.md) handles reading order, links, search, tables and text overflow. |
| Calculate portions, validate a form or recover from a failed request | [`web-design-engineer`](../skills/web-design-engineer/SKILL.md) handles the controls, feedback and recovery. |
| Read a recipe and adjust its quantities | Use both. The handbook supplies the current recipe and its original quantities. The calculator validates the serving count and updates the displayed amounts. |

## Give Codex the task type before it opens a skill

[Codex CLI 0.176.0 and later](https://developers.openai.com/codex/skills/) show names and locations in the initial list by default. A request to fix a handbook's layout can look like general web design at that point. A descriptive parent folder makes the purpose visible while keeping the original skill names.

For a grouped installation, put the two packages under the following paths relative to **one** skill root. Use the root that already supplies your skills, such as `~/.codex/skills` or a project's `.agents/skills`.

```text
docs-handbooks-reading-layout/static-website-builder/SKILL.md
interactive-apps-forms-dashboards/web-design-engineer/SKILL.md
```

Copy each whole package, including its assets, references and scripts. When migrating, back up the two previous folders outside discovery roots and move them into their groups. Keep just one installed copy per name. Update the grouped packages in place. If local scripts still need the old paths, point each old top-level file and subdirectory at its grouped counterpart with relative symbolic links. A link to the entire package can cause Codex to show the shorter path again.

Check `codex debug prompt-input 'Fix a chapter table on a phone'` in the target project. Expect one entry per name with the parent folder visible. Then start fresh sessions with ordinary handbook and form requests. Check which full `SKILL.md` files Codex actually reads. A descriptive path can help selection, but cannot guarantee it. See the [grouped evaluation](../evals/README.md#test-both-web-skills-in-codex) for a repeatable comparison.

## Optional project rule

When the skill catalog shows only names and paths, Codex may open both guides before it sees their scope. To give it the distinction earlier, copy the [AGENTS.md example](mobile-web-project-rules.md) into the website project's existing instructions. The example also appears in the [README](../README.md#using-both-mobile-web-skills). It needs no personal configuration change.

For example, a reader can press Enter to search a handbook without needing a separate form-design guide. A standalone calculator can run offline without needing a Markdown guide. If Codex already opened both skills, follow only the references relevant to the task.

Either skill can lead a mixed task. If one successful command returned the HTML and both full skill files, continue to the design rules and tokens. If the second skill was cut off, read just that file.

## Keep environment checks separate

Read skills, design rules and tokens independently of Git and dependency checks. A semicolon or a newline within one shell command still gives you one exit code.

If Git information matters, run `git rev-parse --is-inside-work-tree` separately. Only run `git status` when that check succeeds and prints `true`. For an ordinary directory, continue with the files on disk. Keep [Playwright discovery](../evals/README.md#check-browser-behavior) separate as well.

If a command printed the full skill but ended with a failing Git check, rerun just the required file read and verify exit code 0 before editing. If an earlier command already returned that file in full and succeeded, reuse it. A later independent failure cannot undo it.

Keep the project's framework and design system. Edit the source that drives the affected pages and leave unrelated components alone.

## Decisions the two skills share

- **Design.** Before every page change, read the [design rules](../skills/web-design-engineer/references/design-system.md) and the selected skill's token sheet. Use the same roles in the article and tool. Capture and open desktop, tablet and phone screenshots, fix any layout issues and repeat all three checks.

- **Offline access.** For [direct file opening](../skills/static-website-builder/references/verification.md), keep Markdown and search data inline. Bundle required scripts, styles and images locally, or embed them for a single HTML file. Test with the network blocked. A hosted site that must reopen offline needs a separate test after the initial visit.
- **Touch.** On new mobile sites, give navigation and primary actions [hit areas](../skills/web-design-engineer/references/mobile-web-apps.md) of at least 44 × 44 CSS px. Check the actual tappable area in both orientations. Preserve zoom and keep controls clear of screen edges and browser bars.
- **Search.** A labeled [live filter](../skills/static-website-builder/references/mobile-reading.md#search-with-the-keyboard-open) over local data can work without a submit button. For [explicit submission](../skills/web-design-engineer/references/mobile-forms-and-input.md), use a native form, visible label, stable field name and submit button. In both cases, let readers finish composing Chinese text. Selecting a candidate must never submit the form or trigger a duplicate search.

## Check a recipe from search to calculation

1. Open the handbook as readers will. Search for `白米` with a Chinese keyboard. Check the label, candidate selection and when results appear. Try a term with no results and one with several. Follow a result by keyboard and check where focus moves.
2. For a recipe with 180 g of rice for two people, enter zero servings. Check that the error is visible and the field still shows `0`. Record whether the previous valid result remains available.
3. Correct the count to four. Verify that the recipe shows 360 g. Check the allowed range and try full-width digits such as `３`. Switch chapters and check that the next recipe uses its own quantities.

For [joint evaluations](../evals/README.md#check-browser-behavior), keep the skill reads, package checks and observed browser outcomes separate. Record which steps ran on [iPhone Safari and Android Chrome](../skills/web-design-engineer/references/mobile-testing.md). Report emulation and physical device results separately.
