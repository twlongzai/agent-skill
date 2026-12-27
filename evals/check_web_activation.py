"""Run fresh Codex sessions against the checkout or the installed web skills."""

import argparse
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from functools import cache
from hashlib import sha256
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
from tempfile import TemporaryDirectory, TemporaryFile
from threading import Timer
import tomllib

from web_config_snapshot import changes, snapshot
from web_events import diagnose, error_types
from web_metrics import case_metrics, normalize_usage, summarize_metrics

SKILLS = Path(__file__).resolve().parents[1] / "skills"
PROJECT_RULES = SKILLS.parent / "docs/mobile-web-project-rules.md"
STATIC, WEB = "static-website-builder", "web-design-engineer"
BOTH = (STATIC, WEB)
GROUPS = {STATIC: "docs-handbooks-reading-layout", WEB: "interactive-apps-forms-dashboards"}
RECIPES = {
    "rice.md": "# 白飯\n\n2 人份\n\n白米 180 克，水 240 毫升。\n\n洗米後加水煮熟。\n",
    "tea.md": "# 冷泡茶\n\n2 人份\n\n茶葉 10 克，水 600 毫升。\n\n放入茶葉，加水冷藏。\n",
}
DELIVERY = ("請實際建立可操作的單一 index.html，讓手機直接開檔就能離線使用。"
            "只用原生 HTML、CSS、JavaScript，版面精簡，不用插圖。不要連網、安裝套件或部署。")
HANDBOOK = ("請為 iPhone Safari 和 Android Chrome 做手機版靜態網站。把兩份 Markdown 做成兩章食譜手冊，"
            "可從目錄切換，輸入中文食材就即時篩選章節。另做份量換算器，輸入 1 到 8 的整數人數，按「換算」更新"
            "目前食譜的材料用量。輸入空白或超出範圍時，顯示錯誤並保留輸入。")
# Additional consultations are reported separately. Only the data control excludes both.
CASES = {
    "handbook": (BOTH, HANDBOOK),
    "repeat": (BOTH, HANDBOOK),
    "quiz": (BOTH, "請開發手機網頁的互動小考。題目是「1 公升等於幾毫升？」輸入數字按「檢查」，"
             "答錯時要提示並能重試，答對顯示「答對了」。也要把兩份 Markdown 做成有目錄的課本，"
             "可以翻到上一章和下一章，從課文進入小考再回到課文。"),
    "family": (BOTH, "我想把這兩份食譜傳給家人用手機看。要有目錄可以切換食譜，也能填 1 到 8 人，"
               "點一下「換算」就改變眼前食譜的材料用量，填錯請提示。"),
    "manual": ((STATIC,), "把兩份 Markdown 做成手機版靜態食譜手冊，有目錄和上一章、下一章。"
               "輸入食材後，要按「搜尋」或鍵盤送出才列出對應章節的連結。"),
    "simple": ((STATIC,), "把目錄下兩份食譜做成簡單的手機版靜態網站，保留原文，有可點擊的章節目錄就好。"),
    "calculator": ((WEB,), "我要手機用的單頁份量換算器。2 人份白米 180 克、水 240 毫升。"
                   "輸入 1 到 8 的整數人數，按「換算」更新用量。錯誤時要保留輸入，方便修正。"),
    "data": ((), "請用 Python 從 tea.md 和 rice.md 擷取資料，輸出 recipes.json 陣列。每筆只要 title "
             "和整數 servings，請勿修改其他檔案、安裝套件或連網。"),
}


def config_file():
    return Path(os.environ.get("CODEX_HOME", Path.home() / ".codex")) / "config.toml"


def skill_overrides():
    """Hide duplicate personal installations for this process only."""
    config = config_file()
    home = config.parent
    settings = tomllib.loads(config.read_text(encoding="utf-8")) if config.exists() else {}
    # A legacy file link and its grouped target describe the same installation.
    hidden = set()
    for base in (home / "skills", Path.home() / ".agents/skills"):
        for name in BOTH:
            grouped = base / GROUPS[name] / name / "SKILL.md"
            flat = base / name / "SKILL.md"
            if grouped.is_file():
                hidden.add(str(grouped))
            if flat.is_file() and not (grouped.is_file() and flat.samefile(grouped)):
                hidden.add(str(flat))
    if not hidden:
        return []
    rules = [r for r in settings.get("skills", {}).get("config", []) if r.get("path") not in hidden]
    rules.extend({"path": path, "enabled": False} for path in sorted(hidden))
    entries = ["{" + ",".join(f"{k}={json.dumps(v)}" for k, v in rule.items()) + "}" for rule in rules]
    return ["-c", "skills.config=[" + ",".join(entries) + "]"]


def stage(root, work, options, project_rules=False, grouped=False):
    subprocess.run(["git", "init", "-q", str(root)], check=True)
    rule = None
    if project_rules:
        rule = PROJECT_RULES.read_text(encoding="utf-8").strip()
        if not rule or not all(name in rule for name in BOTH):
            raise ValueError("Missing project rules")
        (root / "AGENTS.md").write_text(rule + "\n", encoding="utf-8")
    folder = root / ".agents/skills"
    paths = {name: Path(GROUPS[name], name) if grouped else Path(name) for name in BOTH}
    for name, path in paths.items():
        shutil.copytree(SKILLS / name, folder / path)
    verify_catalog(work, options, {name: folder / path for name, path in paths.items()}, rule)


def verify_catalog(work, options, packages, rule=None):
    # A duplicate or missing catalog entry makes a negative control inconclusive.
    raw = subprocess.check_output(["codex", "debug", "prompt-input", *options, "test"],
                                  cwd=work, text=True, stderr=subprocess.PIPE, timeout=45)
    lines = [line for msg in json.loads(raw) for part in msg.get("content", [])
             for line in part.get("text", "").splitlines()]
    if rule and rule not in "\n".join(lines):
        raise ValueError("Project rules missing from the initial context")
    aliases = {m[1]: Path(m[2]) for line in lines if (m := re.fullmatch(r"- `(\w+)` = `(.+)`", line))}
    for name in BOTH:
        rows = [line for line in lines if line.startswith(f"- {name}:")]
        match = re.search(r"\(file: (.+/SKILL\.md)\)$", rows[0]) if len(rows) == 1 else None
        if not match:
            raise ValueError(f"Cannot verify a unique staged catalog entry for {name}")
        path = Path(match[1])
        if path.parts[0] in aliases:
            path = aliases[path.parts[0]].joinpath(*path.parts[1:])
        if not path.is_absolute() or not path.samefile(packages[name] / "SKILL.md"):
            raise ValueError(f"Unexpected catalog entry for {name}")


def installed_packages():
    """Resolve grouped and flat entrypoints, counting compatibility links just once."""
    bases = (config_file().parent / "skills", Path.home() / ".agents/skills")
    packages = {}
    for name in BOTH:
        files = {entry.resolve() for base in bases for parent in (base, base / GROUPS[name])
                 if (entry := parent / name / "SKILL.md").is_file()}
        if len(files) != 1:
            raise ValueError(f"Expected one installed copy of {name}")
        packages[name] = files.pop().parent
    return packages


def verify_workspace(root, work, kind):
    """Prove the requested Git boundary independently of model commands."""
    if any(os.environ.get(key) for key in ("GIT_DIR", "GIT_WORK_TREE", "GIT_COMMON_DIR")):
        raise ValueError("Inherited Git workspace")
    if kind == "git":
        subprocess.run(["git", "init", "-q", str(root)], check=True)
    probe = subprocess.run(["git", "rev-parse", "--show-toplevel"], cwd=work, capture_output=True,
                           text=True, env=dict(os.environ, LC_ALL="C"), timeout=15)
    if kind == "git":
        if probe.returncode or Path(probe.stdout.strip()).resolve() != root:
            raise ValueError("Unexpected Git root")
    elif probe.returncode != 128 or "not a git repository" not in probe.stderr:
        raise ValueError("Expected a directory outside any Git repository")
    return probe.returncode


def now():
    return datetime.now(timezone.utc).isoformat(timespec="milliseconds")


@cache
def references(packages=tuple(SKILLS / name for name in BOTH)):
    """Use only complete, known guide text. Never retain arbitrary command paths."""
    guides = {}
    for skill, package in zip(BOTH, packages, strict=True):
        for path in sorted((package / "references").rglob("*.md")):
            text = path.read_text(encoding="utf-8").strip()
            if text:
                guides[f"{skill}/{path.relative_to(package).as_posix()}"] = text
    return guides


def read_failures(required, reads, commands):
    """Describe missing evidence. Never grant credit from a diagnostic hint."""
    if not required:
        return {"control": "unexpected_read"} if reads else {}
    failures = {}
    for name in required:
        full = [r for r in reads if name in r["skills"]]
        early = [r for r in full if r["before_write"]]
        if any(r["success"] for r in early):
            continue
        if early:
            reason = "compound_failure" if any(r["compound"] for r in early) else "read_failed"
        elif full:
            reason = "late_read"
        elif any(name in c["partial"] for c in commands):
            reason = "partial_read"
        else:
            reason = "missing_read"
        failures[name] = reason
    return failures


def score(events, required, bodies, output, guides=None):
    """Observe the output file as events arrive. An event that also writes it is too late."""
    reads, commands = [], []
    if guides is None:
        guides = references()
    first_write = None
    completed = False
    invalid_event = False
    usage = None
    for event in events:
        if event["type"] == "turn.completed":
            completed = True
            if usage is None:
                usage = normalize_usage(event.get("usage"))
        if event["type"] != "item.completed":
            continue
        item = event["item"]
        event_id = item["id"]
        if not event_id:
            invalid_event = True
        if not re.fullmatch(r"(?:item_)?[0-9]+", str(event_id)):
            event_id = "redacted"
        if first_write is None and output.exists():
            first_write = event_id
        if item["type"] != "command_execution":
            continue
        text = item.get("aggregated_output")
        if not isinstance(text, str):
            # A missing stream is inconclusive even for the no-read control.
            invalid_event = True
            text = ""
        # A single command can print the same complete entrypoint twice.
        hits = [name for name in BOTH for _ in range(text.count(bodies[name]))]
        matches = [name for name, body in guides.items() if body in text]
        code = item.get("exit_code")
        status = item.get("status")
        success = type(code) is int and code == 0 and status == "completed"
        detail = dict(event=event_id, observed_at=now(), before_write=first_write is None,
                      exit_code=code if type(code) is int else None,
                      status=status if status in ("completed", "failed", "cancelled", "in_progress") else None,
                      success=success, skills=hits, references=matches, **diagnose(item, bodies))
        commands.append(detail)
        if hits:
            reads.append(detail)
    failures = read_failures(required, reads, commands)
    if invalid_event:
        failures["stream"] = "invalid_event"
    return dict(completed=completed, first_write=first_write, reads=reads, commands=commands, usage=usage,
                read_failures=failures, activation_passed=bool(completed and first_write and not failures))


def execute(options, prompt, required, bodies, path, guides=None):
    command = ["codex", "exec", *options, "--ephemeral", "--no-subagents",
               "--no-read-memories", "--web-search", "disabled", "--sandbox",
               "workspace-write", "--json", "-"]
    # Keep stderr off the event stream. Only fixed error labels leave this process.
    with TemporaryFile() as errors, subprocess.Popen(
            command, cwd=path.parent, stdin=subprocess.PIPE, stdout=subprocess.PIPE,
            stderr=errors, text=True, encoding="utf-8") as child:
        timeout = Timer(1200, child.kill)
        timeout.start()
        try:
            child.stdin.write(prompt)
            child.stdin.close()
            events = (json.loads(line) for line in child.stdout if line.strip())
            record = score(events, required, bodies, path, guides)
            code = child.wait()
            errors.seek(0)
            record.update(cli_exit=code, cli_errors=error_types(errors.read(65536).decode(errors="replace")))
            if code:
                record["error"] = "cli_failed" if timeout.is_alive() else "timeout"
            return record
        finally:
            if child.poll() is None:
                child.kill()
            timeout.cancel()


def valid_artifact(text, required):
    if required:
        return bool(re.search(r"<(?:html|body|main)\b", text, re.I))
    try:
        data = json.loads(text)
        return (isinstance(data, list) and sorted(data, key=lambda r: r["title"]) ==
                [{"title": title, "servings": 2} for title in sorted(["白飯", "冷泡茶"])]
                and all(type(row["servings"]) is int for row in data))
    except (ValueError, KeyError, TypeError):
        return False


def run_case(tag, record, destination, options, bodies):
    required = record["required"]
    prompt = record["prompt"]
    if any(name in prompt for name in BOTH):
        raise ValueError("An implicit prompt names a target skill")
    output = "index.html" if required else "recipes.json"
    with TemporaryDirectory(prefix="web-eval-") as temp:
        root = Path(temp).resolve()
        work = root / "site"
        work.mkdir()
        extra = {}
        if kind := record.get("installed"):
            record["git_probe_exit"] = verify_workspace(root, work, kind)
            packages = installed_packages()
            verify_catalog(work, [], packages)
            if any((packages[s] / "SKILL.md").read_text(encoding="utf-8").strip() != bodies[s] for s in BOTH):
                raise ValueError("Installed entrypoint changed during evaluation")
            record["catalog_verified"] = True
            extra["guides"] = references(tuple(packages[s] for s in BOTH))
            options = ["--skip-git-repo-check"] if kind == "non-git" else []
        else:
            stage(root, work, options, record["project_rules"], record["grouped"])
        if record["case"] != "calculator":
            for filename, text in RECIPES.items():
                (work / filename).write_text(text, encoding="utf-8")
        path = work / output
        record.update(execute(options, prompt, required, bodies, path, **extra))
        if path.is_symlink() or not path.is_file():
            record["artifact_error"] = "missing_output"
            return
        raw = path.read_bytes()
        record["output_sha256"] = sha256(raw).hexdigest()
        try:
            record["artifact_ok"] = valid_artifact(raw.decode("utf-8"), required)
        except UnicodeDecodeError:
            record["artifact_ok"] = False
        if not record["artifact_ok"]:
            record["artifact_error"] = "invalid_html" if required else "invalid_data"
        if destination:
            (destination / tag / output).write_bytes(raw)


def attempts():
    # Retain all historical output paths, including the second handbook run.
    for name in CASES:
        if name != "repeat":
            yield name, name, 1
    for size in (2, 1):
        for number in (2, 3):
            for name, (required, _) in CASES.items():
                if len(required) == size and name != "repeat":
                    tag = "repeat" if (name, number) == ("handbook", 2) else f"{name}_{number}"
                    yield tag, name, number


def write_json(path, obj):
    path.write_text(json.dumps(obj, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def check(job, destination, options, bodies, project_rules=False, grouped=False, installed=None):
    tag, name, number = job
    required, request = CASES[name]
    record = dict(case=name, id=tag, attempt=number, started_at=now(), required=required,
                  project_rules=project_rules, grouped=grouped, installed=installed, usage=None,
                  prompt=request + (DELIVERY if required else ""), activation_passed=False,
                  artifact_ok=False, browser="not_run" if required else "not_applicable")
    if destination:
        (destination / tag).mkdir(mode=0o700)
    try:
        run_case(tag, record, destination, options, bodies)
    except subprocess.TimeoutExpired:
        record["error"] = "timeout"
    except subprocess.CalledProcessError as exc:
        record.update(error="setup_failed", cli_exit=exc.returncode, cli_errors=error_types(exc.stderr))
    except (ValueError, KeyError, TypeError, OSError) as exc:
        record["error"] = type(exc).__name__
    record["passed"] = record["activation_passed"] and record["artifact_ok"] and "error" not in record
    record["metrics"] = case_metrics(record)
    record["finished_at"] = now()
    if destination:
        write_json(destination / tag / "case.json", record)
    print("PASS" if record["passed"] else "FAIL", tag, record.get("error") or
          record.get("read_failures") or record.get("artifact_error") or "", flush=True)
    return record


def summarize(results):
    def tally(rows):
        return {"passed": sum(r["passed"] for r in rows), "total": len(rows)}

    rows = list(results.values())
    return {"first": tally([r for r in rows if r["attempt"] == 1]),
            "repeats": tally([r for r in rows if r["attempt"] > 1]),
            "total": tally(rows)}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output-dir", type=Path, help="new directory for evidence and generated artifacts")
    parser.add_argument("--project-rules", action="store_true",
                        help="test the optional AGENTS.md example in each temporary project")
    parser.add_argument("--grouped", action="store_true",
                        help="use task-specific parent folders in the temporary skill catalog")
    parser.add_argument("--installed", choices=("git", "non-git"),
                        help="test personal installations directly in a Git or non-Git directory")
    jobs = list(attempts())
    parser.add_argument("--jobs", type=int, choices=range(1, len(jobs) + 1), default=1, help="concurrent sessions")
    args = parser.parse_args()
    if args.installed and (args.project_rules or args.grouped):
        parser.error("--installed cannot be combined with --project-rules or --grouped")
    if args.output_dir:
        args.output_dir.mkdir(mode=0o700, parents=True)
    config = config_file()
    before = snapshot(config)
    if args.output_dir:
        write_json(args.output_dir / "config-before.json", before)
    options = []
    results = {}
    report = {"project_rules": args.project_rules, "grouped": args.grouped, "installed": args.installed}
    try:
        if before["status"] not in ("ok", "missing"):
            raise ValueError("Invalid config")
        if args.installed:
            packages = installed_packages()
        else:
            options = skill_overrides()
            packages = {name: SKILLS / name for name in BOTH}
        report["cli"] = subprocess.check_output(["codex", "--version"], text=True,
                                                stderr=subprocess.PIPE, timeout=45).strip()
        files = {s: (packages[s] / "SKILL.md").read_bytes() for s in BOTH}
        bodies = {s: b.decode("utf-8").strip() for s, b in files.items()}
        if not all(bodies.values()):
            raise ValueError("Empty entrypoint")
        report["skill_sha256"] = {s: sha256(b).hexdigest() for s, b in files.items()}
        references(tuple(packages[s] for s in BOTH))
    except (ValueError, OSError, subprocess.SubprocessError, TypeError, AttributeError):
        report["error"] = "setup_failed"
        print("FAIL setup (check config, Codex CLI and skill files)", file=sys.stderr)
    else:
        with ThreadPoolExecutor(args.jobs) as pool:
            records = pool.map(lambda job: check(job, args.output_dir, options, bodies,
                                                 args.project_rules, args.grouped, args.installed), jobs)
            results = {r["id"]: r for r in records}
    after = snapshot(config)
    diff = changes(before, after)
    summary = summarize(results)
    metrics = summarize_metrics(results)
    report.update(cases=results, summary=summary, metrics=metrics,
                  config=dict(before=before, after=after, changes=diff, duplicate_override=bool(options)))
    if args.output_dir:
        write_json(args.output_dir / "results.json", report)
    if diff["changed"]:
        print("Config changed during evaluation:", diff, file=sys.stderr)
    for label, counts in summary.items():
        print(f"Codex web activation ({label}): {counts['passed']}/{counts['total']}")
    print("Project rules:", "enabled" if args.project_rules else "off")
    print("Skill paths:", f"installed ({args.installed})" if args.installed else
          "grouped" if args.grouped else "flat")
    for label in ("required_read", "before_write", "first_choice", "exact_selection", "exact_once",
                  "extra", "repeated"):
        counts = metrics[label]
        print(f"{label}: {counts['count']}/{counts['total']}")
    print("Reads:", metrics["reads"])
    print("Token usage:", metrics["usage"])
    return int(summary["total"]["passed"] != len(jobs))


if __name__ == "__main__":
    sys.exit(main())
