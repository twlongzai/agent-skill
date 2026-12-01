---
name: macos-photos-video-covers
description: Scan, recommend, set, or restore video poster frames in macOS Photos.app. Use for missing, black, blurred, or off-topic video covers, or to improve selected videos or the 「待重做封面」 album. Choose clear, well-lit subjects and foreground from the current video's latter half and size parallel analysis from live Mac memory.
---

# Photos.app 影片封面

用於 GPT-6 與更新模型。使用影片所在 Mac 的 shell、PhotoKit 與可用的 Photos.app 操作工具。先執行與使用者要求相符的流程。

| 要求 | 執行方式 |
| --- | --- |
| 找出問題或預覽候選 | 讀[影格分析](references/selection.md)與[本機執行](references/local-analysis.md)，完成唯讀盤點和候選。 |
| 新增或改善封面 | 完成盤點，再按 [Photos 套用與復原](references/photos-operations.md)逐支寫入及回讀。 |
| 回復先前作業 | 讀 [Photos 套用與復原](references/photos-operations.md)，以存下的批次紀錄和目前 Photos 狀態核對。 |

## 盤點與選擇

1. 以使用者指定的相簿、影片或圖庫為範圍。未指定時，可先唯讀尋找「待重做封面」。比對名稱時去除前後空白，確認唯一後保存相簿識別碼。相簿找不到或有多個同名項目時，保留明確指定的影片並釐清剩餘範圍。全圖庫掃描須符合使用者要求。
2. 確認本機、Photos 權限與圖庫。用隨附 Swift 工具讀取最終縮圖及目前影片版本，以圖庫範圍與 `PHAsset.localIdentifier` 去重。同一個識別碼的分析只派一次。把 iCloud 待下載、權限、解碼失敗及缺少封面分開判定。必要時先在 Photos 格狀預覽複核。依[本機執行](references/local-analysis.md)操作，使用者同意下載後才啟用 iCloud 素材讀取。
3. 執行 `scripts/worker_budget.py` 量測這台 Mac 的即時可用記憶體及壓力。先用一支代表性影片量測分析工作的峰值，再把峰值、待處理數及可用 subagent 名額帶入。只在使用者授權或執行環境允許時開 subagents。按輸出的 `max_analysis_subagents` 限制活躍 subagents，解碼工作總數也須遵守 `max_parallel_local_jobs`。每批及壓力變化時重算。只有一個分析名額時由主 agent 處理。
4. 對每支影片評估全片主題，候選只取目前播放時間軸的後半段。優先選取亮度足夠、輪廓清楚的人物及主要前景。以手部、工具或景物為主時評估該主體。保留最多三張候選的實際時間戳、畫面指紋、分項分數與原因。場景或主體證據不足、夜景可能為刻意表現及候選不合格時，交人工複核。
5. 備存舊封面與可復原性後，才處理使用者已授權的套用範圍。主 agent 依序確認圖庫、影片、目前編輯及播放磁頭位置，再使用 Photos.app「影像」→「製作展示影格」。每支讀回驗證後才處理下一支。新封面無法逐支復原時，向使用者說明並確認該項目的回復方案。

## 資料與完成條件

- 讓解碼、Vision 和候選保存都在影片所在 Mac 上執行。只在已獲准的範圍檢視影格。控制代理與結果報告只傳送必要的狀態與分數。把縮圖、特徵、資產識別碼與復原紀錄留在本機受限目錄。授權範圍之外的備份、上傳、圖庫同步設定與資產匯入由使用者決定。
- 僅使用 Photos 公開介面設定展示影格。寫入專責工作遵守[批次紀錄、重試與復原規則](references/photos-operations.md)。app 鎖定、控制項有歧義或寫回後狀態不明時，保存進度，先核對結果再恢復。
- 回報盤點及分類命中數、已保留、待複核、待下載、已驗證寫入、回復及中斷數。寫入數只計入有讀回證據的項目。附必要的候選時間戳和本機紀錄位置。缺少可用的 Photos 操作或讀回時，交付能確認的候選與待處理狀態。
