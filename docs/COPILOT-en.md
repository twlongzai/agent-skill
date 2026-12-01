# Install and Use This Repository's Skills in GitHub Copilot

This guide covers Copilot cloud agent, Copilot code review, Copilot CLI, the GitHub Copilot app, and agent mode in VS Code or JetBrains IDEs. Include project skills in the target repository for the cloud agent and code review. Personal filesystem installations are mainly for local Copilot clients.

## Requirements

- A GitHub Copilot plan and client that support Agent Skills.
- A working `copilot` command if using Copilot CLI.
- Git.
- Review each skill before installation. Shell and Bash commands remain subject to Copilot's approval settings because these skills omit the `allowed-tools` frontmatter field.

## Get the Repository

```bash
git clone https://github.com/twlongzai/agent-skill.git
cd agent-skill
REPO="$(pwd)"
```

## Installation

### Project Skills for Teams, the Cloud Agent, and Code Review

Run the following from the target repository root.

```bash
cd /path/to/your-project
mkdir -p .agents/skills
cp -R "$REPO"/skills/* .agents/skills/
git add .agents/skills
```

Review the changes and commit them using your team's process. Copilot recognizes `.github/skills/` and `.claude/skills/` too. Use `.agents/skills/` to share the project skills with Codex, Gemini CLI, and Google Antigravity.

### Personal Skills for Copilot CLI

Add the repository's local skills directory to Copilot CLI.

```bash
copilot skill add "$REPO/skills"
```

You can also copy the skills to a shared directory for all local projects.

```bash
mkdir -p "$HOME/.agents/skills"
cp -R "$REPO"/skills/* "$HOME/.agents/skills/"
```

Copilot CLI also recognizes `~/.copilot/skills/`. Use `~/.agents/skills/` to share the personal installation with Codex and Gemini CLI.

On Windows, you can copy the skills using PowerShell.

```powershell
$repo = (Resolve-Path "C:\path\to\agent-skill").Path
$target = Join-Path $HOME ".agents\skills"
New-Item -ItemType Directory -Force -Path $target | Out-Null
Get-ChildItem (Join-Path $repo "skills") -Directory | ForEach-Object {
  Copy-Item $_.FullName -Destination $target -Recurse -Force
}
```

## Verification and Configuration

Run these commands in a Copilot CLI session.

```text
/skills reload
/skills list
/skills info swiftui-expert-skill
```

You can also list the skills from a shell.

```bash
copilot skill list
```

Copilot uses a skill's description to decide when to load it. Use the CLI's `/skills` menu to enable or disable individual skills. Use `/skills add` to add other sources and `/skills remove` to remove a source you added directly.

## Usage

Describe the task in your own words and Copilot can select a relevant skill. Use `/skill-name` in the prompt to select it explicitly.

| Skill | Example prompt |
| --- | --- |
| `apple-foundation-models-skill-legacy` | `Use the /apple-foundation-models-skill-legacy skill to review this Foundation Models feature for iOS 26 or macOS 26.` |
| `macos-gcp-incident-response` | `Use the /macos-gcp-incident-response skill to investigate this Mac and its related Google Cloud project within the authorized scope, preserve evidence, and propose response actions.` |
| `macos-media-library` | `Use the /macos-media-library skill to inventory the photos and videos in the specified folder and preview the proposed import into the media library.` |
| `macos-photos-video-covers` | `Use the /macos-photos-video-covers skill to review the Covers to Redo album and suggest cover frames from the second half of each video.` |
| `static-website-builder` | `Use the /static-website-builder skill to build a text-first documentation site.` |
| `swiftui-expert-skill` | `Use the /swiftui-expert-skill to review this SwiftUI architecture.` |
| `web-design-engineer` | `Use the /web-design-engineer skill to improve this landing page.` |
| `write-like-human` | `Use the /write-like-human skill to make these release notes read more naturally.` |

The repository makes project skills available to Copilot cloud agent, code review, and supported IDE agent modes. Personal skills stay local.

## Updates and Removal

- For a local source added with `copilot skill add`, run `git pull` in this repository, then enter `/skills reload`.
- For a copied installation, run `git pull` and repeat the copy command.
- For project skills, update `.agents/skills/` in the target repository and commit using your team's process.
- To remove a skill source from Copilot CLI, use `/skills remove SKILL-DIRECTORY` or the corresponding `copilot skill` subcommand. For a filesystem installation, delete the skill's directory or link in the discovery location.

## Official References

- [About agent skills in GitHub Copilot](https://docs.github.com/en/copilot/concepts/agents/about-agent-skills)
- [Adding agent skills for GitHub Copilot CLI](https://docs.github.com/en/copilot/how-tos/copilot-cli/customize-copilot/add-skills)
- [Open Agent Skills specification](https://agentskills.io/)

This guide reflects the official documentation available on July 13, 2026. Consult that documentation for later changes to the interface or skill discovery paths.
