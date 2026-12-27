# /// script
# requires-python = ">=3.9"
# dependencies = ["PyYAML>=6"]
# ///
"""Check skill metadata and fixtures, or run a blind description-routing exercise."""

import argparse
from collections import Counter
from hashlib import sha256
import json
from pathlib import Path
import re
import sys

from sync_web_design import check_web_design

try:
    import yaml
except ImportError:
    sys.exit("PyYAML is required. Install it in your environment or run uv run evals/check.py.")

ROOT = Path(__file__).resolve().parents[1]
KINDS = ("explicit", "implicit", "contextual", "negative")


def require(condition, message):
    if not condition:
        raise ValueError(message)


def read_catalog():
    catalog = {}
    for path in sorted((ROOT / "skills").glob("*/SKILL.md")):
        parts = re.split(r"^---[ \t]*$", path.read_text(encoding="utf-8"), maxsplit=2, flags=re.M)
        require(len(parts) == 3 and not parts[0] and parts[2].strip(), f"{path}: missing header or body")
        meta = yaml.safe_load(parts[1])
        name = path.parent.name
        require(isinstance(meta, dict) and meta.get("name") == name, f"{path}: name mismatch")
        require(len(name) <= 64 and re.fullmatch(r"[a-z0-9]+(-[a-z0-9]+)*", name), f"{path}: invalid name")
        desc = meta.get("description")
        require(isinstance(desc, str) and 0 < len(desc.strip()) <= 1024, f"{path}: invalid description")
        for target in re.findall(r'\]\(((?:references|scripts|assets)/[^)#]+)', parts[2]):
            link = (path.parent / target).resolve()
            require(path.parent in link.parents and link.exists(), f"{path}: bad local link {target}")
        ui = path.parent / "agents/openai.yaml"
        if ui.exists():
            prompt = yaml.safe_load(ui.read_text(encoding="utf-8"))["interface"]["default_prompt"]
            require(mentions(prompt, name), f"{ui}: missing ${name} in default prompt")
        catalog[name] = desc
    require(catalog, "No skills found")
    return catalog


def mentions(prompt, name):
    return re.search(r"\$" + re.escape(name) + r"(?![\w-])", prompt) is not None


def read_cases(catalog):
    cases = {}
    coverage = Counter()
    for line in (ROOT / "evals/cases.jsonl").read_text(encoding="utf-8").splitlines():
        case = json.loads(line)
        title, name, kind, prompt = (case[k] for k in ("id", "skill", "kind", "prompt"))
        require(isinstance(title, str) and title.strip() and name in catalog and kind in KINDS,
                f"{title}: invalid case metadata")
        checks = case["checks"]
        require(isinstance(checks, list) and checks and all(isinstance(c, str) and c.strip() for c in checks),
                f"{title}: expected observable checks")
        require(isinstance(prompt, str) and prompt.strip(), f"{title}: missing prompt")
        named = {skill for skill in catalog if mentions(prompt, skill)}
        require(named == ({name} if kind == "explicit" else set()), f"{title}: wrong invocation")
        key = sha256(title.encode()).hexdigest()[:8]
        require(key not in cases, f"{title}: duplicate ID or key collision")
        cases[key] = case
        coverage[name, kind] += 1
    for name in catalog:
        for kind in KINDS:
            require(coverage[name, kind], f"{name}: missing {kind} case")
    return dict(sorted(cases.items()))


def score(catalog, cases, results):
    require(isinstance(results, dict) and results.keys() == cases.keys(), "Expected exactly one result per prompt")
    passed = Counter()
    for key, case in cases.items():
        names = results[key]
        require(isinstance(names, list) and all(name in catalog for name in names)
                and len(names) == len(set(names)), f"{key}: invalid skill list")
        kind = case["kind"]
        if (case["skill"] in names) == (kind != "negative"):
            passed[kind] += 1
        else:
            print(f"MISS {case['id']} ({kind}) selected {names}")
    for kind in KINDS:
        count = sum(case["kind"] == kind for case in cases.values())
        print(f"{kind}: {passed[kind]}/{count}")
    return int(sum(passed.values()) != len(cases))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--blind", action="store_true", help="export catalog and prompts without labels or rubrics")
    mode.add_argument("--score", type=Path, help="score JSON mapping prompt keys to selected skill name arrays")
    args = parser.parse_args()
    check_web_design()
    catalog = read_catalog()
    cases = read_cases(catalog)
    if args.blind:
        print(json.dumps({"catalog": catalog, "prompts": {k: v["prompt"] for k, v in cases.items()}},
                         ensure_ascii=False, indent=2))
    elif args.score:
        return score(catalog, cases, json.loads(args.score.read_text(encoding="utf-8")))
    else:
        print(f"Checked {len(catalog)} skills and {len(cases)} case definitions. No model was run.")
    return 0


if __name__ == "__main__":
    try:
        sys.exit(main())
    except (OSError, ValueError, KeyError, TypeError, yaml.YAMLError) as error:
        sys.exit(f"Evaluation input error: {error}")
