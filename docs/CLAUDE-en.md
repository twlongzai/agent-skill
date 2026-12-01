# Install and Use This Repository's Skills in Claude Code or Claude Cowork

This guide covers filesystem installation for Claude Code and ZIP uploads for Claude Chat, Claude Desktop, and Claude Cowork. The steps install the skills from this repository.

## Requirements

- For Claude Code, a working `claude` command and Git.
- For Claude Chat or Cowork, enable Skills and Code execution and file creation in your account. Team accounts typically have them enabled. Enterprise accounts may require an organization administrator to enable them.
- Review each skill's `SKILL.md` and bundled resources before installation. Verify the source before granting workspace trust or running a bundled script.

## Get the Repository

```bash
git clone https://github.com/twlongzai/agent-skill.git
cd agent-skill
REPO="$(pwd)"
```

## Claude Code Installation

### Project Scope

Copy the skills to `.claude/skills/` in the target project.

```bash
TARGET="/path/to/your-project"
mkdir -p "$TARGET/.claude/skills"
cp -R "$REPO"/skills/* "$TARGET/.claude/skills/"
```

Claude Code scans from its launch directory up to the repository root. It can also discover nested `.claude/skills/` directories when working with files in a subdirectory.

### Personal Scope

```bash
mkdir -p "$HOME/.claude/skills"
cp -R "$REPO"/skills/* "$HOME/.claude/skills/"
```

Personal skills apply to all Claude Code projects. Claude Code v2.1.203 and later also supports symbolic links to individual skills in this repository. To reuse the Codex guide's loop, set the destination to `~/.claude/skills`. [Track updates with symbolic links](CODEX-en.md#track-updates-with-symbolic-links)

On Windows, you can copy the skills using PowerShell.

```powershell
$repo = (Resolve-Path "C:\path\to\agent-skill").Path
$target = Join-Path $HOME ".claude\skills"
New-Item -ItemType Directory -Force -Path $target | Out-Null
Get-ChildItem (Join-Path $repo "skills") -Directory | ForEach-Object {
  Copy-Item $_.FullName -Destination $target -Recurse -Force
}
```

## Claude Code Verification and Configuration

Start `claude` and enter this prompt.

```text
What skills are available?
```

You can also type `/` and check for each skill in the menu. Claude Code watches for changes to `SKILL.md` in existing skill directories. If you created the discovery directory after the session began, restart Claude Code.

If you configure `settingSources` or `setting_sources` in the Claude Agent SDK, include `"user"` or `"project"` to load filesystem skills. Use `skills: "all"` to enable all discovered skills.

## Claude Chat and Cowork Uploads

Create one ZIP per skill. Each archive must contain the skill folder at its root, with `SKILL.md` inside that folder. Run these commands from this repository's root.

```bash
mkdir -p dist/claude-skills
for skill in skills/*; do
  name="$(basename "$skill")"
  git archive --format=zip \
    --output="$PWD/dist/claude-skills/$name.zip" \
    HEAD:skills "$name"
done
```

Upload each ZIP from `dist/claude-skills/`.

1. In Claude or Cowork, open `Customize > Skills`.
2. Select `+` and choose the option to upload a custom skill.
3. Upload the ZIP and enable the skill.
4. In Cowork, type `/` or select `+` to confirm the skill appears.

For organization-wide access, have a Team or Enterprise administrator deploy the skills using the organization's Skills settings.

## Usage

Claude uses the task and each skill's `description` to select relevant skills. In Claude Code, Claude Chat, or Claude Cowork, you can also invoke a skill with `/skill-name`.

| Skill | Example prompt |
| --- | --- |
| `apple-foundation-models-skill-legacy` | `/apple-foundation-models-skill-legacy Review this Foundation Models session design for iOS 26 or macOS 26.` |
| `macos-gcp-incident-response` | `/macos-gcp-incident-response Investigate this Mac and its related Google Cloud project within the authorized scope, preserve evidence, and propose response actions.` |
| `macos-media-library` | `/macos-media-library Inventory the photos and videos in the specified folder and preview the proposed import into the media library.` |
| `macos-photos-video-covers` | `/macos-photos-video-covers Review the Covers to Redo album and suggest cover frames from the second half of each video.` |
| `static-website-builder` | `/static-website-builder Build a bilingual documentation site from these Markdown files.` |
| `swiftui-expert-skill` | `/swiftui-expert-skill Review this SwiftUI view's state ownership and navigation.` |
| `web-design-engineer` | `/web-design-engineer Improve this dashboard's visual hierarchy and interactions.` |
| `write-like-human` | `/write-like-human Revise this report while preserving its claims.` |

## Updates and Removal

- For Claude Code symbolic links, run `git pull` in the source repository. Reopen the session if needed.
- For skills copied into Claude Code, run `git pull` and copy the skills again.
- For Claude Chat or Cowork, regenerate the ZIPs, then update or reupload them in `Customize > Skills`.
- To remove a skill from Claude Code, delete its directory or link from the discovery location. In Claude Chat or Cowork, disable or delete it in `Customize > Skills`.

## Official References

- [Extend Claude Code with skills](https://code.claude.com/docs/en/skills)
- [Use skills in Claude](https://support.claude.com/en/articles/12512180-use-skills-in-claude)
- [Create custom skills](https://support.claude.com/en/articles/12512198-how-to-create-custom-skills)
- [Open Agent Skills specification](https://agentskills.io/)

This guide reflects the official documentation available on July 13, 2026. Consult that documentation for later changes to the interface or skill discovery paths.
