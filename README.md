# 收支記帳（PWA）

在 iPhone 上用的個人記帳 App。不用上架 App Store、不用 Mac，也不用付 Apple 年費：
用 Safari 打開網址，「加入主畫面」後就跟一般 App 一樣，有圖示、全螢幕，沒網路也能用。

- **記一筆**：支出 / 收入、分類、日期、備註，有大按鍵的數字鍵盤
- **照片**：每筆可以「拍照」或從「相簿」加最多 5 張（收據、發票、商品），點縮圖全螢幕看，雙指可放大
- **明細**：每月總覽（支出、收入、結餘），依日期分組，有照片的會顯示 📷 張數；點一下可以修改或刪除（刪錯了可以「復原」）
- **統計**：本月各分類金額與占比、近 6 個月長條圖（點長條可以切換月份）
- **設定**：自訂分類、匯出 / 還原備份檔（JSON，含照片）、匯出 Excel 表格（CSV）
- 左右滑動可以切換月份；支援深色模式

> 🔒 所有資料只存在你自己的手機裡，不會上傳到任何伺服器。

---

## 安裝到 iPhone

App 要先放到一個 **https 網址**上（見下方「放上網路」）。之後：

1. 用 iPhone 的 **Safari** 打開網址（一定要用 Safari，Chrome 不能加到主畫面）
2. 點下方的 **分享** 按鈕（方框加向上箭頭）
3. 往下滑，點 **加入主畫面**，再點 **新增**
4. 主畫面會出現藍色的「收支」圖示，之後都從這個圖示打開

### ⚠️ 重要提醒

- **請從主畫面圖示開始記帳。** 在 Safari 分頁裡記的資料，和主畫面 App 裡的資料是分開的。
- **資料只在這支手機裡。** 刪除 App 圖示、清除 Safari 網站資料，或換手機，資料都會不見。
  請定期到「設定 → 匯出備份檔」存一份到「檔案」App 或 iCloud。記錄超過 20 筆、30 天沒備份時，App 也會提醒你。
- 換新手機：在新手機裝好 App，再到「設定 → 從備份檔還原」，紀錄和照片都會回來。
- 照片會先壓縮（一張約 100–300KB）再存，原始照片仍留在你的「照片」App 裡不受影響。
  照片越多，備份檔越大（100 張約 20–30MB）。
- 第一次按「拍照」時，iPhone 會詢問是否允許使用相機，請選「允許」。

---

## 放上網路（擇一）

這些檔案都是靜態網頁，任何免費的靜態網站空間都能用：

| 服務 | 做法 | 之後更新 |
|---|---|---|
| **GitHub Pages** | 建一個 repository，上傳這個資料夾，到 Settings → Pages 開啟 | `git push` 就會更新 |
| **Netlify Drop** | 登入後到 <https://app.netlify.com/drop>，把整個資料夾拖進去 | 再拖一次 |
| **Cloudflare Pages** | 建立專案，選「直接上傳」，上傳這個資料夾 | 再上傳一次 |

網址上只有 App 的程式碼，不會有你的任何記帳資料。

### 更新 App 之後

修改任何檔案後，記得把 [`sw.js`](sw.js) 裡的 `VERSION` 改成新的版本號（例如 `1.0.1`），
手機下次打開 App 才會自動抓新版。

---

## 在電腦上測試

需要 [Node.js](https://nodejs.org/)（不用安裝其他套件）：

```powershell
node tools/serve.mjs
```

打開 <http://localhost:5173/>，用瀏覽器開發者工具的手機模式來看。

- 本機測試時，離線快取（Service Worker）預設關閉，避免改了程式卻看到舊版；網址加 `?sw` 可以測試離線功能。
- `node tools/serve.mjs --lan` 可以讓同一個 Wi-Fi 的手機連進來看畫面，但沒有 https，所以手機上的離線功能不會啟動，**正式安裝請用 https 網址**。

重新產生 App 圖示（Windows）：

```powershell
powershell -ExecutionPolicy Bypass -File tools\make-icons.ps1
```

## 檔案結構

```
index.html              主頁面
manifest.webmanifest    App 名稱、圖示、全螢幕設定
sw.js                   離線快取
css/app.css             樣式（含深色模式）
js/app.js               進入點：頁籤、月份切換
js/store.js             紀錄與分類（localStorage）、CSV
js/photos.js            照片壓縮與儲存（IndexedDB）
js/backup.js            備份檔匯出 / 還原（含照片）
js/sheet-entry.js       記一筆 / 編輯面板、數字鍵盤、照片
js/photo-viewer.js      全螢幕看照片
js/view-ledger.js       明細頁
js/view-stats.js        統計頁
js/view-settings.js     設定頁
js/toast.js             下方提示訊息
js/util.js              日期、金額格式等小工具
icons/                  App 圖示
tools/                  本機測試伺服器、圖示產生程式（不影響 App）
```
