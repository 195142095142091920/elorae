/* ne1: "New entry" on the Journal (Devin only). A button beside the chapter pill opens a small dialog (Act, Chapter,
   optional title); Create writes the new chapter heading + an empty paragraph at the top of journal.html AND
   journal/index.html (and the chapter link in the Chapters rail) as ONE commit through core.js commitFiles, waits for
   the site to serve it, then reopens the Journal on the new chapter in Rise edit mode with the caret in its text.
   The chapter pill, the prev/next arrows and the foot links are built by journal-rise.js from the headings in
   main.read, so the heading is all they need. Nothing here is saved by the page editor (all UI is data-ee-ui). */
(function () {
  "use strict";
  var E = window.EloraeEdit;
  if (!E) return;
  var FLAG = "elorae-new-entry", PATHS = ["journal.html", "journal/index.html"];

  /* ---------- roman numerals ---------- */
  var R = [[1000, "M"], [900, "CM"], [500, "D"], [400, "CD"], [100, "C"], [90, "XC"], [50, "L"], [40, "XL"], [10, "X"], [9, "IX"], [5, "V"], [4, "IV"], [1, "I"]];
  function toRoman(n) { var s = ""; R.forEach(function (p) { while (n >= p[0]) { s += p[1]; n -= p[0]; } }); return s; }
  function fromRoman(s) {
    var v = { I: 1, V: 5, X: 10, L: 50, C: 100, D: 500, M: 1000 }, t = 0, i;
    s = String(s || "").toUpperCase();
    for (i = 0; i < s.length; i++) { var a = v[s[i]], b = v[s[i + 1]] || 0; t += a < b ? -a : a; }
    return t;
  }
  /* "50", "l", "L" -> "L"; anything that is not a roman numeral or a number 1-3999 -> "" */
  function normNum(x) {
    x = String(x == null ? "" : x).trim();
    if (/^\d+$/.test(x)) { var n = parseInt(x, 10); return n >= 1 && n <= 3999 ? toRoman(n) : ""; }
    x = x.toUpperCase();
    return /^[IVXLCDM]+$/.test(x) && toRoman(fromRoman(x)) === x ? x : "";
  }
  function esc(s) { return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;"); }

  /* ---------- chapters, read the way journal-rise.js reads them ---------- */
  var HEAD_RE = /^\s*Act\s+([IVXLCDM]+)(?:\s*[,.:\u2013\u2014-]\s*|\s+)(?:Chapter\s+)?([IVXLCDM]+)\b/i;
  function headInfo(innerHtml) {
    var t = String(innerHtml).replace(/<br\s*\/?>/gi, " ").replace(/<\/?(?:p|div|b|strong|i|em|span|a)\b[^>]*>/gi, " ").replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/\s+/g, " ");
    var m = HEAD_RE.exec(t);
    if (!m) return null;
    var act = m[1].toUpperCase(), num = m[2].toUpperCase();
    return { act: act, num: num, key: fromRoman(act) * 10000 + fromRoman(num), slug: (act + "-" + num).toLowerCase() };
  }
  function mainSpan(text) {
    var o = /<main\b[^>]*\bclass="[^"]*\bread\b[^"]*"[^>]*>/i.exec(text);
    if (!o) return null;
    var from = o.index + o[0].length, to = text.indexOf("</main>", from);
    return to < 0 ? null : { from: from, to: to };
  }
  function chaptersIn(text) {
    var sp = mainSpan(text), out = [];
    if (!sp) return out;
    var re = /<(h[12])\b[^>]*>([\s\S]*?)<\/\1>/gi, m, seg = text.slice(sp.from, sp.to);
    while ((m = re.exec(seg))) { var h = headInfo(m[2]); if (h) { h.at = sp.from + m.index; out.push(h); } }
    return out;
  }
  function next(list) {
    var top = null;
    list.forEach(function (c) { if (!top || c.key > top.key) top = c; });
    return top ? { act: top.act, num: toRoman(fromRoman(top.num) + 1) } : { act: "III", num: "I" };
  }

  /* One page's new source: the heading + an empty paragraph at the top of main.read (newest first), the link at the top of
     the Chapters rail. Throws Error(message) when it can't be done. */
  function check(o) {
    var act = normNum(o.act), num = normNum(o.num), title = String(o.title || "").replace(/\s+/g, " ").trim();
    if (!act) throw new Error("Enter the act as a roman numeral or a number, like III.");
    if (!num) throw new Error("Enter the chapter as a roman numeral or a number, like L or 50.");
    return { act: act, num: num, title: title, key: fromRoman(act) * 10000 + fromRoman(num), slug: (act + "-" + num).toLowerCase() };
  }
  function build(text, o) {
    var c = check(o), act = c.act, num = c.num, title = c.title, key = c.key, slug = c.slug, list = chaptersIn(text);
    if (!list.length) throw new Error("Could not find the chapters in the Journal page.");
    var dup = list.filter(function (c) { return c.key === key; })[0];
    if (dup) throw new Error("Act " + act + ", " + num + " is already in the Journal.");
    var head = "<h2>Act " + act + ", " + num + (title ? "<br><strong>" + esc(title) + "</strong>" : "") + "</h2>";
    var block = head + "\n<p><br></p>\n";
    var after = list.filter(function (c) { return c.key < key; })[0], sp = mainSpan(text);
    var at = after ? after.at : sp.to, pre = after ? "" : (text.slice(sp.from, sp.to).slice(-1) === "\n" ? "" : "\n");
    var out = text.slice(0, at) + pre + block + text.slice(at);
    /* the Chapters rail (aside.toc): a link for the new chapter, in order; "on" moves to it when it is the newest */
    var rail = /<div class="toc-list"[^>]*>/.exec(out);
    if (rail) {
      var rs = rail.index + rail[0].length, re2 = /<h3 class="toc-more\b/.exec(out.slice(rs)), rend = re2 ? rs + re2.index : out.indexOf("</div>", rs);
      if (rend > rs) {
        var seg = out.slice(rs, rend), re3 = /<a\b[^>]*\bhref="#([^"]+)"[^>]*>([^<]*)<\/a>/g, m, firstLower = -1, any = false, newest = true;
        while ((m = re3.exec(seg))) {
          any = true;
          var mm = /^([ivxlcdm]+)-([ivxlcdm]+)$/i.exec(m[1]), k = mm ? fromRoman(mm[1]) * 10000 + fromRoman(mm[2]) : 0;
          if (k > key) newest = false;
          if (firstLower < 0 && k < key) firstLower = m.index;
        }
        var link = function (on) { return '<a class="' + (on ? "on" : "") + '" href="#' + slug + '">' + act + ". " + num + "</a>"; };
        if (any) {
          var ins = firstLower >= 0 ? firstLower : seg.length;
          if (newest) seg = seg.replace(/(<a\b[^>]*?\bclass=")on(")/g, "$1$2");
          out = out.slice(0, rs) + seg.slice(0, ins) + link(newest) + seg.slice(ins) + out.slice(rend);
        }
      }
    }
    return { text: out, slug: slug, head: head, label: "Act " + act + ", " + num + (title ? " \u00b7 " + title : "") };
  }

  /* ---------- the commit ---------- */
  function createEntry(o) {
    return E.retrySave(function () {
      return E.headSha().then(function (ref) {
        return Promise.all(PATHS.map(function (p) { return E.getFile(p, ref); })).then(function (fs) {
          var built = fs.map(function (f) { return build(f.text, o); });
          var files = PATHS.map(function (p, i) { return { path: p, text: built[i].text }; });
          return E.commitFiles(files, "Journal: new entry " + built[0].label.split(" \u00b7 ")[0] + " [edit-mode]", E.BRANCH, ref).then(function (c) {
            return { commit: c, slug: built[0].slug, head: built[0].head, label: built[0].label };
          });
        });
      });
    });
  }

  /* ---------- the button beside the chapter pill ---------- */
  function homePage() { return /^\/journal(?:\/(?:index\.html)?|\.html)?$/.test(location.pathname); }
  function admin() {
    var Ed = window.EloraeEditor, P = window.EloraeEditPerms;
    return !!(document.body.classList.contains("login-devin") && Ed && Ed.state && Ed.state.profile && P && P.isAdmin(Ed.state.profile));
  }
  function mount() {
    if (!homePage() || !admin()) return false;
    var nav = document.querySelector(".jr-nav");
    if (!nav) return false;
    if (nav.querySelector(".ee-newbtn")) return true;
    var b = document.createElement("button");
    b.type = "button"; b.className = "ee-newbtn"; b.setAttribute("data-ee-ui", "1");
    b.setAttribute("aria-label", "New entry"); b.title = "New entry"; b.setAttribute("aria-haspopup", "dialog");
    b.innerHTML = window.EloraeIcon ? window.EloraeIcon("new") : "+";
    b.addEventListener("click", openDialog);
    nav.appendChild(b);
    document.documentElement.classList.add("ee-has-newentry");
    return true;
  }

  /* ---------- the dialog (the editor's own panel) ---------- */
  function liveChapters() {
    var out = [], main = document.querySelector("main.read");
    if (!main) return out;
    Array.prototype.forEach.call(main.children, function (n) { if (/^H[12]$/.test(n.tagName)) { var h = headInfo(n.innerHTML); if (h) out.push(h); } });
    return out;
  }
  function openDialog() {
    var Ed = window.EloraeEditor;
    if (!Ed || !admin()) return;
    Ed.openPanel();
    var p = document.getElementById("ee-panel"), b = document.getElementById("ee-body");
    if (!p || !b) return;
    p.classList.remove("ee-gal-mode");
    var box = p.querySelector(".ee-box");
    if (box) { box.classList.remove("ee-wide"); box.setAttribute("aria-label", "New entry"); }
    var d = next(liveChapters()), gone = false;
    b.innerHTML =
      '<p class="ee-k">New entry</p>' +
      '<form id="ee-ne-form" autocomplete="off">' +
      '<div class="ee-ne-row">' +
      '<label class="ee-ne-l">Act<input type="text" id="ee-ne-act" class="ee-field" value="' + esc(d.act) + '" maxlength="8" spellcheck="false" aria-label="Act"></label>' +
      '<label class="ee-ne-l">Chapter<input type="text" id="ee-ne-num" class="ee-field" value="' + esc(d.num) + '" maxlength="8" spellcheck="false" aria-label="Chapter"></label>' +
      '</div>' +
      '<label class="ee-ne-l">Title<input type="text" id="ee-ne-title" class="ee-field" placeholder="Optional" maxlength="120" spellcheck="true" aria-label="Title"></label>' +
      '<div class="ee-row"><button type="submit" class="ee-btn ee-primary" id="ee-ne-go">Create</button><button type="button" class="ee-btn" id="ee-ne-cancel">Cancel</button></div>' +
      '<p class="ee-err" id="ee-ne-err" role="alert" hidden></p><p class="ee-note" id="ee-ne-st" role="status" hidden></p>' +
      '</form>';
    var $ = function (id) { return document.getElementById(id); }, err = $("ee-ne-err"), st = $("ee-ne-st");
    function fail(m) { err.hidden = !m; err.textContent = m || ""; }
    function say(m) { st.hidden = !m; st.textContent = m || ""; }
    function busy(on) { ["ee-ne-act", "ee-ne-num", "ee-ne-title", "ee-ne-go"].forEach(function (id) { $(id).disabled = !!on; }); }
    $("ee-ne-cancel").onclick = function () { gone = true; p.hidden = true; };
    p.addEventListener("click", function (e) { if (e.target.closest && e.target.closest("[data-ee-close]")) gone = true; });
    $("ee-ne-form").onsubmit = function (e) {
      e.preventDefault();
      fail("");
      var st0 = Ed.state || {};
      if (st0.editing && st0.dirty) { fail("Save or cancel your edits first."); return; }
      var o = { act: $("ee-ne-act").value, num: $("ee-ne-num").value, title: $("ee-ne-title").value };
      var c;
      try { c = check(o); } catch (e0) { fail(e0.message); return; }
      if (liveChapters().some(function (x) { return x.key === c.key; })) { fail("Act " + c.act + ", " + c.num + " is already in the Journal."); return; }
      busy(true); say("Creating\u2026");
      createEntry(o).then(function (r) {
        try { sessionStorage.setItem(FLAG, JSON.stringify({ slug: r.slug, at: Date.now() })); } catch (e1) {}
        var t0 = Date.now();
        say("Created \u2014 publishing to the site\u2026");
        (function tick() {
          if (gone || p.hidden) return;
          fetch("/journal/?ne=" + Date.now(), { cache: "no-store", credentials: "same-origin" }).then(function (x) { return x.ok ? x.text() : ""; }, function () { return ""; }).then(function (t) {
            if (gone || p.hidden) return;
            if (t.indexOf(r.head) >= 0) {
              say("Published \u2014 opening\u2026");
              if (Ed.state) Ed.state.leaving = true;
              var same = homePage();
              location.href = "/journal/#" + r.slug;
              if (same) location.reload();
              return;
            }
            if (Date.now() - t0 > 180000) { busy(false); $("ee-ne-go").hidden = true; say(""); fail("Created, but the site is still publishing. Open the Journal in a minute; it will open on " + r.label.split(" \u00b7 ")[0] + " to edit."); return; }
            say("Created \u2014 publishing to the site\u2026 (" + Math.round((Date.now() - t0) / 1000) + "s)");
            setTimeout(tick, 4000);
          });
        })();
      }, function (e2) { busy(false); say(""); fail(e2 && e2.message ? e2.message : "Could not create the entry."); });
    };
    setTimeout(function () { var t = $("ee-ne-title"); if (t) try { t.focus(); } catch (e3) {} }, 30);
  }

  /* ---------- after the reload: open the new chapter in edit mode, caret in its text ---------- */
  function resume() {
    var f = null;
    try { f = JSON.parse(sessionStorage.getItem(FLAG) || "null"); } catch (e) {}
    if (!f || !f.slug) return;
    if (Date.now() - f.at > 600000) { try { sessionStorage.removeItem(FLAG); } catch (e1) {} return; }
    if (!homePage() || location.hash !== "#" + f.slug) return;
    var n = 0, t = setInterval(function () {
      n++;
      var Ed = window.EloraeEditor;
      if (n > 200) { clearInterval(t); return; }
      if (!Ed || !Ed.state || !Ed.state.profile || !document.querySelector(".jr-nav")) return;
      clearInterval(t);
      try { sessionStorage.removeItem(FLAG); } catch (e2) {}
      if (!Ed.tryEnterEdit()) return;
      var w = 0, t2 = setInterval(function () {
        w++;
        var main = document.querySelector("main.read"), pg = Ed.state && Ed.state.page;
        if (w > 80) { clearInterval(t2); return; }
        if (!document.documentElement.classList.contains("ee-editing") || !main || !pg || !pg.el) return;
        clearInterval(t2);
        var kids = Array.prototype.slice.call(main.children), h = null, i;
        for (i = 0; i < kids.length; i++) { var x = /^H[12]$/.test(kids[i].tagName) ? headInfo(kids[i].innerHTML) : null; if (x && x.slug === f.slug) { h = kids[i]; break; } }
        var q = h && h.nextElementSibling;
        if (!q || q.tagName !== "P") return;
        setTimeout(function () {
          try {
            q.scrollIntoView({ block: "center" });
            pg.el.focus({ preventScroll: true });
            var r = document.createRange(); r.selectNodeContents(q); r.collapse(true);
            var s = getSelection(); s.removeAllRanges(); s.addRange(r);
          } catch (e3) {}
        }, 250);
      }, 100);
    }, 100);
  }

  window.EloraeNewEntry = { build: build, chaptersIn: chaptersIn, next: next, normNum: normNum, toRoman: toRoman, fromRoman: fromRoman, createEntry: createEntry, open: openDialog, mount: mount };
  var m = 0, mt = setInterval(function () { m++; if (mount() || m > 200) clearInterval(mt); }, 150);
  resume();
})();
