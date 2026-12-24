const assert = require("node:assert/strict");
const path = require("node:path");
const {createRequire} = require("node:module");
const fromFunctions = createRequire(path.resolve(__dirname, "../functions/package.json"));
const origin = process.env.VISUAL_QUESTION_BANK_TEST_ORIGIN || "http://127.0.0.1:8769";
assert.match(origin, /^http:\/\/(127\.0\.0\.1|localhost):\d+$/);

(async () => {
  const {default: puppeteer} = await import(fromFunctions.resolve("puppeteer"));
  const browser = await puppeteer.launch({executablePath: process.env.CHROME_BIN || "/usr/bin/chromium", headless: true,
    args: ["--no-sandbox", "--disable-dev-shm-usage"]});
  try {
    const page = await browser.newPage();
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.setRequestInterception(true);
    const rows = [
      {country: "Malaysia", level: "primary", year: 4, subject: "科学 (Science)", topic: "科学技能", language: "Chinese", difficulty: "easy", total: 4, unused: 2, unknown: 1},
      {country: "Malaysia", level: "primary", year: 3, subject: "அறிவியல் (Science)", topic: "அடர்த்தி", language: "Tamil", difficulty: "medium", total: 2, unused: 1, unknown: 0},
      {country: "Malaysia", level: "primary", year: 3, subject: "அறிவியல் (Science)", topic: "அடர்த்தி", language: "Tamil", difficulty: "hard", total: 0, unused: 0, unknown: 0},
    ];
    await page.exposeFunction("loadCounts", () => rows);
    page.on("request", request => {
      const url = new URL(request.url());
      let body;
      if (url.pathname.endsWith("site_admin_page_loader.js")) body = "document.documentElement.hidden = false; await import('/features/question/pages/admin/visual_question_bank.js');";
      if (url.pathname.startsWith("/__/firebase/") || url.pathname === "/init_fb.js") body = "";
      if (url.pathname.endsWith("/question_module.js")) body = "export const listVisualQuestionInventory = () => window.loadCounts();";
      if (typeof body === "string") void request.respond({status: 200, contentType: "application/javascript", body});
      else void request.continue();
    });
    await page.goto(origin + "/features/question/pages/admin/visual_question_bank.html");
    await page.waitForSelector("#inventory", {visible: true});
    const value = id => page.$eval("#" + id, el => el.textContent);
    assert.deepEqual(await Promise.all(["total-count", "unused-count", "unknown-count"].map(value)), ["6", "3", "1"]);
    await page.select('[data-filter="language"]', "Tamil");
    assert.equal(await value("total-count"), "2");
    assert.equal((await page.$$("#inventory-rows tr")).length, 2);
    await page.select('[data-filter="difficulty"]', "easy");
    assert.match(await value("inventory-rows"), /No rows match/);
    await page.click("#refresh-inventory");
    await page.waitForSelector("#inventory", {visible: true});
    assert.equal(await value("total-count"), "0");
    await page.select('[data-filter="language"]', "");
    await page.select('[data-filter="difficulty"]', "");
    await page.setViewport({width: 390, height: 844});
    const layout = await page.evaluate(() => ({
      width: document.documentElement.scrollWidth, viewport: window.innerWidth,
      scrollableTable: document.querySelector(".table-frame").scrollWidth > document.querySelector(".table-frame").clientWidth
    }));
    assert.equal(layout.width, layout.viewport);
    assert.equal(layout.scrollableTable, true);
    assert.deepEqual(errors, []);
    console.log("Passed dashboard counts, filters, empty state, refresh, and mobile layout.");
  } finally {
    await browser.close();
  }
})().catch(error => {console.error(error); process.exitCode = 1;});
