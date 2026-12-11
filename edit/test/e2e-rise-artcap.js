/* Journal art panel, The Breach (III. L), jr13 (D Dec 10 2026): each picture's caption is edited in the backgrounds panel
   and in place; the typing stays with its own picture while the cycle runs; a picture uploaded in this edit is never asked
   for at its /assets/ path before it is live (no 404 kept by the cache), and a cached 404 heals with a fresh request;
   saves are clean in both twins (no blob:, no editor UI) and a second save before the deploy keeps the pictures.
   PLAYWRIGHT=<path> CHROME=<chrome> [SHOTS=dir] node edit/test/e2e-rise-artcap.js */
"use strict";
const fs = require("fs"), os = require("os"), path = require("path");
const { chromium } = require(process.env.PLAYWRIGHT || "playwright-core");
const { MockGitHub } = require("./mock-github.js");
const { serverForTests, ROOT } = require("./server.js");
const REPO = "195142095142091920/elorae";
const PROFILES = { repo: REPO, profiles: { "devin-gh": { name: "Devin", person: "devin", role: "admin", title: "GM", permissions: ["**"], save: "direct" } } };
const SHOTS = process.env.SHOTS || "";
const results = [];
function check(name, ok, detail) { results.push({ name, ok: !!ok, detail }); console.log((ok ? "PASS " : "FAIL ") + name + (detail ? "  — " + detail : "")); }
const VPS = { desktop: { width: 1440, height: 900 }, phone: { width: 390, height: 844 } };
const NEW = "zz-artcap-test";
let BASE;
const mkMock = () => new MockGitHub({ repo: REPO, root: ROOT, tokens: { ghp_test_devin: "devin-gh" }, overrides: { "edit/profiles.json": JSON.stringify(PROFILES, null, 2) } });
async function ctxFor(browser, vp, mock, net) {
  const ctx = await browser.newContext({ viewport: vp, deviceScaleFactor: 1, isMobile: vp.width < 500, hasTouch: vp.width < 500 });
  await ctx.route("https://api.github.com/**", (r) => mock.handle(r));
  await ctx.route((u) => u.href.startsWith(BASE) && /\/edit\/(visibility\.json|secrets\/[^/?]+\.json)$/.test(u.pathname), (r) => {
    const t = mock.file(new URL(r.request().url()).pathname.replace(/^\//, ""));
    return t == null ? r.fulfill({ status: 404, body: "" }) : r.fulfill({ status: 200, contentType: "application/json", body: t });
  });
  /* the uploaded picture: 404 until "deployed"; after that the plain URL still answers a cached 404, a fresh query gets the file */
  await ctx.route((u) => u.href.startsWith(BASE) && u.href.indexOf(NEW) >= 0, (r) => {
    const u = new URL(r.request().url()); net.asked.push(u.pathname + u.search + (process.env.DBG ? "@" + (net.step || "") : ""));
    const file = mock.file("assets/" + NEW + ".webp");
    if (net.deployed && u.search && file != null) return r.fulfill({ status: 200, contentType: "image/webp", body: Buffer.from(file) });
    return r.fulfill({ status: 404, body: "nf" });
  });
  await ctx.route((u) => !u.href.startsWith(BASE) && !u.href.startsWith("data:") && !u.href.startsWith("blob:") && !u.href.startsWith("https://api.github.com"), (r) => r.abort());
  const sess = JSON.stringify({ token: "ghp_test_devin", login: "devin-gh", person: "devin", role: "admin", remember: true });
  await ctx.addInitScript(`try{localStorage.setItem("elorae-edit-session",${JSON.stringify(sess)});localStorage.setItem("elorae-login","devin");document.cookie="elorae-login=devin;path=/";}catch(e){}`);
  if (process.env.DBG) await ctx.addInitScript(`(function(){var d=Object.getOwnPropertyDescriptor(Element.prototype,"innerHTML");Object.defineProperty(Element.prototype,"innerHTML",{get:d.get,set:function(v){if(String(v).indexOf("zz-artcap")>=0&&!this.isConnected&&this.ownerDocument===document)console.log("IH "+new Error().stack.split("\\n").slice(2,6).join(" < "));return d.set.call(this,v);},configurable:true});var L=function(v,w){if(/zz-artcap/.test(String(v))&&!/^blob:/.test(String(v)))console.log("IH "+w+" "+new Error().stack.split("\\n").slice(2,7).join(" < "));};var sd=Object.getOwnPropertyDescriptor(HTMLImageElement.prototype,"src");Object.defineProperty(HTMLImageElement.prototype,"src",{get:sd.get,set:function(v){L(v,"src");return sd.set.call(this,v);},configurable:true});var sa=Element.prototype.setAttribute;Element.prototype.setAttribute=function(n,v){if(this.tagName==="IMG"&&/^(src|srcset)$/.test(n))L(v,"attr");return sa.call(this,n,v);};})();`);
  return ctx;
}
const st = (page) => page.evaluate(() => {
  const vis = (n) => !!n && getComputedStyle(n).display !== "none" && getComputedStyle(n).visibility !== "hidden";
  const on = document.querySelector(".jr-art.on"), ci = document.querySelector(".jr-ap-cap");
  const r = (n) => { if (!n || !vis(n)) return null; const b = n.getBoundingClientRect(); return [Math.round(b.left), Math.round(b.top), Math.round(b.right), Math.round(b.bottom)]; };
  return { editing: document.documentElement.classList.contains("ee-editing"), pill: (document.querySelector(".jr-dd > summary") || {}).textContent,
    art: decodeURIComponent(on ? on.getAttribute("data-jr-src") || "" : ""), artOk: !!(on && on.naturalWidth), cap: (document.querySelector(".jr-cap") || {}).textContent,
    capIn: ci && vis(ci) ? ci.value : null, capInBox: r(ci), panel: r(document.querySelector(".jr-ap.on")), save: r(document.getElementById("ee-save")),
    thumbs: [...document.querySelectorAll(".jr-ap.on .jr-ap-th[data-i] img")].map((i) => ({ src: (i.getAttribute("src") || "").slice(0, 70), ok: i.complete && i.naturalWidth > 0 })),
    figcaps: [...document.querySelectorAll("main.read > figure")].slice(0, 3).map((f) => (f.querySelector("figcaption") || {}).textContent || ""),
    sw: document.documentElement.scrollWidth };
});
async function enter(page) {
  await page.waitForFunction(() => window.EloraeEditor && window.EloraeEditor.state && window.EloraeEditor.state.profile, null, { timeout: 15000 });
  await page.waitForTimeout(300);
  await page.evaluate(() => window.EloraeEditor.tryEnterEdit());
  await page.waitForSelector("#ee-save", { timeout: 15000 }); await page.waitForTimeout(600);
}
const breach = (h) => { const i = h.indexOf("<h2>Act III, L<br>"); return h.slice(i, h.indexOf("<h2>", i + 5)); };
const tmp = path.join(os.tmpdir(), NEW + ".webp");
fs.copyFileSync(path.join(ROOT, "assets/manos-return.webp"), tmp);

async function run(browser, vpName) {
  const T = (s) => `[${vpName}] ${s}`;
  const mock = mkMock(), net = { asked: [], deployed: false };
  const ctx = await ctxFor(browser, VPS[vpName], mock, net);
  const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message)); if (process.env.DBG) page.on("console", (m) => { if (/^IH /.test(m.text())) console.log(net.step, m.text().replace(/http:\/\/127[^ ]*\/edit\//g, "")); }); page.on("dialog", (d) => { net.dialogs = (net.dialogs || []).concat(d.message()); d.accept().catch(() => {}); });
  await page.goto(BASE + "journal/", { waitUntil: "domcontentloaded" }); await page.waitForTimeout(800);
  const orig = String(mock.file("journal/index.html"));
  await enter(page);
  await page.click(".jr-apbtn"); await page.waitForTimeout(400);
  let s = await st(page);
  check(T("The Breach opens; panel shows 2 pictures and a caption field with the one on screen"), /III\. L/.test(s.pill) && s.thumbs.length === 2 && s.capIn === s.cap && s.capIn.length > 0, JSON.stringify({ pill: s.pill, n: s.thumbs.length, capIn: s.capIn, cap: s.cap }));
  check(T("panel and caption field fit the screen"), s.panel && s.panel[0] >= 0 && s.panel[2] <= VPS[vpName].width && s.capInBox && s.capInBox[2] - s.capInBox[0] >= 200 && s.sw <= VPS[vpName].width, JSON.stringify([s.panel, s.capInBox, s.sw]));
  /* caption of picture 2 from the panel */
  await page.click('.jr-ap.on .jr-ap-th[data-i="1"]'); await page.waitForTimeout(500);
  s = await st(page);
  check(T("picking thumbnail 2 shows its caption"), s.capIn === s.figcaps[1].trim() && /manos-return/.test(s.art), JSON.stringify([s.capIn, s.figcaps[1], s.art]));
  await page.fill(".jr-ap-cap", "Mano returns from the Breach.");
  await page.waitForTimeout(300);
  s = await st(page);
  check(T("typing shows live on the background caption and writes only picture 2's figcaption"), s.cap === "Mano returns from the Breach." && s.figcaps[1] === "Mano returns from the Breach." && s.figcaps[0] === "Mano and Darcdressil stand in the winter of Nathalor.", JSON.stringify([s.cap, s.figcaps]));
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/artcap-local-${vpName}-panel.png` });
  await page.press(".jr-ap-cap", "Enter");
  /* upload a new picture: nothing may ask for its /assets/ path before it is live */
  await page.click(".jr-ap.on .jr-ap-add"); await page.waitForSelector("#ee-galm-file", { state: "attached", timeout: 15000 });
  await page.setInputFiles("#ee-galm-file", tmp); await page.waitForSelector("#ee-galm-upload", { timeout: 5000 });
  await page.click("#ee-galm-upload"); await page.waitForTimeout(1500);
  if (!(await page.evaluate(() => !!document.querySelector(".jr-ap.on")))) { await page.click(".jr-apbtn"); await page.waitForTimeout(400); }
  s = await st(page);
  check(T("after upload: 3 thumbnails, all showing, background showing"), s.thumbs.length === 3 && s.thumbs.every((t) => t.ok) && s.artOk, JSON.stringify(s.thumbs));
  await page.fill(".jr-ap-cap", "A new picture."); await page.press(".jr-ap-cap", "Enter"); await page.waitForTimeout(200);
  net.step = "save1";
  await page.click("#ee-save");
  await page.waitForFunction(() => !document.documentElement.classList.contains("ee-editing"), null, { timeout: 20000 }).catch(() => {});
  net.step = "saved1";
  await page.waitForTimeout(1200);
  const saved = String(mock.file("journal/index.html")), twin = String(mock.file("journal.html")), seg = breach(saved);
  check(T("save: twins equal, one commit with the picture"), saved === twin && mock.log.filter((e) => e.method === "PATCH").length === 1 && mock.file("assets/" + NEW + ".webp") != null);
  check(T("save: captions in figcaptions, new picture with its caption, no blob:/editor UI"), seg.indexOf("<figcaption>Mano returns from the Breach.</figcaption>") > 0 && seg.indexOf("<figcaption>Mano and Darcdressil stand in the winter of Nathalor.</figcaption>") > 0 && new RegExp('src="/assets/' + NEW + '\\.webp"').test(seg) && seg.indexOf("<figcaption>A new picture.</figcaption>") > 0 && !/blob:|data-ee-|jr-|contenteditable/.test(seg), seg.slice(0, 600));
  check(T("save: D's text in The Breach untouched"), (orig.match(/<p>[^<]{200,}<\/p>/) || [""])[0] === (saved.match(/<p>[^<]{200,}<\/p>/) || [""])[0]);
  await page.click(".jr-apbtn").catch(() => {}); await page.waitForTimeout(300);
  net.step = "enter2";
  await enter(page); await page.click(".jr-apbtn"); await page.waitForTimeout(500);
  if (process.env.DBG) console.log("FIG3", await page.evaluate(() => { const f = document.querySelectorAll("main.read > figure")[2]; return f ? f.outerHTML.slice(0, 400) : "none"; }));
  if (process.env.DBG) console.log("P0", await page.evaluate(() => { const S = window.EloraeEditor.state, f = document.querySelectorAll("main.read > figure")[2], P = S.page && S.page.src; return JSON.stringify({ inj: P && P.injected.has(f), mapped: P && P.map.has(f), srcHas: P && P.text.indexOf("zz-artcap") >= 0, baseHas: S.base && S.base.text.indexOf("zz-artcap") >= 0 }); }));
  s = await st(page);
  check(T("after save, deploy pending: thumbnails and background still show"), s.thumbs.length === 3 && s.thumbs.every((t) => t.ok) && s.artOk, JSON.stringify(s.thumbs));
  check(T("the new picture's /assets/ path was never asked for before it was live"), net.asked.length === 0, net.asked.join(", "));
  /* second save before the deploy (caption edit in place, cycle running): pictures stay /assets/, the typing stays with its picture */
  await page.click('.jr-ap.on .jr-ap-th[data-i="0"]'); await page.waitForTimeout(300);
  await page.keyboard.press("Escape"); await page.waitForTimeout(200);
  await page.evaluate(() => { const c = document.querySelector(".jr-cap"); c.focus(); const r = document.createRange(); r.selectNodeContents(c); r.collapse(false); const g = getSelection(); g.removeAllRanges(); g.addRange(r); });
  await page.keyboard.type(" Snow"); await page.waitForTimeout(vpName === "desktop" ? 11000 : 400); await page.keyboard.type(" falls.");
  await page.evaluate(() => document.querySelector(".jr-cap").blur()); await page.waitForTimeout(300);
  if (process.env.DBG) console.log("FIG3b", await page.evaluate(() => { const f = document.querySelectorAll("main.read > figure")[2]; return f ? f.outerHTML.slice(0, 400) : "none"; }));
  if (process.env.DBG) console.log("P0", await page.evaluate(() => { const S = window.EloraeEditor.state, f = document.querySelectorAll("main.read > figure")[2], P = S.page && S.page.src; return JSON.stringify({ inj: P && P.injected.has(f), mapped: P && P.map.has(f), srcHas: P && P.text.indexOf("zz-artcap") >= 0, baseHas: S.base && S.base.text.indexOf("zz-artcap") >= 0 }); }));
  s = await st(page);
  check(T("in-place caption typing stays on its picture across a cycle step"), s.figcaps[0] === "Mano and Darcdressil stand in the winter of Nathalor. Snow falls." && s.figcaps[1] === "Mano returns from the Breach.", JSON.stringify(s.figcaps));
  await page.click("#ee-save");
  await page.waitForFunction(() => !document.documentElement.classList.contains("ee-editing"), null, { timeout: 20000 }).catch(() => {});
  await page.waitForTimeout(1200);
  const saved2 = String(mock.file("journal/index.html")), seg2 = breach(saved2);
  if (process.env.DBG) console.log("LOG", JSON.stringify(mock.log.filter((e) => e.method !== "GET").map((e) => e.method + " " + e.path.replace(/^.*\/repos\/[^/]+\/[^/]+/, "") + " " + JSON.stringify(e.committed || "").slice(0, 200))));
  check(T("second save before deploy: twins equal, no blob:, caption saved"), saved2 === String(mock.file("journal.html")) && !/blob:/.test(saved2) && seg2.indexOf("winter of Nathalor. Snow falls.</figcaption>") > 0, seg2.slice(0, 300));
  check(T("second save before deploy asks nothing (no 'failed to load' prompt)"), !(net.dialogs || []).length, (net.dialogs || []).join(" | "));
  check(T("second save before deploy keeps the picture uploaded in the first save (both twins)"), new RegExp('src="/assets/' + NEW + '\\.webp"').test(seg2) && seg2.indexOf("<figcaption>A new picture.</figcaption>") > 0 && new RegExp('src="/assets/' + NEW + '\\.webp"').test(breach(String(mock.file("journal.html")))), seg2.slice(0, 900));
  check(T("no page errors"), errs.length === 0, errs.join(" | "));
  await ctx.close();
  /* later visit after the deploy, plain URL still a cached 404: the picture heals with a fresh request */
  const net2 = { asked: [], deployed: true }, ctx2 = await ctxFor(browser, VPS[vpName], mock, net2);
  await ctx2.route((u) => u.href.startsWith(BASE) && /^\/journal\/(index\.html)?$/.test(u.pathname), (r) => r.fulfill({ status: 200, contentType: "text/html; charset=utf-8", body: saved }));
  const p2 = await ctx2.newPage(); const errs2 = []; p2.on("pageerror", (e) => errs2.push(e.message));
  await p2.goto(BASE + "journal/", { waitUntil: "domcontentloaded" }); await p2.waitForTimeout(800);
  await enter(p2); await p2.click(".jr-apbtn"); await p2.waitForTimeout(400);
  await p2.click('.jr-ap.on .jr-ap-th[data-i="2"]'); await p2.waitForTimeout(1500);
  s = await st(p2);
  check(T("after deploy with a cached 404: thumbnail and background heal"), s.thumbs.length === 3 && s.thumbs.every((t) => t.ok) && s.artOk && new RegExp(NEW).test(s.art), JSON.stringify({ t: s.thumbs, art: s.art, ok: s.artOk, asked: net2.asked }));
  if (SHOTS) await p2.screenshot({ path: `${SHOTS}/artcap-local-${vpName}-healed.png` });
  check(T("no page errors (later visit)"), errs2.length === 0, errs2.join(" | "));
  await ctx2.close();
}
(async () => {
  const srv = await serverForTests(); BASE = srv.base;
  const browser = await chromium.launch({ executablePath: process.env.CHROME || undefined, args: ["--no-sandbox"] });
  try {
    for (const vp of (process.env.VPS || "desktop,phone").split(",")) { try { await run(browser, vp); } catch (e) { check(vp + " stage ran", false, e.stack.split("\n").slice(0, 3).join(" ")); } }
  } finally { await browser.close(); srv.close(); }
  const fail = results.filter((r) => !r.ok); console.log(`\n${results.length - fail.length}/${results.length} passed`); process.exit(fail.length ? 1 : 0);
})();
