<!-- ARCHIVE ONLY: superseded, NOT active instructions -->
# VOYAGE｜唯一固定接續入口（2026-11-16 建立）

> **目前階段：第一階段「全站版面設計與防退版規格」；尚未核准最終 UI，禁止直接覆蓋 V2 測試網站或正式站。**
>
> **每次新聊天室必須先讀本 Issue，然後查 GitHub 最新真實分支 HEAD、檔案、CI、部署與最新設計規格，不能只根據聊天摘要、單一舊 checkpoint 或 2026-11-14 的舊提交就動手。**
>
> 本 Issue 是跨聊天室固定「入口」；各階段實際已保存工程 commit SHA、檔案與最新下一步由本 Issue 和它連結的設計／工作文件共同紀錄。沒有 commit 的未儲存修改無法自動恢復，必須如實告知。

## 🧪 2026-11-27｜首頁國家大主視覺與切換錯誤整改：QA 分支，尚未更新公開站

**使用者任務**：本次只整改首頁：台／日不同的 Hero 大圖、上方天氣圖美化、韓國橋梁上下欄杆銜接、切換日本卻顯示曼谷等資料錯置。泰國小圖與首頁白色三欄 11 個快捷入口必須保留；其他交通、行李、費用等工具頁不准改。使用者先前要求未完成實機 QA 不要發布，因此此次先設計／實作於可追蹤測試分支，不影響原網址。

- **main 原封未動**：`eddbe9e707634babf510cd3e039c9a4fbae20d32`。QA branch：`qa/20261127-home-country-heros`，目前 HEAD `41f86f0b97f1eefbb03c799d4c443e08edfb7f93`，可 fast-forward 且 behind=0，與 main 比較只差六個檔案：
  1. `v2-review-20261112/voyage-home-world-v1.js`（新增）：完全獨立的泰國（Wat Arun／昭披耶河／長尾船）與日本（東京城市／櫻花／列車）SVG 大型 Hero，配現有旅行 startDate、days、name；首頁天氣小圖換成圓潤 SVG；天氣依 Open-Meteo 實時代碼、當地 is_day 及日出日落自動呈現雨／雪／夜；保留泰國已核准小圖示；國家／城市不一致時顯示警告，使用者確認並通過 Open-Meteo 官方 geocoder country_code 才改城市座標，不擅自改其他資料。
  2. `v2-review-20261112/index.html`：載入新首頁模組、使用獨立 localStorage active-id 鍵記住選取旅行（原旅行記錄鍵不改）；切換旅行先清除舊天氣與卡片等待，避免過期 API 結果混國；初次建旅程地理編碼國家必須符合所選國家，不能 fallback 任意搜尋結果；Open-Meteo 現有 current weather 增加 tripId 供視覺同步。
  3. `v2-review-20261112/voyage-home-approved-cards.js`：若國家與城市明顯不符，「下一個行程」不再顯示另一國的舊行程。
  4. `design-previews/VOYAGE-HERO-12.html`：不重新生成首爾底圖，撤掉曾與原圖全幅重疊的 `rail-copy`，僅在原畫兩個不連續接頭加有高低差的連接線段，保留火車動畫。**此橋修補尚未通過真實 Safari 截圖像素驗證，不能寫已完美修復**。
  5–6. `qa-previews/VOYAGE-THAI-HERO.svg` 及 `qa-previews/VOYAGE-JAPAN-HERO.svg`：由實際新首頁模組相同 SVG 函式匯出，以供視覺預覽；是 SVG，不是已投產 PNG 或用影像生成結果取代網站。
- **QA 已做**：全部 16 個 V7 inline JS 與四個涉及外部 JS 的靜態解析；新 Hero SVG 的 XML tag closure/結構（泰國 210 tags， 日本 150 tags）；純函式測試 TH／JP／明顯國家-城市矛盾、出發日期與倒數；模擬 DOM 實際執行新首頁模組，驗證「泰國 → 日本 → 日本資料錯置 → 韓國」各狀態與夜晚下雨；原首頁 11 白色快捷入口、原兩插畫卡片 WebP、原 Scene12 來源皆保留。GitHub compare ahead=10 behind=0，無工具程式改動。
- **未驗收／不可宣稱**：無法用目前工具開啟 QA branch 在 Safari / Chromium 的完整主頁 UI 取得真實畫面，也無法驗證 GitHub Pages 對 QA branch 的部署。SVG 預覽只檢查語法，不代表使用者已核准視覺；韓國橋接縫修補尤其須看實際 4 種天氣及列車通過效果。**公開 main 尚未改動，正式網址仍維持 2026-11-26 原版**。絕不可在後續回覆說這一輪新 Hero 已發布正式站。

## ✅ 2026-11-26｜依真實天氣自動切換 + 提醒勾選防跳 + Scene12 日期／欄杆修復（最新 main）

- **使用者明確要求**：正式首頁的首爾插畫必須依當地天氣與當地時間**自動**切換，不是由使用者手動切晴／雨／雪／夜。先自行 QA 再發布，禁止半修成品覆蓋原站。
- **提交／版本**：原 V7 main 從 `fc9d284db89bb18c5ba1c0ef72eaa15c6831f12d` **一次非強制 fast-forward** 至 `eddbe9e707634babf510cd3e039c9a4fbae20d32`，GitHub 回讀確認 HEAD 與四個 blob 都完全一致；歷史保留、無 force、無資料清除。測試分支 `qa/20261126-auto-weather-reminder-stability` 由原 main 建立，提前測試全數通過後才一次更新 main。網址維持 `https://6zny8sjvy7-spec.github.io/voyage-travel-app/v2-review-20261112/`。
- **天氣**：正式版 Scene12 iframe 改成 `?mode=auto&rev=20261126`，正式模式完全隱藏晴／雨／雪／夜人工切換鍵，並禁用其點擊；獨立設計預覽仍可手動測試。上層把既有 Open-Meteo `weather_code`、`is_day` 和當地日出日落時間送入 Scene12；晴天、雨天、雪天、夜晚、雨夜／雪夜均支援；無資料時保持中性無太陽天空，不冒充晴天；20 分鐘查詢天氣及每分鐘檢查當地日夜分界。iframe 主動請求最新天氣避免載入時不同步。
- **提醒勾選防跳**：卡片前三筆**固定以各國原規則順序**呈現，不再把未勾選排前面；勾選狀態仍獨立儲存在每趟旅行的 `countryReminderChecks`，不寫入行李清單。
- **Scene12 美術與日期**：刪除與底圖不一致的第二套 SVG 欄杆，改用**同一原圖像素裁切**疊在動態火車前景，晴／雨／雪／夜保留一致的橋欄杆位置；移除重複的外框 CSS；將背景烙印的 `2027/01/10－01/15` 示例日期小區域以 canvas 僅在天空範圍做局部填補，動態顯示**目前選取旅行的起始日、按該旅行天數計算的結束日、旅行名稱**，與倒數使用同一 `startDate`。未提供日期則顯示「旅行日期待設定」。保留原 Scene12 建築、彩色場景、動態火車飛機及原天氣顏色素材，不重新畫景物。
- **變更嚴格只有 4 個檔案**：`design-previews/VOYAGE-HERO-12.html`、`v2-review-20261112/voyage-home-art12.js`、`v2-review-20261112/index.html`、`v2-review-20261112/voyage-home-approved-cards.js`。**首頁白色 3 欄 11 個 Emoji 功能入口、兩張核准卡片與原儲存鍵不動**。
- **自審 QA**：GitHub 比較 commit `fc9d...eddbe9e` 僅上述 4 檔、fast-forward 7 commits，無其他檔案；新主檔 16 段內嵌 JS + 3 JS 檔語法解析通過；模擬真實 iframe message 6 個情境（晴、雨、雪、夜、雨夜、無來源）正確、正式版無人工點擊 handlers、獨立預覽仍有；日出日落交界測試正確；實際日期函式在 `2026/11/26`、`2027/01/10` 及日期缺失三種輸入結果符合期望；提醒勾選位置不跳動；另以**使用者上傳的場景截圖**裁切素材在本地 Chromium 執行同一段天空文字清理與動態標籤的**離線視覺近似 QA**，無 JS 錯誤、無日期重影、橋欄杆取同一底圖區域。這只是代理視覺測試，不代表完整正式 HTML 或手機 Safari 端到端驗收。
- **剩餘驗收界線**：GitHub main 已成功更新，但 Pages 是否完成部署及使用者 iPhone Safari 的實際顯示/操作仍沒有工具端直連可證；不能宣稱已於 Safari 實機完成。若有問題先依本 commit 逐一核對，不可擅自改動非相關區塊或回復到 4 欄粉彩版。


## ✅ 2026-11-26｜國家需求型旅行提醒已完成；未驗收視覺修圖不得提交

- **使用者要求**：「請不要提交尚未修復的東西；旅行提醒都改為依照國家需求提醒」。因此這次**只提交完整可分離的提醒邏輯**；白邊、圖片日期與倒數不一致、橋欄杆接縫均尚未提交修圖，不得說已修復。
- **已提交**：`fc9d284db89bb18c5ba1c0ef72eaa15c6831f12d`，唯一更動檔案 `v2-review-20261112/voyage-home-approved-cards.js`（blob `d5d55977427b7711b28d2d718f4524b81a42fbb9`）。
- **具體功能**：旅行小提醒不再讀取 `packing` 或行李清單；每趟旅行根據 `country/city` 分別載入韓國、日本、泰國、越南 5 項具體國家提醒，其他國家使用中性安全清單。首頁黃色卡顯示優先未完成的 3 項；點「旅行小提醒」標題可打開完整 5 項列表及政府官方查核連結。K-ETA 提示正確寫為「確認豁免／適用資格」，不假設全員需要申請；泰國 TDAC 提醒於抵達前 3 天內。
- **儲存與安全**：用既有 `VoyageUI.save()`，依照每趟旅行本身的 `countryReminderChecks[國家代碼][提醒項ID]` 紀錄使用者手動勾選，不修改 `packing`、`documents` 或原 `localStorage['voyage-v2-review-20261112']` 鍵。勾選只表示使用者自行確認，並非自動證件或出入境資格核驗。
- **已執行 QA**：原程式完整語法解析 + 原首頁 16 段 inline JS 通過；KR/JP/TH/VN/OTHER 分類及各 5 項規則、同一趟資料不同國家分離；GitHub 實際回讀確認程式載入、兩張原圖仍在、首頁白色三欄 11 入口、Scene12 原整合未動。
- **實機限制**：GitHub Pages 重新發布與 Safari 實際操作目前無法從工具端確認，請勿宣稱已實機驗收。**下一項修圖需先完成可視覺檢查的修補，再提交，不可把部分更新當成完成整輪修復。**


## 🔍 2026-11-26｜四張截圖 QA：天氣、0天倒數、雙外框、欄杆與提醒來源

- **圖一（現況）**：V7 首頁 `loadWeather()` 使用 Open-Meteo 現在天氣：`temperature_2m,weather_code,is_day`，通知 `voyage-weather`；Scene12 `voyage-home-art12.js` 根據來源 `city/code/isDay` 對應晴/雨/雪/夜（無有效資料中性 cloud），iframe 內「晴／雨／雪／夜」是人工預覽鍵，不是預報資料。首頁氣象顯示「目前」時間，不是 2027 年行程當日預報。實際 14.1 度與發布的首爾當日約 16 度高溫大致相符，但未以原 API 時間點逐筆獨立驗證。
- **天氣自動刷新已局部完成**：[commit `ded465c93bcf7b90f070117149a1c1795ffaa97c`](https://github.com/6zny8sjvy7-spec/voyage-travel-app/commit/ded465c93bcf7b90f070117149a1c1795ffaa97c)，只在原 V7 `index.html` 天氣啟動語句後加上「網站開啟且可見，每 20 分鐘到期自動抓 Open-Meteo、切回分頁超過 20 分鐘重新抓取」；原本開頁/切換旅行初次請求不變。**不是背景持續更新**，關閉網站不會自動查。修正後 16 段 inline JS 語法解析通過。其他功能、動畫圖片與本地旅行資料未動。
- **圖二：雙外框造成白縫**：Scene12 `#hero` CSS 自帶 2px 深色邊框，而 `#plate` 素材本身也畫有一圈邊框，中間露出米白條；畫面仍存在，**本輪沒有以未經驗證的裁切重新改圖**。需視覺驗收後精修僅保留單一完整邊框，不能裁掉樹木或天空。
- **圖二：倒數 0 與 2027/1/10 矛盾**：插畫底圖的 `2027/01/10-01/15` 是**烙印在 WebP 的示意文字**，而 `#days` 是動態 DOM，iframe 接收使用者選定旅行的 `startDate` 計算（`Math.max(0,...)`，過去旅程顯示 0）。需保護原圖風格的前提下讓圖片日期與同一旅行資料一致；不能單純把 0 假改成 45 天或顯示假日期。
- **圖三：橋欄杆接縫**：原 `#plate` 背景已含橋欄杆，而 Scene12 額外疊 `#rail` SVG（不同位置／比例）；使用者紅圈處有不連續和多層重疊。**仍未完成像素級修復**，不能僅透過語法 QA 宣稱完美；後續修時逐段與底圖對位，保留動態火車。
- **圖四：旅行小提醒來源已確認**：`voyage-home-approved-cards.js` 有 packing 時優先顯示當前旅行 `packing` 的前三項，依 `packing.checkedBy[people[0]]` 顯示勾選；完全沒有 packing 時，依國家給預設三項常見建議（韓國：護照效期、K-ETA 資格、T-money）。沒有真實證件效期/申請狀態偵測，不是根據航班文件或智能 AI 產生，也沒有獨立推播提醒。使用者勾選後才把項目寫到原 packing；如果 packing 只有 1 項，畫面只顯示該 1 項，其他預設提示不補足（現行 UX 限制，尚未修改）。按提醒標題進入行李清單。
- **分步原則**：本輪只有上述自動天氣更新的安全單點變更，其他 0 天、白邊、橋欄杆尚在調查／視覺 QA 階段；**不可宣稱已修好**。原 V7 同路徑、白色三欄 11 快捷入口、兩卡、交通、旅行紀錄與資料鍵全部保留。


## ✅ 2026-11-26｜第一步完成：原版「下一個行程／旅行小提醒」兩卡恢復至原 V7

- **操作範圍：只恢復本輪圖片中的兩張 Scene10 圖文卡**，遵守使用者「先一步一步修改」。本次**沒有**更改前一輪的天氣 Scene12／A→B 交通／首頁白色三欄 11 Emoji 功能；沒有建立另個網址、沒有清除旅行資料。
- **歷史來源**：採用原始 `design-previews/VOYAGE-SCENE-10-INTERACTIVE.html` 兩張卡片內的**精確原版 WebP 素材**（機場／韓屋），不是重新畫的新圖。原圖文卡先前在 11/17 preview-only，11/24 僅嵌入 Scene12，11/25 短暫新增後又被錯誤回退。
- **本次新增**：`v2-review-20261112/voyage-home-approved-cards.js`，commit `99d954593d6ce5e2832e15887ed6ce1e3e6ec658`。粉紅「下一個行程」、黃色「旅行小提醒」，位於現有首爾動畫與旅行快速入口之間；手機窄螢幕上下排列，較大螢幕並排；只在首爾旅行顯示原版首爾機場／韓屋插畫，其他國家保留功能但不冒用首爾藝術圖。
- **實際接線**：commit `bc35fceafe8defc5f6f9dd1f83d8394192c70d82`。唯一修改原 V7 `index.html` 的兩處：將既有 `save()` 暴露給 `VoyageUI`，以及於 `voyage-home-art12.js` 後載入新兩卡 JS。保持同一路徑／同一 storage key。
- **資料邏輯**：「下一個行程」優先顯示當前旅行儲存的未來航班／行程；名稱、出發日期、起飛時間取真正文件／行程資料。沒儲存航班就顯示「尚未新增航班」而非抄寫 Scene10 示範 09:20／桃園→首爾／2小時40分。「旅行小提醒」若有現存 packing，就顯示其已勾選／未勾選狀態；沒有清單時可以看到三筆未勾選的推薦提示，**不冒充已完成**。只有使用者明確勾選後才以原 `packing.checkedBy[member]` 格式儲存／必要時新增清單項。按卡片可直達行程／行李清單。
- **QA 已做**：GitHub 回讀新 JS + 主檔 blob SHA（`17852ff6da85ab4ee463bf23ab4cf762cf30786a` / `09bcd766d391af75381337aace143d71ea6ba90c`）；16 段原 inline script + 新卡片腳本語法通過；11 個白色快捷入口、3 欄防退版 CSS、原 Scene12 還在；測試用假資料驗證未來航班日期與時間有正確取值、無航班用旅行資料回退、過去航班不誤認下一個行程、三個待辦候選、checkbox 才儲存。**模擬測試不是已在 Safari 實機驗收**。
- **尚待核實**：GitHub Pages 公開部署成功及使用者裝置上的實際卡片高寬／原圖完整性。工具端無法連線公開網址，因此不可宣稱公開網站已顯示、不可把假測試資料當實際旅行資料。切勿為這兩卡重做首爾天氣、交通或 11 快捷入口。


## 🔎 2026-11-26｜首頁「下一個行程／旅行小提醒」兩張卡片消失原因：已反查，尚未復原

- **使用者本次提供核准截圖**：粉紅「下一個行程」圖文卡（上方紙飛機／桃園→首爾／日期、航班資訊），淡黃「旅行小提醒」卡（護照效期／K-ETA／T-money，韓屋插畫）。使用者要求先一步一步修，第一步先反查為何消失；**本次只調查，尚未更改任何 V7 站點程式**。
- **11/17 設計稿仍在**：`design-previews/VOYAGE-SCENE-08-INTERACTIVE.html` commit `c02e036d5e4428bdb958fd02d6e7ac011615c650` 與 `design-previews/VOYAGE-SCENE-10-INTERACTIVE.html` commit `03bdfdaa6c4efdd8aa4d10f778881e830e760cde` 均包含兩卡及原始插畫；提交明示 `preview-only`、不改 V7。此設計圖內桃園→首爾／K-ETA 勾選屬**示意資料**，不可當用戶真實旅程狀態。
- **11/24 正式整合只加入 Scene12 上方插畫**：commit `a2d63a3a01748b765eaa4ebeedf287ba1b9f0316` 對 `v2-review-20261112/index.html` 的實際 diff 僅新增 `<script src="./voyage-home-art12.js"></script>`。此 JS 注入首爾 iframe，**無兩卡**。查過 11/13、11/17、11/24 正式 V7 主檔，均未有 `下一個行程`／`旅行小提醒` 文案；原本只有「旅程小提醒」數據指標（不同元件）。
- **11/25 短暫加入然後撤除**：commit `aa7a73ce5c1a0d3753ec59b892ffd9367ed87ea3` 新增 `voyage-home-cards-v8.js`；commit `e66f2a3020c142afabb6b7746c37b6b8155c4941` 才掛到 V7。其後錯誤回退 commit `3be59c2aee934cb76e42345ddfb1a9c641d015b5` 把掛載取消、`5d3733655edbf52e80e8da85f4b7784b4c097596` 刪除卡片程式；再次 Scene12 還原時也沒有卡片，延續缺失。
- **原因**：原核准兩卡**首先是設計預覽沒有一併整合正式 V7**，11/25 嘗試補回的程式又被版本回退移除，並不是使用者要求「旅行工具去重」應刪除的首頁部分。
- **範圍保護與下一步**：修復時只以 Scene10 核准卡片原圖／排版恢復首頁**兩張**，位置於首爾 Scene12 首頁插畫之下、原「旅行快速入口」白色三欄 11 卡之前。不可偷換 V8 粉彩四欄快捷入口，不修改原 Scene12 動畫、交通、其他功能或本地旅程資料；示意航班日期和 K-ETA 勾選不得冒充真實資料。先在指定範圍實測後，再宣稱復原完成。
- **查核當下 HEAD**：`47e44cf683f430616ff43d3ce79ae6fac4381638`；本輪**沒有寫入任何首頁程式碼**。


## ✅ 2026-11-25｜十張截圖整改已提交：Scene12 天氣／A→B 交通／旅行工具去重（最新）

**來源與範圍**：使用者在本次對話提供圖 1–10 截圖及逐圖整改指令，明確授權整改原有 V7；不得刪除首頁白色三欄 11 個 Emoji 入口、原 Scene12 建築列車、原旅行紀錄或更換網址。本次僅修改 `design-previews/VOYAGE-HERO-12.html`、`v2-review-20261112/voyage-home-art12.js`、`v2-review-20261112/voyage-transit-v2.js`、`v2-review-20261112/voyage-transit-v5.js`、`v2-review-20261112/voyage-transit-ui-v5.js`、`v2-review-20261112/index.html`；根 `index.html` 未修改，不變更 `localStorage['voyage-v2-review-20261112']`。

**已提交可復原成果**：
1. 圖1–4（天氣）：`57082e4e05815e529b5bc87cbb623fc91ee249d9` 把同一原始畫的無太陽 WebP 背景（與 Scene12 原 sunny plate 原圖一致的 Hero14 已驗證來源）替換 Scene12 含太陽背景；晴天改用 SVG 圓形太陽，雨雪夜太陽隱藏，天空區底色補齊。 `f9420819988dba77a504278e3d250b67ffda52bd` 新增中性雲天與可信天氣訊號；`1c0a1a1c55cb32dcd1ede3c86a024b99bc027068` 在原 Scene12 iframe 整合器同步既有 Open-Meteo 的 `VoyageCurrentWeather`（晴／雨／雪／夜／多雲），沒有實際資料時不冒充晴天；仍可手動按四天氣鍵試看。**紅框天空/太陽精確視覺需實際 Safari 驗收，不能宣稱像素級完成**。
2. 圖5–9（交通）：`98fe25aad639029d5606b987a987fc28e4fce492` 補公交路線短號、來源 modes、精確韓文／中文站名對照（只對已核對對照，不編中文）；`5b323699bbc03e71ba00c43f5962fe813b81603b` 保留「弘大／弘大入口」舊查詢別名；`b106aecffcaa2c6bacc22ca5ccf852fc2eec9d0a` 切換車種會清除過期結果且只顯示來源有明確 BUS/RAIL 模式的班次；`c86edb9875c72ec441a08ccbce1679ac99a4f850` A→B 不再把混搭方案當純公車或純地鐵，先核實車號／方向／上下站／完整站數；`e67f6a5f7a4c4f33d660339ccbfdc1e18ccf3307` 把原先位於搜尋框上方的結果移到輸入表單正下方、到站班表及舊手動進度折疊到次要區，不刪原功能；`47e44cf683f430616ff43d3ce79ae6fac4381638` A→B 方向、上／下車、路線標籤補可信中／韓雙語。
3. 圖9–10（快捷入口）：`cb24726aa81c6f5c608805437fc526d3ab398b5d` 僅去掉「更多／旅行工具」與首頁重複的捷徑選單，保留「資料與備份」；**原首頁 11 白色三欄卡和功能處理頁全部保留不更動**。原本費用、翻譯、匯入、打包、購物、美食、協作等 `pages.*` 實作未刪。
4. **本輪最新 main HEAD**：`47e44cf683f430616ff43d3ce79ae6fac4381638`。原網址未改：`https://6zny8sjvy7-spec.github.io/voyage-travel-app/v2-review-20261112/`。

**已執行 QA（僅程式與模擬資料）**：回讀六個實際載入的檔案，16 個內嵌 JS 與 5 個其他 JS 語法解析皆過；核實白色 3 欄 11 功能、Scene12 載入、儲存鍵、More 無重複選單；用模擬公開路線驗證多個純 BUS／純 RAIL／混搭不混用、公交 7013B 號與完整站序能計站數、缺中途站數時顯示未核實；驗證 明洞／弘大入口／烏耳島／會賢 繁中及韓文別名；天氣同步情境 sun/rain/snow/cloud/night/unknown 均通過。**未取得完整公開站網或實機畫面，不能將虛擬 fixture 測試當成真實公車到站成功**。

**仍待實際驗收與資料缺口**：GitHub Pages 最新部署狀態（工具無法取得），iPhone Safari 真正開啟、雨雪夜/頂部顏色的像素品質、A→B 公車/地鐵台灣以外四國大量真實站點可用性及 API 覆蓋、資料配額。Transitous 為開放志工 best-effort 資料來源；不能憑空新增車號／方向／站數／即時倒數。遇到『聖水洞』此類地區名，來源未給出精確站點時仍會告知使用者改以核對過的完整車站名稱；尚未做到無來源情況下完整街區公車規劃。請在實機驗證前保留版本與上列提交，不得為處理此缺口擅自覆蓋已核准首頁。


## ✅ 2026-11-25｜使用者指定的首頁快捷入口白色三欄版已鎖定（最新）

- **唯一核准基準**：使用者本對話最後親自重傳的圖片（白色背景、3 欄×4 排、11 個白色大圓角卡片、彩色 Emoji 置中、名稱/說明置中，第四排只 2 張）。**不是**粉彩四欄線條圖示版。不要再弄反圖片順序或擅自重新設計。
- **既有程式狀態**：目前有效的 2026/11/24 Scene12 V7 `index.html` 原本已含 11 個正確的快捷入口與基本 3 欄白卡 CSS；因使用者端仍曾顯示粉彩四欄，為固定原網址樣式與觸發重新部署，只新增 1 段**只限首頁快捷入口**的同值強化 CSS，不改入口 JS、標籤、功能連結、旅行儲存鍵、動畫、Scene12、交通、翻譯、費用或任何其他檔案。
- **新提交**：[commit `72d8dbce1ddea73d38b923fe914d0c4e8b29df27`](https://github.com/6zny8sjvy7-spec/voyage-travel-app/commit/72d8dbce1ddea73d38b923fe914d0c4e8b29df27)，只改 `v2-review-20261112/index.html`，新增 `#voyage-approved-quick-entry-20261125` CSS。GitHub main HEAD 與提交一致，11 個入口、3 欄 CSS、Scene12 整合仍載入，16 個 inline JS 腳本語法靜態驗證通過。
- **保護限制**：網站仍固定 `https://6zny8sjvy7-spec.github.io/voyage-travel-app/v2-review-20261112/`；根網站不動、localStorage 未操作，嚴禁回到粉彩四欄改版或刪減 11 個入口。
- **尚未證實**：外部 GitHub Pages 部署/實際 Safari 畫面（GitHub 合併 status 未提供 Pages 成功資料）。不能宣稱已在使用者裝置驗收。若使用者仍看到四欄，先排查 Pages 最新部署與網頁快取，不再猜版本或自行擴大修改。


## ✅ 2026-11-25｜指定版本還原確認：固定 V7 網址恢復 11/24 Scene 12（目前實際工程基準）

- **直接依使用者要求復原**，不是新增版本或更換 URL。原固定網址：`https://6zny8sjvy7-spec.github.io/voyage-travel-app/v2-review-20261112/`。
- **正確歷史來源**：2026/11/24 Scene 12 V7 整合 commit `a2d63a3a01748b765eaa4ebeedf287ba1b9f0316`，非後來錯誤採用的 `09f642c`。使用者貼出的上個視窗交接提及建築變形、飛機殘影、倒數 53/47 重影、火車尺寸失真四項修補。
- **目前 main HEAD**：`5d8c80f81867f6bc581bf934a6f9e9762715e10b`。從 Scene12 歷史 commit 原樣取回 V7 `index.html`、`voyage-home-art12.js`、`voyage-transit-v2.js`、`voyage-transit-v5.js`、`voyage-transit-ui-v5.js`（原固定頁實際引用且後續被改過的全部 5 個檔案），`design-previews/VOYAGE-HERO-12.html` 未曾不同所以不需改。其餘該頁直接載入的本地 JS 檔歷史 blob 均與現版一致。沒有操作根目錄 `index.html`、沒有碰 `localStorage`、沒有手動清除任何旅行資料。
- **還原提交**：`903b5ad`（art12）、`603dfbd`（transit-v2）、`718302b`（transit-v5）、`21ab13e`（transit-ui-v5）、最後 `5d8c80f81867f6bc581bf934a6f9e9762715e10b`（index）。
- **核驗**：恢復後從 main 重新逐檔讀取並與 Scene12 當時的 blob SHA 比對，6/6 完全相符；原 V7 HTML 16 段 inline JS 靜態語法驗證通過。原主頁使用 `voyage-home-art12.js`，不是 Hero13/14；保留原鍵 `voyage-v2-review-20261112`。
- **限制**：公開 GitHub Pages 網址與 GitHub Actions 網頁在工具端未能直接讀取；**尚未證實此輪部署成功或真實 Safari 實機所見與 Scene12 一致**，不能把 GitHub 檔案一致稱為瀏覽器畫面已驗收。使用者未同意前，不可再修改網站 UI/功能，下一個聊天室先讀本紀錄並核對最新 HEAD。
- **優先權**：本段是最新恢復基準；下方 11/25 之前「已新增 V8」及「最新 e66f2」等段落均為歷史過程，**已撤回，不是目前有效版本**。


## ✅ 2026-11-25｜依「檢查行程版面」續作：首頁功能退版與重複入口整改（本次最新）

- **使用者最新明確更正**：先前要求是「首頁已有的旅行快速入口，不要在後面的旅行工具選單重複列出」，不是刪掉首頁功能；完整保留原首頁 11 個入口與相應資料／功能。此前只剩 3 個、遺失獨立翻譯分頁屬於工程退版。
- **原始需求恢復依據**：GitHub Issue #2 與舊 V7 原始碼，以及先前 Scene08/Scene10 設計預覽；個人脈絡可恢復部分 2026-11-16 當時文字指令。**使用者最後一次傳的 10 張圖片及逐張附文尚未全部直接取回**，不能宣稱完整十圖已驗收。
- **新 main HEAD（本次已核對）**：`e66f2a3020c142afabb6b7746c37b6b8155c4941`；原 V7 測試網址維持 `https://6zny8sjvy7-spec.github.io/voyage-travel-app/v2-review-20261112/`。
- **已提交 #1 功能入口回復**：[commit `d8fd889`](https://github.com/6zny8sjvy7-spec/voyage-travel-app/commit/d8fd889ed1fdb21ad86cd88ed64c85e3bdfb06d4)。只改 V7 `index.html`，恢復 11 個首頁快捷入口：我的行程、交通導航、費用與分帳、美食口袋名單、購物願望、行李清單、即時翻譯、機票住宿、多人協作、匯入行程、旅行紀錄。這些有明確功能路由且所需 `pages.*` 模組仍存在；不新增空按鈕。原三欄 emoji 大白框改成較小、可自適應的粉彩圖卡與線條向量圖示。首頁的「＋新旅行」雙入口保留一個可見。
- **已提交 #1 去重與六分頁**：旅行工具頁選單從與首頁重複的 8 個功能列改成資料設定／備份與還原；原 `pages.foods/packing/wishlist/translation/documents/history/import/collab` 實作一個都沒刪，首頁直達。底部分頁由 5 還原 6 個：首頁／行程／交通／翻譯／費用／更多，翻譯有獨立顯示路由，費用／匯率保留。
- **已提交 #2 首頁兩卡**：[commit `aa7a73c`](https://github.com/6zny8sjvy7-spec/voyage-travel-app/commit/aa7a73ce5c1a0d3753ec59b892ffd9367ed87ea3)。新檔 `v2-review-20261112/voyage-home-cards-v8.js` 使用原 Scene10 核准設計卡片的 WebP 機場與韓屋局部原素材，不另畫不同風格圖；恢復「下一個行程」與「旅行小提醒」。卡片讀取 V7 真旅行與行李資料，不使用示範航班時間或假勾選；僅在首爾顯示核准的韓屋圖，不把首爾畫面冒充其他國家。
- **已提交 #3 接線**：[commit `e66f2a3`](https://github.com/6zny8sjvy7-spec/voyage-travel-app/commit/e66f2a3020c142afabb6b7746c37b6b8155c4941)。V7 `index.html` 新增載入 `voyage-home-cards-v8.js?audit=20261125v8`，並將已存在的 `save()` 暴露於 `VoyageUI`，只有使用者在首頁主動勾選其打包清單時寫回原本旅行資料，不改資料格式。
- **程式靜態 QA**：重新讀檔驗證 main HEAD、實際 JS 載入、11 個功能路由／模組存在、6 個底部入口、More 去重、16 段 inline JS + 新卡片 JS 語法解析均通過；新的 V7 index blob `659e528c3047cc98c686e64165034f486b589f75`，新卡片 JS blob `8418df232e2cf17627a675b7750751e832bf988e`。最新版 GitHub commit status 沒有可證明部署／瀏覽器測試完成的回傳資料。
- **不變**：根 `index.html` 未改、原本 V7 `localStorage['voyage-v2-review-20261112']` 儲存鍵未改、舊正式根站 `voyage-v02` 未混用，不刪使用者行程；Hero14 圖層及交通/匯率/翻譯功能模組程式未移除。
- **尚未驗收／不得宣稱完成**：GitHub Pages 發布完成狀態、公開網站操作／實機 iPhone Safari（含可點 11 入口、打包勾選刷新保存、六分頁轉場）、不同國家首頁插畫、十張截圖逐張整改驗收、全四國真實交通路線、拍照翻譯 OCR、多人跨手機同步、所有初始需求。下一步依相同原工程逐項測試及修復，禁止以首頁修復替代全部大整改。

## ✅ 2026-11-25｜接續「檢查行程版面」｜首爾 Hero14 天氣真資料連動（本輪新增）
- **重新確認原工程**：GitHub main 原先最新 SHA `7e9a3935b89cee52f71e4a7a51ef40027b01b746`，實際 V7 `v2-review-20261112/index.html` 載入 `voyage-home-art13.js`；該檔使用原 `VOYAGE-HERO-14-WEATHER.html`，而 V7 本身已有 Open-Meteo 即時天氣資料 `window.VoyageCurrentWeather` 與 `voyage-weather` 事件。
- **核實缺口並修正**：Hero14 原本硬性預設 `choose('sun')`，首頁插畫不會依已取得的實際天氣切換。只修改 `v2-review-20261112/voyage-home-art13.js`：於 iframe 載入及 V7 天氣事件發生時，將經城市驗證的 WMO 天氣類型映射至既存晴／雨／雪／夜場景；陰天或未取得可靠天氣時使用無晴天宣稱的中性場景；仍保留使用者自行試玩四天氣按鈕。
- **保存提交**：[commit `09f642c4731cbaedaadbefa179a6fb94949a9a18`](https://github.com/6zny8sjvy7-spec/voyage-travel-app/commit/09f642c4731cbaedaadbefa179a6fb94949a9a18)；重新獨立讀取新的 blob SHA `f84700eaec9f4507863dadf522e2991973469907`，確認本次只有一個檔案變動，JavaScript 語法解析通過。沒有修改 main/index.html、V7 index、Hero14 插畫或任何 localStorage 讀寫。
- **限制與未完成**：GitHub connector 此次沒有回傳可證明新提交部署成功的 CI/Pages run，也沒有實體 iPhone Safari 端到端畫面驗收；**不能宣稱使用者已看到改變或雨雪夜視覺全通過**。四國獨立繪本場景、交通完整站網覆蓋、相片 OCR 翻譯、資料無損遷移等仍依既定清單待做。
- **下個明確接續點**：先核對新 commit 是否透過 Pages 部署，於原 V7 URL 實際核對首爾晴雨雪夜能跟隨可靠天氣資料（沒資料時不能誤顯示已驗證晴天），確認 Scene12 飛機/倒數/房屋/火車是否在 iPhone Safari 沒有殘影/變形；維持已批准小框內頁和旅程資料。再按既定順序延伸日本／泰國／越南各自首頁。
- **本輪未改**根目錄舊版 `index.html` 和原旅行資料鍵；正式根頁 `voyage-v02` 與 V7 `voyage-v2-review-20261112` 仍不得未遷移即合併。

## 🧭 2026-11-25 10:31（台灣）｜修改需求與 GitHub 進度核對（只存紀錄，不改網站）
- **最新 main HEAD**：`7e9a3935b89cee52f71e4a7a51ef40027b01b746`，commit time 2026-11-25 10:29 台灣；查核時網站程式依然存在，**修改紀錄並沒有全部消失**。本段是**查證與補記**，不是修改網頁。
- **2026-11-24 使用者直接要求修的首爾首頁四項**：飛機殘影、倒數 53/47 疊字、房子因背景合成歪斜，及自查發現的火車 sprite 160×106 變形（正確應約 160×24）。先前 Scene12 已實作並接進 V7（commit `a2d63a3a01748b765eaa4ebeedf287ba1b9f0316`）；**只有模擬瀏覽器 QA，沒有實體 Safari 確認這些視覺瑕疵全消**，不能稱使用者驗收通過。
- **2026-11-25 GitHub 已有的額外後續提交**：首頁天氣分場景與 sunny/rain/snow/night、改為 Hero14（commit `9865637a306d`）；避免首頁/工具入口重複（`7b96ac9790ad`）；跨國雙語站名、交通候選站與避免錯配、清除舊查詢、顯示班次時間採當地時區（`068e26a96d1c`、`d9606939600d`、`b9b7ffb6ac6a`、`7e9a3935b89c`）。**這些是 GitHub 程式提交已存在，不代表正式 iPhone Safari 端到端、四國完整交通資料或真實即時到站均完成**。
- **資料保護**：V7 使用 `localStorage['voyage-v2-review-20261112']`；根目錄舊版用 `localStorage['voyage-v02']`。主站使用不同鍵可能讓已建立旅程看似不見，但不能推論已被刪。V7 `index.html` 仍有「清空本頁測試資料」手動按鈕（確認後才刪），**尚無證據顯示最近 Hero13/14 JS 有清除或寫入旅程資料**；無法直接存取使用者 Safari 的本地儲存內容。
- **不能遺漏的既定約束**：不能覆蓋舊旅程、不得改動已核准視覺元素，需在原有 V7 上持續整合。首爾視覺真機 OK 後才逐國做日本／泰國／越南專屬插畫與四天氣；最終仍須驗收交通 A→B 方向/站數/完整車站/繁中＋當地語言、翻譯/拍照翻譯、匯率與既存旅行工具；不要將 demo 冒充真資料服務。
- **核查缺口**：若使用者指稱「剛剛打了但聊天截斷、未出現在 GitHub／本次可見對話」的其它具體指令，目前不能聲稱已恢復或實作。不得猜測、不得回覆「全部完成」。
- **本輪只更新此 Issue 的交接狀態**；沒有更動 GitHub 網站檔案或資料。

## ✅ 固定入口實測與第一階段最新檔案（2026-11-16）
- **接續工作斷點（每次新聊天室先讀）**：[docs/VOYAGE-WORK-STATE.md](https://github.com/6zny8sjvy7-spec/voyage-travel-app/blob/design/voyage-ui-v1-20261116/docs/VOYAGE-WORK-STATE.md)
- **第一階段設計規格**：[docs/VOYAGE-UI-V1-DESIGN.md](https://github.com/6zny8sjvy7-spec/voyage-travel-app/blob/design/voyage-ui-v1-20261116/docs/VOYAGE-UI-V1-DESIGN.md)
- **第一份純版面原型**：[design-previews/VOYAGE-VISUAL-01.html](https://github.com/6zny8sjvy7-spec/voyage-travel-app/blob/design/voyage-ui-v1-20261116/design-previews/VOYAGE-VISUAL-01.html)
- 原型已提交 GitHub commit `8a0838b7cf8f9c696f18cae412a226e9a208ebb7`；工作斷點更新 commit `64e9dedeea2c54412be2b0799d47fac7282e5035`。所有檔案已經獨立讀取核驗；新視窗必須再次讀 GitHub **最新** 內容，不能永遠固定使用這裡的舊 SHA。
- 本輪只建立設計原型與交接文件：**未修改原 V2 測試站與正式首頁、未部署 UI**。下一步先讓使用者確認視覺，不可自行進入全站程式移植。


## ✅ 可直接操作的視覺預覽（2026-11-16）
- **設計預覽實際網址**：https://6zny8sjvy7-spec.github.io/voyage-travel-app/design-previews/VOYAGE-VISUAL-01.html
- 為使使用者在 Safari 直接瀏覽，僅將獨立原型 `design-previews/VOYAGE-VISUAL-01.html` 加入 main，commit `b7374c4b49bbe317f6488a33435c2e81848e6163`；**原 V2 測試檔與正式首頁均未變更**。
- 這是沒有接上 VOYAGE 真資料的原型，所有交通、翻譯、天氣、旅行數字為示意；其可操作的分頁、日/週切換只驗證設計動線。
- 發布狀態應查 `pages build and deployment` run `43875612360`，已確認 GitHub Pages run `43875612360` completed / success；尚未以實體 iPhone Safari 互動驗收。

## ✅ 第二版視覺整改預覽（2026-11-16；最新）
- ※ 最新交通示意方向更正：韓國首爾 4 號線以舍堂／烏耳島方向呈現、泰國 BTS Siam→Asok 以 Kheha 方向呈現；main 預覽 commit `dc6956def43a3a6e84e6d87449545c6734c1f287`；Pages run `43887403174` 需查完成狀態。
- 使用者判定 V1 卡片排版方向可取，但不夠可愛、四國缺動畫、日期飛機缺失、交通站名不隨國家切換、站數無法展開。**V1 未核准**。
- 新 V2 預覽：https://6zny8sjvy7-spec.github.io/voyage-travel-app/design-previews/VOYAGE-VISUAL-02.html
- V2 HTML：`design-previews/VOYAGE-VISUAL-02.html`；JS：`design-previews/voyage-v2-interactions.js`。main 預覽專用 commit `5a80698320893e4f2d0b53440718f27d2eea295a`，設計工作文件 `docs/VOYAGE-WORK-STATE.md` commit `fccdbafe4641ecb06c3cae50c8cb9a977ae8386a`。
- 四國獨立 SVG 動畫場景、晴雨雪夜示意、日期上方飛機跳動、四國當地語言站名/繁中/方向/搭乘站數、完整停靠站展開互動；保留六分頁與小框架。**原產品 V7 未改、V2 測試頁未覆蓋、使用者資料未操作**。
- V2 預覽 JS 語法與 DOM id 靜態檢查通過；GitHub Pages run `43887049103`，以**最新結論**為準。**尚待實體 Safari 視覺審查，不能宣稱新版 APP 已完成**。
- 下一步：請使用者直接打開上述 V2 預覽並回饋視覺與操作，再定稿其餘版面；確認後才開下一工程整合分支。

## ❌ 2026-11-16 使用者實機 V2 視覺驗收：首頁不通過（最新優先）
- 使用者提供 4 張四國首頁 iPhone Safari 實拍（曼谷、首爾、東京、胡志明市）、1 張交通全站展開截圖，和兩段影片：前段是本專案日期跳動互動，**最後一段是別人製作的旅遊網頁參考影片**。兩段均已實際逐格檢視。
- **使用者否決 V2 首頁**，評語為「越改越醜」、「天氣中的機車／拉麵很荒謬」、「飛機動畫很粗糙」、「與最早提供的參考差很多」。**V2 不可作正式版首頁實作依據、不可宣稱核准**。
- **明確肯定並需保留**：原 V2 的全站極簡分框思路、交通卡視覺（中文＋當地站名、路線方向與站數）、展開完整車站、其他內頁方向；除首頁之外不可因重做首屏把其他優點倒退。
- 診斷：目前 Hero 是大片簡單幾何圖形、缺乏統一且有細節的場景語言；Emoji 機車、拉麵、椰子等懸空裝飾破壞場景；各國換皮不像真正城市情境；動畫僅位移的 SVG/emoji，與參考完整構圖/列車實際行進/天氣自然融入有大差距。天氣按鈕仍是手動示範，**不是即時天氣連接**。
- 參考影片應**吸收設計原則，不得複製**：繪圖風格一致、有適當細節的城市封面與列車/飛機、天氣在整個場景中呈現、倒數與旅行資訊留白清楚、卡片框架完整與閱讀順序自然。參考作品的色票、具體線條、動畫、構圖不得直接照搬。
- 下一步僅重設首頁 Hero 視覺：**先提交單一城市的完整原創場景品質樣稿供使用者看圖核准**，不要再次先一次性做四國低品質圖或發布尚未核准 V3；品質與方向獲確認後，才延伸四國一致藝術風格、場景天氣/時間動畫與正式網頁互動。設計獲確認前不改原 V7 App。
- 後續 Hero 需求：不要懸浮餐飲/機車 Emoji、不要簡單幾何建築充數、不要以粗糙位移 Emoji 充當飛機動畫；保留動態天氣、日期倒數、各國辨識，但必須讓它們是同一個世界觀與合理的場景元素；手機首頁避免大圖過高使實用工具被推得太遠。
- **維持 GitHub 固定原測試網址和正式根頁不變**；不可擅自移植否決的 Hero。

## 🧩 2026-11-16 首爾 Hero V3 美術樣稿（當前最新進度）
- 依使用者要求「每一步完成交代進度／後續任務」，已進入**第一關視覺整改：先製作並審核首爾首頁真正的原創美術，而非 Emoji 拼貼**。
- **最新完整可接續工作檔**：[docs/VOYAGE-WORK-STATE.md](https://github.com/6zny8sjvy7-spec/voyage-travel-app/blob/design/voyage-ui-v1-20261116/docs/VOYAGE-WORK-STATE.md)
- **Hero V3 詳細成果和資產檔 ID**：[docs/VOYAGE-HERO-V3-ART-DIRECTION.md](https://github.com/6zny8sjvy7-spec/voyage-travel-app/blob/design/voyage-ui-v1-20261116/docs/VOYAGE-HERO-V3-ART-DIRECTION.md)
- 原創畫面和離線 HTML 預覽均保存在使用者 Library 路徑 `/VOYAGE/DesignReview/`，含原始 PNG、WebP、390px 手機 screenshot、自含圖檔 HTML；上述設計檔有**確切** `libfile_...` ID，跨聊天可用 Files 查 Library，不可猜測。
- 390px Chromium 已渲染成功；**只是首爾日間靜態插畫＋手機版面，沒有實時天氣、分層動畫或真實 APP 的使用功能**；使用者尚未核准美術風格。
- V2 交通等已認可內頁保留；原正式首頁、固定 V2 測試 URL、舊資料存取方式**未更動**。
- **接下來**：先讓使用者驗收首爾 V3 美術方向。確認 OK 後，才建分層動畫／天氣情境與四國美術延伸，最後才進真實 App 的全功能整合。**不得從 V1/V2 被否決的首頁開始**。

## ✅ 2026-11-16 首爾 Hero V3 已建立可直接觀看的網頁（**當前第一關**）
- **獨立手機首頁視覺預覽**：https://6zny8sjvy7-spec.github.io/voyage-travel-app/design-previews/VOYAGE-SEOUL-HERO-03.html
- 與先前 V1/V2 不同：採**原創高品質城市插畫**，不是幾何 SVG/emoji；插畫、旅行名稱、倒數與卡片分層呈現，保留六分頁視覺結構。
- 設計分支預覽 commit `49a295054de2617d144942efa19c01c4c071eb1c`，main 只新增純設計頁 `design-previews/VOYAGE-SEOUL-HERO-03.html` commit `6ee0821c945ba10298e8a1a5b888872e5a4622d0`，原 V7 測試 `v2-review-20261112/` 與正式 `index.html` 未動。
- 此頁是**靜態日間美術樣稿**，尚未完成天氣 API、雨夜動畫或四國延伸，不是正式產品。Pages run `43902442124` 已確認 GitHub Pages build/deploy completed/success；iPhone Safari 實機 QA 尚未通過。
- 截圖、原始 PNG、WebP、HTML 已保存到 Library `/VOYAGE/DesignReview/`，確切 ID 見 [Hero V3 斷點規格](https://github.com/6zny8sjvy7-spec/voyage-travel-app/blob/design/voyage-ui-v1-20261116/docs/VOYAGE-HERO-V3-ART-DIRECTION.md)。
- **待使用者視覺確認**：若對美術風格有修正，先改首爾；核准後才開始分層動畫與四國一致設計。進入第二關整合之前必須先完成全站視覺核准。

## ✅ 2026-11-17 首爾 Hero V3 可操作版（當前最新！）
- 使用者指出上一輪 V3 **只有靜態圖，任何地方都不能按**。已承認並修復原型交付方式。
- **可直接開啟的新互動預覽**：https://6zny8sjvy7-spec.github.io/voyage-travel-app/design-previews/VOYAGE-VISUAL-03-INTERACTIVE.html
- 這是全站六分頁**設計操作稿**：保留已畫好的高品質首爾日間城市主視覺，晴雨雪夜「視覺切換試玩」、首頁快捷入口、單日/週總覽、日期飛機 SVG 動效、交通切國家站名及完整中間站展開。不得把示意當真實交通/翻譯資料。
- 其他國家首圖仍待美術審核，不會用之前否決的 V2 幾何圖或把首爾圖冒充四國。原有 V2 交通卡保留。
- 設計分支 HTML commit `50c4977031146de4583220d175e627db7de2332d`、JS commit `2fc1f89fc283ed77875f4a46d432b39e14c52d78`；main 僅**新增預覽專用檔案** HTML commit `9598b00bff1a17404ce0782264257b4421e6e7f4`、JS commit `b4db8e6d4a3a93786f95328bcd4715e775fe9ab6`。
- GitHub Pages run `43997736149`，已核實 completed/success。靜態驗證 JS parse OK，29 個 ID 全存在；實機 Safari 仍待使用者驗收。
- 正式根頁與原 V7 測試頁的 blob SHA 未變，沒有將 V3 設計稿覆蓋產品。**先確認視覺才進下一階段整合，嚴禁直接宣稱功能完成**。
- **最新恢復狀態**：[VOYAGE-WORK-STATE.md](https://github.com/6zny8sjvy7-spec/voyage-travel-app/blob/design/voyage-ui-v1-20261116/docs/VOYAGE-WORK-STATE.md)。
- **下一步**：請使用者實際在 iPhone Safari 按天氣、六分頁、日期/週總覽、交通展開，並評估這版藝術風格。依回饋修設計，不改原 V7。

## ❌ 2026-11-17 兩張新生成概念圖被使用者明確否決（最新）
- 使用者看到兩張另外生成的概念圖（首爾手機首頁、桌面行程）後明確說：「都不是我想要的 ....」兩張圖 **均不核准、不得作為後續 V7 正式開發基準**。
- 失敗原因：手機圖太花、過度櫻花/海報化、英文資訊過多；桌面圖加入貓咪、花瓣、插畫裝飾，偏離使用者已接受的輕盈乾淨的小框卡片結構；靜態概念圖不等於真正可點擊、自然的天氣與城市動畫。
- **使用者已認可的部分保持不動**：內頁模組化小框卡、行程/交通（方向、雙語站名及展開沿途站名）版面方向；目前核心重做範圍為首頁城市動畫美術與日期上方隨國家變化的小圖示，不要擅自連其他內頁都重做。
- 請勿把「可愛」解釋為更多 Emoji、漂浮貼紙、櫻花、貓咪或更飽和的粉彩。不得再用未實作的靜態設計圖宣稱 APP 已完成。
- 目前**第一關全站視覺未獲核准**；不做正式 V7 產品覆蓋、資料遷移或整合開發。下一步須重新回看使用者最初的影片/參考和實際頁面需求，先建立精準的視覺差距和互動需求，再向使用者展示實際可操作、範圍受控的首頁原型供驗收。
- 本筆僅更新接續需求記錄，不修改任何程式或頁面。

## 📼 2026-11-17 原始參考素材重新檢視 — 不再憑摘要猜設計（最新）
- 已從 conversation/files 清單真實定位並重新以影片影格檢視：
  - **使用者自己的原型錄影** `ScreenRecording_11-16-2026 23-02-49_1.mp4`（約 5.17 秒；512×1108）。重點是點不同日期時其上的小飛機標記跳移，日期卡/單日時間軸切換，但當時仍是被否決的粗糙小圖示。
  - **使用者提供的外部旅行網頁參考錄影** `ScreenRecording_11-16-2026 23-06-07_1.mp4`（約 11.11 秒；512×1108），為 Threads 貼文裡的九州家庭遊旅行網頁**縱向瀏覽示範**：看得到有粗黑圓潤輪廓線的平塗城市插畫，雨天、雲、飛機、高架列車、城市建物呈現在同一情境，接著旅行倒數、航班、待辦、第一天安排、今日天氣、路段、等比例時間軸、小提醒、附近查詢與住宿。**影片中可確認倒數秒數更新及畫面捲動，不能僅憑此斷言雨滴/列車/飛機確實逐幀自動運動**；自然動畫是使用者額外明確要求，之後需實際製作並驗收。
- 使用者最早提供的「Claude 指令」截圖描述**日系繪本風、和紙白/暖白底、柔和色彩、粗輪廓、大圓角、平塗、可愛簡約、SVG 自製插圖**；**不得照搬參考作品**，但需抓住統一的筆觸、構圖與色彩邏輯。
- 原作品的「可愛」不是加 Emoji 貼紙；**場景要自然統一、動畫要真的作用在城市/天氣/交通物件，功能卡片清楚且同一系統語言**。
- 舊版本一再偏離：V1 幾何假建築與換色；V2 漂浮 emoji/廉價位移；V3 過度寫實、圖像與 UI 分割、雨雪用 CSS 斜線與白點，仍沒有參考作品的平塗繪本感。
- **正確保留**：使用者已接受新版交通站名展開卡、繁中+當地官方站名、六分頁/行程時間軸/小框分區等方向，不得因此重做已認可內頁。
- 本次只重讀/比對參考原始影片和圖文；**沒有修改產品或發布設計**。下一步先以原始參考提取「畫風/場景/互動/資訊階層」可驗收的美術設計規格，再製作**實際可點擊的單一首爾首頁**，並與原畫和手機呈現對照；不得直接再生成另一張海報。

## ✅ 2026-11-17 首爾 Flat04 **平塗繪本可操作首頁**（目前最新，必須先讀）
- **核准美術參考**：使用者已明確說「可以！超級可愛」的 `雨中首爾旅行首頁_ui.png`，已存 Library `/VOYAGE/DesignReview/APPROVED-20261117-Seoul-flat-reference.png`（確切 ID `libfile_0136e14631cc819197ca3db158195ff8`）。任何下版不得重新亂猜風格。
- **可點擊驗收網站**：https://6zny8sjvy7-spec.github.io/voyage-travel-app/design-previews/VOYAGE-FLAT-04-INTERACTIVE.html
- 已實際做出：無字的首爾繪本場景、獨立 SVG 動態列車／飛機、Canvas 雨雪、晴/雨/雪/夜手動天氣鍵、出發日期設定與目的地當地時區倒數、小框卡及可勾待辦、六大分頁、單日/週總覽日期切換、代表性建築小圖示跳動、四國交通站序展開。所有真實交通/翻譯/匯率/天氣 API 尚未接上，不能冒充正式功能。只有首爾場景完成；其他三國明示尚未製作。
- 圖像風格由**核准參考另外製作無字分層背景**，不是百分百複製，**網頁實際畫風仍待使用者驗收**。
- GitHub design 分支 commit `3215b387f7309583ca1954f641ec6555a6809a74`；main 只新增預覽檔 commit `f724dc653da262d0e94bfa9eb77daf1fe27af4be`。已確認 Pages run `44012232296` completed/success。**原產品 V7 測試頁與根首頁原封不動**。
- Chromium 390px/360px/1440px 實測 69 checks pass/0 failed/0 JS error；**沒有實體 iPhone Safari 驗收**，本機 `set_content` 測試不代表跨頁 localStorage 持久化已過關。
- 新版詳細唯一規格：[docs/VOYAGE-FLAT-04-20261117.md](https://github.com/6zny8sjvy7-spec/voyage-travel-app/blob/design/voyage-ui-v1-20261116/docs/VOYAGE-FLAT-04-20261117.md)；**最新完整工作斷點**：[docs/VOYAGE-WORK-STATE.md](https://github.com/6zny8sjvy7-spec/voyage-travel-app/blob/design/voyage-ui-v1-20261116/docs/VOYAGE-WORK-STATE.md)。
- **下一步**：使用者直接點開 Flat04 於 Safari 驗收**平塗風格、真互動與動態**；依回饋修首爾畫面和天氣效果，然後再擴其他國家。**第一關全站視覺仍未過**，不得直接跳到全站 V7 功能整合。

## ❌ 2026-11-17 Flat04 使用者驗收明確不通過：美術偏離核准模板、飛機方向有問題（最新）
- 使用者指出：「你做出來的東西跟你的模板差超多，飛機還是倒著飛的」。**這是使用者的最終驗收意見，Flat04 整體首頁必須標記為未通過；此前 69 項 DOM/操作測試不代表畫風符合批准參考**。
- 人工核對核准原圖 `雨中首爾旅行首頁_ui.png` 與 Flat04 手機截圖：
  - 核准：偏日系平塗繪本、**深藍粗描邊**、圓潤可愛的雨中城市、平面列車/飛機在同一幅場景、夜燈與水面反光。
  - Flat04：後來另外生成的城市底圖較接近**細節繁複的動漫風明亮街景**，不是核准的平塗美術；背景雨線疊加不能代替原圖完整的雨天氛圍；列車/飛機的素材與場景也不一致。**不是改一點顏色就能解決**。
  - 特別是畫面構圖、筆觸與交通物件比例、主視覺 UI 資訊的融合偏離原圖，不得稱已匹配模板。
- **已做的局部技術修正**（僅保存設計分支、未發布主站）：重畫明確朝右上飛行的 SVG 機頭，修正 `planeTravel` 從左往右且向上爬升；GitHub design branch commit **`18321f3a7aa5d4ed56bd18d99782caed813900e8`**，修改 `design-previews/VOYAGE-FLAT-04-INTERACTIVE.html`。簡化瀏覽器 390×340 動畫單元測試：0/2.8/5.6/8.4/11.2/13.8 秒，位置 x 由約 126 持續增加至 429，y 由約 89 降至 5；此測試**只證明方向幾何及動畫移動，不表示原產品品質或 Safari 真機驗收通過**。
- **已發布的 Flat04 公開頁仍是舊被否決版本**，不能向使用者再聲稱已修好整體畫風；**禁止把它搬進 V7**。原 `v2-review-20261112/index.html` 與 `index.html` 仍未修改。
- 下一步必須從用戶已核准的那一張**原始圖像本身**進行場景分層設計（同一套深色描邊/平塗筆觸、橋樑、列車、飛機、首爾塔、雨天街景），先做到視覺忠實度，再接自然動畫及可點擊的 UI；避免用新的寫實/細節動漫風背景替代。
- **當前里程碑：第一關仍未完成。** 內頁原已肯定的小框、雙語站名、站數展開、單日週總覽保持；未授權不得進下一整合開發分支。

## 🧭 2026-11-17 Fidelity05：真正用已核准原圖製作的網頁（目前最新）
- **直接操作預覽**：https://6zny8sjvy7-spec.github.io/voyage-travel-app/design-previews/VOYAGE-FIDELITY-05.html
- **和前次失敗的真正差別**：首頁城市主視覺直接裁切自使用者已核准的 `雨中首爾旅行首頁_ui.png`，不是另外生成不同畫風的城市圖。WebP 相對原 PNG 的 RGB 平均像素差 2.02/255；僅衡量圖像壓縮，**不代表網站整體合格**。
- 確實完成六分頁、日期首爾時區倒數、原畫視覺、雨景 Canvas 細微動畫、晴雪夜手動試玩、首頁可點卡、日期圖案跳動、行程單日/週總覽與可展開交通雙語站序。
- **非常重要：飛機和列車仍是原畫中靜態元素，尚未完成分層移動，不能宣稱「動畫全部完成」。** 其他天氣只是試玩色層，真實天氣與四國精緻場景亦未完成。之前試圖抹除原畫的飛機、列車造成明顯殘影，這輪沒有把失敗修補塞進網站。
- QA：Chromium 390×844、360×780、1440×900 **51/51 通過、0 JS 錯誤**；實機 iPhone Safari 及美術認可**尚未進行**。
- 設計分支 commit `189898434adac06a290bb7891c9aa89838c00e2b`；main **只新增獨立預覽檔** commit `666c157dfbd9b45a9e841b4f430d02e7d7093d8f`。原 V7 測試頁與正式根頁原檔 blob 沒變，旅行資料沒操作；GitHub Pages run `44030067183` 已查 completed/success；實體 Safari QA 及跨刷新 localStorage 持久化尚待驗證。
- **詳盡永久工件及下一步**：[docs/VOYAGE-FIDELITY-05-STATUS.md](https://github.com/6zny8sjvy7-spec/voyage-travel-app/blob/design/voyage-ui-v1-20261116/docs/VOYAGE-FIDELITY-05-STATUS.md)
- **最新工作斷點**：[docs/VOYAGE-WORK-STATE.md](https://github.com/6zny8sjvy7-spec/voyage-travel-app/blob/design/voyage-ui-v1-20261116/docs/VOYAGE-WORK-STATE.md)
- **下一步先由使用者驗收**忠實還原效果，再完成同筆觸飛機/列車無殘影分層動畫以及獨立天氣插畫，不得擅自合入 V7。

## ✅ 2026-11-17 Scene06 四天氣／獨立飛機列車／卡片 SVG **最新設計整改**
- **新互動預覽（已部署成功）**：https://6zny8sjvy7-spec.github.io/voyage-travel-app/design-previews/VOYAGE-SCENE-06-INTERACTIVE.html
- 使用者截圖明確否定 Fidelity05：晴雪夜仍下雨、圖內飛機與列車完全靜止、提醒卡像圖片剪貼；**已肯定版面卡片結構，禁止重做已接受的其它內頁**。
- 本次從核准的**粗深藍描邊平塗風**另作無雨無交通的乾淨 Seoul 場景底稿，再以**獨立原創 SVG 飛機和列車沿正確方向移動**；晴天/雨天/雪天/夜晚各自有陽光、Canvas 雨滴/漣漪、獨立雪花/積雪、月亮/星光；首頁卡片插畫全部換為完整 SVG，不再剪貼原圖。
- **注意：乾淨城市底圖是按核准原圖風格重新生成，不是原圖逐像素還原**。僅經 Chromium 自動與截圖 QA，尚待使用者確認畫風可愛程度和實際 iPhone Safari 效果。
- QA：390×844、360×780、1440×900，**60/60 pass，0 JS errors**；晴與夜 canvas 粒子為 0，雪雨才有不同粒子；飛機、列車在連續4個採樣時間點逐漸向右移動。**沒有 iPhone Safari WebKit 實機測試**。
- 設計分支 HTML commit `3c9cf7b4341c01e2f8b331872ca3c31d4748f768`，main **僅新增獨立預覽頁** commit `e9aaf8763288f31981c1b17059a3d1bbb65d83f6`；**GitHub Pages run `44033450533` confirmed completed / success**。
- 原 V7 測試頁 blob `0027652b222854d9bc78d4f21940b2196e1cce20`、根 `index.html` blob `acefa83e8eddfb950e22f0d6766fc626ad5da9d7` 未變。原有旅程資料 localStorage 未觸碰；原型獨立 key `voyage-scene06-visual-review-only`。
- 新版完整可恢復 QA／畫面／檔案 ID：[docs/VOYAGE-SCENE-06-20261117.md](https://github.com/6zny8sjvy7-spec/voyage-travel-app/blob/design/voyage-ui-v1-20261116/docs/VOYAGE-SCENE-06-20261117.md)；**工作斷點**：[docs/VOYAGE-WORK-STATE.md](https://github.com/6zny8sjvy7-spec/voyage-travel-app/blob/design/voyage-ui-v1-20261116/docs/VOYAGE-WORK-STATE.md)。
- **進度：第一關「全站視覺」仍待使用者核准**；下一步由使用者真實 iPhone Safari 打開 Scene06，驗收四天氣、列車/飛機、首屏卡片。若 OK 再做其他三國各自的完整天氣場景，逐頁視覺確認後才進真 V7 整合。**尚未連接即時天氣、真實交通、翻譯與費用，不能宣稱完成正式服務**。

## ✅ 2026-11-17 Scene07｜使用者指定飛機＋左右兩張卡插畫整改（最新）
- **使用者明確要求只修改**：會動飛機造型、左邊「下一個行程」底部機場飛機小畫、右邊「旅行小提醒」底部韓屋小畫。**不要動其他部分**，這三項先驗收 OK，然後才做日本、泰國、越南三國首頁。
- **最新 Scene07 可操作測試網址**：https://6zny8sjvy7-spec.github.io/voyage-travel-app/design-previews/VOYAGE-SCENE-07-INTERACTIVE.html
- **真正完成**：把會飛的主場景飛機改成圓潤奶油白機身、粉紅短翼、深藍粗描邊；左卡用完整 SVG「機場塔台＋航廈＋同款飛機＋草地」作底部情境；右卡用完整 SVG「韓屋屋簷＋牆面門窗＋綠地植物」作底部情境。兩張卡只加高 14px 讓繪圖正常顯示。其它 Scene06 功能/原始資料並未修改。
- 原本 Scene06 **保持不變**；原 V7 測試 `v2-review-20261112/index.html`、正式 `index.html` 亦未改。GitHub main **只新增獨立 Scene07 預覽檔** commit `eb9b2f386500c95f43c7f5b82e954b5a72d8c6d2`，設計分支 commit `51c3df25fec0e899ec185904a7069fa2ad72660f`。
- 已確認 GitHub Pages `44042830975` completed/success；Chromium 390/360/1440 **65/65 測試通過，0 JS pageerror**（包含卡片插圖有顯示、飛機持續向右飛、天氣/六分頁/行程/交通無退化）。**實體 iPhone Safari 美術驗收尚待使用者**。
- 詳細逐步規格與檔案 ID：[docs/VOYAGE-SCENE-07-20261117.md](https://github.com/6zny8sjvy7-spec/voyage-travel-app/blob/design/voyage-ui-v1-20261116/docs/VOYAGE-SCENE-07-20261117.md)；總進度：[docs/VOYAGE-WORK-STATE.md](https://github.com/6zny8sjvy7-spec/voyage-travel-app/blob/design/voyage-ui-v1-20261116/docs/VOYAGE-WORK-STATE.md)。
- **下一步**：使用者開啟 Scene07 專注驗收 3 個指定改動；若認可，再做其它三個國家的專屬城市插畫、天氣與日期元素，之後才做全站 V7 功能整合。**不得說第一關已全部完成**。

## ✅ 2026-11-17 Scene08｜使用者新提供的4張圖：細長飛機＋原始雙卡模板（最新）
- 使用者指名：「會動飛機用圖1細長側視白色機身/粉翼，圖2短胖飛機不要；圖3兩張卡請回歸圖4一開始自己的模板。」**只許動這3處**，首爾確認 OK 才做另外三國。
- **新可操作網頁**：https://6zny8sjvy7-spec.github.io/voyage-travel-app/design-previews/VOYAGE-SCENE-08-INTERACTIVE.html
- ✅ 飛行中的飛機依圖1重新繪製：側視圓頭細長奶油白機身、珊瑚粉機翼、深灰描邊、五個小窗、淺白尾線，機頭朝右上；保留原 Scene07 飛行方向、動畫時長。
- ✅ 左卡回歸使用者圖4「下一個行程」：左側 01/10（日）日期欄、右側 桃園→首爾/09:20 起飛和示意飛行時間，卡片底部完整機場建築/塔台/草地/水平飛機原創 SVG。
- ✅ 右卡回歸圖4「旅行小提醒」：真正可勾選3項護照效期、K-ETA、T-money，背景仍是韓屋與草地，欄位勾選存**獨立預覽 localStorage key**，不碰 V7。
- **只新增** `design-previews/VOYAGE-SCENE-08-INTERACTIVE.html`；設計分支 commit `244a198713bce8d9549fee17153c3d768c50d392`；main 新增檔 commit `c02e036d5e4428bdb958fd02d6e7ac011615c650`。原 Scene07、V7 測試頁、正式根頁均**未變更**。
- **GitHub Pages run `44046056031` 已核實 completed/success**。Chromium 手機 390/360、桌面 1440 **48/48 tests passed, 0 JS errors**，包括三個勾選框/頁面導覽/天氣切換/插畫不卡邊。**尚需真實 iPhone Safari 與使用者對美術的實際核准**。
- 完整重建資訊、附檔及 QA：[docs/VOYAGE-SCENE-08-20261117.md](https://github.com/6zny8sjvy7-spec/voyage-travel-app/blob/design/voyage-ui-v1-20261116/docs/VOYAGE-SCENE-08-20261117.md)；最新斷點：[docs/VOYAGE-WORK-STATE.md](https://github.com/6zny8sjvy7-spec/voyage-travel-app/blob/design/voyage-ui-v1-20261116/docs/VOYAGE-WORK-STATE.md)。
- **下一步**：使用者只驗收三處修改；確定 OK 後才延伸**日本、泰國、越南**各國主視覺，先美術後功能，嚴禁擅自覆蓋 V7 工程。

## 🧭 2026-11-17 Scene10｜直接採核准的原始高解析圖，不再自行重畫（最新）
- **背景**：使用者強烈指出先前自己生成的範例圖很好看、實作卻完全不一樣；Scene08/09 視覺不通過，要求 assistant 自行驗證並忠實照圖執行。
- **新獨立可操作預覽網址**：https://6zny8sjvy7-spec.github.io/voyage-travel-app/design-previews/VOYAGE-SCENE-10-INTERACTIVE.html
- **真正修改**：找到先前自己生成、使用者明確喜歡的 `雨中首爾旅行首頁_ui.png` 941×1672 全版，直接擷取原版側視粉翼飛機，去背成移動 sprite；直接擷取**原版**機場塔台/地面飛機與韓屋草地兩幅裝飾畫放回左右卡底部，**沒有再自己重畫另一種造型**。日期、航班文字、三項待辦勾選是真正 HTML/checkbox，不是貼整張設計截圖。
- **視覺 QA**：已將原版兩張卡與真網頁截圖並排做人工比對，修正日期底色與韓屋畫幅；Chromium 360/390/1440 共 **47/47 checks pass、0 JS errors**。**不把程式通過當成美術核准**；Safari 實機尚未驗收。因手機可讀性，窄手機兩卡為左右可滑卡片，桌面在側欄上下列，和生成圖「同屏並排」有不同，**不能宣稱100%還原**。
- GitHub **design** branch HTML commit `203bdc61a61990143956390d4287acf43cebffe4`；main **只新增獨立預覽頁** commit `03bdfdaa6c4efdd8aa4d10f778881e830e760cde`；GitHub Pages run `44049981158` 已核實 completed/success。原 Scene08 / V7 / root index 未修改、原資料未觸碰。
- **最新恢復文件**：[docs/VOYAGE-SCENE-10-20261117.md](https://github.com/6zny8sjvy7-spec/voyage-travel-app/blob/design/voyage-ui-v1-20261116/docs/VOYAGE-SCENE-10-20261117.md)；[VOYAGE-WORK-STATE.md](https://github.com/6zny8sjvy7-spec/voyage-travel-app/blob/design/voyage-ui-v1-20261116/docs/VOYAGE-WORK-STATE.md)。
- **下一步**：先請使用者驗收 Scene10 飛機/兩卡與原生成模板吻合度，只修其回報；**確認三處 OK 才做日本、泰國、越南**，不能先把本設計移植到真正 V7 App。

## ✅ 2026-11-18 Scene11｜核准火車在欄杆內的網頁動版已實作（最新）
- 目前最新網址 **https://6zny8sjvy7-spec.github.io/voyage-travel-app/design-previews/VOYAGE-SCENE-11-INTERACTIVE.html**
- 用戶最新核准的 **`明洞漢江列車之旅.png`** 是唯一基準。Scene11 使用該圖為主，且將火車依原圖分層成會沿橋面水平開、欄杆位於車前方的動畫；有向右上飛行的原畫風飛機，晴雨雪夜切換、雲與水光動畫。**沒有修改用戶已核准的其它 VOYAGE 內頁**。
- 原圖的車與飛機遮蔽位置以另一張同風格的無車底圖局部對齊修補，**不是整張圖 100% 相同**；是否看得出修補仍需使用者實際驗收。
- Chromium 390/360/1440 共 **51/51 PASS、0 JS error**；實機 iPhone Safari 尚未測。GitHub Pages run **44274356356 completed/success**，main 新增獨立預覽 commit `3290378b750a53db29dd55c1bac71f25dfcf167f`，design commit `66248724b8aaf1ef91a720e5fb4f40c08dc4f5ea`。
- 原 Scene10、原 V7 測試站、正式 root index 檔案 SHA 不變；原旅程資料未觸碰。
- **恢復來源和下一步**：[docs/VOYAGE-SCENE-11-20261118.md](https://github.com/6zny8sjvy7-spec/voyage-travel-app/blob/design/voyage-ui-v1-20261116/docs/VOYAGE-SCENE-11-20261118.md) + [VOYAGE-WORK-STATE.md](https://github.com/6zny8sjvy7-spec/voyage-travel-app/blob/design/voyage-ui-v1-20261116/docs/VOYAGE-WORK-STATE.md)。
- **下一步**：使用者先驗收 Scene11 首爾火車靠橋/欄杆在前景位置與其它不退版，再做日本/泰國/越南。第一關仍待核准，勿擅自改 V7。

## ✅ 2026-11-24｜首爾首頁 Scene12 修補並**接入原 V7 網頁**（**最新斷點**）
- 使用者在 11/24 發現 Scene11 **飛機殘影、倒數 53/47 疊字、房子被背景合成拉歪**，希望「一次改然後用正式網站」。本次另自查 CSS 讓火車在 390px 由原應 160×24 被錯拉為 160×106，已修復長寬比。
- **本次實際更新的原 V7 網址**：https://6zny8sjvy7-spec.github.io/voyage-travel-app/v2-review-20261112/；GitHub Pages run **45348996789 completed/success**。
- **本次不再將原 Scene11 展示整頁蓋進正式 V7**。main 中只新增 `design-previews/VOYAGE-HERO-12.html`（乾淨首爾畫面與動態）及 `v2-review-20261112/voyage-home-art12.js`（首爾旅行限定 iframe 整合器），並在原 `v2-review-20261112/index.html` **只新增一行載入 JS**，其餘 V7 內頁/功能/資料格式完全未改。
- **主提交**：Hero `f2fdbf3ffd2e2301b0230b6d5ad0d0acc80d7af2`、整合器 `ed6a753972f915f8f4418f9045b6f1e136406bfe`、V7 index `a2d63a3a01748b765eaa4ebeedf287ba1b9f0316`。
- 修復方案：以最後核准的 `明洞漢江列車之旅.png` 為主，只重建火車/飛機遮蔽位置（**局部仍需美術檢查**），擦除舊「53」，由 DOM 按首爾日期算倒數，原車身以 641/95 比例移動且護欄仍在前景。
- **保護正式舊根目錄**：GitHub Pages 根 `index.html` 是較早的另一套 App，其 localStorage `voyage-v02` 與 V7 的 `voyage-v2-review-20261112` **不同**。根站未改，避免沒有搬運資料就整頁換版。若未來要統一根網址，需先明確資料遷移及跨瀏覽器驗證。
- Chromium 360/390/1440px 靜態與動畫尺寸、模擬 iframe 切國/日期/天氣測試完成。**實體 iPhone Safari/真實 V7 全功能 end-to-end 仍未驗收**；Pages 成功不等於美術已完全通過。
- 全部修改、限制、檔案與下一步詳見 [docs/VOYAGE-HOME-V12-20261124.md](https://github.com/6zny8sjvy7-spec/voyage-travel-app/blob/design/voyage-ui-v1-20261116/docs/VOYAGE-HOME-V12-20261124.md)（commit `c2a5bd17d39fc6bd60a6afa4195ca6370a6715ac`）。
- **下一步**：使用者用 Safari 直接進入原 V7 網址切首爾驗收 Scene12，若仍有殘影/房屋局部差異就只修那一區；**不要擅自重做已接受的卡片/功能**。確認後再做日本、泰國、越南，最後再統一 root/V7 產品資料及網址。

## 0. 項目身分與防混淆
- Repository：`6zny8sjvy7-spec/voyage-travel-app`
- 唯一固定 V2 測試網址：https://6zny8sjvy7-spec.github.io/voyage-travel-app/v2-review-20261112/
- 正式站的 `index.html` **沒有核准前不得修改**。
- 真正有執行的測試頁：`v2-review-20261112/index.html` + 同資料夾頁面實際載入的 JS/CSS；**不能只改未載入的拆分檔而假稱新版可見**。
- 測試旅行資料 localStorage：`voyage-v2-review-20261112`；正式旅行資料：`voyage-v02`。不可改鍵、清空、覆蓋、混合。
- 目前可查舊整合分支 `work/voyage-v2-forward`；當次核實 branch HEAD `d6511f4ac686ad45d2d2644341009169b5db604e`；`main` HEAD `84e78cdbfac369603da83ddd3f53c295f3f95610`。**以上只是 2026-11-16 核對點，後續必須讀取即時 HEAD 不能硬套**。
- 舊工程斷點 `docs/V7-CONTINUE-CHECKPOINT-20261114.md`、`docs/APPROVED-REQUIREMENTS-20261113.md`、`docs/OVERHAUL-V7-AUDIT-20261113.md` 為歷史基準；**若與本 Issue 最新使用者要求不同，以後者為準並記載差異，不用舊文件覆蓋新需求**。
- 歷史回歸：run `43553752238` 79 passed / 1 skipped；公開頁 QA run `43554318548` 12 passed。它們**不代表新版 UI、全四國交通、翻譯、實體 iPhone 已驗收**。

## 1. 現在的實際階段與下一步
- [x] 用 GitHub 回查原始 V7 和最新分支／公開部署。
- [x] 與使用者完成初步方向討論，確立保護項目。
- [ ] **第一階段：形成全站 UI 設計規格與原型，提交獨立不部署的設計檔；提供手機與筆電預覽讓使用者審查。** 不動網站功能、不動 main/index.html、不發布 V2。
- [ ] 使用者確認完整視覺定稿（不是單純答應可愛色票）。
- [ ] 再從經查驗的最新有效基底建立下一個「完整整合」開發分支，先做資料備份／保護測試，分模組實作。
- [ ] 整合版完成後全面測試、原固定 V2 測試頁驗收，使用者實體 iPhone+筆電確認，**最後才**評估正式站更新。

## 2. 2026-11-16 使用者最新核准／待確認的設計原則
- 主題：**可愛科技旅行風＋旅行導覽手帳**，不能只換顏色、不能照抄參考別人的 App。首爾/泰國/日本/越南等依目的地當地實際日夜與晴雨雪改變的**動態城市天氣主視覺**，保留倒數、城市地標、飛機與柔和圖示動畫；沒取到天氣不可假裝已取得。閱讀亮/暗/自動模式可在設定，首頁不擺顯眼切換按鈕。
- 底部提議 6 分頁 **首頁／行程／交通／翻譯／費用／更多**，正式定稿需檢驗 iPhone 觸控、文字、底部安全區。不要為翻譯刪費用。
- 單日行程為預設：左側**開始與結束時間**、可閱讀的卡片與時間比例，地點/餐飲/🚇地鐵/🚌公車/🚶步行/✈️航班小圖示，交通未證實時顯示「時間待確認」不造假。**週總覽保留，橫向滑動，點某日切到完整單日**；不要縮字壓縮桌面版；筆電應真正使用較寬版面。
- **日期點擊反饋、日期上方飛機移動跳動、首頁地標微動畫、底部導覽按壓回饋**均為禁止刪除項。地圖仍在行程內，不新增獨立地圖底部分頁。
- A→B 交通：繁體中文＋各國當地官方站名與已驗證站碼、正確路線與往哪個終點站方向、上/下車、**每一段真正停靠站數**、轉乘與可展開全部中間站；步行不算站，不能因只有 A B 就假稱 1 站。須做國家→城市→營運商→路線→方向/快慢車/實際停靠站的**全面資料覆蓋盤點**，不得只有單組示範過關。優先韓國、泰國、日本、越南的地鐵/BTS/鐵路/公車與城市交通；其他國家切換也不能不明就裡地接錯資料。**不可靠即時到站分鐘先移除新版必要功能**，日後有可靠授權與資料才評估加入。不能以導外站查路線作為兜底。
- **翻譯和交通同等重要**：翻譯獨立入口；繁中 ↔ 當地語言，四國旅行自動切韓/泰/日/越、可手動換語言；保留文字翻譯、回譯、朗讀、可複製、常用旅行句型，越南文缺句型需補強。**拍照/相簿/截圖 → OCR → 核對文字 → 翻譯繁中** 要先用免費工具與實體 iPhone Safari 測實際準確性，現版未實作；不要把靜態按鈕當完成。現有 MyMemory 免費配額、翻譯品質與裝置朗讀語音仍需驗證。
- 費用頁改旅行錢包感，**完整保留既有匯率換算、幣別、分帳、預算、記帳和舊紀錄**。首頁、更多的行李、美食、購物願望、航班住宿、備忘錄貼上匯入、旅行紀錄、備份、好友協作入口不擅自刪除。
- 「附近找找看」500m、1km、2km 是累積半徑（2km 包含 0–2km），四國各城市真實資料覆蓋／免費服務限制**未核實前只算構想，不當成完成**。免費不綁卡，未知資料不亂編。
- 跨裝置真正好友共編尚未啟用免費雲端服務或雙人實測，不能假稱同步成功。
- 使用者要求改版**先全站設計審核，後下個開發分支整合實作，最後原網址整合驗收**，不接受改一點就覆蓋掉其他功能。

## 3. 強制續作流程（每次新聊天照做）
1. 從 GitHub connector **讀取本 Issue**，再讀本 Issue 指向的最新設計／工程工作檔，查每個目標分支 **最新 SHA**、`main` SHA、必要工作檔 blob SHA；比較差異。若找不到任何一項、內容互相矛盾或未驗證，停止覆寫、先回報。
2. 從最新「完成 / 進行中 / 未開始 / 阻擋 / 下一步」斷點接續。設計階段絕不誤判為已開始工程；回歸測試結果必須綁定對應 commit SHA。
3. **每完成一個可獨立回復的單位就 commit**，在同一工作檔／本 Issue 補上 commit SHA、檔案、測試 run 與未完成事項。不得保留大量未提交程式並承諾下個聊天室自動接續。失敗或中斷時恢復 GitHub **最後確認已提交版本**。
4. 改前核對最新檔 SHA，避免覆蓋並行修改；不得擅自 force push／大範圍覆蓋／整包移植舊 V1。
5. 未完整通過桌面/iPhone 模擬回歸、真實外部來源驗證、發布後原網址 QA 與使用者實機驗收，**不能說完成或發布正式版**。不能因 CI 綠燈宣稱四國交通資料完成。
6. 如果開始下一輪工作，先把「本次修改目標、修改哪些檔、完成判準、GitHub 恢復點」寫入更新日誌；每完成可保存步驟提交，避免聊天室容量中斷丟進度。

## 4. 目前已知未完成（不准隱藏）
- 桌面週行事曆壓縮/不可讀、單日等比例與完整內容衝突、尚未全站視覺定稿。
- 四國全線鐵道／地鐵／公車免費資料、授權與真實方向/站數覆蓋。
- 越南文旅行句型、四國實際翻譯/朗讀與免費 OCR 拍照翻譯。
- 「附近找找看」可靠性。
- 真正免費好友雙人共編及 iPhone Safari 使用者實機驗收。

### 新聊天續作提示
「請讀 VOYAGE GitHub repository 的【唯一接續入口】Issue，確認最新 main 與設計／工程分支 SHA、工作日誌和已核准的需求，接續上一個尚未完成的工作單位。禁止從舊 V1／2026-11-14 過時斷點開始，禁止清空旅行資料、改網址或未授權部署。請先報目前實際狀態，再操作。」

**此 Issue 由 2026-11-16 建立；新的進度以後續有 SHA 的 GitHub 記錄為準。**
