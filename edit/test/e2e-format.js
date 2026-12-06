/* Toolbar formatting E2E: Block (Paragraph / Heading / Subheading) and Size must apply every
   time and survive Save. Regression for the "flaky editor" report:
   - Block format used execCommand("formatBlock"), which converts only the caret's LINE: in a
     paragraph with <br> line breaks (most journal paragraphs) the first line became the
     heading and the rest stayed behind as loose text (then <br><br> was squashed on save);
   - the style bar was rebuilt by every editBar() call, dropping an open dropdown.
   The selects are focused with a real mouse press first (as a person does), then changed.
   Run from the repo root (own server, fresh port):
     PLAYWRIGHT=/path/to/playwright-core CHROME=/usr/bin/google-chrome node edit/test/e2e-format.js */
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
const VPS = { desktop: { width: 1366, height: 860 }, phone: { width: 390, height: 844 } };
let BASE;

async function open(browser, vp, url) {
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
  const errs = []; page.on("pageerror", (e) => errs.push(e.message));
  page.on("dialog", (d) => d.dismiss().catch(() => {}));
  await page.goto(BASE + url, { waitUntil: "load" });
  await page.waitForFunction(() => window.EloraeEditor && window.EloraeEditor.state && window.EloraeEditor.state.profile, null, { timeout: 15000 });
  await page.evaluate(() => window.EloraeEditor.tryEnterEdit());
  await page.waitForSelector("#ee-save", { timeout: 15000 });
  await page.waitForTimeout(250);
  return { ctx, page, mock, errs };
}
// Caret (or range) inside the first block matching `sel` that contains `needle`; returns a tag for later lookups.
async function caretAt(page, sel, needle, startOff, endOff) {
  return page.evaluate(([sel, needle, a, b]) => {
    const el = [...document.querySelectorAll(sel)].find((n) => n.textContent.includes(needle) && !n.closest(".ee-locked"));
    if (!el) return null;
    el.scrollIntoView({ block: "center" });
    const pt = (n) => { const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT); let t; while ((t = w.nextNode())) { if (n <= t.nodeValue.length) return [t, n]; n -= t.nodeValue.length; } return [t, t.nodeValue.length]; };
    const r = document.createRange(); const p1 = pt(a); r.setStart(p1[0], p1[1]);
    if (b == null) r.collapse(true); else { const p2 = pt(b); r.setEnd(p2[0], p2[1]); }
    window.EloraeEditor.state.page.el.focus({ preventScroll: true });
    const s = getSelection(); s.removeAllRanges(); s.addRange(r);
    document.querySelectorAll("[data-ft]").forEach((n) => n.removeAttribute("data-ft"));
    el.setAttribute("data-ft", "1");
    return el.tagName;
  }, [sel, needle, startOff, endOff == null ? null : endOff]);
}
// Press the select with the real mouse (focus moves to it, the dropdown opens), close it, then choose the value.
async function pick(page, id, value) {
  const bx = await (await page.$(id)).boundingBox();
  await page.mouse.click(bx.x + 10, bx.y + bx.height / 2);
  await page.keyboard.press("Escape");
  await page.selectOption(id, value);
  await page.waitForTimeout(120);
}
const cur = (page) => page.evaluate(() => {
  const n = getSelection().anchorNode; const b = n && (n.nodeType === 1 ? n : n.parentElement).closest("p,h1,h2,h3");
  return b ? { tag: b.tagName, cls: b.getAttribute("class") || "", html: b.innerHTML, next: (() => { let x = b.nextSibling; while (x && x.nodeType === 3 && !x.nodeValue.trim()) x = x.nextSibling; return x ? (x.nodeType === 3 ? "#text" : x.tagName) : null; })() } : null;
});

async function brPara(page) {
  return page.evaluate(() => {
    const p = [...document.querySelectorAll("main.read > p")].find((n) => /<br>\s*<br>/.test(n.innerHTML) && n.textContent.length > 80);
    return p ? { head: p.textContent.slice(0, 24), html: p.innerHTML, text: p.textContent } : null;
  });
}

async function blockTests(browser, vpName) {
  const { ctx, page, errs } = await open(browser, VPS[vpName], "journal/");
  const bp = await brPara(page);
  check(`[${vpName}] fixture: a journal paragraph with a <br><br> line break exists`, !!bp, bp && bp.head);
  const mainText0 = await page.evaluate(() => document.querySelector("main.read").textContent.replace(/\s+/g, " "));
  // Caret in the FIRST line, Block -> Subheading: the whole paragraph (both lines) becomes the h3.
  await caretAt(page, "main.read > p", bp.head, 4);
  await pick(page, "#ee-block", "h3");
  let c = await cur(page);
  check(`[${vpName}] Block→Subheading with the caret in line 1 converts the WHOLE paragraph (both lines inside the h3)`, c && c.tag === "H3" && c.html === bp.html, c && `${c.tag} next=${c.next} html=${c.html.slice(-60)}`);
  check(`[${vpName}] …no loose <br>/text is left behind next to it`, c && c.next !== "BR" && c.next !== "#text", c && c.next);
  const mainText1 = await page.evaluate(() => document.querySelector("main.read").textContent.replace(/\s+/g, " "));
  check(`[${vpName}] …no text lost or duplicated`, mainText1 === mainText0);
  // Ctrl+Z / Ctrl+Shift+Z for the block change.
  await page.keyboard.press("Control+z"); await page.waitForTimeout(100);
  c = await cur(page);
  check(`[${vpName}] Ctrl+Z puts the paragraph back (same <p>, same html)`, c && c.tag === "P" && c.html === bp.html, c && c.tag);
  await page.keyboard.press("Control+Shift+z"); await page.waitForTimeout(100);
  c = await cur(page);
  check(`[${vpName}] Ctrl+Shift+Z redoes it`, c && c.tag === "H3" && c.html === bp.html, c && c.tag);
  // Same option again, then Heading, then Paragraph; the caret now in the LAST line.
  await pick(page, "#ee-block", "h3");
  c = await cur(page);
  check(`[${vpName}] choosing the same Block option again is harmless`, c && c.tag === "H3" && c.html === bp.html);
  await pick(page, "#ee-block", "h2");
  c = await cur(page);
  check(`[${vpName}] Block→Heading on a subheading: h2, both lines kept, no class`, c && c.tag === "H2" && c.html === bp.html && !c.cls, c && c.tag + " " + c.cls);
  await pick(page, "#ee-block", "p");
  c = await cur(page);
  check(`[${vpName}] Block→Paragraph: back to a plain p with both lines`, c && c.tag === "P" && c.html === bp.html, c && c.tag);
  // Caret placed in the LAST line (after the <br><br>).
  await page.evaluate(() => { const p = [...document.querySelectorAll("main.read > p")].find((n) => /<br>\s*<br>/.test(n.innerHTML) && n.textContent.length > 80); const w = document.createTreeWalker(p, NodeFilter.SHOW_TEXT); let t, last; while ((t = w.nextNode())) last = t; const r = document.createRange(); r.setStart(last, 3); r.collapse(true); window.EloraeEditor.state.page.el.focus(); const s = getSelection(); s.removeAllRanges(); s.addRange(r); });
  await pick(page, "#ee-block", "h2");
  c = await cur(page);
  check(`[${vpName}] Block→Heading with the caret in the last line converts the whole paragraph too`, c && c.tag === "H2" && c.html === bp.html, c && c.tag);
  await pick(page, "#ee-block", "p");
  // A selection across two paragraphs converts both.
  const two = await page.evaluate(() => {
    const ps = [...document.querySelectorAll("main.read > p")].filter((n) => n.textContent.length > 60 && !/<br>/.test(n.innerHTML));
    const a = ps[0], b = ps[0].nextElementSibling && ps[0].nextElementSibling.tagName === "P" ? ps[0].nextElementSibling : null;
    if (!b) return null;
    a.setAttribute("data-ft", "a"); b.setAttribute("data-ft", "b");
    const ta = a.firstChild, tb = b.firstChild; const r = document.createRange(); r.setStart(ta, 3); r.setEnd(tb, 5);
    a.scrollIntoView({ block: "center" }); window.EloraeEditor.state.page.el.focus(); const s = getSelection(); s.removeAllRanges(); s.addRange(r);
    return [a.textContent.length, b.textContent.length];
  });
  await pick(page, "#ee-block", "h3");
  const both = await page.evaluate(() => { const a = document.querySelector("[data-ft=a]"), b = document.querySelector("[data-ft=b]"); return { a: a && a.tagName, b: b && b.tagName, sel: getSelection().toString().length }; });
  check(`[${vpName}] two-paragraph selection: both become subheadings, selection kept`, two && both.a === "H3" && both.b === "H3" && both.sel > 10, JSON.stringify(both));
  check(`[${vpName}] no page errors`, errs.length === 0, errs.join(" | "));
  await page.screenshot({ path: path.join(process.env.SHOTS || "/tmp/ee-format", `block-${vpName}.png`) });
  await ctx.close();
}

async function saveTests(browser, vpName) {
  const { ctx, page, mock, errs } = await open(browser, VPS[vpName], "journal/");
  const orig = fs.readFileSync(path.join(ROOT, "journal/index.html"), "utf8");
  const bp = await brPara(page);
  // 1) multi-line paragraph -> subheading; 2) whole-paragraph size; 3) partial size + font; 4) caption.
  await caretAt(page, "main.read > p", bp.head, 4);
  await pick(page, "#ee-block", "h3");
  const sz = await page.evaluate(() => { const p = [...document.querySelectorAll("main.read > p")].filter((n) => n.textContent.length > 120 && !n.closest(".ee-locked")); return { whole: p[0].textContent.slice(0, 30), part: p[1].textContent.slice(0, 30) }; });
  await caretAt(page, "main.read > p", sz.whole, 6);
  await pick(page, "#ee-size", "18");
  await caretAt(page, "main.read > p", sz.part, 10, 30);
  await pick(page, "#ee-size", "10");
  await caretAt(page, "main.read > p", sz.part, 12, 20);
  await pick(page, "#ee-font", "serif");
  await page.click("#ee-save");
  await page.waitForFunction(() => /Saved/i.test((document.getElementById("ee-bar") || {}).textContent || "") || !!document.querySelector(".ee-toast, #ee-toast"), null, { timeout: 15000 }).catch(() => {});
  await page.waitForTimeout(1500);
  const saved = String(mock.file("journal/index.html"));
  const savedMirror = mock.file("journal.html") == null ? null : String(mock.file("journal.html"));
  const i = saved.indexOf(bp.head);
  const seg = saved.slice(Math.max(0, i - 40), i + bp.html.length + 12);
  check(`[${vpName}] saved: the multi-line paragraph is ONE <h3> holding both lines, <br><br> intact`, saved.includes("<h3>" + bp.html + "</h3>"), seg.slice(0, 40) + " … " + seg.slice(-60));
  check(`[${vpName}] saved: whole-paragraph size is on the <p> (class ee-pt-18)`, new RegExp('<p class="ee-pt-18">' + sz.whole.slice(0, 20).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).test(saved));
  if (process.env.DBG) console.log(JSON.stringify(sz), saved.slice(saved.indexOf(sz.part.slice(0, 10)) - 20, saved.indexOf(sz.part.slice(0, 10)) + 200));
  check(`[${vpName}] saved: partial size and font are spans (ee-pt-10, ee-serif)`, /<span class="ee-pt-10">/.test(saved) && /<span class="ee-serif">/.test(saved));
  check(`[${vpName}] saved: no editor artifacts`, !/contenteditable|ee-editable|ee-page|data-ee-|data-ft/.test(saved));
  check(`[${vpName}] saved: the .html copy is identical`, savedMirror === saved);
  const diffN = saved.split("\n").filter((l, k) => l !== orig.split("\n")[k]).length;
  check(`[${vpName}] saved: only the edited lines changed`, diffN >= 3 && diffN <= 6, `${diffN} lines`);
  check(`[${vpName}] no page errors`, errs.length === 0, errs.join(" | "));
  await ctx.close();
}

async function barTests(browser, vpName) {
  const { ctx, page, errs } = await open(browser, VPS[vpName], "articles/aghor/");
  await page.evaluate(() => { window.__sel = document.getElementById("ee-size"); });
  // Re-render the edit bar the way a save / art toggle does: the style bar's selects must stay the same elements.
  const had = await page.evaluate(() => !!document.getElementById("ee-arts-btn"));
  if (had) { await page.click("#ee-arts-btn"); await page.waitForTimeout(200); await page.click("#ee-arts-btn"); await page.waitForTimeout(200); }
  const same = await page.evaluate(() => document.getElementById("ee-size") === window.__sel);
  check(`[${vpName}] edit-bar refresh does not rebuild the style bar (an open dropdown keeps working)`, had && same, `arts button ${had}`);
  // A success toast (e.g. "Image inserted") sits right over the style bar for ~3.5s: a press meant for a bar control must still reach it.
  {
    const toast = await page.evaluate(() => { window.EloraeToast("Image inserted"); const t = document.getElementById("ee-toast"), z = document.getElementById("ee-size").getBoundingClientRect(), b = t.getBoundingClientRect(); return { overlaps: !(b.right < z.left || b.left > z.right || b.bottom < z.top || b.top > z.bottom), pe: getComputedStyle(t).pointerEvents }; });
    await caretAt(page, "#lore p", "Rogue Ancient", 8);
    await pick(page, "#ee-size", "24");
    const got = await page.evaluate(() => { const p = document.querySelector("[data-ft]"); return p && p.className; });
    check(`[${vpName}] a Size pick made while a success toast covers the bar still lands (toast never takes the click)`, /ee-pt-24/.test(got || "") && toast.pe === "none" && toast.overlaps, JSON.stringify({ toast, got }));
    await pick(page, "#ee-size", "default");
  }
  // Size then Heading then Size on the article paragraph (class kept on the right element).
  await caretAt(page, "#lore p", "Rogue Ancient", 5);
  await pick(page, "#ee-block", "h2");
  await pick(page, "#ee-size", "18");
  let c = await cur(page);
  check(`[${vpName}] Heading then Size 18: the h2 takes the size`, c && c.tag === "H2" && /ee-pt-18/.test(c.cls), c && c.tag + " " + c.cls);
  await pick(page, "#ee-block", "p");
  c = await cur(page);
  check(`[${vpName}] Paragraph again: p.art-life body class restored`, c && c.tag === "P" && /\bart-life\b/.test(c.cls), c && c.tag + " " + c.cls);
  check(`[${vpName}] no page errors`, errs.length === 0, errs.join(" | "));
  await ctx.close();
}

async function gwTests(browser, vpName) {
  // Ghostly Wanderer / private journals style their chapter h1 with a higher-specificity rule (ghostly.css
  // body.gw-page main.read > h1[id]): Size and Alignment classes used to lose to it.
  const { ctx, page, errs } = await open(browser, VPS[vpName], "journal/telorins-journal/");
  await caretAt(page, "main.read > h1", "Chapter", 5);
  await pick(page, "#ee-size", "20");
  const r = await page.evaluate(() => { const h = document.querySelector("main.read > h1"), cs = getComputedStyle(h), fs = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--fs")) || 1; return { cls: h.className, px: parseFloat(cs.fontSize), want: 20 * 4 / 3 * fs }; });
  check(`[${vpName}] chapter h1 on a ghostly-wanderer style page: Size 20 really changes the heading`, Math.abs(r.px - r.want) < 0.4, JSON.stringify(r));
  const bx = await (await page.$(vpName === "phone" ? "#ee-al-cycle" : "#ee-al-left")).boundingBox();
  await page.mouse.click(bx.x + bx.width / 2, bx.y + bx.height / 2); await page.waitForTimeout(80);
  const a = await page.evaluate(() => { const h = document.querySelector("main.read > h1"); return { cls: h.className, ta: getComputedStyle(h).textAlign }; });
  check(`[${vpName}] …and Alignment changes it too (class ${a.cls})`, /left|start|center|right/.test(a.ta) && (/ee-al-center/.test(a.cls) ? a.ta === "center" : /ee-al-left/.test(a.cls) ? a.ta === "left" : true), JSON.stringify(a));
  check(`[${vpName}] no page errors`, errs.length === 0, errs.join(" | "));
  await ctx.close();
}

async function emptyTests(browser, vpName) {
  // A brand-new article: one EMPTY body paragraph. The toolbar must work there before any text exists.
  const { ctx, page, errs } = await open(browser, VPS[vpName], "articles/cressana/");
  await page.evaluate(() => { const p = document.querySelector("#lore p"); p.scrollIntoView({ block: "center" }); const r = document.createRange(); r.setStart(p, 0); r.collapse(true); window.EloraeEditor.state.page.el.focus(); const s = getSelection(); s.removeAllRanges(); s.addRange(r); });
  await pick(page, "#ee-block", "h2");
  await page.keyboard.type("Hello");
  let h = await page.evaluate(() => document.querySelector("#lore").innerHTML);
  check(`[${vpName}] empty paragraph → Heading, then typing lands in the h2`, /<h2>Hello<\/h2>/.test(h), h);
  await pick(page, "#ee-block", "p"); await pick(page, "#ee-size", "18");
  await page.keyboard.type(" there");
  h = await page.evaluate(() => document.querySelector("#lore").innerHTML);
  check(`[${vpName}] …back to Paragraph + Size 18, typing continues in the same paragraph`, /<p class="art-life ee-pt-18">Hello there<\/p>/.test(h), h);
  check(`[${vpName}] no page errors`, errs.length === 0, errs.join(" | "));
  await ctx.close();
}

(async () => {
  fs.mkdirSync(process.env.SHOTS || "/tmp/ee-format", { recursive: true });
  const srv = await serverForTests(); BASE = srv.base;
  const browser = await chromium.launch({ executablePath: process.env.CHROME || undefined, args: ["--no-sandbox"] });
  try {
    for (const vp of ["desktop", "phone"]) for (const [n, fn] of [["block", blockTests], ["save", saveTests], ["bar", barTests], ["gw", gwTests], ["empty", emptyTests]]) {
      try { await fn(browser, vp); } catch (e) { check(`[${vp}] ${n} stage ran without exceptions`, false, e.stack.split("\n").slice(0, 3).join(" ")); }
    }
  } finally { await browser.close(); srv.close(); }
  const fail = results.filter((r) => !r.ok);
  console.log(`\n${results.length - fail.length}/${results.length} passed`);
  process.exit(fail.length ? 1 : 0);
})();
