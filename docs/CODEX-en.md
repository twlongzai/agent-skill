# Install and Use This Repository's Skills in Codex

This guide covers Codex in the ChatGPT desktop app, the Codex CLI, and the Codex IDE extension. The commands install the skills from this repository.

## Requirements

- A working Codex installation.
- Git.
- Review each skill's `SKILL.md` and its bundled references, assets, and scripts before installing. Shell access remains subject to your Codex settings and approvals.

## Get the Repository

```bash
git clone https://github.com/twlongzai/agent-skill.git
cd agent-skill
REPO="$(pwd)"
```

## Installation

### Project Scope

To use the skills in one project, copy them to `.agents/skills/` at the project root.

```bash
TARGET="/path/to/your-project"
mkdir -p "$TARGET/.agents/skills"
cp -R "$REPO"/skills/* "$TARGET/.agents/skills/"
```

Codex scans for `.agents/skills/` from the current working directory up through the Git repository root. Start Codex from the target project or one of its subdirectories.

### Personal Scope

To use the skills in all projects, copy them to your shared Agent Skills directory.

```bash
mkdir -p "$HOME/.agents/skills"
cp -R "$REPO"/skills/* "$HOME/.agents/skills/"
```

Codex, Gemini CLI, and Copilot CLI can share the same personal installation in `~/.agents/skills/`.

### Track Updates with Symbolic Links

On systems that support symbolic links, link each skill and run `git pull` in the source repository to update it. First check the destination for skills with the same names.

```bash
TARGET="$HOME/.agents/skills"
mkdir -p "$TARGET"
for skill in "$REPO"/skills/*; do
  name="$(basename "$skill")"
  if [ ! -e "$TARGET/$name" ]; then
    ln -s "$skill" "$TARGET/$name"
  fi
done
```

If symbolic links are unavailable on Windows, use PowerShell to copy the skills.

```powershell
$repo = (Resolve-Path "C:\path\to\agent-skill").Path
$target = Join-Path $HOME ".agents\skills"
New-Item -ItemType Directory -Force -Path $target | Out-Null
Get-ChildItem (Join-Path $repo "skills") -Directory | ForEach-Object {
  Copy-Item $_.FullName -Destination $target -Recurse -Force
}
```

## Verification and Configuration

Start a new task after installation. In the CLI or IDE, enter `/skills` or type `$` and search for one of the skills listed below. Restart Codex if a new skill is missing.

Starting with Codex CLI 0.176.0, the model sees skill names and locations by default. It reads `SKILL.md` after selecting a skill. The `description` field is still required, but the CLI omits it from the initial list by default.

To disable an individual skill, add this entry to `~/.codex/config.toml`.

```toml
[[skills.config]]
path = "/absolute/path/to/skill/SKILL.md"
enabled = false
```

Restart Codex after changing `config.toml`. A skill's `agents/openai.yaml` can configure its display settings and whether Codex can select it automatically.

### Use `write-like-human` Automatically Across Projects (Optional)

To request writing help without typing `$write-like-human` each time, add a global instruction. You can leave `config.toml` unchanged.

1. Follow the personal installation steps above. Skip this step if `/skills` already lists `write-like-human` in other projects.
2. Open or create `~/.codex/AGENTS.md`. If you set `CODEX_HOME`, use the `AGENTS.md` file in that directory. If the same directory contains a nonempty `AGENTS.override.md`, edit that file instead. Codex reads only one of the two files.
3. Keep your existing instructions and append the rule below once.

```markdown
When the user asks you to draft, rewrite, polish, proofread, shorten, summarize, or review an article, letter, email, notice, résumé, or other copy for readers, first read and apply the `write-like-human` skill. Skip it when the task is limited to extracting data, editing code, or adjusting the layout.
```

Save the file and start a new Codex session. To check automatic selection, run this command in a Git repository. The prompt deliberately leaves out the skill name.

```bash
codex exec --ephemeral --sandbox read-only --json 'Shorten this update for my team to 25 words or fewer. Lin from the warehouse says the 36 boxes are expected at the store on August 12, pending confirmation from the carrier.'
```

Search the JSON output for `write-like-human/SKILL.md`. In the `item.completed` event for the command that read the file, check that `exit_code` is `0`. The shortened update should make clear that the carrier still needs to confirm the date.

We tested the [original Traditional Chinese rule](CODEX-tw.md) in nine independent sessions with Codex CLI 0.180.0-alpha.5. Codex loaded the skill for all seven writing tasks and skipped it for both data extraction and code editing. The rule above is an English translation. Results may vary with other prompts or versions.

To remove the global instruction, delete only the paragraph you added and start a new session.

## Usage

Codex can select a skill based on your task. Use `$skill-name` in your prompt to select a skill explicitly.

| Skill | Example prompt |
| --- | --- |
| `apple-foundation-models-skill-legacy` | `Use $apple-foundation-models-skill-legacy to review this LanguageModelSession lifecycle for iOS 26 or macOS 26.` |
| `macos-gcp-incident-response` | `Use $macos-gcp-incident-response to investigate this Mac and its related Google Cloud project within the authorized scope, preserve evidence, and propose response actions.` |
| `macos-media-library` | `Use $macos-media-library to inventory the photos and videos in the specified folder and preview the proposed import into the media library.` |
| `macos-photos-video-covers` | `Use $macos-photos-video-covers to review the Covers to Redo album and suggest cover frames from the second half of each video.` |
| `static-website-builder` | `Use $static-website-builder to turn these Markdown files into a bilingual static documentation site.` |
| `swiftui-expert-skill` | `Use $swiftui-expert-skill to review state management and navigation in this SwiftUI feature.` |
| `web-design-engineer` | `Use $web-design-engineer to improve this dashboard's visual design and interactions.` |
| `write-like-human` | `Use $write-like-human to make this email sound more natural while preserving its meaning.` |

You can also use multiple skills in one prompt.

```text
Use $static-website-builder and $write-like-human to turn these technical notes into a readable documentation site.
```

## Updates and Removal

- For symbolic links, run `git pull` in this repository, then start a new task. Restart Codex if needed.
- For a copied installation, run `git pull` and repeat the applicable `cp -R` or PowerShell `Copy-Item` command.
- To remove a skill, delete only its installed directory or symbolic link from the discovery location. Check the path to avoid removing unrelated project files with the same name.

## Official References

- [Build skills for OpenAI Codex](https://developers.openai.com/codex/skills)
- [Global and project instructions with AGENTS.md](https://developers.openai.com/codex/guides/agents-md/)
- [Codex CLI non-interactive mode and JSON events](https://developers.openai.com/codex/noninteractive/)
- [Open Agent Skills specification](https://agentskills.io/)

Consult the official documentation for changes to the interface or skill discovery paths.
