const assert = require("node:assert/strict");
const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const { chromium } = require("/Users/YHTseng/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright");

// Playwright 版本與已下載的瀏覽器不一致時，改用快取中最新的 headless shell。
function headlessShell() {
  if (process.env.CHROMIUM_PATH) return process.env.CHROMIUM_PATH;
  const cacheDir = path.join(os.homedir(), "Library/Caches/ms-playwright");
  const dirs = fs.existsSync(cacheDir) ? fs.readdirSync(cacheDir).filter((name) => name.startsWith("chromium_headless_shell-")).sort().reverse() : [];
  for (const dir of dirs) {
    const candidate = path.join(cacheDir, dir, "chrome-headless-shell-mac-arm64/chrome-headless-shell");
    if (fs.existsSync(candidate)) return candidate;
  }
  return undefined;
}

const root = __dirname;
const sampleCsv = `Device Timestamp,Historic Glucose mg/dL,Scan Glucose mg/dL
2026-07-01 00:00,62,
2026-07-01 03:00,68,
2026-07-01 07:00,102,
2026-07-01 09:00,225,
2026-07-01 12:00,142,
2026-07-01 14:00,188,
2026-07-01 18:00,156,
2026-07-01 20:00,261,
2026-07-01 23:00,214,
2026-07-02 00:00,72,
2026-07-02 03:00,61,
2026-07-02 07:00,112,
2026-07-02 09:00,,238,
2026-07-02 12:00,148,
2026-07-02 14:00,176,
2026-07-02 18:00,154,
2026-07-02 20:00,252,
2026-07-02 23:00,202,`;

function contentType(filePath) {
  if (filePath.endsWith(".html")) return "text/html; charset=utf-8";
  if (filePath.endsWith(".css")) return "text/css; charset=utf-8";
  if (filePath.endsWith(".js")) return "text/javascript; charset=utf-8";
  if (filePath.endsWith(".svg")) return "image/svg+xml";
  if (filePath.endsWith(".webmanifest")) return "application/manifest+json";
  return "application/octet-stream";
}

function startServer() {
  const server = http.createServer((req, res) => {
    const url = new URL(req.url, "http://127.0.0.1");
    const safePath = path.normalize(url.pathname === "/" ? "/index.html" : url.pathname);
    const filePath = path.join(root, safePath);
    if (!filePath.startsWith(root)) {
      res.writeHead(403);
      res.end("Forbidden");
      return;
    }
    fs.readFile(filePath, (error, data) => {
      if (error) {
        res.writeHead(404);
        res.end("Not found");
        return;
      }
      res.writeHead(200, { "Content-Type": contentType(filePath) });
      res.end(data);
    });
  });

  return new Promise((resolve) => {
    server.listen(0, "127.0.0.1", () => {
      resolve({ server, url: `http://127.0.0.1:${server.address().port}` });
    });
  });
}

(async () => {
  const targetUrl = process.env.TARGET_URL;
  const localServer = targetUrl ? null : await startServer();
  const url = targetUrl || localServer.url;
  const csvPath = path.join(os.tmpdir(), `libreview-smoke-${Date.now()}.csv`);
  fs.writeFileSync(csvPath, sampleCsv);
  const browser = await chromium.launch({ headless: true, executablePath: headlessShell() });
  try {
    const page = await browser.newPage({ viewport: { width: 1360, height: 900 } });
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    page.on("console", (message) => message.type() === "error" && errors.push(message.text()));
    await page.goto(url, { waitUntil: "networkidle" });
    await assert.doesNotReject(page.locator("#priorityText").waitFor({ timeout: 3000 }));
    assert.match(await page.locator("#priorityText").innerText(), /維持|先/);
    await page.selectOption("#kidneyContext", "HD_MWF");
    await page.locator("input[name='therapy'][value='Ryzodeg']").check();
    await page.locator("#ryzodegBreakfastDose").fill("18");
    await page.locator("#ryzodegDinnerDose").fill("10");
    await page.locator("#csvFile").setInputFiles(csvPath);
    await page.waitForFunction(() => document.querySelector("#readingCount")?.textContent.includes("18 筆"));
    assert.match(await page.locator("#fileStatus").innerText(), /已匯入 18 筆/);
    assert.match(await page.locator("#reportText").inputValue(), /AGP 判讀摘要/);
    assert.match(await page.locator("#reportText").inputValue(), /Ryzodeg/);
    assert.match(await page.locator("#reportText").inputValue(), /透析日/);
    assert.match(await page.locator("#priorityText").innerText(), /低血糖/);
    assert.equal(await page.locator("#dialysisRail span.active").count(), 3);
    assert.ok(await page.locator("#trendChart svg").count());
    assert.ok(await page.locator("#agpChart svg").count());

    await page.setViewportSize({ width: 390, height: 860 });
    await page.waitForTimeout(100);
    const bodyWidth = await page.evaluate(() => document.body.scrollWidth);
    assert.ok(bodyWidth <= 430, `mobile layout overflowed: ${bodyWidth}`);

    // 懷孕目標切換與手動模式。
    await page.setViewportSize({ width: 1360, height: 900 });
    await page.selectOption("#diabetesType", "gestational diabetes");
    assert.match(await page.locator("#targetNote").innerText(), /懷孕/);
    assert.match(await page.locator("#rangeChart").innerText(), /63-140/);
    assert.match(await page.locator("#lblTir").innerText(), /63-140/);
    await page.selectOption("#diabetesType", "type 2 diabetes");
    await page.locator("#useManual").click();
    assert.match(await page.locator("#trendChart").innerText(), /手動/);
    assert.equal(await page.locator("#doseGrid").isVisible(), true);
    await page.locator("input[name='therapy'][value='Ryzodeg']").uncheck();
    assert.equal(await page.locator("#doseGrid").isVisible(), false);
    await page.fill("#manualAverage", "154");
    assert.equal(await page.inputValue("#manualGmi"), "7");
    if (process.env.SHOT) {
      await page.locator("#csvFile").setInputFiles(csvPath);
      await page.waitForTimeout(200);
      await page.screenshot({ path: process.env.SHOT, fullPage: true });
    }
    // 教學分頁：深連結、病例帶入、考題作答、心智圖。
    await page.goto(`${url}/#cases`, { waitUntil: "networkidle" });
    assert.equal(await page.locator("#view-cases").isVisible(), true);
    assert.equal(await page.locator("#view-tool").isVisible(), false);
    assert.equal(await page.locator(".case-tab").count(), 6);
    for (let i = 0; i < 6; i += 1) {
      await page.locator(".case-tab").nth(i).click();
      assert.ok(await page.locator("#caseAgp svg").count(), `case ${i + 1} AGP`);
      assert.equal(await page.locator(".case-step").count(), 3);
      await page.locator(".case-step summary").nth(1).click();
      assert.doesNotMatch(await page.locator("#caseBody").innerText(), /undefined|NaN/);
    }
    await page.locator(".case-tab").nth(3).click();
    await page.locator("#caseLoad").click();
    assert.equal(await page.locator("#view-tool").isVisible(), true);
    assert.equal(await page.locator("#readingCount").innerText().then((text) => /每 15 分/.test(text)), true);
    assert.match(await page.locator("#fileStatus").innerText(), /示範案例 4（合成資料）/);
    assert.equal(await page.inputValue("#kidneyContext"), "HD_MWF");
    assert.equal(await page.locator("#doseGrid").isVisible(), true);
    assert.equal(await page.locator("#dialysisRail span.active").count(), 3);
    assert.match(await page.locator("#targetLabel").innerText(), /高齡/);
    assert.match(await page.locator("#reportText").inputValue(), /透析日低血糖/);

    await page.locator("#tab-quiz").click();
    assert.equal(await page.locator(".qitem").count(), 20);
    await page.locator(".opt[data-q='0'][data-o='0']").click();
    assert.match(await page.locator("#quizScore").innerText(), /已答 1\/20，答對 1/);
    await page.locator(".opt[data-q='1'][data-o='0']").click();
    assert.match(await page.locator(".qitem").nth(1).innerText(), /答錯，正確答案 B/);
    assert.equal(await page.locator(".opt[data-q='0']:disabled").count(), 4);
    await page.locator("#quizFilter button[data-lv='adv']").click();
    assert.equal(await page.locator(".qitem").count(), 10);
    await page.locator("#quizReset").click();
    assert.match(await page.locator("#quizScore").innerText(), /已答 0\/20/);

    await page.locator("#tab-map").click();
    assert.ok(await page.locator(".mm-node").count() >= 12);
    assert.equal(await page.locator("#mm svg.links path").count(), await page.locator(".mm-node").count());
    await page.locator("#mapOpen").click();
    assert.equal(await page.locator(".mm-node ul:visible").count(), await page.locator(".mm-node").count());
    assert.ok(await page.locator("#refList li").count() >= 10);
    for (const hash of ["cases", "quiz", "map"]) {
      await page.goto(`${url}/#${hash}`);
      await page.setViewportSize({ width: 390, height: 860 });
      await page.waitForTimeout(100);
      const width = await page.evaluate(() => document.documentElement.scrollWidth);
      assert.ok(width <= 392, `${hash} mobile overflow: ${width}`);
      await page.setViewportSize({ width: 1360, height: 900 });
    }

    assert.deepEqual(errors, []);
    console.log("test-ui: all assertions passed");
  } finally {
    await browser.close();
    if (localServer) localServer.server.close();
    fs.rmSync(csvPath, { force: true });
  }
})();
