/* E2E: a gallery picture whose /assets/ file is not on the site yet (404, cached 4 h) still shows (rf1):
   the detail thumb and the inserted figure fall back to the repo's raw file, Save writes the real /assets/ path
   (never the raw URL), and an upload with an empty MIME type (.webp) is accepted.
   Run: PLAYWRIGHT=<path> CHROME=<chrome> node edit/test/e2e-rawfallback.js */
"use strict";
const fs = require("fs");
const path = require("path");
const { chromium } = require(process.env.PLAYWRIGHT || "playwright-core");
const { MockGitHub } = require("./mock-github.js");
const { serverForTests, ROOT } = require("./server.js");
const REPO = "195142095142091920/elorae";
const PROFILES = { repo: REPO, profiles: { "devin-gh": { name: "Devin", person: "devin", role: "admin", title: "GM", permissions: ["**"], save: "direct" } } };
const results = [];
function check(name, ok, detail) { results.push({ name, ok: !!ok, detail }); console.log((ok ? "PASS " : "FAIL ") + name + (detail ? "  — " + detail : "")); }
let BASE;
(async () => {
  const srv = await serverForTests(); BASE = srv.base;
  const webp = fs.readFileSync(path.join(ROOT, "assets/l.webp"));
  const cat = JSON.parse(fs.readFileSync(path.join(ROOT, "edit/media/catalog.json"), "utf8"));
  cat.media["ghost-test"] = { path: "assets/ghost-test.webp", title: "Ghost Test", tags: [], uploadedBy: "devin", date: "2026-12-07T00:00:00.000Z", owner: "devin", allowed: ["devin"], everyone: true };
  const mock = new MockGitHub({ repo: REPO, root: ROOT, tokens: { ghp_test_devin: "devin-gh" }, overrides: { "edit/profiles.json": JSON.stringify(PROFILES, null, 2) } });
  mock.setUpstream("edit/media/catalog.json", JSON.stringify(cat, null, 2) + "\n");
  const browser = await chromium.launch({ executablePath: process.env.CHROME || undefined, args: ["--no-sandbox"] });
  try {
    const ctx = await browser.newContext({ viewport: { width: 1366, height: 860 }, reducedMotion: "reduce" });
    await ctx.route("https://api.github.com/**", (r) => mock.handle(r));
    await ctx.route((u) => u.href.startsWith(BASE) && /\/edit\/(visibility\.json|secrets\/[^/?]+\.json)$/.test(u.pathname), (r) => {
      const t = mock.file(new URL(r.request().url()).pathname.replace(/^\//, ""));
      return t == null ? r.fulfill({ status: 404, body: "" }) : r.fulfill({ status: 200, contentType: "application/json", body: t });
    });
    await ctx.route((u) => !u.href.startsWith(BASE) && !u.href.startsWith("data:") && !u.href.startsWith("https://api.github.com"), (r) => r.abort());
    // the new file: 404 on the site, present on raw.githubusercontent.com
    await ctx.route((u) => u.href.startsWith(BASE) && /\/assets\/ghost-test\.webp$/.test(u.pathname), (r) => r.fulfill({ status: 404, body: "" }));
    await ctx.route((u) => u.hostname === "raw.githubusercontent.com" && /ghost-test\.webp$/.test(u.pathname), (r) => r.fulfill({ status: 200, contentType: "image/webp", body: webp }));
    const sess = JSON.stringify({ token: "ghp_test_devin", login: "devin-gh", person: "devin", role: "admin", remember: true });
    await ctx.addInitScript(`try{localStorage.setItem("elorae-edit-session",${JSON.stringify(sess)});localStorage.setItem("elorae-login","devin");document.cookie="elorae-login=devin;path=/";}catch(e){}`);
    const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message)); page.on("dialog", (d) => d.accept().catch(() => {}));
    await page.goto(BASE + "journal/", { waitUntil: "load" });
    await page.waitForFunction(() => window.EloraeEditor && window.EloraeEditor.state && window.EloraeEditor.state.profile, null, { timeout: 15000 });
    await page.evaluate(() => window.EloraeEditor.tryEnterEdit());
    await page.waitForSelector("#ee-save", { timeout: 15000 }); await page.waitForTimeout(400);
    await page.evaluate(() => { const p = document.querySelector("main.read > p"); window.EloraeEditor.state.page.el.focus(); const r = document.createRange(); r.selectNodeContents(p); r.collapse(false); const s = getSelection(); s.removeAllRanges(); s.addRange(r); });
    await page.click("#ee-img"); await page.waitForSelector('#ee-galm-wrap [data-gal-id="ghost-test"]', { timeout: 15000 });
    await page.click('#ee-galm-wrap [data-gal-id="ghost-test"]');
    await page.waitForFunction(() => { const i = document.querySelector(".ee-galm-pic img"); return i && i.naturalWidth > 0; }, null, { timeout: 8000 }).catch(() => {});
    const det = await page.evaluate(() => { const i = document.querySelector(".ee-galm-pic img"); return { ok: i.naturalWidth > 0, src: i.getAttribute("src") }; });
    check("detail thumb of a not-yet-deployed picture falls back to the raw file", det.ok && /raw\.githubusercontent\.com/.test(det.src), det.src);
    await page.click("#ee-galm-pick");
    await page.waitForFunction(() => { const i = document.querySelector('main.read img[data-eimg-orig="/assets/ghost-test.webp"]'); return i && i.naturalWidth > 0; }, null, { timeout: 8000 }).catch(() => {});
    const ins = await page.evaluate(() => { const i = document.querySelector('main.read img[alt="Ghost Test"]'); return i ? { ok: i.naturalWidth > 0, src: i.getAttribute("src"), orig: i.getAttribute("data-eimg-orig") } : null; });
    check("inserted figure shows (raw fallback) instead of an error thumbnail", ins && ins.ok && /raw\.githubusercontent\.com/.test(ins.src), JSON.stringify(ins));
    check("…and keeps the real /assets/ path in data-eimg-orig", ins && ins.orig === "/assets/ghost-test.webp");
    await page.keyboard.type("Ghost caption");
    await page.click("#ee-save"); await page.waitForFunction(() => !window.EloraeEditor.state.editing, null, { timeout: 20000 }).catch(() => {});
    await page.waitForTimeout(500);
    const T = (p) => { const v = mock.file(p); return v == null ? "" : String(v); }; const saved = T("journal/index.html");
    const fig = (saved.match(/<figure><img[^>]*ghost-test[^>]*>.{0,80}/) || [""])[0];
    check("saved page uses /assets/ghost-test.webp, not the raw URL", /<img src="\/assets\/ghost-test\.webp" alt="Ghost Test">/.test(saved) && !/raw\.githubusercontent|data-ee-|data-eimg/.test(saved), fig);
    check("both Journal copies identical", saved === T("journal.html"));
    // upload with an empty MIME type (.webp)
    const v = await page.evaluate(async (b64) => {
      const bin = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
      const f = new File([bin], "Revenants Test.webp", { type: "" });
      try { const info = await window.EloraeMedia.validateFile(f); return { ok: true, ext: info.ext, mime: info.mime }; } catch (e) { return { ok: false, err: e.message }; }
    }, webp.toString("base64"));
    check("validateFile accepts a .webp with an empty MIME type", v.ok && v.ext === "webp", JSON.stringify(v));
    check("no page errors", errs.length === 0, errs.join(" | "));
    await ctx.close();
  } finally { await browser.close(); srv.close(); }
  const fail = results.filter((r) => !r.ok); console.log(`\n${results.length - fail.length}/${results.length} passed`); process.exit(fail.length ? 1 : 0);
})();
