"""Read-only, redacted Codex configuration evidence for a single evaluation."""

from hashlib import sha256
import hmac
import os
from pathlib import Path
import re
import secrets
import tomllib


# Private names and values are comparable only within this process. Never export the key.
_KEY = secrets.token_bytes(32)
_WEB_SKILLS = {"static-website-builder", "web-design-engineer"}
_MODEL = re.compile(r"(gpt-\d+(\.\d+)?|o\d+)(-(mini|codex|astra))?")
_NAMES = {
    "": {"model", "model_reasoning_effort", "approval_policy", "sandbox_mode", "web_search",
         "features", "mcp_servers", "skills", "memories", "desktop"},
    "desktop": {"conversationDetailMode"},
    "features": {"omit_skill_descriptions", "memories", "unified_exec", "shell_snapshot", "js_repl"},
    "memories": {"generate_memories", "use_memories"},
    "mcp_servers": {"computer-use"},
    "mcp_servers.computer-use": {"enabled", "command", "args", "cwd"},
    "skills": {"config"},
}
_ENUMS = {
    "desktop.conversationDetailMode": {"STEPS_PROSE", "STEPS_COMMANDS"},
    "model_reasoning_effort": {"none", "minimal", "low", "medium", "high", "xhigh", "ultra"},
    "approval_policy": {"untrusted", "on-failure", "on-request", "never"},
    "sandbox_mode": {"read-only", "workspace-write", "danger-full-access"},
    "web_search": {"disabled", "cached", "live"},
}


def _private(value):
    return "private-" + hmac.digest(_KEY, repr(value).encode(), "sha256").hex()[:32]


def _selector(rule):
    if not isinstance(rule, dict):
        return _private(rule)
    name, source = rule.get("name"), rule.get("path")
    if isinstance(source, str):
        name = Path(source).parent.name
    label = f"{name}." if isinstance(name, str) and name in _WEB_SKILLS else ""
    return label + _private((rule.get("name"), source))


def _fields(value, path=""):
    if isinstance(value, dict) and value:
        for name, child in value.items():
            public = name in _NAMES.get(path, ())
            if path.startswith("skills.config."):
                public = name == "enabled"
            key = name if public else _private((path, name))
            yield from _fields(child, f"{path}.{key}" if path else key)
    elif path == "skills.config" and isinstance(value, list) and value:
        # Match overrides by selector, so an unrelated insertion does not renumber them.
        seen = {}
        for rule in value:
            key = _selector(rule)
            seen[key] = seen.get(key, 0) + 1
            yield from _fields(rule, f"{path}.{key}.{seen[key]}")
    elif isinstance(value, bool) and ("private-" not in path or path.endswith(".enabled")):
        yield path, value
    elif isinstance(value, str) and (value in _ENUMS.get(path, ()) or
                                    path == "model" and _MODEL.fullmatch(value)):
        yield path, value
    elif path:
        yield path, _private((path, value))


def snapshot(path: Path) -> dict:
    result = {"status": "missing", "sha256": None, "mtime_ns": None, "settings": {}}
    try:
        with path.open("rb") as stream:
            raw = stream.read()
            result["mtime_ns"] = os.fstat(stream.fileno()).st_mtime_ns
        result["sha256"] = sha256(raw).hexdigest()
        result["settings"] = dict(_fields(tomllib.loads(raw.decode("utf-8"))))
        result["status"] = "ok"
    except FileNotFoundError:
        pass
    except OSError:
        result["status"] = "unreadable"
    except (ValueError, RecursionError):
        result["status"] = "invalid"
    return result


def changes(before: dict, after: dict) -> dict:
    """Separate file changes from semantic changes. Unparseable inputs have no field diff."""
    a, b = before["settings"], after["settings"]
    if {before["status"], after["status"]} - {"ok", "missing"}:
        a, b = {}, {}
    return {
        "changed": before != after,
        "content_changed": before["sha256"] != after["sha256"],
        "mtime_changed": before["mtime_ns"] != after["mtime_ns"],
        "added": sorted(b.keys() - a.keys()),
        "removed": sorted(a.keys() - b.keys()),
        "modified": sorted(k for k in a.keys() & b.keys() if a[k] != b[k]),
    }
