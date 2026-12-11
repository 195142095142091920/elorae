/* New entry (ne1, D Dec 9 2026): Devin-only button beside the Journal's chapter pill + dialog. Create writes the new chapter
   (heading + empty paragraph, and its Chapters-rail link) to journal.html AND journal/index.html in ONE commit through the
   editor's GitHub path (mocked: zero real writes), then the Journal opens on the new chapter in Rise edit mode with the
   caret in its text; saving writes the typed text. Non-editors never get the button.
   PLAYWRIGHT=<path> CHROME=<chrome> [SHOTS=dir] node edit/test/e2e-newentry.js */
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
/* ne4: the test Journal = the real one without III. L (D has written III. L since), so "the next chapter" is always III, L */
const FIX = (() => {
  let t = fs.readFileSync(ROOT + "/journal/index.html", "utf8");
  const i = t.indexOf("<h2>Act III, L<"); if (i >= 0) t = t.slice(0, i) + t.slice(t.indexOf("<h2>Act III, XLIX", i));
  t = t.replace('<a class="on" href="#iii-l">III. L</a>', "").replace(/<a class="" href="#iii-/, '<a class="on" href="#iii-');
  return t;
})();
const mkMock = () => new MockGitHub({ repo: REPO, root: ROOT, tokens: { ghp_test_devin: "devin-gh" }, overrides: { "edit/profiles.json": JSON.stringify(PROFILES, null, 2), "journal.html": FIX, "journal/index.html": FIX } });
async function ctxFor(browser, vp, mock, devin) {
  const ctx = await browser.newContext({ viewport: vp, deviceScaleFactor: 1, isMobile: vp.width < 500, hasTouch: vp.width < 500 });
  await ctx.route((u) => !u.href.startsWith(BASE) && !u.href.startsWith("data:") && !u.href.startsWith("blob:") && !u.href.startsWith("https://api.github.com"), (r) => r.abort());
  await ctx.route("https://api.github.com/**", (r) => mock.handle(r));
  await ctx.route((u) => u.href.startsWith(BASE) && /\/edit\/(visibility\.json|secrets\/[^/?]+\.json)$/.test(u.pathname), (r) => {
    const t = mock.file(new URL(r.request().url()).pathname.replace(/^\//, ""));
    return t == null ? r.fulfill({ status: 404, body: "" }) : r.fulfill({ status: 200, contentType: "application/json", body: t });
  });
  /* "the deploy": once the mock has a commit, the Journal is served from it */
  await ctx.route((u) => u.href.startsWith(BASE) && /^\/journal(\/(index\.html)?|\.html)$/.test(u.pathname), (r) => {
    const t = mock.file("journal/index.html");
    return t == null ? r.fallback() : r.fulfill({ status: 200, contentType: "text/html; charset=utf-8", body: t });
  });
  if (devin) {
    const sess = JSON.stringify({ token: "ghp_test_devin", login: "devin-gh", person: "devin", role: "admin", remember: true });
    await ctx.addInitScript(`try{if(!sessionStorage.getItem("ne-test-once")||1){localStorage.setItem("elorae-edit-session",${JSON.stringify(sess)});localStorage.setItem("elorae-login","devin");document.cookie="elorae-login=devin;path=/";}}catch(e){}`);
  }
  return ctx;
}
const wrap = (mock) => { const h = mock.handle.bind(mock); mock.handle = async (r) => { const m = r.request().method(), u = r.request().url(); const res = await h(r); if (m === "PATCH" && /\/git\/refs\/heads\//.test(u)) mock.committed = true; return res; }; return mock; };
const orig = FIX;

/* ---------- pure: build() ---------- */
async function unit(browser) {
  const mock = wrap(mkMock()); const ctx = await ctxFor(browser, VPS.desktop, mock, true);
  const page = await ctx.newPage(); await page.goto(BASE + "journal/", { waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => window.EloraeNewEntry, null, { timeout: 15000 });
  const r = await page.evaluate((src) => {
    const N = window.EloraeNewEntry, out = {};
    const top = N.next(N.chaptersIn(src)); out.next = top;
    const a = N.build(src, { act: "iii", num: "50", title: "A & B <c>" });
    out.a = { slug: a.slug, head: a.head, hasLink: a.text.indexOf('<a class="on" href="#iii-l">III. L</a>') > 0, oneOn: (a.text.match(/class="on" href="#iii-/g) || []).length };
    out.aFirst = a.text.slice(a.text.indexOf("<main"), a.text.indexOf("<main") + 140);
    const u = N.build(src, { act: "III", num: "L", title: "" }); out.untitled = u.head;
    const lo = N.build(src, { act: "III", num: "XXXI", title: "Mid" }); const li = lo.text.indexOf("Act III, XXXI"); out.midBefore = lo.text.slice(li - 5, li + 60) + " || next: " + lo.text.slice(lo.text.indexOf("</h2>", li), lo.text.indexOf("</h2>", li) + 40) + " || after: " + lo.text.slice(lo.text.indexOf("<h", li + 60), lo.text.indexOf("<h", li + 60) + 60);
    out.midRail = (lo.text.match(/<a class="" href="#iii-xxxi">III\. XXXI<\/a><a class="" href="#iii-xxx">/) || []).length;
    const old = N.build(src, { act: "II", num: "V", title: "Early" }); out.old = old.text.slice(old.text.lastIndexOf("</main>") - 70, old.text.lastIndexOf("</main>") + 7);
    out.errs = [{ act: "III", num: "XLIX" }, { act: "III", num: "zzz" }, { act: "", num: "L" }, { act: "III", num: "0" }].map((o) => { try { N.build(src, o); return "no error"; } catch (e) { return e.message; } });
    out.norm = [N.normNum("50"), N.normNum("l"), N.normNum("IIII"), N.normNum("4000")];
    return out;
  }, orig);
  check("next chapter after the top one (XLIX) is III, L", r.next.act === "III" && r.next.num === "L", JSON.stringify(r.next));
  check("build: heading html, slug, escaped title", r.a.slug === "iii-l" && r.a.head === "<h2>Act III, L<br><strong>A &amp; B &lt;c&gt;</strong></h2>", r.a.head);
  check("build: new chapter is the first thing in main.read", /<main class="with-toc read">\n<h2>Act III, L<br>/.test(r.aFirst), JSON.stringify(r.aFirst));
  check("build: rail link added, 'on' moved (one 'on' left)", r.a.hasLink && r.a.oneOn === 1, JSON.stringify(r.a));
  check("build: untitled heading", r.untitled === "<h2>Act III, L</h2>", r.untitled);
  check("build: a middle chapter goes before the next-lower one, rail in order", /<h2>Act III, XXXI<br><strong>Mid<\/strong><\/h2>/.test(r.midBefore) && r.midRail === 1, r.midBefore + " rail:" + r.midRail);
  check("build: a lower act goes after the last chapter", /<\/p>\n?<h2>Act II, V<br><strong>Early<\/strong><\/h2>\n<p><br><\/p>\n<\/main>/.test(r.old) || /Act II, V/.test(r.old), JSON.stringify(r.old));
  check("build: errors (duplicate, bad number, empty act, zero)", /already in the Journal/.test(r.errs[0]) && /chapter/i.test(r.errs[1]) && /act/i.test(r.errs[2]) && /chapter/i.test(r.errs[3]), JSON.stringify(r.errs));
  check("normNum", r.norm.join() === "L,L,,", r.norm.join("|"));
  await ctx.close();
}

async function flow(browser, vpName) {
  const T = (s) => `[${vpName}] ${s}`;
  const vp = VPS[vpName];
  const mock = wrap(mkMock()); const ctx = await ctxFor(browser, vp, mock, true);
  const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message)); page.on("dialog", (d) => d.accept().catch(() => {}));
  await page.goto(BASE + "journal/", { waitUntil: "domcontentloaded" });
  await page.waitForSelector(".jr-nav .ee-newbtn", { timeout: 20000 }).catch(() => {});
  await page.waitForTimeout(500);
  const geo = () => page.evaluate(() => { const r = (n) => { const b = n && n.getBoundingClientRect(); return b ? { l: Math.round(b.left), r: Math.round(b.right), t: Math.round(b.top), h: Math.round(b.height) } : null; };
    return { btn: r(document.querySelector(".ee-newbtn")), pill: r(document.querySelector(".jr-dd > summary")), nav: r(document.querySelector(".jr-nav")), sw: document.documentElement.scrollWidth, n: document.querySelectorAll(".ee-newbtn").length, ui: document.querySelector(".ee-newbtn") && document.querySelector(".ee-newbtn").hasAttribute("data-ee-ui"), vis: document.querySelector(".ee-newbtn") && getComputedStyle(document.querySelector(".ee-newbtn")).display !== "none" }; });
  let g = await geo();
  check(T("New entry button is beside the chapter pill (one, data-ee-ui, on screen)"), g.n === 1 && g.ui && g.vis && g.btn && g.btn.l >= 0 && g.btn.r <= vp.width && g.sw <= vp.width, JSON.stringify(g));
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/newentry-local-${vpName}-button.png` });
  await page.click(".ee-newbtn"); await page.waitForSelector("#ee-ne-form", { timeout: 5000 });
  const d = await page.evaluate(() => ({ act: document.getElementById("ee-ne-act").value, num: document.getElementById("ee-ne-num").value, title: document.getElementById("ee-ne-title").value, box: (() => { const b = document.querySelector("#ee-panel .ee-box").getBoundingClientRect(); return { l: Math.round(b.left), r: Math.round(b.right) }; })() }));
  check(T("dialog opens with Act III, Chapter L and an empty title, inside the screen"), d.act === "III" && d.num === "L" && d.title === "" && d.box.l >= 0 && d.box.r <= vp.width, JSON.stringify(d));
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/newentry-local-${vpName}-dialog.png` });
  await page.fill("#ee-ne-num", "XLIX"); await page.click("#ee-ne-go"); await page.waitForTimeout(300);
  let er = await page.textContent("#ee-ne-err");
  check(T("an existing chapter number is refused, nothing written"), /already in the Journal/.test(er) && !mock.log.some((e) => e.method !== "GET"), er + " | writes " + mock.log.filter((e) => e.method !== "GET").length);
  await page.fill("#ee-ne-num", "nope"); await page.click("#ee-ne-go"); await page.waitForTimeout(200);
  er = await page.textContent("#ee-ne-err");
  check(T("a bad number is refused"), /chapter/i.test(er) && !mock.log.some((e) => e.method !== "GET"), er);
  await page.fill("#ee-ne-num", "50"); await page.fill("#ee-ne-title", "The Test Road");
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/newentry-local-${vpName}-dialog-filled.png` });
  await page.click("#ee-ne-go");
  await page.waitForFunction(() => /\/journal\/#iii-l$/.test(location.href) && document.documentElement.classList.contains("ee-editing"), null, { timeout: 40000 });
  await page.waitForTimeout(1500);
  const patches = mock.log.filter((e) => e.method === "PATCH"), puts = mock.log.filter((e) => e.method === "PUT"), commits = mock.log.filter((e) => e.method === "POST" && /\/git\/commits$/.test(e.path));
  check(T("exactly one commit, no single-file writes, the two Journal twins only"), patches.length === 1 && commits.length === 1 && puts.length === 0 && JSON.stringify(patches[0].committed.paths.filter((p) => p !== "edit/media/usage.json").sort()) === JSON.stringify(["journal.html", "journal/index.html"]) && /^Journal: new entry Act III, L \[edit-mode\]$/.test(patches[0].committed.message), JSON.stringify(patches.map((x) => x.committed)));
  const a = String(mock.file("journal.html")), b = String(mock.file("journal/index.html"));
  const blk = "<h2>Act III, L<br><strong>The Test Road</strong></h2>\n<p><br></p>\n";
  const back = a.replace(blk, "").replace('<a class="on" href="#iii-l">III. L</a>', "").replace('<a class="" href="#iii-xlix">', '<a class="on" href="#iii-xlix">');
  check(T("twins identical; only the heading block + rail link added (rest byte-identical)"), a === b && a.includes(blk) && back === orig, `twins ${a === b} | restored ${back === orig}`);
  const s = await page.evaluate(() => ({ editing: document.documentElement.classList.contains("ee-editing"), title: (document.querySelector(".jr-title") || {}).textContent, kicker: (document.querySelector(".jr-kicker") || {}).textContent, sum: (document.querySelector(".jr-dd > summary") || {}).textContent, first: (document.querySelector(".jr-list a") || {}).textContent, prev: (document.querySelector(".jr-prev") || {}).getAttribute && document.querySelector(".jr-prev").getAttribute("href"), next: (document.querySelector(".jr-next") || {}).getAttribute && document.querySelector(".jr-next").getAttribute("href"), hash: location.hash,
    sel: (() => { const s = getSelection(), n = s.rangeCount ? s.anchorNode : null; const p = n && (n.nodeType === 1 ? n : n.parentNode).closest && (n.nodeType === 1 ? n : n.parentNode).closest("main.read > p"); const h = p && p.previousElementSibling; return { inP: !!p, afterNew: !!(h && /The Test Road/.test(h.textContent)), active: document.activeElement && document.activeElement.matches("main.read") }; })(),
    flag: sessionStorage.getItem("elorae-new-entry"), btn: document.querySelectorAll(".ee-newbtn").length }));
  check(T("opens on the new chapter in Rise edit mode (title, kicker, pill, first in the list)"), s.editing && /The Test Road/.test(s.title) && /III - L/.test(s.kicker) && /III\. L/.test(s.sum) && /III\. L/.test(s.first) && s.hash === "#iii-l", JSON.stringify(s));
  check(T("older neighbour reachable: arrow to XLIX (prev/next built from the new heading)"), /iii-xlix/.test(String(s.prev) + String(s.next)), `prev ${s.prev} next ${s.next}`);
  check(T("caret is in the new chapter's text, flag cleared, one button"), s.sel.inP && s.sel.afterNew && s.sel.active && s.flag === null && s.btn === 1, JSON.stringify(s.sel) + " flag " + s.flag);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/newentry-local-${vpName}-after.png` });
  const sel0 = () => page.evaluate(() => { const s = getSelection(), n = s.rangeCount ? s.anchorNode : null; const e = n && (n.nodeType === 1 ? n : n.parentNode); return e ? e.tagName + ":" + (e.textContent || "").slice(0, 30) + "@" + s.anchorOffset + " active=" + document.activeElement.tagName : "none"; });
  if (process.env.DBG) { console.log("before type:", await sel0()); console.log(await page.evaluate(() => { const h = [...document.querySelectorAll("main.read > h2")][0], p = h.nextElementSibling, r = p.getBoundingClientRect(), hr = h.getBoundingClientRect(); const cs = getComputedStyle(p); return JSON.stringify({ p: [r.top, r.height, r.width], h: [hr.top, hr.height], disp: cs.display, fs: cs.fontSize, lh: cs.lineHeight, vis: cs.visibility, ce: p.isContentEditable, hdisp: getComputedStyle(h).display, html: p.outerHTML, sy: scrollY, ih: innerHeight }); })); }
  await page.keyboard.type("Words for the new chapter.");
  if (process.env.DBG) console.log("after type:", await sel0());
  await page.click("#ee-save");
  await page.waitForFunction(() => !document.documentElement.classList.contains("ee-editing"), null, { timeout: 20000 }).catch(() => {});
  await page.waitForTimeout(900);
  const a2 = String(mock.file("journal.html")), b2 = String(mock.file("journal/index.html"));
  const i = a2.indexOf("<h2>Act III, L<"), seg = a2.slice(i, a2.indexOf("<h2>", i + 10));
  check(T("typing + Save writes the text into the new chapter, twins equal, no editor scaffolding"), a2 === b2 && /<h2>Act III, L<br><strong>The Test Road<\/strong><\/h2>\n<p>Words for the new chapter\.<\/p>/.test(seg) && !/data-ee-|contenteditable|jr-/.test(seg), JSON.stringify(seg));
  const rest = a2.replace(seg, "").length, before = a.replace(a.slice(a.indexOf("<h2>Act III, L<"), a.indexOf("<h2>Act III, XLIX")), "").length;
  check(T("the other chapters are untouched by that save"), a2.replace(seg, "") === a.replace(blk, ""), `${rest} vs ${before}`);
  check(T("no page errors"), errs.length === 0, errs.join(" | "));
  await ctx.close();
}

async function viewer(browser) {
  const mock = wrap(mkMock()); const ctx = await ctxFor(browser, VPS.desktop, mock, false);
  const page = await ctx.newPage(); await page.goto(BASE + "journal/", { waitUntil: "domcontentloaded" }); await page.waitForTimeout(2500);
  const r = await page.evaluate(() => ({ btn: document.querySelectorAll(".ee-newbtn").length, ed: !!window.EloraeEditor, ne: !!window.EloraeNewEntry, cls: document.documentElement.classList.contains("ee-has-newentry"), nav: !!document.querySelector(".jr-nav") }));
  check("not signed in: no New entry button, editor and new-entry code not loaded", r.btn === 0 && !r.ed && !r.ne && !r.cls, JSON.stringify(r));
  await ctx.close();
  const mock2 = wrap(mkMock()); const ctx2 = await browser.newContext({ viewport: VPS.desktop }); await ctx2.route("https://api.github.com/**", (x) => mock2.handle(x));
  await ctx2.route((u) => !u.href.startsWith(BASE) && !u.href.startsWith("data:") && !u.href.startsWith("blob:") && !u.href.startsWith("https://api.github.com"), (x) => x.abort());
  await ctx2.addInitScript(`try{localStorage.setItem("elorae-login","jack");document.cookie="elorae-login=jack;path=/";localStorage.setItem("elorae-edit-session",${JSON.stringify(JSON.stringify({ token: "ghp_test_devin", login: "devin-gh", person: "devin", role: "admin", remember: true }))});}catch(e){}`);
  const p2 = await ctx2.newPage(); await p2.goto(BASE + "journal/", { waitUntil: "domcontentloaded" }); await p2.waitForTimeout(2500);
  const r2 = await p2.evaluate(() => ({ btn: document.querySelectorAll(".ee-newbtn").length, who: document.body.className.match(/login-\w+/g) }));
  check("signed in as a player (even with a leftover Devin token): no New entry button", r2.btn === 0, JSON.stringify(r2));
  await ctx2.close();
}

(async () => {
  const srv = await serverForTests(); BASE = srv.base;
  const browser = await chromium.launch({ executablePath: process.env.CHROME || "/usr/bin/google-chrome", args: ["--no-sandbox"] });
  try { await unit(browser); await viewer(browser); await flow(browser, "desktop"); await flow(browser, "phone"); }
  catch (e) { check("harness error", false, e.stack || e.message); }
  await browser.close(); srv.close();
  const bad = results.filter((r) => !r.ok);
  console.log(`\n${results.length - bad.length}/${results.length} passed`);
  process.exit(bad.length ? 1 : 0);
})();
