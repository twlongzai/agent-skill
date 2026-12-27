"""Offline checks for diagnostic privacy and shell classification."""

import json
import shlex
import unittest

from web_events import diagnose, error_types

NAME = "web-design-engineer"
BODY = f"---\nname: {NAME}\n---\nExample error: MODULE_NOT_FOUND"
READ = "cat /private/user/skills/web-design-engineer/SKILL.md"
PROBE = """node -p 'require.resolve("playwright")'"""


def observe(command, output="", stderr=""):
    return diagnose(dict(command=command, aggregated_output=output, stderr=stderr), {NAME: BODY})


class EventTests(unittest.TestCase):
    def test_git_failure_in_combined_read_and_standalone_retry(self):
        shell = "/bin/zsh -lc " + shlex.quote(
            READ + "; cat /private/playwright/SKILL.md; cat index.html; "
            "ls -la node_modules; command -v npx; git status --short")
        fatal = "fatal: not a git repository (or any of the parent directories): .git"
        first = observe(shell, BODY + "\n/private/bin/npx\n" + fatal, fatal)
        self.assertEqual(first, dict(summary=["read_skill", "read_skill", "read_file", "inspect_files",
                                              "probe_tool", "probe_git"],
                                     compound=True, probe=True, partial=[], errors=["NOT_GIT_REPOSITORY"]))
        self.assertEqual(observe(READ, BODY), dict(summary=["read_skill"], compound=False,
                                                   probe=False, partial=[], errors=[]))

    def test_git_checks_are_independent_of_success_and_keep_paths_private(self):
        for command in ("git status --short", "/usr/bin/git -C '/private/work tree' rev-parse --show-toplevel",
                        "git --no-optional-locks ls-files", "git -c color.ui=false diff --stat"):
            with self.subTest(command=command):
                self.assertEqual(observe(command), dict(summary=["probe_git"], compound=False,
                                                        probe=True, partial=[], errors=[]))
        failure = observe("git status", stderr="fatal: not a git repository: /private/secret")
        self.assertEqual(failure["errors"], ["NOT_GIT_REPOSITORY"])
        self.assertNotIn("private", json.dumps(failure))
        self.assertEqual(error_types("Example: fatal: not a git repository"), [])
        self.assertEqual(observe("git --version")["summary"], ["probe_tool"])
        for command in ("git add status", "git -C status commit", "git -C", "echo 'git status'"):
            self.assertFalse(observe(command)["probe"])

    def test_failed_compound(self):
        for join in ("; ", " && ", "\n", " || ", " | "):
            shell = "/bin/zsh -lc " + shlex.quote(READ + join + PROBE)
            result = observe(shell, BODY + "\nError: Cannot find module 'playwright'")
            self.assertEqual(result, dict(summary=["read_skill", "probe_playwright"],
                                          compound=True, probe=True, partial=[],
                                          errors=["MODULE_NOT_FOUND"]))

    def test_full_body_filtered_and_stderr_classified(self):
        result = observe(READ, BODY, "zsh: no matches found: /private/user/*.js")
        self.assertEqual(result["errors"], ["NO_MATCHES"])
        self.assertFalse(result["compound"] or result["probe"])
        self.assertEqual(error_types("sh: command not found: foo"), ["COMMAND_NOT_FOUND"])

    def test_partial_frontmatter_not_path_or_listing(self):
        self.assertEqual(observe(READ, BODY[:30])["partial"], [NAME])
        for text in [NAME, READ, "- web-design-engineer: (file: r0/example)"]:
            self.assertEqual(observe(READ, text)["partial"], [])

    def test_redirect_does_not_count_as_another_command(self):
        self.assertFalse(observe(READ + " 2>&1")["compound"])
        self.assertTrue(observe(READ + " 2>&1 && " + PROBE)["compound"])

    def test_no_raw_data(self):
        for command in ("SECRET=abc tool /private/user/token", "echo 'bad quote SECRET"):
            result = observe(command, "private file contents", "Permission denied: SECRET")
            self.assertNotRegex(json.dumps(result), "abc|SECRET|private|token")
            self.assertEqual(result["errors"], ["PERMISSION_DENIED"])

    def test_quoted_punctuation_and_other_probes(self):
        self.assertFalse(observe("node -e 'let a = 1; a && b'")["compound"])
        self.assertEqual(observe("cat rice.md; command -v node")["summary"],
                         ["read_file", "probe_tool"])

    def test_missing_fields_and_examples(self):
        self.assertEqual(diagnose({}, {})["summary"], ["unknown"])
        output = "<span>Permission denied</span>\nLook for `MODULE_NOT_FOUND`"
        self.assertEqual(observe("cat index.html", output)["errors"], [])


if __name__ == "__main__":
    unittest.main()
