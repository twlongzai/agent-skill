"""Exercise the release runner without starting a model."""

from contextlib import redirect_stderr, redirect_stdout
import io
import json
import os
from pathlib import Path
import subprocess
import sys
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch

import check_web_activation as runner


class RunnerTests(unittest.TestCase):
    def setUp(self):
        temp = TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.home = Path(temp.name)
        self.config = self.home / "config.toml"
        self.out = self.home / "out"
        self.enterContext(patch.dict(os.environ, CODEX_HOME=temp.name))
        self.enterContext(patch.object(sys, "argv", ["check", "--output-dir", str(self.out)]))
        self.cli = self.enterContext(patch.object(subprocess, "check_output", return_value="codex-cli test"))
        self.stdout = self.enterContext(redirect_stdout(io.StringIO()))
        self.stderr = self.enterContext(redirect_stderr(io.StringIO()))

    def test_preserves_original_ids_and_repeats_every_site_prompt(self):
        jobs = list(runner.attempts())
        self.assertEqual(len(jobs), 19)
        self.assertEqual(len({tag for tag, _, _ in jobs}), 19)
        self.assertEqual([tag for tag, _, _ in jobs[:13]], [
            "handbook", "quiz", "family", "manual", "simple", "calculator", "data",
            "repeat", "quiz_2", "family_2", "handbook_3", "quiz_3", "family_3"])
        self.assertEqual([n for _, case, n in jobs if case == "data"], [1])
        for tag, name, _ in jobs:
            if tag in runner.CASES:
                self.assertEqual(runner.CASES[tag], runner.CASES[name])
        self.assertTrue(runner.CASES.keys() <= {tag for tag, _, _ in jobs})
        for name in ("family", "handbook", "quiz", "simple", "manual", "calculator"):
            self.assertEqual([n for _, case, n in jobs if case == name], [1, 2, 3])

    def test_config_parse_error_preserves_both_snapshots(self):
        self.config.write_text("[private-token", encoding="utf-8")
        self.assertNotEqual(runner.main(), 0)
        self.cli.assert_not_called()
        result = self.report()
        self.assertEqual(result["error"], "setup_failed")
        for step in ("before", "after"):
            self.assertEqual(result["config"][step]["status"], "invalid")
        self.assertNotIn("private-token", json.dumps(result) + self.stderr.getvalue())

    def report(self):
        return json.loads((self.out / "results.json").read_text(encoding="utf-8"))

    def test_first_failure_survives_two_successful_repeats(self):
        target = self.home / "skills" / runner.WEB / "SKILL.md"
        target.parent.mkdir(parents=True)
        target.write_text("old", encoding="utf-8")
        raw = b'model="gpt-6"\n'
        self.config.write_bytes(raw)
        original = self.config.stat().st_mtime_ns

        def run(tag, record, destination, options, bodies):
            self.assertIn(str(target), options[1])
            record.update(activation_passed=tag != "handbook", artifact_ok=True)

        with patch.object(runner, "run_case", side_effect=run):
            self.assertEqual(runner.main(), 1)
        result = self.report()
        self.assertEqual(result["summary"]["first"], {"passed": 6, "total": 7})
        self.assertEqual(result["summary"]["repeats"], {"passed": 12, "total": 12})
        self.assertEqual(result["summary"]["total"], {"passed": 18, "total": 19})
        self.assertFalse(result["project_rules"])
        self.assertEqual(result["metrics"]["usage"]["reported"], 0)
        self.assertIsNone(result["metrics"]["usage"]["input_tokens"])
        self.assertFalse(result["config"]["changes"]["changed"])
        self.assertNotIn(str(self.home), json.dumps(result))
        self.assertEqual(self.config.stat().st_mtime_ns, original)
        self.assertEqual(self.config.read_bytes(), raw)
        for tag, record in result["cases"].items():
            self.assertEqual(record, json.loads((self.out / tag / "case.json").read_text(encoding="utf-8")))
            self.assertEqual(record["prompt"], result["cases"][record["case"]]["prompt"])

    def test_project_rule_matches_the_readme_example(self):
        rule = runner.PROJECT_RULES.read_text(encoding="utf-8").strip()
        readme = (runner.SKILLS.parent / "README.md").read_text(encoding="utf-8")
        self.assertIn(rule, readme)

    def test_grouped_layout_keeps_one_catalog_entry_without_project_rules(self):
        for duplicate in (False, True):
            with self.subTest(duplicate=duplicate), TemporaryDirectory() as folder:
                root = Path(folder).resolve()
                work = root / "site"
                work.mkdir()
                base = root / ".agents/skills"
                rows = [f"- `r1` = `{base}`"]
                for name, group in runner.GROUPS.items():
                    rows.append(f"- {name}: (file: r1/{group}/{name}/SKILL.md)")
                if duplicate:
                    rows.append(f"- {runner.STATIC}: (file: r1/{runner.STATIC}/SKILL.md)")
                self.cli.return_value = json.dumps([{"content": [{"text": "\n".join(rows)}]}])
                if duplicate:
                    with self.assertRaisesRegex(ValueError, "unique staged"):
                        runner.stage(root, work, [], grouped=True)
                    continue
                runner.stage(root, work, [], grouped=True)
                self.assertFalse((root / "AGENTS.md").exists())
                for name, group in runner.GROUPS.items():
                    self.assertEqual((base / group / name / "SKILL.md").read_bytes(),
                                     (runner.SKILLS / name / "SKILL.md").read_bytes())
                    self.assertFalse((base / name).exists())

    def test_grouped_personal_install_is_hidden_once_even_with_legacy_link(self):
        base = self.home / "skills"
        name = runner.STATIC
        target = base / runner.GROUPS[name] / name / "SKILL.md"
        target.parent.mkdir(parents=True)
        target.touch()
        legacy = base / name / "SKILL.md"
        legacy.parent.mkdir()
        with patch.object(Path, "home", return_value=self.home):
            self.assertIn(str(target), runner.skill_overrides()[1])
            legacy.symlink_to(target)
            options = runner.skill_overrides()[1]
            self.assertEqual(options.count(str(target)), 1)
            self.assertNotIn(str(legacy), options)

    def test_grouped_report_keeps_first_and_extra_reads_visible(self):
        sys.argv.append("--grouped")

        def run(tag, record, destination, options, bodies):
            self.assertTrue(record["grouped"])
            self.assertFalse(record["project_rules"])
            skills = list(record["required"])
            if tag == "manual":
                skills.insert(0, runner.WEB)
            reads = [dict(success=True, skills=[name], before_write=True) for name in skills]
            record.update(activation_passed=True, artifact_ok=True, completed=True,
                          reads=reads, commands=reads, first_write=3)

        with patch.object(runner, "run_case", side_effect=run):
            self.assertEqual(runner.main(), 0)
        report = self.report()
        self.assertTrue(report["grouped"])
        self.assertEqual(report["metrics"]["extra"]["count"], 1)
        self.assertFalse(report["cases"]["manual"]["metrics"]["first_choice"])
        self.assertFalse(report["cases"]["manual"]["metrics"]["exact_selection"])

    def test_optional_rules_are_verified_in_the_initial_context(self):
        for mode in (False, True):
            with self.subTest(mode=mode), TemporaryDirectory() as folder:
                root = Path(folder).resolve()
                work = root / "site"
                work.mkdir()
                rule = runner.PROJECT_RULES.read_text(encoding="utf-8").strip()
                rows = [f"- {name}: (file: {root}/.agents/skills/{name}/SKILL.md)" for name in runner.BOTH]
                if mode:
                    rows.append(rule)
                self.cli.return_value = json.dumps([{"content": [{"text": "\n".join(rows)}]}])
                runner.stage(root, work, [], mode)
                self.assertEqual((root / "AGENTS.md").exists(), mode)
                if mode:
                    self.assertEqual((root / "AGENTS.md").read_text().strip(), rule)
        with self.assertRaisesRegex(ValueError, "Project rules missing"):
            self.cli.return_value = "[]"
            runner.stage(self.home, self.home, [], True)

    def test_guided_repeats_keep_the_same_strict_scoring(self):
        sys.argv.append("--project-rules")

        def run(tag, record, destination, options, bodies):
            self.assertTrue(record["project_rules"])
            self.assertFalse(any(s in record["prompt"] for s in runner.BOTH))
            record.update(activation_passed=tag != "manual_2", artifact_ok=True)

        with patch.object(runner, "run_case", side_effect=run):
            self.assertEqual(runner.main(), 1)
        result = self.report()
        self.assertTrue(result["project_rules"])
        self.assertEqual(result["summary"]["first"], {"passed": 7, "total": 7})
        self.assertEqual(result["summary"]["repeats"], {"passed": 11, "total": 12})
        self.assertFalse(result["cases"]["manual_2"]["passed"])

    def test_missing_and_invalid_artifacts_do_not_erase_read_evidence(self):
        def execute(options, prompt, required, bodies, output):
            if required:
                output.write_bytes(b"plain text")
            return dict(activation_passed=True, reads=[{"event": "item_1"}])

        with patch.object(runner, "stage"), patch.object(runner, "execute", side_effect=execute):
            self.assertEqual(runner.main(), 1)
        cases = self.report()["cases"]
        self.assertEqual(cases["data"]["artifact_error"], "missing_output")
        self.assertEqual(cases["handbook"]["artifact_error"], "invalid_html")
        for record in cases.values():
            self.assertFalse(record["passed"])
            self.assertTrue(record["reads"])
            self.assertTrue(record["activation_passed"])

    def test_failed_cli_preserves_diagnostics_without_raw_output(self):
        # Exercise stdout/stderr and a nonzero CLI exit without launching Codex.
        child = subprocess.Popen
        program = """
import json, sys
sys.stdin.read()
print('Permission denied: SENSITIVE_PATH', file=sys.stderr)
item = dict(id="item_7", type="command_execution", command="cat SKILL.md; node probe_playwright.mjs",
            aggregated_output="full-web", status="failed", exit_code=1)
print(json.dumps(dict(type="item.completed", item=item)))
sys.exit(4)
"""
        def start(command, **kwargs):
            self.assertIn("--ephemeral", command)
            return child([sys.executable, "-B", "-c", program], **kwargs)

        bodies = {runner.STATIC: "full-static", runner.WEB: "full-web"}
        with patch.object(subprocess, "Popen", side_effect=start):
            record = runner.execute([], "test", runner.BOTH, bodies, self.home / "index.html")
        self.assertEqual(record["cli_exit"], 4)
        self.assertEqual(record["error"], "cli_failed")
        self.assertEqual(record["cli_errors"], ["PERMISSION_DENIED"])
        self.assertEqual(record["reads"][0]["summary"], ["read_skill", "probe_playwright"])
        self.assertNotIn("SENSITIVE_PATH", json.dumps(record))
        self.assertFalse(record["activation_passed"])

    def test_artifact_validation(self):
        data = [{"title": name, "servings": 2} for name in ("白飯", "冷泡茶")]
        self.assertTrue(runner.valid_artifact(json.dumps(data), ()))
        for invalid in [None, 1, {}, [], [data[0]], data + [data[0]], [data[0], dict(data[1], servings=2.0)]]:
            self.assertFalse(runner.valid_artifact(json.dumps(invalid), ()))
        self.assertFalse(runner.valid_artifact("not json", ()))
        self.assertFalse(runner.valid_artifact("text", runner.BOTH))
        self.assertTrue(runner.valid_artifact("<main>text</main>", runner.BOTH))


if __name__ == "__main__":
    unittest.main()
