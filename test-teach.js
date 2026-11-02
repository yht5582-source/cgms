const assert = require("node:assert/strict");
global.AgpCore = require("./core.js");
const core = global.AgpCore;
const { CASES, QUIZ, MAP, REFS, genReadings, caseContext } = require("./teach.js");

// 病例：6 例；資料可重現；每例的教學前提都要由引擎實際算出。
assert.equal(CASES.length, 6);
assert.equal(new Set(CASES.map((item) => item.id)).size, 6);
const report = [];
CASES.forEach((item, index) => {
  const c = caseContext(item);
  const again = genReadings(item.spec);
  assert.deepEqual(again.map((r) => r.glucoseMgDl), c.readings.map((r) => r.glucoseMgDl), `${item.id} 資料不可重現`);
  assert.equal(c.m.activeDays, 14, `${item.id} 應滿 14 天`);
  assert.ok(c.m.capturePercent >= 70 && c.m.capturePercent < 100, `${item.id} capture ${c.m.capturePercent}`);
  assert.ok(item.expect(c), `${item.id} 前提不成立：${JSON.stringify({ tir: c.m.tir70to180, tbr: c.m.tbrBelow70, t54: c.m.tbrBelow54, tar: c.m.tarAbove180, t250: c.m.tarAbove250, cv: c.m.cv, gmi: c.m.gmi, gap: c.gap, fast: c.pt.fastingAverage, bed: c.pt.bedtimeAverage, drop: c.pt.overnightChange, noct: c.m.timeWindows.nocturnal.below70Percent, tirP: c.m.tirPregnancy, tarP: c.m.tarAbove140, tbrP: c.m.tbrBelow63, hd: c.pt.dialysisDaySummary, meals: c.pt.meals, flags: c.f })}`);
  item.steps.forEach((step) => {
    const text = step.a(c);
    assert.doesNotMatch(text, /undefined|NaN|null/, `${item.id} 文字有空值`);
    assert.ok(step.s, `${item.id} 缺出處`);
  });
  assert.equal(item.steps.length, 3);
  assert.ok(item.trap && item.take);
  report.push(`${index + 1} ${item.id}: TIR ${c.tgt.key === "pregnancy" ? c.m.tirPregnancy : c.m.tir70to180} TBR ${c.tgt.key === "pregnancy" ? c.m.tbrBelow63 : c.m.tbrBelow70}/${c.m.tbrBelow54} TAR ${c.tgt.key === "pregnancy" ? c.m.tarAbove140 : c.m.tarAbove180}/${c.m.tarAbove250} CV ${c.m.cv} GMI ${c.m.gmi} gap ${c.gap} cap ${c.m.capturePercent}`);
});

// 各例的目標族群與工具訊息。
const ctx = Object.fromEntries(CASES.map((item) => [item.id, caseContext(item)]));
assert.equal(ctx.breakfast.tgt.key, "standard");
assert.equal(ctx.hd.tgt.key, "highRisk");
assert.equal(ctx.pregnancy.tgt.key, "pregnancy");
assert.ok(ctx["t1d-hypo"].a.safetyAlerts.some((text) => /Level 2/.test(text)));
assert.ok(ctx.overbasal.a.possibleCauses.some((text) => /overbasalization/.test(text)));
assert.ok(ctx.hd.a.safetyAlerts.some((text) => /透析日低血糖/.test(text)));
assert.ok(ctx.steroid.a.treatmentSuggestions.some((text) => /NPH/.test(text)));
assert.ok(ctx.steroid.a.possibleCauses.some((text) => /不是 overbasalization/.test(text)), "案例 6 應排除 overbasalization");
assert.ok(!ctx.steroid.a.possibleCauses.some((text) => /basal 過量/.test(text)));
assert.ok(ctx.breakfast.a.treatmentSuggestions.some((text) => /GLP-1 RA、SGLT2/.test(text)), "案例 1 工具盲點");
assert.ok(!ctx.pregnancy.a.treatmentSuggestions.some((text) => /GLP-1|SGLT2/.test(text)), "案例 5 不應建議 GLP-1/SGLT2");
assert.ok(ctx.pregnancy.a.possibleCauses.some((text) => />95（孕期目標）/.test(text)), "案例 5 應提示孕期空腹");
assert.ok(ctx.pregnancy.a.treatmentSuggestions.some((text) => /空腹目標 <95/.test(text)));
assert.equal(ctx.pregnancy.pt.postLunchSpike, false, "案例 5 工具盲點");

// 考題：20 題、10+10、A-D 各 5、正確選項不偏長。
assert.equal(QUIZ.length, 20);
assert.equal(QUIZ.filter((q) => q.lv === "basic").length, 10);
assert.equal(QUIZ.filter((q) => q.lv === "adv").length, 10);
const dist = [0, 0, 0, 0];
QUIZ.forEach((q, i) => {
  assert.equal(q.o.length, 4, `Q${i + 1}`);
  assert.equal(new Set(q.o).size, 4, `Q${i + 1} 選項重複`);
  assert.ok(q.a >= 0 && q.a < 4 && q.e && q.s, `Q${i + 1}`);
  dist[q.a] += 1;
});
assert.deepEqual(dist, [5, 5, 5, 5]);
const longest = QUIZ.filter((q) => q.o.every((t, j) => j === q.a || t.length < q.o[q.a].length)).length;
assert.ok(longest <= 5, `正確選項明顯最長 ${longest} 題`);

// 考題裡的數字要與引擎目標一致。
const { standard, highRisk, pregnancy } = core.TARGET_PROFILES;
assert.deepEqual([standard.tir, standard.tbrBelow70, standard.tbrBelow54, standard.tarAbove180, standard.tarAbove250], [70, 4, 1, 25, 5]);
assert.deepEqual([highRisk.tir, highRisk.tbrBelow70, highRisk.tarAbove250], [50, 1, 10]);
assert.deepEqual(pregnancy.range, [63, 140]);
assert.equal(core.TARGETS.cv, 36);
assert.equal(Math.round((3.31 + 0.02392 * 154) * 10) / 10, 7);
const q15 = core.evaluateTargets({ tir70to180: 55, tbrBelow70: 2.5, tarAbove250: 8, cv: 30 }, highRisk);
assert.deepEqual(q15.filter((row) => !row.met).map((row) => row.key), ["tbrBelow70"]);
const q14 = core.analyzeAgp({ metrics: { activeDays: 14, capturePercent: 90, tir70to180: 62, tbrBelow70: 5, tbrBelow54: 1.5, tarAbove180: 33, tarAbove250: 5, cv: 39 }, profile: {}, patterns: {} });
assert.match(q14.priority, /低血糖/);

// 心智圖：每個來源標籤都要對得到參考文獻或站內案例。
const known = new Set([...REFS.map(([tag]) => tag), "工具", "案例 1", "案例 3", "案例 4"]);
[...MAP.left, ...MAP.right].forEach(([name, leaves]) => {
  assert.ok(leaves.length >= 3, name);
  leaves.forEach(([text, src]) => assert.ok(known.has(src), `${name}/${text} 來源 ${src}`));
});
REFS.forEach(([tag, text, url]) => assert.match(url, /^https:\/\/pmc\.ncbi\.nlm\.nih\.gov\/articles\/PMC\d+\/$/, tag));

console.log(report.join("\n"));
console.log("test-teach: all assertions passed");
