#!/usr/bin/env python3
"""Stage media and sidecars from ZIP files without changing the archives."""

import argparse
import collections
import hashlib
import json
import lzma
import os
from pathlib import Path, PureWindowsPath
import re
import shutil
import stat
import tempfile
import unicodedata
import zipfile
import zlib

from import_media import PHOTO, SIDECAR, VIDEO


PHOTOS = set("avif bmp cr2 cr3 dng gif heic heif jpeg jpg jxl nef orf png raf raw rw2 tif tiff webp".split())
VIDEOS = set("3g2 3gp avi m2ts m4v mkv mov mp4 mpeg mpg mts ogv vob webm wmv".split())
SIDECARS = set("aae json srt thm vtt xmp".split())
PACKAGES = (".app", ".bundle", ".framework", ".photoslibrary", ".photolibrary", ".pkg")
MEMBER_ERRORS = (
    OSError, EOFError, zipfile.BadZipFile, NotImplementedError, RuntimeError,
    ValueError, lzma.LZMAError, zlib.error,
)
PHOTOS_PRODUCTS = ("Google Photos", "Google 相簿", "Google 相册", "Google 照片", "Google フォト")
YOUTUBE_PRODUCTS = ("YouTube and YouTube Music", "YouTube 和 YouTube Music", "YouTube 與 YouTube Music",
                    "YouTube 及 YouTube Music", "YouTube と YouTube Music", "YouTube")
YOUTUBE_VIDEOS = ("videos", "影片", "视频", "視訊", "動画")
YOUTUBE_VIDEO_METADATA = ("video metadata", "videos metadata", "影片中繼資料", "視頻中繼資料", "视频元数据")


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


def fold_path(parts):
    return tuple(unicodedata.normalize("NFD", part).casefold() for part in parts)


def member_components(name):
    parts = tuple(name.rstrip("/").split("/"))
    if (name.startswith("/") or "\\" in name or "\0" in name or PureWindowsPath(name).drive
            or any(part in ("", ".", "..") for part in parts)):
        return None
    return parts


def google_hidden_artifact(archive, member, relative, extension):
    if not relative[-1].startswith(".") or any(
        name.startswith(".") or name == "__MACOSX" for name in relative[:-1]
    ):
        return False
    if extension == "json":
        return True
    if extension not in PHOTO and extension not in VIDEO:
        return False
    with archive.open(member) as content:
        return content.read(4) == b"\x00\x05\x16\x07"


def takeout_members(archive, products, reasons, normalized_videos, preserve_youtube_metadata=False):
    groups = collections.defaultdict(list)
    for member in archive.infolist():
        parts = member_components(member.filename)
        if parts is None or member_components(member.orig_filename) is None:
            reasons["unsafe_path"] += 1
            continue
        if fold_path(parts[:1]) == ("takeout",):
            parts = parts[1:]
        if len(parts) < 2 or member.is_dir():
            continue
        product = products.get(fold_path(parts[:1])[0])
        relative = parts[1:]
        extension = Path(relative[-1]).suffix.lower().lstrip(".")
        if (product == "youtube" and preserve_youtube_metadata and len(relative) > 1
                and fold_path(relative[:1]) in YOUTUBE_METADATA_FOLDERS and extension == "csv"):
            product = "youtube-upload-metadata"
        if product is None or (product == "youtube" and fold_path(relative[:1]) not in YOUTUBE_FOLDERS):
            reasons["outside_media_scope"] += 1
            continue
        mode = stat.S_IFMT(member.external_attr >> 16)
        if mode not in (0, stat.S_IFREG):
            reasons["special_entry"] += 1
            continue
        if member.flag_bits & 1:
            reasons["encrypted"] += 1
            continue
        if any(part.startswith(".") or part == "__MACOSX" for part in relative):
            if product == "google-photos" and google_hidden_artifact(archive, member, relative, extension):
                product = "google-photos-export-artifacts"
            else:
                reasons["hidden"] += 1
                continue
        if any(part.lower().endswith(PACKAGES) for part in relative[:-1]):
            reasons["package"] += 1
            continue
        if product == "google-photos" and extension == "fullsizerender":
            with archive.open(member) as content:
                if content.read(12)[4:12] == b"ftypqt  ":
                    relative = (*relative[:-1], relative[-1] + ".mov")
                    extension = "mov"
                    normalized_videos.append({
                        "memberPath": member.filename, "stagedRelativePath": str(Path(*relative)),
                    })
        if product in {"youtube-upload-metadata", "google-photos-export-artifacts"}:
            kind = "metadata"
        elif extension in PHOTO:
            kind = "photo"
        elif extension in VIDEO:
            kind = "video"
        elif extension in SIDECAR:
            kind = "sidecar"
        else:
            reasons["other"] += 1
            continue
        groups[(product, relative[:-1])].append((member, relative[-1], kind))
    return groups


YOUTUBE_FOLDERS = frozenset(fold_path((name,)) for name in YOUTUBE_VIDEOS)
YOUTUBE_METADATA_FOLDERS = frozenset(fold_path((name,)) for name in YOUTUBE_VIDEO_METADATA)


class TakeoutTree:
    """Stage one merged product tree using exclusive creation and SHA-256 comparisons."""

    def __init__(self, root):
        self.root = root
        self.folders = {}
        self.files = {}
        self.counts = collections.Counter()
        self.conflicts = 0
        self.staged_bytes = 0

    def folder_conflicts(self, relative):
        key = fold_path(relative)
        for depth in range(1, len(relative) + 1):
            prefix = key[:depth]
            if prefix in self.files or self.folders.get(prefix, relative[:depth]) != relative[:depth]:
                return True
        return False

    def equal_member(self, archive, member, known):
        size, crc, digest, _ = known
        if (size, crc) != (member.file_size, member.CRC):
            return False
        with archive.open(member) as stream:
            return hashlib.file_digest(stream, "sha256").hexdigest() == digest

    def conflicting_folder(self, volume, relative):
        self.conflicts += 1
        return ("Takeout conflicts", f"volume-{volume:03d}-{self.conflicts:04d}", *relative)

    def stage_folder(self, archive, members, relative, volume):
        conflict = self.folder_conflicts(relative)
        duplicates = set()
        if not conflict:
            for index, (member, name, _) in enumerate(members):
                full = (*relative, name)
                key = fold_path(full)
                known = self.files.get(key)
                if key in self.folders or (known and (known[3] != full or not self.equal_member(archive, member, known))):
                    conflict = True
                    break
                if known:
                    duplicates.add(index)

        preferred = self.conflicting_folder(volume, relative) if conflict else relative
        for index, (member, name, kind) in enumerate(members):
            if not conflict and index in duplicates:
                self.counts[f"duplicate_{kind}"] += 1
                continue
            folder = preferred
            full = (*folder, name)
            key = fold_path(full)
            known = self.files.get(key)
            if known and known[3] == full and self.equal_member(archive, member, known):
                self.counts[f"duplicate_{kind}"] += 1
                continue
            if known or key in self.folders or self.folder_conflicts(folder):
                folder = self.conflicting_folder(volume, relative)
                full = (*folder, name)
                key = fold_path(full)
            self.write_member(archive, member, full, kind)
            if folder != relative:
                self.counts[f"conflict_{kind}"] += 1

    def write_member(self, archive, member, relative, kind):
        output = self.root.joinpath(*relative)
        output.parent.mkdir(mode=0o700, exist_ok=True, parents=True)
        digest = hashlib.sha256()
        with archive.open(member) as stream, output.open("xb") as result:
            try:
                while block := stream.read(4 * 1024**2):
                    digest.update(block)
                    result.write(block)
                if result.tell() != member.file_size:
                    raise ValueError("archive_member_size_mismatch")
            except BaseException:
                output.unlink()
                raise
        key = fold_path(relative)
        self.files[key] = member.file_size, member.CRC, digest.hexdigest(), relative
        self.folders.update((key[:depth], relative[:depth]) for depth in range(1, len(relative)))
        self.counts[kind] += 1
        self.staged_bytes += member.file_size


def takeout_stage(paths, staging, args):
    labels = {}
    for product, names in (("google-photos", args.photos_product or PHOTOS_PRODUCTS),
                            ("youtube", args.youtube_product or YOUTUBE_PRODUCTS)):
        for name in names:
            label = fold_path((name,))[0]
            if label in labels and labels[label] != product:
                raise ValueError("product labels must be distinct")
            labels[label] = product
    roots = {product: TakeoutTree(staging / product) for product in set(labels.values())}
    roots["google-photos-export-artifacts"] = TakeoutTree(staging / "google-photos-export-artifacts")
    if args.youtube_upload_metadata:
        metadata = "youtube-upload-metadata"
        roots[metadata] = TakeoutTree(staging / metadata)
    volumes = []
    incomplete = False
    for index, path in enumerate(paths, start=1):
        skipped = collections.Counter()
        report = {"volume": index, "archive": str(path)}
        normalized_videos = []
        try:
            fd = os.open(path, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)
            with os.fdopen(fd, "rb") as stream:
                before = os.fstat(stream.fileno())
                if not stat.S_ISREG(before.st_mode):
                    raise ValueError("archive_not_regular_file")
                report["archiveBytes"] = before.st_size
                with zipfile.ZipFile(stream) as archive:
                    folders = takeout_members(archive, labels, skipped, normalized_videos, args.youtube_upload_metadata)
                    expanded = sum(member.file_size for items in folders.values() for member, _, _ in items)
                    if expanded > shutil.disk_usage(staging).free:
                        raise ValueError("archive_insufficient_space")
                    for (product, relative), items in sorted(folders.items()):
                        roots[product].stage_folder(archive, items, relative, index)
                if identity(before) != identity(os.fstat(stream.fileno())) or identity(before) != identity(path.lstat()):
                    raise ValueError("archive_changed")
        except MEMBER_ERRORS as error:
            report["archiveError"] = type(error).__name__
            if type(error) is ValueError:
                report["archiveError"] = str(error)
            incomplete = True
        report["skipped"] = dict(skipped)
        incomplete |= any(skipped[key] for key in ("unsafe_path", "special_entry", "encrypted"))
        volumes.append(report)
        print(json.dumps({key: value for key, value in report.items() if key != "archive"}), flush=True)
        if normalized_videos:
            report["normalizedVideos"] = normalized_videos

    products = {product: {"root": str(tree.root), "counts": dict(tree.counts), "stagedBytes": tree.staged_bytes}
                for product, tree in sorted(roots.items()) if tree.counts}
    incomplete |= not products
    details = {"complete": not incomplete, "products": products, "volumes": volumes}
    for product in ("youtube-upload-metadata", "google-photos-export-artifacts"):
        if product not in products:
            continue
        metadata_manifest = staging / f"{product}-manifest.json"
        metadata_rows = [
            {"relativePath": str(Path(*relative)), "byteCount": size, "sha256": digest}
            for size, _, digest, relative in roots[product].files.values()
        ]
        metadata_manifest.write_text(json.dumps(metadata_rows, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        products[product]["manifest"] = str(metadata_manifest)
    manifest = staging / "staging-manifest.json"
    manifest.write_text(json.dumps(details, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(json.dumps({"complete": not incomplete, "products": products, "manifest": str(manifest)}), flush=True)
    return int(incomplete)


def verify_volume_sequence(paths, expected):
    if expected is not None and (expected < 1 or len(paths) != expected):
        raise ValueError("ZIP count does not match the expected Takeout volumes")
    batches = collections.defaultdict(list)
    for path in paths:
        match = re.fullmatch(r"(takeout-.+)-(\d{3,})(?: \(\d+\))?\.zip", path.name, re.IGNORECASE)
        if match:
            batches[match[1].casefold()].append(int(match[2]))
    for entries in batches.values():
        if sorted(entries) != list(range(1, len(entries) + 1)):
            raise ValueError("Takeout volume numbering is incomplete or duplicated")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--scan", action="append", type=Path, default=[], metavar="FOLDER")
    parser.add_argument("--staging-parent", type=Path, default=Path(tempfile.gettempdir()))
    parser.add_argument("--takeout", action="store_true", help="merge Google Photos and uploaded YouTube videos across selected ZIPs")
    parser.add_argument("--expected-volumes", type=int, help="require the stated number of Takeout ZIP volumes")
    parser.add_argument("--photos-product", action="append", help="override the top-level Google Photos product label")
    parser.add_argument("--youtube-product", action="append", help="override the top-level YouTube product label")
    parser.add_argument("--youtube-upload-metadata", action="store_true",
                        help="stage the official YouTube video metadata CSVs separately")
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
    if args.takeout:
        if any(path.suffix.lower() != ".zip" or not path.is_file() for path in archives):
            parser.error("Takeout requires completed local ZIP files")
        try:
            verify_volume_sequence(archives, args.expected_volumes)
        except ValueError as error:
            parser.error(str(error))
        staging = Path(tempfile.mkdtemp(prefix="media-takeout-stage-", dir=args.staging_parent))
        return takeout_stage(archives, staging, args)
    if args.expected_volumes or args.photos_product or args.youtube_product or args.youtube_upload_metadata:
        parser.error("Takeout options require --takeout")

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
