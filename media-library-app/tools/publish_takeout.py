#!/usr/bin/env python3
"""Import a verified Takeout staging set into an existing media library."""

import argparse
import json
from pathlib import Path
import re
import shutil
import subprocess
import sys
import tempfile

from finish_install import RENAME_EXCL, rename
from import_media import digest_file, direct_path, resolved_root


MEDIA_PRODUCTS = ("google-photos", "youtube")
EXTRA_PRODUCTS = ("youtube-upload-metadata", "google-photos-export-artifacts")
ARCHIVE_NAME = re.compile(r"takeout-(\d{8}T\d{6}Z)-([12])-(\d{3})\.zip")


def load_manifest(path):
    data = json.loads(path.read_text(encoding="utf-8"))
    archives = [ARCHIVE_NAME.fullmatch(Path(row["archive"]).name) for row in data["volumes"]]
    expected = {("1", f"{number:03d}") for number in range(1, 19)}
    expected.update(("2", f"{number:03d}") for number in range(1, 5))
    if (not data["complete"] or len(archives) != len(expected) or not all(archives)
            or {(a[2], a[3]) for a in archives} != expected
            or len({a[1] for a in archives}) != 1
            or any("archiveError" in row for row in data["volumes"])):
        raise ValueError("需要同一批完整且無解壓錯誤的 22 卷 Takeout")
    return data["products"], archives[0][1]


def extra_files(stage, products, manifest):
    files = {manifest.name: digest_file(manifest)}
    for product in EXTRA_PRODUCTS:
        if product not in products:
            continue
        listing = f"{product}-manifest.json"
        listing_path = stage / listing
        files[listing] = digest_file(listing_path)
        rows = json.loads(listing_path.read_text(encoding="utf-8"))
        for row in rows:
            relative = str(Path(product) / row["relativePath"])
            source = direct_path(stage, relative)
            if digest_file(source) != row["sha256"]:
                raise OSError("暫存的附屬資料與 SHA-256 清單不符")
            files[relative] = row["sha256"]
    return files


def import_media(stage, destination, products, args):
    command = [sys.executable, "-B", str(Path(__file__).with_name("import_media.py")),
               "--destination", str(destination), "--apply", "--workers", str(args.workers)]
    for name in MEDIA_PRODUCTS:
        source = direct_path(stage, name)
        if source.is_symlink() or not source.is_dir():
            raise OSError(f"找不到暫存的來源資料夾 {name}")
        command.extend(("--source", f"{name}={source}"))
    if args.metadata_probe:
        command.extend(("--metadata-probe", str(args.metadata_probe)))
    result = subprocess.run(command, stdout=subprocess.PIPE, text=True, check=True)
    decoder = json.JSONDecoder()
    _, end = decoder.raw_decode(result.stdout)
    completed = json.loads(result.stdout[end:])
    if completed["phase"] != "complete":
        raise OSError("匯入未完成")
    for name in MEDIA_PRODUCTS:
        counts = completed["sources"][name]
        for kind in ("photo", "video", "sidecar"):
            verified = counts.get(f"{kind}_copied", 0) + counts.get(f"{kind}_exact_duplicate", 0)
            if verified != products[name]["counts"].get(kind, 0):
                raise OSError(f"{name} 有未完成的 {kind} 檔案，請查看媒體庫的匯入清單")
    return completed


def publish(args):
    manifest = args.staging_manifest.resolve(strict=True)
    stage = manifest.parent
    destination = resolved_root(args.destination)
    if not (destination / ".media-import" / "ledger.sqlite3").is_file():
        raise ValueError("指定路徑必須是已有匯入紀錄的正式媒體庫")
    products, export_id = load_manifest(manifest)
    target = direct_path(destination, f".media-import/takeout/{export_id}", create=True)
    files = extra_files(stage, products, manifest)

    with tempfile.TemporaryDirectory(prefix=".takeout-publish-", dir=target.parent) as temporary:
        pending = Path(temporary)
        if target.exists() or target.is_symlink():
            if (target.is_symlink() or not target.is_dir() or any(
                digest_file(direct_path(target, relative)) != digest for relative, digest in files.items()
            )):
                raise OSError("正式媒體庫已有同批附屬資料，內容和這次匯入不同")
            pending = None
        else:
            pending /= export_id
            pending.mkdir()
            for relative, digest in files.items():
                output = direct_path(pending, relative, create=True)
                shutil.copyfile(direct_path(stage, relative), output)
                if digest_file(output) != digest:
                    raise OSError("附屬資料複製後的 SHA-256 不符")
        completed = import_media(stage, destination, products, args)
        if pending is not None:
            rename(pending, target, RENAME_EXCL)

    print(json.dumps({"import": completed, "takeoutMetadata": str(target)}, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("staging_manifest", type=Path)
    parser.add_argument("--destination", type=Path, default=Path.home() / "my-media-library")
    parser.add_argument("--metadata-probe", type=Path)
    parser.add_argument("--workers", type=int, default=8)
    try:
        publish(parser.parse_args())
    except (OSError, ValueError, KeyError, subprocess.CalledProcessError) as error:
        sys.exit(f"Takeout 匯入中止：{error}")
