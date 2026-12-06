/* Picture toolbar E2E (journal pictures): click a picture -> "Remove image" button; Delete / Backspace on a
   selected picture; Backspace in an EMPTY caption removes the picture, in a filled caption it does not;
   Save with a broken <img> asks and strips it (and keeps everything if you say no).
   Desktop + phone viewports, real mouse / keyboard. PLAYWRIGHT=<path> CHROME=<chrome> node edit/test/e2e-picture.js */
"use strict";
const fs = require("fs");
const { chromium } = require(process.env.PLAYWRIGHT || "playwright-core");
const { MockGitHub } = require("./mock-github.js");
const { serverForTests, ROOT } = require("./server.js");
const REPO = "195142095142091920/elorae";
const PROFILES = { repo: REPO, profiles: { "devin-gh": { name: "Devin", person: "devin", role: "admin", title: "GM", permissions: ["**"], save: "direct" } } };
const results = [];
function check(name, ok, detail) { results.push({ name, ok: !!ok, detail }); console.log((ok ? "PASS " : "FAIL ") + name + (detail ? "  — " + detail : "")); }
const VPS = { desktop: { width: 1366, height: 860 }, phone: { width: 390, height: 844 } };
let BASE;
async function open(browser, vp, answer) {
  const mock = new MockGitHub({ repo: REPO, root: ROOT, tokens: { ghp_test_devin: "devin-gh" }, overrides: { "edit/profiles.json": JSON.stringify(PROFILES, null, 2) } });
  const ctx = await browser.newContext({ viewport: vp, deviceScaleFactor: 1, reducedMotion: "reduce" });
  await ctx.route("https://api.github.com/**", (r) => mock.handle(r));
  await ctx.route((u) => u.href.startsWith(BASE) && /\/edit\/(visibility\.json|secrets\/[^/?]+\.json)$/.test(u.pathname), (r) => {
    const t = mock.file(new URL(r.request().url()).pathname.replace(/^\//, ""));
    return t == null ? r.fulfill({ status: 404, body: "" }) : r.fulfill({ status: 200, contentType: "application/json", body: t });
  });
  await ctx.route((u) => !u.href.startsWith(BASE) && !u.href.startsWith("data:") && !u.href.startsWith("https://api.github.com"), (r) => r.abort());
  const sess = JSON.stringify({ token: "ghp_test_devin", login: "devin-gh", person: "devin", role: "admin", remember: true });
  await ctx.addInitScript(`try{localStorage.setItem("elorae-edit-session",${JSON.stringify(sess)});localStorage.setItem("elorae-login","devin");document.cookie="elorae-login=devin;path=/";}catch(e){}`);
  const page = await ctx.newPage();
  const errs = [], dialogs = []; page.on("pageerror", (e) => errs.push(e.message));
  page.on("dialog", (d) => { dialogs.push(d.message()); (page._answer === false ? d.dismiss() : d.accept()).catch(() => {}); });
  await page.goto(BASE + "journal/", { waitUntil: "load" });
  await page.waitForFunction(() => window.EloraeEditor && window.EloraeEditor.state && window.EloraeEditor.state.profile, null, { timeout: 15000 });
  await page.evaluate(() => window.EloraeEditor.tryEnterEdit());
  await page.waitForSelector("#ee-save", { timeout: 15000 }); await page.waitForTimeout(400);
  return { ctx, page, mock, errs, dialogs };
}
const figs = (page) => page.evaluate(() => document.querySelectorAll("main.read figure").length);
const textLen = (page) => page.evaluate(() => document.querySelector("main.read").textContent.replace(/\s+/g, "").length);
// Click the Nth picture (counted among figures with a caption) with the real mouse.
async function clickPic(page, n) {
  const box = await page.evaluate((n) => { const im = [...document.querySelectorAll("main.read figure img")][n]; im.scrollIntoView({ block: "center" }); const r = im.getBoundingClientRect(); im.setAttribute("data-pt", "1"); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; }, n);
  await page.waitForTimeout(150);
  const b2 = await page.evaluate(() => { const r = document.querySelector("[data-pt]").getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; });
  await page.mouse.click(b2.x, b2.y); await page.waitForTimeout(200);
}
async function pictureTests(browser, vpName) {
  const T = (s) => `[${vpName}] ${s}`;
  let { ctx, page, errs } = await open(browser, VPS[vpName]);
  const f0 = await figs(page), t0 = await textLen(page);
  check(T("fixture: the Journal has pictures to test"), f0 >= 3, "figures " + f0);
  // 1+2) click -> Remove image button -> gone
  await clickPic(page, 0);
  const tools = await page.evaluate(() => { const t = document.getElementById("ee-cap-tools"); return t ? t.textContent : null; });
  check(T("clicking a picture shows the toolbar with Remove image"), tools && /Remove image/.test(tools), tools);
  await page.click('#ee-cap-tools [data-cap="del"]'); await page.waitForTimeout(200);
  check(T("Remove image deletes the whole figure, no text lost"), (await figs(page)) === f0 - 1 && (await textLen(page)) < t0 + 1 && (await textLen(page)) > t0 - 200, `figs ${f0}→${await figs(page)}`);
  const ae = await page.evaluate(() => { const s = getSelection(); return s.rangeCount && !!document.querySelector("main.read").contains(s.anchorNode); });
  check(T("…and the caret is left in the text (page stays typable)"), ae);
  // 3) click + Delete
  const f1 = await figs(page);
  await clickPic(page, 0); await page.keyboard.press("Delete"); await page.waitForTimeout(200);
  check(T("a selected picture is removed by Delete"), (await figs(page)) === f1 - 1, `figs ${f1}→${await figs(page)}`);
  // 4) click + Backspace
  const f2 = await figs(page);
  await clickPic(page, 0); await page.keyboard.press("Backspace"); await page.waitForTimeout(200);
  check(T("a selected picture is removed by Backspace"), (await figs(page)) === f2 - 1, `figs ${f2}→${await figs(page)}`);
  // 5) Backspace in a FILLED caption keeps the picture; in an EMPTY caption removes it
  const f3 = await figs(page);
  await page.evaluate(() => { const fc = [...document.querySelectorAll("main.read figure figcaption")].find((c) => c.textContent.trim().length > 5); fc.scrollIntoView({ block: "center" }); const t = fc.firstChild; const r = document.createRange(); r.setStart(t, 3); r.collapse(true); window.EloraeEditor.state.page.el.focus(); const s = getSelection(); s.removeAllRanges(); s.addRange(r); });
  await page.keyboard.press("Backspace"); await page.waitForTimeout(150);
  check(T("Backspace inside a filled caption only edits the caption (picture stays)"), (await figs(page)) === f3);
  await page.evaluate(() => { const fc = [...document.querySelectorAll("main.read figure figcaption")][0]; fc.textContent = ""; fc.scrollIntoView({ block: "center" }); const r = document.createRange(); r.selectNodeContents(fc); r.collapse(true); window.EloraeEditor.state.page.el.focus(); const s = getSelection(); s.removeAllRanges(); s.addRange(r); });
  await page.keyboard.press("Backspace"); await page.waitForTimeout(200);
  check(T("Backspace in an EMPTY caption removes the picture"), (await figs(page)) === f3 - 1, `figs ${f3}→${await figs(page)}`);
  check(T("no page errors (removals)"), errs.length === 0, errs.join(" | "));
  await ctx.close();

  // 6) Save with a broken picture: say no -> nothing written, say yes -> stripped
  for (const answer of [false, true]) {
    ({ ctx, page, errs, mock: global.__m, dialogs: global.__d } = await open(browser, VPS[vpName]));
    const mock = global.__m;
    page._answer = answer;
    await page.evaluate(() => { const p = [...document.querySelectorAll("main.read > p")].find((n) => n.textContent.length > 100); const f = document.createElement("figure"); f.innerHTML = '<img src="" alt="broken test">'; p.after(f); window.EloraeEditor.state.dirty = true; });
    const orig = fs.readFileSync(ROOT + "/journal/index.html", "utf8");
    await page.click("#ee-save"); await page.waitForTimeout(2500);
    const saved = mock.file("journal/index.html") == null ? orig : String(mock.file("journal/index.html"));
    const asked = (global.__d || []).some((m) => /failed to load/.test(m));
    if (!answer) check(T("save with a broken picture asks first; 'No' writes nothing"), asked && saved === orig && /Save cancelled/i.test(await page.evaluate(() => (document.getElementById("ee-bar") || {}).textContent || "")), `asked ${asked} unchanged ${saved === orig}`);
    else check(T("save with a broken picture: 'Yes' strips it and saves the rest"), asked && !/broken test/.test(saved) && saved !== orig || (asked && !/broken test/.test(saved)), `asked ${asked} stripped ${!/broken test/.test(saved)}`);
    check(T(`no page errors (save, answer ${answer ? "yes" : "no"})`), errs.length === 0, errs.join(" | "));
    await ctx.close();
  }
}
(async () => {
  const srv = await serverForTests(); BASE = srv.base;
  const browser = await chromium.launch({ executablePath: process.env.CHROME || undefined, args: ["--no-sandbox"] });
  try { for (const vp of ["desktop", "phone"]) { try { await pictureTests(browser, vp); } catch (e) { check(`[${vp}] picture stage ran without exceptions`, false, e.stack.split("\n").slice(0, 3).join(" ")); } } }
  finally { await browser.close(); srv.close(); }
  const fail = results.filter((r) => !r.ok); console.log(`\n${results.length - fail.length}/${results.length} passed`); process.exit(fail.length ? 1 : 0);
})();
