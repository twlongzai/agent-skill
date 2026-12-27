"""Summarize full text matches and CLI usage. None of these diagnostics grants credit."""

TOKEN_FIELDS = ("input_tokens", "cached_input_tokens", "output_tokens")
READ_FIELDS = ("skill_reads", "reference_reads", "failed_skill_reads", "failed_reference_reads")


def normalize_usage(raw):
    """Keep a complete, internally consistent set of reported counters or no sample."""
    if not isinstance(raw, dict):
        return None
    counts = {field: raw.get(field) for field in TOKEN_FIELDS}
    if any(type(n) is not int or n < 0 for n in counts.values()):
        return None
    uncached = counts["input_tokens"] - counts["cached_input_tokens"]
    if uncached < 0:
        return None
    return dict(counts, uncached_input_tokens=uncached)


def case_metrics(record):
    """Count complete skill copies. A failed attempt cannot make a retry redundant."""
    required = set(record["required"])
    reads = record.get("reads", [])
    commands = record.get("commands", [])
    observed = (record.get("completed") is True and "stream" not in record.get("read_failures", {})
                and "reads" in record and "commands" in record)
    successful = [r for r in reads if r.get("success") is True and r.get("skills")]
    skills = [s for r in successful for s in r["skills"]]
    chosen = set(skills)
    early = {s for r in successful if r.get("before_write") is True for s in r["skills"]}
    written = observed and record.get("first_write") is not None
    before = written and bool(required) and required <= early
    exact = before and chosen == required
    repeated = len(skills) - len(chosen)
    first = successful[0] if successful else {}
    correct = (written and first.get("before_write") is True and bool(first.get("skills"))
               and set(first["skills"]) <= required)
    return {
        "observed": observed,
        "required": len(required),
        "required_read": len(required & chosen),
        "before_write": before,
        "first_choice": correct,
        "exact_selection": exact,
        "exact_once": exact and repeated == 0,
        "extra": len(chosen - required),
        "repeated": repeated,
        "joint_read": sum(len(set(r["skills"])) > 1 for r in successful),
        "skill_reads": len(skills),
        "failed_skill_reads": sum(len(r.get("skills", [])) for r in reads if r.get("success") is not True),
        "reference_reads": sum(len(set(c.get("references", []))) for c in commands if c.get("success") is True),
        "failed_reference_reads": sum(len(set(c.get("references", []))) for c in commands
                                      if c.get("success") is not True),
    }


def ratio(count, total):
    return {"count": count, "total": total, "rate": count / total if total else None}


def summarize_metrics(results):
    """Include every required attempt in coverage and report missing efficiency samples."""
    rows = [r["metrics"] for r in results.values()]
    sites = [r for r in rows if r["required"]]
    observed = [r for r in sites if r["observed"]]
    singles = [r for r in sites if r["required"] == 1]
    observed_singles = [r for r in singles if r["observed"]]

    def sessions(key, population):
        return ratio(sum(bool(r[key]) for r in population), len(population))

    samples = [u for r in results.values() if (u := normalize_usage(r.get("usage"))) is not None]
    usage = {field: sum(u[field] for u in samples) if samples else None
             for field in (*TOKEN_FIELDS, "uncached_input_tokens")}
    return {
        "observed": ratio(len(observed), len(sites)),
        "required_read": ratio(sum(r["required_read"] for r in sites), sum(r["required"] for r in sites)),
        "before_write": sessions("before_write", sites),
        "first_choice": sessions("first_choice", sites),
        "exact_selection": sessions("exact_selection", sites),
        "exact_once": sessions("exact_once", sites),
        "extra": sessions("extra", observed_singles),
        "repeated": sessions("repeated", observed),
        "joint_read": sessions("joint_read", observed),
        "single_skill": {
            "observed": ratio(len(observed_singles), len(singles)),
            "first_choice": sessions("first_choice", singles),
            "exact_selection": sessions("exact_selection", singles),
            "exact_once": sessions("exact_once", singles),
            "repeated": sessions("repeated", observed_singles),
        },
        "reads": {field: sum(r[field] for r in rows) for field in READ_FIELDS},
        "usage": dict(usage, reported=len(samples), total=len(rows)),
    }
