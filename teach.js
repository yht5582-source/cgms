// CGMS 教學模組 v2.2：示範病例（合成資料）、考題、心智圖。
// 病例的指標與 AGP 全部由 core.js 從合成讀值算出，文字中的數字以函式帶入，不手寫。
(function (root) {
  const core = root.AgpCore || (typeof require !== "undefined" ? require("./core.js") : null);

  // ---------- 合成 CGM 資料（固定種子，每次相同） ----------
  function mulberry32(seed) {
    let a = seed >>> 0;
    return () => {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function gauss(rand) {
    return Math.sqrt(-2 * Math.log(rand() || 1e-9)) * Math.cos(2 * Math.PI * rand());
  }

  function interpBase(points, hour) {
    const pts = [...points, [points[0][0] + 24, points[0][1]]];
    const h = hour < points[0][0] ? hour + 24 : hour;
    for (let i = 1; i < pts.length; i += 1) {
      if (h <= pts[i][0]) {
        const t = (h - pts[i - 1][0]) / (pts[i][0] - pts[i - 1][0]);
        return pts[i - 1][1] + t * (pts[i][1] - pts[i - 1][1]);
      }
    }
    return pts[pts.length - 1][1];
  }

  function mealRise(dt, rise, tau) {
    if (dt < 0) return 0;
    if (dt < 1) return rise * Math.sin((dt * Math.PI) / 2);
    return rise * Math.exp(-(dt - 1) / tau);
  }

  const DAYS = 14;
  const START = [2026, 9, 12]; // 2026-10-12（週一）到 10-25（週日）

  function genReadings(spec) {
    const rand = mulberry32(spec.seed);
    const readings = [];
    let ar = 0;
    for (let day = 0; day < DAYS; day += 1) {
      const dayDate = new Date(START[0], START[1], START[2] + day);
      const mod = spec.dayMod ? spec.dayMod(dayDate.getDay()) : {};
      const offset = gauss(rand) * (spec.sdDay || 0) + (mod.offset || 0);
      const meals = spec.meals.map((meal) => ({
        at: meal.at + gauss(rand) * 0.25,
        rise: Math.max(0, meal.rise * (mod.riseScale?.[meal.name] ?? 1) * (1 + gauss(rand) * (spec.sdMeal ?? 0.2))),
        tau: meal.tau || 1.4,
      }));
      const dips = [...(spec.dips || []), ...(mod.dips || [])]
        .filter((dip) => rand() < dip.prob)
        .map((dip) => ({ at: dip.at + gauss(rand) * 0.5, depth: dip.depth * (0.8 + rand() * 0.4), width: dip.width }));
      for (let slot = 0; slot < 96; slot += 1) {
        const hour = slot / 4;
        ar = 0.93 * ar + gauss(rand) * (spec.sdAr ?? 5);
        let glucose = interpBase(spec.base, hour) + offset + ar;
        meals.forEach((meal) => { glucose += mealRise(hour - meal.at, meal.rise, meal.tau); });
        dips.forEach((dip) => { glucose -= dip.depth * Math.exp(-((hour - dip.at) ** 2) / (2 * dip.width ** 2)); });
        if (spec.gap && day === spec.gap.day && hour >= spec.gap.from && hour < spec.gap.to) continue;
        readings.push({
          timestamp: new Date(START[0], START[1], START[2] + day, Math.floor(hour), (slot % 4) * 15),
          glucoseMgDl: Math.round(Math.max(40, Math.min(420, glucose))),
          source: "synthetic",
        });
      }
    }
    return readings;
  }

  // ---------- 六例示範病例 ----------
  const CASES = [
    {
      id: "breakfast",
      lv: "基礎",
      title: "清粥早餐的單一尖峰",
      tag: "T2D · 口服藥 · 飲食優先",
      spec: {
        seed: 11,
        base: [[0, 126], [6, 116], [11, 140], [15, 104], [18, 128], [22, 134]],
        meals: [{ name: "b", at: 7.6, rise: 150, tau: 5.4 }, { name: "l", at: 13.1, rise: 26 }, { name: "d", at: 18.6, rise: 38 }],
        sdDay: 6,
        sdAr: 5,
        gap: { day: 6, from: 2, to: 7 },
      },
      profile: { diabetesType: "type 2 diabetes", kidneyContext: "", hba1c: 7.6, therapy: ["metformin", "DPP-4 inhibitor"], notes: "metformin 1000 mg BID、sitagliptin 100 mg QD", lifestyle: "早餐 07:30 清粥配肉鬆、醬菜；午晚餐便當，飯量半碗" },
      meals: { breakfast: "07:30", lunch: "13:00", dinner: "18:30" },
      hx: "58 歲女性，T2D 6 年，BMI 27，eGFR 78。使用 metformin 1000 mg BID 與 sitagliptin 100 mg QD。HbA1c 7.6%。每天 7 點半吃清粥配肉鬆、醬菜。她說：「午晚餐都有控制，不懂糖化血色素為什麼沒下來。」",
      steps: [
        { q: "這份資料可以用來判讀嗎？", a: (c) => `可以。戴滿 ${c.m.activeDays} 天，資料完整率 ${c.m.capturePercent}%，符合 14 天、70% 的標準。GMI ${c.m.gmi}% 與 HbA1c ${c.p.hba1c}% 相差 ${c.gap}%，兩者大致相符。`, s: "ADA 2026 §6 CGM 指標表" },
        { q: "主要問題集中在哪裡？", a: (c) => `TBR <70 為 ${c.m.tbrBelow70}%，沒有低血糖要先處理。TIR ${c.m.tir70to180}% 未達標，但高血糖不是全天性的：早餐前 ${c.pt.meals.breakfast.baseline} → 餐後 1-3 小時 ${c.pt.meals.breakfast.postMeal} mg/dL，午餐後只到 ${c.pt.meals.lunch.postMeal}。空腹平均 ${c.pt.fastingAverage}，基礎血糖沒有問題。`, s: "Battelino 2019 判讀順序" },
        { q: "下一步怎麼做？", a: () => "先改早餐，不必加藥：清粥改為定量的全穀雜糧，並加入蛋白質與蔬菜，兩週後用同一時段比較 AGP。空腹已達標，加 basal 無法解決早餐尖峰，還會增加夜間低血糖風險。若早餐調整後仍未達標，可把 DPP-4 抑制劑換成 GLP-1 RA，兩者不併用。", s: "ADA 2026 §5、9.18" },
      ],
      trap: "工具只看到時段，不知道吃了什麼。「清粥」要靠飲食紀錄確認。工具也會列出「可評估 GLP-1 RA、SGLT2 抑制劑」，那是 TAR 偏高時的通則；本例高血糖集中在單一餐，順序上先處理飲食。",
      take: "先問高血糖發生在哪個時段，再決定改飲食或加藥。",
      expect: (c) => c.pt.postBreakfastSpike && !c.pt.postLunchSpike && !c.f.hasHypoglycemia && c.f.lowTir && c.m.tbrBelow70 < 1 && !c.pt.fastingHigh && Math.abs(c.gap) < 0.5,
    },
    {
      id: "overbasal",
      lv: "進階",
      title: "空腹漂亮，HbA1c 卻高",
      tag: "T2D · Basal · Overbasalization",
      spec: {
        seed: 23,
        base: [[0, 180], [3, 112], [5, 104], [8, 112], [12, 158], [17, 160], [21, 175]],
        meals: [{ name: "b", at: 8.1, rise: 78 }, { name: "l", at: 12.6, rise: 70 }, { name: "d", at: 18.2, rise: 132, tau: 2.6 }],
        dips: [{ at: 3.8, depth: 62, width: 1, prob: 0.45 }],
        sdDay: 20,
        sdAr: 13,
        sdMeal: 0.35,
        gap: { day: 9, from: 13, to: 16 },
      },
      profile: { diabetesType: "type 2 diabetes", kidneyContext: "", hba1c: 8.4, therapy: ["basal insulin", "metformin"], notes: "glargine 46U HS（0.66 U/kg）、metformin 1000 mg BID", lifestyle: "體重 70 kg；晚餐外食為主，飯後看電視不活動" },
      meals: { breakfast: "08:00", lunch: "12:30", dinner: "18:00" },
      hx: "66 歲男性，T2D 15 年，體重 70 kg，eGFR 62。Glargine 46U 睡前（0.66 U/kg），metformin 1000 mg BID。HbA1c 8.4%。病人每天早上驗血糖都不錯。前次門診紀錄寫著「HbA1c 未達標，考慮 basal 再加量」。",
      steps: [
        { q: "HbA1c 高、空腹又好，矛盾在哪裡？", a: (c) => `空腹平均 ${c.pt.fastingAverage} mg/dL，但睡前平均 ${c.pt.bedtimeAverage}，整夜下降 ${Math.abs(c.pt.overnightChange)} mg/dL。GMI ${c.m.gmi}%，與 HbA1c 相差 ${c.gap}%。只驗早上會看到一天中最好的時段，晚餐後的高血糖完全看不到。`, s: "ADA 2026 9.26" },
        { q: "哪些訊號指向 overbasalization？", a: (c) => `睡前到清晨下降 ≥50 mg/dL（本例 ${Math.abs(c.pt.overnightChange)}）、有低血糖（TBR <70 ${c.m.tbrBelow70}%，半夜 0-6 點有 ${c.m.timeWindows.nocturnal.below70Percent}% 的讀值 <70）、變異偏大（CV ${c.m.cv}%），basal 也已達 0.66 U/kg。basal 正在代替不足的餐時覆蓋。`, s: "ADA 2026 §9、9.26" },
        { q: "處方怎麼改？", a: () => "不加 basal，反而要減量（工具建議 10-20%），先把夜間低血糖處理掉，同時補上餐後覆蓋：加 GLP-1 RA 或 GIP/GLP-1 RA，或晚餐前 prandial insulin。晚餐份量與飯後活動也一起檢視。之後用 AGP 確認夜間曲線是否變平。", s: "ADA 2026 §9 Combination Injectable Therapy" },
      ],
      trap: "≥50 mg/dL 是提示訊號，不是診斷。工具只能依差值與填寫的藥物提示，無法確認機轉；第 6 例有同樣的夜間下降，但病人根本沒有打 basal。",
      take: "空腹達標而 HbA1c 未達標，下一步是找餐後高血糖，不是繼續加 basal。",
      expect: (c) => c.pt.overnightDrop && c.pt.postDinnerSpike && c.pt.nocturnalLow && !c.pt.fastingHigh && c.f.lowTir && Math.abs(c.gap) < 0.7 && c.m.cv > 36,
    },
    {
      id: "t1d-hypo",
      lv: "進階",
      title: "HbA1c 7%，夜裡卻反覆低血糖",
      tag: "T1D · MDI · 高變異",
      spec: {
        seed: 37,
        base: [[0, 150], [3, 118], [6, 128], [9, 145], [13, 140], [18, 135], [22, 165]],
        meals: [{ name: "b", at: 7.6, rise: 145, tau: 1.3 }, { name: "l", at: 12.6, rise: 110, tau: 1.3 }, { name: "d", at: 18.6, rise: 140, tau: 1.4 }],
        dips: [{ at: 3.4, depth: 66, width: 1.05, prob: 0.55 }, { at: 16, depth: 60, width: 0.7, prob: 0.3 }],
        sdDay: 22,
        sdAr: 14,
        sdMeal: 0.4,
        gap: { day: 3, from: 9, to: 12 },
      },
      profile: { diabetesType: "type 1 diabetes", kidneyContext: "", hba1c: 7.1, therapy: ["basal insulin", "prandial insulin"], notes: "glargine 22U HS、aspart 餐前 6-10U", lifestyle: "晚上 9 點慢跑 3 次/週；半夜低血糖常沒有感覺，被家人叫醒才發現" },
      meals: { breakfast: "07:30", lunch: "12:30", dinner: "18:30" },
      hx: "32 歲女性，T1D 18 年，glargine 22U 睡前、aspart 餐前 6-10U。HbA1c 7.1%，前次門診被稱讚控制良好。每週晚上慢跑 3 次。半夜低血糖常沒感覺，兩個月內有一次是被家人叫醒才處理。",
      steps: [
        { q: "HbA1c 已近 7%，還需要調整嗎？", a: (c) => `需要。TBR <70 ${c.m.tbrBelow70}%（目標 <4%）、<54 ${c.m.tbrBelow54}%（目標 <1%）、CV ${c.m.cv}%（目標 ≤36%）。HbA1c 是平均值，高血糖與低血糖相互抵消，所以看起來正常。TIR 只有 ${c.m.tir70to180}%。`, s: "ADA 2026 6.3c、§6 CGM 指標表" },
        { q: "第一優先是什麼？", a: () => "先處理低血糖，再處理餐後高血糖。沒感覺的低血糖要篩檢低血糖感知不良；數週內避免低血糖、短期放寬目標，有助於恢復感知能力。basal 先減量，並檢視晚間運動後的補食與晚餐劑量。病人和家人都要備有升糖素，並會使用。", s: "ADA 2026 §6、6.15、6.16" },
        { q: "長期方案怎麼談？", a: () => "ADA 2026 把 AID 列為 T1D 優先的給藥方式，優於 MDI、傳統幫浦與感測器輔助幫浦；要依病人的狀況、偏好與需求共同決定。等待期間，把晚間運動的劑量與補食計畫寫清楚，並設定低血糖警示。", s: "ADA 2026 7.25a" },
      ],
      trap: "工具的高變異提醒只寫 CV >36%。ADA 另註明，用 insulin 或 sulfonylurea 的人，部分研究支持 CV <33% 有額外保護。CV 剛好 34-36% 時不要直接視為安全。",
      take: "HbA1c 好不等於安全；TBR 與 CV 才看得到平均值掩蓋的風險。",
      expect: (c) => c.f.hasSevereHypoglycemia && c.f.highVariability && c.pt.nocturnalLow && Math.abs(c.gap) < 0.5 && c.m.tbrBelow70 > 4,
    },
    {
      id: "hd",
      lv: "高階",
      title: "透析病人的 HbA1c 6.3%",
      tag: "T2D · HD 一三五 · Ryzodeg",
      spec: {
        seed: 41,
        base: [[0, 148], [5, 128], [8, 142], [13, 150], [18, 158], [22, 172]],
        meals: [{ name: "b", at: 6.6, rise: 112 }, { name: "l", at: 12.6, rise: 70 }, { name: "d", at: 18.1, rise: 96, tau: 2 }],
        sdDay: 13,
        sdAr: 9,
        gap: { day: 11, from: 20, to: 23.5 },
        dayMod: (dow) => ([1, 3, 5].includes(dow)
          ? { dips: [{ at: 11.2, depth: 128, width: 1.25, prob: 0.92 }], riseScale: { d: 1.45 }, offset: 4 }
          : { offset: 6 }),
      },
      profile: { diabetesType: "type 2 diabetes", kidneyContext: "HD_MWF", hba1c: 6.3, therapy: ["Ryzodeg"], notes: "每次透析給 ESA；Hb 9.8 g/dL", ryzodegB: 18, ryzodegD: 10, lifestyle: "透析班 08:00-12:00（一三五）；透析前早餐常吃不完，透析後晚餐吃比較多" },
      meals: { breakfast: "06:30", lunch: "12:30", dinner: "18:00" },
      hx: "72 歲男性，T2D 22 年，血液透析一三五早班（08:00-12:00），Ryzodeg 早 18U、晚 10U。Hb 9.8 g/dL，每次透析給 ESA。HbA1c 6.3%，家人認為控制得很好。透析前早餐常吃不完，下機時偶爾冒冷汗，透析後晚餐吃比較多。",
      steps: [
        { q: "這個 HbA1c 能信嗎？", a: (c) => `要保留。GMI ${c.m.gmi}% 比 HbA1c ${c.p.hba1c}% 高 ${Math.abs(c.gap)}%。貧血、ESA、紅血球壽命縮短都可能讓透析病人的 HbA1c 偏低。不過 GMI 只提示兩者有落差，不是 HbA1c 的校正值，感測器品質與透析時段的準確度也要一起確認。`, s: "ADA 2026 §11；Front Endocrinol 2026" },
        { q: "該用哪一組目標？", a: (c) => `CKD G5/透析屬高風險族群：TIR >50%、TBR <70 <1%、TAR >250 <10%，ADA 2026 另列 TAR >180 <50%。本例 TIR ${c.m.tir70to180}% 已達標，但 TBR ${c.m.tbrBelow70}% 超標。若誤用一般成人的 TIR >70%，會把治療往加藥方向推。`, s: "Battelino 2019 Table 3；ADA 2026 §6" },
        { q: "透析日和非透析日要分開看，怎麼調？", a: (c) => `透析日 TBR ${c.pt.dialysisDaySummary.dialysis.below70Percent}%，非透析日 ${c.pt.dialysisDaySummary.nonDialysis.below70Percent}%，低血糖集中在透析日上午。早餐吃不完又打足 18U，是最先要核對的環節：先確認早餐量與透析中補食，再評估透析日早餐劑量減量，晚餐劑量看透析後高血糖與夜間血糖一起決定。低血糖優先用葡萄糖處理。長期可與腎臟科討論 GLP-1 RA。`, s: "ADA 2026 6.15、9.11" },
      ],
      trap: "工具自動套用高風險目標、也會分出透析日，但不知道透析班別與實際進食量。下機時若冒冷汗，要驗指尖血糖確認，不能只看感測器。低血糖處置避開高鉀果汁（柳橙汁）是腎臟病的臨床考量。",
      take: "透析病人先懷疑 HbA1c，再分開透析日判讀，最後用高風險目標決定方向。",
      expect: (c) => c.tgt.key === "highRisk" && c.gap <= -0.5 && !c.f.lowTir && c.f.hasHypoglycemia && c.pt.dialysisDaySummary.dialysis.below70Percent > c.pt.dialysisDaySummary.nonDialysis.below70Percent + 3 && c.m.tir70to180 < 70,
    },
    {
      id: "pregnancy",
      lv: "高階",
      title: "T1D 懷孕 30 週",
      tag: "T1D 懷孕 · 63-140 mg/dL",
      spec: {
        seed: 59,
        base: [[0, 110], [4, 100], [6, 104], [9, 108], [14, 104], [18, 104], [22, 116]],
        meals: [{ name: "b", at: 7.7, rise: 108, tau: 1.9 }, { name: "l", at: 12.7, rise: 80, tau: 1.9 }, { name: "d", at: 18.7, rise: 84, tau: 1.9 }],
        dips: [{ at: 16, depth: 72, width: 0.8, prob: 0.35 }],
        sdDay: 5,
        sdAr: 5.5,
        gap: { day: 5, from: 1, to: 4 },
      },
      profile: { diabetesType: "type 1 diabetes pregnancy", kidneyContext: "", hba1c: 6.1, therapy: ["basal insulin", "prandial insulin"], notes: "detemir 14U BID、aspart 餐前 8-14U", lifestyle: "懷孕 30 週；早餐吃麵包和豆漿，常餐前才打針" },
      meals: { breakfast: "07:30", lunch: "12:30", dinner: "18:30" },
      hx: "31 歲女性，T1D 12 年，懷孕 30 週。MDI：detemir 14U BID、aspart 餐前 8-14U。HbA1c 6.1%。早餐吃麵包配豆漿，常開始吃才打針。近兩週胰島素需要量持續增加。",
      steps: [
        { q: "目標要換成什麼？", a: () => "換成懷孕目標：63-140 mg/dL 的 TIR >70%、<63 <4%、<54 <1%、>140 <25%。這組時間百分比是針對 T1D 懷孕訂的；T2D 懷孕與 GDM 的 CGM 時間目標證據有限。", s: "ADA 2026 §15；Battelino 2019 Table 4" },
        { q: "這份 AGP 怎麼讀？", a: (c) => `TIR ${c.m.tirPregnancy}%、TAR >140 ${c.m.tarAbove140}% 都未達標，TBR <63 ${c.m.tbrBelow63}% 在目標內。若用非懷孕的 70-180，TIR 是 ${c.m.tir70to180}%，看起來已達標，會低估問題。空腹平均 ${c.pt.fastingAverage} mg/dL 也高於懷孕的 <95 目標。HbA1c 在懷孕期間本來就略低，要以血糖資料為主。`, s: "ADA 2026 15.8、15.9" },
        { q: "怎麼調整？", a: () => "重點在餐後：懷孕進展時 bolus 占每日總量的比例變大，可提早餐前注射時間，並調整早餐劑量與碳水品質（轉介營養師）。ADA 2026 建議 T1D 孕婦使用具懷孕專屬目標的 AID。若胰島素需要量快速明顯下降，可能代表胎盤功能不足，要進一步評估。", s: "ADA 2026 §15、15.19" },
      ],
      trap: "工具的餐後尖峰仍以 ≥180 或上升 ≥60 判斷，本例午餐後不會被標示，但孕期目標是餐後 1 小時 <140 或 2 小時 <120。判斷餐後時要對照 ADA §15 的數字。",
      take: "換族群就換刻度：同一份資料，70-180 看起來達標，63-140 才看得出問題。",
      expect: (c) => c.tgt.key === "pregnancy" && c.m.tirPregnancy < 70 && c.m.tarAbove140 >= 25 && c.m.tbrBelow63 < 4 && c.m.tir70to180 > 80 && c.pt.fastingHigh && !c.pt.postLunchSpike,
    },
    {
      id: "steroid",
      lv: "高階",
      title: "移植後下午才升高",
      tag: "腎移植 · Prednisolone · 無 basal",
      spec: {
        seed: 67,
        base: [[0, 150], [4, 114], [7, 110], [10, 132], [13, 178], [16, 212], [19, 222], [22, 194]],
        meals: [{ name: "b", at: 7.5, rise: 36 }, { name: "l", at: 12.2, rise: 42 }, { name: "d", at: 18.2, rise: 42 }],
        sdDay: 9,
        sdAr: 7,
        gap: { day: 7, from: 10, to: 13 },
      },
      profile: { diabetesType: "type 2 diabetes", kidneyContext: "TRANSPLANT", hba1c: 6.5, therapy: ["DPP-4 inhibitor"], notes: "prednisolone 15 mg QAM、tacrolimus、mycophenolate、linagliptin 5 mg QD", lifestyle: "腎移植 3 個月；早餐後服 prednisolone；下午想吃甜食" },
      meals: { breakfast: "07:30", lunch: "12:00", dinner: "18:00" },
      hx: "55 歲男性，腎移植 3 個月，eGFR 48。早上 prednisolone 15 mg，併用 tacrolimus、mycophenolate 與 linagliptin 5 mg。移植前 T2D 只靠飲食。HbA1c 6.5%，空腹血糖都在 100 左右，常規門診抽血都正常。",
      steps: [
        { q: "為何抽血都正常？", a: (c) => `門診抽血多在早上。本例空腹平均 ${c.pt.fastingAverage} mg/dL，但 TAR >180 ${c.m.tarAbove180}%，下午到傍晚最高。早上服用 prednisolone 的典型 CGM 型態，就是空腹正常或輕度升高，午後到傍晚明顯上升。`, s: "ADA 2026 §16" },
        { q: "夜間下降 ≥50 是 overbasalization 嗎？", a: (c) => `不是。工具算出睡前到清晨下降 ${Math.abs(c.pt.overnightChange)} mg/dL，但病人沒有打 basal。這是類固醇作用夜間消退，不是胰島素過量。同一個數字要配合用藥才能解釋。GMI ${c.m.gmi}% 高於 HbA1c ${c.p.hba1c}%，也可能反映類固醇才開始不久或移植後貧血。`, s: "ADA 2026 §9、§16" },
        { q: "用什麼藥對得上這個型態？", a: () => "與 prednisolone 同時給早上 NPH，讓作用時間對上午後的血糖高峰，再視需要加午餐或晚餐前 prandial。睡前長效 basal 主要壓空腹與半夜，對不上型態，還可能造成清晨低血糖。類固醇減量時，insulin 要同步減，否則會低血糖。", s: "ADA 2026 §16" },
      ],
      trap: "工具會依填寫的藥物排除 overbasalization，藥物漏填就可能判斷錯誤。ADA 的 NPH 建議出自住院章節，用於門診時要自行評估並提供低血糖衛教。",
      take: "同樣的夜間下降，第 2 例要減 basal，本例卻是要加早上 NPH。",
      expect: (c) => c.pt.overnightDrop && !c.pt.fastingHigh && !c.f.hasHypoglycemia && c.m.tarAbove180 >= 25 && c.m.tbrBelow70 < 1 && c.gap <= -0.5 && c.pt.fastingAverage < 130,
    },
  ];

  function caseProfile(item) {
    const p = item.profile;
    return {
      diabetesType: p.diabetesType,
      targetGroup: "",
      kidneyContext: p.kidneyContext,
      hba1c: p.hba1c,
      therapy: [...p.therapy, p.notes],
      ryzodegBreakfastDose: p.ryzodegB || 0,
      ryzodegDinnerDose: p.ryzodegD || 0,
      lifestyleNotes: p.lifestyle,
    };
  }

  // 依病例算出全部數字；同一筆資料也是「帶入工作台」用的資料。
  function caseContext(item) {
    const readings = genReadings(item.spec);
    const profile = caseProfile(item);
    const metrics = core.calculateAgpMetrics(readings);
    const patterns = core.detectPatterns(readings, item.meals, profile);
    const analysis = core.analyzeAgp({ profile, metrics, patterns });
    return {
      readings,
      m: metrics,
      pt: patterns,
      p: profile,
      a: analysis,
      f: analysis.metricAssessment,
      tgt: analysis.targetProfile,
      gap: Math.round((profile.hba1c - metrics.gmi) * 10) / 10,
    };
  }

  // ---------- 考題：基礎 10 + 高階 10，固定順序，A-D 各 5 ----------
  const QUIZ = [
    { lv: "basic", q: "要用 AGP 判讀整體型態，資料至少需要符合哪一項？", o: ["配戴 14 天，且感測器有效時間 ≥70%", "配戴 7 天，且感測器有效時間達到 90% 以上", "配戴 10 天，且每天掃描至少 8 次", "配戴 30 天，且有效時間 ≥50%"], a: 0, e: "標準是 14 天、70%。超過 70% 的 14 天資料與 3 個月的平均血糖、TIR 高度相關。", s: "Battelino 2019 Table 2；ADA 2026 §6" },
    { lv: "basic", q: "一般非懷孕成人 T1D/T2D，下列目標何者正確？", o: ["TIR >50%", "TBR <54 mg/dL <1%", "TAR >250 mg/dL <25%", "CV ≤45%"], a: 1, e: "TIR >70%、TBR <70 <4%、TBR <54 <1%、TAR >180 <25%、TAR >250 <5%、CV ≤36%。", s: "Battelino 2019 Table 3；ADA 2026 §6" },
    { lv: "basic", q: "高齡或高風險族群的 CGM 目標，哪一組正確？", o: ["TIR >70%、TBR <70 <4%", "TIR >60%、TBR <70 <2%", "TIR >50%、TBR <70 <1%", "TIR >40%、TBR <54 <1%"], a: 2, e: "目標放寬 TIR，但收緊低血糖：TIR >50%、TBR <70 <1%、TAR >250 <10%；ADA 2026 另列 TAR >180 <50%。", s: "Battelino 2019 Table 3；ADA 2026 §6" },
    { lv: "basic", q: "血糖變異係數 (CV) 的常用目標是多少？", o: ["≤15%", "≤25%", "≤30%", "≤36%"], a: 3, e: "目標 ≤36%。ADA 另註明，用 insulin 或 sulfonylurea 的人，部分研究顯示 <33% 對低血糖有額外保護。", s: "ADA 2026 §6 CGM 指標表" },
    { lv: "basic", q: "CGM 平均血糖 154 mg/dL，GMI 約為多少？", o: ["7.0%", "6.5%", "7.5%", "8.0%"], a: 0, e: "GMI (%) = 3.31 + 0.02392 × 平均血糖，算出 7.0%。", s: "Bergenstal 2018" },
    { lv: "basic", q: "T1D 懷孕的 CGM 目標範圍是？", o: ["70-180 mg/dL，TIR >70%", "63-140 mg/dL，TIR >70%", "70-140 mg/dL，TIR >50%", "54-120 mg/dL，TIR >90%"], a: 1, e: "目標範圍 63-140 mg/dL，TIR >70%、<63 <4%、<54 <1%、>140 <25%。", s: "ADA 2026 §15；Battelino 2019 Table 4" },
    { lv: "basic", q: "運動後血糖快速下降，CGM 顯示 88 mg/dL，但病人明顯冒冷汗發抖。應怎麼做？", o: ["CGM 仍在正常範圍，先觀察症狀是否自行緩解", "等 30 分鐘後再看 CGM 趨勢", "驗指尖血糖，症狀與讀值不符時不依 CGM", "校正感測器後改用 AGP 判斷"], a: 2, e: "CGM 量的是組織間液，血糖快速變動時可能落後於血糖。症狀與讀值不符時，用指尖血糖確認。", s: "ADA 2026 §7（7.20 段落）" },
    { lv: "basic", q: "戴 FreeStyle Libre 2 的病人每天服用維生素 C 1000 mg，讀值會怎麼受影響？", o: ["讀值假性偏低", "訊號中斷、無讀值", "只影響夜間讀值", "讀值假性偏高"], a: 3, e: "Libre 2、Libre 3 在維生素 C >500 mg/day 時會偏高；Libre 2 Plus、3 Plus 的門檻是 >1000 mg/day。可能掩蓋真正的低血糖。", s: "ADA 2026 Table 7.4" },
    { lv: "basic", q: "只吃 metformin 的病人，CGM 顯示半夜 3 點偶有 60 mg/dL，無症狀，且常側睡壓到感測器。最先考慮？", o: ["感測器受壓的假性低血糖", "Metformin 引起的嚴重低血糖", "黎明現象造成的血糖下降", "需立即加睡前點心與減藥"], a: 0, e: "低風險的人出現無症狀低讀值，要先查人工假象，例如睡眠時壓到感測器。", s: "ADA 2026 §6 低血糖段落" },
    { lv: "basic", q: "意識清楚、血糖 <70 mg/dL 的第一線處置與追蹤，何者正確？", o: ["吃巧克力或堅果，1 小時後再驗", "首選葡萄糖，15 分鐘後仍低就重複", "立即注射升糖素，之後不需要再驗血糖", "先喝牛奶配餅乾，下一餐減少份量"], a: 1, e: "葡萄糖是首選，避免用高脂或高蛋白食物做初步處置，15 分鐘後仍低要重複。升糖素用於無法由口進食者。", s: "ADA 2026 6.15、6.16" },

    { lv: "adv", q: "T2D，glargine 0.7 U/kg，HbA1c 8.5%。睡前 225 → 清晨 118 mg/dL，半夜偶有低血糖，晚餐後最高。下一步最適當的是？", o: ["Basal 再加 10%，追求 HbA1c 達標", "改為睡前吃點心，basal 維持不變", "Basal 減量，並加 GLP-1 RA 或餐時覆蓋", "停 basal，只留 metformin 與飲食控制"], a: 2, e: "睡前到清晨差 ≥50、低血糖加上高劑量 basal，都是 overbasalization 訊號。要重新評估並處理餐後高血糖，不是繼續加 basal。", s: "ADA 2026 9.26、§9" },
    { lv: "adv", q: "腎移植後每天早上服 prednisolone，空腹 100，下午到傍晚 260，半夜降回。未用 insulin。最對得上型態的是？", o: ["睡前加 glargine，每 3 天滴定到空腹 80-130", "晚餐前加 sulfonylurea", "改成晚上才吃 prednisolone", "早上與 prednisolone 同時給 NPH"], a: 3, e: "早上類固醇的典型型態是午後至傍晚升高。與類固醇同時給 NPH 可對上作用時間，類固醇減量時要同步減量。", s: "ADA 2026 §16" },
    { lv: "adv", q: "透析病人 HbA1c 6.2%、GMI 7.6%，Hb 9.5 g/dL，使用 ESA。下列解讀何者最恰當？", o: ["先查 CGM 品質，並考慮 HbA1c 受紅血球因素影響而偏低", "直接以 GMI 校正 HbA1c，下次起只追蹤這個校正後的數值", "相信 HbA1c，因為 GMI 在透析病人不能用", "兩者平均，以 6.9% 作為這次的控制指標"], a: 0, e: "透析常因貧血、ESA、紅血球壽命縮短使 HbA1c 偏低。但 GMI 只提示有落差，不是校正值；感測器與透析時段準確度也要檢查。", s: "Front Endocrinol 2026；ADA 2026 §11" },
    { lv: "adv", q: "T2D 病人 TIR 62%、TBR <70 5%（含 <54 1.5%）、TAR >180 33%、CV 39%。判讀優先順序是？", o: ["先降餐後高血糖，因為 TAR 占比最大", "先處理低血糖，再分時段處理高血糖", "先把 TIR 拉到 70%，TBR 自然會改善", "先降 CV，TBR 與 TAR 暫時都不處理"], a: 1, e: "TBR <70 與 <54 都超標，低血糖優先。CV 高時避免一次大幅加藥，要分時段處理。", s: "Battelino 2019；ADA 2026 6.3c" },
    { lv: "adv", q: "80 歲，血液透析，TIR 55%、TBR <70 2.5%、TAR >250 8%。下列判斷何者正確？", o: ["三項都達標，維持現況", "TIR 未達 70%，應強化降糖並把 basal 再往上滴定", "TIR 與 TAR 達標，但 TBR 超標，應減低血糖風險", "TBR 達標、TAR 超標，應加 basal"], a: 2, e: "高風險目標為 TIR >50%、TBR <70 <1%、TAR >250 <10%。只有 TBR 超標，方向是降低低血糖風險。", s: "Battelino 2019 Table 3" },
    { lv: "adv", q: "腹膜透析病人使用含 mannitol 或 sorbitol 的透析液，並戴植入式 Eversense。讀值會如何？", o: ["假性偏低，會造成過度補糖", "不受影響，只有指尖血糖機受影響", "只在夜間換液時訊號中斷", "假性偏高，應加驗指尖血糖"], a: 3, e: "Eversense365 遇靜脈或腹膜透析液中的 mannitol、sorbitol 時讀值偏高。需定期檢視用藥，讀值不可靠時加驗指尖血糖。", s: "ADA 2026 Table 7.4、§7" },
    { lv: "adv", q: "使用 hydroxyurea 的 T2D 病人戴 Dexcom G7，感測器平均 180 mg/dL，但多次指尖血糖只有 120 左右。最可能的原因與作法？", o: ["Hydroxyurea 使感測器偏高；以指尖血糖調藥並考慮換機型", "指尖血糖機可能故障；應先依 CGM 讀值繼續調高藥物劑量", "黎明現象所致；改用晚餐前劑量調整", "感測器壓迫所致；換個部位即可恢復"], a: 0, e: "Hydroxyurea 會讓 Dexcom G6、G7 與 Guardian 4 讀值偏高。依偏高的讀值加藥有低血糖風險。", s: "ADA 2026 Table 7.4" },
    { lv: "adv", q: "T1D，HbA1c 7.0%，TBR <70 7%、<54 2.5%，近期低血糖都沒有症狀。下列哪一項最合理？", o: ["HbA1c 已達標，低血糖可接受，維持原方案追蹤即可", "短期放寬目標避免低血糖，備升糖素並討論 AID", "只加強飲食衛教，胰島素不用調整", "改用 SGLT2 抑制劑，減少胰島素需求"], a: 1, e: "數週避免低血糖、短期放寬目標可改善感知。ADA 2026 將 AID 列為 T1D 優先給藥方式，並建議所有用胰島素者備升糖素。", s: "ADA 2026 §6、6.16、7.25a" },
    { lv: "adv", q: "GDM 孕婦 CGM 顯示 63-140 mg/dL 的 TIR 62%。下列敘述何者最正確？", o: ["未達 >70%，所以一定要開始用 insulin", "GDM 應改用非懷孕的 70-180 目標範圍，才不會過度治療", "時間百分比目標針對 T1D，GDM 仍要配合孕期血糖目標判讀", "GDM 的 TIR 目標已確立為 >90%"], a: 2, e: "ADA 指出時間百分比目標專屬於 T1D 懷孕；孕期仍有空腹 <95、餐後 1 小時 <140 或 2 小時 <120 的血糖目標。", s: "ADA 2026 §15、15.8" },
    { lv: "adv", q: "T1D 資料顯示 TIR 70% 平均對應 HbA1c 約 7%。對個別病人的正確解讀是？", o: ["TIR 70% 的人 HbA1c 一定是 7.0%", "TIR 每升 10%，HbA1c 必定下降 1%", "有 TIR 就不必再驗 HbA1c", "平均相關，但同一 TIR 的 HbA1c 範圍很寬"], a: 3, e: "TIR 70%、50% 平均對應 HbA1c 約 7%、8%，TIR 增加 10% 平均對應 HbA1c 下降 0.6%，但個體差異大。GMI 與 HbA1c 也有 28% 相差 ≥0.5%。", s: "Beck 2019；Bergenstal 2018" },
  ];

  // ---------- 心智圖 ----------
  const MAP = {
    left: [
      ["1 先看資料品質", [["配戴 14 天、有效時間 ≥70%", "T19"], ["超過 70% 的 14 天資料與 3 個月指標高度相關", "T19"], ["CGM 量組織間液，快速變動時會落後", "A7"], ["讀值與症狀不符：驗指尖血糖", "A7"]]],
      ["2 再看安全", [["TBR <70 <4%、<54 <1%", "T19"], ["高風險：TBR <70 <1%", "T19"], ["<54 超標：問感知不良，備升糖素", "A6"], ["CV ≤36%；用 insulin/SU 可參考 <33%", "A6"]]],
      ["3 看整體控制", [["TIR >70%、TAR >180 <25%、>250 <5%", "T19"], ["TIR 每增 5% 有臨床益處", "T19"], ["TIR 70% ≈ HbA1c 7%，個體差異大", "B19"], ["GRI：0-100 分，A-E 區，越低越好", "G26"]]],
      ["4 最後看時段", [["夜間與空腹：basal、晚餐藥", "工具"], ["單餐尖峰：該餐份量與藥效", "工具"], ["下午到傍晚：想到類固醇", "A16"], ["透析日與非透析日分開看", "F26"]]],
      ["族群與目標", [["一般：70-180，TIR >70%", "T19"], ["高齡高風險：TIR >50%、TAR >180 <50%、>250 <10%", "A6"], ["T1D 懷孕：63-140，TIR >70%", "A15"], ["T2D 懷孕與 GDM：時間目標證據有限", "A15"]]],
      ["HbA1c 與 GMI", [["GMI = 3.31 + 0.02392 × 平均血糖", "B18"], ["28% 的人相差 ≥0.5%", "B18"], ["CKD 晚期與透析：HbA1c 較不可靠", "A11"], ["GMI 提示落差，不是校正值", "F26"]]],
    ],
    right: [
      ["AGP 型態對應處置", [["單餐尖峰、空腹正常：先改該餐", "案例 1"], ["睡前到清晨降 ≥50：評估 overbasalization", "A9"], ["夜間低血糖合併高變異：先減 basal", "案例 3"], ["早上類固醇型：早上 NPH", "A16"]]],
      ["藥物重點", [["eGFR <30 停 metformin，30-45 不新開始", "A11"], ["eGFR <30 優先 GLP-1 RA", "A9"], ["SU 用於高風險：減量或換藥", "A13"], ["AID 是 T1D 優先的給藥方式", "A7"]]],
      ["感測器干擾", [["維生素 C：Libre 2/3 >500 mg/day 偏高", "A7"], ["Acetaminophen：Dexcom >4 g/day 偏高", "A7"], ["Hydroxyurea：Dexcom、Guardian 4 偏高", "A7"], ["Mannitol、sorbitol：Eversense 偏高", "A7"], ["睡眠時壓迫：假性低血糖", "A6"]]],
      ["腎臟病與透析", [["CKD G4-5、透析：套高風險目標", "T19"], ["核對透析班別與進食量", "案例 4"], ["透析時段的感測器準確度要確認", "F26"], ["PD：葡萄糖透析液影響血糖與判讀", "F26"]]],
      ["飲食與衛教", [["低血糖：首選葡萄糖，15 分鐘再驗", "A6"], ["避免用高脂高蛋白食物處理低血糖", "A6"], ["減精製穀類、含糖飲料與加工食品", "A5"], ["孕期：轉介營養師，檢視碳水品質", "A15"], ["會上傳資料、會判讀的訓練要持續", "A7"]]],
      ["關鍵證據", [["MOBILE：basal T2D 用 CGM，HbA1c 差 −0.4%，TIR 59% vs 43%", "M21"], ["CONCEPTT：T1D 孕婦 TIR 68% vs 61%，LGA 減少", "C17"], ["CGM 建議用於 insulin 與易低血糖藥物", "A7"]]],
    ],
  };

  const REFS = [
    ["T19", "Battelino T, et al. International Consensus on Time in Range. Diabetes Care 2019;42:1593", "https://pmc.ncbi.nlm.nih.gov/articles/PMC6973648/"],
    ["A5", "ADA Standards of Care 2026 §5 Health Behaviors. Diabetes Care 2026;49(Suppl 1)", "https://pmc.ncbi.nlm.nih.gov/articles/PMC12690188/"],
    ["A6", "ADA Standards of Care 2026 §6 Glycemic Goals, Hypoglycemia. Diabetes Care 2026;49(Suppl 1)", "https://pmc.ncbi.nlm.nih.gov/articles/PMC12690178/"],
    ["A7", "ADA Standards of Care 2026 §7 Diabetes Technology. Diabetes Care 2026;49(Suppl 1)", "https://pmc.ncbi.nlm.nih.gov/articles/PMC12690173/"],
    ["A9", "ADA Standards of Care 2026 §9 Pharmacologic Approaches. Diabetes Care 2026;49(Suppl 1)", "https://pmc.ncbi.nlm.nih.gov/articles/PMC12690185/"],
    ["A11", "ADA Standards of Care 2026 §11 CKD. Diabetes Care 2026;49(Suppl 1)", "https://pmc.ncbi.nlm.nih.gov/articles/PMC12690176/"],
    ["A13", "ADA Standards of Care 2026 §13 Older Adults. Diabetes Care 2026;49(Suppl 1)", "https://pmc.ncbi.nlm.nih.gov/articles/PMC12690186/"],
    ["A15", "ADA Standards of Care 2026 §15 Pregnancy. Diabetes Care 2026;49(Suppl 1)", "https://pmc.ncbi.nlm.nih.gov/articles/PMC12690181/"],
    ["A16", "ADA Standards of Care 2026 §16 Hospital. Diabetes Care 2026;49(Suppl 1)", "https://pmc.ncbi.nlm.nih.gov/articles/PMC12690180/"],
    ["B18", "Bergenstal RM, et al. Glucose Management Indicator. Diabetes Care 2018;41:2275", "https://pmc.ncbi.nlm.nih.gov/articles/PMC6196826/"],
    ["B19", "Beck RW, et al. Time in Range, Hyperglycemia Metrics, and HbA1c. J Diabetes Sci Technol 2019;13:614", "https://pmc.ncbi.nlm.nih.gov/articles/PMC6610606/"],
    ["F26", "Glycemic assessment when HbA1c is unreliable (review). Front Endocrinol 2026", "https://pmc.ncbi.nlm.nih.gov/articles/PMC13574703/"],
    ["G26", "Integrating the Glycemia Risk Index: Consensus Report. J Diabetes Sci Technol 2026", "https://pmc.ncbi.nlm.nih.gov/articles/PMC12967274/"],
    ["M21", "Martens T, et al. MOBILE. JAMA 2021;325:2262", "https://pmc.ncbi.nlm.nih.gov/articles/PMC8173473/"],
    ["C17", "Feig DS, et al. CONCEPTT. Lancet 2017;390:2347", "https://pmc.ncbi.nlm.nih.gov/articles/PMC5713979/"],
  ];

  const Teach = { CASES, QUIZ, MAP, REFS, genReadings, caseContext, caseProfile };
  if (typeof module !== "undefined") module.exports = Teach;
  root.CgmsTeach = Teach;

  if (typeof document === "undefined") return;

  // ---------- 介面 ----------
  const $ = (id) => document.getElementById(id);
  const VIEWS = ["tool", "cases", "quiz", "map"];
  const contexts = new Map();
  const ctxOf = (item) => {
    if (!contexts.has(item.id)) contexts.set(item.id, caseContext(item));
    return contexts.get(item.id);
  };

  function showView(view, push) {
    VIEWS.forEach((name) => {
      $(`view-${name}`).hidden = name !== view;
      $(`tab-${name}`).setAttribute("aria-selected", String(name === view));
    });
    if (push) history.replaceState(null, "", view === "tool" ? location.pathname + location.search : `#${view}`);
    if (view === "map") drawMap();
    window.scrollTo(0, 0);
  }

  function viewFromHash() {
    const name = location.hash.replace("#", "");
    return VIEWS.includes(name) ? name : "tool";
  }

  // 病例
  let caseIndex = 0;

  function bandBar(c) {
    const m = c.m;
    const preg = c.tgt.key === "pregnancy";
    const veryHigh = preg ? 0 : m.tarAbove250;
    const high = preg ? m.tarAbove140 : m.tar181to250;
    const target = preg ? m.tirPregnancy : m.tir70to180;
    const low = Math.max(0, Math.round(((preg ? m.tbrBelow63 : m.tbrBelow70) - m.tbrBelow54) * 10) / 10);
    const rows = [["very-low", m.tbrBelow54], ["low", low], ["target", target], ["high", high], ["very-high", veryHigh]];
    return `<div class="band-bar" aria-hidden="true">${rows.map(([cls, v]) => `<i class="${cls}" style="flex-grow:${v}"></i>`).join("")}</div>`;
  }

  function metricTable(c) {
    const symbol = { min: ">", max: "<", maxInclusive: "≤" };
    return `<table class="case-metrics"><thead><tr><th>指標</th><th>病人</th><th>目標</th><th></th></tr></thead><tbody>${c.a.targetEvaluation.map((row) => `<tr><td>${row.label}</td><td>${row.actual}%</td><td>${symbol[row.direction]}${row.goal}%</td><td class="${row.met ? "ok" : "bad"}">${row.met ? "達標" : "未達標"}</td></tr>`).join("")}</tbody></table>`;
  }

  function renderCases() {
    $("caseTabs").innerHTML = CASES.map((item, i) => `<button type="button" class="case-tab" role="tab" aria-selected="${i === caseIndex}" data-i="${i}"><b>${i + 1}</b><span>${item.title}</span><small>${item.lv}</small></button>`).join("");
    const item = CASES[caseIndex];
    const c = ctxOf(item);
    $("caseBody").innerHTML = `
      <article class="panel case-card">
        <div class="panel-heading case-head"><h2>案例 ${caseIndex + 1}：${item.title}</h2><span>${item.tag}</span></div>
        <p class="case-hx">${item.hx}</p>
        <div class="case-grid">
          <div>
            <h3>AGP（目標 ${c.tgt.range[0]}-${c.tgt.range[1]} mg/dL）</h3>
            <div class="chart" id="caseAgp"></div>
          </div>
          <div>
            <h3>${c.tgt.label}</h3>
            ${bandBar(c)}
            ${metricTable(c)}
            <p class="status">${c.m.activeDays} 天、資料完整率 ${c.m.capturePercent}%、平均 ${c.m.averageGlucose} mg/dL、GMI ${c.m.gmi}%、HbA1c ${c.p.hba1c}%</p>
          </div>
        </div>
        <h3>先想再看答案</h3>
        <div class="case-steps">${item.steps.map((step, i) => `<details class="case-step"><summary>${i + 1}. ${step.q}</summary><div><p>${step.a(c)}</p><p class="cite">出處：${step.s}</p></div></details>`).join("")}</div>
        <div class="case-note"><strong>工具盲點</strong><p>${item.trap}</p></div>
        <div class="case-note take"><strong>帶回去的重點</strong><p>${item.take}</p></div>
        <button type="button" class="case-load" id="caseLoad">帶入工作台，看完整判讀與報告</button>
        <p class="status">此為教學用合成資料，非真實病人，處置需依臨床判斷。</p>
      </article>`;
    root.CgmsApp.drawAgp(c.m, $("caseAgp"), c.tgt.range);
    $("caseLoad").addEventListener("click", () => {
      root.CgmsApp.loadDemo({ label: `示範案例 ${caseIndex + 1}（合成資料）`, item, readings: c.readings });
      showView("tool", true);
    });
  }

  // 考題
  let quizLevel = "all";
  const answers = {};

  function renderQuiz() {
    const letters = "ABCD";
    $("quizList").innerHTML = QUIZ.map((item, i) => {
      if (quizLevel !== "all" && item.lv !== quizLevel) return "";
      const got = answers[i];
      const done = got !== undefined;
      const options = item.o.map((text, j) => `<button type="button" class="opt ${done && j === item.a ? "right" : ""} ${done && j === got && j !== item.a ? "wrong" : ""}" data-q="${i}" data-o="${j}" ${done ? "disabled" : ""}><b>${letters[j]}</b><span>${text}</span></button>`).join("");
      const explain = done ? `<div class="explain"><strong class="${got === item.a ? "ok" : "bad"}">${got === item.a ? "答對" : `答錯，正確答案 ${letters[item.a]}`}</strong>。${item.e}<div class="cite">出處：${item.s}</div></div>` : "";
      return `<article class="panel qitem"><div class="q-head"><span>第 ${i + 1} 題</span><span class="pill ${item.lv}">${item.lv === "adv" ? "高階" : "基礎"}</span></div><p class="stem">${item.q}</p><div class="opts">${options}</div>${explain}</article>`;
    }).join("");
    const score = (lv) => {
      const list = QUIZ.map((item, i) => [item, i]).filter(([item]) => lv === "all" || item.lv === lv);
      const done = list.filter(([, i]) => answers[i] !== undefined);
      return [done.filter(([item, i]) => answers[i] === item.a).length, done.length, list.length];
    };
    const [right, done, total] = score("all");
    const [br, bd] = score("basic");
    const [ar, ad] = score("adv");
    $("quizScore").innerHTML = `已答 <b>${done}/${total}</b>，答對 <b>${right}</b>｜基礎 <b>${br}/${bd}</b>｜高階 <b>${ar}/${ad}</b>`;
  }

  // 心智圖
  function mapSide(list, side, title) {
    return `<div class="mm-side ${side}"><div class="mm-title">${title}</div>${list.map(([name, leaves]) => `<div class="mm-node" data-side="${side}"><button type="button" class="mm-btn" aria-expanded="false"><span>${name}</span><i>＋</i></button><ul hidden>${leaves.map(([text, src]) => `<li>${text}<small>${src}</small></li>`).join("")}</ul></div>`).join("")}</div>`;
  }

  function drawMap() {
    const mm = $("mm");
    const svg = mm.querySelector("svg.links");
    if (!mm.offsetParent || getComputedStyle(svg).display === "none") return;
    const box = mm.getBoundingClientRect();
    const hub = mm.querySelector(".mm-root").getBoundingClientRect();
    const cy = hub.top + hub.height / 2 - box.top;
    svg.setAttribute("viewBox", `0 0 ${box.width} ${box.height}`);
    svg.innerHTML = [...mm.querySelectorAll(".mm-node")].map((node) => {
      const btn = node.querySelector(".mm-btn").getBoundingClientRect();
      const y = btn.top + btn.height / 2 - box.top;
      const left = node.dataset.side === "left";
      const x1 = left ? hub.left - box.left : hub.right - box.left;
      const x2 = left ? btn.right - box.left : btn.left - box.left;
      const mx = (x1 + x2) / 2;
      return `<path class="${left ? "l" : "r"}" d="M${x1} ${cy} C${mx} ${cy} ${mx} ${y} ${x2} ${y}"/>`;
    }).join("");
  }

  function setNode(node, open) {
    node.querySelector("ul").hidden = !open;
    const btn = node.querySelector(".mm-btn");
    btn.setAttribute("aria-expanded", String(open));
    btn.querySelector("i").textContent = open ? "－" : "＋";
  }

  function init() {
    VIEWS.forEach((name) => $(`tab-${name}`).addEventListener("click", () => showView(name, true)));
    window.addEventListener("hashchange", () => showView(viewFromHash(), false));

    $("caseTabs").addEventListener("click", (event) => {
      const btn = event.target.closest(".case-tab");
      if (!btn) return;
      caseIndex = Number(btn.dataset.i);
      renderCases();
    });
    renderCases();

    $("quizList").addEventListener("click", (event) => {
      const btn = event.target.closest(".opt");
      if (!btn || btn.disabled) return;
      answers[Number(btn.dataset.q)] = Number(btn.dataset.o);
      renderQuiz();
    });
    $("quizFilter").addEventListener("click", (event) => {
      const btn = event.target.closest("button");
      if (!btn) return;
      quizLevel = btn.dataset.lv;
      $("quizFilter").querySelectorAll("button").forEach((item) => item.setAttribute("aria-pressed", String(item === btn)));
      renderQuiz();
    });
    $("quizReset").addEventListener("click", () => {
      Object.keys(answers).forEach((key) => delete answers[key]);
      renderQuiz();
    });
    renderQuiz();

    $("mm").innerHTML = `<svg class="links" aria-hidden="true"></svg>${mapSide(MAP.left, "left", "怎麼判讀")}<div class="mm-root">CGM / AGP<br>判讀</div>${mapSide(MAP.right, "right", "怎麼處置")}`;
    $("mm").addEventListener("click", (event) => {
      const btn = event.target.closest(".mm-btn");
      if (!btn) return;
      const node = btn.closest(".mm-node");
      setNode(node, node.querySelector("ul").hidden);
      drawMap();
    });
    $("mapOpen").addEventListener("click", () => {
      document.querySelectorAll(".mm-node").forEach((node) => setNode(node, true));
      drawMap();
    });
    $("mapClose").addEventListener("click", () => {
      document.querySelectorAll(".mm-node").forEach((node) => setNode(node, false));
      drawMap();
    });
    window.addEventListener("resize", drawMap);
    $("refList").innerHTML = REFS.map(([tag, text, url]) => `<li><b>${tag}</b> <a href="${url}" target="_blank" rel="noopener">${text}</a></li>`).join("");

    showView(viewFromHash(), false);
  }

  init();
})(typeof window !== "undefined" ? window : globalThis);
