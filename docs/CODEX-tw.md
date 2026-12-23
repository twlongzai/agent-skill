# 在 Codex 安裝與使用本專案的 Skills

本文件適用於 ChatGPT 桌面版中的 Codex、Codex CLI 與 Codex IDE extension。以下指令安裝的是本專案 skills，不是 Codex 應用程式本身。

## 需求

- 已可正常使用 Codex。
- 已安裝 Git。
- 安裝前先檢視各 skill 的 `SKILL.md`、references、assets 與 scripts。本專案未在 `SKILL.md` 預先授權 shell 工具；實際工具權限仍由 Codex 設定與使用者核准控制。

## 取得專案

```bash
git clone https://github.com/twlongzai/agent-skill.git
cd agent-skill
REPO="$(pwd)"
```

## 安裝

### 專案範圍

要讓 skills 只在某個工作專案內可用，將它們複製到該專案根目錄的 `.agents/skills/`：

```bash
TARGET="/path/to/your-project"
mkdir -p "$TARGET/.agents/skills"
cp -R "$REPO"/skills/* "$TARGET/.agents/skills/"
```

Codex 從目前工作目錄一路掃描到 Git repository root 之間的 `.agents/skills/`。請從目標專案或其子目錄啟動 Codex。

### 個人範圍

要讓 skills 在所有專案可用，複製到個人的共用 Agent Skills 目錄：

```bash
mkdir -p "$HOME/.agents/skills"
cp -R "$REPO"/skills/* "$HOME/.agents/skills/"
```

`~/.agents/skills/` 也可供 Gemini CLI 與 Copilot CLI 使用，因此同一份個人安裝可由三者共用。

### 以 symbolic link 追蹤更新

在支援 symbolic link 的系統，可以連結每個 skill，之後在來源專案執行 `git pull` 即可更新。執行前先確認目的地沒有同名 skill：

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

Windows 若未啟用 symbolic link，請使用 PowerShell 複製：

```powershell
$repo = (Resolve-Path "C:\path\to\agent-skill").Path
$target = Join-Path $HOME ".agents\skills"
New-Item -ItemType Directory -Force -Path $target | Out-Null
Get-ChildItem (Join-Path $repo "skills") -Directory | ForEach-Object {
  Copy-Item $_.FullName -Destination $target -Recurse -Force
}
```

## 驗證與設定

安裝後開啟新 task。在 CLI 或 IDE 輸入 `/skills`，或輸入 `$` 後搜尋下列名稱。若新 skill 未出現，重新啟動 Codex。

從 Codex CLI 0.176.0 起，模型預設先看到技能名稱和位置，選用後才讀取 `SKILL.md`。`description` 仍是必填欄位，但預設不會出現在這份初始清單中。

若只想停用某一個 skill，可在 `~/.codex/config.toml` 加入下列設定。

```toml
[[skills.config]]
path = "/absolute/path/to/skill/SKILL.md"
enabled = false
```

變更 `config.toml` 後重新啟動 Codex。技能的 `agents/openai.yaml` 可設定顯示資訊與自動選用政策。

### 跨專案自動套用 `write-like-human`（選用）

加入全域規則後，提出寫作需求時就不必每次都輸入 `$write-like-human`。這項設定不需要修改 `config.toml`。

1. 依上方「個人範圍」安裝技能。若在其他專案也能用 `/skills` 找到 `write-like-human`，可略過安裝。
2. 開啟或建立 `~/.codex/AGENTS.md`。若已設定 `CODEX_HOME`，請改用該目錄下的 `AGENTS.md`。若同一目錄有內容非空的 `AGENTS.override.md`，Codex 只會讀取後者，請改編輯該檔案。
3. 保留既有指示，將下列規則加到檔案末尾一次即可。

```markdown
當使用者要撰寫、改寫、潤飾、校對、縮寫、摘要或審閱供人閱讀的文章、信件、通知、履歷或文案時，請先讀取並套用 `write-like-human` 技能。只擷取資料、修改程式碼或調整版面時不使用。
```

儲存後開啟新的 Codex 工作階段。若要驗證自動選用，可在 Git 專案中執行下列指令。提示中不指定技能名稱。

```bash
codex exec --ephemeral --sandbox read-only --json '幫我把給同事的通知縮成 40 字以內，含標點。「想跟大家更新一下目前的進度，倉管小林說，這批 36 箱的貨預計 8 月 12 日到店，但還要等物流公司確認時間。」'
```

在 JSON 輸出中搜尋 `write-like-human/SKILL.md`，確認讀檔命令的 `item.completed` 事件中，`exit_code` 為 `0`。再檢查縮寫是否保留「預計」和「待物流確認」的意思。

使用 Codex CLI 0.180.0-alpha.5 在 9 個獨立工作階段實測，7 題寫作需求都自動載入了技能，擷取資料與修改程式碼兩題都沒有誤觸。其他提示或版本的結果可能不同。

若要取消這項全域規則，只需移除新增的段落，另開工作階段。

## 使用

Codex 會依工作內容自動選用技能。你也可以在提示中輸入 `$skill-name` 來指定技能。

| 技能 | 提示範例 |
| --- | --- |
| `apple-foundation-models-skill-legacy` | `使用 $apple-foundation-models-skill-legacy 檢查這個以 iOS 26 或 macOS 26 為目標的 LanguageModelSession 生命週期。` |
| `macos-gcp-incident-response` | `使用 $macos-gcp-incident-response 調查這台 Mac 與相關的 Google Cloud 專案，依授權範圍保全證據並提出應變措施。` |
| `macos-media-library` | `使用 $macos-media-library 盤點指定資料夾中的照片與影片，僅預覽匯入媒體庫的結果。` |
| `macos-photos-video-covers` | `使用 $macos-photos-video-covers 盤點「待重做封面」相簿，從每支影片的後半段挑選適合作為封面的影格。` |
| `static-website-builder` | `使用 $static-website-builder 將這些 Markdown 檔案做成雙語靜態文件網站。` |
| `swiftui-expert-skill` | `使用 $swiftui-expert-skill 檢查這項 SwiftUI 功能的狀態管理與導覽。` |
| `web-design-engineer` | `使用 $web-design-engineer 改善這個儀表板的視覺設計與互動。` |
| `write-like-human` | `使用 $write-like-human 改寫這封電子郵件，保留原意並讓語氣更自然。` |

你也可以在同一則提示中指定多項技能。

```text
同時使用 $static-website-builder 與 $write-like-human，把這批技術筆記整理成易讀的文件網站。
```

## 更新與移除

- symbolic link 安裝：在本專案執行 `git pull`，再開新 task；必要時重新啟動 Codex。
- 複製安裝：`git pull` 後重新執行相同的 `cp -R` 或 PowerShell `Copy-Item` 指令。
- 移除：刪除對應 discovery 目錄中的 skill 資料夾或 symbolic link，不要刪除工作專案中的其他同名資料。

## 官方參考

- [OpenAI Codex：Build skills](https://developers.openai.com/codex/skills)
- [Codex 全域與專案指示（AGENTS.md）](https://developers.openai.com/codex/guides/agents-md/)
- [Codex CLI 非互動模式與 JSON 事件](https://developers.openai.com/codex/noninteractive/)
- [Agent Skills 開放規格](https://agentskills.io/)

若產品介面或技能搜尋路徑改變，請以官方文件為準。
