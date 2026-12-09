/* Journal Rise: chapter headings in different styles are all detected (the word "Chapter" optional, subtitle after a comma,
   or on its own line via <br> / <b>), the chapter keeps its slug and its own text, and it is in the dropdown.
   PLAYWRIGHT=<path> CHROME=<chrome> node edit/test/e2e-rise-heading.js */
"use strict";
const { chromium } = require(process.env.PLAYWRIGHT || "playwright-core");
const { serverForTests } = require("./server.js");
const results = [];
function check(name, ok, detail) { results.push(ok); console.log((ok ? "PASS " : "FAIL ") + name + (detail ? "  — " + detail : "")); }
(async () => {
  const srv = await serverForTests();
  const browser = await chromium.launch({ executablePath: process.env.CHROME || "/usr/bin/google-chrome", args: ["--no-sandbox"] });
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  await ctx.route((u) => !u.href.startsWith(srv.base) && !u.href.startsWith("data:"), (r) => r.abort());
  await ctx.addInitScript(`try{localStorage.setItem("elorae-guest","1")}catch(e){}`);
  const page = await ctx.newPage();
  const errs = []; page.on("pageerror", (e) => errs.push(e.message));
  await page.goto(srv.base + "journal/", { waitUntil: "load" }); await page.waitForTimeout(1200);
  const base = await page.evaluate(() => ({ jr: document.documentElement.classList.contains("jr"), items: [...document.querySelectorAll(".jr-list a[data-jr]")].map((a) => [a.getAttribute("data-jr"), a.textContent]) }));
  check("Journal in Rise", base.jr);
  const xl = base.items.find((x) => x[0] === "iii-xlix");
  check("III. XLIX (renamed heading, no 'Chapter', subtitle on its own line) is in the dropdown", !!xl, JSON.stringify(xl));
  check("newest chapter first in the list", base.items[0] && base.items[0][0] === "iii-xlix", base.items.slice(0, 3).map((x) => x[0]).join(","));
  check("XLVIII and XLVII are still separate chapters", base.items.some((x) => x[0] === "iii-xlviii") && base.items.some((x) => x[0] === "iii-xlvii"));
  await page.goto(srv.base + "journal/#iii-xlix", { waitUntil: "load" }); await page.waitForTimeout(1200);
  const a = await page.evaluate(() => {
    const vis = [...document.querySelectorAll("main.read > *")].filter((n) => getComputedStyle(n).display !== "none");
    return { sum: document.querySelector(".jr-dd > summary").textContent, kicker: document.querySelector(".jr-kicker").textContent, title: document.querySelector(".jr-title").textContent, sub: document.querySelector(".jr-sub").textContent,
      heads: vis.filter((n) => /^H[12]$/.test(n.tagName)).map((n) => n.textContent), text: vis.map((n) => n.textContent).join(" "), prev: (document.querySelector(".jr-prev") || {}).getAttribute && document.querySelector(".jr-prev").getAttribute("href"), next: document.querySelector(".jr-next").getAttribute("href") };
  });
  check("pill label III. XLIX with subtitle", /^III\. XLIX/.test(a.sum) && /Nathalor in Darkness/.test(a.sum), a.sum);
  check("hero: III - XLIX (one line) / Nathalor in Darkness (large), no small Chapter line", a.kicker === "III - XLIX" && a.title === "Nathalor in Darkness" && a.sub === "", [a.kicker, a.title, a.sub].join("|"));
  check("only XLIX's heading is shown, with its own text and none of XLVIII", a.heads.length === 1 && /The cavern ceiling broke/.test(a.text) && !/After the feast the Kindred rested/.test(a.text), JSON.stringify(a.heads));
  check("arrows: previous = XLVIII, no newer chapter", a.prev === "#iii-xlviii" && !a.next, a.prev + " " + a.next);
  await page.goto(srv.base + "journal/?x=1#iii-xlviii", { waitUntil: "load" }); await page.waitForTimeout(1200);
  const b = await page.evaluate(() => ({ heads: [...document.querySelectorAll("main.read > h1,main.read > h2")].filter((n) => getComputedStyle(n).display !== "none").map((n) => n.textContent), text: [...document.querySelectorAll("main.read > *")].filter((n) => getComputedStyle(n).display !== "none").map((n) => n.textContent).join(" "), next: document.querySelector(".jr-next").getAttribute("href") }));
  check("XLVIII: its own text, next arrow goes to XLIX", /After the feast the Kindred rested/.test(b.text) && b.heads.length === 1 && b.heads[0] === "Act III, Chapter XLVIII" && b.next === "#iii-xlix", b.next);
  /* other heading styles, applied to the live heading */
  const styles = [
    ["Act III, Chapter XLIX", "plain (unchanged style)", /^III\. XLIX$/],
    ["Act III, Chapter XLIX, Nathalor in Darkness", "comma subtitle", /^III\. XLIX · Nathalor in Darkness$/],
    ["Act III, XLIX: Nathalor in Darkness", "no Chapter, colon subtitle", /^III\. XLIX · Nathalor in Darkness$/],
    ["Act III, Chapter XLIX<br>Nathalor in Darkness", "br subtitle", /^III\. XLIX · Nathalor in Darkness$/],
    ["Act III, XLIX<br><i>Nathalor</i><br><b>in Darkness</b>", "two subtitle lines", /^III\. XLIX · Nathalor · in Darkness$/],
    ["<span>Act III,</span> <span>XLIX</span><div>Nathalor in Darkness</div>", "block subtitle", /^III\. XLIX · Nathalor in Darkness$/]
  ];
  await page.goto(srv.base + "journal/", { waitUntil: "load" }); await page.waitForTimeout(900);
  for (const [html, label, re] of styles) {
    await page.evaluate((h) => { const hd = [...document.querySelectorAll("main.read > h1,main.read > h2")].find((n) => /^\s*Act\s+III,\s*(Chapter\s+)?XLIX/.test(n.textContent) || /XLIX/.test(n.textContent)); hd.innerHTML = h; window.dispatchEvent(new Event("elorae-content-swapped")); }, html);
    await page.waitForTimeout(400);
    const r = await page.evaluate(() => { const i = [...document.querySelectorAll(".jr-list a[data-jr]")].map((x) => [x.getAttribute("data-jr"), x.textContent]); return { first: i[0], n: i.length, sum: document.querySelector(".jr-dd > summary").textContent }; });
    check("heading style: " + label, r.first && r.first[0] === "iii-xlix" && re.test(r.first[1]) && r.n === base.items.length, JSON.stringify(r.first));
  }
  await page.goto(srv.base + "journal/?u=1#iii-xlviii", { waitUntil: "load" }); await page.waitForTimeout(1200);
  const u = await page.evaluate(() => ({ kicker: document.querySelector(".jr-kicker").textContent, title: document.querySelector(".jr-title").textContent, sub: document.querySelector(".jr-sub").textContent }));
  check("unnamed chapter XLVIII hero: III - XLVIII (one line) / Chapter XLVIII (large)", u.kicker === "III - XLVIII" && u.title === "Chapter XLVIII" && u.sub === "", [u.kicker, u.title, u.sub].join("|"));
  /* the per-chapter page still opens its chapter (private journals: e2e-rise-private.js) */
  await page.goto(srv.base + "journal/iii-xlvii/", { waitUntil: "load" }); await page.waitForTimeout(900);
  const r2 = await page.evaluate(() => ({ jr: document.documentElement.classList.contains("jr"), sum: (document.querySelector(".jr-dd > summary") || {}).textContent }));
  check("journal/iii-xlvii/ opens III. XLVII", r2.jr && r2.sum === "III. XLVII", JSON.stringify(r2));
  check("no page errors", !errs.length, errs.join("; "));
  await browser.close(); srv.close();
  const f = results.filter((x) => !x).length; console.log(`\n${results.length - f}/${results.length} passed`); process.exit(f ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
