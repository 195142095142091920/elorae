/* Journal "Rise" (journal-rise.js jr1) E2E: one chapter at a time over its art; dropdown, arrows,
   #chapter links and the per-chapter pages; private journals in the dropdown; and the editor:
   edit mode shows the classic Journal, a paragraph edit + an inserted picture save cleanly
   (no Rise scaffolding in the source), and Rise comes back after the save.
   PLAYWRIGHT=<path> CHROME=<chrome> node edit/test/e2e-rise.js */
"use strict";
const fs = require("fs");
const { chromium } = require(process.env.PLAYWRIGHT || "playwright-core");
const { MockGitHub } = require("./mock-github.js");
const { serverForTests, ROOT } = require("./server.js");
const REPO = "195142095142091920/elorae";
const PROFILES = { repo: REPO, profiles: { "devin-gh": { name: "Devin", person: "devin", role: "admin", title: "GM", permissions: ["**"], save: "direct" } } };
const results = [];
function check(name, ok, detail) { results.push({ name, ok: !!ok, detail }); console.log((ok ? "PASS " : "FAIL ") + name + (detail ? "  — " + detail : "")); }
const VPS = { desktop: { width: 1440, height: 900 }, phone: { width: 390, height: 844 } };
let BASE;
async function ctxFor(browser, vp, who, mock, rm) {
  const ctx = await browser.newContext({ viewport: vp, deviceScaleFactor: 1, reducedMotion: rm || "no-preference", isMobile: vp.width < 500, hasTouch: vp.width < 500 });
  if (mock) {
    await ctx.route("https://api.github.com/**", (r) => mock.handle(r));
    await ctx.route((u) => u.href.startsWith(BASE) && /\/edit\/(visibility\.json|secrets\/[^/?]+\.json)$/.test(u.pathname), (r) => {
      const t = mock.file(new URL(r.request().url()).pathname.replace(/^\//, ""));
      return t == null ? r.fulfill({ status: 404, body: "" }) : r.fulfill({ status: 200, contentType: "application/json", body: t });
    });
  }
  await ctx.route((u) => !u.href.startsWith(BASE) && !u.href.startsWith("data:") && !u.href.startsWith("https://api.github.com"), (r) => r.abort());
  if (who === "devin") {
    const sess = JSON.stringify({ token: "ghp_test_devin", login: "devin-gh", person: "devin", role: "admin", remember: true });
    await ctx.addInitScript(`try{localStorage.setItem("elorae-edit-session",${JSON.stringify(sess)});localStorage.setItem("elorae-login","devin");document.cookie="elorae-login=devin;path=/";}catch(e){}`);
  } else if (who) await ctx.addInitScript(`try{localStorage.setItem("elorae-login","${who}");document.cookie="elorae-login=${who};path=/";}catch(e){}`);
  else await ctx.addInitScript(`try{localStorage.setItem("elorae-guest","1")}catch(e){}`);
  return ctx;
}
const state = (page) => page.evaluate(() => {
  const shown = [...document.querySelectorAll("main.read > h1, main.read > h2")].filter((h) => getComputedStyle(h).display !== "none").map((h) => h.textContent.trim());
  const t = document.querySelector(".jr-title");
  return { jr: document.documentElement.classList.contains("jr"), editing: document.documentElement.classList.contains("ee-editing"), shown, title: t && t.textContent, hash: location.hash, y: Math.round(scrollY),
    heroVisible: !!(document.querySelector(".jr-hero") && getComputedStyle(document.querySelector(".jr-hero")).display !== "none"),
    railVisible: !!(document.querySelector("aside.toc") && getComputedStyle(document.querySelector("aside.toc")).display !== "none"),
    art: (document.querySelector(".jr-art.on") || {}).src || "", sw: document.documentElement.scrollWidth };
});
async function viewer(browser, vpName) {
  const T = (s) => `[${vpName}] ${s}`;
  const ctx = await ctxFor(browser, VPS[vpName], null);
  const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
  await page.goto(BASE + "journal/", { waitUntil: "load" }); await page.waitForTimeout(600);
  let s = await state(page);
  check(T("Rise is on; opens on the newest chapter (XLIX) only"), s.jr && s.shown.length === 1 && /XLIX/.test(s.shown[0]) && s.title === "Nathalor in Darkness", JSON.stringify(s.shown));
  check(T("opening shows the session art (first picture) behind the title"), /nilarem-vomits-the-dark/.test(s.art), s.art);
  check(T("classic rail hidden, no sideways scroll"), !s.railVisible && s.sw <= VPS[vpName].width, "sw " + s.sw);
  const ui = await page.evaluate(() => [...document.querySelectorAll(".jr-ui")].every((n) => n.getAttribute("data-ee-ui") === "1" && !n.closest("main.read")));
  check(T("all Rise UI is outside main.read and data-ee-ui"), ui);
  const n = await page.evaluate(() => [...document.querySelectorAll(".jr-list a[data-jr]")].map((a) => a.textContent));
  check(T("dropdown lists every chapter newest first (22)"), n.length === 22 && /^III\. XLIX\b/.test(n[0]) && n[1] === "III. XLVIII" && n[21] === "III. XIX", n.slice(0, 3).join(","));
  await page.click(".jr-dd > summary"); await page.waitForTimeout(200);
  const more = await page.evaluate(() => { const m = document.querySelector(".jr-more"); return { hidden: m.hidden, vis: [...document.querySelectorAll(".jr-list a.jr-pj")].filter((a) => getComputedStyle(a).display !== "none").length }; });
  check(T("guest: no private journals in the dropdown"), more.hidden && more.vis === 0, JSON.stringify(more));
  await page.click('.jr-list a[data-jr="iii-xlvii"]'); await page.waitForTimeout(500);
  s = await state(page);
  check(T("picking III. XLVII shows that chapter at the top, #iii-xlvii in the URL"), s.shown.length === 1 && /XLVII$/.test(s.shown[0]) && s.hash === "#iii-xlvii" && s.y === 0 && /thalancord/.test(s.art), JSON.stringify(s));
  await page.click(".jr-nav .jr-next"); await page.waitForTimeout(400);
  s = await state(page);
  check(T("next arrow → III. XLVIII (an h2 chapter without an id)"), /XLVIII$/.test(s.shown[0]) && s.hash === "#iii-xlviii" && /nathalor/.test(s.art), JSON.stringify(s.shown) + " " + s.hash);
  await page.click(".jr-nav .jr-prev"); await page.click(".jr-nav .jr-prev"); await page.waitForTimeout(400);
  s = await state(page);
  check(T("prev arrow twice → III. XLVI"), /XLVI$/.test(s.shown[0]), JSON.stringify(s.shown));
  await page.goBack(); await page.waitForTimeout(400);
  s = await state(page);
  check(T("Back → III. XLVII"), /XLVII$/.test(s.shown[0]) && s.hash === "#iii-xlvii", JSON.stringify(s.shown));
  // slideshow: XLVII has two pictures; the background starts on the first and crossfades to the second after ~10s, then back
  s = await state(page);
  check(T("XLVII opens on its first art"), /thalancord\.webp/.test(s.art), s.art);
  const flow = await page.evaluate(() => {
    const kids = [...document.querySelectorAll("main.read > *")].filter((n) => getComputedStyle(n).display !== "none");
    const bad = kids.filter((n) => n.tagName === "FIGURE" || n.querySelector("img") || n.classList.contains("ee-caption"));
    const ps = kids.filter((n) => n.tagName === "P" && n.textContent.trim());
    const gaps = []; for (let i = 1; i < ps.length; i++) gaps.push(Math.round(ps[i].getBoundingClientRect().top - ps[i - 1].getBoundingClientRect().bottom));
    return { bad: bad.length, maxGap: Math.max.apply(null, gaps), n: ps.length };
  });
  check(T("no pictures or caption lines left in the text flow; paragraph gaps even"), flow.bad === 0 && flow.maxGap < 40, JSON.stringify(flow));
  await page.waitForTimeout(10600);
  s = await state(page);
  check(T("after 10s the background crossfades to the next art (throne)"), /throne-of-the-dragonlord/.test(s.art), s.art);
  const op = await page.evaluate(() => [...document.querySelectorAll(".jr-art")].filter((i) => i.classList.contains("on")).length);
  check(T("exactly one background layer on after the fade"), op === 1, "on " + op);
  await page.waitForTimeout(10300);
  s = await state(page);
  check(T("then cycles back to the first art"), /thalancord\.webp/.test(s.art), s.art);
  await page.evaluate(() => scrollTo(0, 600)); await page.waitForTimeout(10400);
  s = await state(page);
  check(T("keeps cycling while reading (scrolled into the text)"), /throne-of-the-dragonlord/.test(s.art), s.art + " y" + s.y);
  const cp = await page.evaluate(() => ({ t: document.querySelector(".jr-cap").textContent, o: getComputedStyle(document.querySelector(".jr-cap")).opacity }));
  check(T("caption of the showing art is small over the background (desktop: kept while reading; phone: opening only)"), /Throne/.test(cp.t) && (vpName === "phone" ? Number(cp.o) < 0.95 : Number(cp.o) > 0.5), JSON.stringify(cp));
  const foot = await page.evaluate(() => [...document.querySelectorAll(".jr-foot a")].map((a) => a.textContent + "=" + a.getAttribute("href")));
  check(T("end-of-chapter prev/next links"), foot.length === 2 && /XLVI=#iii-xlvi$/.test(foot[0]) && /XLVIII.*#iii-xlviii$/.test(foot[1]), foot.join(" | "));
  await page.goto(BASE + "journal/#iii-xxx", { waitUntil: "load" }); await page.waitForTimeout(500);
  const a0 = (await state(page)).art; await page.waitForTimeout(10700);
  check(T("a one-picture chapter (XXX) just shows it, no cycling"), (await state(page)).art === a0 && !!a0, a0);
  check(T("no gold progress line"), (await page.evaluate(() => document.querySelectorAll(".jr-progress").length)) === 0);
  // chapter switch: the new art is on well before the 10s slideshow fade would be
  await page.goto(BASE + "journal/#iii-xlvii", { waitUntil: "load" }); await page.waitForTimeout(600);
  await page.click(".jr-nav .jr-next"); await page.waitForTimeout(450);
  const fade = await page.evaluate(() => ({ fast: document.querySelector(".jr-stage").classList.contains("jr-fast"), on: (document.querySelector(".jr-art.on") || {}).src || "", op: getComputedStyle(document.querySelector(".jr-art.on")).opacity, dur: getComputedStyle(document.querySelector(".jr-art")).transitionDuration }));
  check(T("changing chapter fades the new art in quickly (0.3s)"), fade.fast && /nathalor/.test(fade.on) && Number(fade.op) > 0.95 && fade.dur === "0.3s", JSON.stringify(fade));
  // XLII: pictures are <p><img></p> + .ee-caption lines
  await page.goto(BASE + "journal/#iii-xlii", { waitUntil: "load" }); await page.waitForTimeout(600);
  s = await state(page);
  check(T("/journal/#iii-xlii opens XLII at its art (paragraph picture), at the top"), /XLII$/.test(s.shown[0]) && /fort-red-eve/.test(s.art) && s.y === 0, s.art + " y" + s.y);
  // per-chapter page redirect
  await page.goto(BASE + "journal/iii-xlviii/", { waitUntil: "load" }); await page.waitForURL(/journal\/#iii-xlviii/, { timeout: 8000 }).catch(() => {}); await page.waitForTimeout(800);
  s = await state(page);
  check(T("/journal/iii-xlviii/ lands on Chapter XLVIII"), /XLVIII$/.test(s.shown[0] || "") && s.title === "Chapter XLVIII" && s.y === 0, page.url() + " " + JSON.stringify(s.shown) + " y" + s.y);
  // text features still on: autolink + mention links in the visible chapter
  const links = await page.evaluate(() => [...document.querySelectorAll("main.read a")].filter((a) => a.offsetParent).length);
  check(T("auto-links present in the chapter text"), links > 0, "links " + links);
  check(T("no page errors"), errs.length === 0, errs.join(" | "));
  await ctx.close();
  // reduced motion: no timed cycling; the art follows reading progress
  const rc = await ctxFor(browser, VPS[vpName], null, null, "reduce");
  const rp = await rc.newPage(); await rp.goto(BASE + "journal/#iii-xlvii", { waitUntil: "load" }); await rp.waitForTimeout(500);
  const r0 = (await state(rp)).art; await rp.waitForTimeout(10700);
  check(T("reduced motion: no timed cycling"), (await state(rp)).art === r0 && /thalancord\.webp/.test(r0), r0);
  await rp.evaluate(() => scrollTo(0, document.documentElement.scrollHeight)); await rp.waitForTimeout(500);
  check(T("reduced motion: reading to the end shows the later art"), /throne-of-the-dragonlord/.test((await state(rp)).art), (await state(rp)).art);
  await rc.close();
}
async function privateJournals(browser) {
  for (const [who, want] of [["jack", ["Galand's Journal"]], ["devin", ["The Ghostly Wanderer", "Galand's Journal", "Vaerek's Journal", "Telorin's Journal"]]]) {
    const ctx = await ctxFor(browser, VPS.desktop, who === "devin" ? "jack-like-devin" : who);
    if (who === "devin") { await ctx.close(); continue; }
    const page = await ctx.newPage();
    await page.goto(BASE + "journal/", { waitUntil: "load" }); await page.waitForTimeout(600);
    await page.click(".jr-dd > summary"); await page.waitForTimeout(200);
    const vis = await page.evaluate(() => [...document.querySelectorAll(".jr-list a.jr-pj")].filter((a) => getComputedStyle(a).display !== "none").map((a) => a.textContent));
    check(`[${who}] dropdown shows only their private journal`, JSON.stringify(vis) === JSON.stringify(want), JSON.stringify(vis));
    await ctx.close();
  }
}
async function editor(browser, vpName) {
  const T = (s) => `[${vpName}] editor: ${s}`;
  const mock = new MockGitHub({ repo: REPO, root: ROOT, tokens: { ghp_test_devin: "devin-gh" }, overrides: { "edit/profiles.json": JSON.stringify(PROFILES, null, 2) } });
  const ctx = await ctxFor(browser, VPS[vpName], "devin", mock);
  const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
  page.on("dialog", (d) => d.accept().catch(() => {}));
  await page.goto(BASE + "journal/#iii-xlvii", { waitUntil: "load" });
  await page.waitForFunction(() => window.EloraeEditor && window.EloraeEditor.state && window.EloraeEditor.state.profile, null, { timeout: 15000 });
  await page.waitForTimeout(400);
  let s = await state(page);
  check(T("Devin sees Rise too (XLVII)"), s.jr && s.shown.length === 1 && /XLVII$/.test(s.shown[0]), JSON.stringify(s.shown));
  // Devin: all four private journals
  await page.click(".jr-dd > summary"); await page.waitForTimeout(200);
  const pj = await page.evaluate(() => [...document.querySelectorAll(".jr-list a.jr-pj")].filter((a) => getComputedStyle(a).display !== "none").map((a) => a.textContent));
  check(T("Devin's dropdown lists all private journals"), pj.length === 4, JSON.stringify(pj));
  await page.keyboard.press("Escape");
  await page.evaluate(() => window.EloraeEditor.tryEnterEdit());
  await page.waitForSelector("#ee-save", { timeout: 15000 }); await page.waitForTimeout(500);
  s = await state(page);
  check(T("edit mode shows the classic Journal: every chapter, no Rise UI"), s.editing && s.shown.length === 22 && !s.heroVisible, s.shown.length + " heads, hero " + s.heroVisible);
  const near = await page.evaluate(() => { const h = document.getElementById("iii-xlvii").getBoundingClientRect(); return Math.round(h.top); });
  check(T("edit mode lands on the chapter being read (XLVII heading on screen)"), near > -50 && near < 900, "top " + near);
  // type into a paragraph of XLVII, and insert a picture after it (as the Gallery would)
  await page.evaluate(() => {
    const p = [...document.querySelectorAll("main.read > p")].find((x) => /^In the chambers they bathed in the central pool/.test(x.textContent));
    p.scrollIntoView({ block: "center" });
    const r = document.createRange(); r.selectNodeContents(p); r.collapse(false);
    window.EloraeEditor.state.page.el.focus(); const sel = getSelection(); sel.removeAllRanges(); sel.addRange(r);
  });
  await page.keyboard.type(" Rise test edit.");
  await page.evaluate(() => {
    const p = [...document.querySelectorAll("main.read > p")].find((x) => /Rise test edit\./.test(x.textContent));
    const f = document.createElement("figure"); f.innerHTML = '<img src="/assets/thalancords-arrival.webp" alt="Rise test picture"><figcaption>Rise test caption.</figcaption>';
    p.after(f); window.EloraeEditor.state.dirty = true;
  });
  const orig = fs.readFileSync(ROOT + "/journal/index.html", "utf8");
  await page.click("#ee-save");
  await page.waitForFunction(() => !document.documentElement.classList.contains("ee-editing"), null, { timeout: 15000 }).catch(() => {});
  await page.waitForTimeout(800);
  const saved = mock.file("journal/index.html") == null ? null : String(mock.file("journal/index.html"));
  const twin = mock.file("journal.html") == null ? null : String(mock.file("journal.html"));
  check(T("save wrote journal/index.html"), saved && saved !== orig, saved ? "len " + saved.length : "not written");
  if (saved) {
    const exp = orig.replace("their magic would be missed.</p>", "their magic would be missed. Rise test edit.</p>");
    const strip = saved.replace(/\n?<figure><img src="\/assets\/thalancords-arrival\.webp" alt="Rise test picture"><figcaption>Rise test caption\.<\/figcaption><\/figure>/, "");
    check(T("source = original + the typed text + the new figure, nothing else"), strip === exp, strip === exp ? "" : diffHint(exp, strip));
    check(T("no Rise scaffolding in the saved source"), !/jr-(ui|stage|hero|nav|foot|art|dd|list|cap|dyn|progress)|data-ee-ui|contenteditable/.test(saved.slice(saved.indexOf("<main"), saved.indexOf("</main>"))));
    check(T("text change present once; figure present once; old figures intact"), saved.split("Rise test edit.").length === 2 && saved.split("Rise test picture").length === 2 && (saved.match(/<figure/g) || []).length === (orig.match(/<figure/g) || []).length + 1);
    check(T("twin journal.html saved identically"), twin === saved, twin == null ? "twin not written" : (twin === saved ? "" : "differs"));
  }
  s = await state(page);
  check(T("after save, Rise is back on the same chapter"), s.jr && !s.editing && s.shown.length === 1 && /XLVII$/.test(s.shown[0]) && s.heroVisible, JSON.stringify(s));
  const arts = [];
  for (let i = 0; i < 3; i++) { arts.push(((await state(page)).art || "").split("/").pop()); await page.waitForTimeout(10300); }
  s = await state(page);
  const inFlow = await page.evaluate(() => [...document.querySelectorAll("main.read > figure")].filter((f) => getComputedStyle(f).display !== "none").length);
  check(T("after save the inserted picture is out of the text flow and joins the slideshow"), inFlow === 0, "visible figures " + inFlow);
  check(T("the new picture is one of the slides (seen cycling: " + arts.join(", ") + ")"), arts.some((a) => /thalancords-arrival/.test(a)) && arts.some((a) => /thalancord\.webp/.test(a)));
  check(T("no page errors"), errs.length === 0, errs.join(" | "));
  await ctx.close();
}
function diffHint(a, b) { let i = 0; while (i < a.length && a[i] === b[i]) i++; return "first diff @" + i + ": exp " + JSON.stringify(a.slice(i, i + 80)) + " got " + JSON.stringify(b.slice(i, i + 80)); }
(async () => {
  const srv = await serverForTests(); BASE = srv.base;
  const browser = await chromium.launch({ executablePath: process.env.CHROME || undefined, args: ["--no-sandbox"] });
  try {
    for (const vp of ["desktop", "phone"]) {
      try { await viewer(browser, vp); } catch (e) { check(`[${vp}] viewer stage ran`, false, e.stack.split("\n").slice(0, 3).join(" ")); }
      try { await editor(browser, vp); } catch (e) { check(`[${vp}] editor stage ran`, false, e.stack.split("\n").slice(0, 3).join(" ")); }
    }
    try { await privateJournals(browser); } catch (e) { check("private journals stage ran", false, e.stack.split("\n").slice(0, 3).join(" ")); }
  } finally { await browser.close(); srv.close(); }
  const fail = results.filter((r) => !r.ok); console.log(`\n${results.length - fail.length}/${results.length} passed`); process.exit(fail.length ? 1 : 0);
})();
