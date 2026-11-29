---
name: macos-media-library
description: Use when inventorying, previewing, or consolidating photos and videos from selected local folders, external drives, or cloud sources into one folder, or when building a native macOS Swift/SwiftUI app to browse, search, and manage that folder.
---

# macOS 照片與影片資料庫

以使用者選定的資料夾保存照片、影片原始檔和有關聯的附屬檔。SwiftUI app 可直接開啟這個資料夾，也可接手已存在的媒體資料夾。

## 選擇工作

| 使用者要求 | 執行方式 |
| --- | --- |
| 盤點、搜尋來源、規劃整理或預覽匯入 | 讀 [媒體整理](references/organize-media.md)，只盤點已授權的來源並交付預覽。若要預覽目錄配置，參考 [資料夾與索引約定](references/library-contract.md)。目的地未定時仍可完成來源盤點。 |
| 將媒體集中到指定資料夾 | 讀 [媒體整理](references/organize-media.md) 和 [資料夾與索引約定](references/library-contract.md)，以可預覽、驗證和續跑的方式複製。 |
| 詢問 macOS 管理 app 的做法 | 讀 [SwiftUI app](references/swiftui-app.md) 和 [資料夾與索引約定](references/library-contract.md)，提供設計與驗收方式。 |
| 實作或更新 macOS 管理 app | 讀 [SwiftUI app](references/swiftui-app.md) 和 [資料夾與索引約定](references/library-contract.md)。在程式專案中工作，以測試資料驗證。 |

只執行使用者交付的工作。兩項都交付時先確立共同的資料夾約定，讓 app 能用測試資料獨立開發。若只要求建立或修改此 skill，只處理技能文件。

## 開始前

- 沿用已給的來源路徑、雲端服務或資料夾、目的地及整理偏好。盤點只涵蓋指定範圍。缺少路徑、授權或目的地時，先完成不受影響的部分，再一次詢問必要資訊。
- 來源以唯讀處理。預覽期間只讀取已在本機的檔案內容或雲端清單中繼資料，避免觸發佔位檔下載。列出需要下載、有權限問題或尚未掛載的項目。使用者要求規劃時，交付後等候實際匯入指示。
- 確認本次複製及下載的授權範圍。已有明確授權就照範圍執行。匯入預設保留來源、維持原檔位元組、保留關聯檔且避開覆寫。無法確認是否為同一素材的版本與連拍一起保留。
- 雲端連接器可用時，只用已獲准的唯讀存取。需匯出、登入或下載時，先交代缺少的前提。使用者資料、縮圖、GPS、帳號憑證及完整來源清單預設留在授權環境內。

## 完成條件

- 盤點與預覽應交代來源涵蓋範圍、照片與影片數量、預計路徑、容量、完全重複、同名衝突、日期不明和待下載或失敗項目。無法取得的資訊標成未知，整理建議應結合備份狀況與目前的容量。
- 匯入後核對正本內容、去重對應、附屬檔和未完成項目，並交代已驗證數量、紀錄位置和續跑方式。以整批或逐來源統計說明少算、多算與略過的原因。
- App 能選取資料夾、在本機索引、瀏覽與預覽照片和影片、搜尋和篩選、變更標籤或最愛，並在來源離線或權限失效時顯示可復原的狀態。回報實際建置與測試結果。
