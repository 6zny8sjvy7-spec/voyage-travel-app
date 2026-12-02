# VOYAGE 收藏定位隔離接續

基準 main：`d106a82ec90e6f0a6818206bf6218c6f1c4626a0`，正式版本 `20261129-food-edit2`。這是可套用的隔離補丁。根頁只有取得相同來源的定位端點設定才會啟用地圖。正式伺服器未變更。

## 檔案與資料流

| 檔案 | 功能 |
|---|---|
| `index.html` | 保持原美食與每日行程入口／儲存，保留美食原連結。安排進每日行程時紀錄原收藏 ID 與當時網址。 |
| `v2-review-20261112/voyage-ideas-v1.js` | 保留新增、編輯、刪除及安排功能。即時從當前日程算已安排次數。舊計數不刪除。 |
| `voyage-collection-map.js/.css` | 三頁共用地圖、GPS、距離、群組、詳細資訊、原地點連結、待定位狀態。結果只套用到當前網址／國家／地址，未寫回旅行資料。 |
| `ops/maps/collection-location.mjs` | 限定 HTTPS 網域與路徑的短址解析；對開放資料比對別名及地址、拒絕歧義或衝突座標。與靜態前端分離。 |
| `ops/maps/wikidata-landmark.mjs` | 可選補充來源。以多語名稱、國家、實體類型、單一地球座標和 Google URL 的目的地一致性核對，地址採獨立 P6375，座標使用 Wikidata CC0。 |
| `ops/maps/verify-mall-evidence.py` | 可選的隔離商場證據匯入。驗證官網 JSON-LD、Wikidata P856 官網網域、P17 國家、P31 類別及 P625 座標，座標採 Wikidata CC0。審核者需在匯入前確認官網來源。 |
| `ops/maps/build-place-index.py` | 從公開 Overture GeoParquet 匯入 SQLite 索引，逐項過濾許可授權、資料品質與區域，不包含固定收藏對照表。 |
| `ops/maps/isolated-server.mjs` | 只在 127.0.0.1 執行的測試 HTTP 服務和 CAS 共編測試端。共編沿原前端同步端點契約，與正式 Supabase 和 Cloudflare 無連線。禁止拿此測試伺服器部署到公網。 |
| `browser-qa.mjs` | Playwright 以既有頁面開表單／儲存，兩份獨立瀏覽器狀態，在隔離 API 服務內測修改、刪除、同時新增、離線恢復。 |
| `qa-new-places.json` | 20 筆額外表單測試，含 2 筆從公開官方頁取得的短址、18 個具名 Maps 長址。這些長址沒有已驗證的 Google Place ID，不能等同 18 筆官方分享網址。 |
| `check-collections.mjs` | 唯讀快照的逐筆服務測試。快照由私有 SQL SELECT 另行提供，不包含在補丁。 |

## 重現

1. 在空的工作樹確認基準，再用 `git apply --check VOYAGE-Geo-Autolocation.patch` 驗證；只在隔離副本套用。
2. Python 安裝 `duckdb`。執行 `python ops/maps/build-place-index.py --output /private/voyage-places.sqlite`。目前範圍是曼谷／大城、首爾、東京／大阪、台北／台中／高雄周邊，非全國資料。大區域下載和索引需足夠暫存、頻寬和記憶體。可改用具相同 schema 的經授權 Overture 匯出建立索引。
3. Node.js 24，選用 Playwright Chromium／WebKit。MapLibre GL JS 4.7.1、CSS 與授權檔已包含於前端。既有隔離測試若明示 `VOYAGE_MAPLIBRE_DIR`，可沿用外部對照資產。設定 `VOYAGE_LOCATION_DB`、`VOYAGE_QA_PORT` 與定位資料來源 後執行 `node ops/maps/isolated-server.mjs`，開 `http://127.0.0.1:8173/voyage-travel-app/`。不對外曝光連接埠。可選擇設定包含聯絡方式的 `VOYAGE_WIKIDATA_USER_AGENT` 啟用 Wikidata。固定官方 host 與 GET 請求、不用 key、每 1.25 秒最多開一請求，使用量與服務政策仍須確認。對用途有疑問時維持關閉。
4. 在同一個私人執行環境設定 `VOYAGE_QA_INPUT`（最新唯讀快照 JSON）、`VOYAGE_QA_ARTIFACTS`、`VOYAGE_CHROMIUM` 和 `VOYAGE_WEBKIT`，執行 `node ops/maps/browser-qa.mjs chromium` 或 `webkit`。另加 `--existing` 測資料副本、`--races` 測遲到回應、`--daily` 測加入及刪除日程。測試阻斷所有未列入地圖資源白名單的外部瀏覽器請求，原正式 Supabase 路徑改指向本機隔離 HTTP。瀏覽器真圖資由執行環境完成 TLS 驗證後傳遞原回應；無假圖磚。

## 安全與上線門檻

商場來源可用 `python ops/maps/verify-mall-evidence.py OFFICIAL_HTML WIKIDATA_ENTITY_JSON VENUES_JSON` 建立，並透過 `VOYAGE_VERIFIED_VENUES` 開啟。比對要求國家、商場別名、完整門牌及郵遞區號一致，沒有使用收藏 ID 或短址對照表。商場點位只代表商場。用於比對的 Google 網址名稱與地址是否可以成為正式自動比對輸入，仍需確認，這個匯入來源預設未啟用。測試可用 `VOYAGE_QA_SHARES` 指定從獨立發布者取得的 `[國別, 名稱, 原始分享網址, 發布頁]` JSON 陣列。

- 既有正式旅行 schema、RLS、會員、密碼、備援和監控完全沒有執行變更。定位結果未寫入旅行內容，測試用 SQLite、快照及影像在隔離環境。共編紀錄只由目前的 App 儲存和版本檢查流程同步。
- 正式版若要保存可重用位置，建議保留只含公開 POI 的結果快取，欄位包括來源 ID、版本、授權、地址、精度及重新檢查時間；與旅行關聯只需要國家／網址指紋和既有收藏 ID。定位回應以目前來源 URL 驗證，同時不得讓位置服務有變更或重建收藏的權限。首次可從無 schema 變更的唯讀側表試驗。
- 正式端點須沿用驗證與旅程成員權限，設固定出口、HTML 不轉送、每裝置與每旅程限流、重試與監控。路徑白名單逐跳審查，只允許向 Google 官方短鏈發出請求；其他轉址類型不走通用代理。需要實測正式部署的 DNS、私有位址拒絕、租戶隔離、端點認證及快取失效。測試伺服器本身是回環位址、固定端口、同來源、防過大 body、每來源速率，沒有正式登入程式。
- 網址變更或刪除不能透過遲到的結果還原舊收藏。本次結果存於短址範圍快取，只在渲染時讀當前 URL。不把回應塞回旅行 payload。舊日程繼續採用加入當下的 URL 及來源 ID，移除日程走原操作，不回頭刪收藏。
- 正式發布前須以真實獨立隔離資料庫驗證原有 RLS、CAS 重試、多裝置及離線重連。確認合法位置來源和四國盲測全數達標，經使用者授權後再走部署。若需要回復，先停用定位端點旗標、恢復原地圖與清單，原有旅行資料維持現狀。無需以舊備份覆蓋資料。
- 本輪未更改正式 Service Worker。離線既有行程維持原 app 行為，定位快取在同頁記憶體可用。驗收 iPhone Safari 前，保留離線冷啟動、持久位置快取、前景／背景及瀏覽器網路信任的實機測試。圖磚不能任意預抓或放進旅行資料庫。

## 授權與容量（2026-11-29）

OpenFreeMap 公共底圖免 key 免卡並無承諾 SLA，歸屬保留 OpenFreeMap／OpenMapTiles／OpenStreetMap。OSM 標準圖磚只用於允許的正常互動，無離線圖磚批次。公共 Nominatim 不適合作集中的例行查詢服務。Overture 部分 Places 來源使用 CDLA Permissive 2.0／Apache 2.0；回應保留實際來源和授權，正式分發需遵循來源條款與 NOTICE。Google 轉址與使用者提供的原始連結只作目的地辨識。Google 網址有明確座標時，座標只在記憶體用於拒絕不一致的開放點位，從未以 Google 座標建圖釘或寫入快取；正式發行仍應核對這項暫時比對的服務條款。最新資料覆蓋、名稱／別名對照、專有 ID 缺乏與分店衝突會造成未定位，禁止採相機中心或商場去替代店家。Google Maps JavaScript 或 Places 的開發 API 需要設定計費，本輪未啟用。

已知用量參照上一輪冷開 Bright 12 個外部請求、約 0.816 MB。10 人每天各 5／10／20 次冷開約為每天 600／1,200／2,400 個請求、約 41／82／163 MB，未含縮放拖曳和快取節省。GPS 計算在裝置上，不觸發新定位服務查詢。現行原型共用 in-flight／TTL 快取，成功七天，同一已開啟頁面不重查，無每次開圖寫庫。正式若 10 人各新增 10 筆不同網址／日，預估每日 100 個首次定位工作，常見一短連結一次上游 redirect，即約 100 個上游請求，重試與多跳另外計算。Cloudflare/Supabase 仍須確認能否容納並更新分區索引，SQLite 原型不能直接當 Edge Function 部署。地圖資料可用區縮小時，收藏、原址與備註仍保留。

- [Google Maps 使用者條款](https://www.google.com/intl/en_US/help/terms_maps/)
- [Google Maps URLs](https://developers.google.com/maps/documentation/urls/get-started)
- [Google Maps JavaScript API 計費](https://developers.google.com/maps/documentation/javascript/usage-and-billing)
- [Wikidata 授權與使用條款](https://www.wikidata.org/wiki/Wikidata:Licensing)
- [Wikidata API](https://www.wikidata.org/wiki/Wikidata:Data_access)
- [Overture 各來源授權與歸屬](https://docs.overturemaps.org/attribution/)
- [OpenFreeMap 條款](https://openfreemap.org/tos/)
- [OSM 圖磚政策](https://operations.osmfoundation.org/policies/tiles/)
- [Nominatim 使用政策](https://operations.osmfoundation.org/policies/nominatim/)
- [teamLab Planets 公開短址來源](https://www.teamlab.art/e/planets/)
- [ICONSIAM 公開短址來源](https://www.iconsiam.com/en/getting-here)

## 2026-11-30 免費底圖與監控隔離迭代

- `VOYAGE_LOCATION_DB` 是本機定位側表 SQLite 的路徑。已驗證、帶可保存授權的獨立座標保存於側表，且瀏覽器已成功讀取的座標另存於同來源 localStorage。以國家和原網址為鍵；名稱、地址欄文字與備註編輯不會使現有座標失效。改網址只查新鍵，原網址結果保留。清空網站資料或系統儲存回收後，離線端仍可能暫時看不到座標。線上可從側表重取。
- `VOYAGE_OSM_POIS` 可傳入以系統路徑分隔符串接的獨立區域 JSON。使用 `pip install osmium shapely` 和 `python ops/maps/import-osm-places.py TH thailand.osm.pbf thai-pois.json --areas` 建立。來源 Geofabrik；保留 OpenStreetMap 貢獻者標示、原物件 ID 和 ODbL-1.0。日本可以使用關東或含目標區域的 PBF。完整公開資料不隨補丁分發。
- 隔離監控只排入已由 Google 原連結確認為地點型的未定位記錄。初次以完整身份和地址對比；監控使用獨立 OSM 名稱／別名，搭配完整表單／目的地地址或明確目的地點位做一致性檢查，沒有以 Google 座標建立圖釘，沒有用相機中心。泰文通用餐飲詞做跨語詞序比對，仍需位置一致。
- 預設重試間隔 1／5／60 分鐘。成功只更新側表，頁面讀取已修復結果。三次均失敗時寫入單一待通知事件，尚未接正式通知。正式接通知前須驗證活躍收藏與旅程權限，以免通知已移除或已改址的舊連結，並審核 Google 分享網址作一致性訊號的授權。
- 以現有每日行程順序送已確認的點位給隔離 OSRM 端點，點擊「規劃道路路線」後才查詢。測試用 FOSSGIS 公開汽車服務，遵循一次一查詢與每秒上限；不承諾正式服務可用性，也未實作大眾運輸。失敗不畫直線。
- `--monitor-road` 測監控導正、共編、隔離定位端點斷線加上重載、Bright 與真實 OSRM。搭配已驗證的歷史快照可用 `VOYAGE_QA_VERIFIED_SNAPSHOT`。只有受控場景使用 `VOYAGE_QA_OUTAGE_URL`。真實待定位場景使用 `VOYAGE_QA_REAL_REPAIR_URL` 指向實際原始短鏈；資料與位置不寫進測試程式。可執行 `node --test ops/maps/location-monitor.test.mjs` 驗證側表重啟及通知門檻。

## 監控重新導正

既有公開地理索引失敗可於更新資料版本後，在隔離副本以
`VOYAGE_QA_SOURCE_REVISION` 重排一次耗盡的有效地點工作。
已確認座標原封保留。成功會自隔離待通知清單移除。每個來源版本
最多重新排程一次，並使用同樣的有限重試。

- Overture 重建可使用
  `python ops/maps/overture-regional.py --release 2026-11-18.0 --output /private/parquet`，
  接著 `python ops/maps/build-place-index.py --parquet-glob '/private/parquet/*.parquet' --output /private/places.sqlite`。
  HTTPS 匯入需 `pyarrow`、`requests`、`duckdb`，逐檔核對 HTTP 位元區間，
  依 STAC 檔案／Parquet 列群組外框和逐筆區域縮小讀取範圍。
- `VOYAGE_OSM_POIS` 可用冒號分隔的 Geofabrik 轉換 JSON。以
  `python ops/maps/import-osm-places.py JP INPUT.pbf OUTPUT.json --areas`
  建中部和關西索引，核對下載檔的 MD5。其他行政區仍須各自補足來源。
- `ops/maps/import-official-places.py --help` 可把審核過的官網、政府與觀光
  公布原始回應轉成證據索引。以 `VOYAGE_OFFICIAL_PLACES` 載入。
  一般官網僅輸出地址和原頁證據，政府資料須有座標欄位、發布者與授權網址。
  觀光區的園區位置不能充當指定門口，出租店取車與還車位置分開核對。
- `VOYAGE_OPEN_LOCALITIES` 可載入 Wikidata CC0 的行政地名別名。
  以官方完整地址、地段和門牌一致核對跨語言地址，地名資料不拿來建商家圖釘。
- `node --test ops/maps/location-monitor.test.mjs` 驗證舊座標及版本重試。
  瀏覽器軌跡 `--monitor-repair` 驗證圖釘兩端同步及原定位斷線再載入。


## 20261201-map-activity-rc1

候選前端使用根頁的 `voyage-location-endpoint` 設定。填入經驗收的 HTTPS Worker `/v1/locate` 後，同一 origin 的 `/v1/activity` 提供通知讀取游標。未配置時，地圖卡片與原始連結仍可用，通知沿用本機紀錄。正式端點未配置。

`thai-worker/` 的候選 Wrangler 設定供隔離驗證。使用獨立 D1 資料庫及 `schema.sql`。設定 `APP_ORIGIN`、`SUPABASE_ORIGIN`、`SUPABASE_PUBLISHABLE_KEY`、`DATA_USER_AGENT`。背景翻譯預設沿用既有 App 的 MyMemory GET API，不需要 AI binding。匿名額度與服務條款依 MyMemory 官方規格。`TRANSLATOR` service binding 僅在已配置時供隔離驗證；歷史 Workers AI 測試須明確指定 `THAI_TRANSLATION_PROVIDER=workers-ai`，候選設定不包含 AI binding。候選不依賴 Argos 或工作視窗運轉。通知游標透過現有 `voyage_identity` 取回驗證過的旅伴身分，並留在 D1，和旅行 payload 分開。

背景定位以 D1 保存單一目的地工作及補充搜尋店名，Cron 會重新查證暫時失敗的工作並接續店名補充。全新預備 D1 直接套用 schema.sql；若沿用較早的隔離 D1，先備份並確認 location_queue 是否已有 name 欄位，若無才執行 ALTER TABLE location_queue ADD COLUMN name TEXT NOT NULL DEFAULT ''; 不執行於正式 Supabase 或正式備援。Google 預覽座標不寫入背景快取。開放座標與額外的商家比對有各自來源，搜尋及翻譯不影響原來的出釘座標。現有正式監控、雙雲備份和 Supabase 資料庫結構無需修改。
