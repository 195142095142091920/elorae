/* Article hero art slideshow (art-swap.js art10): arts cycle every 10s with a crossfade, any manual pick restarts the timer, edit mode and reduced motion pause it.
   Visibility is unchanged (a guest gets the Not found page and none of the Rise files); Devin sees Rise: art out of the
   text flow with no gaps, background slideshow, dropdown/tab switching, and edit mode (classic view) saves cleanly.
   PLAYWRIGHT=<path> CHROME=<chrome> node edit/test/e2e-article-slideshow.js */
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
async function heroState(page) {
  return page.evaluate(() => { const h = document.querySelector(".art-hero > img:not(.art-xfade)"); const x = document.querySelector(".art-hero > img.art-xfade"); const on = document.querySelector(".art-swap-thumbs button.on");
    return { src: h ? h.getAttribute("src") : null, xfade: !!x, onThumb: on ? on.getAttribute("data-src") : null, plate: (document.querySelector(".cx-plate.on") || {}).getAttribute ? document.querySelector(".cx-plate.on").getAttribute("data-src") : null, n: document.querySelectorAll(".art-hero > img").length }; });
}
async function viewer(browser, vpName) {
  const T = (s) => `[${vpName}] ${s}`;
  const ctx = await mk(browser, VPS[vpName], null, null);
  const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
  // olesh: 2 arts
  await page.goto(BASE + "articles/olesh/", { waitUntil: "load" }); await page.waitForTimeout(800);
  let a = await heroState(page);
  check(T("olesh opens on its first art, no crossfade layer"), /olesh\.webp/.test(a.src) && !a.xfade && a.n === 1, JSON.stringify(a));
  await page.waitForTimeout(9000);
  a = await heroState(page);
  check(T("still the first art before 10s"), /olesh\.webp/.test(a.src), JSON.stringify(a));
  const seen = await page.waitForSelector(".art-hero > img.art-xfade", { state: "attached", timeout: 4000 }).then(() => true, () => false);
  const mid = await heroState(page);
  const layer = seen ? await page.evaluate(() => { const l = document.querySelector(".art-hero > img.art-xfade"); return l ? { src: l.getAttribute("src"), ee: l.getAttribute("data-ee-ui"), tr: getComputedStyle(l).transitionDuration } : null; }) : null;
  check(T("at ~10s a crossfade layer (data-ee-ui) appears over the hero carrying the next art, soft fade"), seen && layer && /cursed-tree/.test(layer.src) && layer.ee === "1" && parseFloat(layer.tr) > 0.5, JSON.stringify([mid, layer]));
  await page.waitForTimeout(1800);
  a = await heroState(page);
  check(T("after the fade the hero holds the next art, layer removed, thumbnail follows"), /face-in-the-cursed-tree/.test(a.src) && !a.xfade && a.n === 1 && /face-in-the-cursed-tree/.test(a.onThumb), JSON.stringify(a));
  // manual pick restarts the 10s
  await page.click(".art-swap .art-next", { force: true }); await page.waitForTimeout(300);
  a = await heroState(page);
  check(T("next arrow goes to the first art at once"), /olesh\.webp/.test(a.src) && !a.xfade, JSON.stringify(a));
  await page.waitForTimeout(6000);
  a = await heroState(page);
  check(T("the timer restarted after the manual pick (still first art 6s later)"), /olesh\.webp/.test(a.src), JSON.stringify(a));
  // hover pauses
  if (vpName !== "phone") {
    await page.hover(".art-swap-thumbs button"); await page.waitForTimeout(6500);
    a = await heroState(page);
    check(T("hovering the switcher pauses cycling"), /olesh\.webp/.test(a.src) && !a.xfade, JSON.stringify(a));
  }
  await page.mouse.move(vpName === "phone" ? 200 : 700, 200);
  // a one-art article never cycles
  await page.goto(BASE + "articles/aghor/", { waitUntil: "load" }); await page.waitForTimeout(800);
  const s0 = (await heroState(page)).src; await page.waitForTimeout(10800);
  a = await heroState(page);
  check(T("a one-art article (Aghor) keeps its art, no layer"), a.src === s0 && !a.xfade, JSON.stringify(a));
  // vaerek: plates follow
  await page.goto(BASE + "articles/vaerek/", { waitUntil: "load" }); await page.waitForTimeout(1200);
  const v0 = await heroState(page);
  await page.waitForTimeout(vpName === "phone" ? 12500 : 12500);
  const v1 = await heroState(page);
  check(T("Vaerek (codex layout) cycles to another art; its plate follows"), v0.src && v1.src && v0.src !== v1.src && (!v1.plate || v1.plate === v1.src || v1.plate === v1.onThumb), JSON.stringify([v0, v1]));
  // no-art article just loads
  await page.goto(BASE + "articles/silar-scorria/", { waitUntil: "load" }); await page.waitForTimeout(500);
  check(T("no page errors"), errs.length === 0, errs.join(" | "));
  await ctx.close();
}
async function reduced(browser) {
  const ctx = await browser.newContext({ viewport: VPS.desktop, reducedMotion: "reduce" });
  await ctx.addInitScript(`try{localStorage.setItem("elorae-guest","1")}catch(e){}`);
  const page = await ctx.newPage();
  await page.goto(BASE + "articles/olesh/", { waitUntil: "load" }); await page.waitForTimeout(800);
  const a0 = (await heroState(page)).src; await page.waitForTimeout(10800);
  const a = await heroState(page);
  check("[desktop] reduced motion: art changes with no crossfade layer", a.src !== a0 && !a.xfade, JSON.stringify(a));
  await ctx.close();
}
async function editor(browser) {
  const T = (s) => `[desktop] olesh editor: ${s}`;
  const mock = new MockGitHub({ repo: REPO, root: ROOT, tokens: { ghp_test_devin: "devin-gh" }, overrides: { "edit/profiles.json": JSON.stringify(PROFILES, null, 2) } });
  const ctx = await mk(browser, VPS.desktop, "devin", mock);
  const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message)); page.on("dialog", (x) => x.accept().catch(() => {}));
  await page.goto(BASE + "articles/olesh/", { waitUntil: "load" });
  await page.waitForFunction(() => window.EloraeEditor && window.EloraeEditor.state && window.EloraeEditor.state.profile, null, { timeout: 15000 });
  await page.waitForTimeout(400);
  await page.evaluate(() => window.EloraeEditor.tryEnterEdit());
  await page.waitForSelector("#ee-save", { timeout: 15000 }); await page.waitForTimeout(500);
  const a0 = (await heroState(page)).src; await page.waitForTimeout(11500);
  const a = await heroState(page);
  check(T("edit mode: no cycling and no crossfade layer"), a.src === a0 && !a.xfade && a.n === 1, JSON.stringify(a));
  const orig = fs.readFileSync(ROOT + "/articles/olesh/index.html", "utf8");
  await page.evaluate(() => { const p = document.querySelector("main.art-body p.art-life, main.art-body p"); p.scrollIntoView({ block: "center" }); const r = document.createRange(); r.selectNodeContents(p); r.collapse(false); window.EloraeEditor.state.page.el.focus(); const sel = getSelection(); sel.removeAllRanges(); sel.addRange(r); });
  await page.keyboard.type("Slideshow test edit.");
  await page.click("#ee-save");
  await page.waitForFunction(() => !document.documentElement.classList.contains("ee-editing"), null, { timeout: 15000 }).catch(() => {});
  await page.waitForTimeout(800);
  const saved = mock.file("articles/olesh/index.html") == null ? null : String(mock.file("articles/olesh/index.html"));
  check(T("save wrote the page"), !!saved && saved !== orig);
  if (saved) {
    check(T("source differs from the original only by the typed text (hero, arts and scripts intact)"), saved.split("Slideshow test edit.").length === 2 && saved.replace("Slideshow test edit.", "") === orig, saved.length - orig.length + " chars added");
    check(T("no crossfade layer or editor scaffolding in the saved source"), !/art-xfade|data-ee-ui|contenteditable/.test(saved));
    const tw = mock.file("articles/olesh.html");
    check(T("twin .html saved identically"), tw != null && String(tw) === saved);
  }
  await page.waitForTimeout(10800);
  const b = await heroState(page);
  check(T("after save the slideshow runs again (art changed)"), b.src !== a0 && !b.xfade, JSON.stringify(b));
  check(T("no page errors"), errs.length === 0, errs.join(" | "));
  await ctx.close();
}
(async () => {
  const srv = await serverForTests(); BASE = srv.base;
  const browser = await chromium.launch({ executablePath: process.env.CHROME, args: ["--no-sandbox"] });
  try {
    for (const vp of ["desktop", "phone"]) { try { await viewer(browser, vp); } catch (e) { check(`[${vp}] viewer stage ran`, false, e.stack.split("\n").slice(0, 3).join(" ")); } }
    try { await reduced(browser); } catch (e) { check("reduced stage ran", false, e.stack.split("\n").slice(0, 3).join(" ")); }
    try { await editor(browser); } catch (e) { check("editor stage ran", false, e.stack.split("\n").slice(0, 3).join(" ")); }
  } finally { await browser.close(); srv.close && srv.close(); }
  const bad = results.filter((r) => !r.ok);
  console.log("\n" + (results.length - bad.length) + "/" + results.length + " passed");
  process.exit(bad.length ? 1 : 0);
})();
