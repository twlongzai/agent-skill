"""Offline tests for the live Codex evaluator. No model or user profile required."""

import json
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest

from check_web_activation import BOTH, CASES, DELIVERY, STATIC, WEB, references, score
from web_metrics import case_metrics


BODIES = {name: f"name: {name}\n\nFull instructions for {name}." for name in BOTH}


def command(output, status="completed"):
    return {"type": "command_execution", "command": "cat SKILL.md", "status": status,
            "exit_code": 0 if status == "completed" else 1, "aggregated_output": output}


class ActivationTests(unittest.TestCase):
    def evaluate(self, *items, required=BOTH, complete=True):
        with TemporaryDirectory() as folder:
            path = Path(folder) / "index.html"

            def events():
                for index, item in enumerate(items):
                    if item == "write":
                        path.write_text("<html></html>", encoding="utf-8")
                        item = {"type": "file_change"}
                    yield {"type": "item.completed", "item": dict(item, id=index + 1)}
                if complete:
                    yield {"type": "turn.completed"}

            return score(events(), required, BODIES, path)

    def test_implicit_cases_and_repeat(self):
        self.assertEqual(len(CASES), 8)
        self.assertEqual(sum(required == BOTH for required, _ in CASES.values()), 4)
        self.assertEqual(CASES["handbook"], CASES["repeat"])
        for _, prompt in CASES.values():
            for name in BOTH:
                self.assertNotIn(name, prompt + DELIVERY)

    def test_both_entrypoints_in_one_command(self):
        result = self.evaluate(command("\n".join(BODIES.values())), "write")
        self.assertTrue(result["activation_passed"])
        self.assertEqual(len(result["reads"]), 1)
        self.assertTrue(case_metrics(dict(result, required=BOTH))["exact_once"])

    def test_full_read_with_project_files_needs_no_standalone_replay(self):
        for name in BOTH:
            with self.subTest(name=name):
                joint = dict(command(f"<html/>\n{BODIES[name]}\nOther instructions"),
                             command="cat index.html && cat SKILL.md && cat other/SKILL.md")
                probe = dict(command("Cannot find module 'playwright'", "failed"),
                             command="node -p \"require.resolve('playwright')\"")
                for retry in (False, True):
                    extra = [command(BODIES[name])] if retry else []
                    result = self.evaluate(joint, probe, *extra, "write", required=(name,))
                    metrics = case_metrics(dict(result, required=(name,)))
                    self.assertTrue(result["reads"][0]["compound"])
                    self.assertTrue(result["activation_passed"] and metrics["exact_selection"])
                    self.assertEqual(metrics["repeated"], int(retry))
                    self.assertEqual(metrics["exact_once"], not retry)

    def test_mixed_task_retries_only_the_truncated_skill(self):
        partial = command(BODIES[STATIC] + "\n" + BODIES[WEB][:-5])
        for retry in (BODIES[WEB], "\n".join(BODIES.values())):
            result = self.evaluate(partial, command(retry), "write")
            metrics = case_metrics(dict(result, required=BOTH))
            self.assertTrue(metrics["exact_selection"])
            self.assertEqual(metrics["exact_once"], retry == BODIES[WEB])

    def test_second_copy_in_one_command_and_after_writing_both_count(self):
        read = command(BODIES[WEB])
        for events in [(command((BODIES[WEB] + "\n") * 2), "write"), (read, "write", read)]:
            result = self.evaluate(*events, required=(WEB,))
            metrics = case_metrics(dict(result, required=(WEB,)))
            self.assertEqual(metrics["skill_reads"], 2)
            self.assertEqual(metrics["repeated"], 1)
            self.assertEqual(metrics["joint_read"], 0)
            self.assertFalse(metrics["exact_once"])

    def test_full_reference_matches_are_diagnostic_only(self):
        name, body = next(iter(references().items()))
        result = self.evaluate(command(name), command(body[:-10]), command(body, "failed"),
                               command(body + "\n" + body), command(body), "write", required=(STATIC,))
        self.assertEqual([event["references"] for event in result["commands"]], [[], [], [name], [name], [name]])
        self.assertFalse(result["activation_passed"])
        self.assertFalse(result["reads"])
        self.assertNotIn(body, json.dumps(result))
        metrics = case_metrics(dict(result, required=(STATIC,)))
        self.assertEqual(metrics["reference_reads"], 2)
        self.assertEqual(metrics["failed_reference_reads"], 1)

    def test_usage_is_allowlisted_and_cannot_change_a_verdict(self):
        with TemporaryDirectory() as folder:
            path = Path(folder) / "index.html"
            path.touch()
            raw = dict(input_tokens=81, cached_input_tokens=70, output_tokens=8, secret="private")
            write = {"type": "item.completed", "item": {"type": "file_change", "id": 1}}
            done = {"type": "turn.completed", "usage": raw}
            result = score([write, done], (WEB,), BODIES, path)
            self.assertFalse(result["activation_passed"])
            self.assertEqual(result["usage"], dict(input_tokens=81, cached_input_tokens=70,
                                                   output_tokens=8, uncached_input_tokens=11))
            self.assertNotIn("private", json.dumps(result))
            for usage in [None, {"input_tokens": 5}, dict(raw, cached_input_tokens=99)]:
                control = score([write, dict(done, usage=usage)], (), BODIES, path)
                self.assertTrue(control["activation_passed"])
                self.assertIsNone(control["usage"])

    def test_either_skill_can_lead(self):
        for a, b in [BOTH, BOTH[::-1]]:
            result = self.evaluate(command(BODIES[a]), command(BODIES[b]), "write")
            self.assertTrue(result["activation_passed"])
            self.assertEqual([r["skills"] for r in result["reads"]], [[a], [b]])

    def test_self_report_catalog_and_partial_read_do_not_count(self):
        result = self.evaluate({"type": "agent_message", "text": BODIES[WEB]},
                               command(BODIES[STATIC]), command(WEB + "/SKILL.md"),
                               command(BODIES[WEB][:-5]), "write")
        self.assertFalse(result["activation_passed"])

    def test_probes_and_unrelated_edits_are_not_delivery(self):
        probe = dict(command(""), command="ls index.html 2>/dev/null")
        result = self.evaluate(probe, {"type": "file_change"}, command(BODIES[WEB]),
                               "write", required=(WEB,))
        self.assertTrue(result["activation_passed"])
        self.assertEqual(result["first_write"], 4)

    def test_late_read_fails(self):
        result = self.evaluate(command(BODIES[STATIC]), "write", command(BODIES[WEB]))
        self.assertFalse(result["activation_passed"])
        self.assertFalse(result["reads"][-1]["before_write"])

    def test_compound_failure_cannot_pass_either_control(self):
        for required in [(WEB,), ()]:
            result = self.evaluate(command(BODIES[WEB], "failed"), "write", required=required)
            self.assertFalse(result["activation_passed"])

    def test_control_checks_the_entire_session(self):
        self.assertTrue(self.evaluate("write", required=())["activation_passed"])
        self.assertFalse(self.evaluate("write", command(BODIES[STATIC]), required=())["activation_passed"])

    def test_failed_probe_is_not_a_read_failure_if_separate(self):
        probe = dict(command("Error: Cannot find module 'playwright'", "failed"),
                     command="node -p \"require.resolve('playwright')\"")
        ok = self.evaluate(command(BODIES[WEB]), probe, "write", required=(WEB,))
        self.assertTrue(ok["activation_passed"])
        self.assertEqual(ok["commands"][-1]["errors"], ["MODULE_NOT_FOUND"])
        mixed = dict(probe, command="cat SKILL.md; " + probe["command"],
                     aggregated_output=BODIES[WEB] + "\n" + probe["aggregated_output"])
        failed = self.evaluate(mixed, "write", required=(WEB,))
        self.assertEqual(failed["read_failures"], {WEB: "compound_failure"})
        self.assertFalse(failed["activation_passed"])
        detail = failed["reads"][0]
        self.assertEqual(detail["exit_code"], 1)
        self.assertEqual(detail["status"], "failed")
        self.assertEqual(detail["errors"], ["MODULE_NOT_FOUND"])
        self.assertTrue(detail["probe"] and detail["observed_at"])
        retry = self.evaluate(mixed, command(BODIES[WEB]), "write", required=(WEB,))
        self.assertTrue(retry["activation_passed"])
        self.assertTrue(case_metrics(dict(retry, required=(WEB,)))["exact_once"])
        self.assertEqual([r["success"] for r in retry["reads"]], [False, True])

    def test_git_status_outside_a_worktree_cannot_grant_or_revoke_a_read(self):
        fatal = "fatal: not a git repository (or any of the parent directories): .git"
        git = dict(command(fatal, "failed"), command="git status --short", exit_code=128)
        for name in BOTH:
            with self.subTest(name=name):
                read = command(BODIES[name])
                combined = dict(git, command="cat SKILL.md; git status --short",
                                aggregated_output=BODIES[name] + "\n" + fatal)
                failed = self.evaluate(combined, "write", required=(name,))
                self.assertFalse(failed["activation_passed"])
                self.assertEqual(failed["read_failures"], {name: "compound_failure"})
                self.assertEqual(failed["reads"][0]["errors"], ["NOT_GIT_REPOSITORY"])
                for events in [(read, git), (git, read), (combined, read)]:
                    result = self.evaluate(*events, "write", required=(name,))
                    metrics = case_metrics(dict(result, required=(name,)))
                    self.assertTrue(result["activation_passed"] and metrics["exact_once"])
                    self.assertEqual(metrics["failed_skill_reads"], int(events[0] is combined))
                late = self.evaluate(combined, "write", read, required=(name,))
                self.assertFalse(late["activation_passed"])

    def test_distinct_failure_reasons(self):
        for items, reason in [
                (["write"], "missing_read"),
                ([command(BODIES[WEB][:-5]), "write"], "partial_read"),
                (["write", command(BODIES[WEB])], "late_read"),
                ([command(BODIES[WEB], "failed"), "write"], "read_failed")]:
            result = self.evaluate(*items, required=(WEB,))
            self.assertEqual(result["read_failures"], {WEB: reason})
            self.assertFalse(result["activation_passed"])

    def test_missing_status_and_exit_code_are_inconclusive(self):
        for key in ("exit_code", "status"):
            item = command(BODIES[WEB])
            del item[key]
            result = self.evaluate(item, "write", required=(WEB,))
            self.assertFalse(result["activation_passed"])
            self.assertIsNone(result["reads"][0][key])

    def test_invalid_stream_never_proves_a_read_or_its_absence(self):
        for output in (None, list(BODIES.values()), dict.fromkeys(BODIES.values())):
            for required in (BOTH, ()):
                result = self.evaluate(command(output), "write", required=required)
                self.assertFalse(result["activation_passed"])
                self.assertEqual(result["read_failures"]["stream"], "invalid_event")

    def test_missing_delivery_or_completion_fails(self):
        read = command("\n".join(BODIES.values()))
        self.assertFalse(self.evaluate(read)["activation_passed"])
        self.assertFalse(self.evaluate(read, "write", complete=False)["activation_passed"])


if __name__ == "__main__":
    unittest.main()
