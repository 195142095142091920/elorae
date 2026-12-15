/* Journal Rise edit mode: clearing a chapter heading must not drop that chapter or jump to another one.
   The chapter keeps the identity it had when edit mode began, and a save writes that identity as the heading id
   when the heading text no longer names the chapter.
   PLAYWRIGHT=<path> CHROME=<chrome> node edit/test/e2e-rise-empty-heading.js */
"use strict";
const { chromium } = require(process.env.PLAYWRIGHT || "playwright-core");
const { MockGitHub } = require("./mock-github.js");
const { serverForTests, ROOT } = require("./server.js");
const REPO = "195142095142091920/elorae";
const PROFILES = { repo: REPO, profiles: { "devin-gh": { name: "Devin", person: "devin", role: "admin", title: "GM", permissions: ["**"], save: "direct" } } };
const results = [];
function check(name, ok, detail) { results.push(ok); console.log((ok ? "PASS " : "FAIL ") + name + (detail ? "  — " + detail : "")); }

async function openEditor(browser, base, mock, hash) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await ctx.route("https://api.github.com/**", (r) => mock.handle(r));
  await ctx.route((u) => !u.href.startsWith(base) && !u.href.startsWith("data:") && !u.href.startsWith("blob:") && !u.href.startsWith("https://api.github.com"), (r) => r.abort());
  const sess = JSON.stringify({ token: "ghp_test_devin", login: "devin-gh", person: "devin", role: "admin", remember: true });
  await ctx.addInitScript("try{localStorage.setItem('elorae-edit-session'," + JSON.stringify(sess) + ");localStorage.setItem('elorae-login','devin');document.cookie='elorae-login=devin;path=/';}catch(e){}");
  const page = await ctx.newPage();
  const errs = [];
  page.on("pageerror", (e) => errs.push(e.message));
  page.on("dialog", (d) => d.accept().catch(() => {}));
  await page.goto(base + "journal/" + hash, { waitUntil: "load" });
  await page.waitForFunction(() => window.EloraeEditor && EloraeEditor.state && EloraeEditor.state.profile, null, { timeout: 30000 });
  await page.waitForTimeout(2000);
  await page.click("#ee-edit");
  await page.waitForSelector("#ee-save", { timeout: 20000 });
  await page.waitForTimeout(1200);
  return { ctx, page, errs };
}

function snap(page) {
  return page.evaluate(() => {
    const m = document.querySelector("main.read");
    const vis = [...m.children].filter((n) => n.getClientRects().length && getComputedStyle(n).display !== "none");
    const h = vis.find((n) => /^H[12]$/.test(n.tagName));
    const toc = [...document.querySelectorAll(".jr-list a[data-jr]")].map((a) => a.getAttribute("data-jr"));
    const pill = document.querySelector(".jr-dd > summary");
    return {
      hash: location.hash,
      editing: document.documentElement.classList.contains("ee-editing"),
      head: h ? h.outerHTML : null,
      pill: pill ? pill.textContent.trim() : "",
      toc: toc.length,
      hasP4: toc.includes("prologue-iv"),
      hasP3: toc.includes("prologue-iii"),
      body: /Each dawn upon the Saystone/.test(m.textContent)
    };
  });
}

async function selectHeading(page, part) {
  return page.evaluate((part) => {
    const h = [...document.querySelectorAll("main.read > h1, main.read > h2")].find((x) => x.getClientRects().length);
    if (!h) return "";
    const r = document.createRange();
    if (part === "title") r.selectNodeContents(h.querySelector("strong, b") || h);
    else r.selectNodeContents(h);
    const sel = getSelection();
    sel.removeAllRanges();
    sel.addRange(r);
    return sel.toString();
  }, part);
}

function savedText(mock, path) {
  let f = mock.file(path);
  if (f && typeof f !== "string") f = f.toString("utf8");
  return f || "";
}

(async () => {
  const srv = await serverForTests();
  const browser = await chromium.launch({ executablePath: process.env.CHROME || "/usr/bin/google-chrome", args: ["--no-sandbox"] });
  const mock = new MockGitHub({ repo: REPO, root: ROOT, tokens: { ghp_test_devin: "devin-gh" }, overrides: { "edit/profiles.json": JSON.stringify(PROFILES, null, 2) } });

  /* Alku's sequence: edit Prologue IV, select the whole heading, backspace. */
  {
    const { ctx, page, errs } = await openEditor(browser, srv.base, mock, "#prologue-iv");
    const entered = await snap(page);
    check("edit mode opens on Prologue IV", entered.editing && entered.hash === "#prologue-iv" && entered.toc === 85, JSON.stringify({ hash: entered.hash, toc: entered.toc, pill: entered.pill }));
    const picked = await selectHeading(page, "all");
    check("the whole heading is selected", /Prologue,\s*IV/.test(picked) && /Magara Township/.test(picked), JSON.stringify(picked));
    await page.keyboard.press("Backspace");
    await page.waitForTimeout(1200);
    const cleared = await snap(page);
    check("cleared heading stays on Prologue IV", cleared.hash === "#prologue-iv" && /^Prologue IV/.test(cleared.pill) && !/Breach/.test(cleared.pill), JSON.stringify({ hash: cleared.hash, pill: cleared.pill, head: cleared.head }));
    check("cleared heading keeps Prologue IV in the chapter list", cleared.toc === 85 && cleared.hasP4 && cleared.hasP3, "toc " + cleared.toc);
    check("cleared heading leaves the chapter body", cleared.body && cleared.editing, cleared.head);

    await page.evaluate(() => { location.hash = "#prologue-iii"; });
    await page.waitForTimeout(1200);
    const other = await snap(page);
    check("switching away keeps the emptied chapter in the list", other.toc === 85 && other.hasP4 && other.hash === "#prologue-iii", JSON.stringify({ hash: other.hash, toc: other.toc, pill: other.pill }));
    await page.evaluate(() => { location.hash = "#prologue-iv"; });
    await page.waitForTimeout(1200);
    const back = await snap(page);
    check("switching back returns to Prologue IV", back.hash === "#prologue-iv" && back.toc === 85 && back.hasP4 && /^Prologue IV/.test(back.pill), JSON.stringify({ hash: back.hash, pill: back.pill, toc: back.toc }));

    await page.click("#ee-save");
    await page.waitForTimeout(8000);
    const after = await snap(page);
    const saved = savedText(mock, "journal/index.html");
    const twin = savedText(mock, "journal.html");
    check("save keeps Prologue IV on the page", after.toc === 85 && after.hasP4 && after.hash === "#prologue-iv" && !after.editing, JSON.stringify({ hash: after.hash, toc: after.toc, pill: after.pill, head: after.head }));
    check("saved journal stores Prologue IV by id", /<h2 id="prologue-iv"><br><\/h2>/.test(saved) && saved.includes("Each dawn upon the Saystone"), (saved.match(/<h2[^>]*prologue-iv[^>]*>[\s\S]{0,20}/) || ["missing"])[0]);
    check("saved twin stores the same heading", /<h2 id="prologue-iv"><br><\/h2>/.test(twin));
    check("no page errors while clearing and saving", errs.length === 0, errs.join(" | "));
    await ctx.close();

    const fs = require("fs"), path = require("path");
    const dir = fs.mkdtempSync("/tmp/jr-empty-");
    fs.cpSync(ROOT, dir, { recursive: true });
    fs.writeFileSync(path.join(dir, "journal/index.html"), saved);
    fs.writeFileSync(path.join(dir, "journal.html"), twin || saved);
    const http = require("http");
    const server = http.createServer((req, res) => {
      let p = decodeURIComponent(req.url.split("?")[0]);
      if (p.endsWith("/")) p += "index.html";
      const file = path.join(dir, p);
      fs.readFile(file, (err, buf) => {
        if (err) { res.writeHead(404); res.end("no"); return; }
        const ext = path.extname(file);
        res.writeHead(200, { "content-type": ext === ".js" ? "text/javascript" : ext === ".css" ? "text/css" : "text/html" });
        res.end(buf);
      });
    });
    await new Promise((r) => server.listen(0, "127.0.0.1", r));
    const port = server.address().port;
    const rc = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    await rc.addInitScript("try{localStorage.setItem('elorae-login','devin');document.cookie='elorae-login=devin;path=/';}catch(e){}");
    const rp = await rc.newPage();
    await rp.goto("http://127.0.0.1:" + port + "/journal/#prologue-iv", { waitUntil: "load" });
    await rp.waitForTimeout(2000);
    const re = await snap(rp);
    check("reloading the saved journal still lists Prologue IV", re.toc === 85 && re.hasP4 && re.hash === "#prologue-iv" && re.body, JSON.stringify({ hash: re.hash, toc: re.toc, pill: re.pill, head: re.head }));
    await rc.close();
    server.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }

  /* Discard after the same clearing restores the stored chapter. */
  {
    const fresh = new MockGitHub({ repo: REPO, root: ROOT, tokens: { ghp_test_devin: "devin-gh" }, overrides: { "edit/profiles.json": JSON.stringify(PROFILES, null, 2) } });
    const { ctx, page, errs } = await openEditor(browser, srv.base, fresh, "#prologue-iv");
    await selectHeading(page, "all");
    await page.keyboard.press("Backspace");
    await page.waitForTimeout(1000);
    await page.click("#ee-cancel");
    await page.waitForTimeout(1800);
    const back = await snap(page);
    check("discard restores Prologue IV and its heading", !back.editing && back.toc === 85 && back.hasP4 && /Prologue, IV/.test(back.head || "") && /Magara Township/.test(back.head || ""), JSON.stringify({ toc: back.toc, head: back.head, hash: back.hash }));
    check("no page errors on discard", errs.length === 0, errs.join(" | "));
    await ctx.close();
  }

  /* A normal heading edit still saves the new title. */
  {
    const fresh = new MockGitHub({ repo: REPO, root: ROOT, tokens: { ghp_test_devin: "devin-gh" }, overrides: { "edit/profiles.json": JSON.stringify(PROFILES, null, 2) } });
    const { ctx, page, errs } = await openEditor(browser, srv.base, fresh, "#prologue-iv");
    await selectHeading(page, "title");
    await page.keyboard.type("Magara");
    await page.waitForTimeout(1000);
    const edited = await snap(page);
    check("renaming the title stays on Prologue IV", edited.hash === "#prologue-iv" && edited.toc === 85 && edited.hasP4 && /Magara/.test(edited.head || ""), JSON.stringify({ hash: edited.hash, head: edited.head, pill: edited.pill }));
    await page.click("#ee-save");
    await page.waitForTimeout(8000);
    const saved = savedText(fresh, "journal/index.html");
    const head = (saved.match(/<h2[^>]*>Prologue, IV[\s\S]*?<\/h2>/) || [""])[0];
    check("normal heading edit saves the new title", /<h2>Prologue, IV<br><strong>Magara<\/strong><\/h2>/.test(saved) && !/id="prologue-iv"/.test(head), head);
    const after = await snap(page);
    check("after a normal heading save the chapter list is unchanged", after.toc === 85 && after.hasP4 && /Magara/.test(after.pill), JSON.stringify({ toc: after.toc, pill: after.pill, head: after.head }));
    check("no page errors on a normal heading edit", errs.length === 0, errs.join(" | "));
    await ctx.close();
  }

  await browser.close();
  srv.close();
  const failed = results.filter((x) => !x).length;
  console.log(failed ? failed + " failed" : "all passed");
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error("FAIL", e); process.exit(1); });
