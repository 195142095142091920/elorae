/* Rise background picture save (bg1, D Dec 13 2026): a photo-size picture added in the Rise backgrounds panel is
   resized, committed with the page in ONE commit, and the save is hardened: identical files (the journal and its twin)
   are uploaded once, a transient GitHub failure is retried, a plain failure says what happened and keeps the text and the
   picture so the next Save works, a failed catalog read never writes an empty catalog, and a save that races another push
   re-reads the catalog at the new head (nothing re-uploaded, nothing lost).
   PLAYWRIGHT=<path> CHROME=<chrome> node edit/test/e2e-bgimg.js */
"use strict";
const fs = require("fs"), os = require("os"), path = require("path");
const { chromium } = require(process.env.PLAYWRIGHT || "playwright-core");
const { MockGitHub } = require("./mock-github.js");
const { serverForTests, ROOT } = require("./server.js");
const REPO = "195142095142091920/elorae";
const PROFILES = { repo: REPO, profiles: { "devin-gh": { name: "Devin", person: "devin", role: "admin", title: "GM", permissions: ["**"], save: "direct" } } };
const results = [];
function check(name, ok, detail) { results.push({ name, ok: !!ok, detail }); console.log((ok ? "PASS " : "FAIL ") + name + (detail ? "  \u2014 " + detail : "")); }
let BASE;
const PAGES = [
  { name: "Journal (Act III XXV)", url: "journal/#iii-xxv", file: "journal/index.html", twin: "journal.html" },
  { name: "Galand's Journal", url: "journal/galands-journal/", file: "journal/galands-journal/index.html", twin: "journal/galands-journal.html" }
];
const PHOTO = path.join(os.tmpdir(), "bgimg-photo.jpg");
async function makePhoto(page) { // a ~7 MB noisy 4000x3000 photo, made in the browser (no fixture file)
  const b64 = await page.evaluate(async () => {
    const c = document.createElement("canvas"); c.width = 4000; c.height = 3000; const g = c.getContext("2d");
    const im = g.createImageData(c.width, c.height), d = im.data; let x = 12345;
    for (let i = 0; i < d.length; i += 4) { x = (x * 1103515245 + 12345) & 0x7fffffff; d[i] = (i / 4 % 4000) / 16 + (x & 63); d[i + 1] = (x >> 6) & 255; d[i + 2] = 90 + ((x >> 12) & 127); d[i + 3] = 255; }
    g.putImageData(im, 0, 0);
    const blob = await new Promise((r) => c.toBlob(r, "image/jpeg", 0.95));
    const u8 = new Uint8Array(await blob.arrayBuffer()); let s = ""; for (let i = 0; i < u8.length; i += 32768) s += String.fromCharCode.apply(null, u8.subarray(i, i + 32768));
    return btoa(s);
  });
  fs.writeFileSync(PHOTO, Buffer.from(b64, "base64"));
  return fs.statSync(PHOTO).size;
}
const blobsOf = (mock, from) => mock.log.slice(from).filter((e) => e.method === "POST" && /\/git\/blobs$/.test(e.path));
async function session(browser, pg, fault) {
  const mock = new MockGitHub({ repo: REPO, root: ROOT, tokens: { ghp_test_devin: "devin-gh" }, overrides: { "edit/profiles.json": JSON.stringify(PROFILES, null, 2) } });
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await ctx.route("https://api.github.com/**", (r) => {
    const req = r.request(), p = new URL(req.url()).pathname, hit = fault && fault.on && fault.match(req.method(), p, req);
    if (hit) { if (fault.once) fault.on = false; if (hit === "abort") return r.abort("connectionreset"); return r.fulfill({ status: hit, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify({ message: hit >= 500 ? "Server Error" : "x" }) }); }
    if (fault && fault.before) fault.before(mock, req.method(), p);
    return mock.handle(r);
  });
  await ctx.route((u) => u.href.startsWith(BASE) && /\/edit\/(visibility\.json|secrets\/[^/?]+\.json)$/.test(u.pathname), (r) => {
    const t = mock.file(new URL(r.request().url()).pathname.replace(/^\//, ""));
    return t == null ? r.fulfill({ status: 404, body: "" }) : r.fulfill({ status: 200, contentType: "application/json", body: t });
  });
  await ctx.route((u) => !u.href.startsWith(BASE) && !u.href.startsWith("data:") && !u.href.startsWith("blob:") && !u.href.startsWith("https://api.github.com"), (r) => r.abort());
  const sess = JSON.stringify({ token: "ghp_test_devin", login: "devin-gh", person: "devin", role: "admin", remember: true });
  await ctx.addInitScript("try{localStorage.setItem('elorae-edit-session'," + JSON.stringify(sess) + ");localStorage.setItem('elorae-login','devin');document.cookie='elorae-login=devin;path=/';}catch(e){}");
  const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message)); page.on("dialog", (d) => d.accept().catch(() => {}));
  await page.goto(BASE + pg.url, { waitUntil: "domcontentloaded" }); await page.waitForTimeout(800);
  await page.waitForFunction(() => window.EloraeEditor && window.EloraeEditor.state && window.EloraeEditor.state.profile, null, { timeout: 30000 });
  await page.evaluate(() => window.EloraeEditor.tryEnterEdit()); await page.waitForSelector("#ee-save", { timeout: 30000 }); await page.waitForTimeout(600);
  return { mock, ctx, page, errs };
}
async function addPicture(page) {
  await page.click(".jr-apbtn"); await page.waitForTimeout(400);
  await page.click(".jr-ap.on .jr-ap-add"); await page.waitForSelector("#ee-galm-file", { state: "attached", timeout: 15000 });
  await page.setInputFiles("#ee-galm-file", PHOTO); await page.waitForSelector("#ee-galm-upload", { timeout: 5000 });
  await page.click("#ee-galm-upload"); await page.waitForTimeout(2500);
  if (!(await page.evaluate(() => !!document.querySelector(".jr-ap.on")))) { await page.click(".jr-apbtn"); await page.waitForTimeout(400); }
  return page.evaluate(() => document.querySelectorAll(".jr-ap.on .jr-ap-th[data-i]").length);
}
const state = (page) => page.evaluate(() => ({ editing: document.documentElement.classList.contains("ee-editing"), bar: (document.querySelector("#ee-bar .ee-msg") || {}).textContent || "", pill: (document.querySelector(".ee-toast") || {}).textContent || "", pending: Object.keys((window.EloraeEditor.state.pending) || {}).length }));
async function pressSave(page, ms) {
  await page.click("#ee-save");
  for (let i = 0; i < (ms || 40); i++) { await page.waitForTimeout(500); const s = await state(page); if (!s.editing) return s; if (/didn.t take|refused|expired|Nothing was saved|Someone else saved at the same time . try Save again/.test(s.bar)) return s; }
  return state(page);
}
const catalogN = (mock) => Object.keys(JSON.parse(mock.file("edit/media/catalog.json")).media).length;
const assetsOf = (mock) => Object.keys(mock.commits[mock.heads.main].files).filter((k) => /^assets\/bgimg/.test(k));

async function run(browser, pg) {
  const T = (s) => "[" + pg.name + "] " + s;
  /* A. a photo-size picture: resized, one commit, twins uploaded once */
  let S = await session(browser, pg), { mock, page } = S;
  const bytes = fs.existsSync(PHOTO) ? fs.statSync(PHOTO).size : await makePhoto(page);
  const cat0 = catalogN(mock);
  check(T("test photo is photo-size (>= 5 MB)"), bytes >= 5 * 1024 * 1024, (bytes / 1048576).toFixed(1) + " MB");
  const thumbs = await addPicture(page);
  const from = mock.log.length;
  let s = await pressSave(page);
  const blobs = blobsOf(mock, from), big = blobs.filter((b) => b.body.content.length > 2.5e6);
  const asset = assetsOf(mock)[0], assetBytes = asset ? mock.commits[mock.heads.main].files[asset].length : 0;
  check(T("picture added to the panel"), thumbs >= 1, "thumbs=" + thumbs);
  check(T("save completes (edit mode closes, 'Saved')"), !s.editing && /Saved/.test(s.bar + s.pill), JSON.stringify(s));
  check(T("one commit, picture resized to a webp under 5 MB at its /assets/ path"), mock.log.slice(from).filter((e) => e.method === "PATCH").length === 1 && asset && /\.webp$/.test(asset) && assetBytes > 20000 && assetBytes < 5 * 1024 * 1024, asset + " " + assetBytes);
  const html = String(mock.file(pg.file));
  check(T("page references the new /assets/ path; twin copy equal where the site has twins"), new RegExp("/assets/" + path.basename(asset || "x")).test(html) && (!mock.file(pg.twin) || String(mock.file(pg.twin)) === html), "");
  check(T("page and its twin (same ~3 MB) uploaded as ONE blob, not two"), blobs.filter((b) => b.body.content === Buffer.from(html).toString("base64")).length === 1, blobs.map((b) => b.body.content.length).join(","));
  check(T("catalog kept every old entry and gained the new one"), catalogN(mock) === cat0 + 1, cat0 + " -> " + catalogN(mock));
  check(T("no page errors"), S.errs.length === 0, S.errs.join(" | ")); await S.ctx.close();
  /* B. one transient 500 on a blob: retried, save completes */
  const fB = { on: true, once: true, match: (m, p) => m === "POST" && /git\/blobs$/.test(p) ? 500 : 0 };
  S = await session(browser, pg, fB); ({ mock, page } = S);
  await addPicture(page); s = await pressSave(page);
  check(T("one transient 500 on a blob upload is retried: save completes with the picture"), !s.editing && assetsOf(mock).length === 1 && !fB.on, JSON.stringify(s)); await S.ctx.close();
  /* C. persistent failure: clear message, text + picture kept, next Save works */
  const fC = { on: true, match: (m, p) => m === "POST" && /git\/blobs$/.test(p) ? 500 : 0 };
  S = await session(browser, pg, fC); ({ mock, page } = S);
  await addPicture(page); const fromC = mock.log.length; s = await pressSave(page, 30);
  check(T("a persistent GitHub failure says so plainly and nothing is committed"), s.editing && /didn.t take the save/.test(s.bar) && !mock.log.slice(fromC).some((e) => e.method === "PATCH"), JSON.stringify(s));
  check(T("the picture is still pending after the failure"), s.pending === 1, "pending=" + s.pending);
  fC.on = false; s = await pressSave(page);
  check(T("after it clears, Save completes with the same picture"), !s.editing && assetsOf(mock).length === 1, JSON.stringify(s)); await S.ctx.close();
  /* D. catalog read fails: nothing written (never an empty catalog) */
  const fD = { on: true, match: (m, p) => m === "GET" && /contents\/edit\/media\/catalog\.json$/.test(p) ? 500 : 0 };
  S = await session(browser, pg, fD); ({ mock, page } = S);
  await addPicture(page); const fromD = mock.log.length; s = await pressSave(page, 30);
  check(T("a failed catalog read stops the save: no commit, no empty catalog written"), s.editing && !mock.log.slice(fromD).some((e) => e.method === "PATCH") && catalogN(mock) > 100, JSON.stringify(s) + " n=" + catalogN(mock));
  fD.on = false; s = await pressSave(page);
  check(T("then Save completes and the catalog still has every entry"), !s.editing && catalogN(mock) > 100, JSON.stringify(s)); await S.ctx.close();
  /* E. race: someone adds a Gallery entry while this save is uploading */
  let raced = false;
  const fE = { before: (mk, m, p) => { if (!raced && m === "POST" && /git\/blobs$/.test(p)) { raced = true; const c = JSON.parse(mk.file("edit/media/catalog.json")); c.media["zz-other"] = { path: "assets/zz-other.webp", title: "Other", tags: [], uploadedBy: "devin", date: "2026-12-13T00:00:00Z", owner: "devin", allowed: ["devin"], everyone: false }; mk.setUpstream("edit/media/catalog.json", JSON.stringify(c, null, 2) + "\n"); } } };
  S = await session(browser, pg, fE); ({ mock, page } = S);
  const cat1 = catalogN(mock); await addPicture(page); const fromE = mock.log.length; s = await pressSave(page, 60);
  const bl = blobsOf(mock, fromE), img = bl.filter((b) => b.body.content.length > 2.5e6 && b.body.content.length < 3.9e6);
  const cats = JSON.parse(mock.file("edit/media/catalog.json"));
  check(T("a save that races another push completes after the retry"), !s.editing && assetsOf(mock).length === 1, JSON.stringify(s));
  check(T("the retry re-read the catalog: the other entry AND the new one are both there"), !!cats.media["zz-other"] && Object.keys(cats.media).length === cat1 + 2, Object.keys(cats.media).length + " vs " + cat1);
  check(T("the picture was uploaded once across the retry"), img.length === 1, img.length + " picture-size blobs of " + bl.length); await S.ctx.close();
}
(async () => {
  const srv = await serverForTests(); BASE = srv.base;
  const browser = await chromium.launch({ executablePath: process.env.CHROME || undefined, args: ["--no-sandbox"] });
  try { for (const pg of PAGES) { try { await run(browser, pg); } catch (e) { check(pg.name + " stage ran", false, e.stack.split("\n").slice(0, 3).join(" ")); } } }
  finally { await browser.close(); srv.close(); }
  const fail = results.filter((r) => !r.ok); console.log("\n" + (results.length - fail.length) + "/" + results.length + " passed"); process.exit(fail.length ? 1 : 0);
})();
