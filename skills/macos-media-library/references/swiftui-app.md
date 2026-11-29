# macOS SwiftUI 媒體庫

依這份指引建立或更新瀏覽、搜尋與管理媒體的 macOS App。沿用專案的部署版本、資料層與 UI 慣例，先核對所選 API 的可用性。根目錄、日期和整理清單的共同格式見 [媒體庫約定](library-contract.md)。

## 選取與重新連線

- 首次啟動提供「選擇媒體資料夾」。用 `NSOpenPanel` 開放資料夾選取，或用 SwiftUI `fileImporter` 接受 `UTType.directory`。成功選取後顯示根目錄名稱、掃描進度與稍後重新連線的入口。使用者取消時保留目前的資料庫與畫面。
- Sandbox 的 `User Selected Files` 能力依功能設為 Read Only 或 Read/Write。標籤與收藏寫入 App 自己的儲存區即可。有變更原檔的功能時才需要對選定根目錄的寫入權。啟用 `com.apple.security.files.bookmarks.app-scope` 來保留存取。
  [Apple 的 App Sandbox 檔案存取](https://developer.apple.com/documentation/security/accessing-files-from-the-macos-app-sandbox) · [Bookmark entitlements](https://developer.apple.com/documentation/professional-video-applications/enabling-security-scoped-bookmark-and-url-access)
- 在選取所得的 URL 存取範圍內，以 `.withSecurityScope` 建立 app-scoped bookmark。唯讀根目錄可加 `.securityScopeAllowOnlyReadAccess`。將 bookmark 存在本機 App 容器內，以根目錄的媒體庫 ID 連結。
  下次啟動用 `.withSecurityScope` 解析，遇到 stale bookmark 時更新已存資料。SwiftUI `fileImporter` 回傳的 URL 和已解析的 bookmark 都需額外呼叫 `startAccessingSecurityScopedResource()`。`NSOpenPanel` 已授予該次選取的存取，使用完即釋放。
  [SwiftUI fileImporter](https://developer.apple.com/documentation/swiftui/view/fileimporter(ispresented:allowedcontenttypes:oncompletion:)) · [Security-scoped URL](https://developer.apple.com/documentation/foundation/nsurl/startaccessingsecurityscopedresource())
- 讓存取範圍涵蓋完整的非同步掃描、讀取、縮圖或播放生命週期。成功取得的每次存取都對應一次 `stopAccessingSecurityScopedResource()`，並在完成、取消或失敗時釋放。播放結束後移除播放器項目、停止需要繼續讀檔的工作，再釋放。
- 區分根目錄尚未選擇、暫時離線、失去授權與重新連線成功。外接硬碟拔除或 bookmark 解析失敗時保留可搜尋的最後一次索引。提供重試或重新選取。重新連線時先驗證是原本的媒體庫，才沿用媒體庫 ID 與標籤。選擇新的媒體庫時建立自己的 ID。

## 本機索引、日期與整理工具交接

- 遞迴掃描已授權根目錄內的普通媒體檔。接受現有任意目錄樹，也接受整理工具產出的 `YYYY/MM`、`Undated` 或使用者指定的配置。從 `.contentTypeKey` 取得可用類型，可用 `UTType` 與副檔名輔助分類。略過符號連結、套件內容及 app 自己產生的索引和快取目錄。
- 根目錄以媒體庫 ID 和 bookmark 定位，媒體用根目錄相對路徑開啟。將路徑視為元件處理，檢查絕對路徑、`..` 與連結等越界情形，且每次寫入前重新核對來源和目的地都在已授權根目錄內。
- 目錄列至少保存媒體 ID、相對路徑、檔名、類型、檔案大小、修改時間、可用狀態和可取得的拍攝時間及其來源。詳情再補像素尺寸、方向、影片長度與格式。沿用共同日期規則與來源可信度，單獨呈現缺日期的項目。拍攝日若只有當地日期，保留原始日曆日及精度，避免 UTC 轉換讓日期篩選跨日。
- 辨識得到可靠配對的 Live Photo 可在畫面上合併顯示，保留照片和影片兩個原檔的關聯與存取方式。只有檔名相似的檔案可作配對線索，各自留在目錄裡。
- 使用可在本機重建的目錄索引，例如 SQLite 或沿用既有資料層。搜尋至少涵蓋檔名與標籤，支援日期範圍、照片／影片、標籤、收藏等可組合條件。驗證中文檔名與標籤、Unicode 正規化與大小寫結果，原始顯示名稱保留原樣。
- 將標籤、收藏和手動更正等使用者資料存入媒體庫以外的 `Application Support`，以媒體庫 ID 與穩定的媒體 ID 關聯。讓這份持久資料也保存辨識該媒體所需的證據，讓目錄可重建。縮圖放入可清理的 `Caches`。清除索引或離線時保留使用者資料。
  App 內成功改名或移動後同步更新關聯，外部移動只在可證明是同一媒體時重新關聯。路徑或內容雜湊單獨相符時，可能仍是另一項素材。身分有疑義時保留原本的標註，將重新連結標為待確認。
- App 直接讀取整理工具輸出的媒體根目錄。整理完成後，重新掃描新檔與變更檔即可瀏覽。若使用者另行選取整理工具匯出的清單，只解析已支援版本，把安全的相對路徑對回當前媒體庫。確認對應檔案後，可用清單呈現來歷和已知的組件關聯。沒有清單或清單損壞時，仍可掃描和使用原檔。

## 照片、影片與大型資料夾

- 提供可用鍵盤操作的列表或縮圖格，以及選取項目的預覽和中繼資料。區分尚未索引、沒有媒體和篩選無結果等狀態。
- 圖片中繼資料可用 Image I/O 讀取，縮圖用 Image I/O 降採樣或 `QLThumbnailGenerator`。
  [Image I/O](https://developer.apple.com/documentation/imageio/cgimagesource) · [Quick Look Thumbnailing](https://developer.apple.com/documentation/quicklookthumbnailing/qlthumbnailgenerator)
- 影片用 `AVURLAsset` 依部署版本非同步載入屬性，用 `AVAssetImageGenerator` 產生縮圖並套用影片軌道的方向，再用 `AVPlayer` 搭配 `VideoPlayer` 預覽選取項目。
  [AVFoundation 非同步載入](https://developer.apple.com/documentation/avfoundation/loading-media-data-asynchronously) · [AVAssetImageGenerator](https://developer.apple.com/documentation/avfoundation/avassetimagegenerator) · [VideoPlayer](https://developer.apple.com/documentation/avkit/videoplayer)
- 檔案列舉、資料庫查詢、解碼與產生縮圖安排在主執行緒之外。先批次寫入成本低的檔案屬性，內容中繼資料和縮圖延後處理，優先可見項目，限制同時工作量。切換根目錄或快速捲動時取消過時工作。縮圖快取鍵納入媒體身分、檔案版本及目標尺寸，避免顯示改檔前的舊圖。
- 第一次完整掃描，後續比較檔案識別資訊、修改時間與大小，重做有變更的項目。提供手動重新整理，必要時把檔案變更通知當增量掃描提示。掃描中斷、分支暫時無法讀取或根目錄離線時保留已知項目，只有在成功核對的目錄範圍內才判定項目已移除。 [Apple 的檔案系統效能與協調](https://developer.apple.com/documentation/foundation/improving-performance-and-stability-when-accessing-the-file-system)
- 雲端路徑先列舉可用的檔案屬性，讓預設掃描跳過可能觸發下載的解碼、內容中繼資料或雜湊。iCloud 可用 `URLResourceValues` 判斷下載狀態，需要時依使用者的下載／開啟動作以 `FileManager.startDownloadingUbiquitousItem(at:)` 請求下載。其他 File Provider 依已驗證的狀態或實際讀取結果呈現。狀態未知時保留未知，因為協調讀取也可能要求供應商下載內容。 [iCloud 檔案下載狀態](https://developer.apple.com/documentation/foundation/urlubiquitousitemdownloadingstatus) · [FileManager](https://developer.apple.com/documentation/foundation/filemanager)
- 選取播放時區分尚未下載、等待下載、目前離線、無權讀取、格式不支援或檔案損毀。離線時可查本機已索引的資訊和已有縮圖，完整預覽取決於原檔是否在本機可讀。

## 管理動作

- 提供標籤、加入與取消收藏、在 Finder 顯示等動作。標籤和收藏只修改持久的 App 資料。若使用者要求改名、資料夾內移動或移到垃圾桶，提供由使用者明確啟動的畫面操作。唯讀、離線或權限不足時停用需寫入媒體檔的操作並顯示原因。
- 有批次檔案變更功能時，先列出項目、目的地、衝突與已知的雲端同步影響。保留 Live Photo 及其他已識別的附屬檔關聯，避免覆寫同名檔。依供應商和操作需要，在背景透過 `NSFileCoordinator` 協調讀寫。操作成功才更新對應目錄列，部分失敗時呈現逐項結果並重新核對受影響路徑。若有移除功能，使用 `FileManager.trashItem(at:resultingItemURL:)`，遇到拒絕或不支援時回報失敗。 [NSFileCoordinator](https://developer.apple.com/documentation/foundation/nsfilecoordinator) · [移到垃圾桶](https://developer.apple.com/documentation/foundation/filemanager/trashitem(at:resultingitemurl:))
- 使用者要求「那年今日」時，以有可信拍攝日期的資料按當地月日回顧過往年份，並定義 2 月 29 日的呈現。預設在 App 內瀏覽，外部推播依明確需求才加入。

## 驗證交付

1. 使用測試資料夾含任意多層路徑、整理後的日期資料夾、無日期檔案、中文和同名檔、照片與影片。驗證索引、可組合篩選、預覽、中繼資料、標籤及收藏，並檢查損毀或不支援的檔案不會卡住掃描。
2. 實際啟動 App，測試選取、取消、結束再開啟、重新授權及根目錄離線。支援外接磁碟時測試拔除再掛載，支援雲端資料夾時再驗證佔位檔。斷網驗證已在本機的檔案可瀏覽，原檔暫時離線時仍可搜尋索引及檢視已有縮圖。
3. 用測試副本清除索引和縮圖快取，再重建並比對標籤和收藏。若實作檔案寫入功能，以測試檔驗證相關的同名衝突、唯讀拒絕、操作失敗、配對檔與批次部分失敗，核對實體檔案及索引結果。
4. 模擬整理工具新增檔案，驗證可重新整理。若實作清單匯入，再驗證缺少、損壞及支援版本的清單。用大量測試媒體驗證首批結果、捲動、搜尋和取消。執行專案的 macOS 建置與相關測試，區分已測環境、建置結果與尚待實機驗證的行為。
