/* Background caption (journal-rise.js jr7): stays visible while scrolled, light shadow, hover/tap opens a small control
   (prev / dots / next) and fades the page text. PLAYWRIGHT=<path> CHROME=<chrome> [LIVE=https://elorae.world/] [SHOTS=dir] node edit/test/e2e-rise-capctl.js */
"use strict";
const { chromium } = require(process.env.PLAYWRIGHT || "playwright-core");
const fs = require("fs");
const results = [];
function check(name, ok, detail) { results.push({ name, ok: !!ok, detail }); console.log((ok ? "PASS " : "FAIL ") + name + (detail ? "  — " + detail : "")); }
const VPS = { desktop: { width: 1440, height: 900 }, phone: { width: 390, height: 844 } };
const PAGES = [["journal", "journal/"], ["galand", "journal/galands-journal/"], ["ghostly", "journal/ghostly-wanderer/my-tale/"], ["vaerek", "journal/vaereks-journal/"], ["codex-lore", "codex/lore/"], ["atlas-cosm", "atlas/cosm/"]];
let BASE; const SHOTS = process.env.SHOTS || "";
const snap = async (page, name) => { if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); await page.screenshot({ path: SHOTS + "/cap-" + name + ".png" }); } };
async function run(browser, vpName, [key, path]) {
  const T = (s) => `[${vpName} ${key}] ${s}`, vp = VPS[vpName], phone = vpName === "phone";
  const ctx = await browser.newContext({ viewport: vp, deviceScaleFactor: 1, isMobile: phone, hasTouch: phone });
  await ctx.addInitScript(`try{localStorage.setItem("elorae-login","devin");document.cookie="elorae-login=devin;path=/";}catch(e){}`);
  if (!process.env.LIVE) await ctx.route((u) => !u.href.startsWith(BASE) && !u.href.startsWith("data:"), (r) => r.abort());
  const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
  await page.goto(BASE + path, { waitUntil: "domcontentloaded" }); await page.waitForTimeout(2500);
  await page.evaluate(() => scrollTo(0, 700)); await page.waitForTimeout(500);
  const info = () => page.evaluate(() => { const c = document.querySelector(".jr-cap"), u = document.querySelector(".jr-capctl"), cs = getComputedStyle(c), r = c.getBoundingClientRect();
    return { txt: c.textContent, op: +cs.opacity, pe: cs.pointerEvents, live: c.classList.contains("jr-cap-live"), r: [r.left, r.top, r.width, r.height].map(Math.round), y: Math.round(scrollY),
      before: getComputedStyle(c, "::before").backgroundImage.slice(0, 40), ctl: u && { on: u.classList.contains("on"), off: u.classList.contains("jr-capoff"), op: +getComputedStyle(u).opacity, rect: (() => { const q = u.getBoundingClientRect(); return [q.left, q.top, q.width, q.height].map(Math.round); })() },
      fx: document.documentElement.classList.contains("jr-capfx"), main: +getComputedStyle(document.querySelector("main.read")).opacity, art: (document.querySelector(".jr-art.on") || {}).src || "" }; });
  let s = await info();
  if (!s.txt) { check(T("current background has no caption: caption hidden, control hidden"), s.op === 0 && !s.live, JSON.stringify(s)); await snap(page, `${key}-${vpName}`); await ctx.close(); return; }
  check(T("caption visible at full strength while scrolled (y " + s.y + ")"), s.op > 0.85 && s.y > 300 && s.r[3] > 0, JSON.stringify(s.r) + " op " + s.op);
  check(T("soft shadow behind the caption"), /radial-gradient/.test(s.before), s.before);
  await snap(page, `${key}-${vpName}-scrolled`);
  if (!s.live) { check(T("single background: no control (nothing to cycle)"), s.ctl.off && s.pe === "none", JSON.stringify(s.ctl)); await ctx.close(); return; }
  const cx = s.r[0] + s.r[2] / 2, cy = s.r[1] + s.r[3] / 2;
  if (!phone) { await page.mouse.move(cx, cy); } else { await page.touchscreen.tap(cx, cy); }
  await page.waitForTimeout(600);
  let h = await info();
  check(T(phone ? "tap opens the control" : "hover opens the control"), h.fx && h.ctl.on && h.ctl.op > 0.9, JSON.stringify(h.ctl));
  check(T("page text fades (main opacity " + h.main + ")"), h.main < 0.2, "" + h.main);
  check(T("control is on screen and clear of the caption"), h.ctl.rect[0] >= 0 && h.ctl.rect[0] + h.ctl.rect[2] <= vp.width && h.ctl.rect[1] + h.ctl.rect[3] <= h.r[1] + 2 && h.ctl.rect[1] > 60, JSON.stringify(h.ctl.rect) + " cap " + h.r);
  await snap(page, `${key}-${vpName}-hover`);
  const labels = await page.evaluate(() => [...document.querySelectorAll(".jr-capctl button")].map((b) => b.getAttribute("aria-label")));
  check(T("buttons labelled"), labels.length >= 3 && labels.every(Boolean), labels.join(" | "));
  const art0 = h.art, cap0 = h.txt;
  const nxt = await page.$('.jr-capctl [aria-label="Next background"]');
  if (!phone) { const b = await nxt.boundingBox(); await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 6 }); await page.waitForTimeout(350); const m = await info(); check(T("moving onto the control keeps it open"), m.fx && m.ctl.on); await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2); }
  else { const b = await nxt.boundingBox(); await page.touchscreen.tap(b.x + b.width / 2, b.y + b.height / 2); }
  await page.waitForTimeout(900);
  h = await info();
  check(T("Next shows another background"), h.art !== art0 && h.fx, art0.split("/").pop() + " -> " + h.art.split("/").pop());
  const prv = await page.$('.jr-capctl [aria-label="Previous background"]'); const pb = await prv.boundingBox();
  if (!phone) await page.mouse.click(pb.x + pb.width / 2, pb.y + pb.height / 2); else await page.touchscreen.tap(pb.x + pb.width / 2, pb.y + pb.height / 2);
  await page.waitForTimeout(900);
  h = await info();
  check(T("Previous returns to the first one"), h.art === art0 && h.txt === cap0, h.art.split("/").pop());
  const dots = await page.$$(".jr-capctl .jr-cd");
  if (dots.length > 1) { const d = await dots[dots.length - 1].boundingBox(); if (!phone) await page.mouse.click(d.x + d.width / 2, d.y + d.height / 2); else await page.touchscreen.tap(d.x + d.width / 2, d.y + d.height / 2); await page.waitForTimeout(900); h = await info(); check(T("a dot picks that background"), h.art !== art0 && h.ctl.on, h.art.split("/").pop()); }
  if (!phone) { await page.mouse.move(700, 120, { steps: 4 }); await page.waitForTimeout(700); h = await info(); check(T("leaving closes it and the text comes back"), !h.fx && !h.ctl.on && h.main > 0.95, "main " + h.main); }
  else { await page.touchscreen.tap(cx, cy); await page.waitForTimeout(500); h = await info(); check(T("tapping the caption again closes it"), !h.fx && h.main > 0.95); await page.touchscreen.tap(cx, cy); await page.waitForTimeout(400);
    await page.touchscreen.tap(vp.width / 2, 120); await page.waitForTimeout(500); h = await info(); check(T("tapping elsewhere closes it"), !h.fx && !h.ctl.on);
    await page.touchscreen.tap(cx, cy); await page.waitForTimeout(400); await page.evaluate(() => scrollTo(0, 1200)); await page.waitForTimeout(500); h = await info(); check(T("scrolling closes it"), !h.fx && !h.ctl.on); }
  /* jr10: Codex / Atlas edit mode hides the Rise UI (classic page); journals stay in Rise, where the caption is edited in
     place and the background control is off (the art panel replaces it) */
  const ed = await page.evaluate(async () => { document.documentElement.classList.add("ee-editing"); await new Promise((r) => setTimeout(r, 120)); const u = document.querySelector(".jr-capctl"), c = document.querySelector(".jr-cap"); const r = [getComputedStyle(u).display, getComputedStyle(c).display, u.getAttribute("data-ee-ui"), document.body.classList.contains("rise-page"), u.classList.contains("on"), getComputedStyle(u).pointerEvents]; document.documentElement.classList.remove("ee-editing"); await new Promise((r) => setTimeout(r, 120)); return r; });
  if (ed[3]) check(T("edit mode hides the caption UI; marked data-ee-ui"), ed[0] === "none" && ed[1] === "none" && ed[2] === "1", ed.join(","));
  else check(T("edit mode: caption stays (edited in place), background control off; data-ee-ui"), ed[0] === "none" && ed[1] !== "none" && ed[2] === "1" && !ed[4], ed.join(","));
  check(T("no page errors"), errs.length === 0, errs.join(" | "));
  await ctx.close();
}
(async () => {
  let srv; if (process.env.LIVE) BASE = process.env.LIVE; else { srv = await require("./server.js").serverForTests(); BASE = srv.base; }
  const browser = await chromium.launch({ executablePath: process.env.CHROME || undefined, args: ["--no-sandbox"] });
  try { for (const vp of ["desktop", "phone"]) for (const p of PAGES.filter((q) => !process.env.ONLY || q[0] === process.env.ONLY)) { try { await run(browser, vp, p); } catch (e) { check(`[${vp} ${p[0]}] stage ran`, false, e.stack.split("\n").slice(0, 3).join(" ")); } } }
  finally { await browser.close(); if (srv) srv.close(); }
  const fail = results.filter((r) => !r.ok); console.log(`\n${results.length - fail.length}/${results.length} passed`); process.exit(fail.length ? 1 : 0);
})();
