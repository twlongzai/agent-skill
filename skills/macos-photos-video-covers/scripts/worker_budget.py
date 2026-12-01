#!/usr/bin/env python3
"""Estimate how many local macOS video-analysis jobs can run now."""

import argparse
import json
import os
import platform
import re
import subprocess
import time
from pathlib import Path


MIB = 1024**2
PILOT_BYTES = 512 * MIB


def query(command):
    try:
        result = subprocess.run(
            command, capture_output=True, text=True, timeout=5,
            env={**os.environ, "LC_ALL": "C"},
        )
    except (OSError, subprocess.TimeoutExpired):
        return ""
    return result.stdout if result.returncode == 0 else ""


def integer_field(pattern, text):
    match = re.search(pattern, text, re.MULTILINE)
    return int(match[1]) if match else None


def observe():
    vm = query(["/usr/bin/vm_stat"])
    pressure = query(["/usr/bin/memory_pressure", "-Q"])
    page_size = integer_field(r"page size of (\d+) bytes", vm)
    free_pages = integer_field(r"^Pages free:\s+(\d+)", vm)
    return {
        "sampled_at_epoch": int(time.time()),
        "page_size_bytes": page_size,
        "available_bytes": page_size * free_pages if page_size and free_pages is not None else None,
        "swapouts": integer_field(r"^Swapouts:\s+(\d+)", vm),
        "pressure_query_percent": integer_field(r"System-wide memory free percentage:\s*(\d+)%", pressure),
        "logical_cpu_count": os.cpu_count() or 1,
    }


def choose(observed, previous, jobs, worker_peak, agent_limit):
    available = observed["available_bytes"]
    pressure = observed["pressure_query_percent"]
    reserve = max(768 * MIB, (available or 0) // 4)
    budget = max(0, (available or 0) - reserve)
    # Reserve a margin for decoding surfaces, Vision and mixed video formats.
    per_job = max(PILOT_BYTES, (worker_peak * 3 + 1) // 2 + 192 * MIB) if worker_peak else None
    cpu_slots = max(1, observed["logical_cpu_count"] // 2)
    current_swapouts = observed["swapouts"]
    old_swapouts = previous.get("swapouts")
    swap_grew = (
        isinstance(old_swapouts, int) and current_swapouts is not None
        and previous.get("page_size_bytes") == observed["page_size_bytes"]
        and current_swapouts > old_swapouts
    )
    slots = 0
    pilot = False
    if jobs == 0:
        reason = "no_pending_jobs"
    elif available is None or pressure is None or not 0 <= pressure <= 100:
        reason = "telemetry_unavailable"
    elif pressure < 20 or swap_grew:
        reason = "pause_and_recheck_memory"
    elif per_job is None:
        pilot = budget >= PILOT_BYTES
        reason = "measure_one_pilot" if pilot else "insufficient_pilot_memory"
    else:
        slots = min(jobs, cpu_slots, budget // per_job)
        reason = "measured_worker_budget" if slots else "insufficient_worker_memory"

    # With one slot the coordinator can run the analysis directly.
    subagents = min(slots, agent_limit or 0)
    return {
        **observed,
        "reserved_bytes": reserve,
        "analysis_budget_bytes": budget,
        "measured_worker_peak_bytes": worker_peak,
        "planned_bytes_per_job": per_job,
        "swapouts_increased": swap_grew,
        "max_parallel_local_jobs": slots,
        "max_analysis_subagents": subagents if subagents >= 2 else 0,
        "pilot_can_run": pilot,
        "reason": reason,
    }


def nonnegative(text):
    value = int(text)
    if value < 0:
        raise argparse.ArgumentTypeError("expected a nonnegative integer")
    return value


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--jobs", type=nonnegative, required=True, help="number of pending videos")
    parser.add_argument("--agent-limit", type=nonnegative, help="available runtime subagent slots")
    parser.add_argument("--worker-peak-bytes", type=nonnegative, help="maximum observed per-job bytes")
    parser.add_argument("--previous", type=Path, help="previous probe from the same Mac and run")
    args = parser.parse_args()
    if platform.system() != "Darwin":
        parser.exit(2, "Run this probe on the Mac that will decode the videos.\n")
    previous = {}
    if args.previous:
        try:
            previous = json.loads(args.previous.read_text(encoding="utf-8"))
        except (OSError, ValueError) as error:
            parser.error(f"Cannot read previous probe: {error}")
        if not isinstance(previous, dict):
            parser.error("Previous probe must be a JSON object.")
    print(json.dumps(
        choose(observe(), previous, args.jobs, args.worker_peak_bytes, args.agent_limit),
        indent=2,
    ))


if __name__ == "__main__":
    main()
