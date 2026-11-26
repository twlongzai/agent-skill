# Read-only macOS inspection

Use this reference for [remote access](#remote-access), [volatile state](#baseline-and-volatile-state), [persistence and accounts](#persistence-and-accounts), [specific files](#file-metadata-and-plist-analysis), or [historical logs](#historical-logs). For supplied artifacts, interpret the evidence available in the artifacts and report gaps. Run live examples selectively on the verified, authorized Mac. Check `sw_vers` and the target's manuals or help because flags, log retention, and privacy controls vary by version.

Keep raw arguments, environments, cron entries, plist values, and log messages out of chat and tool output. Prefer a safe field selection. If raw capture is authorized, use a verified, access-restricted directory (`EVIDENCE` in these examples) whose path and contents cannot be replaced by other users. Use fresh filenames and share only redacted excerpts. Skip captures that lack an approved private destination. If a check is denied or unavailable, record the missing evidence. Installation, elevation, and privacy changes require separate authorization.

## Remote access

Use the existing authorized account, an independently verified host key, and an approved SSH configuration. Replace the account and host in this example, which queries the remote OS, UTC clock, and session identity.

```sh
ssh -o BatchMode=yes -o StrictHostKeyChecking=yes -o ForwardAgent=no \
  -o ClearAllForwardings=yes analyst@approved-host \
  '/usr/bin/sw_vers; /bin/date -u +%Y-%m-%dT%H:%M:%SZ; /usr/bin/id'
```

Stop if the host key is unknown or changed and verify it independently. Keep private keys out of chat. Record the SSH session time and account so authentication and shell startup activity can be distinguished from incident activity.

## Baseline and volatile state

```sh
/usr/bin/sw_vers
/usr/bin/uname -m
/bin/date -u '+%Y-%m-%dT%H:%M:%SZ'
/bin/date '+%Y-%m-%dT%H:%M:%S%z'
/usr/bin/id
/bin/hostname
/bin/ps -axo pid,ppid,uid,lstart,comm
/usr/sbin/lsof -nP -iTCP -sTCP:ESTABLISHED
/usr/sbin/lsof -nP -iUDP
/usr/sbin/netstat -rn
```

Start with executable names (`comm`). If arguments are needed, scope the inspection to the relevant process and use private collection or safe field selection. Correlate connections with the process and capture time. Socket listings are snapshots limited by access, and DNS, VPNs, and shared infrastructure weaken attribution. Check corroborating evidence before classifying a connection or executable as malicious.

## Persistence and accounts

Resolve the affected account's home and UID with a scoped directory-service read. In SSH, `HOME`, `~`, and `id -u` describe the session account. Set `AFFECTED_HOME` only from the verified account record. Verify the path components and list only approved directories, following the path checks below.

```sh
/bin/ls -laOe@ "${AFFECTED_HOME:?}/Library/LaunchAgents" /Library/LaunchAgents /Library/LaunchDaemons
/bin/launchctl list
/usr/bin/dscl . -list /Users UniqueID
/usr/bin/dscl . -read /Groups/admin GroupMembership
/usr/bin/last -10
```

- **Launchd.** `launchctl list` covers the current session's domain. For other domains, use an approved account and context, and record any unavailable domain, including the affected account's GUI domain. Even a targeted `launchctl print` can include environment secrets. Select verified, necessary non-secret fields before exposing output. Skip whole-domain dumps.
- **Cron.** `/usr/bin/crontab -l` reads the current account's crontab. Run it in the authorized affected-account context or use an explicitly approved privileged `crontab -u AFFECTED_USER -l` check. Keep entries private and share only the relevant redacted fields.
- **Account history.** Local directory listings and `last` provide partial coverage. Check an unexpected account against IT or MDM provisioning records before attributing it to the incident.
- **Background items.** On macOS 13 or later, use `/usr/bin/sfltool dumpbtm` when available and keep its raw output in approved private collection. System Settings > General > Login Items (or Login Items & Extensions, depending on the version) offers another view. Inspect profiles, MDM, browser extensions, shell startup files, and scheduled tasks only when they bear on the finding. Avoid background-item resets, sourcing startup files, and broad recursive searches.

## File metadata and plist analysis

Use quoted absolute paths. Starting at a trusted root, verify each parent component before probing the next. A non-following stat of the last component still traverses parent links. Record a symlink and its literal target without traversing it. Treat the resolved destination as a separate path requiring scope verification. On paths that another process can replace, a metadata check followed by opening the pathname leaves a race. Use trusted tooling that prevents symlink traversal during the actual read, or work on an authorized protected copy. If neither is available, report the gap.

For an exact approved path with verified parents, inspect the entry before deciding whether content is needed.

```sh
p='/Library/LaunchDaemons/com.finder.helper.plist'
/bin/ls -ldOe@ "$p"
/usr/bin/stat -f 'path=%N size=%z uid=%u gid=%g mode=%Sp birth=%SB mtime=%Sm ctime=%Sc' \
  -t '%Y-%m-%dT%H:%M:%S%z' "$p"
/usr/bin/readlink "$p"
```

`readlink` can fail on a regular file. Use the metadata result to identify the file type. For a verified regular plist on a stable, in-scope path, parse with a trusted patched tool. This example captures arguments and environment values privately if full capture is authorized.

```sh
(umask 077; set -C; /usr/bin/plutil -p "$p" > "${EVIDENCE:?}/plist.txt" 2>&1)
```

Review `Program`, `ProgramArguments`, `RunAtLoad`, `KeepAlive`, `UserName`, and referenced paths. Determine whether the job invokes a shell and which user context would expand any `~` in its arguments. Verify each referenced path separately before reading it. Keep analysis static and avoid executing the program, opening the app, or using Quick Look.

For a confirmed regular executable on a stable, in-scope path, useful checks include:

```sh
/usr/bin/shasum -a 256 '/absolute/approved/file'
/usr/bin/file '/absolute/approved/file'
/usr/bin/codesign -dv --verbose=4 '/absolute/approved/file' 2>&1
/usr/bin/codesign --verify --strict --verbose=2 '/absolute/approved/file' 2>&1
/usr/bin/xattr '/absolute/approved/file'
```

Use signature and notarization results as provenance clues. Assess them alongside the file's deployment history and observed behavior.

### Examples from an unverified incident narrative

If the narrative is relevant, check metadata for these weak leads. Here `~` is the verified affected user's home.

- `~/.mainhelper`
- `~/.pass`
- `~/.id`
- `~/.agent`
- `/Library/LaunchDaemons/com.finder.helper.plist`

Keep `.pass` at metadata level because it may contain credentials. A matching name or label warrants corroboration. A mismatch leaves other paths and persistence methods unresolved.

## Historical logs

Use the smallest useful time window and a predicate tied to the question. Record the window and account context. This example keeps data and diagnostics separate in the approved evidence directory.

```sh
(
  umask 077
  set -C
  /usr/bin/log show --last 2h --style json \
    --predicate 'process == "sshd" OR subsystem == "com.apple.backgroundtaskmanagement"' \
    > "${EVIDENCE:?}/unified-log.json" 2> "${EVIDENCE:?}/unified-log.stderr"
)
```

Record failed commands, unavailable intervals, rolled-over logs, and redaction as evidence gaps. GUI and SSH sessions can have different Transparency, Consent, and Control (TCC) access, and root can still encounter TCC restrictions. Leave private-data logging and privacy settings alone during inspection. Full Disk Access is a broad, separately authorized step controlled by the user.

## Official references

- [Apple file-access privacy controls](https://support.apple.com/guide/security/controlling-app-access-to-files-secddd1d86a6/web)
- [Apple background-task inspection, including dumpbtm](https://support.apple.com/guide/deployment/manage-login-items-background-tasks-mac-depdca572563/1/web/1.0)
- [Apple launchd job configuration](https://developer.apple.com/library/archive/documentation/MacOSX/Conceptual/BPSystemStartup/Chapters/CreatingLaunchdJobs.html)
- [Apple macOS stat manual](https://github.com/apple-oss-distributions/file_cmds/blob/main/stat/stat.1)
