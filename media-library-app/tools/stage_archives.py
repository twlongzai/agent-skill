#!/usr/bin/env python3
"""Stage media and sidecars from ZIP files without changing the archives."""

import argparse
import collections
import json
import lzma
import os
from pathlib import Path, PureWindowsPath
import shutil
import stat
import tempfile
import unicodedata
import zipfile
import zlib


PHOTOS = set("avif bmp cr2 cr3 dng gif heic heif jpeg jpg jxl nef orf png raf raw rw2 tif tiff webp".split())
VIDEOS = set("3g2 3gp avi m2ts m4v mkv mov mp4 mpeg mpg mts ogv vob webm wmv".split())
SIDECARS = set("aae json srt thm vtt xmp".split())
PACKAGES = (".app", ".bundle", ".framework", ".photoslibrary", ".photolibrary", ".pkg")
MEMBER_ERRORS = (
    OSError, EOFError, zipfile.BadZipFile, NotImplementedError, RuntimeError,
    ValueError, lzma.LZMAError, zlib.error,
)


def find_archives(root):
    for parent, directories, files in os.walk(root, followlinks=False):
        directories[:] = sorted(
            name for name in directories
            if not name.startswith(".") and not name.lower().endswith(PACKAGES)
            and not (Path(parent) / name).is_symlink()
        )
        for name in sorted(files):
            if Path(name).suffix.lower() == ".zip" and not name.startswith("."):
                yield Path(parent) / name


def extraction_plan(archive):
    planned = []
    names = {}
    seen_files = set()
    reasons = collections.Counter()
    for member in archive.infolist():
        raw_name = member.orig_filename
        parts = raw_name.rstrip("/").split("/")
        if (
            raw_name.startswith("/") or "\\" in raw_name or "\0" in raw_name
            or PureWindowsPath(raw_name).drive or any(part in ("", ".", "..") for part in parts)
        ):
            reasons["unsafe_path"] += 1
            continue
        mode = stat.S_IFMT(member.external_attr >> 16)
        if mode not in (0, stat.S_IFREG, stat.S_IFDIR):
            reasons["special_entry"] += 1
            continue
        if member.is_dir() or mode == stat.S_IFDIR:
            continue
        if any(part.startswith(".") or part == "__MACOSX" for part in parts):
            reasons["hidden"] += 1
            continue
        if any(part.lower().endswith(PACKAGES) for part in parts[:-1]):
            reasons["package"] += 1
            continue
        extension = Path(parts[-1]).suffix.lower().lstrip(".")
        if extension in PHOTOS:
            kind = "photo"
        elif extension in VIDEOS:
            kind = "video"
        elif extension in SIDECARS:
            kind = "sidecar"
        else:
            reasons["other"] += 1
            continue
        if member.flag_bits & 1:
            reasons["encrypted"] += 1
            continue

        key = tuple(unicodedata.normalize("NFD", part).casefold() for part in parts)
        parent_keys = [key[:length] for length in range(1, len(key))]
        conflicting_parents = any(
            parent in seen_files or (parent in names and names[parent] != parts[:len(parent)])
            for parent in parent_keys
        )
        if key in names or conflicting_parents:
            reasons["path_collision"] += 1
            continue
        names.update((parent, parts[:len(parent)]) for parent in parent_keys)
        names[key] = parts
        seen_files.add(key)
        planned.append((member, parts, kind))
    return planned, reasons


def stage_archive(path, destination):
    fd = os.open(path, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)
    with os.fdopen(fd, "rb") as source:
        initial = os.fstat(source.fileno())
        if not stat.S_ISREG(initial.st_mode):
            raise ValueError("archive_not_regular_file")
        with zipfile.ZipFile(source) as archive:
            plan, reasons = extraction_plan(archive)
            expected_bytes = sum(member.file_size for member, _, _ in plan)
            if expected_bytes > shutil.disk_usage(destination.parent).free:
                raise ValueError("archive_insufficient_space")
            destination.mkdir(mode=0o700)
            staged = collections.Counter()
            bytes_staged = 0
            for member, parts, kind in plan:
                output = destination.joinpath(*parts)
                try:
                    output.parent.mkdir(mode=0o700, exist_ok=True, parents=True)
                    with archive.open(member) as entry:
                        with output.open("xb") as result:
                            try:
                                shutil.copyfileobj(entry, result, 1024 * 1024)
                                if result.tell() != member.file_size:
                                    raise ValueError("archive_member_size_mismatch")
                            except BaseException:
                                output.unlink()
                                raise
                except MEMBER_ERRORS:
                    reasons["member_read_error"] += 1
                    continue
                staged[kind] += 1
                bytes_staged += member.file_size

        current = os.fstat(source.fileno())
        latest = path.stat(follow_symlinks=False)
        if identity(initial) != identity(current) or identity(initial) != identity(latest):
            raise ValueError("archive_changed")
    return {
        "archiveBytes": initial.st_size,
        "staged": dict(staged),
        "stagedBytes": bytes_staged,
        "skipped": dict(reasons),
    }


def identity(info):
    return info.st_dev, info.st_ino, info.st_size, info.st_mtime_ns


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--scan", action="append", type=Path, default=[], metavar="FOLDER")
    parser.add_argument("--staging-parent", type=Path, default=Path(tempfile.gettempdir()))
    parser.add_argument("archives", type=Path, nargs="*", metavar="ZIP")
    args = parser.parse_args()
    if any(not root.is_dir() or root.is_symlink() for root in args.scan):
        parser.error("scan roots must be existing local directories")
    archives = list(dict.fromkeys(
        path.absolute() for path in args.archives + [
            path for root in args.scan for path in find_archives(root)
        ]
    ))
    if not archives:
        parser.error("no ZIP archives found")

    staging = Path(tempfile.mkdtemp(prefix="media-archive-stage-", dir=args.staging_parent))
    manifest = []
    for index, path in enumerate(archives, start=1):
        destination = staging / f"archive-{index:03}"
        try:
            report = stage_archive(path, destination)
            report["stagedRoot"] = str(destination)
        except (OSError, zipfile.BadZipFile, ValueError) as error:
            if destination.is_dir():
                shutil.rmtree(destination)
            report = {"archiveError": type(error).__name__}
            if type(error) is ValueError:
                report["archiveError"] = str(error)
        manifest.append({"sourceArchive": str(path), **report})
        print(json.dumps(report), flush=True)
    report_file = staging / "staging-manifest.json"
    report_file.write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(json.dumps({"manifest": str(report_file)}), flush=True)
    incomplete_reasons = {"unsafe_path", "special_entry", "encrypted", "path_collision", "member_read_error"}
    incomplete = any(
        "archiveError" in entry or incomplete_reasons.intersection(entry.get("skipped", {}))
        for entry in manifest
    )
    return int(incomplete)


if __name__ == "__main__":
    raise SystemExit(main())
