# 倉頡・速成輸入法練習室

純前端多檔案網頁應用，無需後端伺服器或安裝輸入法，直接上載至 **GitHub Pages** 即可於電腦、平板及手機隨時使用。

## 檔案結構

- `index.html`：主頁面與版面結構
- `style.css`：四套視覺風格主題（簡約清新、深色護眼、書卷紙感、霓虹電競）與響應式設計
- `app.js`：內建虛擬組字引擎、倉頡／速成切換、三／五代兼容及六大練習模式
- `data/cangjie_dict.json`：倉頡字根表與常用漢字三代／五代字碼庫
- `data/practice_content.json`：日常詞語與文章句子練習內容

## 上載至 GitHub 並開啟 GitHub Pages 步驟

1. 登入 [GitHub](https://github.com/)，點擊右上角 `+` → **New repository**，輸入名稱（例如 `cangjie-practice`），選擇 **Public**，點擊 **Create repository**。
2. 解壓本壓縮檔，在你的倉庫頁面點擊 **uploading an existing file**（或使用 Git 指令），將資料夾內的 `index.html`、`style.css`、`app.js` 及整個 `data/` 資料夾（需保持 `data/` 資料夾結構）一併拖放上載，點擊 **Commit changes**。
3. 前往倉庫上方的 **Settings** → 左側選單 **Pages**。
4. 在 **Build and deployment** 下的 **Source** 選擇 **Deploy from a branch**，Branch 選擇 `main`（或 `master`）及 `/ (root)`，點擊 **Save**。
5. 等待約 1 至 2 分鐘重新整理頁面，上方會顯示你的專屬網址（例如 `https://你的帳號.github.io/cangjie-practice/`），任何裝置打開該網址即可開始練習。
