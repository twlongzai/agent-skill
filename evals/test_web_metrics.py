"""Offline checks for selection and usage diagnostics."""

import json
import unittest

from web_metrics import case_metrics, normalize_usage, summarize_metrics


def event(*skills, early=True, ok=True, refs=()):
    return dict(skills=list(skills), before_write=early, success=ok, references=list(refs))


def session(required, *events, **kwargs):
    record = dict(required=required, completed=True, first_write="item_9",
                  commands=events, reads=[r for r in events if r["skills"]])
    record.update(kwargs)
    return dict(record, metrics=case_metrics(record))


class MetricsTests(unittest.TestCase):
    def test_first_choice_for_either_lead_and_shared_commands(self):
        for reads in [(event("a"), event("b")), (event("b"), event("a")), (event("b", "a"),)]:
            m = session(["a", "b"], *reads)["metrics"]
            self.assertTrue(m["exact_selection"] and m["before_write"] and m["first_choice"])
            self.assertEqual(m["required_read"], 2)
            self.assertEqual(m["skill_reads"], 2)
            self.assertEqual(m["joint_read"], int(len(reads) == 1))
            self.assertEqual(m["repeated"], 0)

    def test_extra_and_repeat_do_not_erase_required_evidence(self):
        for initial in [event("b"), event("a", "b")]:
            m = session(["a"], initial, event("a"), event("a", early=False))["metrics"]
            self.assertFalse(m["first_choice"] or m["exact_selection"])
            self.assertTrue(m["before_write"])
            self.assertEqual(m["extra"], 1)
            self.assertEqual(m["required_read"], 1)
            self.assertEqual(m["repeated"], len(initial["skills"]))

    def test_failed_then_successful_and_reference_only_commands(self):
        m = session(["a"], event("a", ok=False, refs=["secret"]),
                    event("a", refs=["file1", "file2"]), event(refs=["file2"]))["metrics"]
        self.assertEqual(m["repeated"], 0)
        self.assertEqual(m["skill_reads"], 1)
        self.assertEqual(m["failed_skill_reads"], 1)
        self.assertEqual(m["reference_reads"], 3)
        self.assertEqual(m["failed_reference_reads"], 1)
        self.assertNotIn("secret", json.dumps(m))

    def test_late_reads_and_partial_sessions(self):
        m = session(["a"], event("a"), event("b", early=False))["metrics"]
        self.assertTrue(m["first_choice"] and m["before_write"])
        self.assertFalse(m["exact_selection"])
        self.assertEqual(m["extra"], 1)
        for s in [session(["a"], event("a", early=False)),
                  session(["a"], event("a"), completed=False),
                  session(["a"], event("a"), first_write=None),
                  session(["a"], event("a"), read_failures={"stream": "invalid_event"})]:
            m = s["metrics"]
            self.assertEqual(m["required_read"], 1)
            self.assertFalse(m["before_write"] or m["first_choice"] or m["exact_selection"])

    def test_coverage_and_efficiency_use_different_denominators(self):
        records = {
            "joint": session(["a", "b"], event("a"), event("b")),
            "extra": session(["a"], event("a", "b")),
            "repeat": session(["b"], event("b"), event("b"), event("b")),
            "late": session(["a"], event("a", early=False)),
            "unknown": session(["a"], completed=False),
            "control": session([], event("a", "b", ok=False)),
        }
        report = summarize_metrics(records)
        self.assertEqual(report["required_read"], {"count": 5, "total": 6, "rate": 5 / 6})
        self.assertEqual(report["before_write"]["rate"], 3 / 5)
        self.assertEqual(report["first_choice"]["rate"], 2 / 5)
        self.assertEqual(report["exact_selection"]["rate"], 2 / 5)
        self.assertEqual(report["exact_once"]["rate"], 1 / 5)
        self.assertEqual(report["single_skill"]["exact_once"]["rate"], 0 / 3)
        self.assertEqual(report["extra"]["rate"], 1 / 3)
        self.assertEqual(report["joint_read"]["rate"], 1 / 4)
        self.assertEqual(report["repeated"]["rate"], 1 / 4)
        self.assertEqual(report["reads"]["failed_skill_reads"], 2)
        self.assertEqual(report["single_skill"]["first_choice"]["rate"], 1 / 4)
        self.assertEqual(report["single_skill"]["repeated"]["rate"], 1 / 3)

    def test_missing_stream_is_not_a_clean_sample(self):
        mock = {"required": ["b"], "reads": [{"event": "item_1"}]}
        report = summarize_metrics({"setup": dict(mock, metrics=case_metrics(mock))})
        self.assertEqual(report["observed"]["count"], 0)
        self.assertEqual(report["before_write"]["rate"], 0)
        self.assertIsNone(report["extra"]["rate"])
        self.assertIsNone(summarize_metrics({})["first_choice"]["rate"])

    def test_usage_validates_all_counts_and_drops_other_fields(self):
        raw = dict(input_tokens=100, cached_input_tokens=80, output_tokens=40)
        self.assertEqual(normalize_usage(dict(raw, note="secret", uncached_input_tokens=-1)),
                         dict(raw, uncached_input_tokens=20))
        for invalid in [None, [], {}, {"input_tokens": 1}, dict(raw, cached_input_tokens=101)]:
            self.assertIsNone(normalize_usage(invalid))
        for field in raw:
            for value in [True, -1, "0", 1.0, None]:
                self.assertIsNone(normalize_usage(dict(raw, **{field: value})))

    def test_usage_subtotals_report_missing_samples(self):
        records = {"missing": session(["a"], event("a"))}
        self.assertIsNone(summarize_metrics(records)["usage"]["input_tokens"])
        records["control"] = session([], usage=dict(input_tokens=4, cached_input_tokens=4, output_tokens=0))
        records["site"] = session(["b"], usage=dict(input_tokens=20, cached_input_tokens=8, output_tokens=9))
        self.assertEqual(summarize_metrics(records)["usage"],
                         dict(total=3, reported=2, input_tokens=24, cached_input_tokens=12,
                              uncached_input_tokens=12, output_tokens=9))


if __name__ == "__main__":
    unittest.main()
