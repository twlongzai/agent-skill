# 資料夾與索引約定

## 檔案系統

- 媒體根目錄是一個一般資料夾，預設用本機或使用者選定的外接硬碟。選用雲端同步資料夾時，需另外考量同步行為與離線狀態。已存在的任意目錄結構都可遞迴瀏覽。新匯入可提議 `YYYY/MM/`，資料不足放 `Undated/`，也可依使用者決定保留相對資料夾。預覽應明列採用的規則。
- 正本由原始檔案與已確認關聯的附屬檔組成。預設保留檔名與副檔名，有衝突才加入穩定的後綴。Live Photo 組件與已確認關聯的附屬檔在路徑分配時一起處理。
- 索引用根目錄相對路徑定位。磁碟掛載點移動後可重新連結同一個媒體庫。解析後的路徑要在授權根目錄下，略過越界路徑、符號連結、套件內部及暫存項目。檔案系統的大小寫、Unicode 等價與路徑限制以實際目的地為準。

## 日期與身分

- 跨整理器與 app 保留可取得的原始拍攝時間、用於分類或搜尋的當地日曆日期、時區（有記錄才填）、來源及可信度。使用者校正值、原檔內嵌時間、可確認對應的側錄資料和推估值要可區別。不含時區的時間保留原本的時鐘值，缺日期用空值。
- 照片優先採 EXIF `DateTimeOriginal` 或等價欄位。影片使用可信的 QuickTime 等容器時間，區別拍攝與轉碼、封裝日期。可採使用者校正值，或用可靠的 XMP、匯出 JSON 補足缺漏。保留有衝突的值與採用理由。檔案建立和修改時間只作變更偵測或參考顯示。 [Apple Image I/O 影像屬性](https://developer.apple.com/documentation/imageio/individual-image-properties)、[AVFoundation QuickTime 日期欄位](https://developer.apple.com/documentation/avfoundation/avmetadataidentifier/quicktimemetadatacreationdate)
- 內容雜湊代表檔案位元組。媒體、Live Photo 等關聯組件、實體檔案和來源紀錄是不同層級，計數時要指明層級。不同來源可對應同一正本，具有獨立關聯或描述的項目仍需保留各自的資料。
- App 索引可從根目錄重建。使用者的標籤、最愛與手動更正要存入可持久保存的本機資料，由穩定的資料庫及媒體識別碼管理。縮圖和可重建的索引可清除。遇到無法確定的外部移動、替換或重複識別，保留原標註並將重新連結標為待確認。

## 可選的匯入清單

基本運作只需要一般資料夾。需要日後核對來源、匯入批次或把關聯交給 app 時，將版本化的 UTF-8 JSON Lines 清單放在使用者指定的本機紀錄位置。讓 app 只讀取使用者選定的清單，並驗證版本及媒體相對路徑。可依實際專案擴充以下第 1 版欄位。

| 欄位 | 值 |
| --- | --- |
| `schemaVersion`, `batchID` | 版本 `1` 與匯入批次識別碼 |
| `sourceID`, `sourceRef` | 來源代號及供該來源定位的相對路徑或物件 ID |
| `relativePath`, `kind`, `byteCount`, `sha256` | 正本相對路徑或空值、`photo`／`video`／`sidecar`／`other`、已知的檔案位元組數及 SHA-256 |
| `assetGroupID`, `role` | 可選的批次內關聯群組與組件角色，例如 `still`、`motion`、`raw`、`sidecar` |
| `captureDate` | 物件含 `rawValue`、`localDate`（`YYYY-MM-DD`）、`offset`、`source`、`confidence`，不可得的值用 `null` |
| `status`, `reason` | `copied`、`exact_duplicate`、`pending_download`、`skipped` 或 `failed`，以及判斷依據或可重試的原因 |

`exact_duplicate` 指向經驗證的正本路徑。沒有已驗證正本的紀錄用 `null`，擬議路徑另存於預覽。多筆來源紀錄可以對應同一路徑。忽略未知欄位，未知版本提示更換格式，並允許直接掃描資料夾。檔名、來源識別碼與拍攝資訊可能含個資，對話摘要優先用來源代號與統計數字。
