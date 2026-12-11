/* Rise edit on Atlas region pages, Codex pages and Index articles (jr11 / ar4 / cx6, D Dec 8 2026): Edit stays in the
   Rise view. Text is edited where it is read; the art panel (art button) edits the pictures that feed the backgrounds
   (Codex / Atlas: the page's figures; articles: the hero art set; Vaerek: its Art column follows); captions and the
   cycle are edited too. Saves write clean source (twins equal, nothing else touched) and the reloaded page shows it.
   PLAYWRIGHT=<path> CHROME=<chrome> [SHOTS=dir] node edit/test/e2e-rise-edit2.js */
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
const base = (u) => decodeURIComponent(String(u || "")).split("?")[0].split("/").pop();
const st = (page) => page.evaluate(() => {
  const R = document.documentElement, vis = (n) => !!n && getComputedStyle(n).display !== "none" && getComputedStyle(n).visibility !== "hidden";
  const main = document.querySelector("main.read, main.art-body");
  return { jr: R.classList.contains("jr"), editing: R.classList.contains("ee-editing"), classic: R.classList.contains("jr-classic"),
    hero: vis(document.querySelector(".jr-hero")), title: (document.querySelector(".jr-title") || {}).textContent,
    nav: vis(document.querySelector(".jr-nav")), apbtn: [...document.querySelectorAll(".jr-apbtn")].some(vis), apn: ([...document.querySelectorAll(".jr-apn")].find((n) => vis(n.parentNode)) || {}).textContent,
    sum: (document.querySelector(".jr-dd > summary") || {}).textContent, rail: vis(document.querySelector("aside.toc")),
    figsInFlow: [...document.querySelectorAll("main.read > figure")].filter(vis).length,
    art: decodeURIComponent(((document.querySelector(".jr-art.on") || {}).getAttribute ? document.querySelector(".jr-art.on").getAttribute("data-jr-src") : "") || ""),
    cap: (document.querySelector(".jr-cap") || {}).textContent,
    heroImg: decodeURIComponent((document.querySelector(".art-hero > img") || {}).getAttribute ? document.querySelector(".art-hero > img").getAttribute("src") : ""),
    heroPos: document.querySelector("section.art-hero") ? getComputedStyle(document.querySelector("section.art-hero")).position : "",
    panelBg: main ? getComputedStyle(main).backgroundColor + "|" + getComputedStyle(main).borderImageSource : "",
    swap: vis(document.querySelector(".art-swap")), plates: [...document.querySelectorAll("aside.cx-plates figure")].map((f) => decodeURIComponent(f.getAttribute("data-src")).split("/").pop()),
    sw: R.scrollWidth, y: Math.round(scrollY) };
});
const thumbs = (page) => page.evaluate(() => [...document.querySelectorAll(".jr-ap.on .jr-ap-th[data-i]")].map((b) => decodeURIComponent(b.querySelector("img").getAttribute("src")).split("?")[0].split("/").pop()));
async function enter(page) {
  await page.waitForFunction(() => window.EloraeEditor && window.EloraeEditor.state && window.EloraeEditor.state.profile, null, { timeout: 15000 });
  await page.waitForTimeout(300);
  await page.evaluate(() => window.EloraeEditor.tryEnterEdit());
  await page.waitForSelector("#ee-save", { timeout: 15000 }); await page.waitForTimeout(600);
}
async function caretEnd(page, fnSrc) {
  await page.evaluate((src) => {
    const n = (new Function("return (" + src + ")"))()();
    n.scrollIntoView({ block: "center" });
    const r = document.createRange(); r.selectNodeContents(n); r.collapse(false);
    window.EloraeEditor.state.page.el.focus(); const sel = getSelection(); sel.removeAllRanges(); sel.addRange(r);
  }, fnSrc);
}
async function pickGallery(page, id) {
  await page.click(".jr-ap.on .jr-ap-add"); await page.waitForSelector(`#ee-panel [data-gal-id="${id}"]`, { timeout: 15000 });
  await page.click(`#ee-panel [data-gal-id="${id}"]`); await page.waitForSelector("#ee-galm-pick", { timeout: 5000 });
  await page.click("#ee-galm-pick"); await page.waitForTimeout(600);
}
async function save(page, mock, path, twin) {
  await page.click("#ee-save");
  await page.waitForFunction(() => !document.documentElement.classList.contains("ee-editing"), null, { timeout: 20000 }).catch(() => {});
  await page.waitForTimeout(900);
  const s = mock.file(path) == null ? null : String(mock.file(path)), t = mock.file(twin) == null ? null : String(mock.file(twin));
  return { saved: s, twin: t };
}
const mainOf = (h) => h.slice(h.indexOf("<main"), h.indexOf("</main>"));
const figSrcs = (seg) => (seg.match(/<figure[^>]*>\s*<img [^>]*src="([^"]+)"/g) || []).map((x) => base(/src="([^"]+)"/.exec(x)[1]));
const scaffold = (seg) => /jr-(ui|stage|hero|nav|foot|art|dd|list|cap|dyn|ap|ed)\b|ar-ap|ar-ednav|data-ee-|contenteditable|cx-gen|cx-plate/.test(seg);

/* ---------- Atlas (Hesk) ---------- */
async function atlas(browser, vpName) {
  const T = (s) => `[${vpName}] atlas/hesk: ${s}`;
  const mock = mkMock(); const ctx = await ctxFor(browser, VPS[vpName], mock);
  const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message)); page.on("dialog", (d) => d.accept().catch(() => {}));
  await page.goto(BASE + "atlas/hesk/", { waitUntil: "domcontentloaded" }); await page.waitForTimeout(600);
  await enter(page);
  let s = await st(page);
  check(T("Edit keeps the Rise view (hero, art button, no classic)"), s.editing && s.jr && !s.classic && s.hero && s.apbtn && s.apn === "2", JSON.stringify(s));
  check(T("pictures stay out of the text flow while editing"), s.figsInFlow === 0, "in flow " + s.figsInFlow);
  check(T("no sideways scroll"), s.sw <= VPS[vpName].width, "sw " + s.sw);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/riseedit2-local-${vpName}-atlas-edit.png` });
  if (vpName === "phone") {
    await page.click(".jr-apbtn"); await page.waitForTimeout(300);
    const box = await page.evaluate(() => { const r = document.querySelector(".jr-ap").getBoundingClientRect(); return { l: Math.round(r.left), r: Math.round(r.right), on: document.querySelector(".jr-ap").classList.contains("on") }; });
    check(T("art panel opens and fits the phone"), box.on && box.l >= 0 && box.r <= 390, JSON.stringify(box));
    check(T("no page errors"), errs.length === 0, errs.join(" | ")); await ctx.close(); return;
  }
  await caretEnd(page, `() => [...document.querySelectorAll("main.read > p")].find((x) => /^Heskan culture is largely unknown/.test(x.textContent))`);
  await page.keyboard.type(" Atlas edit test.");
  await page.click(".jr-apbtn"); await page.waitForTimeout(300);
  let th = await thumbs(page);
  check(T("panel lists the 2 pictures in order"), th.length === 2 && /sylvan-village/.test(th[0]) && /feral-forests/.test(th[1]), th.join(","));
  await page.click('.jr-ap-th[data-i="1"]'); await page.waitForTimeout(300);
  await page.click('.jr-ap [data-ap="left"]'); await page.waitForTimeout(300);
  th = await thumbs(page); s = await st(page);
  check(T("move earlier: feral forests first and on screen"), /feral-forests/.test(th[0]) && /feral-forests/.test(s.art), th.join(","));
  await pickGallery(page, "thalancords-arrival");
  th = await thumbs(page); s = await st(page);
  check(T("add from the Gallery: after the selected one, shown"), th.length === 3 && /thalancords-arrival/.test(th[1]) && /thalancords-arrival/.test(s.art), th.join(","));
  await page.click('.jr-ap-th[data-i="2"]'); await page.waitForTimeout(200);
  await page.click('.jr-ap [data-ap="del"]'); await page.waitForTimeout(300);
  th = await thumbs(page);
  check(T("remove the sylvan village"), th.length === 2 && !th.some((x) => /sylvan/.test(x)), th.join(","));
  await page.selectOption(".jr-ap select", "15"); await page.waitForTimeout(200);
  await page.click('.jr-ap-th[data-i="1"]'); await page.waitForTimeout(300);
  await page.keyboard.press("Escape"); await page.waitForTimeout(200);
  await page.click(".jr-cap"); await page.keyboard.press("Control+A"); await page.keyboard.type("Atlas caption test.");
  await page.keyboard.press("Enter"); await page.waitForTimeout(200);
  const orig = fs.readFileSync(ROOT + "/atlas/hesk/index.html", "utf8");
  const { saved, twin } = await save(page, mock, "atlas/hesk/index.html", "atlas/hesk.html");
  check(T("save wrote atlas/hesk/index.html; twin identical"), saved && saved !== orig && twin === saved, saved ? (twin === saved ? "" : "twin differs") : "not written");
  if (saved) {
    const A = mainOf(orig), B = mainOf(saved);
    check(T("outside main byte-identical"), orig.replace(A, "") === saved.replace(B, ""));
    check(T("saved pictures: feral forests, arrival"), JSON.stringify(figSrcs(B)) === JSON.stringify(["the-terrifying-feral-forests-of-shiok.jpg", "thalancords-arrival.webp"]), figSrcs(B).join(","));
    check(T("saved: cycle class on the first picture, caption, typed text once"), /<figure class="jr-cycle-15"><img [^>]*feral-forests/.test(B) && /thalancords-arrival\.webp" alt="[^"]*"><figcaption>Atlas caption test\.<\/figcaption><\/figure>/.test(B) && B.split("Atlas edit test.").length === 2, "");
    const pa = A.split("\n").filter((l) => /^<p/.test(l)), pb = B.split("\n").filter((l) => /^<p/.test(l));
    check(T("other paragraphs byte-identical, none lost or doubled"), pa.length === pb.length && pa.filter((l) => !/Heskan culture/.test(l)).every((l) => pb.filter((x) => x === l).length === 1), pa.length + " vs " + pb.length);
    check(T("feral forests figure markup unchanged apart from the class"), B.indexOf(A.split("\n").find((l) => /feral-forests/.test(l)).replace("<figure>", '<figure class="jr-cycle-15">')) >= 0);
    check(T("no Rise scaffolding saved"), !scaffold(B));
    await ctx.route((u) => u.href.startsWith(BASE) && /^\/atlas\/hesk\/(index\.html)?$/.test(u.pathname), (r) => r.fulfill({ status: 200, contentType: "text/html; charset=utf-8", body: saved }));
    await page.goto(BASE + "atlas/hesk/?r=1", { waitUntil: "domcontentloaded" }); await page.waitForTimeout(1200);
    s = await st(page);
    check(T("reloaded: opens on feral forests, nothing in the flow"), /feral-forests/.test(s.art) && s.figsInFlow === 0 && !s.editing, s.art);
    await page.waitForTimeout(10000); s = await st(page);
    check(T("reloaded: 15s cycle (still feral forests after 11s)"), /feral-forests/.test(s.art), s.art);
    await page.waitForTimeout(5200); s = await st(page);
    check(T("reloaded: then the arrival with its caption"), /thalancords-arrival/.test(s.art) && s.cap === "Atlas caption test.", s.art + " / " + s.cap);
  }
  check(T("no page errors"), errs.length === 0, errs.join(" | "));
  await ctx.close();
}

/* ---------- Codex (Souls) ---------- */
async function codex(browser) {
  const T = (s) => `[desktop] codex/souls: ${s}`;
  const mock = mkMock(); const ctx = await ctxFor(browser, VPS.desktop, mock);
  const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message)); page.on("dialog", (d) => d.accept().catch(() => {}));
  await page.goto(BASE + "codex/souls/", { waitUntil: "domcontentloaded" }); await page.waitForTimeout(600);
  await enter(page);
  let s = await st(page);
  check(T("Edit keeps the Rise view: pill, art button (4), rail hidden"), s.editing && s.jr && !s.classic && s.hero && s.nav && s.apbtn && s.apn === "4" && !s.rail, JSON.stringify(s));
  // pill arrows step sections while editing
  await page.evaluate(() => window.scrollTo(0, 0)); await page.waitForTimeout(200);
  await page.click(".jr-nav .jr-next"); await page.waitForTimeout(900);
  s = await st(page);
  check(T("pill › jumps to the first section while editing"), /what is a soul/i.test(s.sum) && s.y > 200, s.sum + " y " + s.y);
  await caretEnd(page, `() => document.getElementById("what-is-a-soul")`);
  await page.keyboard.type(" Indeed");
  await page.waitForTimeout(300);
  const lab = await page.evaluate(() => { const h = document.getElementById("what-is-a-soul"); window.scrollTo(0, h.getBoundingClientRect().top + scrollY - 120); return (document.querySelector('.jr-list a[data-sec="what-is-a-soul"]') || {}).textContent; });
  await page.waitForTimeout(400); s = await st(page);
  check(T("typing in the section heading updates the pill and its list"), /What is a soul\? Indeed/.test(s.sum) && /What is a soul\? Indeed/.test(lab), s.sum + " / " + lab);
  await caretEnd(page, `() => [...document.querySelectorAll("main.read > p")].find((x) => /^Soul vigor is passed down/.test(x.textContent))`);
  await page.keyboard.type(" Codex edit test.");
  await page.click(".jr-apbtn"); await page.waitForTimeout(300);
  let th = await thumbs(page);
  check(T("panel lists the 4 pictures in page order"), th.length === 4 && /enveloped-in-raw/.test(th[0]) && /king-of-pyne/.test(th[1]) && /shadow-knight/.test(th[2]), th.join(","));
  await page.dragAndDrop('.jr-ap-th[data-i="2"]', '.jr-ap-th[data-i="0"]'); await page.waitForTimeout(400);
  const th2 = await thumbs(page);
  check(T("drag: shadow knight to the front"), /shadow-knight/.test(th2[0]) && /enveloped-in-raw/.test(th2[1]) && /king-of-pyne/.test(th2[2]) && th2.length === 4, th2.join(","));
  await page.click('.jr-ap-th[data-i="3"]'); await page.waitForTimeout(200);
  const gone = th2[3];
  await page.click('.jr-ap [data-ap="del"]'); await page.waitForTimeout(300);
  const th3 = await thumbs(page);
  check(T("remove the fourth"), th3.length === 3 && th3.indexOf(gone) < 0, th3.join(","));
  await page.click('.jr-ap-th[data-i="0"]'); await page.waitForTimeout(300);
  await page.selectOption(".jr-ap select", "0"); await page.waitForTimeout(200);
  await page.keyboard.press("Escape"); await page.waitForTimeout(200);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/riseedit2-local-desktop-codex-edit.png` });
  await page.click(".jr-cap"); await page.keyboard.press("Control+A"); await page.keyboard.type("Codex caption test.");
  await page.keyboard.press("Enter"); await page.waitForTimeout(200);
  const orig = fs.readFileSync(ROOT + "/codex/souls/index.html", "utf8");
  const { saved, twin } = await save(page, mock, "codex/souls/index.html", "codex/souls.html");
  check(T("save wrote codex/souls/index.html; twin identical"), saved && saved !== orig && twin === saved, saved ? (twin === saved ? "" : "twin differs") : "not written");
  if (saved) {
    const A = mainOf(orig), B = mainOf(saved);
    check(T("outside main byte-identical (rail untouched)"), orig.replace(A, "") === saved.replace(B, ""));
    check(T("saved pictures in the new order without the removed one"), JSON.stringify(figSrcs(B)) === JSON.stringify(th3), figSrcs(B).join(",") + " vs " + th3.join(","));
    check(T("saved: heading text, cycle Off on the first picture, caption, typed text once"), /<h2 id="what-is-a-soul">What is a soul\? Indeed<\/h2>/.test(B) && /<figure class="jr-cycle-0"><img [^>]*shadow-knight[^>]*><figcaption>Codex caption test\.<\/figcaption><\/figure>/.test(B) && B.split("Codex edit test.").length === 2, "");
    const pa = A.split("\n").filter((l) => /^<p/.test(l)), pb = B.split("\n").filter((l) => /^<p/.test(l));
    check(T("other paragraphs byte-identical, none lost or doubled"), pa.length === pb.length && pa.filter((l) => !/^<p>Soul vigor/.test(l)).every((l) => pb.filter((x) => x === l).length === 1), pa.length + " vs " + pb.length);
    check(T("no Rise scaffolding saved"), !scaffold(B));
    await ctx.route((u) => u.href.startsWith(BASE) && /^\/codex\/souls\/(index\.html)?$/.test(u.pathname), (r) => r.fulfill({ status: 200, contentType: "text/html; charset=utf-8", body: saved }));
    await page.goto(BASE + "codex/souls/?r=1", { waitUntil: "domcontentloaded" }); await page.waitForTimeout(1200);
    s = await st(page);
    check(T("reloaded: opens on the shadow knight with its caption, pill, nothing in the flow"), /shadow-knight/.test(s.art) && s.figsInFlow === 0 && s.nav && !s.editing, s.art + " / " + s.cap);
    await page.waitForTimeout(11000); s = await st(page);
    check(T("reloaded: cycle Off (still the shadow knight after 11s)"), /shadow-knight/.test(s.art), s.art);
  }
  check(T("no page errors"), errs.length === 0, errs.join(" | "));
  await ctx.close();
}

/* ---------- Articles ---------- */
const heroSet = (html) => {
  const m = /<div class="art-swap-thumbs">([\s\S]*?)<\/div>/.exec(html); if (!m) return [];
  return (m[1].match(/<button[^>]*>/g) || []).map((b) => ({ src: base(/data-src="([^"]*)"/.exec(b)[1]), alt: (/data-alt="([^"]*)"/.exec(b) || [])[1], on: /class="on"/.test(b) }));
};
async function article(browser, vpName, slug, opts) {
  const T = (s) => `[${vpName}] articles/${slug}: ${s}`;
  const mock = mkMock(); const ctx = await ctxFor(browser, VPS[vpName], mock);
  const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message)); page.on("dialog", (d) => d.accept().catch(() => {}));
  await page.goto(BASE + "articles/" + slug + "/", { waitUntil: "domcontentloaded" }); await page.waitForTimeout(800);
  await enter(page);
  await page.waitForTimeout(300);
  let s = await st(page);
  const hv = await page.evaluate(() => { const h = document.querySelector("section.art-hero"); return getComputedStyle(h, "::before").opacity; });
  check(T("Edit keeps the Rise view: pinned hero, no solid text panel, art button, switcher hidden"), s.editing && s.heroPos === "sticky" && /rgba\(0, 0, 0, 0\)\|none/.test(s.panelBg) && s.apbtn && s.apn === String(opts.n) && !s.swap, JSON.stringify({ p: s.heroPos, bg: s.panelBg, b: s.apbtn, n: s.apn, sw: s.swap }));
  await page.evaluate(() => window.scrollTo(0, innerHeight)); await page.waitForTimeout(400);
  const veil = await page.evaluate(() => getComputedStyle(document.querySelector("section.art-hero"), "::before").opacity);
  check(T("the art darkens behind the text as you scroll while editing"), Number(hv) < 0.05 && Number(veil) > 0.5, hv + " -> " + veil);
  if (opts.plates) {
    s = await st(page);
    check(T("the Art column stays in edit mode"), s.plates.length === opts.n, s.plates.join(","));
  }
  check(T("no sideways scroll"), s.sw <= VPS[vpName].width, "sw " + s.sw);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/riseedit2-local-${vpName}-${slug}-edit.png` });
  if (vpName === "phone") {
    await page.click(".jr-apbtn"); await page.waitForTimeout(300);
    const box = await page.evaluate(() => { const r = document.querySelector(".jr-ap").getBoundingClientRect(); return { l: Math.round(r.left), r: Math.round(r.right), on: document.querySelector(".jr-ap").classList.contains("on") }; });
    check(T("art panel opens and fits the phone"), box.on && box.l >= 0 && box.r <= 390, JSON.stringify(box));
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/riseedit2-local-phone-${slug}-panel.png` });
    check(T("no page errors"), errs.length === 0, errs.join(" | ")); await ctx.close(); return;
  }
  await caretEnd(page, opts.para);
  await page.keyboard.type(" Article edit test.");
  await page.click(".jr-apbtn"); await page.waitForTimeout(300);
  let th = await thumbs(page);
  check(T("panel lists the hero art in order"), JSON.stringify(th.map((x) => x.replace(/\?.*/, ""))) === JSON.stringify(opts.arts), th.join(","));
  await page.click('.jr-ap-th[data-i="1"]'); await page.waitForTimeout(300);
  s = await st(page);
  check(T("click a thumbnail: the hero shows it"), base(s.heroImg) === opts.arts[1], s.heroImg);
  await page.click('.jr-ap [data-ap="left"]'); await page.waitForTimeout(300);
  th = await thumbs(page);
  check(T("move earlier"), th[0] === opts.arts[1] && th[1] === opts.arts[0], th.join(","));
  await pickGallery(page, "thalancords-arrival");
  th = await thumbs(page); s = await st(page);
  check(T("add from the Gallery (shown in the hero)"), th.length === 3 && th[2] === "thalancords-arrival.webp" && base(s.heroImg) === "thalancords-arrival.webp", th.join(",") + " hero " + s.heroImg);
  if (opts.plates) { s = await st(page); check(T("the Art column follows the add at once"), s.plates.length === 3 && s.plates[2] === "thalancords-arrival.webp", s.plates.join(",")); }
  // caption of the selected (new) art
  await page.click(".ar-ap-capl"); await page.keyboard.press("Control+A"); await page.keyboard.type("Arrival caption test"); await page.keyboard.press("Enter");
  // drag the new one to the front, remove the one that is now last
  await page.dragAndDrop('.jr-ap-th[data-i="2"]', '.jr-ap-th[data-i="0"]'); await page.waitForTimeout(400);
  th = await thumbs(page);
  check(T("drag the new art to the front"), th[0] === "thalancords-arrival.webp" && th.length === 3, th.join(","));
  // the star: the opening art (also the Index card art); set and set back
  await page.click('.jr-ap-th[data-i="0"]'); await page.waitForTimeout(200);
  await page.click('.jr-ap [data-ap="main"]'); await page.waitForTimeout(200);
  const star1 = await page.evaluate(() => [window.EloraeEditor.heroArts.main(), document.querySelector('.jr-ap-th[data-i="0"] .jr-ap-num').textContent]);
  await page.click('.jr-ap-th[data-i="2"]'); await page.waitForTimeout(200);
  await page.click('.jr-ap [data-ap="main"]'); await page.waitForTimeout(200);
  const star2 = await page.evaluate(() => [window.EloraeEditor.heroArts.main(), document.querySelector('.jr-ap-th[data-i="2"] .jr-ap-num').textContent]);
  check(T("star marks the opening art (set, then set back)"), star1[0] === 0 && star1[1] === "\u2605" && star2[0] === 2 && star2[1] === "\u2605", JSON.stringify([star1, star2]));
  await page.click('.jr-ap-th[data-i="1"]'); await page.waitForTimeout(200);
  await page.click('.jr-ap [data-ap="del"]'); await page.waitForTimeout(300);
  th = await thumbs(page);
  check(T("remove the second"), th.length === 2 && th[0] === "thalancords-arrival.webp" && th[1] === opts.arts[0], th.join(","));
  if (opts.plates) { s = await st(page); check(T("the Art column follows moves and removals"), JSON.stringify(s.plates) === JSON.stringify(th), s.plates.join(",")); }
  await page.selectOption(".jr-ap select", "5"); await page.waitForTimeout(200);
  const mainIdx = await page.evaluate(() => window.EloraeEditor.heroArts.main());
  await page.keyboard.press("Escape");
  if (SHOTS) { await page.click(".jr-apbtn"); await page.waitForTimeout(300); await page.screenshot({ path: `${SHOTS}/riseedit2-local-desktop-${slug}-panel.png` }); await page.keyboard.press("Escape"); }
  const orig = fs.readFileSync(ROOT + `/articles/${slug}/index.html`, "utf8");
  const { saved, twin } = await save(page, mock, `articles/${slug}/index.html`, `articles/${slug}.html`);
  check(T("save wrote the page; twin identical"), saved && saved !== orig && twin === saved, saved ? (twin === saved ? "" : "twin differs") : "not written");
  if (saved) {
    const set = heroSet(saved);
    check(T("saved hero art set: arrival (caption), then the other, opening art kept"), set.length === 2 && set[0].src === "thalancords-arrival.webp" && set[0].alt === "Arrival caption test" && set[1].src === opts.arts[0] && mainIdx === 1 && set[1].on, JSON.stringify(set) + " main " + mainIdx);
    check(T("saved: cycle class on the hero, typed text once"), /<section class="art-hero has-swap jr-cycle-5">/.test(saved) && saved.split("Article edit test.").length === 2, (/<section class="art-hero[^"]*"/.exec(saved) || [])[0]);
    const strip = (h) => h.replace(/<section class="art-hero[\s\S]*?<\/section>/, "").replace(/ Article edit test\./, "").replace(/<script src="\/art-swap\.js\?v=[^"]*"><\/script>\n/, "");
    if (process.env.DUMP) fs.writeFileSync(process.env.DUMP + "/saved-" + slug + ".html", saved);
    check(T("everything outside the hero is byte-identical apart from the typed text"), strip(orig) === strip(saved));
    check(T("no Rise / Art-column scaffolding saved"), !scaffold(mainOf(saved)));
    await ctx.route((u) => u.href.startsWith(BASE) && new RegExp("^/articles/" + slug + "/(index\\.html)?$").test(u.pathname), (r) => r.fulfill({ status: 200, contentType: "text/html; charset=utf-8", body: saved }));
    await page.goto(BASE + `articles/${slug}/?r=1`, { waitUntil: "load" }); await page.waitForTimeout(1200);
    s = await st(page);
    const first = base(s.heroImg);
    check(T("reloaded: view mode, the switcher holds the new set"), !s.editing && s.swap !== undefined && (await page.evaluate(() => document.querySelectorAll(".art-swap-thumbs button").length)) === 2, first);
    if (opts.plates) check(T("reloaded: the Art column shows the saved set"), JSON.stringify(s.plates) === JSON.stringify(th), s.plates.join(","));
    await page.waitForTimeout(7500);
    s = await st(page);
    check(T("reloaded: 5s cycle (the hero has moved on by 7.5s)"), base(s.heroImg) !== first, first + " -> " + s.heroImg);
  }
  check(T("no page errors"), errs.length === 0, errs.join(" | "));
  await ctx.close();
}
(async () => {
  const srv = await serverForTests(); BASE = srv.base;
  const browser = await chromium.launch({ executablePath: process.env.CHROME || undefined, args: ["--no-sandbox"] });
  const only = process.env.ONLY || "";
  const run = async (name, fn) => { if (only && only.split(",").indexOf(name) < 0) return; try { await fn(); } catch (e) { check(name + " stage ran", false, e.stack.split("\n").slice(0, 3).join(" ")); } };
  try {
    await run("atlas", () => atlas(browser, "desktop"));
    await run("atlas-phone", () => atlas(browser, "phone"));
    await run("codex", () => codex(browser));
    await run("arleth", () => article(browser, "desktop", "arleth", { n: 2, arts: ["arleth-banner.webp", "arleth.webp"], para: `() => [...document.querySelectorAll("#lore > p")].find((x) => /^Peaceful goddess born/.test(x.textContent))` }));
    await run("arleth-phone", () => article(browser, "phone", "arleth", { n: 2 }));
    await run("vaerek", () => article(browser, "desktop", "vaerek", { n: 2, plates: true, arts: ["Vaerek, At Ease.png", "Vaerek, Vessel of Heldranc.png"], para: `() => [...document.querySelectorAll("main.art-body p")].find((x) => /^The bastard son a Morathi noble/.test(x.textContent))` }));
    await run("vaerek-phone", () => article(browser, "phone", "vaerek", { n: 2, plates: true }));
  } finally { await browser.close(); srv.close(); }
  const fail = results.filter((r) => !r.ok); console.log(`\n${results.length - fail.length}/${results.length} passed`); process.exit(fail.length ? 1 : 0);
})();
