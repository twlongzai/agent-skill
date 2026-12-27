"""Describe shell events with fixed labels only. These hints never grant read credit."""

import re
import shlex


ERRORS = {
    "MODULE_NOT_FOUND": r"\b(?:ERR_)?MODULE_NOT_FOUND\b|Cannot find (?:module|package) ",
    "COMMAND_NOT_FOUND": r"command not found|^\S+ not found$",
    "NOT_GIT_REPOSITORY": r"^fatal: not a git repository\b",
    "NO_MATCHES": r"no matches found:",
    "FILE_NOT_FOUND": r"No such file or directory|\bENOENT\b",
    "PERMISSION_DENIED": r"Permission denied|Operation not permitted|\bEACCES\b",
    "TIMEOUT": r"timed out|TimeoutError|\bETIMEDOUT\b",
}


def error_types(text):
    if not isinstance(text, str):
        return []
    # Ignore inline markup and source examples that merely mention an error.
    text = "\n".join(line for line in text.splitlines() if "<" not in line and "`" not in line)
    return [key for key, pattern in ERRORS.items() if re.search(pattern, text, re.I | re.M)]


def actions(command):
    """Unwrap the CLI shell and classify common actions without retaining arguments."""
    if not isinstance(command, str):
        return ["unknown"]
    try:
        words = shlex.split(command)
        if (len(words) == 3 and words[0].split("/")[-1] in {"sh", "bash", "zsh"}
                and words[1] in {"-c", "-lc"}):
            command = words[2]
        lexer = shlex.shlex(command, posix=True, punctuation_chars=";&|<>\n")
        lexer.whitespace = " \t\r"
        lexer.whitespace_split = True
        lexer.commenters = ""
        parts = [[]]
        for token in lexer:
            if re.fullmatch(r"[;&|\n]+", token):
                if parts[-1]:
                    parts.append([])
            else:
                parts[-1].append(token)
    except ValueError:
        return ["unknown"]
    return [classify(part) for part in parts if part] or ["unknown"]


def classify(part):
    tool = part[0].split("/")[-1]
    args = " ".join(part[1:])
    if tool == "git":
        # Match the subcommand, never a path or config value named "status".
        i = 1
        while i < len(part) and part[i] in {"-C", "-c", "--no-optional-locks"}:
            i += 1 if part[i] == "--no-optional-locks" else 2
        if i < len(part) and part[i] in {"status", "rev-parse", "ls-files", "diff"}:
            return "probe_git"
    if tool in {"cat", "sed", "head", "tail", "less", "bat"}:
        if any(arg.split("/")[-1] == "SKILL.md" for arg in part[1:]):
            return "read_skill"
        return "read_reference" if "references/" in args else "read_file"
    if tool == "node" and "probe_playwright.mjs" in args:
        return "probe_playwright"
    if tool == "node" and "require.resolve" in args:
        return "probe_playwright" if "playwright" in args else "probe_module"
    if tool in {"which", "type", "command"} or args in {"-v", "--version", "root -g"}:
        return "probe_tool"
    if tool in {"ls", "find", "rg", "pwd"}:
        return "probe_playwright" if "playwright" in args else "inspect_files"
    return "other"


def diagnose(item, bodies):
    summary = actions(item.get("command"))
    output = item.get("aggregated_output")
    if not isinstance(output, str):
        output = ""
    remaining = output
    for body in bodies.values():
        remaining = remaining.replace(body, "")
    partial = [name for name, body in bodies.items() if body not in output and
               re.search(rf"^name:[ \t]+{re.escape(name)}[ \t]*$", remaining, re.M)]
    errors = error_types(remaining)
    errors.extend(key for key in error_types(item.get("stderr")) if key not in errors)
    return {"summary": summary[:16], "compound": len(summary) > 1,
            "probe": any(label.startswith("probe_") for label in summary),
            "partial": partial, "errors": errors}
