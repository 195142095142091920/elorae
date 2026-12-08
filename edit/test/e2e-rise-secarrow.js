/* Codex section pill (journal-rise.js jr8): after the pill arrows, a dropdown pick or a #section link, the section
   heading lands 24px below the pill's bottom edge (desktop + phone); the pill shows that section.
   PLAYWRIGHT=<path> CHROME=<chrome> [LIVE=https://elorae.world/] [SHOTS=dir] node edit/test/e2e-rise-secarrow.js */
"use strict";
const { chromium } = require(process.env.PLAYWRIGHT || "playwright-core");
const fs = require("fs");
const results = [];
function check(name, ok, detail) { results.push({ name, ok: !!ok, detail }); console.log((ok ? "PASS " : "FAIL ") + name + (detail ? "  — " + detail : "")); }
const VPS = { desktop: { width: 1440, height: 900 }, phone: { width: 390, height: 844 } };
const okGap = (s) => ((s.gap >= 18 && s.gap <= 30) || (s.bottomed && s.gap > 30)) && s.pill === s.text;
const SHOTS = process.env.SHOTS || "";
let BASE;
const info = (page) => page.evaluate(() => {
  const n = document.querySelector(".jr-nav").getBoundingClientRect(), id = decodeURIComponent((location.hash || "").slice(1)), t = id ? document.getElementById(id) : null;
  const max = document.documentElement.scrollHeight - innerHeight;
  return { id, gap: t ? Math.round(t.getBoundingClientRect().top - n.bottom) : null, bottomed: scrollY >= max - 2, pill: ((document.querySelector(".jr-sl") || {}).textContent || "").trim(), text: t ? t.textContent.trim() : "" };
});
const snap = async (page, n) => { if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); await page.screenshot({ path: SHOTS + "/arrowfix-" + n + ".png" }); } };
async function newPage(browser, vpName) {
  const vp = VPS[vpName], phone = vpName === "phone";
  const ctx = await browser.newContext({ viewport: vp, isMobile: phone, hasTouch: phone });
  await ctx.addInitScript(`try{localStorage.setItem("elorae-login","devin")}catch(e){}`);
  if (!process.env.LIVE) await ctx.route((u) => !u.href.startsWith(BASE) && !u.href.startsWith("data:"), (r) => r.abort());
  const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
  return { ctx, page, errs };
}
async function codex(browser, vpName, pg) {
  const T = (s) => `[${vpName} ${pg}] ${s}`;
  const { ctx, page, errs } = await newPage(browser, vpName);
  await page.goto(BASE + pg, { waitUntil: "domcontentloaded" }); await page.waitForTimeout(2500);
  await page.click(".jr-nav .jr-next"); await page.waitForTimeout(900);
  let s = await info(page);
  check(T("next arrow -> 1st section, heading 24px under the pill"), /gap/.test("") || okGap(s), JSON.stringify(s));
  await page.click(".jr-nav .jr-next"); await page.waitForTimeout(900);
  s = await info(page);
  check(T("next arrow -> 2nd section, heading 24px under the pill, pill shows it"), okGap(s), JSON.stringify(s));
  if (pg === "codex/souls/") await snap(page, `souls-${vpName}`); else if (pg === "codex/lore/") await snap(page, `lore-${vpName}`);
  await page.click(".jr-nav .jr-prev"); await page.waitForTimeout(900);
  s = await info(page);
  check(T("previous arrow -> heading 24px under the pill, pill shows it"), okGap(s), JSON.stringify(s));
  await page.click(".jr-dd > summary"); await page.waitForTimeout(300);
  const sec = await page.$$eval(".jr-list a[data-sec]", (a) => a.map((x) => x.getAttribute("data-sec")));
  await page.click(`.jr-list a[data-sec="${sec[3] || sec[1]}"]`); await page.waitForTimeout(900);
  s = await info(page);
  check(T("dropdown pick -> heading 24px under the pill, pill shows it"), okGap(s), JSON.stringify(s));
  await page.goto(BASE + pg + "#" + (sec[2] || sec[1]), { waitUntil: "domcontentloaded" }); await page.waitForTimeout(2800);
  s = await info(page);
  check(T("#section link on open -> heading 24px under the pill, pill shows it"), okGap(s), JSON.stringify(s));
  check(T("no page errors"), errs.length === 0, errs.join(" | "));
  await ctx.close();
}
async function journal(browser, vpName) {
  const T = (s) => `[${vpName} journal] ${s}`;
  const { ctx, page, errs } = await newPage(browser, vpName);
  await page.goto(BASE + "journal/", { waitUntil: "domcontentloaded" }); await page.waitForTimeout(2500);
  await page.click(".jr-dd > summary"); await page.waitForTimeout(300);
  await page.click('.jr-list a[data-jr="iii-xlvii"]'); await page.waitForTimeout(900);
  await page.evaluate(() => scrollTo(0, 500)); await page.waitForTimeout(200);
  await page.click(".jr-nav .jr-next"); await page.waitForTimeout(1200);
  const s = await page.evaluate(() => ({ y: Math.round(scrollY), hash: location.hash }));
  check(T("chapter arrow opens the chapter on its art at the top (no heading under the pill)"), s.y === 0, JSON.stringify(s));
  check(T("no page errors"), errs.length === 0, errs.join(" | "));
  await ctx.close();
}
(async () => {
  let srv; if (process.env.LIVE) BASE = process.env.LIVE; else { srv = await require("./server.js").serverForTests(); BASE = srv.base; }
  const browser = await chromium.launch({ executablePath: process.env.CHROME || undefined, args: ["--no-sandbox"] });
  try { for (const vp of ["desktop", "phone"]) { for (const pg of ["codex/souls/", "codex/lore/", "codex/magics/"]) { try { await codex(browser, vp, pg); } catch (e) { check(`[${vp} ${pg}] stage ran`, false, e.stack.split("\n").slice(0, 3).join(" ")); } }
    try { await journal(browser, vp); } catch (e) { check(`[${vp} journal] stage ran`, false, e.stack.split("\n").slice(0, 3).join(" ")); } } }
  finally { await browser.close(); if (srv) srv.close(); }
  const fail = results.filter((r) => !r.ok); console.log(`\n${results.length - fail.length}/${results.length} passed`); process.exit(fail.length ? 1 : 0);
})();
