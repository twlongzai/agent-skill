"""Run fresh Codex sessions against the two web skills in this checkout."""

import argparse
from concurrent.futures import ThreadPoolExecutor
from hashlib import sha256
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
from tempfile import TemporaryDirectory
from threading import Timer
import tomllib

SKILLS = Path(__file__).resolve().parents[1] / "skills"
STATIC, WEB = "static-website-builder", "web-design-engineer"
BOTH = (STATIC, WEB)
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


def skill_overrides():
    """Hide duplicate personal installations for this process only."""
    home = Path(os.environ.get("CODEX_HOME", Path.home() / ".codex"))
    config = home / "config.toml"
    settings = tomllib.loads(config.read_text(encoding="utf-8")) if config.exists() else {}
    paths = [base / name / "SKILL.md" for name in BOTH
             for base in (home / "skills", Path.home() / ".agents/skills")]
    hidden = {str(path) for path in paths if path.is_file()}
    if not hidden:
        return []
    rules = [r for r in settings.get("skills", {}).get("config", []) if r.get("path") not in hidden]
    rules.extend({"path": path, "enabled": False} for path in sorted(hidden))
    entries = ["{" + ",".join(f"{k}={json.dumps(v)}" for k, v in rule.items()) + "}" for rule in rules]
    return ["-c", "skills.config=[" + ",".join(entries) + "]"]


def stage(root, work, options):
    subprocess.run(["git", "init", "-q", str(root)], check=True)
    folder = root / ".agents/skills"
    for name in BOTH:
        shutil.copytree(SKILLS / name, folder / name)
    # A duplicate or missing catalog entry makes a negative control inconclusive.
    raw = subprocess.check_output(["codex", "debug", "prompt-input", *options, "test"],
                                  cwd=work, text=True, timeout=45)
    lines = [line for msg in json.loads(raw) for part in msg.get("content", [])
             for line in part.get("text", "").splitlines()]
    aliases = [m[1] for line in lines if (m := re.fullmatch(r"- `(\w+)` = `(.+)`", line))
               and Path(m[2]).resolve() == folder]
    for name in BOTH:
        rows = [line for line in lines if line.startswith(f"- {name}:")]
        if len(rows) != 1 or not any(f"(file: {alias}/{name}/SKILL.md)" in rows[0]
                                      for alias in [*aliases, str(folder)]):
            raise ValueError(f"Cannot verify a unique staged catalog entry for {name}")


def score(events, required, bodies, output):
    """Observe the output file as events arrive. An event that also writes it is too late."""
    reads = []
    first_write = None
    completed = False
    for event in events:
        if event["type"] == "turn.completed":
            completed = True
        if event["type"] != "item.completed":
            continue
        item = event["item"]
        if first_write is None and output.exists():
            first_write = item["id"]
        if item["type"] != "command_execution":
            continue
        text = item.get("aggregated_output", "")
        hits = [name for name in BOTH if bodies[name] in text]
        if hits:
            success = item.get("exit_code") == 0 and item.get("status") == "completed"
            reads.append({"event": item["id"], "skills": hits, "before_write": first_write is None,
                          "success": success})
    observed = {s for r in reads if r["before_write"] and r["success"] for s in r["skills"]}
    passed = set(required) <= observed if required else not reads
    return {"completed": completed, "first_write": first_write, "reads": reads,
            "activation_passed": bool(completed and first_write and passed)}


def execute(options, prompt, required, bodies, path):
    command = ["codex", "exec", *options, "--ephemeral", "--no-subagents",
               "--no-read-memories", "--web-search", "disabled", "--sandbox",
               "workspace-write", "--json", "-"]
    with subprocess.Popen(command, cwd=path.parent, stdin=subprocess.PIPE, stdout=subprocess.PIPE,
                          stderr=subprocess.DEVNULL, text=True, encoding="utf-8") as child:
        timeout = Timer(1200, child.kill)
        timeout.start()
        try:
            child.stdin.write(prompt)
            child.stdin.close()
            events = (json.loads(line) for line in child.stdout if line.strip())
            record = score(events, required, bodies, path)
            if child.wait() != 0:
                raise ValueError(f"Codex exited {child.returncode} or timed out")
            return record
        finally:
            if child.poll() is None:
                child.kill()
            timeout.cancel()


def run_case(tag, destination, options, bodies):
    required, request = CASES[tag]
    prompt = request + (DELIVERY if required else "")
    if any(name in prompt for name in BOTH):
        raise ValueError("An implicit prompt names a target skill")
    output = "index.html" if required else "recipes.json"
    with TemporaryDirectory(prefix="web-eval-") as temp:
        root = Path(temp).resolve()
        work = root / "site"
        work.mkdir()
        stage(root, work, options)
        if tag != "calculator":
            for filename, text in RECIPES.items():
                (work / filename).write_text(text, encoding="utf-8")
        path = work / output
        record = execute(options, prompt, required, bodies, path)
        if path.is_symlink() or not path.is_file():
            raise ValueError(f"Missing regular output file {output}")
        text = path.read_text(encoding="utf-8")
        if required:
            artifact_ok = bool(re.search(r"<(?:html|body|main)\b", text, re.I))
        else:
            data = json.loads(text)
            artifact_ok = (sorted(data, key=lambda r: r["title"]) ==
                           [{"title": title, "servings": 2} for title in sorted(["白飯", "冷泡茶"])]
                           and all(type(row["servings"]) is int for row in data))
        if destination:
            (destination / tag).mkdir()
            shutil.copyfile(path, destination / tag / output)
        return dict(record, prompt=prompt, required=required, artifact_ok=artifact_ok,
                    output_sha256=sha256(path.read_bytes()).hexdigest(),
                    passed=record["activation_passed"] and artifact_ok)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output-dir", type=Path, help="new directory for evidence and generated artifacts")
    parser.add_argument("--jobs", type=int, choices=range(1, 9), default=1, help="concurrent sessions")
    args = parser.parse_args()
    if args.output_dir:
        args.output_dir.mkdir(parents=True)
    version = subprocess.check_output(["codex", "--version"], text=True).strip()
    options = skill_overrides()
    bodies = {s: (SKILLS / s / "SKILL.md").read_text(encoding="utf-8").strip() for s in BOTH}

    def check(tag):
        try:
            record = run_case(tag, args.output_dir, options, bodies)
        except subprocess.TimeoutExpired:
            record = {"passed": False, "error": "Codex timed out"}
        except subprocess.CalledProcessError as exc:
            record = {"passed": False, "error": f"{exc.cmd[0]} {exc.cmd[1]} exited {exc.returncode}"}
        except (ValueError, KeyError, TypeError, OSError) as exc:
            record = {"passed": False, "error": str(exc)}
        print("PASS" if record["passed"] else "FAIL", tag, record.get("error", record.get("reads")), flush=True)
        return record

    with ThreadPoolExecutor(args.jobs) as pool:
        results = dict(zip(CASES, pool.map(check, CASES)))
    if args.output_dir:
        hashes = {s: sha256((SKILLS / s / "SKILL.md").read_bytes()).hexdigest() for s in BOTH}
        report = {"cli": version, "skill_sha256": hashes, "cases": results}
        (args.output_dir / "results.json").write_text(json.dumps(report, ensure_ascii=False, indent=2)
                                                      + "\n", encoding="utf-8")
    total = sum(r["passed"] for r in results.values())
    print(f"Codex web activation: {total}/{len(CASES)}")
    return int(total != len(CASES))


if __name__ == "__main__":
    sys.exit(main())
