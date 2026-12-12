/* E2E: switch an article's / journal chapter's template after creation, content converts (tp1).
   Run: PLAYWRIGHT=<path> CHROME=/usr/bin/google-chrome node edit/test/e2e-tplswitch.js
   LIVE=https://elorae.world runs against the live site (GitHub API mocked: 0 writes; save checks skipped). */
"use strict";
const fs = require("fs");
const { chromium } = require(process.env.PLAYWRIGHT || "playwright-core");
const { MockGitHub } = require("./mock-github.js");
const { serverForTests, ROOT } = require("./server.js");
const REPO = "195142095142091920/elorae";
const LIVE = process.env.LIVE || "";
const OUT = process.env.SHOTS || "/tmp/ee-tplswitch"; fs.mkdirSync(OUT, { recursive: true });
const PROFILES = { repo: REPO, profiles: { "devin-gh": { name: "Devin", person: "devin", role: "admin", title: "GM", permissions: ["**"], save: "direct" } } };
const results = [];
function check(name, ok, detail) { results.push({ name, ok: !!ok }); console.log((ok ? "PASS " : "FAIL ") + name + (detail && !ok ? "  -- " + String(detail).slice(0, 600) : "")); }
function newMock() { return new MockGitHub({ repo: REPO, root: ROOT, tokens: { "ghp_test_devin": "devin-gh" }, overrides: { "edit/profiles.json": JSON.stringify(PROFILES, null, 2) } }); }
const VPS = { desktop: { width: 1440, height: 900 }, phone: { width: 390, height: 844 } };
let BASE;
async function ctxFor(browser, mock, vp) {
  const ctx = await browser.newContext({ viewport: vp, deviceScaleFactor: 1, reducedMotion: "reduce" });
  await ctx.route("https://api.github.com/**", (r) => mock.handle(r));
  if (!LIVE) await ctx.route((u) => u.href.startsWith(BASE) && /\/edit\/(visibility\.json|secrets\/[^/?]+\.json)$/.test(u.pathname), (r) => {
    const t = mock.file(new URL(r.request().url()).pathname.replace(/^\//, ""));
    return t == null ? r.fulfill({ status: 404, body: "" }) : r.fulfill({ status: 200, contentType: "application/json", body: t });
  });
  await ctx.route((u) => !u.href.startsWith(BASE) && !u.href.startsWith("data:") && !u.href.startsWith("blob:") && !u.href.startsWith("https://api.github.com"), (r) => r.abort());
  const sess = JSON.stringify({ token: "ghp_test_devin", login: "devin-gh", person: "devin", role: "admin", remember: true });
  await ctx.addInitScript("try{localStorage.setItem('elorae-edit-session'," + JSON.stringify(sess) + ");localStorage.setItem('elorae-login','devin');document.cookie='elorae-login=devin;path=/';}catch(e){}");
  return ctx;
}
function watch(page) {
  const errs = [];
  page.on("pageerror", (e) => errs.push("pageerror: " + e.message));
  page.on("console", (m) => { if (m.type() === "error" && !/Failed to load resource|ERR_FAILED|net::/.test(m.text())) errs.push("console: " + m.text()); });
  page.on("dialog", (d) => { d.accept().catch(() => {}); });
  return errs;
}
async function openEdit(page, url) {
  await page.goto(BASE + url, { waitUntil: "load" });
  await page.waitForFunction(() => window.EloraeEditor && window.EloraeEditor.state && window.EloraeEditor.state.profile, null, { timeout: 20000 });
  await page.evaluate(() => window.EloraeEditor.tryEnterEdit());
  await page.waitForSelector("#ee-save", { timeout: 20000 });
  await page.waitForTimeout(400);
}
async function pick(p, label) {
  await p.click("#ee-tpl"); await p.waitForSelector("#ee-tpl-menu");
  const menu = await p.evaluate(() => [...document.querySelectorAll("#ee-tpl-menu .ee-tpl-item")].map((b) => (b.classList.contains("ee-on") ? (b.classList.contains("ee-det") ? "~" : "*") : "") + b.textContent));
  if (label) { await p.click("#ee-tpl-menu .ee-tpl-item >> text=" + JSON.stringify(label).slice(1, -1)); await p.waitForTimeout(250); }
  else await p.click("#ee-tpl");
  return menu;
}
const rows = (p) => p.evaluate(() => [...document.querySelectorAll("main.art-body dl.art-dossier > dt")].map((d) => d.textContent + "=" + ((d.nextElementSibling || {}).textContent || "")).join("|"));
const dlClass = (p) => p.evaluate(() => (document.querySelector("main.art-body dl.art-dossier") || {}).className);
// Everything a reader sees in the article apart from the Dossier labels: hero, every section, images.
const fp = (p) => p.evaluate(() => {
  const m = document.querySelector("main.art-body"), c = m.cloneNode(true);
  c.querySelectorAll("[data-ee-ui], .ee-dossier-tools").forEach((n) => n.remove());
  c.querySelectorAll("dl.art-dossier > dt").forEach((n) => n.remove());
  const vals = [...c.querySelectorAll("dl.art-dossier > dd")].map((d) => d.textContent.trim()).filter(Boolean).sort();
  c.querySelectorAll("dl.art-dossier").forEach((n) => n.remove());
  const hero = document.querySelector(".art-hero, header.art-hero, .hero");
  return { text: c.textContent.replace(/\s+/g, " ").trim(), vals, imgs: [...document.querySelectorAll("main.art-body img, .art-hero img")].map((i) => i.getAttribute("src")).join(","), heroText: hero ? hero.textContent.replace(/\s+/g, " ").trim() : "", secs: [...m.querySelectorAll(":scope > section")].map((s) => s.id).join(",") };
});
const SAME = (a, b) => JSON.stringify(a) === JSON.stringify(b);

async function run(browser, vpName) {
  const vp = VPS[vpName], T = (s) => "[" + vpName + "] " + s;
  // 1. Alaric (People, tpl class): People -> Item -> Faction -> People.
  {
    const mock = newMock(); const ctx = await ctxFor(browser, mock, vp); const p = await ctx.newPage(); const errs = watch(p);
    await openEdit(p, "articles/alaric/");
    const btn = await p.evaluate(() => { const b = document.getElementById("ee-tpl"); if (!b) return null; const r = b.getBoundingClientRect(); return r.width > 0 && r.height > 0 && r.right <= innerWidth + 1; });
    check(T("article: Template button shows on the edit bar"), btn, btn);
    const f0 = await fp(p), r0 = await rows(p);
    let menu = await pick(p, "Item");
    check(T("article: menu lists None + 7 templates, current People marked"), menu.length === 8 && menu.includes("*People"), menu.join(","));
    const r1 = await rows(p), f1 = await fp(p);
    check(T("article: People -> Item maps Homeland -> Origin, keeps Race/Titles, drops empty People rows, adds Owners"), r1 === "Name=Alaric Morn|Origin=Talar|Race=Golossian|Titles=Courier|Owners=" && /tpl-item/.test(await dlClass(p)), r1);
    check(T("article: People -> Item loses no content (sections, text, values, images)"), SAME(f0, f1), JSON.stringify([f0, f1]).slice(0, 400));
    menu = await pick(p, "Faction");
    check(T("article: menu shows Item as current after the switch"), menu.includes("*Item"), menu.join(","));
    const r2 = await rows(p), f2 = await fp(p);
    check(T("article: Item -> Faction maps Titles -> Aliases, Origin (no slot) back to its own label Homeland, keeps Race, adds Founded/Leadership"), r2 === "Name=Alaric Morn|Homeland=Talar|Race=Golossian|Aliases=Courier|Founded=|Leadership=" && /tpl-faction/.test(await dlClass(p)), r2);
    check(T("article: Item -> Faction loses no content"), SAME(f0, f2));
    await pick(p, "People");
    const r3 = await rows(p), f3 = await fp(p);
    check(T("article: back to People maps Origin -> Homeland, Aliases -> Titles; every value back"), /Homeland=Talar/.test(r3) && /Titles=Courier/.test(r3) && /Race=Golossian/.test(r3) && !/Founded|Leadership|Owners/.test(r3) && SAME(f0, f3), r3);
    await p.screenshot({ path: OUT + "/" + vpName + "-alaric-people.png" });
    await pick(p, "Location (City)");
    const r4 = await rows(p);
    check(T("article: People -> Location (City): Titles -> Aliases, Homeland/Race have no slot so they are kept, city fields added"), /Homeland=Talar/.test(r4) && /Race=Golossian/.test(r4) && /Aliases=Courier/.test(r4) && /Continent=/.test(r4) && /Government=/.test(r4) && SAME(f0, await fp(p)), r4);
    if (!LIVE) {
      await pick(p, "Item");
      await p.click("#ee-save");
      await p.waitForFunction(() => /Saved|failed|conflict/i.test((document.getElementById("ee-bar") || {}).textContent || "") || !document.documentElement.classList.contains("ee-editing"), null, { timeout: 20000 }).catch(() => {});
      await p.waitForTimeout(600);
      const a = String(mock.file("articles/alaric/index.html")), b = String(mock.file("articles/alaric.html"));
      const dl = (a.match(/<dl class="art-dossier[^"]*">[\s\S]*?<\/dl>/) || [""])[0];
      const orig = fs.readFileSync(ROOT + "/articles/alaric/index.html", "utf8");
      const strip = (s) => s.replace(/<dl class="art-dossier[\s\S]*?<\/dl>/, "");
      check(T("article: Save writes the converted Dossier to both copies, nothing else changed, no editor UI"), a === b && dl === '<dl class="art-dossier tpl-item"><dt>Name</dt><dd>Alaric Morn</dd><dt>Origin</dt><dd>Talar</dd><dt>Race</dt><dd>Golossian</dd><dt>Titles</dt><dd>Courier</dd><dt>Owners</dt><dd></dd></dl>' && strip(a) === strip(orig), dl);
    }
    check(T("article: no console or page errors (Alaric)"), errs.length === 0, errs.join(" | "));
    await ctx.close();
  }
  // 2. Private article without a tpl class: detected from Category; Cancel restores it.
  {
    const mock = newMock(); const ctx = await ctxFor(browser, mock, vp); const p = await ctx.newPage(); const errs = watch(p);
    const head0 = mock.heads.main; await openEdit(p, "articles/corvyr-norntide/");
    const r0 = await rows(p), f0 = await fp(p);
    let menu = await pick(p, "Location (Region)");
    check(T("detected: no tpl class -> People shown as detected (hollow dot)"), menu.includes("~People"), menu.join(","));
    const r1 = await rows(p);
    check(T("detected: -> Location (Region) keeps Category/First appears/Journal chapters, adds Continent/Settled/Aliases"), r1 === r0 + "|Continent=|Settled=|Aliases=" && SAME(f0, await fp(p)), r1);
    await pick(p, "None");
    check(T("detected: -> None removes only the empty added rows"), (await rows(p)) === r0 && SAME(f0, await fp(p)), await rows(p));
    await pick(p, "Item");
    await p.click("#ee-cancel"); await p.waitForTimeout(500);
    const after = await p.evaluate(() => ({ editing: document.documentElement.classList.contains("ee-editing"), rows: [...document.querySelectorAll("main.art-body dl.art-dossier > dt")].map((d) => d.textContent + "=" + d.nextElementSibling.textContent).join("|"), cls: document.querySelector("main.art-body dl.art-dossier").className }));
    check(T("detected: Cancel discards the switch (Dossier back to the original)"), !after.editing && after.rows === r0 && after.cls === "art-dossier", JSON.stringify(after));
    check(T("detected: 0 GitHub writes"), mock.heads.main === head0);
    check(T("detected: no console or page errors"), errs.length === 0, errs.join(" | "));
    await ctx.close();
  }
  // 3. Journal chapters: two-piece <-> chronicle only.
  {
    const mock = newMock(); const ctx = await ctxFor(browser, mock, vp); const p = await ctx.newPage(); const errs = watch(p);
    await openEdit(p, "journal/#prologue-iii");
    const chap = () => p.evaluate(() => {
      const main = document.querySelector("main.read"); const hs = [...main.children].filter((n) => /^H[12]$/.test(n.tagName));
      const h = hs.find((x) => x.getClientRects().length && getComputedStyle(x).display !== "none"); const out = [];
      let n = h.nextElementSibling; while (n && !/^H[12]$/.test(n.tagName)) { out.push(n.outerHTML); n = n.nextElementSibling; }
      return { head: h.textContent, html: out.join("\n"), text: out.filter((o) => !/^<h3>(Summary|Full Chronicle)<\/h3>$/.test(o)).join("\n"), h3: out.filter((o) => /^<h3>/.test(o)).length, dlg: out.filter((o) => /class="dlg"/.test(o)).length };
    });
    const c0 = await chap();
    let menu = await pick(p, "Chronicle only");
    check(T("journal: Template button on the journal edit bar; Prologue III shows Summary + Full Chronicle"), /Prologue, III/.test(c0.head) && menu.length === 2 && menu[0] === "*Summary + Full Chronicle", c0.head + " " + menu.join(","));
    const c1 = await chap(); if (process.env.DBG) console.log("C0", c0.html.split("\n").slice(0,3).map(x=>x.slice(0,60)), "C1", c1.html.split("\n").slice(0,3).map(x=>x.slice(0,60)));
    check(T("journal: -> Chronicle only removes just the 2 labels; every paragraph (incl. dlg lines) stays"), c1.head === c0.head && c1.h3 === c0.h3 - 2 && c1.text === c0.text && c1.dlg === c0.dlg && c0.dlg > 0, JSON.stringify([c0.h3, c1.h3, c0.dlg, c1.dlg]));
    await pick(p, "Summary + Full Chronicle");
    const c2 = await chap();
    check(T("journal: back to Summary + Full Chronicle restores the chapter exactly"), c2.html === c0.html, (() => { const a = c0.html.split("\n"), b = c2.html.split("\n"); for (let i = 0; i < Math.max(a.length, b.length); i++) if (a[i] !== b[i]) return i + ": " + String(a[i]).slice(0, 120) + " || " + String(b[i]).slice(0, 120); return "len"; })());
    await p.screenshot({ path: OUT + "/" + vpName + "-journal-prologue-iii.png" });
    // A chapter without a Summary: chronicle -> two-piece.
    await p.click("#ee-cancel"); await p.waitForTimeout(400);
    await openEdit(p, "journal/#iii-xlv");
    const d0 = await chap();
    menu = await pick(p, "Summary + Full Chronicle");
    const d1 = await chap();
    check(T("journal: Act III, XLV detected as Chronicle only"), /XLV/.test(d0.head) && menu.includes("*Chronicle only"), d0.head + " " + menu.join(","));
    check(T("journal: -> Summary + Full Chronicle adds Summary label, an empty line, Full Chronicle label; all text kept under Full Chronicle"), d1.h3 === d0.h3 + 2 && d1.text.replace('<p><br></p>\n', "") .length >= d0.text.length - 0 && d1.text.includes(d0.text.split("\n").slice(-1)[0]) && /<h3>Summary<\/h3>\n<p><br><\/p>\n<h3>Full Chronicle<\/h3>/.test(d1.html), d1.html.slice(0, 300));
    if (!LIVE) {
      await p.keyboard.type("A test summary line.");
      await p.click("#ee-save");
      await p.waitForFunction(() => !document.documentElement.classList.contains("ee-editing") || /Saved|failed/i.test((document.getElementById("ee-bar") || {}).textContent || ""), null, { timeout: 25000 }).catch(() => {});
      await p.waitForTimeout(800);
      const a = String(mock.file("journal/index.html")), b = String(mock.file("journal.html")), orig = fs.readFileSync(ROOT + "/journal/index.html", "utf8");
      const ins = a.length - orig.length;
      check(T("journal: Save writes both copies identically with only the 3 new lines added under Act III, XLV"), a === b && a.replace("<h3>Summary</h3>\n<p>A test summary line.</p>\n<h3>Full Chronicle</h3>\n", "") === orig, "delta " + ins);
    }
    check(T("journal: no console or page errors"), errs.length === 0, errs.join(" | "));
    await ctx.close();
  }
}
(async () => {
  let srv;
  if (LIVE) BASE = LIVE.replace(/\/?$/, "/"); else { srv = await serverForTests(); BASE = srv.base; }
  const browser = await chromium.launch({ executablePath: process.env.CHROME, args: ["--no-sandbox"] });
  for (const v of (process.env.VP ? [process.env.VP] : ["desktop", "phone"])) await run(browser, v);
  await browser.close(); if (srv && srv.close) srv.close();
  const bad = results.filter((r) => !r.ok).length;
  console.log("\n" + (results.length - bad) + "/" + results.length + " passed");
  process.exit(bad ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
