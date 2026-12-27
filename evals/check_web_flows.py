"""Join independent browser evidence to an activation run without executing generated HTML."""

import argparse
from hashlib import sha256
import json
from pathlib import Path
import sys

from check_web_activation import attempts

ENGINES = ("chromium", "webkit")


def assess(folder, cases, evidence):
    expected = {tag for tag, _, _ in attempts()}
    if set(cases) != expected or not isinstance(evidence, list):
        raise ValueError("Incomplete activation report or invalid evidence")
    sites = expected - {"data"}
    rows = {}
    for row in evidence:
        key = (row["tag"], row["engine"])
        if key in rows or key[0] not in sites or key[1] not in ENGINES:
            raise ValueError("Unexpected or duplicate observation")
        rows[key] = row

    flows = {}
    for tag in sorted(sites):
        path = folder / tag / "index.html"
        digest = sha256(path.read_bytes()).hexdigest() if path.is_file() and not path.is_symlink() else None
        flows[tag] = {}
        for engine in ENGINES:
            row = rows.get((tag, engine))
            if not digest or digest != cases[tag].get("output_sha256"):
                outcome = "artifact_mismatch"
            elif not row:
                outcome = "not_run"
            elif digest != row.get("sha256"):
                outcome = "evidence_mismatch"
            elif (row.get("pass") is not True or not isinstance(row.get("tests"), dict)
                  or not row["tests"] or not all(v is True for v in row["tests"].values())):
                outcome = "browser_failed"
            else:
                outcome = "passed"
            flows[tag][engine] = outcome
    activation = all(case.get("passed") is True for case in cases.values())
    browser = all(result == "passed" for engines in flows.values() for result in engines.values())
    return dict(activation_passed=activation, browser_passed=browser, flows=flows, passed=activation and browser)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("directory", type=Path, help="activation output directory")
    parser.add_argument("evidence", type=Path, help="JSON array of browser observations")
    args = parser.parse_args()
    try:
        cases = json.loads((args.directory / "results.json").read_text(encoding="utf-8"))["cases"]
        result = assess(args.directory, cases, json.loads(args.evidence.read_text(encoding="utf-8")))
    except (ValueError, OSError, KeyError, TypeError, AttributeError):
        print("Invalid or incomplete web evaluation input.", file=sys.stderr)
        return 1
    print(json.dumps(result, indent=2))
    return int(not result["passed"])


if __name__ == "__main__":
    sys.exit(main())
