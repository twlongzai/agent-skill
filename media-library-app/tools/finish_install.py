#!/usr/bin/env python3
"""Publish a verified local media library and install its signed macOS app."""

import argparse
import ctypes
import errno
import os
from pathlib import Path
import subprocess
import tempfile


RENAME_SWAP = 0x00000002
RENAME_EXCL = 0x00000004
APP_BUNDLE = "MyMediaLibrary.app"


def rename(path, destination, flags):
    rename_file = ctypes.CDLL(None, use_errno=True).renamex_np
    rename_file.argtypes = (ctypes.c_char_p, ctypes.c_char_p, ctypes.c_uint)
    rename_file.restype = ctypes.c_int
    if rename_file(os.fsencode(path), os.fsencode(destination), flags):
        failure = ctypes.get_errno()
        raise OSError(failure, os.strerror(failure), str(destination))


def publish(staging, media_destination, applications):
    staged_library = staging / "assembled"
    staged_app = staging / APP_BUNDLE
    app_destination = applications / staged_app.name
    if not (staged_library / ".media-import" / "manifest.jsonl").is_file():
        raise ValueError("找不到已驗證的暫存媒體庫")
    subprocess.run(["/usr/bin/codesign", "--verify", "--deep", "--strict", staged_app], check=True)

    if media_destination.is_symlink() or not media_destination.is_dir():
        raise ValueError(f"媒體目的地必須是已存在的普通資料夾：{media_destination}")
    if any(media_destination.iterdir()):
        raise ValueError(f"媒體目的地已有內容：{media_destination}")
    if staged_library.stat().st_dev != media_destination.stat().st_dev:
        raise ValueError("暫存媒體庫和目的地必須位於同一個磁碟區")
    if app_destination.exists() or app_destination.is_symlink():
        raise FileExistsError(errno.EEXIST, "目的地已經有同名 App", str(app_destination))

    with tempfile.TemporaryDirectory(prefix=".media-library-install-", dir=applications) as temp:
        app_copy = Path(temp) / staged_app.name
        subprocess.run(["/usr/bin/ditto", staged_app, app_copy], check=True)
        subprocess.run(["/usr/bin/codesign", "--verify", "--deep", "--strict", app_copy], check=True)

        # RENAME_SWAP retains the user's original empty folder and the verified
        # library directory's identity, including the import journal's bindings.
        rename(staged_library, media_destination, RENAME_SWAP)
        try:
            if any(staged_library.iterdir()):
                raise ValueError("目的地在移動前出現新檔案")
            # RENAME_EXCL prevents replacement if another process installed an app.
            rename(app_copy, app_destination, RENAME_EXCL)
        except BaseException:
            rename(staged_library, media_destination, RENAME_SWAP)
            raise

    print(f"媒體庫已就緒 {media_destination}")
    print(f"App 已安裝 {app_destination}")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("staging", type=Path)
    parser.add_argument("--destination", type=Path, default=Path.home() / "my-media-library")
    parser.add_argument("--applications", type=Path, default=Path("/Applications"))
    args = parser.parse_args()
    publish(args.staging, args.destination, args.applications)


if __name__ == "__main__":
    main()
