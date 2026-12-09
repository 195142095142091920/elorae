/* Private journals under Rise (journal-rise.js): Galand's, Vaerek's, Telorin's and the Ghostly Wanderer tabs.
   Visibility is unchanged (a guest gets the Not found page and none of the Rise files); Devin sees Rise: art out of the
   text flow with no gaps, background slideshow, dropdown/tab switching, and edit mode (Rise view, jr10) saves cleanly.
   PLAYWRIGHT=<path> CHROME=<chrome> node edit/test/e2e-rise-private.js */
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
  { p: "galands-journal", title: "Dream III", slides: 8, edit: /^The night after the duel/ },
  { p: "vaereks-journal", title: "Communion", slides: 3, edit: /^Heldranc’s voice came out of the cold/ },
  { p: "telorins-journal", title: "Chapter XLVIII", slides: 2, edit: null },
  { p: "ghostly-wanderer/my-tale", title: "My Tale", slides: 4, edit: null },
  { p: "ghostly-wanderer/the-dark", title: "The Dark", slides: 8, edit: null },
  { p: "ghostly-wanderer/reference", title: "Reference", slides: 0, edit: null }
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
  } else if (who) await ctx.addInitScript(`try{localStorage.setItem("elorae-login","${who}");document.cookie="elorae-login=${who};path=/";}catch(e){}`);
  else await ctx.addInitScript(`try{localStorage.setItem("elorae-guest","1")}catch(e){}`);
  return ctx;
}
const flow = (page) => page.evaluate(() => {
  const kids = [...document.querySelectorAll("main.read > *")].filter((n) => getComputedStyle(n).display !== "none");
  const bad = kids.filter((n) => n.tagName === "FIGURE" || n.querySelector("img"));
  let prev = null, maxGap = 0;
  kids.forEach((n) => { if (!n.textContent.trim()) return; const r = n.getBoundingClientRect(); if (prev) maxGap = Math.max(maxGap, r.top - prev.bottom); prev = r; });
  return { bad: bad.length, maxGap: Math.round(maxGap), n: kids.length };
});
async function viewer(browser, vpName) {
  const T = (s) => `[${vpName}] ${s}`;
  // guests: visibility unchanged
  let ctx = await mk(browser, VPS[vpName], null);
  let page = await ctx.newPage(); const files = []; page.on("request", (r) => { if (/\/assets\//.test(r.url())) files.push(r.url()); });
  await page.goto(BASE + "journal/galands-journal/", { waitUntil: "load" }); await page.waitForTimeout(700);
  const g = await page.evaluate(() => ({ t: document.body.innerText.slice(0, 80), jr: document.documentElement.classList.contains("jr"), txt: /Galand|Dream|Vallorca/.test(document.body.innerText) }));
  check(T("guest: Galand's Journal is Not found; no Rise, no private text, no art requested"), !g.jr && !g.txt && files.length === 0, JSON.stringify(g) + " reqs " + files.length);
  await ctx.close();
  ctx = await mk(browser, VPS[vpName], "devin", new MockGitHub({ repo: REPO, root: ROOT, tokens: { ghp_test_devin: "devin-gh" }, overrides: { "edit/profiles.json": JSON.stringify(PROFILES, null, 2) } }));
  page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
  for (const d of PAGES) {
    await page.goto(BASE + "journal/" + d.p + "/", { waitUntil: "load" }); await page.waitForTimeout(900);
    const s = await page.evaluate(() => ({ jr: document.documentElement.classList.contains("jr"), title: (document.querySelector(".jr-title") || {}).textContent, art: (document.querySelector(".jr-art.on") || {}).src || "", sw: document.documentElement.scrollWidth, rail: getComputedStyle(document.querySelector("aside.toc")).display, bar: document.getElementById("section-bar") ? getComputedStyle(document.getElementById("section-bar")).display : "none" }));
    check(T(`${d.p}: Rise on, title "${d.title}", background art ${d.slides ? "showing" : "(none: dark backdrop)"}`), s.jr && s.title === d.title && (d.slides ? !!s.art : !s.art), JSON.stringify(s));
    check(T(`${d.p}: rail/tab bar hidden, no sideways scroll`), s.rail === "none" && s.bar === "none" && s.sw <= VPS[vpName].width, `sw ${s.sw}`);
    const f = await flow(page);
    check(T(`${d.p}: no pictures or rules in the text flow, even gaps`), f.bad === 0 && f.maxGap < 100, JSON.stringify(f));
    if (d.slides > 1) {
      const a0 = (await page.evaluate(() => (document.querySelector(".jr-art.on") || {}).src));
      await page.waitForTimeout(10600);
      const a1 = (await page.evaluate(() => (document.querySelector(".jr-art.on") || {}).src));
      check(T(`${d.p}: slideshow moves to the next art after 10s`), a0 && a1 && a0 !== a1, a0.split("/").pop() + " → " + a1.split("/").pop());
    }
  }
  // Ghostly tabs: dropdown switches in place
  await page.goto(BASE + "journal/ghostly-wanderer/my-tale/", { waitUntil: "load" }); await page.waitForTimeout(700);
  await page.click(".jr-dd > summary", { timeout: 8000 }).catch(async (e) => { console.log("DBG", e.message.slice(0,1500), page.url(), await page.evaluate(() => document.querySelectorAll(".jr-dd").length + " " + document.documentElement.className + " " + document.title).catch((x) => String(x))); throw e; }); await page.waitForTimeout(200);
  const items = await page.evaluate(() => [...document.querySelectorAll(".jr-list a")].filter((a) => getComputedStyle(a).display !== "none").map((a) => a.textContent));
  check(T("Ghostly: dropdown lists the six tabs, The Journal, and the Ghostly Wanderer link"), items.slice(0, 6).join() === "My Tale,Heldranc's Tale,The Dark,The Demonic Lords,The Glaurfeldt,Reference" && items.includes("The Journal") && items.includes("The Ghostly Wanderer"), items.join(" | "));
  await page.click('.jr-list a[href*="the-dark"]'); await page.waitForTimeout(900);
  let st = await page.evaluate(() => ({ t: document.querySelector(".jr-title").textContent, url: location.pathname, dark: /Dark Divinities/.test(document.querySelector("main.read").textContent), pill: document.querySelector(".jr-dd summary").textContent }));
  check(T("Ghostly: picking The Dark swaps in place, title/pill/slides follow"), st.t === "The Dark" && st.dark && /the-dark/.test(st.url) && st.pill === "The Dark", JSON.stringify(st));
  await page.click(".jr-nav .jr-next"); await page.waitForTimeout(900);
  st = await page.evaluate(() => ({ t: document.querySelector(".jr-title").textContent }));
  check(T("Ghostly: next arrow → The Demonic Lords"), st.t === "The Demonic Lords", JSON.stringify(st));
  // Galand's: chapter dropdown
  await page.goto(BASE + "journal/galands-journal/", { waitUntil: "load" }); await page.waitForTimeout(600);
  await page.click(".jr-nav .jr-prev"); await page.waitForTimeout(500);
  st = await page.evaluate(() => ({ t: document.querySelector(".jr-title").textContent, sub: document.querySelector(".jr-sub").textContent, kicker: document.querySelector(".jr-kicker").textContent, hash: location.hash, shown: [...document.querySelectorAll("main.read > h1")].filter((h) => getComputedStyle(h).display !== "none").length }));
  check(T("Galand's: ‹ arrow → Chapter XXIV, Dream II, one chapter shown"), st.t === "Dream II" && st.sub === "" && st.kicker === "III - XXIV" && st.shown === 1 && st.hash === "#iii-xxiv-dream-ii", JSON.stringify(st));
  check(T("no page errors"), errs.length === 0, errs.join(" | "));
  await ctx.close();
}
async function editor(browser, vpName, d) {
  const T = (s) => `[${vpName}] ${d.p} editor: ${s}`;
  const mock = new MockGitHub({ repo: REPO, root: ROOT, tokens: { ghp_test_devin: "devin-gh" }, overrides: { "edit/profiles.json": JSON.stringify(PROFILES, null, 2) } });
  const ctx = await mk(browser, VPS[vpName], "devin", mock);
  const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message)); page.on("dialog", (x) => x.accept().catch(() => {}));
  await page.goto(BASE + "journal/" + d.p + "/", { waitUntil: "load" });
  await page.waitForFunction(() => window.EloraeEditor && window.EloraeEditor.state && window.EloraeEditor.state.profile, null, { timeout: 15000 });
  await page.waitForTimeout(400);
  await page.evaluate(() => window.EloraeEditor.tryEnterEdit());
  await page.waitForSelector("#ee-save", { timeout: 15000 }); await page.waitForTimeout(500);
  const s = await page.evaluate(() => ({ editing: document.documentElement.classList.contains("ee-editing"), figs: [...document.querySelectorAll("main.read figure")].filter((f) => getComputedStyle(f).display !== "none").length, total: document.querySelectorAll("main.read figure").length, hero: getComputedStyle(document.querySelector(".jr-hero")).display }));
  check(T("edit mode stays in Rise: pictures out of the flow, hero on"), s.editing && s.figs === 0 && s.hero !== "none", JSON.stringify(s));
  const path = d.p + "/index.html";
  const orig = fs.readFileSync(ROOT + "/journal/" + path, "utf8");
  await page.evaluate((re) => {
    const rx = new RegExp(re.source, re.flags);
    const p = [...document.querySelectorAll("main.read > p")].find((x) => x.textContent.trim().length > 60 && getComputedStyle(x).display !== "none");
    p.scrollIntoView({ block: "center" }); window.__tgt = p.textContent;
    const r = document.createRange(); r.selectNodeContents(p); r.collapse(false);
    window.EloraeEditor.state.page.el.focus(); const sel = getSelection(); sel.removeAllRanges(); sel.addRange(r);
  }, d.edit ? { source: d.edit.source, flags: d.edit.flags } : { source: "", flags: "" });
  await page.keyboard.type(" Rise test edit.");
  await page.click("#ee-save");
  await page.waitForFunction(() => !document.documentElement.classList.contains("ee-editing"), null, { timeout: 15000 }).catch(() => {});
  await page.waitForTimeout(800);
  const saved = mock.file("journal/" + path) == null ? null : String(mock.file("journal/" + path));
  check(T("save wrote the page"), saved && saved !== orig, saved ? "len " + saved.length : "not written");
  if (saved) {
    const a = orig.slice(orig.indexOf("<main"), orig.indexOf("</main>")), b = saved.slice(saved.indexOf("<main"), saved.indexOf("</main>"));
    check(T("source differs from the original only by the typed text"), saved.split("Rise test edit.").length === 2 && saved.replace(" Rise test edit.", "") === orig, saved.length - orig.length + " chars added");
    check(T("no Rise scaffolding in the saved source; figures intact"), !/jr-(ui|stage|hero|nav|foot|art|dd|list|cap|dyn|sub)|data-ee-ui|contenteditable/.test(b) && (b.match(/<figure/g) || []).length === (a.match(/<figure/g) || []).length);
  }
  const back = await page.evaluate(() => ({ jr: document.documentElement.classList.contains("jr"), ed: document.documentElement.classList.contains("ee-editing"), title: (document.querySelector(".jr-title") || {}).textContent }));
  check(T("after save, Rise is back"), back.jr && !back.ed && !!back.title, JSON.stringify(back));
  check(T("no page errors"), errs.length === 0, errs.join(" | "));
  await ctx.close();
}
(async () => {
  const srv = await serverForTests(); BASE = srv.base;
  const browser = await chromium.launch({ executablePath: process.env.CHROME || undefined, args: ["--no-sandbox"] });
  try {
    for (const vp of ["desktop", "phone"]) {
      try { await viewer(browser, vp); } catch (e) { check(`[${vp}] viewer stage ran`, false, e.stack.split("\n").slice(0, 3).join(" ")); }
    }
    for (const d of PAGES.filter((x) => x.p !== "ghostly-wanderer/reference")) {
      try { await editor(browser, "desktop", d); } catch (e) { check(`[desktop] ${d.p} editor stage ran`, false, e.stack.split("\n").slice(0, 3).join(" ")); }
    }
    try { await editor(browser, "phone", PAGES[0]); } catch (e) { check(`[phone] editor stage ran`, false, e.stack.split("\n").slice(0, 3).join(" ")); }
  } finally { await browser.close(); srv.close(); }
  const fail = results.filter((r) => !r.ok); console.log(`\n${results.length - fail.length}/${results.length} passed`); process.exit(fail.length ? 1 : 0);
})();
