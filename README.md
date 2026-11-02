# CGMS / AGP 判讀工具

這個資料夾提供一個可部署到 GitHub Pages 的 CGMS / AGP 互動網站，用於連續葡萄糖監測（CGM/CGMS）報告的本機解析、圖表、臨床分析、飲食調整重點與治療建議。

另有 native iOS SwiftUI 版本位於 `ios/CGMSNative`，提供 Files picker 匯入 LibreView CSV、App Intents / Shortcuts、AGP 摘要與本機臨床建議。

## 網站功能

- 上傳 LibreView CSV，於瀏覽器本機解析 FreeStyle Libre 2 glucose readings。
- 自動計算 active days、capture percent、average glucose、GMI、TIR、TBR、TAR、CV。
- 產生 glucose trend、AGP percentile band、TIR/TBR/TAR 圖表。
- 輸入治療藥物、insulin、CKD/透析背景、三餐時間與飲食/運動線索。
- 以規則式邏輯輸出可能原因、飲食調整關鍵點、治療建議與可複製臨床報告。
- 可下載匿名 JSON 摘要；不預設上傳或儲存 PHI。

## v2.2 規則修正（2026-11-02）

- 懷孕：空腹門檻改為 95 mg/dL（ADA 2026 15.8），不再套用非孕期 80-130 的 basal 滴定目標。
- T1D 與懷孕：TAR 偏高時不再建議 GLP-1 RA、SGLT2 抑制劑，改為 insulin 與 AID 方向。
- 未填 basal 而睡前到清晨下降 ≥50：不再提示 overbasalization。
- 高齡/高風險目標加入 TAR >180 <50%（ADA 2026 §6），引用更新為 ADA 2026。

## v2.1 教學分頁（2026-11-02）

- 新增分頁：示範病例 6 例（`#cases`）、考題 20 題（基礎 10、高階 10，`#quiz`）、心智圖（`#map`）。內容與合成資料產生器都在 `teach.js`。
- 病例用固定種子產生 14 天合成讀值，AGP 與指標由 `core.js` 即時算出，文字中的數字以函式帶入；「帶入工作台」走與 CSV 相同的流程。
- 內容依 ADA Standards of Care 2026 與 International Consensus on TIR 2019 查證，出處列於心智圖分頁。

## v2.0 除錯與優化（2026-10-25）

- 修正：mmol/L 檔案原本血糖值變成 undefined（所有指標 NaN），現自動換算 mg/dL。
- 修正：DD-MM-YYYY、分號/Tab 分隔、`上午/下午`、LibreView US `hh:mm AM/PM` 日期；改為手動解析，iOS Safari 不再無法讀取 `YYYY-MM-DD HH:mm`。
- 修正：Scan 值與 15 分鐘 Historic 重複計入（掃描越多的時段權重越高）；現只補 Historic 空缺。
- 修正：資料完整率改依實際讀值間隔（Libre 15 分、Dexcom 5 分）計算。
- 修正：90 天匯出檔改預設取最近 14 天（可選 30/90/全部）。
- 修正：已計算但從未使用的空腹高血糖；手動模式沿用舊 CSV 型態；報告漏掉安全警訊；分享檔案永久留在 Cache Storage。
- 目標族群：一般 / 高齡高風險（CKD G4-5、透析自動套用，TIR >50%、TBR <1%）/ 懷孕 63-140 mg/dL。
- 新增：metformin、HbA1c 與 GMI 比對、overbasalization（睡前到清晨降 ≥50）、午餐前低血糖、PD/移植、藥物規則（metformin eGFR、SGLT2 透析、GLP-1+DPP-4、SU 於 CKD）。
- 圖表：5 段 TIR 堆疊、AGP 5-95% 帶並對齊小時中點、斷線顯示感測器空窗、日期刻度；離線 app shell。

測試：

```bash
~/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/bin/node test-core.js
~/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/bin/node test-ui.js
~/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/bin/node test-teach.js
```

iOS 原生版（`ios/CGMSNative`）尚未同步 v2.0 規則。

## 手機資料取得

手機瀏覽器不能在未經使用者動作下直接掃描或讀取 FreeStyle Libre 2 / LibreView App 或 Downloads 內的資料。這是 iOS/Android 與瀏覽器的隱私沙盒限制。

v1 支援兩種手機流程：

1. 從 LibreView 匯出 CSV，回到網站點選「上傳 LibreView CSV」。
2. 將網站安裝成 PWA 後，從手機檔案或分享選單把 CSV 分享到「CGMS AGP」，網站會接收後自動解析。

PDF、手機截圖與 OCR 留待後續版本。

## Native iOS 版

```bash
open ios/CGMSNative/CGMSNative.xcodeproj
```

iOS 版功能：

- SwiftUI 原生介面。
- Files picker 匯入 LibreView CSV。
- 本機 AGP 指標計算與規則式判讀。
- 治療藥物、CKD/透析背景與臨床報告。
- App Intents / Shortcuts：開啟 CGMS 判讀、匯入 CGMS 資料、查看最近 AGP 摘要。

目前這台環境只有 Command Line Tools，無法用 `xcodebuild` 建置 iOS target；請在安裝完整 Xcode 的 Mac 上開啟專案並選擇 iOS Simulator 或實機執行。

## 判讀順序

1. 確認資料品質：建議至少 14 天、CGM active time >=70%。
2. 先看安全性：TBR <70 mg/dL 與 <54 mg/dL 是否超標。
3. 再看整體控制：TIR 70-180 mg/dL、TAR >180 與 >250 mg/dL。
4. 再看波動：CV 是否 >36%。
5. 最後對照 AGP 曲線時段：夜間、空腹、早餐後、午餐後、晚餐後、睡前。

## 常用目標值

| 指標 | 一般成人常用目標 |
| --- | --- |
| TIR 70-180 mg/dL | >70% |
| TBR <70 mg/dL | <4% |
| TBR <54 mg/dL | <1% |
| TAR >180 mg/dL | <25% |
| TAR >250 mg/dL | <5% |
| CV | <=36% |

高齡、CKD、透析、反覆低血糖、低血糖感知不良或多重共病病人，目標需個別化，通常先放寬降糖強度並優先避免低血糖。

## 使用核心判讀

```bash
/Users/YHTseng/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/bin/node test-core.js
```

本機預覽：

```bash
python3 -m http.server 4173
```

部署目標：

```text
https://github.com/yht5582-source/cgms
https://yht5582-source.github.io/cgms/
```

可在其他程式中呼叫：

```js
const { analyzeAgp } = require("./core");

const result = analyzeAgp({
  profile: {
    diabetesType: "type 2 diabetes",
    kidneyContext: "CKD G4",
    therapy: ["basal insulin", "sulfonylurea"],
  },
  metrics: {
    activeDays: 14,
    capturePercent: 88,
    averageGlucose: 168,
    gmi: 7.3,
    tir70to180: 54,
    tbrBelow70: 5.2,
    tbrBelow54: 1.3,
    tarAbove180: 40,
    tarAbove250: 9,
    cv: 41,
  },
  patterns: {
    nocturnalLow: true,
    fastingLow: true,
    postBreakfastSpike: true,
    postDinnerSpike: true,
    lateEveningHyperglycemia: true,
  },
});
```

## 需要補上的資料

- AGP 圖或 CGM 匯出 CSV。
- 監測天數、active time、平均血糖、GMI、TIR、TBR、TAR、CV。
- 三餐、點心、含糖飲料、水果、運動與睡眠時間。
- 藥物與 insulin：品項、劑量、服藥/施打時間、是否漏藥。
- CKD stage、eGFR、透析日/非透析日、低血糖症狀與處置。

## 參考

- International Consensus on Time in Range, Diabetes Care 2019.
- American Diabetes Association Standards of Care: Glycemic Goals and Hypoglycemia.
