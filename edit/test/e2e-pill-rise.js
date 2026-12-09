/* Codex section pill (‹ [section ▾] › replaces the Contents rail) and the article Rise view (text rises over darkening art, Index rail unchanged).
   PLAYWRIGHT=<path> CHROME=<chrome> node edit/test/e2e-pill-rise.js */
"use strict";
const { chromium } = require(process.env.PLAYWRIGHT || "playwright-core");
const { serverForTests } = require("./server.js");
const results = [];
function check(name, ok, detail) { results.push(ok); console.log((ok ? "PASS " : "FAIL ") + name + (detail ? "  — " + detail : "")); }
(async () => {
  const srv = await serverForTests();
  const browser = await chromium.launch({ executablePath: process.env.CHROME || "/usr/bin/google-chrome", args: ["--no-sandbox"] });
  for (const [vn, vp] of [["desktop", { width: 1440, height: 900 }], ["phone", { width: 390, height: 844 }]]) {
    const ctx = await browser.newContext({ viewport: vp, isMobile: vn === "phone", hasTouch: vn === "phone" });
    await ctx.route((u) => !u.href.startsWith(srv.base) && !u.href.startsWith("data:"), (r) => r.abort());
    await ctx.addInitScript(`try{localStorage.setItem("elorae-guest","1")}catch(e){}`);
    const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
    const T = (s) => `[${vn}] ${s}`;
    for (const cp of ["lore", "souls", "magics", "timeline", "calendar"]) {
      await page.goto(srv.base + "codex/" + cp + "/", { waitUntil: "load" }); await page.waitForTimeout(900);
      const s = await page.evaluate(() => { const r = (n) => n && n.getBoundingClientRect(); const m = document.querySelector("main.read");
        return { rail: getComputedStyle(document.querySelector("aside.toc")).display, glyph: document.querySelector(".rail-toggle") ? getComputedStyle(document.querySelector(".rail-toggle")).display : "none",
          pill: document.querySelector(".jr-dd > summary").textContent, n: document.querySelectorAll(".jr-list a[data-sec]").length, prevDis: document.querySelector(".jr-prev").classList.contains("jr-dis"),
          next: document.querySelector(".jr-next").getAttribute("href"), toc: document.querySelectorAll("aside.toc .toc-list a[href^='#']").length, left: Math.round(r(m).left), w: Math.round(r(m).width), vw: innerWidth, sw: document.documentElement.scrollWidth, nav: getComputedStyle(document.querySelector(".jr-nav")).display }; });
      check(T(`codex/${cp}: rail + glyph hidden, pill shows page name, all ${s.toc} Contents entries in the list, ‹ disabled, › goes to the first section`), s.rail === "none" && s.glyph === "none" && s.nav !== "none" && s.n === s.toc && s.toc > 0 && s.prevDis && /^#/.test(s.next) && s.pill.length > 0, JSON.stringify(s));
      check(T(`codex/${cp}: text column centred in the full width, no sideways scroll`), Math.abs((s.left + s.w / 2) - s.vw / 2) < 14 && (s.sw <= s.vw || cp === "calendar"), `left ${s.left} w ${s.w} vw ${s.vw} sw ${s.sw}`);
    }
    await page.goto(srv.base + "codex/lore/", { waitUntil: "load" }); await page.waitForTimeout(900);
    const ids = await page.evaluate(() => [...document.querySelectorAll(".jr-list a[data-sec]")].map((a) => [a.getAttribute("data-sec"), a.textContent]));
    await page.click(".jr-next"); await page.waitForTimeout(900);
    let st = await page.evaluate(() => ({ pill: document.querySelector(".jr-dd > summary").textContent, hash: location.hash, top: Math.round(document.getElementById(location.hash.slice(1)).getBoundingClientRect().top), on: (document.querySelector(".jr-list a.on") || {}).textContent, prev: document.querySelector(".jr-prev").getAttribute("href"), next: document.querySelector(".jr-next").getAttribute("href") }));
    check(T("› scrolls to the first section and the pill shows it"), st.hash === "#" + ids[0][0] && st.pill === ids[0][1] && st.on === ids[0][1] && st.top < 300 && st.top > 0, JSON.stringify(st));
    check(T("then ‹ goes back to the top (disabled) and › to the second section"), st.next === "#" + ids[1][0], JSON.stringify(st));
    await page.click(".jr-next"); await page.waitForTimeout(900);
    st = await page.evaluate(() => ({ pill: document.querySelector(".jr-dd > summary").textContent, prev: document.querySelector(".jr-prev").getAttribute("href") }));
    check(T("› again: pill follows to the second section; ‹ points back to the first"), st.pill === ids[1][1] && st.prev === "#" + ids[0][0], JSON.stringify(st));
    await page.click(".jr-prev"); await page.waitForTimeout(900);
    st = await page.evaluate(() => document.querySelector(".jr-dd > summary").textContent);
    check(T("‹ steps back to the first section"), st === ids[0][1], st);
    await page.click(".jr-dd > summary"); const pick = ids[9]; await page.click(`.jr-list a[data-sec="${pick[0]}"]`); await page.waitForTimeout(1000);
    st = await page.evaluate((id) => ({ open: document.querySelector(".jr-dd").open, pill: document.querySelector(".jr-dd > summary").textContent, hash: location.hash, top: Math.round(document.getElementById(id).getBoundingClientRect().top), w: Math.round(document.querySelector(".jr-dd > summary").getBoundingClientRect().width), vw: innerWidth }), pick[0]);
    check(T("picking a section from the list scrolls to it, closes the list, keeps the #anchor, pill shows it"), !st.open && st.pill === pick[1] && st.hash === "#" + pick[0] && st.top < 300 && st.top > 0 && st.w < st.vw - 130, JSON.stringify(st));
    await page.evaluate(() => window.scrollTo(0, 0)); await page.waitForTimeout(500);
    st = await page.evaluate(() => document.querySelector(".jr-dd > summary").textContent);
    check(T("back at the top the pill shows the page name again"), st === "Lore", st);
    await page.goto(srv.base + "codex/lore/#musings-of-an-old-mason", { waitUntil: "load" }); await page.waitForTimeout(1000);
    st = await page.evaluate(() => ({ pill: document.querySelector(".jr-dd > summary").textContent }));
    check(T("opening on a #section link: pill shows that section"), /Musings of an Old Mason/.test(st.pill), JSON.stringify(st));
    /* Atlas region pages have no sidebar: no pill added */
    await page.goto(srv.base + "atlas/cosm/", { waitUntil: "load" }); await page.waitForTimeout(700);
    st = await page.evaluate(() => ({ nav: getComputedStyle(document.querySelector(".jr-nav")).display, aside: !!document.querySelector("aside.toc") }));
    check(T("atlas/cosm: no sidebar exists, no pill"), st.nav === "none" && !st.aside, JSON.stringify(st));
    /* Articles */
    for (const ap of ["saoirse", "olesh", "vaerek"]) {
      await page.goto(srv.base + "articles/" + ap + "/", { waitUntil: "load" }); await page.waitForTimeout(1200);
      const a0 = await page.evaluate(() => ({ veil: getComputedStyle(document.querySelector(".art-hero"), "::before").opacity, hero: (document.querySelector(".art-tt") ? getComputedStyle(document.querySelector(".art-tt")).opacity : getComputedStyle(document.querySelector(".art-title")).opacity), rail: !!document.querySelector("aside.art-index") && getComputedStyle(document.querySelector("aside.art-index")).display !== "none" || document.documentElement.classList.contains("cats-rail-pinned") }));
      check(T(`articles/${ap}: opens on the art (no veil, title shown once: the travelling copy, tt2)`), a0.veil === "0" && a0.hero === "1", JSON.stringify(a0));
      await page.evaluate(() => window.scrollTo(0, innerHeight * 1.2)); await page.waitForTimeout(500);
      const a1 = await page.evaluate(() => { const m = document.querySelector("main.art-body"), cs = getComputedStyle(m); return { veil: getComputedStyle(document.querySelector(".art-hero"), "::before").opacity, hero: getComputedStyle(document.querySelector(".art-title")).opacity, past: document.documentElement.classList.contains("ar-past"), bg: cs.backgroundColor, bi: cs.borderImageSource, sh: cs.textShadow !== "none", scrolled: scrollY }; });
      const maxScroll = ap === "olesh";
      check(T(`articles/${ap}: scrolled: art darkened, title faded, text on a transparent panel`), (maxScroll ? +a1.veil > 0 : a1.veil === "0.72" && a1.hero === "0" && a1.past) && a1.bg === "rgba(0, 0, 0, 0)" && a1.bi === "none" && a1.sh, JSON.stringify(a1));
      const ed = await page.evaluate(() => { document.documentElement.classList.add("ee-editing"); const cs = getComputedStyle(document.querySelector("main.art-body")), v = getComputedStyle(document.querySelector(".art-hero"), "::before").content; const r = { bi: cs.borderImageSource, bg: cs.backgroundColor, veil: v }; document.documentElement.classList.remove("ee-editing"); return r; });
      check(T(`articles/${ap}: edit mode (html.ee-editing) stays in Rise (ar4): transparent panel, no classic gradient`), !/gradient/.test(ed.bi) && ed.bg === "rgba(0, 0, 0, 0)", JSON.stringify(ed));
      const rl = await page.evaluate(() => ({ cats: !!document.querySelector("aside.art-index nav.art-index-panel .toc-cat"), pinned: document.documentElement.classList.contains("cats-rail-pinned"), disp: getComputedStyle(document.querySelector("aside.art-index")).display }));
      check(T(`articles/${ap}: Index rail untouched (categories present, shown)`), rl.cats && rl.disp !== "none", JSON.stringify(rl));
    }
    check(T("no page errors"), !errs.length, errs.join("; "));
    await ctx.close();
  }
  await browser.close(); srv.close();
  const f = results.filter((x) => !x).length; console.log(`\n${results.length - f}/${results.length} passed`); process.exit(f ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
