# 旅程書櫃 APP（無樣式容器殼 · 方案 B）

此資料夾為**純粹無風格的容器殼 APP（PWA + Android APK）**，本身**不包含任何旅程樣式、配色或排版邏輯**。每一趟旅程的畫面、CSS、SVG／WebP 插畫與互動程式，皆由該趟旅程自己的專案提供；切換旅程時，APP 會直接載入該趟旅程自己的完整設計。

---

## 核心運作方式

1. **GAS 旅程專案（推薦）**：
   - 在任一趟旅程的 Google Apps Script 專案加入單一檔案 [APP/gas-bridge/AppBridge.gs](gas-bridge/AppBridge.gs)，並在原有 `doGet(e)` 第一行加上：
     ```js
     if (e && e.parameter && e.parameter.appBridge) return handleAppBridge_(e);
     ```
   - 原本的 GAS 網頁網址照常運作不受影響；同時 APP 會透過 `?appBridge=bundle` 抓回該旅程完整的 HTML/CSS/JS/插畫，注入 `google.script.run` 橋接層後於獨立沙盒掛載顯示：
     - **完全消除 Google 頂部灰色警告條**
     - **100% 保留該旅程自己的樣式、插畫與 `CellImage`／地圖邏輯**
     - **自動寫入 IndexedDB 離線快取**，搭飛機或山區無網路時也能開啟
2. **一般靜態網頁**：也可直接加入其他網站網址（如 Cloudflare Pages / GitHub Pages）。
3. **跨平台安裝**：
   - `APP/www/` 部署到 Cloudflare Pages 等靜態空間 → **iPhone Safari「加入主畫面」** 與 **Android Chrome 安裝**（永久免費、永不過期）。
   - 透過 Capacitor 將同一份 `APP/www/` 打包成 **Android `.apk`** 直接安裝。

---

## 目錄結構

```text
APP/
├── gas-bridge/
│   └── AppBridge.gs          # 貼進任一 GAS 旅程專案的單檔橋接器
├── www/                      # PWA 與 Capacitor 共用的無樣式外殼
│   ├── index.html
│   ├── manifest.webmanifest
│   ├── sw.js                 # Service Worker 外殼離線快取
│   ├── icons/                # App 圖示
│   ├── css/shell.css         # 僅包含頂部書櫃列與彈窗的極簡系統樣式
│   └── js/
│       ├── offline-cache.js  # IndexedDB 快取各旅程 HTML 包與 RPC 結果
│       ├── trip-store.js     # localStorage 書櫃清單
│       ├── demo-bundles.js   # 兩個不同風格的內建範例（供體驗切換效果）
│       ├── bridge-host.js    # google.script.run <-> postMessage 橋接與 GAS RPC
│       └── shell-app.js      # 書櫃控制、Deep Link 匯入與離線優先同步
├── tests/app.test.cjs        # Node vm 單元測試
├── capacitor.config.json
├── package.json
└── serve.cjs                 # 零依賴本機預覽伺服器
```

---

## 讓現有的 GAS 旅程專案支援此 APP（只需 2 分鐘）

以你原本的「名古屋滑雪」Apps Script 專案為例（不影響原網站）：

1. 打開該試算表的 Apps Script 編輯器，左側「檔案」按 **`＋` → 指令碼**，命名為 `AppBridge`。
2. 將 [APP/gas-bridge/AppBridge.gs](gas-bridge/AppBridge.gs) 的全部內容貼入並儲存。
3. 在 `程式碼.gs` 把 `function doGet()` 改成 `function doGet(e)`，並在**第一行**加上：
   ```javascript
   if (e && e.parameter && e.parameter.appBridge) return handleAppBridge_(e);
   ```
4. 點右上角 **「部署 → 管理部署作業 → 編輯（鉛筆）→ 版本選『建立新版本』→ 部署」**。
5. 打開你的 APP → **「☰ 旅程書櫃」→ 貼上該 GAS 的 `/exec` 網址 →「測試連線」→「加入並開啟」**，即可完整顯示該趟旅程自己的風格與資料！

> 之後有新旅程，只要開新的 GAS 專案並附上這份 `AppBridge.gs`，就能完全自訂不同的 CSS、插畫甚至互動排版，手機上的 APP 完全不必更新。

---

## 本機預覽、測試與 Android APK 打包

```bash
# 本機預覽（http://127.0.0.1:4173）
node APP/serve.cjs

# 執行單元測試
node APP/tests/app.test.cjs

# 打包 Android APK（需本機具備 Android Studio / SDK）
cd APP
npm install
npx cap add android
npx cap sync android
npx cap open android   # 或 npm run android:apk
```
