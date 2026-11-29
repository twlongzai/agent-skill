#!/usr/bin/env python3
"""Inventory and copy local media into a regular macOS folder."""

from __future__ import annotations

import argparse
from collections import Counter, defaultdict
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass, field
from datetime import datetime, timezone
import fcntl
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import sqlite3
import stat
import struct
import subprocess
import sys
import threading
import time
import unicodedata
import uuid


PHOTO = frozenset("""
    jpg jpeg jpe jfif png gif heic heif heics heifs avif webp tif tiff bmp ico
    dng cr2 cr3 crw nef nrw arw srf sr2 raf rw2 rwl orf pef srw x3f mos mrw
    kdc dcr 3fr fff iiq gpr mpo jxl jp2 j2k jpf jpx psd psb pict pct tga icns
""".split())
RAW = frozenset("""
    dng cr2 cr3 crw nef nrw arw srf sr2 raf rw2 rwl orf pef srw x3f mos mrw
    kdc dcr 3fr fff iiq gpr
""".split())
VIDEO = frozenset("""
    mov qt mp4 m4v avi mkv webm mpg mpeg m2v mpe m1v wmv 3gp 3g2
    mts m2ts ts flv asf vob mxf ogv dv f4v tod mod rm rmvb divx
""".split())
SIDECAR = frozenset("xmp aae json thm srt vtt sbv ass ssa lrv dop pp3".split())
PACKAGES = frozenset("""
    photoslibrary photolibrary aplibrary migratedphotolibrary app appex bundle
    framework plugin iMovieLibrary fcpbundle fcpxmld timeline iPhotoLibrary pkg
    sparsebundle rtfd pages key numbers mobilibrary musiclibrary
""".lower().split())
DARWIN_DATALESS = 0x40000000
BUFFER_SIZE = 4 * 1024**2
CONTROL_DIR = ".media-import"
UNMATCHED_AAE = "unmatched_adjustment"
UNMATCHED_GOOGLE_JSON = "unmatched_google_metadata"
UNRESOLVED_SIDECARS = frozenset((UNMATCHED_AAE, UNMATCHED_GOOGLE_JSON))
GOOGLE_PHOTOS_SOURCE = "google-photos"
GOOGLE_MEDIA_KEYS = frozenset(("photoTakenTime", "creationTime", "geoDataExif", "geoData", "googlePhotosOrigin"))
GOOGLE_SUPPLEMENTAL_NAME = re.compile(r"(?P<name>.+)\.supplemental-metadata(?:\((?P<index>[0-9]+)\))?", re.IGNORECASE)
EMPTY_DATE = {"rawValue": None, "localDate": None, "offset": None,
              "source": None, "confidence": None}


def normalized(name: str) -> str:
    return unicodedata.normalize("NFD", name).casefold()


def extension(path: Path) -> str:
    return path.suffix.removeprefix(".").lower()


def fingerprint(info: os.stat_result) -> tuple:
    return info.st_dev, info.st_ino, info.st_size, info.st_mtime_ns, info.st_ctime_ns


def open_regular(path: Path):
    descriptor = os.open(path, os.O_RDONLY | os.O_NOFOLLOW)
    try:
        info = os.fstat(descriptor)
        if not stat.S_ISREG(info.st_mode) or getattr(info, "st_flags", 0) & DARWIN_DATALESS:
            raise OSError("not a locally available regular file")
        return os.fdopen(descriptor, "rb"), info
    except BaseException:
        os.close(descriptor)
        raise


def digest_file(path: Path) -> str:
    stream, before = open_regular(path)
    with stream:
        digest = hashlib.file_digest(stream, "sha256").hexdigest()
        if fingerprint(os.fstat(stream.fileno())) != fingerprint(before):
            raise OSError("file changed during verification")
    if fingerprint(path.lstat()) != fingerprint(before):
        raise OSError("path changed during verification")
    return digest


@dataclass
class Entry:
    source: str
    path: Path
    ref: str
    kind: str
    info: os.stat_result | None = None
    key: str = ""
    role: str | None = None
    component_count: int | None = None
    digest: str | None = None
    status: str = "candidate"
    note: str | None = None
    capture: dict = field(default_factory=lambda: EMPTY_DATE.copy())
    content: str | None = None
    association: dict | None = None

    @property
    def size(self):
        return self.info.st_size if self.info else None

    def record(self, batch, group=None, path=None, temporary=None):
        row = {
            "schemaVersion": 1,
            "batchID": batch,
            "sourceID": self.source,
            "sourceRef": self.ref,
            "relativePath": None,
            "kind": self.kind,
            "byteCount": self.size,
            "sha256": self.digest,
            "assetGroupID": group if self.role else None,
            "componentCount": self.component_count,
            "role": self.role,
            "captureDate": self.capture,
            "status": self.status,
            "reason": self.note,
            "container": self.content,
        }
        if self.status in {"copied", "exact_duplicate"}:
            row["relativePath"] = path
        elif path:
            row["proposedPath"] = path
        if temporary:
            row["temporaryPath"] = temporary
        if self.association is not None:
            row["association"] = self.association
        elif self.role == UNMATCHED_AAE:
            row["association"] = {"status": "unresolved", "reason": "no matching media in the same export folder"}
        return row


@dataclass
class Group:
    entries: list[Entry]
    key: str
    identifier: str

    def signature(self):
        if any(entry.digest is None for entry in self.entries):
            return None
        if len(self.entries) == 1:
            entry = self.entries[0]
            if entry.role in UNRESOLVED_SIDECARS:
                return ((entry.kind, entry.role, entry.size, entry.digest),)
            return ((entry.kind, entry.size, entry.digest),)
        return tuple((entry.kind, entry.role, entry.size, entry.digest) for entry in self.entries)


def note_entry(source, root, path, kind, status, reason):
    return Entry(source, path, os.fspath(path.relative_to(root)) or ".", kind,
                 status=status, note=reason)


def inventory(source: str, root: Path, exclude: tuple[Path, ...], preserve_unmatched_aae=False):
    """Collect media by parent directory so sidecars remain beside their media."""
    groups = []
    skipped = []
    stack = [root]
    while stack:
        parent = stack.pop()
        media = defaultdict(list)
        sidecars = []
        try:
            with os.scandir(parent) as items:
                entries = sorted(items, key=lambda item: (normalized(item.name), item.name))
        except OSError as error:
            skipped.append(note_entry(source, root, parent, "other", "failed", error.strerror))
            continue
        for item in entries:
            path = Path(item.path)
            try:
                if item.name.startswith(".") and item.name.lower().endswith(".icloud"):
                    pending_kind = extension(Path(item.name[1:-7]))
                    if pending_kind in PHOTO | VIDEO:
                        kind = "photo" if pending_kind in PHOTO else "video"
                        skipped.append(note_entry(source, root, path, kind, "pending_download", "iCloud Drive placeholder"))
                        continue
                if path in exclude or item.name.startswith(".") or item.name == "__MACOSX":
                    skipped.append(note_entry(source, root, path, "other", "skipped", "excluded subtree or hidden item"))
                    continue
                if item.is_symlink():
                    skipped.append(note_entry(source, root, path, "other", "skipped", "symbolic link"))
                    continue
                if item.is_dir(follow_symlinks=False):
                    if extension(path) in PACKAGES:
                        skipped.append(note_entry(source, root, path, "other", "skipped", "package contents excluded"))
                    else:
                        stack.append(path)
                    continue
                suffix = extension(path)
                kind = "photo" if suffix in PHOTO else "video" if suffix in VIDEO else "sidecar"
                if suffix not in PHOTO | VIDEO | SIDECAR:
                    skipped.append(note_entry(source, root, path, "other", "skipped", "unrelated file extension"))
                    continue
                info = item.stat(follow_symlinks=False)
                entry = Entry(source, path, os.fspath(path.relative_to(root)), kind, info=info)
                if not stat.S_ISREG(info.st_mode):
                    entry.status, entry.note = "skipped", "not a regular file"
                    skipped.append(entry)
                    continue
                if getattr(info, "st_flags", 0) & DARWIN_DATALESS:
                    entry.status, entry.note = "pending_download", "macOS dataless file"
                elif not info.st_size:
                    entry.status, entry.note = "failed", "empty file"
                if kind == "sidecar":
                    sidecars.append(entry)
                else:
                    entry.key = path.stem
                    entry.role = "raw" if suffix in RAW else "still" if kind == "photo" else "motion"
                    media[normalized(entry.key)].append(entry)
            except OSError as error:
                skipped.append(note_entry(source, root, path, "other", "failed", error.strerror))
        standalone = []
        for entry in sidecars:
            if assign_sidecar(entry, media, skipped, preserve_unmatched_aae):
                standalone.append([entry])
        for members in [*media.values(), *standalone]:
            key = members[0].key
            members.sort(key=lambda entry: (entry.kind, entry.role, normalized(entry.path.name), entry.path.name))
            for entry in members:
                entry.component_count = len(members)
            if members[0].role in UNRESOLVED_SIDECARS:
                stable = "\0".join((source, members[0].role, members[0].ref))
            else:
                stable = "\0".join((source, os.fspath(parent.relative_to(root)), normalized(key)))
            identifier = hashlib.sha256(os.fsencode(stable)).hexdigest()[:24]
            groups.append(Group(members, key, identifier))
    groups.sort(key=lambda group: (normalized(group.entries[0].ref), group.entries[0].ref))
    return groups, skipped


def assign_sidecar(entry, media, skipped, preserve_unmatched_aae):
    path = entry.path
    stem = path.stem
    suffix = extension(path)
    metadata = None
    if suffix == "json":
        document = read_sidecar_json(entry)
        if entry.source == GOOGLE_PHOTOS_SOURCE:
            return match_google_sidecar(entry, media, document)
        metadata = google_media_metadata(document)
        if not metadata and not stem.lower().endswith(".supplemental-metadata"):
            entry.status = "skipped" if entry.status == "candidate" else entry.status
            entry.note = entry.note or "unrelated or unrecognized JSON"
            skipped.append(entry)
            return
        stem = stem.removesuffix(".supplemental-metadata")
    targets = media.get(normalized(stem))
    if targets is None and extension(Path(stem)) in PHOTO | VIDEO:
        targets = media.get(normalized(Path(stem).stem))
    if targets is None and metadata:
        title = Path(metadata["title"]).name
        named = media.get(normalized(Path(title).stem), [])
        if sum(normalized(target.path.name) == normalized(title) for target in named) == 1:
            targets = named
    if targets is None:
        if preserve_unmatched_aae and suffix == "aae":
            entry.key = path.stem
            entry.role = UNMATCHED_AAE
            return True
        entry.status = "skipped" if entry.status == "candidate" else entry.status
        entry.note = entry.note or "no matching media in the same folder"
        skipped.append(entry)
        return
    entry.key = targets[0].key
    entry.role = "sidecar"
    if metadata:
        names = [target for target in targets if normalized(target.path.name) == normalized(metadata["title"])]
        if len(names) == 1:
            assign_takeout_capture(names[0], metadata)
    targets.append(entry)


def read_sidecar_json(entry):
    if entry.status != "candidate" or entry.size > 1024**2:
        return None
    try:
        stream, _ = open_regular(entry.path)
        with stream:
            return json.load(stream)
    except (OSError, ValueError):
        return None


def google_media_metadata(document):
    if isinstance(document, dict) and isinstance(document.get("title"), str) and GOOGLE_MEDIA_KEYS.intersection(document):
        return document
    return None


def assign_takeout_capture(target, metadata):
    shot = metadata.get("photoTakenTime")
    try:
        timestamp = datetime.fromtimestamp(int(shot["timestamp"]), timezone.utc)
        if not 1800 <= timestamp.year <= datetime.now(timezone.utc).year + 1:
            return
    except (KeyError, TypeError, ValueError, OverflowError, OSError):
        return
    capture = {"rawValue": str(shot["timestamp"]), "localDate": None, "offset": None,
               "source": "Google Takeout photoTakenTime (UTC instant)", "confidence": "corroborated"}
    if target.capture["rawValue"] is None:
        target.capture = capture
    elif target.capture["rawValue"] != capture["rawValue"]:
        target.capture.setdefault("alternates", []).append(capture)


def match_google_sidecar(entry, media, document):
    """Honor Takeout's filename convention and keep all unresolved JSON independently."""
    stem = entry.path.stem
    supplemental = GOOGLE_SUPPLEMENTAL_NAME.fullmatch(stem)
    metadata = google_media_metadata(document)
    original = Path(supplemental["name"] if supplemental else stem)
    counter = supplemental["index"] if supplemental else None
    if counter is not None:
        # The JSON title often still names the unnumbered sibling.
        original = original.with_name(f"{original.stem}({counter}){original.suffix}")
    targets = media.get(normalized(original.stem), [])
    matches = [target for target in targets if target.kind in {"photo", "video"}
               and normalized(target.path.name) == normalized(original.name)]
    if len(matches) == 1 and (supplemental or metadata):
        target = matches[0]
        entry.key = target.key
        entry.role = "sidecar"
        entry.association = {"status": "matched", "method": "takeout_numbered_filename" if counter is not None
                             else "takeout_exact_filename", "targetSourceRef": target.ref}
        if metadata:
            assign_takeout_capture(target, metadata)
        targets.append(entry)
        return False

    if len(matches) > 1:
        subtype, reason = "ambiguous_filename", "multiple media share the required export filename"
    elif counter is not None:
        subtype, reason = "numbered_media_missing", "numbered export filename has no matching media"
    elif supplemental or metadata:
        subtype, reason = "media_filename_missing", "exact export filename has no matching media"
    elif isinstance(document, dict) and "sharedAlbumComments" in document:
        subtype, reason = "album_comments", "shared album metadata does not describe individual media"
    elif isinstance(document, dict) and {"access", "date", "description", "title"} <= document.keys():
        subtype, reason = "album_metadata", "album metadata does not describe individual media"
    else:
        subtype, reason = "unrecognized_json", "unknown Takeout JSON structure or filename"
    entry.key = stem
    entry.role = UNMATCHED_GOOGLE_JSON
    entry.association = {"status": "unresolved", "reasonSubtype": subtype, "reason": reason}
    return True


def exif_date(buffer):
    """Find the camera's original date in JPEG APP1 or a TIFF EXIF directory."""
    if buffer.startswith(b"\xff\xd8"):
        marker = buffer.find(b"Exif\0\0", 2)
        if marker < 0:
            return None
        buffer = buffer[marker + 6:]
    order = {b"II": "<", b"MM": ">"}.get(buffer[:2])
    if order is None:
        return None

    def unpack(encoding, position):
        return struct.unpack_from(order + encoding, buffer, position)

    def ifd(position):
        count, = unpack("H", position)
        for index in range(min(count, 512)):
            offset = position + 2 + index * 12
            tag, kind, length, value = unpack("HHII", offset)
            yield tag, kind, length, value, offset + 8

    try:
        version, offset = unpack("HI", 2)
        if version != 42:
            return None
        pointer = next((value for tag, kind, _, value, _ in ifd(offset) if tag == 0x8769 and kind == 4), None)
        if pointer is None:
            return None
        values = {}
        for tag, kind, length, value, short in ifd(pointer):
            if tag in (0x9003, 0x9011) and kind == 2 and 0 < length < 64:
                start = short if length <= 4 else value
                values[tag] = buffer[start:start + length].rstrip(b"\0").decode("ascii")
        raw = values.get(0x9003)
        if not raw:
            return None
        parsed = datetime.strptime(raw, "%Y:%m:%d %H:%M:%S")
        if not 1800 <= parsed.year <= datetime.now().year + 1:
            return None
        offset = values.get(0x9011)
        return {"rawValue": raw, "localDate": parsed.date().isoformat(),
                "offset": offset if offset and re.fullmatch(r"[+-]\d{2}:\d{2}", offset) else None,
                "source": "EXIF DateTimeOriginal", "confidence": "embedded"}
    except (struct.error, UnicodeError, ValueError):
        return None


def detect_container(buffer):
    markers = (
        (b"\xff\xd8", "JPEG"), (b"\x89PNG\r\n\x1a\n", "PNG"), (b"GIF8", "GIF"),
        (b"II*\0", "TIFF"), (b"MM\0*", "TIFF"), (b"BM", "BMP"),
        (b"8BPS", "Photoshop"), (b"FUJIFILMCCD-RAW ", "RAF"), (b"\xff\x0a", "JPEG XL"),
        (b"\x1a\x45\xdf\xa3", "Matroska/EBML"), (b"FLV", "FLV"), (b"OggS", "Ogg"),
        (b"\x00\x00\x01\xba", "MPEG"), (b"\x30\x26\xb2\x75\x8e\x66\xcf\x11", "ASF"),
    )
    first = next((name for magic, name in markers if buffer.startswith(magic)), None)
    if first:
        return first
    if buffer[4:8] == b"ftyp":
        return "ISO Base Media File Format"
    if buffer[4:8] in {b"mdat", b"moov", b"wide", b"free"}:
        return "QuickTime"
    if buffer[:4] == b"RIFF":
        return {b"AVI ": "AVI", b"WEBP": "WebP"}.get(buffer[8:12])
    if len(buffer) >= 193 and buffer[0] == buffer[188] == 0x47:
        return "MPEG transport stream"
    return None


def inspect(entry):
    if entry.status != "candidate":
        return
    try:
        stream, before = open_regular(entry.path)
        with stream:
            if fingerprint(before) != fingerprint(entry.info):
                raise OSError("source changed after inventory")
            if entry.kind != "sidecar":
                prefix = stream.read(256 * 1024 if entry.kind == "photo" else 512)
                entry.content = detect_container(prefix)
                if entry.kind == "photo":
                    date = exif_date(prefix)
                    if date:
                        if entry.capture["rawValue"] is not None:
                            date["alternate"] = entry.capture
                        entry.capture = date
                stream.seek(0)
            entry.digest = hashlib.file_digest(stream, "sha256").hexdigest()
            if fingerprint(before) != fingerprint(os.fstat(stream.fileno())):
                raise OSError("source changed during inspection")
        if fingerprint(before) != fingerprint(entry.path.lstat()):
            raise OSError("source path changed during inspection")
    except OSError as error:
        entry.status, entry.note = "failed", error.strerror or str(error)
        entry.digest = None


class NativeMetadata:
    def __init__(self, executable):
        self.executable = executable
        self.local = threading.local()
        self.processes = []

    def inspect(self, entry):
        inspect(entry)
        if not self.executable or not entry.digest or entry.kind == "sidecar" or entry.capture["confidence"] == "embedded":
            return
        try:
            process = getattr(self.local, "process", None)
            if process is None:
                process = subprocess.Popen([self.executable], stdin=subprocess.PIPE, stdout=subprocess.PIPE,
                                           stderr=subprocess.DEVNULL, text=True, encoding="utf-8")
                self.local.process = process
                self.processes.append(process)
            process.stdin.write(json.dumps(os.fspath(entry.path), ensure_ascii=True) + "\n")
            process.stdin.flush()
            raw = process.stdout.readline()
            if not raw:
                return
            date = json.loads(raw)
            if isinstance(date, dict) and all(key in date for key in EMPTY_DATE):
                if entry.capture["rawValue"] is not None and date["rawValue"] is not None and date["confidence"] != "container_only":
                    date["alternate"] = entry.capture
                elif entry.capture["rawValue"] is not None:
                    entry.capture["alternate"] = date
                    return
                entry.capture = date
        except (OSError, ValueError):
            return

    def close(self):
        for process in self.processes:
            try:
                process.stdin.close()
            except OSError:
                pass
            try:
                process.stdout.close()
                process.wait(timeout=3)
            except subprocess.TimeoutExpired:
                process.kill()
                process.wait()


def direct_path(root, relative, create=False):
    """Walk the authorized tree and refuse symlinks and other non-directories."""
    parts = Path(relative).parts
    if not parts or Path(relative).is_absolute() or ".." in parts:
        raise OSError("unsafe relative path")
    parent = root
    for part in parts[:-1]:
        parent = parent / part
        try:
            if create:
                parent.mkdir(exist_ok=True)
            info = parent.lstat()
        except FileNotFoundError:
            if not create:
                continue
            raise
        if not stat.S_ISDIR(info.st_mode) or info.st_dev != root.stat().st_dev:
            raise OSError("unsafe destination parent")
    return root.joinpath(*parts)


def add_suffix(name, stem, suffix):
    if normalized(name[:len(stem)]) == normalized(stem):
        remainder = name[len(stem):]
    else:
        name_path = Path(name)
        stem, remainder = name_path.stem, name_path.suffix
    while len(os.fsencode(stem + suffix + remainder)) > 255 and stem:
        stem = stem[:-1]
    return stem + suffix + remainder


def already_verified(destination, relative, entry, verified):
    path = direct_path(destination, relative)
    try:
        info = path.lstat()
    except FileNotFoundError:
        return None
    if not stat.S_ISREG(info.st_mode) or info.st_size != entry.size:
        return False
    key = fingerprint(info)
    if key not in verified:
        try:
            verified[key] = digest_file(path)
        except OSError:
            return False
    return verified[key] == entry.digest


def pick_locations(group, destination, reserved, verified):
    stable = hashlib.sha256(group.identifier.encode() + repr(group.signature()).encode()).hexdigest()
    for attempt in range(100):
        suffix = "" if not attempt else f"__{stable[:12]}" + (f"-{attempt}" if attempt > 1 else "")
        rows = []
        for entry in group.entries:
            ref = Path(entry.ref)
            folder = Path(entry.source)
            if entry.role in UNRESOLVED_SIDECARS:
                folder /= ".unmatched-sidecars"
            name = add_suffix(ref.name, group.key, suffix) if suffix else ref.name
            relative = os.fspath(folder / ref.parent / name)
            key = normalized(relative)
            if any(normalized(row[1]) == key for row in rows):
                variant = hashlib.sha256(os.fsencode(entry.ref)).hexdigest()[:8]
                name = add_suffix(ref.name, group.key, suffix + f"__{variant}")
                relative = os.fspath(folder / ref.parent / name)
                key = normalized(relative)
            if key in reserved:
                break
            present = already_verified(destination, relative, entry, verified)
            if present is False:
                break
            rows.append((entry, relative, present))
        else:
            reserved.update(normalized(relative) for _, relative, _ in rows)
            return rows, bool(attempt)
    raise OSError("cannot assign a unique destination path to this group")


def stage_file(entry, path):
    stream, before = open_regular(entry.path)
    with stream:
        if fingerprint(before) != fingerprint(entry.info):
            raise OSError("source changed before copy")
        with path.open("xb") as target:
            digest = hashlib.sha256()
            byte_count = 0
            while block := stream.read(BUFFER_SIZE):
                target.write(block)
                digest.update(block)
                byte_count += len(block)
            if byte_count != entry.size or digest.hexdigest() != entry.digest:
                raise OSError("source bytes differ from the inventory")
            if fingerprint(os.fstat(stream.fileno())) != fingerprint(before):
                raise OSError("source changed during copy")
            target.flush()
            os.utime(path, ns=(entry.info.st_atime_ns, entry.info.st_mtime_ns), follow_symlinks=False)
            os.fsync(target.fileno())
    if fingerprint(entry.path.lstat()) != fingerprint(before) or digest_file(path) != entry.digest:
        raise OSError("source changed or temporary bytes failed verification")


class Journal:
    def __init__(self, destination, volume):
        self.destination = destination
        self.control = direct_path(destination, f"{CONTROL_DIR}/ledger.sqlite3", create=True).parent
        self.temp = direct_path(destination, f"{CONTROL_DIR}/tmp/placeholder", create=True).parent
        lock_path = self.control / "lock"
        self.lock = os.open(lock_path, os.O_CREAT | os.O_RDWR | os.O_NOFOLLOW, 0o600)
        fcntl.flock(self.lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        location = self.control / "ledger.sqlite3"
        if location.is_symlink():
            raise OSError("the import journal cannot be a link")
        self.db = sqlite3.connect(location)
        self.db.executescript("""
            PRAGMA journal_mode=WAL;
            PRAGMA synchronous=FULL;
            CREATE TABLE IF NOT EXISTS library (identity TEXT PRIMARY KEY);
            CREATE TABLE IF NOT EXISTS records (
                batch TEXT NOT NULL, source TEXT NOT NULL, ref TEXT NOT NULL,
                body TEXT NOT NULL, PRIMARY KEY (batch, source, ref)
            );
        """)
        known = self.db.execute("SELECT identity FROM library").fetchone()
        if known is None:
            self.db.execute("INSERT INTO library VALUES (?)", (volume,))
            self.db.commit()
        elif known[0] != volume:
            raise OSError("the library volume or root differs from the import journal")

    def record(self, rows):
        with self.db:
            self.db.executemany(
                "INSERT OR REPLACE INTO records VALUES (?,?,?,?)",
                ((row["batchID"], row["sourceID"], row["sourceRef"], json.dumps(row, ensure_ascii=True))
                 for row in rows),
            )

    def manifest(self, batch):
        location = self.control / "manifest.jsonl"
        temporary = self.control / f"manifest-{batch}.tmp"
        with temporary.open("x", encoding="utf-8") as output:
            for body, in self.db.execute("SELECT body FROM records ORDER BY rowid"):
                output.write(body + "\n")
            output.flush()
            os.fsync(output.fileno())
        os.replace(temporary, location)
        return location

    def known_groups(self, wanted):
        """Load prior mappings as candidates. Callers must rehash their files."""
        grouped = defaultdict(list)
        discovered = defaultdict(list)
        for batch, source, body in self.db.execute("SELECT batch, source, body FROM records"):
            row = json.loads(body)
            identity = row.get("assetGroupID")
            if identity:
                grouped[(batch, source, identity)].append(row)
        for members in grouped.values():
            if any(row.get("status") not in {"copied", "exact_duplicate"} or not row.get("relativePath")
                   or row.get("componentCount", len(members)) != len(members)
                   for row in members):
                continue
            if len(members) == 1:
                row = members[0]
                if row["role"] in UNRESOLVED_SIDECARS:
                    signature = ((row["kind"], row["role"], row["byteCount"], row["sha256"]),)
                else:
                    signature = ((row["kind"], row["byteCount"], row["sha256"]),)
            else:
                members.sort(key=lambda row: (row["kind"], row["role"], normalized(Path(row["sourceRef"]).name),
                                              Path(row["sourceRef"]).name))
                signature = tuple((row["kind"], row["role"], row["byteCount"], row["sha256"]) for row in members)
            if signature in wanted:
                locations = tuple(row["relativePath"] for row in members)
                if locations not in discovered[signature]:
                    discovered[signature].append(locations)
        return discovered

    def clear_interrupted(self):
        for path in self.temp.iterdir():
            if re.fullmatch(r"[0-9a-f]{32}-[0-9a-f]{32}\.part", path.name) and path.is_file() and not path.is_symlink():
                path.unlink()

    def close(self):
        self.db.close()
        os.close(self.lock)


def submit_group(rows, journal, batch, executor):
    tasks = []
    for entry, relative, present in rows:
        if present:
            tasks.append((entry, relative, None, None))
            continue
        temporary = journal.temp / f"{batch}-{uuid.uuid4().hex}.part"
        future = executor.submit(stage_file, entry, temporary)
        tasks.append((entry, relative, temporary, future))
    return tasks


def apply_group(group, tasks, destination, journal, batch):
    result = []
    staged = []
    for entry, relative, temporary, future in tasks:
        if future is None:
            entry.status, entry.note = "exact_duplicate", "verified at the intended destination"
            result.append((entry, relative))
            continue
        try:
            future.result()
            entry.status, entry.note = "pending_publish", "verified temporary bytes"
            staged.append((entry, relative, temporary))
        except OSError as error:
            entry.status, entry.note = "failed", error.strerror or str(error)
            result.append((entry, None))
            temporary.unlink(missing_ok=True)
    journal.record([entry.record(batch, group.identifier, relative, os.fspath(temporary.relative_to(destination)))
                    for entry, relative, temporary in staged])
    for entry, relative, temporary in staged:
        try:
            target = direct_path(destination, relative, create=True)
            os.link(temporary, target, follow_symlinks=False)
            entry.status, entry.note = "copied", None
            result.append((entry, relative))
        except OSError as error:
            entry.status, entry.note = "failed", error.strerror or str(error)
            result.append((entry, None))
        finally:
            temporary.unlink(missing_ok=True)
    journal.record([entry.record(batch, group.identifier, relative) for entry, relative in result])
    return result


def nearest_directory(path):
    while not path.exists():
        path = path.parent
    return path


def summarize(entries, proposed, duplicates, conflicts, phase, destination, manifest=None):
    counts = {}
    for entry in entries:
        source = counts.setdefault(entry.source, Counter())
        source[f"{entry.kind}_{entry.status}"] += 1
        if entry.role == UNMATCHED_AAE:
            source[f"unmatched_aae_{entry.status}"] += 1
        elif entry.role == UNMATCHED_GOOGLE_JSON:
            source[f"unmatched_google_json_{entry.status}"] += 1
        if entry.kind in {"photo", "video", "sidecar"} and entry.size is not None:
            source["candidate_bytes"] += entry.size
        if entry.status == "copied":
            source["copied_bytes"] += entry.size
        if entry.kind in {"photo", "video"} and entry.status not in {"failed", "pending_download", "skipped"}:
            if entry.capture["localDate"] is None:
                source["local_date_unknown"] += 1
            if entry.content is None:
                source["container_unconfirmed"] += 1
    return {
        "phase": phase,
        "layout": "<sourceID>/<original relative path>",
        "destination": os.fspath(destination),
        "bytes_to_copy": proposed,
        "exact_duplicate_candidates": duplicates,
        "groups_with_collisions": conflicts,
        "free_bytes": shutil.disk_usage(nearest_directory(destination)).free,
        "sources": counts,
        "manifest": os.fspath(manifest) if manifest else None,
    }


def parse_args():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--destination", type=Path, required=True)
    parser.add_argument("--source", action="append", metavar="ID=FOLDER", required=True)
    parser.add_argument("--apply", action="store_true", help="copy the verified inventory after reporting a preview")
    parser.add_argument("--workers", type=int, default=min(8, os.cpu_count() or 1))
    parser.add_argument("--metadata-probe", type=Path, help="optional compiled macOS metadata_probe executable")
    parser.add_argument("--preview-manifest", type=Path, help="write the planned per-file mapping to a new JSONL file")
    parser.add_argument("--preserve-unmatched-aae", action="append", default=[], metavar="SOURCE_ID",
                        help="preserve unresolved AAE edits for this source in its .unmatched-sidecars folder")
    return parser.parse_args()


def resolved_root(path):
    path = path.expanduser().absolute()
    if path.is_symlink():
        raise OSError(f"root is a symbolic link: {path}")
    return path.resolve()


def preview_manifest(path, planned, completed, skipped, batch):
    with path.open("x", encoding="utf-8") as output:
        for group, prior, rows in planned.values():
            if prior in completed:
                locations = ((entry, relative, "exact_duplicate") for entry, relative in
                             zip(group.entries, completed[prior], strict=True))
            elif prior in planned:
                prior_rows = planned[prior][2]
                locations = ((entry, relative, "planned_duplicate") for entry, relative in
                             zip(group.entries, (row[1] for row in prior_rows), strict=True))
            else:
                locations = ((entry, relative, "exact_duplicate" if present else "planned_copy")
                             for entry, relative, present in rows)
            handled = set()
            for entry, relative, status in locations:
                row = entry.record(batch, group.identifier, relative)
                if entry.status == "candidate":
                    row["status"] = status
                if row["status"] == "exact_duplicate":
                    row["relativePath"] = row.pop("proposedPath")
                output.write(json.dumps(row, ensure_ascii=True) + "\n")
                handled.add(entry.ref)
            for entry in group.entries:
                if entry.ref not in handled:
                    output.write(json.dumps(entry.record(batch, group.identifier), ensure_ascii=True) + "\n")
        for entry in skipped:
            output.write(json.dumps(entry.record(batch), ensure_ascii=True) + "\n")


def run(args):
    destination = resolved_root(args.destination)
    sources = {}
    for specification in args.source:
        source, delimiter, location = specification.partition("=")
        if not delimiter or not re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9_-]{0,63}", source) or not location:
            raise ValueError(f"invalid source specification: {specification!r}")
        if normalized(source) in {normalized(known) for known in sources}:
            raise ValueError("source IDs must be unique")
        root = resolved_root(Path(location))
        if root == destination or root.is_relative_to(destination):
            raise OSError(f"source {source} is inside the destination")
        sources[source] = root
    preserved = set(args.preserve_unmatched_aae)
    if not preserved <= sources.keys():
        raise ValueError("--preserve-unmatched-aae requires an existing --source ID")
    if args.apply:
        destination.mkdir(parents=True, exist_ok=True)
    if destination.exists() and not destination.is_dir():
        raise OSError("the destination is not a directory")

    batch = uuid.uuid4().hex
    executable = resolved_root(args.metadata_probe) if args.metadata_probe else None
    if executable and not os.access(executable, os.X_OK):
        raise OSError("the metadata probe is not executable")
    journal = None
    if args.apply:
        info = destination.stat()
        journal = Journal(destination, f"{info.st_dev}:{info.st_ino}")
        journal.clear_interrupted()

    try:
        groups, skipped = [], []
        for source, root in sources.items():
            incoming, ignored = inventory(source, root, (destination,), source in preserved)
            groups.extend(incoming)
            skipped.extend(ignored)
        entries = [entry for group in groups for entry in group.entries]
        print(f"Inspecting {len(entries):,} photo, video and sidecar candidates", file=sys.stderr, flush=True)
        workers = max(1, min(args.workers, 32))
        with ThreadPoolExecutor(max_workers=workers) as executor:
            reader = NativeMetadata(executable)
            try:
                last = time.monotonic()
                for count, _ in enumerate(executor.map(reader.inspect, entries), start=1):
                    if time.monotonic() - last > 5:
                        print(f"Inspected {count:,}/{len(entries):,} files", file=sys.stderr, flush=True)
                        last = time.monotonic()
            finally:
                reader.close()

            allocated, verified, planned, dedup = set(), {}, {}, {}
            proposed = duplicates = conflicts = 0
            wanted = {signature for group in groups if (signature := group.signature()) is not None}
            known = journal.known_groups(wanted) if journal else {}
            completed_groups = {}
            for group in groups:
                signature = group.signature()
                existing = None
                for locations in known.get(signature, ()):
                    try:
                        if all(already_verified(destination, path, entry, verified)
                               for path, entry in zip(locations, group.entries, strict=True)):
                            existing = locations
                            break
                    except OSError:
                        continue
                if existing:
                    completed_groups[group.identifier] = existing
                    planned[group.identifier] = (group, group.identifier, None)
                    duplicates += len(group.entries)
                    dedup[signature] = group.identifier
                    continue
                if signature is not None and signature in dedup:
                    planned[group.identifier] = (group, dedup[signature], None)
                    duplicates += len(group.entries)
                    continue
                try:
                    rows, collision = pick_locations(group, destination, allocated, verified)
                except OSError as error:
                    for entry in group.entries:
                        if entry.status == "candidate":
                            entry.status, entry.note = "failed", error.strerror or str(error)
                    planned[group.identifier] = (group, None, [])
                    continue
                planned[group.identifier] = (group, None, rows)
                proposed += sum(entry.size for entry, _, present in rows if entry.digest and not present)
                conflicts += collision
                duplicates += sum(present is True for _, _, present in rows)
                if signature is not None:
                    dedup[signature] = group.identifier

            preview = resolved_root(args.preview_manifest) if args.preview_manifest else None
            if preview:
                if any(preview.is_relative_to(root) for root in sources.values()):
                    raise OSError("the preview cannot be written within a source")
                preview_manifest(preview, planned, completed_groups, skipped, batch)
            print(json.dumps(summarize(entries + skipped, proposed, duplicates, conflicts, "preview", destination, preview),
                             ensure_ascii=True, indent=2), flush=True)
            if not args.apply:
                return
            if proposed > shutil.disk_usage(destination).free:
                raise OSError("insufficient free space for the verified inventory")

            last = time.monotonic()
            journal.record([entry.record(batch) for entry in skipped])
            staged_jobs = {}
            upcoming = iter(planned.values())
            for count, (group, prior, rows) in enumerate(planned.values(), start=1):
                if (count - 1) % workers == 0:
                    for _ in range(workers):
                        job = next(upcoming, None)
                        if job is None:
                            break
                        next_group, next_prior, next_rows = job
                        if next_prior is None:
                            writable = [(entry, relative, present) for entry, relative, present in next_rows if entry.digest]
                            staged_jobs[next_group.identifier] = submit_group(writable, journal, batch, executor)
                if prior and prior in completed_groups:
                    result = []
                    for entry, relative in zip(group.entries, completed_groups[prior], strict=True):
                        entry.status, entry.note = "exact_duplicate", "same verified SHA-256 content and component set"
                        result.append((entry, relative))
                    journal.record([entry.record(batch, group.identifier, relative) for entry, relative in result])
                else:
                    tasks = staged_jobs.pop(group.identifier, [])
                    if rows is None:
                        try:
                            rows, _ = pick_locations(group, destination, allocated, verified)
                        except OSError as error:
                            rows = []
                            for entry in group.entries:
                                entry.status, entry.note = "failed", error.strerror or str(error)
                        writable = [(entry, relative, present) for entry, relative, present in rows if entry.digest]
                        tasks = submit_group(writable, journal, batch, executor)
                    results = apply_group(group, tasks, destination, journal, batch)
                    by_ref = {entry.ref: relative for entry, relative in results}
                    result = [(entry, by_ref.get(entry.ref)) for entry in group.entries]
                    journal.record([entry.record(batch, group.identifier) for entry, relative in result if relative is None])
                if all(relative is not None for _, relative in result):
                    completed_groups[group.identifier] = [relative for _, relative in result]
                if time.monotonic() - last > 5:
                    print(f"Processed {count:,}/{len(planned):,} groups", file=sys.stderr, flush=True)
                    last = time.monotonic()

        manifest = journal.manifest(batch)
        final = summarize(entries + skipped, proposed, duplicates, conflicts, "complete", destination, manifest)
        print(json.dumps(final, ensure_ascii=True, indent=2), flush=True)
    finally:
        if journal:
            journal.close()


if __name__ == "__main__":
    try:
        run(parse_args())
    except (OSError, ValueError, sqlite3.Error) as error:
        sys.exit(f"Import interrupted: {error}")
