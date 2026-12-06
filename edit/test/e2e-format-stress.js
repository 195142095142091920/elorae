/* Toolbar stress test across every page type that loads the editor (desktop + phone).
   For each page: sample the distinct kinds of block (p / h1-h3 / li / dd / dt / figcaption / classed
   paragraphs ...), then run seeded random rounds of every toolbar action (Size, Font, Block, Bold,
   Italic, Alignment) over collapsed / partial / whole / two-paragraph selections, pressing the
   control with the real mouse first (focus moves to it). After every action it checks the effect
   really landed, text was not lost, no markers/<font>/nested size spans are left, no page errors.
   Also: rapid repeated picks, the same pick repeated, keyboard-driven selects, Ctrl+Z / Ctrl+Shift+Z
   chains, and Save persistence of what was applied.
   ROUNDS=n (default 12 actions per sampled block), SEED=n.
     PLAYWRIGHT=/path/to/playwright-core CHROME=/usr/bin/google-chrome node edit/test/e2e-format-stress.js */
"use strict";
const fs = require("fs");
const path = require("path");
const { chromium } = require(process.env.PLAYWRIGHT || "playwright-core");
const { MockGitHub } = require("./mock-github.js");
const { serverForTests, ROOT } = require("./server.js");

const REPO = "195142095142091920/elorae";
const PROFILES = { repo: REPO, profiles: { "devin-gh": { name: "Devin", person: "devin", role: "admin", title: "GM", permissions: ["**"], save: "direct" } } };
const results = [];
function check(name, ok, detail) { results.push({ name, ok: !!ok, detail }); if (!ok || process.env.VERBOSE) console.log((ok ? "PASS " : "FAIL ") + name + (detail ? "  — " + detail : "")); }
const VPS = { desktop: { width: 1366, height: 860 }, phone: { width: 390, height: 844 } };
const PAGES = [
  ["article", "articles/aghor/"], ["article (Codex layout)", "articles/vaerek/"], ["private article", "articles/nilarem-kavari/"],
  ["journal (long, flow)", "journal/"], ["journal chapter page", "journal/telorins-journal/"], ["ghostly-wanderer journal", "journal/ghostly-wanderer/my-tale/"],
  ["player page", "players/devin/"], ["atlas page", "atlas/hesk/"], ["codex page", "codex/magics/"], ["codex book", "codex/lore/"]
];
const ROUNDS = +process.env.ROUNDS || 12;
let BASE;
let seed = +process.env.SEED || 11;
const rnd = () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };
const pickOf = (a) => a[Math.floor(rnd() * a.length)];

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
  await page.waitForTimeout(300);
  return { ctx, page, mock, errs };
}

/* Browser-side helpers, installed once per page. */
const HELPERS = () => {
  const SEL = "p,li,h1,h2,h3,dd,dt,figcaption,blockquote";
  const INNER = "p,li,h1,h2,h3,dd,dt,figcaption,blockquote,ul,ol,dl,figure,table,section,div";
  window.__ft = {
    root: () => window.EloraeEditor.state.page.el,
    leaves() { return [...this.root().querySelectorAll(SEL)].filter((n) => !n.closest(".ee-locked,[contenteditable=false],.art-title,#ee-stylebar") && !n.querySelector(INNER) && n.textContent.trim().length >= 12); },
    norm() { return this.root().textContent.replace(/\s+/g, ""); },
    pt(el, n) { const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT); let t, last; while ((t = w.nextNode())) { last = t; if (n <= t.nodeValue.length) return [t, n]; n -= t.nodeValue.length; } return [last, last.nodeValue.length]; },
    // kind: collapsed | partial | whole | multi ; marks blocks data-ft / data-ft2
    select(idx, kind, f1, f2) {
      const L = this.leaves(); const A = L[idx % L.length]; if (!A) return null;
      document.querySelectorAll("[data-ft],[data-ft2]").forEach((n) => { n.removeAttribute("data-ft"); n.removeAttribute("data-ft2"); });
      A.scrollIntoView({ block: "center" });
      const len = A.textContent.length; const r = document.createRange();
      let B = null;
      if (kind === "multi") { const i = L.indexOf(A); B = L[i + 1] && L[i + 1].tagName === A.tagName ? L[i + 1] : null; if (!B) kind = "partial"; }
      if (kind === "collapsed") { const p = this.pt(A, Math.floor(len * f1)); r.setStart(p[0], p[1]); r.collapse(true); }
      else if (kind === "partial") { const a = Math.floor(len * Math.min(f1, f2) * 0.8), b = Math.max(a + 3, Math.floor(len * (0.2 + 0.8 * Math.max(f1, f2)))); const p = this.pt(A, a), q = this.pt(A, Math.min(len, b)); r.setStart(p[0], p[1]); r.setEnd(q[0], q[1]); }
      else if (kind === "whole") { r.selectNodeContents(A); }
      else { const p = this.pt(A, Math.floor(len * f1 * 0.9)), q = this.pt(B, Math.floor(B.textContent.length * (0.1 + 0.8 * f2))); r.setStart(p[0], p[1]); r.setEnd(q[0], q[1]); B.setAttribute("data-ft2", "1"); }
      A.setAttribute("data-ft", "1");
      this.root().focus({ preventScroll: true });
      const s = getSelection(); s.removeAllRanges(); s.addRange(r);
      return { kind, tag: A.tagName, cls: A.getAttribute("class") || "", txt: A.textContent.slice(0, 18), multi: !!B };
    },
    // font-size px of the elements holding the selection ends
    sizes() {
      const s = getSelection(); if (!s.rangeCount) return null; const r = s.getRangeAt(0);
      const el = (n, off, start) => { let x = n; if (x.nodeType === 1) { x = x.childNodes[start ? off : Math.max(0, off - 1)] || x; } while (x && x.nodeType === 1 && x.firstChild && !(x.childNodes.length === 0)) { x = start ? x.firstChild : x.lastChild; } return x && (x.nodeType === 1 ? x : x.parentElement); };
      const a = el(r.startContainer, r.startOffset, true), b = r.collapsed ? a : el(r.endContainer, r.endOffset, false);
      return [parseFloat(getComputedStyle(a).fontSize), parseFloat(getComputedStyle(b).fontSize)];
    },
    block() { return document.querySelector("[data-ft]"); },
    block2() { return document.querySelector("[data-ft2]"); },
    fs() { return parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--fs")) || 1; },
    junk() {
      const r = this.root(); const bad = [];
      const q = (sel) => [...r.querySelectorAll(sel)].filter((n) => !n.closest(".ee-locked,[contenteditable=false]"));
      const add = (name, sel) => { const n = q(sel)[0]; if (n) bad.push(name + " <" + n.outerHTML.slice(0, 80) + "> in " + ((n.closest("p,h1,h2,h3,li,dd,dt,figcaption") || n.parentElement).outerHTML.slice(0, 200))); };
      add("marker", "[data-ee-mark]"); add("font-tag", "font"); add("nested-size", "span[class*=ee-pt-] [class*=ee-pt-]"); add("empty-span", "span:empty"); add("inline-font-size", "[style*=font-size]");
      return bad;
    },
    state(cmd) { return document.queryCommandState(cmd); }
  };
};

async function press(page, id, vp) {
  // real press on the control: focus moves to it; a <select> opens its popup, which we close.
  const h = await page.$(id); if (!h) throw new Error("no control " + id);
  const bx = await h.boundingBox(); if (!bx) throw new Error("control not visible " + id);
  await page.mouse.move(bx.x + bx.width / 2, bx.y + bx.height / 2);
  await page.mouse.down(); await page.mouse.up();
}
async function chooseSelect(page, id, value) { await press(page, id); await page.keyboard.press("Escape"); await page.selectOption(id, value); await page.waitForTimeout(50); }
async function clickBtn(page, id) { await press(page, id); await page.waitForTimeout(50); }

const SIZES = ["10", "11", "12", "14", "16", "18", "20", "24"];
async function stressPage(browser, vpName, label, url) {
  const tag = `[${vpName}] ${label}`;
  const { ctx, page, mock, errs } = await open(browser, VPS[vpName], url);
  try {
    await page.evaluate(HELPERS);
    const kinds = await page.evaluate(() => {
      const seen = {}, out = []; const L = window.__ft.leaves();
      L.forEach((n, i) => { const k = n.tagName + "." + (n.getAttribute("class") || "") + (n.closest("dl") ? "@dl" : "") + (n.closest("figure") ? "@fig" : ""); if ((seen[k] = (seen[k] || 0) + 1) <= 1) out.push({ i, k }); });
      return { n: L.length, out: out.slice(0, 7) };
    });
    check(`${tag}: has editable blocks to test`, kinds.n > 0, `${kinds.n} blocks, kinds ${kinds.out.map((x) => x.k).join(" | ")}`);
    if (!kinds.n) return;
    const text0 = await page.evaluate(() => window.__ft.norm());
    const fails = []; let ran = 0; let junkSeen = false;
    for (const { i, k } of kinds.out) {
      for (let round = 0; round < ROUNDS; round++) {
        const kind = pickOf(["collapsed", "partial", "whole", "multi", "partial", "collapsed"]);
        const act = pickOf(["size", "size", "size", "block", "block", "font", "bold", "italic", "align"]);
        const sel = await page.evaluate(([i, kind, a, b]) => window.__ft.select(i, kind, a, b), [i, kind, rnd(), rnd()]);
        if (!sel) { fails.push([k, "no-selection"]); continue; }
        await page.waitForTimeout(40);
        const vis = await page.evaluate(() => { const b = document.getElementById("ee-stylebar"); return !!b && !b.hidden && b.getBoundingClientRect().height > 0; });
        if (!vis) { fails.push([k, sel.kind, act, "STYLE BAR NOT VISIBLE with a selection in the text"]); continue; }
        const blockCapable = /^(P|H[1-6]|DIV)$/.test(sel.tag);
        const before = await page.evaluate(() => ({ html: window.__ft.block().outerHTML.slice(0, 200), cap: (window.__ft.block() || {}).classList ? window.__ft.block().classList.contains("ee-caption") : null, b: window.__ft.state("bold"), i: window.__ft.state("italic") }));
        let want = null, id, val;
        if (act === "size") { val = pickOf(SIZES); id = "#ee-size"; want = "size"; }
        else if (act === "font") { val = pickOf(["serif", "sans"]); id = "#ee-font"; want = "font"; }
        else if (act === "block") { val = pickOf(["p", "h2", "h3", "cap"]); id = "#ee-block"; want = blockCapable ? "block" : "none"; }
        try {
          if (id) await chooseSelect(page, id, val);
          else if (act === "bold") await clickBtn(page, "#ee-bold");
          else if (act === "italic") await clickBtn(page, "#ee-italic");
          else { val = pickOf(["left", "center", "right"]); const phone = await page.evaluate(() => !document.getElementById("ee-al-left") || !document.getElementById("ee-al-left").getBoundingClientRect().width); if (phone) { for (let g = 0; g < 3; g++) { const cur = await page.evaluate(() => document.getElementById("ee-al-cycle").getAttribute("data-cur")); if (cur === val) break; await clickBtn(page, "#ee-al-cycle"); } } else await clickBtn(page, "#ee-al-" + val); }
        } catch (e) { fails.push([k, sel.kind, act, "control: " + e.message]); continue; }
        ran++;
        const res = await page.evaluate(([act, val, fsOK]) => {
          const T = window.__ft; const out = { junk: T.junk(), norm: T.norm(), sizes: T.sizes(), fs: T.fs(), b: T.block(), };
          const b = T.block(); out.tag = b && b.tagName; out.blockHtml = b && b.outerHTML.slice(0, 260); out.cls = b && (b.getAttribute("class") || ""); out.cap = b && b.classList.contains("ee-caption");
          out.tag2 = T.block2() && T.block2().tagName; out.bold = T.state("bold"); out.italic = T.state("italic");
          out.selLen = getSelection().toString().length; out.selTxt = getSelection().toString().slice(0, 20); out.ta = b && getComputedStyle(b).textAlign;
          out.bar = (() => { const e = document.getElementById("ee-stylebar"); return !!e && !e.hidden; })();
          return out;
        }, [act, val, 0]);
        let why = null;
        if (res.norm !== text0) why = "TEXT CHANGED";
        else if (res.junk.length && !junkSeen) { junkSeen = true; why = "junk " + res.junk[0] + " (after " + act + ":" + val + " on " + sel.kind + ")"; }
        else if (res.junk.length) why = null;
        else if (act === "size") { const want = Math.round(+val * 4 / 3 * res.fs * 10) / 10; if (!res.sizes || res.sizes.some((p) => Math.abs(p - want) > 0.35)) why = `SIZE ${val}pt not applied: got ${JSON.stringify(res.sizes)} want ${want} :: ${res.blockHtml}`; }
        else if (act === "block" && blockCapable) {
          if (val === "cap") { if (sel.multi) { const c2 = await page.evaluate(() => window.__ft.block2().classList.contains("ee-caption")); if (c2 !== res.cap) why = "caption not applied to both paragraphs"; } else if (res.cap === before.cap) why = "caption did not toggle"; }
          else if (res.tag !== val.toUpperCase()) why = `BLOCK ${val} not applied: ${res.tag}`;
          else if (sel.multi && res.tag2 !== val.toUpperCase()) why = `BLOCK ${val} not applied to 2nd paragraph: ${res.tag2}`;
        }
        else if (act === "font") { const ok = await page.evaluate((v) => { const s = getSelection(); const n = s.anchorNode; const e = n.nodeType === 1 ? n : n.parentElement; return /Helvetica|Arial/.test(getComputedStyle(e).fontFamily) === (v === "sans"); }, val); if (!ok) why = `FONT ${val} not applied`; }
        else if (act === "bold") { if (res.bold === before.b) why = "bold did not toggle (before " + before.b + ", sel '" + res.selTxt + "') BEFORE:: " + before.html + " AFTER:: " + res.blockHtml; }
        else if (act === "italic") { if (res.italic === before.i) why = "italic did not toggle (before " + before.i + ", sel '" + res.selTxt + "') BEFORE:: " + before.html + " AFTER:: " + res.blockHtml; }
        else if (act === "align") { const m = { left: /left|start/, center: /center/, right: /right|end/ }[val]; if (!m.test(res.ta || "")) why = `ALIGN ${val} not applied: ${res.ta} :: ${res.blockHtml}`; }
        if (why) fails.push([k, sel.kind + (sel.multi ? "+" : ""), act + ":" + val, why]);
      }
    }
    check(`${tag}: ${ran} random toolbar actions over ${kinds.out.length} block kinds all land`, fails.length === 0, fails.slice(0, 4).map((f) => f.join(" / ")).join("  ||  ") + (fails.length > 4 ? `  (+${fails.length - 4} more)` : ""));

    // Same pick repeated, and rapid picks, on one paragraph.
    const rep = await page.evaluate(() => { const L = window.__ft.leaves().filter((n) => /^(P|H[1-3])$/.test(n.tagName)); return L.length ? window.__ft.leaves().indexOf(L[0]) : -1; });
    if (rep >= 0) {
      await page.evaluate((i) => window.__ft.select(i, "collapsed", 0.3, 0.5), rep);
      await chooseSelect(page, "#ee-size", "18"); const a1 = await page.evaluate(() => window.__ft.sizes());
      await chooseSelect(page, "#ee-size", "18"); const a2 = await page.evaluate(() => [window.__ft.sizes(), window.__ft.block().getAttribute("class"), window.__ft.block().innerHTML.length]);
      check(`${tag}: picking the same size twice leaves it applied (not toggled/stacked)`, JSON.stringify(a1) === JSON.stringify(a2[0]) && (a2[1].match(/ee-pt-/g) || []).length === 1, JSON.stringify(a2));
      await chooseSelect(page, "#ee-block", "h2"); await chooseSelect(page, "#ee-block", "h2");
      const b2 = await page.evaluate(() => window.__ft.block() && window.__ft.block().tagName);
      check(`${tag}: picking the same block format twice leaves it applied`, b2 === "H2", b2);
      await chooseSelect(page, "#ee-block", "p");
      // rapid picks: change events fired back-to-back, no waits
      await page.evaluate((i) => window.__ft.select(i, "collapsed", 0.3, 0.5), rep);
      const rapid = await page.evaluate(async () => {
        const z = document.getElementById("ee-size"), b = document.getElementById("ee-block"); const seq = ["10", "24", "12", "20", "11", "18", "14", "16", "24", "10"];
        for (const v of seq) { z.value = v; z.dispatchEvent(new Event("change", { bubbles: true })); }
        for (const v of ["h2", "p", "h3", "h2", "p", "h3", "p"]) { b.value = v; b.dispatchEvent(new Event("change", { bubbles: true })); }
        return { sizes: window.__ft.sizes(), fs: window.__ft.fs(), tag: window.__ft.block().tagName, cls: window.__ft.block().getAttribute("class") || "", junk: window.__ft.junk(), norm: window.__ft.norm() };
      });
      check(`${tag}: 17 back-to-back picks (sizes then blocks) end exactly on the last pick`, rapid.tag === "P" && rapid.norm === text0 && rapid.junk.length === 0, JSON.stringify(rapid).slice(0, 200));
      // keyboard: focus the select (as Tab would), arrow to an option
      await page.evaluate((i) => window.__ft.select(i, "collapsed", 0.4, 0.5), rep);
      await page.evaluate(() => document.getElementById("ee-size").focus());
      await page.keyboard.press("End"); await page.waitForTimeout(120);
      const kb = await page.evaluate(() => ({ sizes: window.__ft.sizes(), fs: window.__ft.fs(), cls: window.__ft.block().getAttribute("class") || "", ae: document.activeElement.id || document.activeElement.tagName }));
      check(`${tag}: keyboard (focus the Size select, press End) applies 24pt`, kb.sizes && Math.abs(kb.sizes[0] - 32 * kb.fs) < 0.4, JSON.stringify(kb));
      await page.keyboard.type("x"); await page.waitForTimeout(60);
      const typed = await page.evaluate(() => window.__ft.block().textContent.includes("x"));
      check(`${tag}: after a toolbar pick the caret is back in the text (typing lands there)`, typed);
      await page.keyboard.press("Backspace");
    }

    // Undo / redo chain over our own style changes (Size, Font, Block, Alignment): all the way back, then forward.
    const strip = (h) => h.replace(/\s+/g, " ").replace(/ data-ft2?="1"/g, "");
    const snap = () => page.evaluate(() => window.__ft.root().innerHTML).then(strip);
    const uidx = rep >= 0 ? rep : 0;
    await page.evaluate((i) => window.__ft.select(i, "collapsed", 0.5, 0.5), uidx);
    const steps = [["#ee-size", "20"], ["#ee-block", "h3"], ["#ee-size", "12"], ["#ee-block", "p"], ["#ee-font", "serif"], ["#ee-size", "default"], ["#ee-block", "h2"], ["#ee-size", "18"]];
    const states = [await snap()];
    for (const [id, v] of steps) { await chooseSelect(page, id, v); const h = await snap(); if (h !== states[states.length - 1]) states.push(h); }
    const n = states.length - 1;
    let undoBad = null;
    for (let i = n - 1; i >= 0; i--) { await page.keyboard.press("Control+z"); await page.waitForTimeout(40); if ((await snap()) !== states[i]) { undoBad = "undo step " + (n - i) + " of " + n; break; } }
    check(`${tag}: Ctrl+Z walks back through ${n} style changes, each exactly to the previous state`, !undoBad, undoBad || "");
    let redoBad = null;
    if (!undoBad) for (let i = 1; i <= n; i++) { await page.keyboard.press("Control+Shift+z"); await page.waitForTimeout(40); if ((await snap()) !== states[i]) { redoBad = "redo step " + i + " of " + n; break; } }
    check(`${tag}: Ctrl+Shift+Z walks forward again, each exactly`, !undoBad && !redoBad, redoBad || (undoBad ? "skipped" : ""));
    await page.keyboard.press("Control+z"); // leave something to save below

    // Selection lost when the control takes focus (touch browsers clear it): press the control, then the page
    // selection vanishes, then the pick arrives. It must land on the text that was selected.
    if (rep >= 0) {
      for (const [id, val, what] of [["#ee-size", "20", "size"], ["#ee-block", "h2", "block"], ["#ee-font", "serif", "font"]]) {
        await page.evaluate((i) => window.__ft.select(i, "partial", 0.2, 0.6), rep);
        await page.waitForTimeout(80);
        await press(page, id); await page.keyboard.press("Escape");
        await page.evaluate(() => { getSelection().removeAllRanges(); if (document.activeElement && document.activeElement.blur) document.activeElement.blur(); });
        await page.selectOption(id, val); await page.waitForTimeout(80);
        const r = await page.evaluate((what) => { const b = window.__ft.block(); if (!b) return { gone: true }; return { tag: b.tagName, html: b.innerHTML.slice(0, 120), fs: window.__ft.fs(), px: parseFloat(getComputedStyle(b.querySelector("span[class*=ee-pt-]") || b).fontSize), serif: !!b.querySelector(".ee-serif") || b.classList.contains("ee-serif") }; }, what);
        const okk = what === "size" ? r.px && Math.abs(r.px - 20 * 4 / 3 * r.fs) < 0.4 : what === "block" ? r.tag === "H2" : r.serif;
        check(`${tag}: ${what} pick still lands after the page selection was cleared by the control press`, okk, JSON.stringify(r));
        await chooseSelect(page, "#ee-block", "p"); await chooseSelect(page, "#ee-size", "default");
      }
    }
    // Bold + our own style change + Ctrl+Z: each Ctrl+Z undoes exactly one thing, in order.
    if (rep >= 0) {
      await page.evaluate((i) => window.__ft.select(i, "partial", 0.2, 0.6), rep);
      const h0 = await snap();
      await clickBtn(page, "#ee-bold"); const h1 = await snap();
      await chooseSelect(page, "#ee-size", "18"); const h2 = await snap();
      await page.keyboard.press("Control+z"); await page.waitForTimeout(60); const u1 = await snap();
      await page.keyboard.press("Control+z"); await page.waitForTimeout(60); const u2 = await snap();
      check(`${tag}: Bold then Size then Ctrl+Z, Ctrl+Z walks back one step each`, h1 !== h0 && h2 !== h1 && u1 === h1 && u2 === h0, `bold ${h1 !== h0} size ${h2 !== h1} undo1 ${u1 === h1} undo2 ${u2 === h0}`);
    }

    check(`${tag}: no page errors`, errs.length === 0, errs.slice(0, 2).join(" | "));
  } finally { await ctx.close(); }
}

// Save persistence on a few page types: what was applied is what the saved file holds.
async function persistPage(browser, vpName, label, url, file) {
  const tag = `[${vpName}] ${label}`;
  const { ctx, page, mock, errs } = await open(browser, VPS[vpName], url);
  try {
    await page.evaluate(HELPERS);
    const L = await page.evaluate(() => window.__ft.leaves().filter((n) => n.tagName === "P").length);
    if (L < 3) { check(`${tag}: persist (skipped: fewer than 3 paragraphs)`, true); return; }
    const idxs = await page.evaluate(() => { const l = window.__ft.leaves(); return l.map((n, i) => (n.tagName === "P" && !n.closest("dl,figure") ? i : -1)).filter((i) => i >= 0).slice(0, 3); });
    await page.evaluate((i) => window.__ft.select(i, "collapsed", 0.5, 0.5), idxs[0]); await chooseSelect(page, "#ee-size", "18");
    const m1 = await page.evaluate(() => window.__ft.block().textContent.slice(0, 30));
    await page.evaluate((i) => window.__ft.select(i, "partial", 0.2, 0.7), idxs[1]); await chooseSelect(page, "#ee-size", "10"); await chooseSelect(page, "#ee-font", "sans");
    const m2 = await page.evaluate(() => window.__ft.block().textContent.slice(0, 30));
    await page.evaluate((i) => window.__ft.select(i, "collapsed", 0.5, 0.5), idxs[2]); await chooseSelect(page, "#ee-block", "h3");
    const m3 = await page.evaluate(() => window.__ft.block().textContent.slice(0, 30));
    await page.click("#ee-save");
    await page.waitForFunction(() => /Saved/i.test((document.getElementById("ee-bar") || {}).textContent || "") || !!document.querySelector(".ee-toast"), null, { timeout: 15000 }).catch(() => {});
    await page.waitForTimeout(1500);
    const f = file || url.replace(/\/$/, "") + "/index.html";
    const saved = String(mock.file(f));
    const esc = (s) => s.slice(0, 18).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const c1 = new RegExp('<p class="[^"]*ee-pt-18[^"]*">' + esc(m1)).test(saved);
    const c2 = /<span class="[^"]*ee-pt-10[^"]*">/.test(saved) && /ee-sans/.test(saved);
    const c3 = new RegExp("<h3[^>]*>" + esc(m3)).test(saved);
    check(`${tag}: Save keeps whole-paragraph size, partial size+font and subheading`, c1 && c2 && c3 && !/data-ee-|data-ft|contenteditable|ee-editable/.test(saved), `size ${c1} span ${c2} h3 ${c3}`);
    check(`${tag}: persist: no page errors`, errs.length === 0, errs.slice(0, 2).join(" | "));
  } finally { await ctx.close(); }
}

(async () => {
  const srv = await serverForTests(); BASE = srv.base;
  const browser = await chromium.launch({ executablePath: process.env.CHROME || undefined, args: ["--no-sandbox"] });
  const only = process.env.ONLY || "";
  try {
    for (const vp of ["desktop", "phone"]) {
      for (const [label, url] of PAGES) {
        if (only && !(label + url).includes(only)) continue;
        try { await stressPage(browser, vp, label, url); } catch (e) { check(`[${vp}] ${label}: stress ran without exceptions`, false, e.stack.split("\n").slice(0, 3).join(" ")); }
      }
      for (const [label, url, file] of [["article", "articles/aghor/"], ["journal (long, flow)", "journal/", "journal/index.html"], ["player page", "players/devin/"], ["codex book", "codex/lore/"], ["atlas page", "atlas/hesk/"]]) {
        if (only && !(label + url).includes(only)) continue;
        try { await persistPage(browser, vp, label, url, file); } catch (e) { check(`[${vp}] ${label}: persist ran without exceptions`, false, e.stack.split("\n").slice(0, 3).join(" ")); }
      }
    }
  } finally { await browser.close(); srv.close(); }
  const fail = results.filter((r) => !r.ok);
  console.log(`\n${results.length - fail.length}/${results.length} passed`);
  process.exit(fail.length ? 1 : 0);
})();
