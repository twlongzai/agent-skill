"""Check independent browser results without a browser, model or user profile."""

from hashlib import sha256
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest

from check_web_activation import attempts
from check_web_flows import assess, ENGINES


class FlowTests(unittest.TestCase):
    def setUp(self):
        folder = TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.root = Path(folder.name)
        self.cases, self.rows = {}, []
        for tag, _, _ in attempts():
            self.cases[tag] = {"passed": True}
            if tag == "data":
                continue
            directory = self.root / tag
            directory.mkdir()
            (directory / "index.html").write_bytes(tag.encode())
            digest = sha256(tag.encode()).hexdigest()
            self.cases[tag]["output_sha256"] = digest
            for engine in ENGINES:
                self.rows.append({"tag": tag, "engine": engine, "pass": True,
                                  "tests": {"flow": True}, "sha256": digest})

    def report(self):
        return assess(self.root, self.cases, self.rows)

    def test_success_cannot_override_an_activation_failure(self):
        self.assertTrue(self.report()["passed"])
        self.cases["repeat"]["passed"] = False
        self.assertTrue(self.report()["browser_passed"])
        self.assertFalse(self.report()["passed"])

    def test_empty_or_non_boolean_checks_cannot_pass(self):
        del self.rows[0]["tests"]
        self.assertFalse(self.report()["passed"])
        for tests in [None, {}, [], {"navigation": 1}]:
            self.rows[0]["tests"] = tests
            self.assertFalse(self.report()["passed"])

    def test_missing_failed_and_stale_browser_evidence(self):
        self.rows = [r for r in self.rows if (r["tag"], r["engine"]) != ("family_3", "webkit")]
        self.rows[0]["pass"] = False
        self.rows[1]["sha256"] = "stale"
        self.rows[2]["tests"] = {"navigation": False}
        result = self.report()
        self.assertTrue(result["activation_passed"])
        self.assertFalse(result["passed"])
        self.assertEqual(result["flows"]["handbook"]["chromium"], "browser_failed")
        self.assertEqual(result["flows"]["handbook"]["webkit"], "evidence_mismatch")
        self.assertEqual(result["flows"]["quiz"]["chromium"], "browser_failed")
        self.assertEqual(result["flows"]["family_3"]["webkit"], "not_run")

    def test_all_eighteen_sites_require_both_engines(self):
        self.assertEqual(len(self.rows), 36)
        self.rows.pop()
        result = self.report()
        self.assertEqual(result["flows"]["calculator_3"]["webkit"], "not_run")
        self.assertFalse(result["passed"])
        del self.cases["simple_3"]
        with self.assertRaises(ValueError):
            self.report()

    def test_changed_file_and_duplicate_observation(self):
        (self.root / "handbook/index.html").write_text("edited", encoding="utf-8")
        self.assertEqual(self.report()["flows"]["handbook"]["webkit"], "artifact_mismatch")
        self.rows.append(self.rows[0])
        with self.assertRaises(ValueError):
            self.report()


if __name__ == "__main__":
    unittest.main()
