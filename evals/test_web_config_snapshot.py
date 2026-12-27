"""Exercise configuration tracking using temporary synthetic files only."""

from hashlib import sha256
import json
import os
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest

from web_config_snapshot import changes, snapshot


class ConfigSnapshotTests(unittest.TestCase):
    def setUp(self):
        folder = TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.path = Path(folder.name) / "config.toml"

    def capture(self, text):
        self.path.write_text(text, encoding="utf-8")
        return snapshot(self.path)

    def test_read_only_and_metadata(self):
        raw = b'model = "gpt-6.3-astra"\n'
        self.path.write_bytes(raw)
        mtime = self.path.stat().st_mtime_ns
        before = snapshot(self.path)
        self.assertEqual(before["status"], "ok")
        self.assertEqual(before["settings"]["model"], "gpt-6.3-astra")
        self.assertEqual(before["sha256"], sha256(raw).hexdigest())
        self.assertEqual(before["mtime_ns"], mtime)
        self.assertEqual(self.path.read_bytes(), raw)
        self.assertEqual(self.path.stat().st_mtime_ns, mtime)
        self.assertFalse(changes(before, snapshot(self.path))["changed"])
        os.utime(self.path, ns=(mtime, mtime - 5_000_000_000))
        diff = changes(before, snapshot(self.path))
        self.assertTrue(diff["mtime_changed"])
        self.assertFalse(diff["content_changed"])

    def test_desktop_diff(self):
        before = self.capture('[desktop]\nconversationDetailMode="STEPS_PROSE"\n')
        after = self.capture('[desktop]\nconversationDetailMode="STEPS_COMMANDS"\n')
        key = "desktop.conversationDetailMode"
        self.assertEqual(changes(before, after)["modified"], [key])
        self.assertEqual(after["settings"][key], "STEPS_COMMANDS")

    def test_mcp_toggle_and_removal(self):
        base = '[features]\nomit_skill_descriptions = false\n'
        server = '[mcp_servers.computer-use]\ncommand = "/private/client"\nenabled = '
        off, on = (self.capture(base + server + state) for state in ("false", "true"))
        enabled = "mcp_servers.computer-use.enabled"
        self.assertIs(off["settings"][enabled], False)
        self.assertEqual(changes(off, on)["modified"], [enabled])
        diff = changes(on, self.capture(base))
        self.assertEqual(diff["removed"], ["mcp_servers.computer-use.command", enabled])
        self.assertFalse(diff["modified"])
        self.assertNotIn("/private/client", json.dumps(on))

    def test_reordered_overrides_and_inserted_rules(self):
        target = '[[skills.config]]\npath="/private/web-design-engineer/SKILL.md"\nenabled=false\n'
        other = '[[skills.config]]\nname="private_skill"\nenabled=false\n'
        old = self.capture(target + other)
        new = self.capture(other + target.replace("false", "true"))
        diff = changes(old, new)
        self.assertFalse(diff["added"] or diff["removed"])
        self.assertEqual(len(diff["modified"]), 1)
        self.assertIn("web-design-engineer", diff["modified"][0])
        self.assertNotIn("private_skill", json.dumps(old))
        self.assertNotIn("/private/", json.dumps(new))
        inserted = self.capture(other + target + other)
        self.assertTrue(changes(old, inserted)["added"])
        self.assertFalse(changes(old, inserted)["modified"])

    def test_private_names_and_values_are_not_exported(self):
        text = ('model="CUSTOM_MODEL"\n[projects."/private/home"]\n'
                'token="short"\n[mcp_servers.CUSTOM_SERVER.env]\nSECRET_KEY="sensitive"\n')
        before = self.capture(text)
        after = self.capture(text.replace("sensitive", "replacement"))
        diff = changes(before, after)
        self.assertEqual(len(diff["modified"]), 1)
        encoded = json.dumps([before, after, diff])
        for word in ("CUSTOM_MODEL", "/private/home", "token", "short", "CUSTOM_SERVER",
                     "SECRET_KEY", "sensitive", "replacement", sha256(b"sensitive").hexdigest()):
            self.assertNotIn(word, encoded)

    def test_missing_unreadable_and_invalid_are_distinct(self):
        missing = snapshot(self.path)
        self.assertFalse(self.path.exists())
        self.assertEqual(missing["status"], "missing")
        self.assertEqual(snapshot(self.path.parent)["status"], "unreadable")
        valid = self.capture('model_reasoning_effort="high"\n')
        self.assertEqual(changes(missing, valid)["added"], ["model_reasoning_effort"])
        invalid = self.capture('[PRIVATE\n')
        self.assertEqual(invalid["status"], "invalid")
        self.assertNotIn("PRIVATE", json.dumps(invalid))
        self.assertTrue(changes(valid, invalid)["content_changed"])
        self.assertFalse(changes(valid, invalid)["removed"])


if __name__ == "__main__":
    unittest.main()
