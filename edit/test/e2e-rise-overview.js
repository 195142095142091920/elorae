/* Atlas Overview (atlas/index.html, body.atlas-overview) under Rise (jr12 / ao1, D Dec 9 2026): the interactive map is the
   opening background and stays in the text; hotspots, peek links and the zoom still work; the region row's Overview link
   lands on it; edit stays in Rise (text, caption, art panel, cycle) and saves clean source (twins equal, no runtime nodes).
   PLAYWRIGHT=<path> CHROME=<chrome> [SHOTS=dir] node edit/test/e2e-rise-overview.js */
"use strict";
const fs = require("fs");
const { chromium } = require(process.env.PLAYWRIGHT || "playwright-core");
const { MockGitHub } = require("./mock-github.js");
const { serverForTests, ROOT } = require("./server.js");
const REPO = "195142095142091920/elorae";
const PROFILES = { repo: REPO, profiles: { "devin-gh": { name: "Devin", person: "devin", role: "admin", title: "GM", permissions: ["**"], save: "direct" } } };
const SHOTS = process.env.SHOTS || "";
const results = [];
function check(name, ok, detail) { results.push({ name, ok: !!ok, detail }); console.log((ok ? "PASS " : "FAIL ") + name + (detail ? "  — " + detail : "")); }
const VPS = { desktop: { width: 1440, height: 900 }, phone: { width: 390, height: 844 } };
let BASE;
async function ctxFor(browser, vp, mock) {
  const ctx = await browser.newContext({ viewport: vp, deviceScaleFactor: 1, isMobile: vp.width < 500, hasTouch: vp.width < 500 });
  await ctx.route("https://api.github.com/**", (r) => mock.handle(r));
  await ctx.route((u) => u.href.startsWith(BASE) && /\/edit\/(visibility\.json|secrets\/[^/?]+\.json)$/.test(u.pathname), (r) => {
    const t = mock.file(new URL(r.request().url()).pathname.replace(/^\//, ""));
    return t == null ? r.fulfill({ status: 404, body: "" }) : r.fulfill({ status: 200, contentType: "application/json", body: t });
  });
  await ctx.route((u) => !u.href.startsWith(BASE) && !u.href.startsWith("data:") && !u.href.startsWith("blob:") && !u.href.startsWith("https://api.github.com"), (r) => r.abort());
  const sess = JSON.stringify({ token: "ghp_test_devin", login: "devin-gh", person: "devin", role: "admin", remember: true });
  await ctx.addInitScript(`try{localStorage.setItem("elorae-edit-session",${JSON.stringify(sess)});localStorage.setItem("elorae-login","devin");document.cookie="elorae-login=devin;path=/";}catch(e){}`);
  return ctx;
}
const mkMock = () => new MockGitHub({ repo: REPO, root: ROOT, tokens: { ghp_test_devin: "devin-gh" }, overrides: { "edit/profiles.json": JSON.stringify(PROFILES, null, 2) } });
const base = (u) => decodeURIComponent(String(u || "")).split("?")[0].split("/").pop();
const st = (page) => page.evaluate(() => {
  const R = document.documentElement, vis = (n) => !!n && getComputedStyle(n).display !== "none" && getComputedStyle(n).visibility !== "hidden";
  const main = document.querySelector("main.read, main.art-body");
  return { jr: R.classList.contains("jr"), editing: R.classList.contains("ee-editing"), classic: R.classList.contains("jr-classic"),
    hero: vis(document.querySelector(".jr-hero")), title: (document.querySelector(".jr-title") || {}).textContent,
    nav: vis(document.querySelector(".jr-nav")), apbtn: [...document.querySelectorAll(".jr-apbtn")].some(vis), apn: ([...document.querySelectorAll(".jr-apn")].find((n) => vis(n.parentNode)) || {}).textContent,
    sum: (document.querySelector(".jr-dd > summary") || {}).textContent, rail: vis(document.querySelector("aside.toc")),
    figsInFlow: [...document.querySelectorAll("main.read > figure")].filter(vis).length,
    art: decodeURIComponent(((document.querySelector(".jr-art.on") || {}).getAttribute ? document.querySelector(".jr-art.on").getAttribute("data-jr-src") : "") || ""),
    cap: (document.querySelector(".jr-cap") || {}).textContent,
    heroImg: decodeURIComponent((document.querySelector(".art-hero > img") || {}).getAttribute ? document.querySelector(".art-hero > img").getAttribute("src") : ""),
    heroPos: document.querySelector("section.art-hero") ? getComputedStyle(document.querySelector("section.art-hero")).position : "",
    panelBg: main ? getComputedStyle(main).backgroundColor + "|" + getComputedStyle(main).borderImageSource : "",
    swap: vis(document.querySelector(".art-swap")), plates: [...document.querySelectorAll("aside.cx-plates figure")].map((f) => decodeURIComponent(f.getAttribute("data-src")).split("/").pop()),
    sw: R.scrollWidth, y: Math.round(scrollY) };
});
const thumbs = (page) => page.evaluate(() => [...document.querySelectorAll(".jr-ap.on .jr-ap-th[data-i]")].map((b) => decodeURIComponent(b.querySelector("img").getAttribute("src")).split("?")[0].split("/").pop()));
async function enter(page) {
  await page.waitForFunction(() => window.EloraeEditor && window.EloraeEditor.state && window.EloraeEditor.state.profile, null, { timeout: 15000 });
  await page.waitForTimeout(300);
  await page.evaluate(() => window.EloraeEditor.tryEnterEdit());
  await page.waitForSelector("#ee-save", { timeout: 15000 }); await page.waitForTimeout(600);
}
async function caretEnd(page, fnSrc) {
  await page.evaluate((src) => {
    const n = (new Function("return (" + src + ")"))()();
    n.scrollIntoView({ block: "center" });
    const r = document.createRange(); r.selectNodeContents(n); r.collapse(false);
    window.EloraeEditor.state.page.el.focus(); const sel = getSelection(); sel.removeAllRanges(); sel.addRange(r);
  }, fnSrc);
}
async function pickGallery(page, id) {
  await page.click(".jr-ap.on .jr-ap-add"); await page.waitForSelector(`#ee-panel [data-gal-id="${id}"]`, { timeout: 15000 });
  await page.click(`#ee-panel [data-gal-id="${id}"]`); await page.waitForSelector("#ee-galm-pick", { timeout: 5000 });
  await page.click("#ee-galm-pick"); await page.waitForTimeout(600);
}
async function save(page, mock, path, twin) {
  await page.click("#ee-save");
  await page.waitForFunction(() => !document.documentElement.classList.contains("ee-editing"), null, { timeout: 20000 }).catch(() => {});
  await page.waitForTimeout(900);
  const s = mock.file(path) == null ? null : String(mock.file(path)), t = mock.file(twin) == null ? null : String(mock.file(twin));
  return { saved: s, twin: t };
}
const mainOf = (h) => h.slice(h.indexOf("<main"), h.indexOf("</main>"));
const figSrcs = (seg) => (seg.match(/<figure[^>]*>\s*<img [^>]*src="([^"]+)"/g) || []).map((x) => base(/src="([^"]+)"/.exec(x)[1]));
const scaffold = (seg) => /jr-(ui|stage|hero|nav|foot|art|dd|list|cap|dyn|ap|ed)\b|ar-ap|ar-ednav|data-ee-|contenteditable|cx-gen|cx-plate/.test(seg);


const origHtml = fs.readFileSync(ROOT + "/atlas/index.html", "utf8");
const textOf = (h) => mainOf(h).replace(/<figure[\s\S]*?<\/figure>/g, "").replace(/<[^>]+>/g, " ").replace(/&quot;/g, '"').replace(/&#x27;/g, "'").replace(/\s+/g, " ").trim();

async function view(browser, vpName) {
  const T = (s) => `[${vpName}] overview: ${s}`;
  const mock = mkMock(); const ctx = await browser.newContext({ viewport: VPS[vpName], isMobile: vpName === "phone", hasTouch: vpName === "phone" });
  await ctx.route((u) => !u.href.startsWith(BASE) && !u.href.startsWith("data:") && !u.href.startsWith("blob:"), (r) => r.abort());
  await ctx.addInitScript(`try{localStorage.setItem("elorae-login","devin");document.cookie="elorae-login=devin;path=/";}catch(e){}`);
  const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
  await page.goto(BASE + "atlas/", { waitUntil: "domcontentloaded" }); await page.waitForTimeout(2500);
  let s = await st(page);
  check(T("Rise: hero 'Overview', one background (the map), region row visible, map in the text"), s.jr && !s.editing && s.hero && s.title === "Overview" && /EloraeLowRes/.test(s.art) && s.figsInFlow === 1 && !s.nav, JSON.stringify(s));
  const o = await page.evaluate(() => ({ body: document.body.className, row: [...document.querySelectorAll("#section-bar a")].map((a) => a.textContent + (a.classList.contains("active") ? "*" : "")).join("|"),
    hot: document.querySelectorAll(".nt-hot").length, cue: !!document.querySelector(".jr-cue"), sw: document.documentElement.scrollWidth, mapW: Math.round(document.querySelector("img.atlas-map").getBoundingClientRect().width), vw: innerWidth }));
  check(T("region row intact with Overview active; 9 hotspots; no sideways scroll"), o.row === "Overview*|Cosm|Essen Revir|Far Nybei|Hesk|The Nexus" && o.hot === 9 && o.sw <= o.vw, JSON.stringify(o));
  check(T("text verbatim (same words as the committed page)"), (await page.evaluate(() => [...document.querySelectorAll("main.read > h2, main.read > p")].map((n) => n.textContent.replace(/\s+/g, " ").trim()).join(" | "))) === (origHtml.match(/<(h2|p)[ >][\s\S]*?<\/\1>/g) || []).map((x) => x.replace(/<[^>]+>/g, "").replace(/&quot;/g, '"').replace(/\s+/g, " ").trim()).join(" | "));
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/overview-local-${vpName}-open.png` });
  await page.mouse.wheel(0, VPS[vpName].height * 2); await page.waitForTimeout(900);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/overview-local-${vpName}-map.png` });
  /* map interactions */
  await page.evaluate(() => document.querySelector(".nt-hot[aria-label='Hesk']").scrollIntoView({ block: "center" })); await page.waitForTimeout(300);
  await page.click(".nt-hot[aria-label='Hesk']"); await page.waitForTimeout(300);
  const p1 = await page.evaluate(() => ({ name: (document.querySelector("#nt-place .nt-place-name") || {}).textContent, atlas: (document.querySelector("#nt-place a") || {}).href, rows: document.querySelectorAll("#nt-place .nt-place-row").length, on: !!document.querySelector(".nt-hot.on"), vis: (() => { const r = document.getElementById("nt-place").getBoundingClientRect(); return r.height > 0; })() }));
  check(T("hotspot opens its panel with the Atlas link"), p1.name === "Hesk" && /\/atlas\/hesk\.html$/.test(p1.atlas || "") && p1.on && p1.vis, JSON.stringify(p1));
  await page.click(".nt-hot[aria-label='Hesk']"); await page.waitForTimeout(150);
  check(T("hotspot toggles closed"), await page.evaluate(() => !document.querySelector(".nt-hot.on")));
  await page.evaluate(() => document.querySelector("img.atlas-map").scrollIntoView({ block: "center" })); await page.waitForTimeout(200);
  const box = await page.evaluate(() => { const r = document.querySelector("img.atlas-map").getBoundingClientRect(); return { x: r.left + r.width * 0.3, y: r.top + r.height * 0.78 }; });
  await page.mouse.click(box.x, box.y); await page.waitForTimeout(400);
  check(T("clicking the map opens the zoom view"), await page.evaluate(() => { const z = document.getElementById("map-zoom"); return !!z && !z.hidden; }));
  await page.keyboard.press("Escape"); await page.waitForTimeout(200);
  check(T("zoom closes"), await page.evaluate(() => document.getElementById("map-zoom").hidden));
  check(T("no page errors"), errs.length === 0, errs.join(" | "));
  await ctx.close();
}
async function row(browser) {
  const ctx = await browser.newContext({ viewport: VPS.desktop });
  await ctx.route((u) => !u.href.startsWith(BASE) && !u.href.startsWith("data:") && !u.href.startsWith("blob:"), (r) => r.abort());
  await ctx.addInitScript(`try{localStorage.setItem("elorae-login","devin");document.cookie="elorae-login=devin;path=/";}catch(e){}`);
  const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
  await page.goto(BASE + "atlas/hesk/", { waitUntil: "domcontentloaded" }); await page.waitForTimeout(1500);
  await page.click('#section-bar a[href="/atlas/"]'); await page.waitForTimeout(2200);
  const s = await st(page);
  check("[desktop] Overview link in a region page's row lands on the Overview in Rise", /\/atlas\/$/.test(page.url()) && s.jr && s.title === "Overview", page.url() + " " + s.title);
  await page.click('#section-bar a[href="/atlas/hesk/"]'); await page.waitForTimeout(2200);
  const s2 = await st(page);
  check("[desktop] and back to Hesk (unchanged Rise page)", /\/atlas\/hesk\/$/.test(page.url()) && s2.jr && s2.title === "Hesk", s2.title);
  check("[desktop] row: no page errors", errs.length === 0, errs.join(" | "));
  await ctx.close();
}
async function edit(browser, vpName) {
  const T = (s) => `[${vpName}] overview edit: ${s}`;
  const mock = mkMock(); const ctx = await ctxFor(browser, VPS[vpName], mock);
  const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message)); page.on("dialog", (d) => d.accept().catch(() => {}));
  await page.goto(BASE + "atlas/", { waitUntil: "domcontentloaded" }); await page.waitForTimeout(900);
  await enter(page);
  let s = await st(page);
  check(T("Edit keeps the Rise view: hero, art button with 1 background, map still in the text"), s.editing && s.jr && !s.classic && s.hero && s.apbtn && s.apn === "1" && s.figsInFlow === 1, JSON.stringify(s));
  check(T("no hotspots or info panel while editing"), await page.evaluate(() => !document.querySelector(".nt-hot") && !document.getElementById("nt-place") || getComputedStyle(document.getElementById("nt-place") || document.body).display === "none"));
  check(T("no sideways scroll"), s.sw <= VPS[vpName].width, "sw " + s.sw);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/overview-local-${vpName}-edit.png` });
  await page.click(".jr-apbtn"); await page.waitForTimeout(300);
  const box = await page.evaluate(() => { const r = document.querySelector(".jr-ap").getBoundingClientRect(); return { l: Math.round(r.left), r: Math.round(r.right), on: document.querySelector(".jr-ap").classList.contains("on"), del: document.querySelector('.jr-ap [data-ap="del"]').disabled }; });
  check(T("art panel opens, fits, and will not remove the map"), box.on && box.l >= 0 && box.r <= VPS[vpName].width && box.del, JSON.stringify(box));
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/overview-local-${vpName}-edit-art.png` });
  if (vpName === "phone") { check(T("no page errors"), errs.length === 0, errs.join(" | ")); await ctx.close(); return; }
  await page.keyboard.press("Escape"); await page.waitForTimeout(200);
  await caretEnd(page, `() => [...document.querySelectorAll("main.read > p")].find((x) => /^On Elorae, in the Fifth Era/.test(x.textContent))`);
  await page.keyboard.type(" Overview edit test.");
  await page.click(".jr-apbtn"); await page.waitForTimeout(300);
  await pickGallery(page, "thalancords-arrival");
  let th = await thumbs(page); s = await st(page);
  check(T("add from the Gallery: after the map, shown, still out of the flow"), th.length === 2 && /EloraeLowRes/.test(th[0]) && /thalancords-arrival/.test(th[1]) && /thalancords-arrival/.test(s.art) && s.figsInFlow === 1, th.join(",") + " flow " + s.figsInFlow);
  await page.selectOption(".jr-ap select", "20"); await page.waitForTimeout(200);
  await page.keyboard.press("Escape"); await page.waitForTimeout(200);
  await page.click(".jr-cap"); await page.keyboard.press("Control+A"); await page.keyboard.type("Overview caption test.");
  await page.keyboard.press("Enter"); await page.waitForTimeout(200);
  const { saved, twin } = await save(page, mock, "atlas/index.html", "atlas.html");
  check(T("save wrote atlas/index.html; twin identical"), saved && saved !== origHtml && twin === saved, saved ? (twin === saved ? "" : "twin differs") : "not written");
  if (saved) {
    const A = mainOf(origHtml), B = mainOf(saved);
    check(T("outside main byte-identical"), origHtml.replace(A, "") === saved.replace(B, ""));
    check(T("the map figure is unchanged (class, no hotspot wrapper) and text is verbatim apart from the typed words"), /<img [^>]*class="atlas-map"/.test(B) && !/nt-map|nt-hot|nt-place/.test(B) && textOf(saved).replace(" Overview edit test.", "") === textOf(origHtml) && B.split("Overview edit test.").length === 2, "");
    check(T("saved: the new picture with its caption, cycle class on the first picture"), /thalancords-arrival\.webp" alt="[^"]*"><figcaption>Overview caption test\.<\/figcaption><\/figure>/.test(B) && /<figure class="jr-cycle-20"><img [^>]*atlas-map/.test(B), "");
    check(T("no Rise scaffolding saved"), !scaffold(B));
    await ctx.route((u) => u.href.startsWith(BASE) && /^\/atlas\/(index\.html)?$/.test(u.pathname), (r) => r.fulfill({ status: 200, contentType: "text/html; charset=utf-8", body: saved }));
    await page.goto(BASE + "atlas/?r=1", { waitUntil: "domcontentloaded" }); await page.waitForTimeout(1800);
    s = await st(page);
    check(T("reloaded: opens on the map, new picture is a background not in the text (hotspots are covered by the view test)"), /EloraeLowRes/.test(s.art) && s.figsInFlow === 1 && !s.editing, s.art + " flow " + s.figsInFlow);
  }
  check(T("no page errors"), errs.length === 0, errs.join(" | "));
  await ctx.close();
}
(async () => {
  const srv = await serverForTests(); BASE = srv.base;
  const browser = await chromium.launch({ executablePath: process.env.CHROME || undefined, args: ["--no-sandbox"] });
  const run = async (name, fn) => { try { await fn(); } catch (e) { check(name + " stage ran", false, e.stack.split("\n").slice(0, 3).join(" ")); } };
  try {
    await run("view-desktop", () => view(browser, "desktop"));
    await run("view-phone", () => view(browser, "phone"));
    await run("row", () => row(browser));
    await run("edit-desktop", () => edit(browser, "desktop"));
    await run("edit-phone", () => edit(browser, "phone"));
  } finally { await browser.close(); srv.close(); }
  const fail = results.filter((r) => !r.ok); console.log(`\n${results.length - fail.length}/${results.length} passed`); process.exit(fail.length ? 1 : 0);
})();
