# Install and Use This Repository's Skills in Gemini CLI or Google Antigravity

This guide covers Agent Skills for Gemini CLI and Google Antigravity. Gemini CLI has announced a transition to Antigravity CLI for users on some plans. Both products support the open `SKILL.md` format and use different discovery directories for personal skills.

## Requirements

- A working Gemini CLI or Google Antigravity installation.
- Git.
- Review each skill and its bundled resources before installation. Gemini CLI displays a skill's name, purpose, and directory when it requests approval to activate the skill. Check the path before approving.

## Get the Repository

```bash
git clone https://github.com/twlongzai/agent-skill.git
cd agent-skill
REPO="$(pwd)"
```

## Gemini CLI Installation

### Install with the Built-In Command

Install at user scope to make skills available in all workspaces.

```bash
gemini skills install "$REPO/skills" --scope user
```

For a workspace installation, switch to the target project first.

```bash
cd /path/to/your-project
gemini skills install "$REPO/skills" --scope workspace
```

Gemini CLI lists the skills it found and their destinations. Review them before confirming. If your CLI version supports `skills link`, you can link to the local source so updates are picked up directly.

```bash
gemini skills link "$REPO/skills" --scope user
```

You can also copy the skills directly to the discovery directory.

```bash
# Workspace scope
mkdir -p .agents/skills
cp -R "$REPO"/skills/* .agents/skills/

# Personal scope
mkdir -p "$HOME/.agents/skills"
cp -R "$REPO"/skills/* "$HOME/.agents/skills/"
```

Gemini CLI recognizes `.gemini/skills/` and `~/.gemini/skills/` as well. The shared `.agents/skills/` alias takes precedence when skills at the same scope have matching names.

### Verification and Configuration

```bash
gemini skills list --all
```

In an interactive session, use these commands.

```text
/skills list
/skills reload
```

Gemini CLI enables discovered skills by default. Use `gemini skills enable <name>` or `gemini skills disable <name>` to change that setting. In an interactive session, use `/skills enable` or `/skills disable`.

## Google Antigravity Installation

For workspace scope, use the `.agents/skills/` directory shared by other agents.

```bash
TARGET="/path/to/your-workspace"
mkdir -p "$TARGET/.agents/skills"
cp -R "$REPO"/skills/* "$TARGET/.agents/skills/"
```

For personal scope across workspaces, install into Antigravity's global skills directory.

```bash
mkdir -p "$HOME/.gemini/config/skills"
cp -R "$REPO"/skills/* "$HOME/.gemini/config/skills/"
```

Open `/skills` in Antigravity to check that the skills loaded. For workspace skills, make sure the open workspace root contains the `.agents/skills/` directory.

On Windows, set `$target` to the project's `.agents\skills` or to `$HOME\.gemini\config\skills` for personal scope, then copy the skills using PowerShell.

```powershell
$repo = (Resolve-Path "C:\path\to\agent-skill").Path
$target = Join-Path $HOME ".gemini\config\skills"
New-Item -ItemType Directory -Force -Path $target | Out-Null
Get-ChildItem (Join-Path $repo "skills") -Directory | ForEach-Object {
  Copy-Item $_.FullName -Destination $target -Recurse -Force
}
```

## Usage

Gemini CLI and Google Antigravity discover skills by name and `description`, then load the full instructions when relevant. You can also name a skill directly in your prompt.

| Skill | Example prompt |
| --- | --- |
| `apple-foundation-models-skill-legacy` | `Use the apple-foundation-models-skill-legacy skill to review this tool-calling session for iOS 26 or macOS 26.` |
| `macos-gcp-incident-response` | `Use the macos-gcp-incident-response skill to investigate this Mac and its related Google Cloud project within the authorized scope, preserve evidence, and propose response actions.` |
| `macos-media-library` | `Use the macos-media-library skill to inventory the photos and videos in the specified folder and preview the proposed import into the media library.` |
| `macos-photos-video-covers` | `Use the macos-photos-video-covers skill to review the Covers to Redo album and suggest cover frames from the second half of each video.` |
| `static-website-builder` | `Use the static-website-builder skill to turn these notes into a multilingual documentation site.` |
| `swiftui-expert-skill` | `Use the swiftui-expert-skill to refactor state ownership in this SwiftUI feature.` |
| `web-design-engineer` | `Use the web-design-engineer skill to redesign this interactive dashboard.` |
| `write-like-human` | `Use the write-like-human skill to revise this proposal while preserving every fact.` |

Gemini CLI may request approval when activating a skill. Verify the displayed path before approving.

## Updates and Removal

- For skills linked with `skills link`, run `git pull` in this repository, then run `/skills reload`.
- For skills installed with `skills install` or copied manually, run `git pull` and repeat the installation or copy command.
- To remove a skill installed through Gemini CLI, run `gemini skills uninstall <name>`. For a filesystem installation, delete the skill's folder or link in the discovery directory.
- In Antigravity, check skill status with `/skills`. After removing a skill from the filesystem, reload the workspace or open a new session.

## Official References

- [Agent Skills in Gemini CLI](https://geminicli.com/docs/cli/skills/)
- [Agent Skills in Google Antigravity](https://antigravity.google/docs/skills)
- [Open Agent Skills specification](https://agentskills.io/)

This guide reflects the official documentation available on July 13, 2026. Consult that documentation for later changes to the interface, plans, or skill discovery paths.
