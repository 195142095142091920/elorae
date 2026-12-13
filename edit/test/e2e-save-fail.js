/* E2E: editor save never hangs (core.js sv1). Run: PLAYWRIGHT=<path> CHROME=/usr/bin/google-chrome node edit/test/e2e-save-fail.js
   Journal pages (the 3 MB main Journal, Act III XXV, and Galand's private journal), mocked GitHub (0 live writes):
   1 a normal save commits (both twins, only the typed text differs)
   2 a push that touched only OTHER parts of the file after the page loaded (a ?v= bump) no longer blocks the save: it commits and keeps that push
   3 a push that changed the edited region itself refuses the save with a message; edits stay, the editor is not stuck
   4 the whole-file stale guard, called while editing, rejects with a message instead of hanging or reloading
   5 GitHub never answering (read, then write) ends in a timeout message, the edits stay, and Save works again afterwards */
"use strict";
const fs = require("fs"), path = require("path");
const { chromium } = require(process.env.PLAYWRIGHT || "playwright-core");
const { MockGitHub } = require("./mock-github.js");
const { serverForTests, ROOT } = require("./server.js");
const REPO = "195142095142091920/elorae";
const PROFILES = { repo: REPO, profiles: { "devin-gh": { name: "Devin", person: "devin", role: "admin", title: "GM", permissions: ["**"], save: "direct" } } };
let BASE, fails = 0;
const check = (n, ok, d) => { if (!ok) fails++; console.log((ok ? "PASS " : "FAIL ") + n + (d ? "  - " + d : "")); };
async function open(browser, url) {
  const mock = new MockGitHub({ repo: REPO, root: ROOT, tokens: { ghp_test_devin: "devin-gh" }, overrides: { "edit/profiles.json": JSON.stringify(PROFILES, null, 2) } });
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await ctx.route("https://api.github.com/**", (r) => mock.handle(r));
  await ctx.route((u) => u.href.startsWith(BASE) && /\/edit\/(visibility\.json|secrets\/[^/?]+\.json)$/.test(u.pathname), (r) => { const t = mock.file(new URL(r.request().url()).pathname.replace(/^\//, "")); return t == null ? r.fulfill({ status: 404, body: "" }) : r.fulfill({ status: 200, contentType: "application/json", body: t }); });
  await ctx.route((u) => !u.href.startsWith(BASE) && !u.href.startsWith("data:") && !u.href.startsWith("blob:") && !u.href.startsWith("https://api.github.com"), (r) => r.abort());
  const sess = JSON.stringify({ token: "ghp_test_devin", login: "devin-gh", person: "devin", role: "admin", remember: true });
  await ctx.addInitScript("try{localStorage.setItem('elorae-edit-session'," + JSON.stringify(sess) + ");localStorage.setItem('elorae-login','devin');document.cookie='elorae-login=devin;path=/';}catch(e){}");
  const page = await ctx.newPage(), o = { mock, ctx, page, dialogs: [], errs: [] };
  page.on("dialog", (d) => { o.dialogs.push(d.type()); d.dismiss().catch(() => {}); });
  page.on("pageerror", (e) => o.errs.push(e.message));
  await page.goto(BASE + url, { waitUntil: "load" });
  await page.waitForFunction(() => window.EloraeEditor && window.EloraeEditor.state && window.EloraeEditor.state.profile, null, { timeout: 30000 });
  await page.waitForTimeout(400);
  await page.evaluate(() => { window.__reloads = 0; window.EloraeEdit.__reload = () => { window.__reloads++; }; });
  await page.evaluate(() => window.EloraeEditor.tryEnterEdit());
  await page.waitForSelector("#ee-save", { timeout: 60000 });
  return o;
}
async function typeIn(page, tag) {
  await page.evaluate(() => {
    const vis = (n) => getComputedStyle(n).display !== "none";
    const p = [...document.querySelectorAll("main.read > p")].find((x) => vis(x) && x.textContent.trim().length > 40);
    const r = document.createRange(); r.selectNodeContents(p); r.collapse(false);
    window.EloraeEditor.state.page.el.focus(); const s = getSelection(); s.removeAllRanges(); s.addRange(r);
  });
  await page.keyboard.type(tag);
}
const st = (page) => page.evaluate(() => ({ busy: window.EloraeEditor.state.busy, editing: window.EloraeEditor.state.editing, stale: !!window.__eeStale, reloads: window.__reloads, bar: ((document.getElementById("ee-bar") || {}).textContent || "").trim().slice(0, 200), pill: [...document.querySelectorAll(".ee-toast")].map((e) => e.textContent.trim()).join("|"), has: document.body.innerText.includes("QQ") }));
const commitsAfter = (mock, n) => mock.log.slice(n).filter((e) => e.committed || e.written);
async function waitCommit(mock, n, ms) { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (commitsAfter(mock, n).length) return true; await new Promise((r) => setTimeout(r, 150)); } return false; }
(async () => {
  const srv = await serverForTests(); BASE = srv.base;
  const browser = await chromium.launch({ executablePath: process.env.CHROME || undefined, args: ["--no-sandbox"] });
  const PAGES = process.env.URLS ? process.env.URLS.split(",") : [["Act III XXV", "journal/#iii-xxv", "journal/index.html", "journal.html"], ["Galand's Journal", "journal/galands-journal/", "journal/galands-journal/index.html", "journal/galands-journal.html"]];
  try {
    for (const [label, url, file, twin] of PAGES) {
      console.log("== " + label);
      // 1) normal save
      let o = await open(browser, url), n = o.mock.log.length;
      await typeIn(o.page, "QQone"); await o.page.click("#ee-save");
      let ok = await waitCommit(o.mock, n, 20000);
      let c = commitsAfter(o.mock, n)[0], head = o.mock.commits[o.mock.heads.main].files, orig = fs.readFileSync(path.join(ROOT, file), "utf8");
      check(label + " 1 save commits", ok && !!c, c && (c.committed || c.written).message);
      check(label + " 1 typed text saved, rest unchanged", head[file] && head[file].toString().includes("QQone") && head[file].toString().replace("QQone", "") === orig, "");
      const tw = fs.existsSync(path.join(ROOT, twin)) ? head[twin] : null;
      check(label + " 1 twin identical", !fs.existsSync(path.join(ROOT, twin)) || (tw && String(tw) === String(head[file])), "");
      check(label + " 1 no page errors", o.errs.length === 0, o.errs.join(";")); await o.ctx.close();
      // 2) a push that touched only the head (?v= bump) after the page loaded
      o = await open(browser, url); n = o.mock.log.length;
      let cur = String(o.mock.file(file)); o.mock.setUpstream(file, cur.replace(/journal-rise\.css\?v=\w+|html\.css\?v=\w+/, (m) => m + "zz"));
      await typeIn(o.page, "QQtwo"); await o.page.click("#ee-save");
      ok = await waitCommit(o.mock, n, 20000); head = o.mock.commits[o.mock.heads.main].files;
      let s = await st(o.page);
      check(label + " 2 upstream head bump: save commits", ok && String(head[file]).includes("QQtwo"), JSON.stringify({ stale: s.stale, bar: s.bar }));
      check(label + " 2 keeps the other push (zz) and is not stale", /\?v=\w+zz/.test(String(head[file])) && !s.stale && !s.busy && s.reloads === 0, "");
      await o.ctx.close();
      // 3) the edited region itself changed upstream
      o = await open(browser, url); n = o.mock.log.length;
      cur = String(o.mock.file(file)); const i = cur.indexOf('<main'); const j = cur.indexOf("</p>", i);
      o.mock.setUpstream(file, cur.slice(0, j) + " upstreamchange" + cur.slice(j));
      await typeIn(o.page, "QQthree"); await o.page.click("#ee-save");
      await o.page.waitForTimeout(4000); s = await st(o.page);
      check(label + " 3 region conflict: refused, nothing committed", commitsAfter(o.mock, n).length === 0, "");
      check(label + " 3 not stuck, edits kept, clear message", !s.busy && s.editing && s.reloads === 0 && /QQ/.test(s.has ? "QQ" : "") && s.bar.length > 10 && !/Saving/.test(s.bar), s.bar);
      await o.ctx.close();
      // 4) the whole-file stale guard while editing
      o = await open(browser, url);
      await typeIn(o.page, "QQfour");
      const r4 = await o.page.evaluate(() => Promise.race([window.EloraeEdit.staleGuard.check([{ path: window.EloraeEdit.pagePath(), sha: "0".repeat(40) }]).then(() => "passed", (e) => "rejected:" + e.message), new Promise((r) => setTimeout(() => r("HUNG"), 3000))]));
      s = await st(o.page);
      check(label + " 4 stale guard rejects (no hang, no reload)", /^rejected:This page changed/.test(r4) && s.reloads === 0 && !s.stale, r4);
      await o.ctx.close();
      // 5) GitHub never answers: read, then write; then Save works again
      o = await open(browser, url); n = o.mock.log.length;
      await o.page.evaluate(() => { window.EloraeEdit.timeouts.read = 1500; window.EloraeEdit.timeouts.write = 1500; });
      await typeIn(o.page, "QQfive");
      o.mock.hooks.before = (e) => (e.method === "GET" && /git\/ref\/heads\/main/.test(e.path)) ? { hang: true } : null;
      await o.page.click("#ee-save"); await o.page.waitForTimeout(3500); s = await st(o.page);
      check(label + " 5a read hang: timeout message, not stuck", !s.busy && s.editing && /did not answer in time/.test(s.bar) && commitsAfter(o.mock, n).length === 0, s.bar);
      o.mock.hooks.before = (e) => ((e.method === "POST" && /git\/blobs/.test(e.path)) || (e.method === "PUT" && /\/contents\//.test(e.path))) ? { hang: true } : null;
      await o.page.click("#ee-save"); await o.page.waitForTimeout(3500); s = await st(o.page);
      check(label + " 5b write hang: timeout message, not stuck", !s.busy && s.editing && /took too long/.test(s.bar) && commitsAfter(o.mock, n).length === 0, s.bar);
      o.mock.hooks.before = null; await o.page.evaluate(() => { window.EloraeEdit.timeouts.write = 120000; window.EloraeEdit.timeouts.read = 45000; });
      await o.page.click("#ee-save"); ok = await waitCommit(o.mock, n, 20000); head = o.mock.commits[o.mock.heads.main].files;
      check(label + " 5c save works again after the failures, edit intact", ok && String(head[file]).includes("QQfive"), "");
      await o.ctx.close();
    }
  } finally { await browser.close(); srv.close(); }
  console.log(fails ? fails + " FAILED" : "ALL PASS"); process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
