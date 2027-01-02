# 《台9線 北宜公路 3D 山道駕駛模擬器（Roadway）》產品與技術規格書

> **基準版本**：`v32.0`（1:1 實境階段 1：路廊 `±54m` 高密陡岩切坡／斷崖網格＋碎裂頁岩青苔三向貼圖＋OSM 實址避車彎／觀景台變寬與可停靠物理＋實名橋樑紐澤西水泥護欄＋`1024×1024` 高解析 NLSC `PHOTO2` WebP 非同步串流；同步參照 **Strada ＋ Low Sun** 全面重構賽車遊戲啟動載入畫面、斜切碳纖左欄主選單、即時 360° 賞車拖曳縮放、路線海拔剖面圖與流暢進場鏡頭轉場）  
> **最後更新**：2027-01-02  
> **專案路徑**：`/home/antigravity/beiyi-touge/`  
> **線上遊玩網址**：https://alandrea1209.github.io/roadway/  
> **GitHub 儲存庫**：https://github.com/Alandrea1209/roadway

---

## 1. 文件目的與二次開發流程（Spec-Driven Workflow）

本規格書完整記錄目前 `v25` 實際程式碼的架構、資料格式、開放圖資核對標準、渲染管線、物理公式、NPC AI 規則、介面操作與建置驗證方式，作為後續**二次開發的單一事實來源（Single Source of Truth）**。

**建議二次開發流程**：
1. 直接修改本文件對應章節，或在 **附錄「二次開發需求變更單（RFC）」** 填寫新增／調整規格。
2. 告知 AI 依據更新後的 `SPEC.md` 實作並跑完無頭 Chrome 驗證（`ERRORS: 0` ＋ 截圖目視檢查）。
3. 確認驗收後重打包單檔離線包並推送至 GitHub Pages，同步更新本規格書版本號。

---

## 2. 產品定位、目標平台與非功能性約束

### 2.1 產品定位
以 **1:1 真實台灣地理圖資（OSM ＋ DEM ＋ 內政部國土測繪中心 NLSC WMTS ＋ 警政署 7320 測速開放資料）** 與 **純 WebGL 2（無 Three.js / 無外部 3D 模型檔）** 打造的台9線北宜公路寫實山道駕駛模擬器，兼具山道跑山、七大台灣在地載具體驗、即時測速照相採證與雙向車流互動。

### 2.2 目標平台
- **行動裝置瀏覽器**：Android / iOS Chrome（完整支援直屏、橫屏與一鍵「強制橫屏」，硬體多指獨立觸控）。
- **桌面瀏覽器**：Chrome / Edge / Safari / Firefox（鍵盤 `WASD` / 方向鍵 ＋ 快捷鍵）。
- **實體遊戲控制器**：支援標準 Web Gamepad API（藍牙 / USB 搖桿，左類比轉向、`RT` 油門、`LT` 煞車、`A/B` 手煞車）。

### 2.3 容量與效能紅線（硬性約束）
| 項目 | 目前實測（v25） | 規格紅線 / 設計原則 |
|---|---|---|
| 外部執行期依賴 | **0 個**（純原生 ES Module + WebGL 2 + Web Audio） | 不引入大型 3D 引擎或數十 MB 的 GLB/紋理檔 |
| 單檔離線版體積 | `dist/beiyi_touge_standalone.html` = **1,291.2 KB**（~1.26 MB） | 保持極輕量（目標 < 2.0 MB 內），免伺服器可離線開啟 |
| 幾何與貼圖來源 | 100% 程式碼程序化建置 ＋ Canvas 2D 即時繪製紋理 ＋ Base64 壓縮 DEM / NLSC 近遠景 | 支援低階手機 GPU，Render DPR 上限 `1.5x` |
| 物理更新率 | 固定步長 `120 Hz`（`DT = 1 / 120`） | 與螢幕幀率解耦，確保高速過彎與碰撞穩定 |

---

## 3. 系統架構與程式碼模組地圖

### 3.1 系統架構圖

```mermaid
flowchart LR
  subgraph DataPipeline["離線地理資料管線 (Python)"]
    OSM["OpenStreetMap 路網 / 橋梁 / 建物 / 電塔"]
    DEM["AWS Terrarium DEM 高程"]
    NLSC["內政部 NLSC WMTS\n(PHOTO2 + LUIMAP01/02/04/05 近遠景)"]
    NPA["內政部警政署 7320\n全國測速執法點位"]
    Build["build_data.py\nbuild_pinglin_data.py"]
    OSM --> Build
    DEM --> Build
    NLSC --> Build
    NPA --> Build
  end

  subgraph DataModules["壓縮路線模組 (JS)"]
    D1["src/beiyi_data.js\n石牌 ⇄ 頭城 (396 KB)"]
    D2["src/pinglin_data.js\n坪林 ⇄ 石牌 (382 KB)"]
    Build --> D1
    Build --> D2
  end

  subgraph Runtime["純 WebGL 2 執行期引擎 (src/main.js)"]
    World["road_world.js\n地形 / 路帶 / 林相 / 告示牌 / 路面標字"]
    Fleet["jdm_car.js\n7 載具外觀與規格"]
    Cockpit["cockpit3d.js\n真 3D 座艙 + 即時 TFT"]
    Phys["physics.js\n120Hz 物理 / 甩尾 / 碰撞"]
    AI["Traffic AI (main.js)\n車隊 / 同車道超車 / 5s 禮讓"]
    Audio["audio.js\nWeb Audio 程序化聲學"]
    GL["glx.js + shaders.js\nHDR + 陰影 + 後照鏡 FBO + ACES"]
  end

  D1 --> World
  D2 --> World
  World --> GL
  Fleet --> GL
  Cockpit --> GL
  Phys --> GL
  Phys --> Audio
  AI --> Phys
  AI --> GL

  subgraph Delivery["打包與部署"]
    Bundle["scripts/bundle_html.py"]
    Dist["dist/beiyi_touge_standalone.html"]
    Pages["GitHub Pages\nalandrea1209.github.io/roadway"]
    Runtime --> Bundle --> Dist
    Runtime --> Pages
  end
```

### 3.2 專案檔案清單（v24 實況）

| 檔案路徑 | 行數 | 大小 | 核心職責 |
|---|---:|---:|---|
| [index.html](file:///home/antigravity/beiyi-touge/index.html) | 1,221 | 69 KB | 全螢幕響應式 UI、HUD、觸控搖桿/踏板、設定抽屜、測速採證相簿與燈箱、起跑燈號、完賽結算視窗 |
| [src/main.js](file:///home/antigravity/beiyi-touge/src/main.js) | 3,310 | 146 KB | 主迴圈、HDR 多通道渲染、後照鏡 FBO、雙向車流與車隊 AI、測速桿 3D 拍照、起跑/完賽流程、多指觸控引擎、雙路線熱切換、`window.__beiyi` API |
| [src/road_world.js](file:///home/antigravity/beiyi-touge/src/road_world.js) | 2,018 | 92 KB | 解碼路線/DEM/NLSC、建構 3D 路帶/護欄/橋面、雙層地形網格、植物林相（Alpha-Cutout）、路旁設施、4×5 台灣告示牌圖集與 4 段貼坡柏油標字 |
| [src/shaders.js](file:///home/antigravity/beiyi-touge/src/shaders.js) | 1,355 | 57 KB | 全 14 組 WebGL 2 GLSL ES 3.00 著色器（天空/海面/地形/柏油/物件/葉片/車輛 PBR/告示牌/柏油標字/3D 座艙/陰影/粒子/Bloom/ACES 後製） |
| [src/jdm_car.js](file:///home/antigravity/beiyi-touge/src/jdm_car.js) | 822 | 41 KB | `VEHICLE_SPECS`（7 種載具參數）與程序化 3D 車身／車輪網格建構器 |
| [src/cockpit3d.js](file:///home/antigravity/beiyi-touge/src/cockpit3d.js) | 595 | 32 KB | 7 種載具專屬真 3D 第一人稱座艙（GR86 風格內裝、重機、速克達、SUV、藍小貨、重卡）與 `256×128` 25Hz 即時 TFT 儀表 Canvas |
| [src/physics.js](file:///home/antigravity/beiyi-touge/src/physics.js) | 533 | 25 KB | 120Hz 載具運動學與動力學、雨天濕滑、6 檔變速/CVT、甩尾計分、護欄滑擦防卡死、火花/煙霧粒子 |
| [src/audio.js](file:///home/antigravity/beiyi-touge/src/audio.js) | 426 | 17 KB | 6 種引擎自訂諧波 `PeriodicWave` 合成、排氣軟削波、進氣氣流、渦輪洩壓與回火、胎噪、雨聲、起跑/完賽/快門音效 |
| [src/glx.js](file:///home/antigravity/beiyi-touge/src/glx.js) | 177 | 6.6 KB | 輕量 WebGL 2 封裝：`Program`、`makeTarget`/`freeTarget`、`makeShadowTarget`、4×4 矩陣工具 |
| [src/cockpits.js](file:///home/antigravity/beiyi-touge/src/cockpits.js) | 306 | 21 KB | 舊版 2D SVG 座艙產生器（`v24` 起已由 `cockpit3d.js` 取代，目前保留未顯示，見第 12 章技術債） |
| [src/beiyi_data.js](file:///home/antigravity/beiyi-touge/src/beiyi_data.js) | 2 | 396 KB | 路線 1：石牌縣界 (56.5K) ⇄ 頭城二城 (69.7K) 1:1 壓縮資料集（內嵌 NLSC 近景 46.6 KB + 遠景 30.4 KB RGBA PNG、NPA-7320 測速與稽核摘要） |
| [src/pinglin_data.js](file:///home/antigravity/beiyi-touge/src/pinglin_data.js) | 2 | 382 KB | 路線 2：坪林 (37.4K) ⇄ 石牌縣界 (56.5K) 1:1 壓縮資料集（內嵌 NLSC 近景 + 遠景翡翠水庫 RGBA PNG、NPA-7320 測速與稽核摘要） |
| [scripts/build_data.py](file:///home/antigravity/beiyi-touge/scripts/build_data.py) | 740+ | 30 KB | 建置 `src/beiyi_data.js`（OSM ＋ DEM ＋ NLSC Z13 近景 / Z12 遠景 ＋ 警政署 7320 即時核對 ＋ 地形開挖與 0 穿模稽核） |
| [scripts/build_pinglin_data.py](file:///home/antigravity/beiyi-touge/scripts/build_pinglin_data.py) | 700+ | 29 KB | 建置 `src/pinglin_data.js`（OSM ＋ DEM ＋ NLSC Z13 近景 / Z12 遠景翡翠水庫 ＋ 警政署 7320 核對與 0 穿模稽核） |
| [scripts/bundle_html.py](file:///home/antigravity/beiyi-touge/scripts/bundle_html.py) | 47 | 1.6 KB | 將所有 JS 模組依序去模組化並內嵌至 `dist/beiyi_touge_standalone.html` |
| [scripts/serve_nocache.py](file:///home/antigravity/beiyi-touge/scripts/serve_nocache.py) | 21 | 0.8 KB | 開發期無快取本地靜態預覽伺服器 |

---

## 4. 地理資料、雙路線與道路幾何規格

### 4.1 雙路線對照表（1:1 台9線北宜公路）

| 項目 | 路線 1：`shipei`（預設） | 路線 2：`pinglin` |
|---|---|---|
| 路段名稱 | 石牌縣界 ⇄ 頭城二城（九彎十八拐） | 坪林牌樓 ⇄ 石牌縣界（茶園山谷＋北勢溪） |
| 里程範圍 | `56.5K` → `69.7K`（總長 **13,195 m**） | `37.4K` → `56.5K`（總長 **19,061 m**） |
| 路線取樣點 | `3,301` 點（間距 `ds = 4.0 m`） | `4,237` 點（間距 `ds = 4.5 m`） |
| 海拔落差 | `539.4 m` → `12.6 m`（經典連續下坡 / 反向爬坡） | `189.2 m` → `541.6 m`（溪谷橋梁爬升至縣界） |
| 急彎 / 髮夾數 | **41** 處 | **113** 處 |
| 真實 OSM 建物 / 電塔 | `98` 棟建物 / `19` 座台電高壓鐵塔 | `157` 棟建物 / `61` 座台電高壓鐵塔 |
| 真實橋梁 | 無大型跨河橋 | **5 座**：坪林橋、石𥕢橋、青山橋、碧湖橋、湖底橋 |
| 遠景與特殊圖資 | NLSC 近景 (`landPngB64`) ＋ 30km 遠景 (`wideLandPngB64`)：蘭陽平原農田／頭城礁溪聚落夜間燈海 ＋ 太平洋 ＋ 龜山島 | NLSC 近景 (`landPngB64`) ＋ 30km 遠景 (`wideLandPngB64`)：翡翠水庫庫區（`21.92%` 水域）＋ 北勢溪 ＋ 茶園聚落 |
| 測速照相桿 | **10 桿**（警政署 7320 即時核對：`68.6K/40`、`69.0K/60` ＋ `56.6K–68.6K` 區間測速代表點） | **8 桿**（警政署 7320 即時核對：`38.4K`、`42.2K` ＋ 北宜沿線測速代表點） |
| 地形高程網格 | Local `240×240` + Wide `160×160`（Int16 分公尺精度） | Local `220×220` + Wide `128×128`（Int16 分公尺精度） |
| 地形穿模稽核 | Local `0 / 9,903`、Wide `0 / 9,903`（0 破圖） | Local `0 / 12,711`、Wide `0`（0 破圖） |
| 快速傳送點（5 段） | 56.5K 石牌 / 59.0K 九彎上段 / 62.0K 跑馬全景 / 65.0K 九彎髮夾 / 68.5K 頭城入口 | 37.4K 坪林橋 / 42.2K 水柳腳茶園 / 46.9K 碧湖橋 / 51.9K 北宜九段 / 56.5K 石牌縣界 |

### 4.2 路線資料集標準 Schema（供擴充第 3 條路線如「新店 ⇄ 坪林」）

```js
export const ROUTE_DATA = {
  meta: {
    id: 'pinglin',               // 唯一路線 ID
    shortName: '坪林 ⇄ 石牌',
    title: '台9線 北宜公路 · ...',
    dataSource: 'OSM + 內政部國土測繪中心(NLSC) 國土利用/正射影像 + 警政署7320 + DEM',
    startKm: 37.4, endKm: 56.5,
    startName: '坪林牌樓', endName: '石牌縣界公園',
    startShort: '坪林', endShort: '石牌',
    fwdLabel: '...', revLabel: '...',
    fwdDirTag: '正向爬坡', revDirTag: '反向回坪林',
    lengthM: 19061, nPoints: 4237, ds: 4.5,
    startElev: 189.2, endElev: 541.6,
    hasOcean: false,             // true 時渲染蘭陽平原海面
    hasNlscLand: true,           // true 時載入 landPngB64 貼合 local 地形
    hasWideLandTex: true,        // [v25 已實作] true 時載入 wideLandPngB64 繪製遠景平原/海岸/水庫/市鎮燈海
    bridges: [{ name: '坪林橋', s0: 574.2, s1: 694.8 }],
    speedCameras: [{ s: 903, km: '38.4K', limit: 40, source: 'NPA-7320' }],
    dataAudit: {                 // [v25 已實作] 多源圖資核對摘要
      demSource: 'AWS-Terrarium-DEM(Z13-local/Z11-wide)',
      landSource: 'NLSC-WMTS-Z13(PHOTO2+LUIMAP01/04/05,...)',
      wideLandSource: 'NLSC-WMTS-Z12(PHOTO2+LUIMAP01/02/04/05,...)',
      poiSource: 'OSM-Overpass+NPA-7320(live)',
      penetrationCount: 0,
      verifiedAt: '2026-12-30',
    },
  },
  local: { n: 220, x0, x1, z0, z1 }, // 近景高精度地形邊界 (m)
  wide:  { n: 128, x0, x1, z0, z1 }, // 遠景山脈邊界 (m)
  landmarks: [{ name, en, km, data: [s, x, y, z] }],
  hairpins:  [[idx, s, k]],          // 曲率峰值點
  buildings: [[x, y, z, yaw, sx, sy, sz, type]],
  towers:    [[x, y, z, yaw]],
  roadB64:   '...',  // Base64 Float32Array: 每點 4 float [x, y, z, bankRad]
  localB64:  '...',  // Base64 Int16Array: 高程 * 10 (0.1m)
  wideB64:   '...',  // Base64 Int16Array: 高程 * 10 (0.1m)
  landPngB64: '...',     // 近景 NLSC RGBA PNG（支援 Mode 0 PHOTO2+Biome A 或 Mode 1 四通道遮罩）
  wideLandPngB64: '...', // [v25 已實作] 遠景 NLSC+林相+水利 RGBA PNG（蘭陽平原/龜山島/翡翠水庫/市鎮燈海）
};
```

### 4.3 道路橫斷面幾何規格（`road_world.js`）
- **雙向兩車道柏油面**：寬度 `d ∈ [-4.65, +4.65] m`（雙黃實線置中 `d = 0`，正向靠右車道中心 `d = +2.05 m`，反向靠右車道中心 `d = -2.05 m`），路面微拱高 `+0.04 m`。
- **路緣與深護坡裙邊**：路緣 `|d| ∈ [4.65, 5.25] m`（高 `0.18 m`），兩側深埋 `-28 m` 擋土牆裙邊防止懸空破圖。
- **不對稱山壁／懸崖護欄**：依據路廊外 `50 m` DEM 高差自動判定上坡山壁側（`mtnLeft/Right = 1` → 低矮風化混凝土護腳牆 `0.92 m`）與下坡山谷側（`0` → 鍍鋅 W 型鋼板護欄 `0.78 m`）。

### 4.4 開放圖資來源、遠景與特殊圖資核對暨繪製規範（強制標準）

> **核心原則**：本專案**所有近景、遠景與特殊圖資一律禁止純憑空假造**，皆須透過**台灣內政部國土測繪中心（NLSC）、OpenStreetMap（OSM）及政府開放資料平臺（data.gov.tw / 公路局 / TDX / 警政署 / 林業保育署 / 水利署 / 氣象署）**進行座標核對與自動化擷取繪製，並在離線建置腳本（`scripts/build_*.py`）中保留可重現的來源與稽核紀錄。

#### A. 核定開放地理圖資平台清單（共 9 大官方／開放來源）

| 編號 | 開放平台 / 主管機關 | 資料集 / 圖層代碼 | 介接方式與網址 | 本模擬器繪製與核對用途 |
|---|---|---|---|---|
| **G1** | **國土測繪圖資服務雲（內政部國土測繪中心 NLSC）** | `PHOTO2`（正射影像）、`EMAP` / `EMAP6`（通用電子地圖）、`LUIMAP01–09`（國土利用 9 大類）、`B5000` / `wmtsTOPO05K`（1/5000 地形圖） | 免申請 OGC WMTS：<br>`https://wmts.nlsc.gov.tw/wmts`（EPSG:3857）<br>`https://wmts.nlsc.gov.tw/97/wmts`（TWD97） | 近景與遠景地表實色、茶園（`LUIMAP01`）、森林（`LUIMAP02`）、水系與河川（`LUIMAP04`）、建築聚落（`LUIMAP05`）、蘭陽平原農田格紋與海岸線套疊繪製 |
| **G2** | **政府資料開放平臺（內政部 DTM / DSM）** | 2026 年版全臺灣 20m DTM（`dataset/178729`）、20m DSM（`dataset/178728`）、100m DTM/DSM（`dataset/7507`） | `https://data.gov.tw/dataset/178729`<br>`https://data.gov.tw/dataset/178728`<br>`https://data.gov.tw/dataset/7507`<br>（免費，政府資料開放授權第 1 版） | 高精度路廊裸地高程、30km 遠景雪山山脈／中央山脈北端／蘭陽平原／龜山島山脊；利用 `DSM − DTM` 差值自動推算真實樹冠高度與遠景頭城／礁溪／坪林聚落天際線 |
| **G3** | **OpenStreetMap（OSM / Overpass API）** | `ref=台9線`、`bridge=yes`、`tunnel=yes`、`building=*`、`power=tower/line`、`natural=coastline/peak`、`tourism=viewpoint` | Overpass API：<br>`https://overpass-api.de/api/interpreter`（備援：`maps.mail.ru`） | 1:1 省道中心線、橋梁起迄、隧道、真實建物底面與樓層、台電高壓鐵塔與輸電線走向、精準海岸線、山峰三角點與觀景地標 |
| **G4** | **交通部公路局開放資料（data.gov.tw / 省道系統）** | 省道里程樁號、省道測速取締標誌（警 52，KMZ/CSV）、省道急彎標誌、限高（限 3）／限重（限 1）標誌 | `https://www.thb.gov.tw/cl.aspx?n=64`<br>`https://eroad.thb.gov.tw/`<br>`https://data.gov.tw/datasets/search?tg=40672` | 精準核對台9線每公里里程牌、警 52 測速告示、官方急彎／險坡警告標誌位置與牌面類型，取代手動估算 |
| **G5** | **交通部 TDX 運輸資料流通服務平臺** | 省道路網幾何、道路事件／施工資訊、公路客運站牌、觀光景點與休憩區 | `https://tdx.transportdata.tw/` | 核對公路路網拓撲、客運候車亭（北宜沿線公車站）、縣界公園與茶博館等觀光地標定位 |
| **G6** | **內政部警政署（政府資料開放平臺）** | 全國測速執法設置點（`dataset/7320`） | `https://data.gov.tw/dataset/7320`（CSV / API） | 逐一核對台9線固定式測速照相桿與區間測速之真實 GPS 經緯度、拍攝方向與法定速限 |
| **G7** | **農業部林業及自然保育署（農業資料開放平臺）** | 第四次森林資源調查全島森林林型分布圖（`id=E31`） | `https://data.moa.gov.tw/open_detail.aspx?id=E31`<br>`https://www.forest.gov.tw/0004767` | 核對近景與遠景林相分類（天然闊葉林、針闊葉混合林、竹林、人工造林、草生/農耕地），驅動程序化樹種配置與季節色調 |
| **G8** | **經濟部水利署開放資料** | 中央管流域水系／河川區域圖資、水庫蓄水範圍、海岸保護區 | `https://www.wra.gov.tw/cl.aspx?n=4027` | 核對翡翠水庫、北勢溪、得子口溪、蘭陽溪河道寬度與橋下水面高度，以及頭城至壯圍真實海岸線 |
| **G9** | **交通部中央氣象署開放資料平臺** | 日出／日落天文曆、測站即時氣象（新北坪林／宜蘭頭城測站） | `https://opendata.cwa.gov.tw/` | 核對「晨曦日出（太平洋龜山島方向）」、「北宜夕陽（雪山山脈西側）」太陽真實方位與仰角；選用提供「同步真實北宜天氣」模式 |

#### B. 遠景與特殊圖資核對暨 WebGL 2 輕量化繪製矩陣

| 場景圖層 / 特殊圖資 | 目前 v25 狀態 | 主核對來源 | 輔助核對來源 | WebGL 2 輕量化編碼與繪製方式 |
|---|---|---|---|---|
| **近景山坡地形（路廊 ±3–5 km）** | ✅ **v25 雙路線皆已接入 NLSC** | G1（`PHOTO2` + `LUIMAP01/04/05`）＋ DEM | G3（OSM 路網開挖） | `localB64`（Int16 0.1m）＋ `landPngB64`（石牌 46.6 KB / 坪林 ~40 KB RGBA PNG），雙路線皆 `0` 地形穿模 |
| **遠景群山與雪山山脈（30 km 級）** | ✅ **v25 雙路線皆已接入 `wideLandPngB64`** | G1（`PHOTO2` + `LUIMAP01/02/04/05` Z12 100 磚）＋ DEM | G7（林型分布圖） | `wideB64`（Int16 0.1m）＋ `wideLandPngB64`（256×256 PNG，約 30 KB）疊合遠山林相與聚落水系 |
| **蘭陽平原農田格紋與市鎮天際線** | ✅ **v25 已接入實景與夜間燈海** | G1（`PHOTO2` + `LUIMAP01/05`）＋ DEM | G3（頭城／礁溪建物輪廓） | `wideLandPngB64` 驅動 `TERRAIN_FS` 蘭陽棋盤稻田與聚落群，夜間模式（`uNight`）依聚落遮罩點亮頭城／礁溪萬家燈火 |
| **太平洋海面、海岸線與龜山島** | ✅ 已接入高程與 NLSC 水體遮罩 | G1（`LUIMAP04` + `PHOTO2`）＋ G3（`coastline`） | G8（海岸保護區） | 海岸線對齊 `y = 0 m` 水面邊界；龜山島依真實 DEM 與正射圖繪製 |
| **北勢溪、翡翠水庫與橋下河谷** | ✅ **v25 近遠景皆已接入** | G1（`LUIMAP04`）＋ G8（水利署河川/水庫範圍） | G3（`waterway` / `bridge=yes`） | 坪林段近景涵蓋北勢溪、遠景涵蓋翡翠水庫（水域佔比 `21.92%`），`TERRAIN_FS` 驅動水面 Fresnel 反光 |
| **坪林茶園與階梯農地** | ✅ 已接入 NLSC `LUIMAP01` | G1（`LUIMAP01` + `PHOTO2`） | G7（林型非林地遮罩） | `landPngB64` 與 `wideLandPngB64` 驅動等高線茶園梯田條紋著色器 |
| **近遠景森林林相與樹種分布** | 🟡 已接入 NLSC `LUIMAP02`，待接入林型細分 | G7（林業保育署第四次森林資源調查） | G1（`LUIMAP02`）＋ Meta/WRI 1m 樹冠 | 依真實林型切換樟楠闊葉林、竹林、柳杉與芒草坡之 Instanced 葉片貼圖群與樹高 |
| **真實聚落建物、鐵皮屋與電塔** | ✅ 已接入 OSM 建物與台電鐵塔 | G3（OSM `building` + `power=tower`） | G1（`EMAP` / `LUIMAP05`）＋ Overture 3D | 後續可導入 NLSC 3D 建物或 Overture 樓高，強化頭城／礁溪／坪林真實 3D 建築群 |
| **固定測速桿、警 52 與區間測速** | ✅ **v25 已即時抓取警政署 7320 核對** | G6（警政署 `dataset/7320`，即時 1,910 筆） | G4（公路局警 52）＋ G3 | 石牌段核對出 `68.6K(40)`、`69.0K(60)` 與 `56.6K–68.6K` 區間測速（共 10 桿）；坪林段核對出 `38.4K`、`42.2K`（共 8 桿） |
| **省道里程樁號、急彎與限重標誌** | 🟡 依曲率與里程等距配置，待官方資料全量校準 | G4（公路局里程樁號／急彎／限高限重資料集） | G5（TDX 省道路網） | 依公路局 KMZ/CSV 實測樁號將告示牌與柏油「慢／速限40」對齊至真實座標（容許誤差 `< 30 m`） |
| **特殊地標（石牌公園／坪林牌樓／國五雪隧口）** | 🟡 石牌涼亭與 5 橋已建置 | G3（OSM POI）＋ G1（`B5000` / `PHOTO2`） | Panoramax 台灣開放街景 | 依正射圖與開放街景實測尺寸建置坪林牌樓、國五頭城高架與坪林交流道地標 |
| **太陽方位角與選用即時天候** | 🟡 目前為固定預設角度 | G9（中央氣象署天文曆與測站資料） | — | 依北緯 `24.85°–24.94°` 台灣東北角真實日出/日落方位角校正 `TIME_MODES.sunDir` |

#### C. 多源圖資交叉核對與品質稽核流程（Data QA Gate）
1. **統一座標轉換**：所有外部資料（TWD97 `EPSG:3826`、WGS84 `EPSG:4326`、Web Mercator `EPSG:3857`）於離線建置腳本一律轉換至各路線起點為原點 `(0, 0)` 的**區域平面公尺座標系（+X 東、+Y 海拔高程、+Z 南）**。
2. **多源比對檢核**：
   - `OSM` 道路座標與 `NLSC EMAP / PHOTO2` 偏移檢查（平均中心線誤差 `< 5 m`）。
   - `localTerrain` 與 `wideTerrain` 接縫高程誤差檢查，以及路廊全線穿模檢查（必須達成 **0 處地形侵入路面**）。
   - 測速照相桿與省道里程樁號與 `G4 / G6` 官方清單逐筆比對（里程誤差 `< 30 m`），稽核結果自動寫入 `meta.dataAudit` 並顯示於設定頁「世界」分頁底部。
3. **極輕量預算控制**：所有遠景與近景開放圖資皆於 Python 離線前處理轉為壓縮 RGBA PNG 與 Int16 高程網格，執行期**不對外即時呼叫任何政府伺服器**（避免 CORS、限流或離線無法開啟），同時維持全專案單檔離線版體積 `< 2.0 MB`（`v25` 實測 `1.26 MB`）。
4. **資料授權標註**：凡使用台灣政府資料開放平臺與國土測繪圖資，須依「政府資料開放授權條款－第 1 版」於 `README.md` 與設定頁（`#data-source-note`）註明資料來源機關；使用 OpenStreetMap 須保留 `© OpenStreetMap contributors (ODbL)` 標註。

---

### 4.5 實景 3D 建模進階開放平台與圖資調研（v26+ 寫實升級評估）

為進一步推進**近乎實景的 3D 建模**（真實建築屋頂、高精度山壁切坡、真實樹高、地質岩層與街道設施），經調研全球與台灣開放地理與 3D 素材平台，整理可直接導入本遊戲的 **Top 6 開放實景建模平台** 與授權邊界如下：

| 優先序 | 開放平台 / 資料來源 | 資料格式與精度 | 授權條款與取得方式 | 本遊戲實景 3D 建模導入價值 |
|---:|---|---|---|---|
| **1** | **內政部國土測繪中心《多維度國家空間資訊服務平臺（3D 國家底圖）》**<br>https://3dmaps.nlsc.gov.tw/ | 全台 ~440 萬棟 **3D 建物模型（LOD1/LOD2、部分地標 LOD3）**、三維道路模型、51 區實景影像網格；OGC **3D Tiles / I3S / KMZ** | 線上免費瀏覽；大範圍 KMZ / 3D Tiles 供機關團體或專案申請（部分縣市區開放介接） | 直接取代程式方塊屋，取得坪林老街、頭城與礁溪真實建物輪廓與屋頂坡面，離線簡化烘焙為輕量 Instanced 建築網格 |
| **2** | **內政部《數值地形模型加值應用服務（DTM / 空載 LiDAR）》**<br>https://dtm.moi.gov.tw/ | **20m DEM/DSM**（直接開放下載）；**1m 高精度空載 LiDAR DEM/DSM**（線上申請介接） | 20m 為政府資料開放授權第 1 版；1m 依規範申請使用 | 將台9線路廊 ±300m 高程由 20m 提升至 1m–5m LiDAR，真實還原九彎十八拐切坡岩壁、路塹排水溝與路肩護坡，並以 `DSM − DTM` 精準推算建築與樹冠高度 |
| **3** | **Overture Maps Foundation（Buildings & Places）**<br>https://docs.overturemaps.org/guides/buildings/ | 全球統一建物底面、樓高（`height`）、樓層（`num_floors`）、屋頂類型；雲端 **GeoParquet**（整合 OSM＋台灣政府門牌＋AI 航照偵測） | **ODbL / CC BY 4.0**（完全免申請，Python `duckdb` / `overturemaps` CLI 依經緯度框秒抓） | **零門檻即可實作！** 比單純 OSM 補齊大量台灣鄉鎮與山區未標繪民宅與鐵皮屋，可於 `build_*.py` 直接拉取頭城／礁溪／坪林全聚落並擠出真實 2.5D/3D 天際線 |
| **4** | **Meta × WRI《1m Global Canopy Height Maps v2》＋ ESA WorldCover 10m**<br>https://registry.opendata.aws/dataforgood-fb-forestsv2/ | **1m 解析度 AI 全球樹冠高度圖**（Cloud-Optimized GeoTIFF on AWS Open Data）＋ **ESA 10m 全球 11 類地表覆被** | **CC BY 4.0**（免帳號直接由 AWS S3 公開桶下載） | 依真實 1m 樹冠高度自動決定北宜沿線每棵 Instanced 樹木的高度、冠幅與疏密，精準區分低矮茶園／芒草坡／12m 樟楠闊葉林／25m 柳杉林，徹底消除「千篇一律假樹高」 |
| **5** | **Panoramax Taiwan（台灣開放街景）＋ Mapillary / KartaView**<br>https://panoramax.osm.tw | 社群開源 360° 與行車紀錄街景影像 + STAC/REST API（可依北宜座標查詢） | **CC BY-SA 4.0 / 開放街景授權**（無 Google Street View 禁止衍生建模限制） | 可合法擷取北宜沿線實景參考：石牌縣界碑、坪林茶博館牌樓、橋名柱字樣、公車亭樣式、商店招牌與特色彎道護欄，大幅提升台灣在地還原度 |
| **6** | **經濟部地調所《地質雲 GeoCloud》＋ Poly Haven / ambientCG（CC0 PBR 素材）**<br>https://www.geologycloud.tw/ · https://polyhaven.com/ · https://ambientcg.com/ | 地質雲：台灣地層岩性（硬頁岩／四稜砂岩／乾溝層）、順向坡、崩塌潛勢 REST API；Poly Haven / ambientCG：攝影掃描 PBR 貼圖與 3D 物件 | 地質雲：政府資料開放授權第 1 版；Poly Haven / ambientCG：**100% CC0 公眾領域**（免署名可商用） | 地質雲決定山壁裸岩紋理與真實「注意落石」區段；Poly Haven / ambientCG 提供真實攝影掃描的瀝青、濕滑青苔混凝土與頁岩紋理（縮小烘焙進貼圖集僅增數十 KB） |

> **額外高程備援（50 km+ 超遠景）**：**Copernicus DEM GLO-30**（30m，ESA 免費授權需標註來源）與 **JAXA ALOS AW3D30 v4.1**（30m），可無縫補齊 30–80 km 外雪山主峰與中央山脈超遠景輪廓。

#### 授權與架構紅線：為何不直接用 Google Photorealistic 3D Tiles？
- **授權禁止離線與幾何萃取**：Google Maps Platform Map Tiles API 條款明確**禁止離線快取、預抓儲存、重製散布或從 3D Tiles 萃取模型做離線遊戲檔案**，且必須即時連線、綁定計費 API Key 並強制顯示 Google Logo，與本專案「單檔離線 `< 2 MB`、零後端成本、GitHub Pages 靜態託管」定位衝突。
- **兩種實景建模路線分流建議**：

| 維度 | 路線 A：離線烘焙輕量實景（目前主線 `v25` → `v26` 推薦） | 路線 B：即時串流 3D Tiles 實景模式（獨立實驗分支） |
|---|---|---|
| **核心圖資** | Overture 建物 ＋ Meta 1m 樹冠 ＋ 內政部 20m/1m DTM ＋ NLSC PHOTO2/LUIMAP ＋ 地質雲 ＋ CC0 PBR | 內政部 `3dmaps.nlsc.gov.tw` OGC 3D Tiles（或玩家自帶 Key 的 Google/Cesium 3D Tiles） |
| **單檔體積 / 網路** | `< 2.0 MB`、**100% 離線可玩**、手機秒開 | 需全程高速連網串流數百 MB 瓦片、受 API 配額／CORS 限制 |
| **畫面與幀率** | 穩定 60 FPS（支援低階手機）、無融化狀航測破面、可精控動態光影與夜景燈海 | 遠景航測像真度極高，但貼近路面（車高 1.2m）常出現航測貼圖扭曲與電線桿糊化 |
| **導入建議** | **v26 優先實作**：導入 Overture 3D 建物群 ＋ Meta 1m 樹冠高度 ＋ 地質雲岩壁 ＋ 內政部 20m DTM 替換 AWS DEM | 僅作為未來獨立「桌面高階連線實景探索」支線評估，不併入主線離線單檔 |

---

## 5. 純 WebGL 2 渲染管線與著色器規格

### 5.1 單幀多通道渲染流程

```mermaid
flowchart TD
  P0["Pass 0: 1024×1024 方向性太陽陰影貼圖\n(tShadow · 僅日間/晨昏/雨天)"]
  PM["Mirror Pass: 256×96 後方視角 FBO\n(tMirror · 僅第一人稱座艙啟動\n繪製天空/近景地形/路面/鄰近來車)"]
  P1["Pass 1: HDR 主場景 (tScene · RGBA16F)\n天空 → 海面 → 遠近地形(NLSC) → 柏油路面 →\n柏油標字(DECAL) → 路旁設施 → 告示牌(4×5 Atlas) →\nAlpha-Cutout 山林 → 玩家車與雙向車流 → 粒子"]
  P15["Pass 1.5: 真 3D 座艙通道 (同 tScene)\n清除深度緩衝 → 近距投影 (near=0.05, far=6.0) →\n座艙外殼/儀表/後照鏡 → 方向盤+手套 → 排檔桿"]
  P2["Pass 2: 兩階降採樣 Bloom 金字塔\n(tBloom1 ½解析度 → tBloom2 ¼解析度)"]
  P3["Pass 3: 全螢幕後處理合成 (POST_FS)\nLow-Sun 陽光漫射面紗 + 速度動態模糊 +\nACES Filmic 色調映射 + 色彩分級 + Gamma"]
  SP["獨立採證通道 (超速觸發瞬間)\n切換至測速桿 36° 望遠鏡頭重繪完整 3D 場景\n擷取 800×450 舉證照片"]

  P0 --> PM --> P1 --> P15 --> P2 --> P3
  P0 -.-> SP
```

### 5.2 GLSL ES 3.00 著色器一覽（`src/shaders.js`）
| 著色器對 | 職責與關鍵效果 |
|---|---|
| `SKY_VS / SKY_FS` | 程序化大氣散射天空、太陽盤面、星點與夜間山際光暈 |
| `OCEAN_VS / OCEAN_FS` | 太平洋海面法線波紋、太陽鏡面高光與大氣霧融合 |
| `TERRAIN_VS / TERRAIN_FS` | 多頻噪聲山坡覆被、高程/坡度混色、NLSC 四通道地表貼圖（茶園階梯、北勢溪水面反射、聚落） |
| `ROAD_VS / ROAD_FS` | 台灣台9線柏油材質、雙黃線、邊紅線、胎痕、起終點棋盤線、車底 AO、樹冠斑駁光影、PCF 實時陰影、車燈與每 48m 鈉光路燈 |
| `PROP_VS / PROP_FS` | Instanced 路旁物件（反光導標、反射鏡、路燈、電塔、建物、石牌涼亭、門架骨幹） |
| `LEAF_VS / LEAF_FS` | Alpha-Cutout 台灣低飽和度山林（樟樹/相思樹/姑婆芋/芒草），球面柔化法線、微風搖曳、葉緣蠟質反光與背光 SSS 透光 |
| `SIGN_VS / SIGN_FS` | Instanced 8×8（`2048×2048`）台灣道路告示牌，3M 逆反射車燈增強與防頭燈過曝柔化，背面為拉絲鋁板 |
| `DECAL_VS / DECAL_FS` | 世界座標貼合柏油路面標字（`慢`、`速限 40`），帶柏油磨損顆粒與陰影接收 |
| `CAR_VS / CAR_FS` | 多材質車輛 PBR（清漆烤漆、金屬輪圈、深色玻璃、前頭燈/煞車燈/排氣回火自發光） |
| `COCKPIT_VS / COCKPIT_FS` | 真 3D 座艙著色器（皮革微粒法線、前檔/側窗動態陽光掃過、`matId 0..6` 材質、25Hz TFT 螢幕、左右鏡像即時後照鏡） |
| `SHADOW_* / SHADOW_FS` | 靜態路面、Instanced 物件與車輛的深度陰影投射 |
| `FX_VS / FX_FS` | Instanced 公告牌粒子（胎煙、護欄火花、排氣火焰） |
| `FS_VS / BLOOM_DOWN_FS / POST_FS` | HDR Bloom 降採樣、Low-Sun 鏡頭光暈、速度模糊與 ACES Filmic 色調映射 |

### 5.3 六種天候／時段模式（`TIME_MODES`）與車漆（`JDM_PAINTS`）
| 索引 | 名稱 | 夜間係數 (`night`) | 路面濕度 (`wet`) | 降雨 (`rain`) | 霧濃度 (`fogDensity`) | 頭燈 (`headlights`) |
|---:|---|---:|---:|---:|---:|---:|
| 0 | 晨曦日出（預設） | 0.00 | 0.32 | 0.0 | 0.00011 | 0.45 |
| 1 | 北宜夕陽 | 0.12 | 0.25 | 0.0 | 0.00012 | 0.65 |
| 2 | 蘭陽夜景 | 1.00 | 0.78 | 0.0 | 0.00009 | 1.00 |
| 3 | 山嵐濃霧 | 0.15 | 0.92 | 0.0 | 0.00058 | 0.95 |
| 4 | 實景日間 | 0.00 | 0.08 | 0.0 | 0.00008 | 0.05 |
| 5 | 北宜雨天 | 0.28 | 1.00 | 1.0 | 0.00038 | 0.95 |

- **5 種車身烤漆**：`0 灣岸藍`、`1 熊貓白（雙色）`、`2 日落黃`、`3 冠軍白`、`4 赤紅`。

### 5.4 台灣道路告示牌圖集（`8×8 = 64 格`，`2048×2048`，依《道路交通標誌標線號誌設置規則》繪製）與道路設施
- **警告標誌（§23 正等邊三角形：白底、7:90 粗紅邊、黑色圖案 ＋ 標準白底黑框黑字附牌）**：
  - `(0,0)` **警3 連續彎路**、`連續彎路`；`(1,0)` **警6 險降坡**、`險降坡 8%`；`(7,7)` **警5 險升坡**、`險升坡 8%`（依實際坡向自動切換）。
  - `(2,0)` **警46 注意落石**、`注意落石`。
  - `(3,0)` **警1 右彎**、`右急彎 慢`；`(6,7)` **警2 左彎**、`左急彎 慢`（依髮夾彎實際左右轉向自動配置，正反雙向自動鏡像切換）。
  - `(1,1)` **警52 測速取締**（§55-2 官方**白底紅邊正等邊三角形＋黑色相機圖案**＋白底黑字附牌 `前有測速照相`，設於每支測速桿前 185m 雙向）。
- **輔助標誌「輔2」安全方向導引標誌（§134）**：`(4,0)` 右彎 `>`、`(5,0)` 左彎 `<` — 依規定採**直立式 `45×60 cm`（`3:4`）黃底單一粗黑箭頭**（每面僅單一箭頭、無粗黑外框），雙面安裝於急彎外側護欄。
- **禁制標誌（§57–§85 正圓形 ＋ 標準白底附牌）**：`(0,1)` **限5 最高速限 40**（白底紅環黑字 `40`）、`(2,1)` **禁22 禁止超車**（白底紅環＋45° 紅斜線＋左紅車右黑車）、`(3,1)` **遵29 開亮頭燈**（藍底圓形＋白色車頭燈光束）。
- **指示標誌、門架與每 0.5K 三層里程牌**：
  - Row 2–3（Cols 0–3）：路線專屬正／反向綠底距離大牌及「距離終點 1 km」。
  - Row 0（Cols 6–7）＆ Row 4（Cols 0–1）：雙面縣界歡迎門架牌（`56.5K 石牌縣界公園` / `宜蘭縣 頭城鎮` / `新北市 坪林區`）與藍底 `區間測速 平均速率執法 速限40` 門架牌。
  - Row 4（Cols 2–3）：柏油路面白色熱塑標字「**慢**」與「**40 速限**」（4 段細分貼坡）。
  - 其餘 38 專屬格位：每 0.5K 一支真實三層台9線省道里程牌（藍底盾牌 `台 9` ＋ 綠底精準公里數 `37.5K`–`69.5K` ＋ 藍底 `北宜公路 / 宜蘭頭城`），正反雙向配置。
- **台灣公路標準路燈、凸面鏡與護欄反光導標**：
  - **路燈**：台灣省道熱浸鍍鋅圓錐型八角鋼桿 ＋ 5 段優雅弧形單臂彎管 ＋ 流線型鋁合金眼鏡蛇 LED 燈具（僅下方發光，無架空凌亂電線）＋ §17 黃黑反光警示帶。
  - **凸面鏡**：14 邊圓形安全橘外殼 ＋ 上緣遮雨罩 ＋ 銀藍弧面鏡片（無發白方塊）。
  - **護欄反光導標**：緊湊圓形橘色反光片（`Ø13.6cm`）固定於鍍鋅 W 型護欄頂端。

---

## 6. 載具艦隊與真 3D 第一人稱座艙規格

### 6.1 七大載具完整參數表（`src/jdm_car.js` → `VEHICLE_SPECS`）

| 索引 | ID | 中文名稱 | 類型 | 半寬×半長 (m) | 檔位 / 紅線 RPM | 極速 (m/s ≈ km/h) | 基準加速 (`accelBase`) | 最大側向 G (`maxLatA`) | 最大傾角 / 側傾 | 音訊檔 |
|---:|---|---|---|---:|---:|---:|---:|---:|---:|---|
| 0 | `jdm` | JDM 雙門跑車 | 渦輪跑車 / 可甩尾 | 1.04 × 2.40 | 6MT / 8,400 | 52.0 (187) | 4.35 | 9.8 (甩尾 14.0) | 側傾 0.075 rad | `jdm` |
| 1 | `superbike` | 公升級重機 1000cc | 仿賽重機 | 0.48 × 1.12 | 6MT / 14,500 | 59.5 (214) | 6.85 | 11.4 | 壓車 0.76 rad (43.5°) | `superbike` |
| 2 | `scooter` | 150cc 山道速克達 | CVT 機車 | 0.44 × 0.98 | CVT / 9,200 | 30.5 (110) | 4.20 | 9.6 | 壓車 0.62 rad (35.5°) | `scooter` |
| 3 | `suv` | 4x4 越野休旅 | 渦輪休旅 / 可甩尾 | 1.06 × 2.38 | 6AT / 6,600 | 43.0 (155) | 3.35 | 8.6 (甩尾 11.5) | 側傾 0.115 rad | `suv` |
| 4 | `truck` | 台灣藍小貨車 | 輕型發財車 / 可甩尾 | 0.94 × 2.22 | 5MT / 6,200 | 34.5 (124) | 2.85 | 7.9 (甩尾 10.4) | 側傾 0.135 rad | `truck` |
| 5 | `dump` | 6x4 重型砂石車 | 渦輪柴油重車 | 1.28 × 3.85 | 6MT / 2,600 | 29.5 (106) | 1.85 | 6.4 | 側傾 0.125 rad | `diesel` |
| 6 | `bigtruck` | 重型物流大卡車 | 渦輪柴油廂車 | 1.28 × 4.15 | 6MT / 2,600 | 31.5 (113) | 1.72 | 6.0 | 側傾 0.140 rad | `diesel` |

### 6.2 真 3D 第一人稱座艙規格（`src/cockpit3d.js` · v26.0 升級）
- **座標系與客製化坐姿**：以駕駛眼點為原點，車體區域座標 `+X` 右、`+Y` 上、`+Z` 朝前擋風玻璃；附加微幅橫向/縱向 G 力位移、引擎震動與可客製化**座椅高度（`-12..+22 cm`，預設 `+7 cm`）、座椅前後（`-16..+18 cm`，預設 `+4 cm`）、視線俯仰角（`-12°..+6°`，預設 `-4.5°`）與視野廣角 FOV（`54°..84°`，預設 `68°`）**，寫入 `localStorage`（`beiyi_seat_v1`），確保下坡路段清晰看見前方柏油路面與雙黃線。
- **材質編碼（`aMeta.z`）**：`0` 皮革軟質中控台、`1` 麂皮/手套織布、`2` 霧面鋁銀/鍍鉻飾條、`3` 亮面螢幕玻璃、`4` 車身外烤漆（引擎蓋與左右後照鏡外殼連動 `uPaintMain`）、`5` 即時 TFT 數位儀表、`6` 即時鏡像後照鏡。
- **三面即時後照鏡系統（`384×128` 48° 廣角後方 FBO `tMirror`）**：
  - **左側車外後照鏡**（獨立採樣左後方 `[0.01..0.46]` UV）、**中央懸掛車內後照鏡**（採樣正後方 `[0.22..0.78]`）、**右側車外後照鏡**（採樣右後方 `[0.54..0.99]`），皆精準配置於左右 A 柱外側視線 100% 無遮擋區（重型卡車採雙側直立式鍍鉻大鏡）。
- **汽車／貨車座艙組件**：
  - `cabin`：低斜車頭引擎蓋緣（僅 `jdm`/`suv`）、左右 A 柱、車頂篷、全封閉腳踏防火牆、左／中／右三面即時後照鏡、多層次中控台、儀表遮光罩＋內嵌 TFT 螢幕、左右圓形渦輪出風口、8 吋中控螢幕、紅色引擎啟動鈕、3 顆發光空調旋鈕、中央鞍座。
  - `wheel`：32 段立體環狀方向盤（依 `steer × -2.15 rad` 旋轉）＋左手握盤手套。
  - `shifter`：排檔座＋排檔頭＋右手手套，換檔時觸發 `shiftAnim` 前後推拉行程。
- **重機／速克達座艙組件**：
  - 重機：碳纖內罩、薄型車身色側翼整流罩、10 段弧形透明風鏡框、油箱與鋁合金油箱蓋、立體傾斜 TFT 儀表、左右獨立視角雙後照鏡、`wheel` 組件含 CNC 三角台、金色 Öhlins 倒叉＋藍預載蓋、煞車油杯、分離把與雙手賽車手套（依 `steer × 0.28 rad` 偏轉）。
  - 速克達：龍頭外殼、雙圓形鍍鉻左右獨立視角即時後照鏡、內嵌數位時速表與雙手握把。
- **即時 TFT 儀表（`256×128` Canvas，25 Hz）**：GR86 Track Mode 風格 22 格漸變轉速條、大型檔位顯示、數位 `KM/H`、增壓值（`BAR`）或機車傾角（`LEAN °`）。

---

## 7. 車輛物理、起跑／完賽賽制與測速採證系統

### 7.1 120Hz 物理與碰撞規格（`src/physics.js`）
- **加減速特性**：依 `accelBase`、檔位齒比、坡度重力分量（`rf.grade * dir * g`）、空氣阻力與渦輪起壓（`boost`）計算，並回饋車體縱向抬頭/點頭（`pitch`）與鏡頭加速推背感（`accelG`）。
- **轉向手感**：漸進式中心微調轉向曲線（小推量精準修線、大推量滿舵進髮夾），支援 3 段靈敏度 `SENS_LEVELS = [0.72, 1.0, 1.32]`（柔和／標準／銳利）。
- **雨天物理**：降雨時輪胎抓地力衰減 `13%`（`wetGrip = 1 - rain * 0.13`），並同步啟動 `rain-canvas` 擋風玻璃斜雨滴與雨聲。
- **甩尾與計分**：`driftAllow = true` 車種可透過手煞車或高速切入觸發可控側滑（`slip`），累積單次甩尾分數與距離，出彎自動入帳並彈出 `NICE DRIFT` 提示。
- **護欄防卡牆機制**：邊界限制於 `|d| ≤ 4.55 - halfW`，擦撞時只消耗法向侵入速度、產生火花與輕微震動，絕不嵌進山壁或鎖死無法轉向。

### 7.2 賽車起跑燈號與終點完賽流程（`src/main.js`）
- **五燈紅轉綠起跑**：
  - `0.00–2.75 s`：依序點亮 1→5 顆紅燈（`0.55 / 1.25 / 1.95 s` 階段推進），`launchHold = true` 鎖定車輛原地煞停，**允許玩家踩油門拉高轉速與渦輪蓄壓**（收油可觸發排氣回火）。
  - `2.75–3.75 s`：五燈齊轉綠燈 `GO!`，解除煞車鎖定並開始累計 `runTime`。
- **終點衝線與結算**：
  - 跨越終點線後觸發 `FINISH!` 棋盤橫幅、播放完賽號角、車輛平順減速滑行至靠右停妥、切換至**電影感 360° 環繞勝利鏡頭**。
  - 彈出完賽成績卡，依正規化路線長度計算評級：`normT < 340s → S+`、`< 460s → S`、`< 620s → A`、其餘 `B`。
  - 最佳紀錄自動寫入 `localStorage`（鍵值：`beiyi_best_<routeId>_<fwd|rev>`）。

### 7.3 固定測速照相與舉證相簿系統
- **測速點佈設（v25 已即時對接內政部警政署 `dataset/7320` 核對）**：支援正向與反向雙向偵測，前方 `175 m` 顯示雷達距離預警橫幅：
  - 石牌⇄頭城（**10 支**）：`56.6K–67.3K` 區間測速代表點 8 支（限速 `40`）＋ 警政署 7320 實測固定桿 `68.6K(40)`、`69.0K(60)`。
  - 坪林⇄石牌（**8 支**）：警政署 7320 實測點 `38.4K(40)`、`42.2K(40)` ＋ 北宜沿線測速點 `44.5K(40)`、`46.7K(40)`、`49.0K(40)`、`51.3K(40)`、`53.6K(40)`、`55.5K(50)`。
- **超速判定與台灣罰鍰分級**：超過速限即觸發雙閃光燈動畫與快門聲；超速 `< 20 km/h` → `NT$1,800`、`20–39 km/h` → `NT$2,400`、`≥ 40 km/h` → `NT$12,000`。
- **真實測速桿視角採證**：超速瞬間不截手機畫面，而是以**路旁測速桿鏡頭位置與 36° 望遠鏡頭 FOV** 執行一次獨立 3D 渲染（含完整玩家車體，不含 HUD），合成 `800×450` 違規採證照（附里程、日期時間、實測/限速、罰鍰與案件編號），最多保留 24 張。
- **舉證相簿與燈箱**：支援縮圖瀏覽、全螢幕互動縮放（`1.0x–4.0x` 按鈕／滾輪／雙指捏合／拖曳平移）與一鍵下載儲存至手機。

---

## 8. 雙向 NPC 交通 AI 與車隊規格

### 8.1 車流與隨機車隊組成
- 每趟行程隨機在 5 個錨點生成台灣北宜特色車隊：`重機跑山車隊`（4 台重機）、`砂石聯隊`（3 台 6×4 砂石車）、`速克達團騎`（4 台 150 速克達）、`JDM 晨跑車隊`（3 台 JDM）、`大貨車物流隊`（大貨/藍小貨混編），並搭配雙向各級獨行車輛。

### 8.2 嚴格交通不變量（Invariants）
1. **絕對不互相穿越**：同車道車流依行進方向排序，依據車隊/獨行設定動態跟車距離（`minGap` / `followGap`），前方遇慢車或玩家阻擋時主動煞停並亮煞車燈，並有硬性 2D 非重疊夾緊保護。
2. **NPC 絕對不倒車**：每次更新後強制檢核 `(tc.s - prevS) * dir >= 0` 與 `tc.speed >= 0`。
3. **對向禮讓 5 秒靜止鎖**：若玩家與對向 NPC 發生碰撞或車頭對峙倒車（`phys.v < -0.15`），該對向 NPC 進入 `oncomingHoldTimer = 5.0 s` 完全煞停狀態（玩家開始倒車時自動刷新滿 5 秒），絕不往前頂撞倒車中的玩家。
4. **機車／重機同車道超車（絕不跨雙黃線）**：
   - 僅兩輪載具（`isMoto`）可超越同車道較慢的兩輪載具（含玩家機車）於同車道內側（`d = ±1.00–1.02 m`）或外側（`±3.06 m`），硬性防護 `minAbsD = halfW + 0.44 m` 確保車身內緣永遠不跨越雙黃線 `d = 0`。
   - 超車完成後進入 `postPassBoostTimer`（6s）加速拉開距離，並施加 `14–18s` `overtakeCooldown` 防止與被超車輛反覆互換左右。
   - **重機隨機加速爆發**：NPC 公升級重機會隨機進入爆發加速段（最高約 `29.8 m/s ≈ 107 km/h`），增添山道動態感。
5. **窄縫閃車碰撞箱**：玩家與 NPC 擦身判定採 `0.92×` 車長、`0.80×` 雙車半寬和，允許技術玩家緊貼車縫順暢超車。

---

## 9. 程序化 Web Audio 聲學規格（`src/audio.js`）

- **6 種專屬引擎諧波**：使用 `createPeriodicWave` 建構柔和燃燒諧波（`jdm`、`superbike`、`scooter`、`suv`、`truck`、`diesel`），取代刺耳鋸齒波。
- **主引擎訊號鏈**：3 層振盪器（主點火頻率＋二次諧波＋正弦超低音）→ `WaveShaperNode`（`tanh` 軟削波 2x 超採樣）→ 低頻擱架 EQ（130Hz）→ 排氣共振峰 EQ（320Hz）→ 轉速連動低通濾波 → 主動態壓縮器（`DynamicsCompressorNode`）。
- **環境與事件音效層**：
  - 粉紅噪聲進排氣氣流聲（油門耦合）。
  - 渦輪帶通空氣捲動聲（`1850 Hz`）＋收油洩壓 BOV 聲＋排氣回火爆音。
  - 輪胎側滑尖叫聲、雨天車頂雨刷噪聲、測速照相快門聲、起跑倒數嗶聲（紅低音／綠高音）與完賽勝利號角。

---

## 10. 操控介面（UI/UX）、賽車流程與測試 API（v26.0）

### 10.1 賽車遊戲啟動載入與選單流程（`gamePhase` 狀態機）
1. **啟動載入畫面（`loading`）**：顯示台9線品牌主視覺、動態進度條與真實分階段載入提示（WebGL 2 管線 → 1:1 地形與 NLSC 圖資 → 7 款 3D 車輛與座艙 → 著色器暖機），完成後平滑淡入主選單。
2. **主選單（`menu` · 即時 3D 展示背景）**：背景以 3D 環繞鏡頭實景展示停駐於北宜公路上的出賽載具，左側提供：
   - **出賽配置總覽卡**（載具、塗裝、路線、方向、天候、預設視角）
   - **`▶ 開始行駛`**（進入起跑倒數與行駛畫面）
   - **`🏎 車庫與坐姿設定`**：7 款載具與性能條（極速／加速／過彎／煞車）、5 種塗裝，支援一鍵切換「`🚘 車外 3D 展示` ⇄ `👁 座艙坐姿預覽`」，拖曳座椅高度／前後／俯仰角／FOV 滑桿即可即時預覽路面與左右後照鏡。
   - **`🗺 路線與天候設定`**：選擇石牌九彎十八拐／坪林茶鄉、正向／反向、起跑里程點、6 種天候與車流／測速開關。
   - **`📸 測速紀錄與操控設定`**：查看違規相簿與操控設定。
3. **行駛中防誤觸鎖定（`playing`）**：
   - 行駛中頂部 HUD 僅保留非破壞性功能（相簿、橫屏、小地圖、視角、暫停 `⏸`），**完全移除**行駛中一鍵換車、換路線、掉頭重來按鈕，並鎖定 `G`/`N`/`B`/`R`/`1`–`5` 等破壞性快捷鍵。
   - **暫停選單（`⏸` / `Esc`）**：僅開放非破壞性微調（坐姿與視角即時調整、操控／音效、測速相簿），「重新起跑」需兩段式點擊確認，更換車種或路線須點「`🏠 主選單`」返回車庫。

### 10.2 四種攝影機視角（快捷鍵 `C`）
| 模式 | 名稱 | 說明 |
|---:|---|---|
| 0 | 追尾視角 | 依車體尺寸自動調整距離與高度，支援加速拉遠與山壁防穿模 |
| 1 | 真 3D 第一人稱座艙（預設） | 渲染 3D 內裝＋即時 TFT 儀表＋**左／中／右三面即時後照鏡**＋客製化坐姿高低/前後/俯仰/FOV；重機過彎自動傾角 `44%` |
| 2 | 引擎蓋／車頭視角 | 依載具精準定位（平頭貨車不穿幫內壁） |
| 3 | 前保桿貼地視角 | 位於車頭水箱罩正前方 `+0.14 m`，無遮擋速度感 |

### 10.3 行動裝置觸控與桌面快捷鍵
- **無狀態硬體多指觸控引擎（`src/main.js`）**：於觸控裝置上每次 `touchstart/move/end/cancel` 直接依據系統原生 `e.touches` 結合 `liveTouches` 追蹤表重建左右區狀態，徹底解決放開油門時誤清除左轉／右轉／搖桿的問題；內建觸控除錯條與 WebView `touchcancel` 偵測提示。
- **3 種左側轉向模式**：`2D 類比搖桿（預設，上下亦可控油門/煞車）`、`虛擬方向盤`、`左右方向鍵`。
- **輔助開關**：`強制橫屏`、`智慧自動油門（進髮夾自動收油，觸控裝置預設開啟）`、`AI 自動巡航（碰操控立即接手）`、`雙向車流`、`測速舉發`、`小地圖`。
- **桌面鍵盤快捷鍵**：

| 按鍵 | 行駛中功能 | 主選單功能 |
|---|---|---|
| `W / S` 或 `↑ / ↓` | 油門 / 煞車（倒車） | — |
| `A / D` 或 `← / →` | 左轉 / 右轉 | — |
| `Space` | 手煞車（甩尾） | — |
| `C` | 切換 4 種視角 | — |
| `V` / `M` | 開關 AI 巡航 / 靜音 | — |
| `Esc` | 開啟／關閉暫停選單 | 返回主選單首頁 |
| `Enter` / `G` / `P` / `T` | **行駛中鎖定（防誤觸重來）** | 開始行駛 / 換車 / 換漆 / 換天候 |

### 10.4 自動化驗證與除錯 API（`window.__beiyi`）
提供給無頭 Chrome / Playwright 測試腳本直接控制狀態：
- 物件參照：`phys`、`world`、`specs`、`traffic`、`audio`
- 流程與坐姿：`getGamePhase()`、`openMainMenu(sub)`、`setGaragePreview(mode)`、`setSeat(patch)`、`startDrive()`
- 場景控制：`switchRoute(id)`、`getRouteId()`、`setVehicle(i)`、`setDirection(d, jump)`、`setTime(i)`、`setCam(i)`、`setSector(s)`、`setAuto(v)`、`setRadar(v)`
- UI 與相簿：`setTab(t)`、`openMenu(v)`、`openPhotos(i)`、`openLightbox()`、`closePhotos()`、`getPhotos()`、`getTickets()`、`triggerFlash()`
- 步進驗證：`stepTraffic(dt)`、`getMotoOvertakes()`、`getMotoPlayerOvertakes()`、`startCountdown()`、`stepStart(dt)`、`stepFinish(dt)`、`getStartState()`、`getFinishState()`

---

## 11. 建置、驗證與部署標準作業

```bash
# 1. JS 模組語法檢查
cd /home/antigravity/beiyi-touge
node --check src/glx.js src/shaders.js src/jdm_car.js src/road_world.js \
             src/physics.js src/audio.js src/cockpit3d.js src/main.js

# 2. 重新打包單檔離線版（dist/beiyi_touge_standalone.html）
python3 scripts/bundle_html.py

# 3. 啟動本地無快取預覽（僅供開發與無頭 Chrome 測試）
python3 scripts/serve_nocache.py 8199

# 4. 推送至 GitHub Pages（約 1 分鐘生效）
git add index.html src/ scripts/ dist/beiyi_touge_standalone.html SPEC.md
git commit -m "v26: <本次更新摘要>"
git push origin main
```

**上線前必過檢核清單（Definition of Done）**：
- [ ] `node --check` 全模組 0 語法錯誤。
- [ ] `scripts/bundle_html.py` 成功輸出單檔離線包且體積合理（`< 2.0 MB`）。
- [ ] 無頭 Chrome（SwiftShader WebGL 2）載入模組版與單檔版皆 `ERRORS: 0`。
- [ ] 所有新增或修改之近景、遠景與特殊圖資均已通過第 4.4 節開放平台（NLSC / OSM / 政府開放資料）座標核對、0 破圖稽核與授權標註。
- [ ] 關鍵畫面（新功能、UI、3D 視角、告示牌/地形/遠景）皆已截圖並目視確認無破圖、遮擋或錯位。
- [ ] `index.html` 版本號與 `?v=` 快取清除參數已同步遞增。

---

## 12. 已知技術債與二次開發建議藍圖

### 12.1 目前程式碼技術債追蹤
- ~~1. **`bigtruck` 3D 座艙鍵名對齊**~~ → ✅ **`v25` 已修復**（`src/cockpit3d.js` 已改為 `'bigtruck'` 並加入高聳貨車外後視鏡與平頭中控）。
- ~~4. **石牌段與雙路線遠景開放資料核對**~~ → ✅ **`v25` 已完成**（雙路線皆已接入 NLSC 近景 `landPngB64` ＋ 30km 遠景 `wideLandPngB64` ＋ 蘭陽夜景燈海 ＋ 翡翠水庫遠景 ＋ 警政署 7320 即時測速核對 ＋ 設定頁授權標註）。
1. **清理舊版 2D SVG 座艙模組**：`src/cockpits.js`（21 KB）已由 `cockpit3d.js` 取代，後續確認不需要退回 2D 座艙後可從 `index.html` / `main.js` / `bundle_html.py` 移除以節省打包體積。
- ~~2. **擋風玻璃雨刷 3D 化**~~ → ✅ **`v31.0` 已完成**（所有封閉車室載具皆改以 3D 曲面膠合玻璃網格 `ck.glassMesh` ＋ `WINDSHIELD_VS`/`WINDSHIELD_FS` GPU 同步雙雨刷與刮水扇區即時繪製）。

### 12.2 建議後續擴充方向（Roadmap）
- **實景 3D 建模進階升級（`v26` 建議優先，見第 4.5 節）**：
  - 導入 **Overture Maps Buildings**（免費 GeoParquet，補齊頭城／礁溪／坪林真實 3D 建物與高度）。
  - 導入 **Meta × WRI 1m 樹冠高度圖** ＋ 農業部林型圖，依真實樹高控制北宜林相。
  - 導入 **經濟部地質雲 GeoCloud** 岩性分布與 **Poly Haven / ambientCG CC0** 攝影掃描 PBR 貼圖。
  - 導入 **內政部 20m DTM/DSM** 與 **Panoramax 台灣開放街景** 核對地標（坪林牌樓、石牌縣界碑、國五雪隧頭城高架）。
- **路線 3 擴充**：新店碧潭 (`12K`) ⇄ 坪林 (`37.4K`)（沿用第 4.2 節 `ROUTE_DATA` Schema 與第 4.4 節多源開放圖資管線，納入翡翠水庫近景，完成「新店 → 坪林 → 石牌 → 頭城」完整台9線北宜全段）。
- **遊玩黏著度機制**：幽靈車（Ghost Replay）紀錄對戰、區間測速平均車速計算挑戰、山道分段計時（Sector Splits）、成就系統與車輛簡易改裝（懸吊/渦輪/煞車）。
- **畫面進階寫實化**：3D 擺動雨刷＋擋風玻璃雨滴折射、山谷雲海分層霧與高解析度中控台動態導航小地圖貼圖。

---

## 11. v28.0 全 7 車種實車參考外觀與獨立 3D 內裝建模規格

| 車種 ID | 實車參考原型 | 車外 3D 建模重點（`src/jdm_car.js`） | 車內 3D 座艙重點（`src/cockpit3d.js`） | 專屬動態儀表主題（`updateCluster`） |
| :--- | :--- | :--- | :--- | :--- |
| `jdm` | **Toyota GR86 / JDM 雙門跑車** | 8 站寬體曲面車殼、整合式鴨尾＋鵝頸式斜切 GT 尾翼、雙出圓管鈦合金尾管（含暗色內孔）、流線後視鏡與暗色輪拱內襯 | 跑車低坐姿皮革儀表台、A 柱渦輪增壓錶、換檔撥片、機械甩尾手煞車、紅光空調旋鈕＋紅色引擎啟動鍵 | **GR86 Track Mode OLED**：22 格頂部轉速條＋黃色巨型檔位＋青色時速＋渦輪 BOOST 壓力 |
| `superbike` | **Yamaha YZF-R1** | 4 站曲面雙氣泡燻黑風鏡、雙層定風翼、圓管金色 Öhlins 倒叉＋雙前煞車碟、錐形 Akrapovič 鈦合金排氣管、圓管流線騎士與護膝滑塊 | 3 層立體油箱＋防滑貼、CNC 上三角台＋金色防甩頭、左右手把開關總成（紅色熄火鈕）、透明煞車油杯、煞車拉桿護弓 | **MotoGP 賽車 TFT**：10 顆頂部換檔指示燈＋14.5K 轉速條＋動態傾角 `LEAN` 方向指示＋`TCS/PWR` |
| `scooter` | **SYM DRGBT 158** | 4 站銳利 V 型龍頭斜板＋定風翼、分離裸把、雙層運動座墊、圓管上繞排氣管＋雙黃色圓管避震、圓管直立騎士 | 銳利龍頭翼片儀表罩、外露 CNC 裸把座、青色發光 Keyless 旋鈕＋台味摺疊掛鉤、雙煞車油缸與左右開關總成 | **DRGBT 高反差運動 LCD**：青/橘背光數位時速＋CVT 轉速條＋油量格＋即時轉速 |
| `suv` | **Suzuki Jimny JB74** | 倒角方正車身、經典 5 孔直瀑水箱罩＋雙圓形頭燈、圓管鋼製防撞桿＋右 A 柱涉水呼吸管、A/B/C/D 柱框架、車頂圓管行李架＋4 圓霧燈、**車尾圓形全尺寸備胎** | 垂直方正高視野儀表台、副駕金屬螺栓粗把手、雙方形儀表外框、中控頂部越野水平儀、經典撥片開關排、**雙排檔桿（主排檔＋4WD 加力箱 2H/4H/4L）**、方正引擎蓋邊角 | **Jimny 雙圓指針＋4WD 儀表**：雙圓類比指針（轉速＋時速）＋中央橘色 `4H / 4WD` 檔位小螢幕 |
| `truck` | **中華菱利 CMC Veryca A190（台灣藍發財車）** | 4 站斜頭平頭車廂、圓管後視鏡支架、圓管鋼製龍門防撞架、壓紋貨斗側板＋綁貨拉帶＋後擋泥板 | 平頭貨車無引擎蓋極致近距前檔、**外露車身同色烤漆藍 A 柱與門框**、淺灰硬質塑膠平面中控、副駕台味藍白面紙盒、1-DIN 綠光收音機＋3 排手動橫向冷氣滑桿、細長高腳排檔桿、細握把 2 輻商用方向盤 | **Veryca 經典雙圓商用指針**：白字紅針時速表＋轉速表＋復古綠光里程 `184K` |
| `dump` | **Hino 700 6x4 重型砂石車** | 4 站斜頭重卡車頭＋3 橫條鍍鉻水箱罩、圓柱琥珀車頂警示燈、雙圓管直立鍍鉻排氣煙囪、圓柱柴油箱＋雙儲氣筒、**車斗前方油壓舉升缸**、分離式雙後輪 | 高挑全景前檔＋**車頂雙置物箱與 CB 無線電台**、環抱式商用中控、6 顆發光翹板開關、**黃/紅八角氣壓煞車拉閥**、黃黑警示 PTO 傾卸舉升拉桿、大口徑 4 輻卡車方向盤＋鍍鉻高腳分檔桿＋雙鏡片西岸大後視鏡 | **重型柴油卡車雙圓＋氣壓儀表**：0–3000 柴油轉速表＋時速表＋中央 `HI/LO` 檔位＋`AIR PSI` 雙氣壓條＋`PTO` |
| `bigtruck` | **Fuso Super Great 6x4 物流大卡車** | 4 站斜頭重卡車頭＋**3 站曲面車頂導流罩**、冷凍機組、壓紋鋁合金高車廂＋雙橫桿側防捲架＋後輪泥板、4 根圓管鍍鉻門鎖桿＋橡膠防撞塊、分離式雙後輪 | 高挑長途物流座艙＋車頂置物箱與數位行車紀錄器、氣壓煞車拉閥＋發光翹板開關、**副駕翼面 GPS 派遣與 `-18°C` 冷凍溫控平板**、鍍鉻飾條 4 輻大方向盤＋雙鏡片西岸後視鏡 | **重型柴油物流儀表**：0–3000 柴油轉速表＋時速表＋`HI/LO`＋`AIR PSI` 雙氣壓條＋`-18C` 冷凍監控 |

### 11.1 v29.0 Low-Sun 級光影反射、細分無破圖載具、擬真雨天與 OSM 台灣精細建築規格

1. **即時動態環境立方體貼圖反射（參考 `lovisdotio/low-sun`）**：
   - `src/glx.js` 新增 `makeEnvCube(gl, 64, useHDR)` ＋ `ENV_CUBE_FACES`，`src/main.js` 新增 `renderEnvCubePass()`（首幀／跳點／切換天氣與路線時全 6 面刷新，移動時每幀輪替更新 1 面並呼叫 `generateMipmap`，靜止或車庫展示時完全跳過零耗損，僅繪製天空／海面／遠景地形／道路／建築，綁定於 `TEXTURE8` / `uEnv`）。
   - `CAR_FS`（`src/shaders.js`）全面升級為 Low-Sun 雙層金油金屬漆著色器：銳利金油反射 `textureLod(uEnv, R, 0.22)` ＋ 廣角金屬底漆反射 `lod 2.85`、視角偏色翻轉（color flip）、微觀金油橘皮法線微擾、`gPx` 抗鋸齒金屬雪花（flakes）、門縫與引擎蓋縫隙微倒角高光、雨天車身／玻璃 3D 凝結水珠（`waterBeads`）、放射狀棱鏡尾燈光學、垂直條紋頭燈透鏡、胎壁筋線與高速漸隱胎紋、車削鍛造輪圈與高速動態模糊、燒藍鈦合金排氣管與散熱煞車碟。
   - `COCKPIT_FS` 同步接入 `uEnv` 即時反射至車頭引擎蓋、後視鏡外殼、鍍鉻飾條與中控玻璃螢幕。
2. **全 7 車種高精度細分與 0 破圖建模（`src/jdm_car.js`）**：
   - `makeBuilder()` 新增 **Catmull-Rom 縱向曲線細分 ＋ Chaikin 剖面圓角細分**（`addLoft`）、**實體輪拱凹槽雕刻（`arches`）**（徹底消除輪胎穿出葉子板破圖）、**水密倒角方塊（`addBevelBox`）**與 **平滑徑向法線圓柱（`addCylinderX`/`addCylinderZ`）**。
   - 全車系升級 28–32 邊平滑圓肩輪胎、立體管狀內凹輪輻、煞車碟與卡鉗、以及錯開共面間隙的車頂/玻璃/燈殼/貼飾（消除 Z-fighting 破圖）。
3. **擬真雨天模擬系統（全 6 大面向升級）**：
   - **濕滑柏油與積水漣漪（`ROAD_FS`）**：輪轍與路緣積水池、毛細潮濕暗環、動態雨滴同心圓漣漪法線微擾、積水即時 `uEnv` 立方體反射，以及隨視角縱向拉長的濕地路燈／頭燈／紅色尾燈倒影光柱。
   - **多層不規則雨絲與頭燈背散射（`POST_FS` + `drawRain`）**：遠／中景不規則陣風雨幕加上近景分層變長變寬雨絲，進入頭燈光錐自動提亮背散射。
   - **3D 輪胎水霧與前車尾流（`src/physics.js` + `src/main.js`）**：粒子上限提升至 `260`，依車速與雨量從玩家輪胎與前方 95m 內 NPC 車流噴起真實水花與重卡霧氣尾流。
   - **擋風玻璃與安全帽面罩光學雨滴（`drawRain`）**：新增撞擊水花微環、表面張力蜿蜒不規則水痕（歷史軌跡折線）、滑落水滴吞併融合（coalescing）、雨刷前緣推進水膜波紋、以及機車低速安全帽下巴起霧（隨車速升高自動散去）。
   - **雨天陰沉色調（`POST_FS`）**：動態降低晴朗曝光與太陽耀光，強化冷灰陰雨色偏與濕面高光 Bloom 光暈。
   - **雨天聲學（`src/audio.js`）**：區分封閉車室悶雨聲 vs 機車安全帽清脆打擊聲，並新增隨「車速 × 雨量」連動的濕地輪胎劃水嘶嘶聲（`sprayFilter`/`sprayGain`）。
4. **OSM 實址精細台灣建築與地標重建（`src/road_world.js` + `BUILDING_VS`/`BUILDING_FS`）**：
   - 依既有真實 OSM 建築座標、方位角與樓高（石牌段 98 棟＋坪林段 157 棟），以專屬 `BUILDING_FS` 實尺公制程序化立面著色器搭配 4 類立體台灣建築原型重建：
     - **台灣透天厝**：二丁掛磁磚格線、外推陽台與女兒牆、頂樓綠鐵皮加蓋、屋頂不鏽鋼圓柱水塔＋腳架、冷氣室外機、樓層窗格＋台灣鐵窗＋室內視差亮燈＋玻璃反射、一樓鐵捲門或亮燈店面。
     - **坪林/頭城騎樓街屋**：內縮一樓騎樓圓柱、採光罩遮雨棚、橫式與突出直式發光台灣招牌、頂樓紅鐵皮加蓋與雙水塔。
     - **山區浪板鐵皮屋/茶廠**：雙斜坡浪板屋頂＋法線凹凸紋＋輕微鏽蝕、雨棚、滑門與屋頂通風球。
     - **現代山景農舍/民宿**：石材基座、大面玻璃觀景陽台與斜瓦屋頂。
   - 同步精修**台電高壓輸電鐵塔**（錐形四腳＋全 4 面交叉 X 型鋼構斜撐＋3 層桁架橫擔與礙子串）及**石牌縣界公園**（雙層金面棧台涼亭、木欄杆、鋼管遮雨棚攤販與雙層石座紀念碑）。

### 11.2 v30.0 主角跑車 Nissan GT-R R35 NISMO `.glb` 實車建模與內外統一座艙規格

1. **離線 GLB 拆件與優化管線（`scripts/build_gtr_r35_glb.mjs` → `assets/cars/nissan_gtr_r35.glb`）**：
   - 來源採實尺公制 **Nissan GT-R R35 NISMO**（`4.777m × 2.164m × 1.383m`、軸距 `2.762m`），離線解碼 Draco 並轉換至遊戲座標系（`+X` 右、`+Y` 上、`+Z` 前、輪胎貼地 `yMin = 0`），輸出標準非壓縮 glTF 2.0 二進位檔（**2.97 MB / 178,476 三角面**，執行期 **0 Draco / 0 Three.js 依賴**）。
   - 拆分為 12 個可獨立驅動之標準 glTF 節點：`body_opaque`（車體與 1:1 完整實車內裝）、`glass_windshield`（前擋玻璃）、`glass_other`（側窗/後窗/燈殼）、`steering_wheel`（R35 NISMO 麂皮三幅方向盤含紅 12 點定位環、GT-R 徽章、碳纖換檔撥片，軸心 `[-0.352, 0.858, 0.398]`）、`wheel_FL/FR/RL/RR`（四輪鍛造鋁圈＋熱熔胎，隨車速轉動與前輪轉向）及 `brake_FL/FR/RL/RR`（固定式打孔 Brembo 煞車碟＋金色卡鉗）。
   - 補足高精細近距座艙細節：圓拱 NISMO 紅縫線儀表罩、霧黑中控 MFD 遮光罩、4 顆 16 邊圓形渦輪出風口、低重心碳纖維中央鞍座（含 3 顆 R-Mode 設定撥片、紅色引擎啟動鈕、6DCT 排檔座）、無框霧黑車內後視鏡與全包覆深炭灰麂皮車頂內篷。
2. **零依賴純 WebGL 2 GLB 載入與著色（`src/glb_car.js` + `src/shaders.js`）**：
   - `GlbCarModel` 直接解析 glTF 2.0 Binary bufferViews／accessors 並對應 14 組語意材質（`0..13`，新增 `10: nismo_red` 紅縫線與下擾流飾條、`11: interior_dark` 麂皮內裝、`12: piano_black`、`13: caliper_gold` 金色卡鉗）。
   - 車外視角透過 `uGlassPass` 菲涅耳半透明隔熱玻璃（`alpha ∈ [0.28, 0.90]`）直接透視真實 R35 車室座椅、方向盤與儀表；陰影通道（Pass 0）直接由 GLB 車體與四輪投射即時陰影。
3. **車外與第一人稱座艙 100% 統一渲染（`src/main.js` Pass 1.5 + `src/cockpit3d.js` `jdm_r35`）**：
   - 第一人稱（含車庫坐姿預覽）直接於真實 R35 駕駛眼位（`[-0.352 * mirrorX, 1.135, -0.255]`）渲染**同一組 `GlbCarModel` 車體與旋轉方向盤**（關閉前擋玻璃以保持絕對清晰），緊接疊加 `jdm_r35` 即時自發光螢幕與後照鏡（無第二次清深度）：
     - 左半圖集（`matId = 9`）：**R35 NISMO 紅底轉速表＋340 km/h 時速表＋R-MODE 檔位**。
     - 右半圖集（`matId = 10`）：**經典 Polyphony Digital GT-R 中控 MFD**（即時渦輪增壓錶、油門開度、ATTESA E-TS AWD 前後扭力分配、油水溫與動態 G 值儀）。
     - 左／中／右即時後照鏡完全齊平於 R35 GLB 原生後視鏡框內，並支援左駕（`uMirrorX = +1`）／右駕（`uMirrorX = -1`）鏡像且螢幕文字自動維持由左至右正向可讀、雨刷與雨滴嚴格裁切於 R35 前擋內框。
   - 單檔離線版（`dist/beiyi_touge_standalone.html`，**1.45 MB < 2.0 MB**）注入 `window.__BEIYI_STANDALONE__ = true` 自動回退純程式網格，維持 `0` 主控台錯誤。

### 11.3 v31.0 Strada ＋ Low Sun 融合五大核心架構升級規格

1. **3D 曲面膠合前擋玻璃 ＋ GPU 同步雙雨刷 ＋ 儀表反光 ＋ 蜘蛛網裂紋（`src/cockpit3d.js` + `src/shaders.js` `WINDSHIELD_VS`/`WINDSHIELD_FS`）**：
   - `buildCurvedWindshieldMesh(gl, ws)` 依各封閉載具（`jdm`、`jdm_r35`、`suv`、`truck`、`dump`、`bigtruck`）真實前擋四角建立 `16×10` 帶 `2.6cm` 弧度之 3D 膠合前擋網格（`ck.glassMesh`，`Uint32Array` 索引），於 Pass 1.5 結尾啟用 Alpha 混合精準繪製於車室內框（零滲漏至儀表台或 A 柱；機車安全帽面罩與車外雨絲仍保留 `drawRain` 2D 層）。
   - `WINDSHIELD_FS` 採 Strada 物理著色：四周黑色陶瓷網點邊框（frit）、頂部藍綠遮陽漸層條、晴天中控台冷氣出風口內側反光、雙支 GPU 同步實體雨刷臂＋與 `wiperCycle` 1:1 數學對齊的 `wipeArc()` 刮淨清晰扇區、隨車速由重力下流轉為氣流上滑的雙層光學水珠（`glassDrops`），以及重擊碰撞即時生成的蜘蛛網狀前擋龜裂紋。
2. **即時鈑金塑性凹折 ＋ 露鋁底漆刮傷 ＋ 四輪獨立胎壓／爆胎物理 ＋ `R` 鍵瞬修（`src/physics.js` + `CAR_VS`/`CAR_FS` + `index.html`）**：
   - `VehiclePhysics` 新增 `registerImpact()` 與 `repair()`，紀錄雙碰撞槽位 `hitSlots[0..1]`、`bodyWear`、`glassCrack`、`scrapeSide` 與四輪獨立 `tyrePressure[4]` / `tyreLeak[4]` / `tyreFlat[4]`。撞擊護欄或對向車流時觸發緩慢漏氣，高側向 G 過彎可演變為側壁爆胎，產生單側方向盤拉偏、滾阻上升與底盤震動；畫面頂部顯示可點擊紅底警示膠囊 `#damage-pill`（按 `R` 或點擊立即修復）。
   - `CAR_VS` 以 `applyDent()` 對受撞區域頂點做實時塑性凹陷與法線重算（自動排除車輪與方向盤），`CAR_FS` 於受創處疊加底漆刮痕、金屬裸鋁反光與車外前擋蜘蛛網龜裂；NPC 車流與後照鏡通道自動歸零傷害 Uniform 以避免狀態污染。
3. **濕地平面積水鏡射（`tRoadMirror`）＋ Strada 細節柏油／護欄反光導標／路肩落葉帶（`src/main.js` + `ROAD_FS` + `src/road_world.js`）**：
   - 新增 `384×216` 濕地平面反射通道 `renderRoadMirrorPass()`（`TEXTURE9` / `uRoadMirror`），於雨天／濕地（`tm.wet > 0.24`）以路面高度鏡像相機渲染天空、路燈、建築、樹冠與玩家車輛，於 `ROAD_FS` 依積水厚度與菲涅耳係數與環境立方體貼圖平滑融合（高速行駛每 2 幀更新一次兼顧 FPS）。
   - 升級 `ROAD_FS` 多尺度骨材顆粒、雙輪轍拋光暗帶、路肩沙礫、抗鋸齒（`fwidth`）微剝落熱塑標線、以及每 `8m` 紅／琥珀雙色護欄反光導標；`src/road_world.js` 沿雙側路緣（`±3.72..4.24m`）批次實例化金褐色山道落葉堆（`fallenLeaves`）。
4. **座艙封閉空間聲學濾波 ＋ 爆胎橡膠拍打擬音（`src/audio.js`）**：
   - `AudioEngine` 新增封閉車室聲學濾波鏈（`cabinLP` 玻璃高頻衰減＋`3.71ms / 8.43ms` 左右聲道車室早期反射延遲 `cabinRefGain`），進入封閉載具第一人稱時自動切換真實車室音場（機車與車外維持開闊直達聲）；爆胎後依 `phys.wheelSpin` 轉速頻率即時合成「啪啪啪」橡膠拍地擬音（`flapFilter` / `flapGain`）。
5. **動態像素預算自適應解析度 ＋ `P` 鍵電影級 360° Bokeh 景深拍照模式（`src/glx.js` + `POST_FS` + `src/main.js` + `index.html`）**：
   - `ensureTargets()` 引入 Strada 式像素上限預算（行動裝置 `1.28 MP`／桌機 `2.56 MP`）並以 EMA 幀耗時（`emaFrameMs`）於高速行駛時平滑調整 `renderScale`（`0.74..1.0`），停車／主選單／拍照模式瞬間還原 `1.0` 原生滿解析度；`tScene` 附加可讀 `DEPTH_COMPONENT24` 深度貼圖（`tScene.depthTex`）。
   - 新增 `P` 鍵與頂欄 `📷` 拍照模式：暫停物理並隱藏全部駕駛 HUD／虛擬按鍵／小地圖／起跑燈，支援滑鼠拖曳 360° 環繞＋滾輪縮放、即時焦距 FOV／散景光圈（`f/1.4–f/16`）／對焦距離滑桿、切換天候、16-tap 黃金角深度感知 Bokeh 景深著色（`POST_FS` `uPhotoDof`，非拍照模式零耗損），並可一鍵下載無損 PNG 照片。
   - 單檔離線版（`dist/beiyi_touge_standalone.html`，**1.50 MB / 1536.1 KB < 2.0 MB**）於主站與單檔模式皆通過無頭 Chrome 驗證（`MAIN_ERRORS: 0`、`STANDALONE_ERRORS: 0`）。

### 11.4 v32.0 1:1 實境路廊（階段 1）與 Strada ＋ Low Sun 賽車遊戲載入／選單／流程重構規格

1. **1:1 實境階段 1 — 高解析 NLSC `PHOTO2` 外部 WebP 瓦片串流（`scripts/build_hd_tiles.py` → `assets/tiles/*_photo.webp`）**：
   - 由本機快取之台灣國土測繪中心 `PHOTO2` ＋ `LUIMAP01/04/05` 重新雙線性採樣輸出無糊化、無色階壓縮之 **`1024×1024` RGBA WebP** 實景航照圖（`shipei_photo.webp` `130.7 KB`、`pinglin_photo.webp` `130.2 KB`，相較內嵌預覽解析度提升 16×～64×）。
   - `BeiyiWorld._createLandTex()` 立即繪製內嵌 `landPngB64`（確保首幀與單檔離線版零延遲），於線上模式非同步升級至 `1024×1024` WebP 並啟用 `LINEAR_MIPMAP_LINEAR` 與最高 `8×` 非等向過濾（Anisotropic Filtering）。
2. **1:1 實境階段 1 — 路廊 `±54m` 高密陡岩切坡網格 ＋ OSM 變寬避車彎／實名橋樑（`src/corridor_meta.js` + `src/road_world.js` + `src/physics.js` + `src/shaders.js`）**：
   - `scripts/build_hd_tiles.py` 將真實 OSM 停車場／觀景台／加油站（石牌段 8 處含石牌縣界公園停車場與金面棧台、坪林段 3 處含台灣中油與水柳腳停車場）與實名橋樑（坪林橋、石𥕢橋、青山橋、碧湖橋、湖底橋、金面溪橋、二城高架橋）對位至每樁道路里程 `src/corridor_meta.js`。
   - `BeiyiWorld._buildRoadMesh()` 支援逐樁動態左右路寬（`halfWL`/`halfWR`，石牌停車場平順展開至 `9.25m` 並於 `ROAD_FS` 繪製停車格標線、路樹自動外移避開避車彎）；橋樑區段自動切換為台灣公路**紐澤西水泥護欄**（`stype = 5`，含每 `4m` 接縫與每 `6m` 黃黑斜紋反光導標）；`JdmPhysics.maxLateralD()` 同步查詢 `world.sampleRoadBounds(s)` 使避車彎與觀景台可真實駛入停靠。
   - `BeiyiWorld._buildCorridorMesh()` 沿雙路線生成 `39,600～50,832` 三角面高密 `±54m` 路廊切坡網格（山側 `60°` 階梯岩壁、谷側斷崖、橋下溪谷深切，並內建 `16m` 空間雜湊確保九彎十八拐髮夾彎零穿模）；`TERRAIN_FS` 新增三向碎裂台灣頁岩／砂岩層理、岩縫陰影、法線凹凸與潮濕青苔斑塊。
3. **Strada ＋ Low Sun 賽車遊戲啟動載入、斜切主選單與進場流程（`index.html` + `src/main.js`）**：
   - **電影級啟動畫面（`#loading-screen`）**：以半透明頂底漸層暗角直接透視即時暖機中的 3D 北宜實景，左上配置斜切 `ROADWAY` 賽車字標、右上顯示實景地標牌（`石牌縣界公園 · 金面大觀 / 56.5K · 海拔 539M`）、左下提供完整按鍵導覽列、右下顯示 `2px` 賽車金斜切進度條與百分比。
   - **Strada 斜切碳纖左欄主選單與互動 360° 賞車（`#main-menu`）**：以 `skewX(-9deg)` 斜切碳纖漸層取代傳統方盒側欄，保留右側 62% 完整透亮賞車視窗；新增 `#mm-orbit-pad` 支援滑鼠拖曳 360° 環繞賞車＋滾輪縮放、右上即時麵包屑條（`#mm-breadcrumb`）、右下主機按鍵提示（`#mm-hints`）、鍵盤 `↑`/`↓`/`Enter`/`Esc` 操作、斜切金屬烤漆色票，以及路線分頁即時 **Canvas 海拔高度剖面圖（`#route-elev-map`）**（標示海拔曲線、藍色實名橋樑與菱形觀景台）。
   - **流暢進場鏡頭轉場**：點擊 `▶ 立即發車 · DRIVE` 時擷取當下賞車相機位姿，於 `0.82s` 內以三次方緩動平滑俯衝進入駕駛視角並同步點火啟動引擎音效。
   - 單檔離線版（`dist/beiyi_touge_standalone.html`，**1.54 MB / 1572.8 KB < 2.0 MB**）於主站與單檔模式均驗證 `0` 主控台錯誤。

### 11.5 v33.0 四大核心升級同版發布（GT-R R35 1:1 外觀內裝精修 ＋ 電影級 256px 全場景車體光影 ＋ 《越嶺》雜誌風主選單 ＋ 一鍵甩尾／鐘擺過彎與動態追尾攝影機）

1. **GT-R R35 NISMO 1:1 實車比對外觀與內裝重建（`scripts/build_gtr_r35_glb.mjs` → `assets/cars/nissan_gtr_r35.glb`、`src/glb_car.js`、`src/cockpit3d.js`）**：
   - **專屬分層節點消除內外穿模**：將頂篷內襯、內 A 柱包邊與儀表細節移入獨立 `interior_only` 節點，徹底消除前擋外頂緣黑板凸出；靜態外雨刷與外後照鏡鏡片移至 `wipers_ext` 節點，第一人稱自動改由 GPU 曲面動態雨刷與即時反射左右後照鏡接手。
   - **1:1 外觀瑕疵全數修齊**：修正 C 柱烤漆缺角、對稱乾碳纖尾翼左右端板、非自發光霧白後車牌（matId `14`）、深紅寶石聚碳酸酯尾燈外罩（matId `15`）＋ 經典雙圓 LED 後燃器燈環（matId `6`），保留前擋風玻璃 100% 原始未簡化曲面並平滑車身曲面法線（總面數 `187,584 tris`、`3.16 MB`）。
   - **1:1 實車 R35 NISMO 座艙精雕**：重雕三輻 NISMO 方向盤（12 點鐘紅標、消光鋁鑲片、盾型 GT-R 徽章、曲面鎂合金 `- / +` 換檔撥片），重構中控瀑布流（內凹 MFD 遮光罩、雙出風口與紅色雙黃燈鍵、三顆金屬旋鈕冷氣控制、三顆 R-Mode 設定撥桿、紅色 Engine Start 鍵、6DCT 排檔座），儀表與 Polyphony Digital MFD 升級至 **1024×256 HD** 解析度；同步修正夜間模式 `TEXTURE3` 深度圖回饋迴圈導致車景消失問題。
2. **電影級車體光影與 256×256 全場景即時環境反射探針（`src/main.js` + `src/shaders.js`）**：
   - 將車身環境探針 `tEnvCube` 由 `64×64` 升級為 **`256×256` HDR 立方體貼圖**（解析度提升 16×，消除車頂與後檔鋸齒倒影），並在 `renderEnvCubePass()` 完整繪製近景地形、高密岩壁切坡（`corridorTerrain`）、護欄／路燈／標誌（`props`）、周邊建築（`buildings`）與北宜山林樹冠（`foliage`），同時嚴格解除 `TEXTURE8`/`TEXTURE9` 綁定並重綁 `TEXTURE3` 陰影深度圖，達成 **0 WebGL 警告**之真全場景動態倒影。
   - `CAR_FS` 導入物理雙波瓣 **Cook-Torrance GGX** 車漆著色（清漆層 `rough = 0.042` ＋ 金屬鋁粉底漆 `rough = 0.24` ＋ 三角度金屬色偏 Flop ＋ 菲林高光壓縮肩部 ＋ 接地與輪拱腔體 AO ＋ 半球天光／柏油反光差），並以 `uInteriorPass` 避免夜間路燈橘光倒映滲入座艙鋁件。
3. **《越嶺 | RIDGELINE》滿版日系雜誌風山道主選單（`index.html` + `src/main.js`）**：
   - 全新滿版 `.is-home` 主畫面：左上品牌紅點識別（`● 北宜 | BEIYI TOUGE`）、右上賽道編號與快速切換（`01 / 02 ─── 切換賽道 [TAB]`，切換時不再誤觸起跑五燈）、左側跨平台不重疊直排襯線主標題（`[宜蘭] 九彎下坡賽 / 九彎十八拐 / BEIYI NINE BENDS` 或 `[新北] 坪林茶鄉山道 / 坪林山道 / PINGLIN · HWY 9`）與行內 `[T]` 天候／`[L]` 方向選擇器（亮紅點標記）、右側留白完整展示後 3/4 英雄構圖 GT-R R35 與最佳紀錄／車款銘牌、底部紅線高光 `開始挑戰 ENTER ───→` 與 `[G] 車庫與坐姿`／`[H] 操作與設定`／`[M] 音效開` 快捷列；支援鍵盤 `Tab`/`T`/`L`/`G`/`H`/`M`/`Enter` 與滑鼠自由 360° 拖曳賞車。
4. **一鍵甩尾 ＋ 鐘擺過彎（Pendulum Chaining）＋ 動態外彎延遲追尾與呼吸式 FOV 攝影機（`src/physics.js` + `src/main.js`）**：
   - **一鍵起飄與鐘擺連續過彎**：按 `Space` 或 `Shift`（或觸控「甩尾」鈕）於 `v > 7.5 m/s` 即可一鍵觸發穩態滑移角（`0.24–0.56 rad`）並降低帶油甩尾速度損耗；甩尾中反打方向盤越過中心點即自動觸發**鐘擺過彎鞭擊加速（`pendulumBoost`）**，提供快速換邊滑移、排氣回火與 `+350` 額外甩尾加分，回正出彎觸發扭力彈射（`exitSurge`），同步將胎煙粒子優化為雙軌飄逸薄煙（不遮擋車體）。
   - **彈性追尾攝影機與 FOV 縮放節奏**：跟車視角（`camMode === 0`）實作彈簧阻尼偏航延遲（`camYawLag` 過彎自然擺向外彎展現車尾動態與出彎路線）、細微地平線傾角（`camRollDyn`），以及節奏感彈性 FOV 呼吸（`camFovDyn`：煞車壓縮 `-3.6°` → 甩尾張開 `+5.0°` → 鐘擺展開 `+2.5°` → 出彎彈射 `+6.2°`），並保留路壁與切坡安全淨空。
   - **全線驗證**：單檔離線版（`dist/beiyi_touge_standalone.html`，**1.60 MB / 1601.7 KB < 2.0 MB**）與主站雙雙通過無頭 Chrome 實機截圖與遙測驗證（`MAIN_ERRORS: 0`、`STANDALONE_ERRORS: 0`、`WEBGL_WARNINGS: 0`）。

### 11.6 v33.1 車身輪廓反光反鋸齒（Toksvig Specular AA ＋ FXAA）與全套次選單《越嶺》風格統一

1. **消除車身輪廓過閃與鋸齒閃爍（`src/shaders.js` `CAR_FS` / `waterBeads` / `POST_FS` ＋ `src/main.js`）**：
   - **法線變異高光抗鋸齒（Toksvig / Kaplanyan Specular AA）**：於 `CAR_FS` 依螢幕空間法線導數（`dFdx(N)`、`dFdy(N)`）計算 `nVar` / `edgeCurv`，於保桿氣壩、引擎蓋散熱孔與車身折角自動放寬 GGX 粗糙度並拉高 256px 環境貼圖採樣 Mip LOD（`baseLod`），同時對掠射輪廓菲涅耳施加 `rimCalm` 滾降，徹底消除 1 像素輪廓發白與雨天水珠閃爍；夜間路燈反光條紋限定夜間（`uAtmo.y > 0.22`）以避免白天雨天噪點。
   - **HDR 感知 FXAA 邊緣平滑（`POST_FS` `sampleFxaa`）**：於後處理階段傳入 `uTexel` 並以 Reinhard 壓縮亮度執行 HDR-safe FXAA（拍照模式對焦清晰車體同步受惠，不影響背景景深散景），大幅平滑手機與桌機畫面的車身輪廓、頭燈與標線鋸齒。
2. **全套次選單與彈窗統一為《越嶺 | RIDGELINE》風格（`index.html` ＋ `src/main.js`）**：
   - 將「車庫與坐姿（`#mm-garage`）」、「路線與海拔（`#mm-route`）」、「操作與暫停設定（`#drawer`）」與「拍照模式列（`#photo-bar`）」全面移除舊版黃色斜切與圓角樣式，統一為深曜石黑底、精簡襯線標題、朱紅頂底細線高光、朱紅選中狀態與滑桿、朱紅海拔剖面圖（`drawRouteElevationProfile`）與右上紅點麵包屑條。
   - 單檔離線版（`dist/beiyi_touge_standalone.html`，**1.61 MB < 2.0 MB**）與手機直向雨天／桌機全次選單皆通過無頭 Chrome 驗證（`MAIN_ERRORS: 0`、`STANDALONE_ERRORS: 0`、`WEBGL_WARNINGS: 0`）。

---

## 附錄：二次開發需求變更單（可直接複製修改後交辦開發）

```markdown
### 變更目標版本：v26
- **變更模組**：[ ] 路線/地形  [ ] 遠景/實景3D開放圖資  [ ] 3D座艙/載具  [ ] 物理/手感  [ ] NPC交通  [ ] UI/操控  [ ] 音效/光影  [ ] 玩法/賽制
- **指定核對開放平台**（如涉及地圖/遠景/3D實景建模）：
  - [ ] NLSC 國土測繪圖資（PHOTO2 / EMAP / LUIMAP / 3dmaps 3D 建物）
  - [ ] 內政部 20m / 1m LiDAR DTM & DSM（data.gov.tw / dtm.moi.gov.tw）
  - [ ] Overture Maps（3D 建物輪廓與樓高）/ OpenStreetMap（Overpass API）
  - [ ] Meta × WRI 1m 樹冠高度 / 林業保育署（林型圖）/ 地質雲（岩性與崩塌）
  - [ ] 公路局 / TDX / 警政署（里程、警52、測速點）/ 水利署 / 氣象署
  - [ ] Panoramax 台灣開放街景 / Poly Haven & ambientCG（CC0 PBR 貼圖）
- **需求項目**：
  1. （描述想新增或修改的具體功能與預期行為）
  2. （可附上參考截圖或數值目標）
- **驗收標準**：
  - [ ] ...
  - [ ] 開放圖資座標核對通過且 0 地形穿模
  - [ ] Chrome 實機驗證 0 錯誤且截圖無破圖
- **是否同步推送 GitHub Pages**：[x] 是 / [ ] 僅先本地驗證
```
