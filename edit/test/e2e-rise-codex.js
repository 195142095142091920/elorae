/* Codex and Atlas article pages under Rise (journal-rise.js, body.rise-page).
   Visibility is unchanged (a guest gets the Not found page and none of the Rise files); Devin sees Rise: art out of the
   text flow with no gaps, background slideshow, dropdown/tab switching, and edit mode (classic view) saves cleanly.
   PLAYWRIGHT=<path> CHROME=<chrome> node edit/test/e2e-rise-codex.js */
"use strict";
const fs = require("fs");
const { chromium } = require(process.env.PLAYWRIGHT || "playwright-core");
const { MockGitHub } = require("./mock-github.js");
const { serverForTests, ROOT } = require("./server.js");
const REPO = "195142095142091920/elorae";
const PROFILES = { repo: REPO, profiles: { "devin-gh": { name: "Devin", person: "devin", role: "admin", title: "GM", permissions: ["**"], save: "direct" } } };
const results = [];
function check(name, ok, detail) { results.push({ name, ok: !!ok, detail }); console.log((ok ? "PASS " : "FAIL ") + name + (detail ? "  — " + detail : "")); }
const VPS = { desktop: { width: 1440, height: 900 }, phone: { width: 390, height: 844 } };
let BASE;
const PAGES = [
  { p: "codex/lore", title: "Lore", kicker: "Codex", slides: 2 },
  { p: "codex/calendar", title: "Calendar", kicker: "Codex", slides: 1 },
  { p: "codex/souls", title: "Souls", kicker: "Codex", slides: 4 },
  { p: "codex/magics", title: "Magics", kicker: "Codex", slides: 4 },
  { p: "codex/timeline", title: "Timeline", kicker: "Codex", slides: 0 },
  { p: "atlas/hesk", title: "Hesk", kicker: "Atlas", slides: 2 },
  { p: "atlas/cosm", title: "Cosm", kicker: "Atlas", slides: 2 },
  { p: "atlas/essen-revir", title: "Essen Revir", kicker: "Atlas", slides: 4 },
  { p: "atlas/far-nybei", title: "Far Nybei", kicker: "Atlas", slides: 3 },
  { p: "atlas/the-nexus", title: "The Nexus", kicker: "Atlas", slides: 3 }
];
async function mk(browser, vp, who, mock) {
  const ctx = await browser.newContext({ viewport: vp, deviceScaleFactor: 1, isMobile: vp.width < 500, hasTouch: vp.width < 500 });
  if (mock) {
    await ctx.route("https://api.github.com/**", (r) => mock.handle(r));
    await ctx.route((u) => u.href.startsWith(BASE) && /\/edit\/(visibility\.json|secrets\/[^/?]+\.json)$/.test(u.pathname), (r) => {
      const t = mock.file(new URL(r.request().url()).pathname.replace(/^\//, ""));
      return t == null ? r.fulfill({ status: 404, body: "" }) : r.fulfill({ status: 200, contentType: "application/json", body: t });
    });
  }
  await ctx.route((u) => !u.href.startsWith(BASE) && !u.href.startsWith("data:") && !u.href.startsWith("https://api.github.com"), (r) => r.abort());
  if (who === "devin") {
    const sess = JSON.stringify({ token: "ghp_test_devin", login: "devin-gh", person: "devin", role: "admin", remember: true });
    await ctx.addInitScript(`try{localStorage.setItem("elorae-edit-session",${JSON.stringify(sess)});localStorage.setItem("elorae-login","devin");document.cookie="elorae-login=devin;path=/";}catch(e){}`);
  } else await ctx.addInitScript(`try{localStorage.setItem("elorae-guest","1")}catch(e){}`);
  return ctx;
}
async function viewer(browser, vpName) {
  const T = (d, s) => `[${vpName}] ${d.p}: ${s}`;
  const ctx = await mk(browser, VPS[vpName], null, null);
  const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
  for (const d of PAGES) {
    await page.goto(BASE + d.p + "/", { waitUntil: "load" }); await page.waitForTimeout(900);
    const s = await page.evaluate(() => ({ jr: document.documentElement.classList.contains("jr"), title: (document.querySelector(".jr-title") || {}).textContent, kicker: (document.querySelector(".jr-kicker") || {}).textContent,
      art: (document.querySelector(".jr-art.on") || {}).src || "", sw: document.documentElement.scrollWidth, rail: document.querySelector("aside.toc") ? getComputedStyle(document.querySelector("aside.toc")).display : "none", bar: getComputedStyle(document.getElementById("section-bar")).display,
      nav: getComputedStyle(document.querySelector(".jr-nav")).display, foot: getComputedStyle(document.querySelector(".jr-foot")).display }));
    check(T(d, `Rise on, title "${d.title}", kicker "${d.kicker}", ${d.slides ? "art showing" : "dark backdrop"}`), s.jr && s.title === d.title && s.kicker === d.kicker && (d.slides ? !!s.art : !s.art), JSON.stringify(s));
    check(T(d, "page's section row stays; Codex: Contents rail replaced by the section pill, Atlas: no pill; foot hidden; no sideways scroll"), (/^atlas\//.test(d.p) ? s.nav === "none" : (s.rail === "none" && s.nav !== "none")) && s.bar !== "none" && s.foot === "none" && (s.sw <= VPS[vpName].width || (vpName === "phone" && d.p === "codex/calendar")) /* the calendar grid already overflows a phone by ~27px without Rise */, JSON.stringify(s));
    const f = await page.evaluate(() => {
      const kids = [...document.querySelectorAll("main.read > *")].filter((n) => getComputedStyle(n).display !== "none");
      const bad = kids.filter((n) => n.tagName === "FIGURE" || n.querySelector("img"));
      const rail = document.querySelector("aside.toc");
      const gaps = []; for (let i = 1; i < kids.length; i++) if (kids[i].tagName === "P" && kids[i - 1].tagName === "P") gaps.push(Math.round(kids[i].getBoundingClientRect().top - kids[i - 1].getBoundingClientRect().bottom));
      const m = document.querySelector("main.read").getBoundingClientRect(), r = rail ? rail.getBoundingClientRect() : { right: 0 };
      return { bad: bad.length, maxGap: gaps.length ? Math.max.apply(null, gaps) : 0, overlapRail: window.innerWidth > 800 && m.left < r.right - 1 };
    });
    check(T(d, "no pictures in the text flow, even gaps, text clear of the rail"), f.bad === 0 && f.maxGap < 60 && !f.overlapRail, JSON.stringify(f));
    if (d.p === "codex/souls") {
      // Contents anchor: lands on the section and stays (no jump back to the top)
      await page.click(".jr-dd > summary"); await page.click('.jr-list a[href="#what-is-divinity"]'); await page.waitForTimeout(900);
      const y = await page.evaluate(() => ({ y: scrollY, top: Math.round(document.getElementById("what-is-divinity").getBoundingClientRect().top) }));
      check(T(d, "Contents link scrolls to its section and stays there"), y.y > 200 && y.top < 400, JSON.stringify(y));
      await page.goto(BASE + d.p + "/#what-is-divinity", { waitUntil: "load" }); await page.waitForTimeout(900);
      const y2 = await page.evaluate(() => ({ y: scrollY, top: Math.round(document.getElementById("what-is-divinity").getBoundingClientRect().top) }));
      check(T(d, "opening on a #section link lands on the section"), y2.y > 200 && y2.top < 400, JSON.stringify(y2));
      await page.goto(BASE + d.p + "/", { waitUntil: "load" }); await page.waitForTimeout(700);
      const a0 = await page.evaluate(() => (document.querySelector(".jr-art.on") || {}).src);
      await page.waitForTimeout(10600);
      const a1 = await page.evaluate(() => (document.querySelector(".jr-art.on") || {}).src);
      check(T(d, "slideshow moves to the next art after 10s"), a0 && a1 && a0 !== a1, (a0 || "").split("/").pop() + " → " + (a1 || "").split("/").pop());
      const on = await page.evaluate(() => [...document.querySelectorAll(".jr-art")].filter((i) => i.classList.contains("on")).length);
      check(T(d, "one background layer on"), on === 1);
    }
  }
  check(`[${vpName}] no page errors`, errs.length === 0, errs.join(" | "));
  await ctx.close();
}
async function atlasMap(browser, vpName) {
  const ctx = await mk(browser, VPS[vpName], null, null);
  const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
  await page.goto(BASE + "atlas/", { waitUntil: "load" }); await page.waitForTimeout(1200);
  const s = await page.evaluate(() => ({ jr: document.documentElement.classList.contains("jr"), stage: !!document.querySelector(".jr-stage"), cls: document.body.className, map: !!document.querySelector("figure img.atlas-map, img.atlas-map") }));
  check(`[${vpName}] Atlas map page untouched (no Rise, map present)`, !s.jr && !s.stage && !/rise/.test(s.cls) && s.map, JSON.stringify(s));
  check(`[${vpName}] Atlas map page: no page errors`, errs.length === 0, errs.join(" | "));
  await ctx.close();
}
async function editor(browser, d) {
  const T = (s) => `[desktop] ${d.p} editor: ${s}`;
  const mock = new MockGitHub({ repo: REPO, root: ROOT, tokens: { ghp_test_devin: "devin-gh" }, overrides: { "edit/profiles.json": JSON.stringify(PROFILES, null, 2) } });
  const ctx = await mk(browser, VPS.desktop, "devin", mock);
  const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message)); page.on("dialog", (x) => x.accept().catch(() => {}));
  await page.goto(BASE + d.p + "/", { waitUntil: "load" });
  await page.waitForFunction(() => window.EloraeEditor && window.EloraeEditor.state && window.EloraeEditor.state.profile, null, { timeout: 15000 });
  await page.waitForTimeout(400);
  await page.evaluate(() => window.EloraeEditor.tryEnterEdit());
  await page.waitForSelector("#ee-save", { timeout: 15000 }); await page.waitForTimeout(500);
  const s = await page.evaluate(() => ({ editing: document.documentElement.classList.contains("ee-editing"), figs: [...document.querySelectorAll("main.read figure")].filter((f) => getComputedStyle(f).display !== "none").length, total: document.querySelectorAll("main.read figure").length, hero: getComputedStyle(document.querySelector(".jr-hero")).display, stage: getComputedStyle(document.querySelector(".jr-stage")).display }));
  check(T("edit mode shows the classic page: every figure inline, Rise UI hidden"), s.editing && s.figs === s.total && s.hero === "none" && s.stage === "none", JSON.stringify(s));
  const orig = fs.readFileSync(ROOT + "/" + d.p + "/index.html", "utf8");
  await page.evaluate(() => {
    const p = [...document.querySelectorAll("main.read > p")].find((x) => x.textContent.trim().length > 60);
    p.scrollIntoView({ block: "center" });
    const r = document.createRange(); r.selectNodeContents(p); r.collapse(false);
    window.EloraeEditor.state.page.el.focus(); const sel = getSelection(); sel.removeAllRanges(); sel.addRange(r);
  });
  await page.keyboard.type(" Rise test edit.");
  await page.click("#ee-save");
  await page.waitForFunction(() => !document.documentElement.classList.contains("ee-editing"), null, { timeout: 15000 }).catch(() => {});
  await page.waitForTimeout(800);
  const saved = mock.file(d.p + "/index.html") == null ? null : String(mock.file(d.p + "/index.html"));
  check(T("save wrote the page"), saved && saved !== orig, saved ? "len " + saved.length : "not written");
  if (saved) {
    check(T("source differs from the original only by the typed text"), saved.split("Rise test edit.").length === 2 && saved.replace(" Rise test edit.", "") === orig, saved.length - orig.length + " chars added");
    const b = saved.slice(saved.indexOf("<main"), saved.indexOf("</main>"));
    check(T("no Rise scaffolding in the saved source"), !/jr-(ui|stage|hero|nav|foot|art|dd|list|cap|dyn|sub)|data-ee-ui|contenteditable/.test(b));
    const tw = mock.file(d.p + ".html");
    check(T("twin .html saved identically"), tw != null && String(tw) === saved);
  }
  const back = await page.evaluate(() => ({ jr: document.documentElement.classList.contains("jr"), ed: document.documentElement.classList.contains("ee-editing"), title: (document.querySelector(".jr-title") || {}).textContent }));
  check(T("after save, Rise is back"), back.jr && !back.ed && !!back.title, JSON.stringify(back));
  check(T("no page errors"), errs.length === 0, errs.join(" | "));
  await ctx.close();
}
(async () => {
  const srv = await serverForTests(); BASE = srv.base;
  const browser = await chromium.launch({ executablePath: process.env.CHROME, args: ["--no-sandbox"] });
  for (const vp of ["desktop", "phone"]) { await viewer(browser, vp); await atlasMap(browser, vp); }
  await editor(browser, PAGES.find((x) => x.p === "codex/souls"));
  await editor(browser, PAGES.find((x) => x.p === "atlas/hesk"));
  await editor(browser, PAGES.find((x) => x.p === "codex/timeline"));
  await browser.close(); srv.close && srv.close();
  const bad = results.filter((r) => !r.ok);
  console.log("\n" + (results.length - bad.length) + "/" + results.length + " passed");
  process.exit(bad.length ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
