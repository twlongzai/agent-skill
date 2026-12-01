# 本機處理

## 工具與資料夾

在影片所在 Mac 編譯。需要支援 async AVFoundation 的 macOS SDK、Swift 5.9 或更新的 Apple toolchain，以及 Python 3。每次作業把技術紀錄和預覽放在加密磁碟上的私人目錄。長期作業選擇獲准保留的本機位置，避免系統清除暫存。`skill` 指向所載入的 skill 目錄，`run` 指向這次使用的私人目錄。

```bash
umask 077
run="$(mktemp -d /tmp/photos-covers.XXXXXX)"
src="$skill/scripts"
swiftc -O -parse-as-library -module-cache-path "$run/swift-modules" \
  -Xlinker -sectcreate -Xlinker __TEXT -Xlinker __info_plist -Xlinker "$src/Info.plist" \
  -o "$run/photos-cover-tool" "$src/photos-cover-tool.swift" \
  "$src/cover-analysis.swift" "$src/frame-source.swift"
tool="$run/photos-cover-tool"
"$tool" --help
```

保留本次工作的執行檔和路徑，讓 Photos 授權與各工作共用同一執行檔。PhotoKit 讀取與操作 Photos 視窗的權限各自核對，依系統提示取得。PhotoKit 使用 `.readWrite` 授權類型來讀取圖庫，隨附 CLI 只執行讀取與本機分析。用少量已知影片核對 PhotoKit 選取和 Photos UI 是同一個圖庫。若無法對應，從使用者選定的目前版本匯出檔做候選分析，再於 Photos 查看及套用。 [Apple PhotoKit 影片讀取](https://developer.apple.com/documentation/photos/phimagemanager) · [Apple Photos 授權](https://developer.apple.com/documentation/avfoundation/saving-captured-photos)

| 指令 | 回傳 |
| --- | --- |
| `albums` | 可見的相簿名稱與本機識別碼。 |
| `list album NAME` 或 `list album-id ID` | 目標相簿的影片資料。相簿名稱比對會去掉前後空白。同名時用識別碼。 |
| `list library` | 獲准時盤點可讀圖庫的影片。`access: limited` 代表清單涵蓋有限。 |
| `inspect ASSET_ID OUT` | `result.json`、可取得的 `current.png`、最多三張候選。 |
| `preview ASSET_ID OUT` | 重新請求目前縮圖，供寫入前後對照。 |
| `frame ASSET_ID SECONDS OUT` | 查核指定時間的實際影格。復原舊幀可以查整條時間軸。 |
| `file VIDEO OUT [CURRENT_COVER]` | 對目前版本匯出檔或測試影片分析。省略舊封面圖檔時只評估候選。 |

把盤點 stdout 導入私人檔案。每個會寫檔的 CLI 指令需要自己的全新空目錄，權限 `0700`。結果以 `result.json` 是否完整落盤為準。只有確認使用者允許取回原始資料時才在 `inspect`、`preview` 或 `frame` 加 `--icloud`。下載單獨排隊，先單支確認耗時。若 CLI 無法使用，仍可用 Photos 視窗與已在本機的影片逐支預覽。未知結果保留待複核原因。

預設由 AVFoundation 擷取影格。如果原生解碼受限且目前版本為可讀取的本機 SDR 檔，工具可使用 `ffmpeg` 和 `ffprobe` 從同一檔案解碼，保留實際 PTS，結果會記錄 `decode_backend`。若為無法讀取的編輯合成或 HDR 時間軸，用 Photos 的「檔案」→「輸出」匯出目前編輯版本到私人目錄，再跑 `file` 或進行人工查核。檢查 Photos 中的時長、播放頭和候選畫面與匯出版本對應後才寫入。

## 估算並行工作數

每次用目前替工作解碼的 Mac 量測。腳本讀取 `vm_stat` 的實際頁面位元組數、`Pages free` 與累計 `Swapouts`，用 `memory_pressure -Q` 查詢系統壓力。空閒頁面已涵蓋 speculative pages，腳本直接以空閒頁面估計保守可用量。壓力查詢百分比只供節流。 [Apple 記憶體壓力](https://support.apple.com/guide/activity-monitor/actmntr1004/mac) · [Apple 核心記憶體統計](https://github.com/apple-oss-distributions/xnu/blob/main/osfmk/mach/vm_statistics.h)

1. 用 `python3 "$src/worker_budget.py" --jobs "$pending"` 查初始狀態。`pilot_can_run` 為真時，主 agent 先單獨跑 `"$tool" inspect "$asset_id" "$job_dir"`。樣本選擇目前工作中較昂貴的素材類型，例如長片、HDR 或 4K。既有結果能重用。從成功分析的 `result.json` 取 `worker_peak_bytes`，多支試跑選最大值。這個數字包含分析程序和已退出解碼程序的峰值 RSS。若可量到更高的相關程序峰值，採用較高值。
2. 用實測值與執行環境剩餘 subagent 名額重算，例如 `python3 "$src/worker_budget.py" --jobs "$pending" --worker-peak-bytes "$peak" --agent-limit "$free_slots" --previous "$previous_probe"`。保存輸出給下一輪。規劃每份工作用量為實測值的 1.5 倍再加 192 MiB，最低 512 MiB。保留至少 768 MiB 或可用量的四分之一，取較大值。工作數再受實體工作的 CPU 資源、待辦數與執行環境名額限制。若先前測試顯示解碼或 Vision 已飽和，採用較低並行量。
3. 依可用名額逐步啟動 read-only 分析 subagents，主 agent 分配互斥的資產 ID 與各自輸出目錄。每個 subagent 同時只跑一支影片。沒有 subagent 名額或只剩一個有效工作名額時，主 agent 可執行單工分析。subagents 不操作 Photos UI、不更新回寫紀錄。每批完成後歸還名額，按本機結果合併。
4. 定期重新量測，至少在開新批、編碼尺寸變大、swap 增加或 Mac 明顯變慢時重算。遙測不可讀、壓力查詢百分比低於 20 或 swap 持續增加時，先停派，保存檢查點並讓目前工作完成。資源穩定後從較低並行量恢復。記錄同一批影片的吞吐、耗時分位數、峰值和失敗率。畫面選擇與 iCloud 下載時間另記。

當 subagent 使用雲端模型時，Mac RAM 預算度量的是它在 Mac 啟動的解碼及 Vision 工作。確認該執行環境有本機工具和足夠名額。隔離出現過期租約時，先確認舊 worker 已退出再重新派工。再次掃描只接受同一圖庫、同一影片版本、同一縮圖基準與同一分析版本的前次結果。
