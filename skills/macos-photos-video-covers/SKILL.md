---
name: macos-photos-video-covers
description: "Finds, recommends, sets or restores video poster frames in macOS Photos.app for selected videos or albums such as 待重做封面. Covers missing, black, blurry or off-topic frames. Excludes web posters and folder imports."
---

# Photos.app 影片封面

使用 GPT-6 或更新模型。先區分預覽、套用和回復。若只提供樣本或紀錄要求判讀，依已知資料回答，標明仍需核實的欄位。實際作業在影片所在 Mac 執行，縮圖、特徵、資產 ID 與復原紀錄保存在本機受限目錄，只分享獲准的畫面和必要結果。

## 先選路徑

- **盤點或推薦**。依[本機工具與資源預算](references/local-analysis.md)讀取目前版本，再按[缺陷與候選規則](references/selection.md)評估。預覽止於建議。
- **套用**。完成上述評估，依[寫入前檢查與逐支驗證](references/photos-operations.md)處理已授權的項目。CLI 負責讀取與分析，只有主 agent 可用 Photos 公開介面寫入。
- **續跑或回復**。先按[批次對帳與回復](references/photos-operations.md#續跑與回復)核對紀錄與現況。若目標已生效，補登驗證。若現有封面與新舊兩張都不同，或剪輯版本改變，列為 `needs_review`，避免覆蓋新編輯。獲准回復時依實際寫入順序反向重選舊影格，逐支重開驗證。

## 唯讀分析

1. 確認本機權限、圖庫與指定影片或相簿。未指定時僅唯讀查找「待重做封面」。去除名稱前後空白後須唯一匹配，保存相簿 ID。找不到或同名時先處理已明確指定的影片，釐清其餘範圍。只有明確要求才掃全圖庫。
2. 以圖庫與 `PHAsset.localIdentifier` 去重。用最終縮圖和格狀預覽核實缺陷。分列 iCloud 待下載、授權不足與解碼失敗，獲准下載才啟用 `--icloud`。
3. 用 [worker_budget.py](scripts/worker_budget.py) 量測即時記憶體及壓力。初測以 `pilot_can_run` 決定是否單支試跑，即使此時並行上限為零。取得峰值後以待辦數和可用名額重算，每批及壓力變化時重新量測。此後遵守 `max_parallel_local_jobs` 和 `max_analysis_subagents` 兩項上限。本機工作名額為零時暫停，只有一個時由主 agent 執行。僅在允許時分派互斥的唯讀分析。
4. 全片判斷主題，只從目前剪輯的後半段選取清晰、明亮且有代表性的主體或前景。最多選三張候選影格，記錄各自的實際時間、指紋、分數與理由。刻意夜景、主體不明或無合格候選交人工複核。

## 寫入與驗收

按[批次規則](references/photos-operations.md)先驗證備份、舊封面與可回復位置。無法逐支還原時，先請使用者確認該支影片的復原方案。核對資產、版本和播放頭，記錄 `applying`，再用「影像」→「製作展示影格」。重開核對身分、時長及顯示的影格後才能記為 `verified` 並處理下一支。遇到 Mac 鎖定、視窗焦點不明或回讀結果不確定，保存進度並停止寫入，對帳後再決定是否重試。

分列盤點、各類命中、保留、待下載、待複核、中斷、已驗證寫入和已回復數，附候選時間與本機紀錄位置。缺少操作或讀回能力時，交付可確認的候選及未驗證項目。
