/* Journal Rise edit mode (jr10, D Dec 8 2026): Edit stays in the Rise view on the Journal and the private journals.
   Text is edited where it is read (paragraph + chapter heading, hero title follows), the background caption is
   edited in place, and the art button beside the chapter pill manages the chapter's backgrounds: reorder, add from
   the Gallery, remove, cycle interval. The save writes clean source (twins equal, nothing else touched), the
   reloaded page shows the result. Codex is edited in Rise too since jr11 (see e2e-rise-edit2.js).
   PLAYWRIGHT=<path> CHROME=<chrome> [SHOTS=dir] node edit/test/e2e-rise-edit.js */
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
const st = (page) => page.evaluate(() => {
  const R = document.documentElement, vis = (n) => !!n && getComputedStyle(n).display !== "none" && getComputedStyle(n).visibility !== "hidden";
  const heads = [...document.querySelectorAll("main.read > h1, main.read > h2")].filter(vis).map((h) => h.textContent.trim());
  return { jr: R.classList.contains("jr"), editing: R.classList.contains("ee-editing"), classic: R.classList.contains("jr-classic"), heads,
    title: (document.querySelector(".jr-title") || {}).textContent, kicker: (document.querySelector(".jr-kicker") || {}).textContent,
    hero: vis(document.querySelector(".jr-hero")), rail: vis(document.querySelector("aside.toc")), nav: vis(document.querySelector(".jr-nav")),
    apbtn: vis(document.querySelector(".jr-apbtn")), apn: (document.querySelector(".jr-apn") || {}).textContent,
    figsInFlow: [...document.querySelectorAll("main.read > figure, main.read > p > img")].filter((n) => vis(n.tagName === "IMG" ? n.parentNode : n)).length,
    art: decodeURIComponent(((document.querySelector(".jr-art.on") || {}).getAttribute ? document.querySelector(".jr-art.on").getAttribute("data-jr-src") : "") || ""),
    cap: (document.querySelector(".jr-cap") || {}).textContent, sw: R.scrollWidth, y: Math.round(scrollY),
    selHidden: (() => { const sl = getSelection(), a = sl.rangeCount && sl.anchorNode; const e = a && (a.nodeType === 1 ? a : a.parentElement); return !!(e && e.closest("main.read") && e.closest("main.read > *") && getComputedStyle(e.closest("main.read > *")).display === "none"); })() };
});
const thumbs = (page) => page.evaluate(() => [...document.querySelectorAll(".jr-ap-th[data-i]")].map((b) => decodeURIComponent(b.querySelector("img").getAttribute("src")).split("/").pop()));
const chapterFigs = (html, startRe) => {
  const m = html.slice(html.indexOf("<main"), html.indexOf("</main>")); const i = m.search(startRe); const rest = m.slice(i + 5); const j = rest.search(/<h[12][ >]/);
  const seg = m.slice(i, j < 0 ? undefined : i + 5 + j);
  return { seg, srcs: (seg.match(/<img [^>]*src="([^"]+)"/g) || []).map((x) => decodeURIComponent(/src="([^"]+)"/.exec(x)[1]).split("/").pop()) };
};
async function enter(page) {
  await page.waitForFunction(() => window.EloraeEditor && window.EloraeEditor.state && window.EloraeEditor.state.profile, null, { timeout: 15000 });
  await page.waitForTimeout(300);
  await page.evaluate(() => window.EloraeEditor.tryEnterEdit());
  await page.waitForSelector("#ee-save", { timeout: 15000 }); await page.waitForTimeout(500);
}
async function caretEnd(page, fnSrc) {
  await page.evaluate((src) => {
    const n = (new Function("return (" + src + ")"))()();
    n.scrollIntoView({ block: "center" });
    const r = document.createRange(); r.selectNodeContents(n); r.collapse(false);
    window.EloraeEditor.state.page.el.focus(); const sel = getSelection(); sel.removeAllRanges(); sel.addRange(r);
  }, fnSrc);
}
async function journal(browser, vpName) {
  const T = (s) => `[${vpName}] journal: ${s}`;
  const mock = mkMock(); const ctx = await ctxFor(browser, VPS[vpName], mock);
  const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message)); page.on("dialog", (d) => d.accept().catch(() => {}));
  await page.goto(BASE + "journal/#iii-xlvii", { waitUntil: "load" });
  await enter(page);
  let s = await st(page);
  check(T("Edit keeps the Rise view: one chapter (XLVII), hero, pill, no rail, no classic"), s.editing && s.jr && !s.classic && s.heads.length === 1 && /XLVII/.test(s.heads[0]) && s.hero && s.nav && !s.rail, JSON.stringify(s));
  check(T("pictures stay out of the text flow while editing"), s.figsInFlow === 0, "in flow " + s.figsInFlow);
  check(T("entering edit keeps the place (opening art on screen) and no caret in a hidden chapter"), s.y === 0 && !s.selHidden, "y " + s.y + " selHidden " + s.selHidden);
  check(T("art button beside the pill shows the chapter's 2 backgrounds"), s.apbtn && s.apn === "2", s.apn);
  check(T("no sideways scroll in edit mode"), s.sw <= VPS[vpName].width, "sw " + s.sw);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/riseedit-local-${vpName}-edit.png` });
  if (vpName === "phone") {
    await page.click(".jr-apbtn"); await page.waitForTimeout(300);
    const box = await page.evaluate(() => { const r = document.querySelector(".jr-ap").getBoundingClientRect(); return { l: Math.round(r.left), r: Math.round(r.right), on: document.querySelector(".jr-ap").classList.contains("on") }; });
    check(T("backgrounds panel opens and fits the phone"), box.on && box.l >= 0 && box.r <= 390, JSON.stringify(box));
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/riseedit-local-phone-panel.png` });
    check(T("no page errors"), errs.length === 0, errs.join(" | "));
    await ctx.close(); return;
  }
  // text: a paragraph and the chapter heading, typed where they are read
  await caretEnd(page, `() => [...document.querySelectorAll("main.read > p")].find((x) => /^In the chambers they bathed in the central pool/.test(x.textContent))`);
  await page.keyboard.type(" Rise edit test.");
  await caretEnd(page, `() => [...document.querySelectorAll("main.read > h2")].find((x) => /XLVII(?!I)/.test(x.textContent)).querySelector("b")`);
  await page.keyboard.type(" Again");
  s = await st(page);
  check(T("heading edit: the hero title follows as you type"), s.title === "Thalancord's Return Again" && s.heads.length === 1, s.title);
  // backgrounds panel
  await page.click(".jr-apbtn"); await page.waitForTimeout(300);
  let th = await thumbs(page);
  check(T("panel lists the backgrounds in cycle order"), th.length === 2 && /thalancord\.webp/.test(th[0]) && /throne-of-the-dragonlord/.test(th[1]), th.join(","));
  await page.click('.jr-ap-th[data-i="1"]'); await page.waitForTimeout(400);
  s = await st(page);
  check(T("clicking a thumbnail shows it as the background"), /throne-of-the-dragonlord/.test(s.art), s.art);
  await page.click('.jr-ap [data-ap="left"]'); await page.waitForTimeout(300);
  th = await thumbs(page); s = await st(page);
  check(T("move earlier: throne is first, still on screen"), /throne/.test(th[0]) && /thalancord\.webp/.test(th[1]) && /throne/.test(s.art), th.join(","));
  await page.click(".jr-ap-add"); await page.waitForSelector('#ee-panel [data-gal-id="thalancords-arrival"]', { timeout: 15000 });
  await page.click('#ee-panel [data-gal-id="thalancords-arrival"]'); await page.waitForSelector("#ee-galm-pick", { timeout: 5000 });
  await page.click("#ee-galm-pick"); await page.waitForTimeout(500);
  th = await thumbs(page); s = await st(page);
  check(T("add from the Gallery: goes in after the selected one and shows"), th.length === 3 && /thalancords-arrival/.test(th[1]) && /thalancords-arrival/.test(s.art) && s.apn === "3", th.join(",") + " art " + s.art);
  await page.click('.jr-ap-th[data-i="2"]'); await page.waitForTimeout(200);
  await page.click('.jr-ap [data-ap="del"]'); await page.waitForTimeout(300);
  th = await thumbs(page); s = await st(page);
  check(T("remove: thalancord leaves the backgrounds"), th.length === 2 && !th.some((x) => /thalancord\.webp/.test(x)) && s.apn === "2", th.join(","));
  await page.selectOption(".jr-ap select", "15"); await page.waitForTimeout(200);
  const cyc = await page.evaluate(() => [...document.querySelectorAll("main.read > h2")].find((x) => /XLVII(?!I)/.test(x.textContent)).className);
  check(T("cycle 15s is stored on the chapter heading"), cyc === "jr-cycle-15", cyc);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/riseedit-local-desktop-panel.png` });
  await page.keyboard.press("Escape"); await page.waitForTimeout(200);
  // caption, in place: the arrival is on screen (selected after the remove)
  s = await st(page);
  await page.click(".jr-cap"); await page.keyboard.press("Control+A"); await page.keyboard.type("Rise caption test.");
  await page.keyboard.press("Enter"); await page.waitForTimeout(200);
  const fc = await page.evaluate(() => { const f = [...document.querySelectorAll("main.read > figure")].find((x) => /thalancords-arrival/.test(x.innerHTML)); return f && f.querySelector("figcaption") && f.querySelector("figcaption").textContent; });
  check(T("caption typed in place writes the picture's figcaption"), fc === "Rise caption test.", String(fc) + " (art " + s.art + ")");
  const ui = await page.evaluate(() => [...document.querySelectorAll(".jr-ui, .jr-apbtn")].every((n) => n.getAttribute("data-ee-ui") === "1" && !n.closest("main.read")));
  check(T("all Rise edit UI is outside main.read and data-ee-ui"), ui);
  // save
  const orig = fs.readFileSync(ROOT + "/journal/index.html", "utf8");
  await page.click("#ee-save");
  await page.waitForFunction(() => !document.documentElement.classList.contains("ee-editing"), null, { timeout: 15000 }).catch(() => {});
  await page.waitForTimeout(800);
  const saved = mock.file("journal/index.html") == null ? null : String(mock.file("journal/index.html"));
  const twin = mock.file("journal.html") == null ? null : String(mock.file("journal.html"));
  if (process.env.DUMP && saved) fs.writeFileSync(process.env.DUMP + "/saved-journal.html", saved);
  check(T("save wrote journal/index.html; twin journal.html identical"), saved && saved !== orig && twin === saved, saved ? (twin === saved ? "" : "twin differs") : "not written");
  if (saved) {
    const A = chapterFigs(orig, /<h2>Act III, XLVII<br>/), B = chapterFigs(saved, /<h2 class="jr-cycle-15">Act III, XLVII<br>/);
    check(T("saved chapter backgrounds = throne, arrival (in that order)"), B.srcs.length === 2 && /throne/.test(B.srcs[0]) && /thalancords-arrival/.test(B.srcs[1]), B.srcs.join(","));
    check(T("saved: heading class + text, paragraph text, new figure with caption"), /<h2 class="jr-cycle-15">Act III, XLVII<br><b>Thalancord's Return Again<\/b><br><\/h2>/.test(saved) && saved.split("Rise edit test.").length === 2 &&
      /<figure><img src="\/assets\/thalancords-arrival\.webp" alt="[^"]*"><figcaption>Rise caption test\.<\/figcaption><\/figure>/.test(saved), "");
    const outside = (h, seg) => h.replace(seg, "");
    check(T("everything outside the edited chapter is byte-identical"), outside(orig, A.seg) === outside(saved, B.seg));
    const pa = A.seg.split("\n").filter((l) => /^<p/.test(l)), pb = B.seg.split("\n").filter((l) => /^<p/.test(l));
    const same = pa.filter((l) => !/In the chambers/.test(l)).every((l) => pb.filter((x) => x === l).length === 1);
    check(T("the chapter's other paragraphs are byte-identical, none lost or doubled"), same && pa.length === pb.length, pa.length + " vs " + pb.length);
    check(T("no Rise scaffolding in the saved source"), !/jr-(ui|stage|hero|nav|foot|art|dd|list|cap|dyn|ap|ed)\b|data-ee-|contenteditable/.test(saved.slice(saved.indexOf("<main"), saved.indexOf("</main>"))));
    s = await st(page);
    check(T("after save: Rise view, same chapter, first background throne"), s.jr && !s.editing && s.heads.length === 1 && /XLVII/.test(s.heads[0]) && s.title === "Thalancord's Return Again" && /throne/.test(s.art), JSON.stringify({ t: s.title, a: s.art }));
    // reload with the saved source
    await ctx.route((u) => u.href.startsWith(BASE) && /^\/journal\/(index\.html)?$/.test(u.pathname), (r) => r.fulfill({ status: 200, contentType: "text/html; charset=utf-8", body: saved }));
    await page.goto(BASE + "journal/?r=1#iii-xlvii", { waitUntil: "load" }); await page.waitForTimeout(800);
    s = await st(page);
    check(T("reloaded: XLVII opens on throne, title updated, no picture in the flow"), s.heads.length === 1 && /XLVII/.test(s.heads[0]) && s.title === "Thalancord's Return Again" && /throne/.test(s.art) && s.figsInFlow === 0, JSON.stringify({ h: s.heads, t: s.title, a: s.art }));
    const cnt = await page.evaluate(() => ({ p: [...document.querySelectorAll("main.read > p")].filter((x) => getComputedStyle(x).display !== "none" && x.textContent.trim()).length, edit: document.querySelector("main.read").textContent.split("Rise edit test.").length - 1 }));
    check(T("reloaded: the typed text shows once"), cnt.edit === 1, JSON.stringify(cnt));
    await page.waitForTimeout(10600);
    s = await st(page);
    check(T("reloaded: 15s cycle (still throne after 10.6s)"), /throne/.test(s.art), s.art);
    await page.waitForTimeout(5400);
    s = await st(page);
    check(T("reloaded: then the arrival, with its caption"), /thalancords-arrival/.test(s.art) && s.cap === "Rise caption test.", s.art + " / " + s.cap);
  }
  check(T("no page errors"), errs.length === 0, errs.join(" | "));
  await ctx.close();
}
async function privateJournal(browser) {
  const T = (s) => `[desktop] galand: ${s}`;
  const mock = mkMock(); const ctx = await ctxFor(browser, VPS.desktop, mock);
  const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message)); page.on("dialog", (d) => d.accept().catch(() => {}));
  await page.goto(BASE + "journal/galands-journal/", { waitUntil: "load" });
  await enter(page);
  let s = await st(page);
  check(T("Edit keeps the Rise view"), s.editing && s.jr && !s.classic && s.heads.length === 1 && s.hero && s.figsInFlow === 0, JSON.stringify(s.heads));
  await caretEnd(page, `() => [...document.querySelectorAll("main.read > p")].find((x) => /^Stairs climbed from the bank/.test(x.textContent))`);
  await page.keyboard.type(" Rise edit test.");
  await page.click(".jr-apbtn"); await page.waitForTimeout(300);
  let th = await thumbs(page);
  const n0 = th.length;
  await page.dragAndDrop('.jr-ap-th[data-i="1"]', '.jr-ap-th[data-i="0"]'); await page.waitForTimeout(400);
  let th2 = await thumbs(page);
  check(T("drag a thumbnail onto the first: they trade order"), th2[0] === th[1] && th2[1] === th[0] && th2.length === n0, th2.slice(0, 3).join(","));
  await page.click('.jr-ap-th[data-i="2"]'); await page.waitForTimeout(200);
  await page.click('.jr-ap [data-ap="del"]'); await page.waitForTimeout(300);
  const th3 = await thumbs(page);
  check(T("remove the third"), th3.length === n0 - 1 && !th3.includes(th2[2]), th3.join(","));
  const orig = fs.readFileSync(ROOT + "/journal/galands-journal/index.html", "utf8");
  await page.click("#ee-save");
  await page.waitForFunction(() => !document.documentElement.classList.contains("ee-editing"), null, { timeout: 15000 }).catch(() => {});
  await page.waitForTimeout(800);
  const saved = mock.file("journal/galands-journal/index.html") == null ? null : String(mock.file("journal/galands-journal/index.html"));
  check(T("save wrote the page"), saved && saved !== orig);
  if (saved) {
    const A = chapterFigs(orig, /<h1 id="iii-xxx-dream-iii"/), B = chapterFigs(saved, /<h1 id="iii-xxx-dream-iii"/);
    check(T("saved backgrounds = the new order without the removed one"), JSON.stringify(B.srcs) === JSON.stringify(th3), B.srcs.join(",") + " vs " + th3.join(","));
    check(T("everything outside the chapter is byte-identical"), orig.replace(A.seg, "") === saved.replace(B.seg, ""));
    const pa = A.seg.split("\n").filter((l) => /^<p/.test(l)), pb = B.seg.split("\n").filter((l) => /^<p/.test(l));
    check(T("paragraphs byte-identical apart from the edit, none lost or doubled"), pa.length === pb.length && pa.filter((l) => !/^<p>Stairs climbed/.test(l)).every((l) => pb.filter((x) => x === l).length === 1) && saved.split("Rise edit test.").length === 2);
    const removedFig = A.seg.split("\n").filter((l) => /^<figure/.test(l) && decodeURIComponent(l).indexOf(th2[2].replace(/\?.*$/, "")) >= 0);
    const badF = B.seg.split("\n").filter((l) => /^<figure/.test(l) && A.seg.indexOf(l) < 0);
    if (badF.length) { const want = A.seg.split("\n").filter((l) => /^<figure/.test(l)); console.log("  moved/changed:\n  " + badF.join("\n  ").slice(0, 1500) + "\n  orig:\n  " + want.join("\n  ").slice(0, 1500)); }
    check(T("figures keep their exact markup (srcset etc.), moved ones too"), !badF.length && removedFig.length === 1, badF.length + " changed");
    await ctx.route((u) => u.href.startsWith(BASE) && /^\/journal\/galands-journal\/(index\.html)?$/.test(u.pathname), (r) => r.fulfill({ status: 200, contentType: "text/html; charset=utf-8", body: saved }));
    await page.goto(BASE + "journal/galands-journal/?r=1", { waitUntil: "load" }); await page.waitForTimeout(800);
    s = await st(page);
    check(T("reloaded: opens on the new first background, nothing in the flow"), s.figsInFlow === 0 && th3[0] && s.art.indexOf(th3[0].replace(/\?.*$/, "")) >= 0, s.art);
  }
  check(T("no page errors"), errs.length === 0, errs.join(" | "));
  await ctx.close();
}
async function codex(browser) {
  const T = (s) => `[desktop] codex/lore: ${s}`;
  const mock = mkMock(); const ctx = await ctxFor(browser, VPS.desktop, mock);
  const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
  await page.goto(BASE + "codex/lore/", { waitUntil: "load" });
  await enter(page);
  const s = await st(page);
  check(T("Codex edit stays in the Rise view (jr11: no classic page, rail stays hidden, art button)"), s.editing && !s.classic && !s.rail && s.hero && s.apbtn, JSON.stringify({ c: s.classic, r: s.rail, h: s.hero, b: s.apbtn }));
  check(T("no page errors"), errs.length === 0, errs.join(" | "));
  await ctx.close();
}
(async () => {
  const srv = await serverForTests(); BASE = srv.base;
  const browser = await chromium.launch({ executablePath: process.env.CHROME || undefined, args: ["--no-sandbox"] });
  try {
    for (const vp of ["desktop", "phone"]) { try { await journal(browser, vp); } catch (e) { check(`[${vp}] journal stage ran`, false, e.stack.split("\n").slice(0, 3).join(" ")); } }
    try { await privateJournal(browser); } catch (e) { check("galand stage ran", false, e.stack.split("\n").slice(0, 3).join(" ")); }
    try { await codex(browser); } catch (e) { check("codex stage ran", false, e.stack.split("\n").slice(0, 3).join(" ")); }
  } finally { await browser.close(); srv.close(); }
  const fail = results.filter((r) => !r.ok); console.log(`\n${results.length - fail.length}/${results.length} passed`); process.exit(fail.length ? 1 : 0);
})();
