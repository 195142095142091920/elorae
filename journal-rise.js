/* Journal "Rise" (jr1, Dec 8 2026; jr9: hero kicker "III - XLIX"). See journal-rise.css for the look.
   - Chapters are the main.read > h1/h2 headings reading "Act <roman>, Chapter <roman>"; each runs
     to the next one. Slug = the heading's id, else "<act>-<chapter>" (iii-xlix), so /journal/#iii-xlix
     and the per-chapter pages (/journal/iii-xlvii/ -> /journal/#iii-xlvii) open that chapter.
   - Session art = the chapter's first picture (a figure with an img, or a paragraph holding only an
     img with its .ee-caption line after it). Later pictures become full-screen windows.
     A chapter with no picture opens on a dark backdrop with its title.
   - One chapter is shown at a time by a generated <style id="jr-dyn"> (nth-child ranges). The
     journal text itself is never touched: no classes, ids, wrappers or moved nodes. All built UI
     lives outside main.read and carries data-ee-ui; CSS turns it all off under html.ee-editing,
     where the classic continuous Journal is shown for editing. */
(function () {
  "use strict";
  var root = document.documentElement;
  var main = document.querySelector("body.journal-rise main.read");
  function done() { root.classList.add("jr-done"); }
  if (!main) { done(); return; }
  /* A chapter heading reads "Act III, Chapter XLIX" and may carry a subtitle: after a comma/colon/dash on the same line,
     or on its own line (<br> or a block such as <b>) as in "Act III, XLIX<br><b>Nathalor in Darkness</b>". The word
     "Chapter" is optional. headText() turns <br> and block edges into line breaks so lines never run together. */
  var RE = /^\s*Act\s+([IVXLCDM]+)(?:\s*[,.:\u2013\u2014-]\s*|\s+)(?:Chapter\s+)?([IVXLCDM]+)\b(?:\s*[,:\u00b7\u2013\u2014-]\s*|\s+)?(.*?)\s*$/i;
  function headText(n) {
    var c = n.cloneNode(true);
    Array.prototype.forEach.call(c.querySelectorAll("br"), function (b) { b.replaceWith("\n"); });
    Array.prototype.forEach.call(c.querySelectorAll("p,div,li,h1,h2,h3,h4,h5,h6,blockquote"), function (b) { b.insertAdjacentText("beforebegin", "\n"); b.insertAdjacentText("afterend", "\n"); });
    return c.textContent;
  }
  function parseHead(n) {
    var lines = headText(n).split(/\n+/).map(function (x) { return x.replace(/\s+/g, " ").trim(); }).filter(Boolean);
    if (!lines.length) return null;
    var m = RE.exec(lines[0]);
    if (!m) return null;
    var sub = (m[3] || "").trim(), rest = lines.slice(1).join(" \u00b7 ");
    return { act: m[1], num: m[2], sub: sub && rest ? sub + " \u00b7 " + rest : sub || rest };
  }
  var RP = document.body.classList.contains("rise-page"); /* Codex / Atlas article pages: one entry, no chapters (jr3) */
  var GW = document.body.classList.contains("gw-page"); /* private journals (Galand, Vaerek, Telorin, Ghostly Wanderer) */
  /* Codex pages (jr5): the left Contents rail becomes the same control as the Journal's chapter pill, with its arrows
     stepping through the page's sections. secs = the rail's entries that point at a heading in the page. */
  var TD = false, secs = [], secCur = -2, tocJump = "";
  function tocName() {
    var h = document.querySelector("aside.toc .toc-list > h3");
    return (h && h.textContent.trim()) || document.title.replace(/\s+-\s+Elorae\s*$/i, "");
  }
  function readToc() {
    secs = []; TD = false;
    var t = RP ? document.querySelector("aside.toc") : null;
    if (!t) return;
    Array.prototype.forEach.call(t.querySelectorAll(".toc-list a[href^='#']"), function (a) {
      var id = a.getAttribute("href").slice(1); try { id = decodeURIComponent(id); } catch (e) {}
      var h = document.getElementById(id);
      if (h && main.contains(h)) secs.push({ id: id, label: a.textContent.replace(/\s+/g, " ").trim(), el: h, href: "#" + a.getAttribute("href").slice(1) });
    });
    TD = secs.length > 0;
  }
  var RV = { I: 1, V: 5, X: 10, L: 50, C: 100, D: 500, M: 1000 };
  function roman(s) {
    var n = 0; s = s.toUpperCase();
    for (var i = 0; i < s.length; i++) { var v = RV[s[i]], w = RV[s[i + 1]] || 0; n += v < w ? -v : v; }
    return n;
  }
  function editing() { return root.classList.contains("ee-editing"); }
  function clamp(v) { return v < 0 ? 0 : v > 1 ? 1 : v; }
  function el(tag, cls, html) { var n = document.createElement(tag); if (cls) n.className = cls; if (html != null) n.innerHTML = html; n.setAttribute("data-ee-ui", "1"); return n; }
  var ARROW_L = '<svg viewBox="0 0 12 20" aria-hidden="true"><path d="M10 2 2 10l8 8"/></svg>';
  var ARROW_R = '<svg viewBox="0 0 12 20" aria-hidden="true"><path d="m2 2 8 8-8 8"/></svg>';

  /* ---------- reading the journal ---------- */
  var chapters = [], bySlug = {}, cur = null;
  function artOf(n) {
    var im, cap = "", capEl = null;
    if (n.tagName === "FIGURE") {
      im = n.querySelector("img"); if (!im) return null;
      var fc = n.querySelector("figcaption"); cap = fc ? fc.textContent.trim() : "";
    } else if (n.tagName === "P") {
      if (n.children.length !== 1 || n.children[0].tagName !== "IMG" || n.textContent.trim()) return null;
      im = n.children[0];
      var nx = n.nextElementSibling;
      if (nx && nx.classList.contains("ee-caption")) { capEl = nx; cap = nx.textContent.trim(); }
    } else return null;
    if (!capEl && n.tagName === "FIGURE" && GW) { var h6 = n.nextElementSibling; if (h6 && h6.tagName === "H6") { capEl = h6; cap = cap || h6.textContent.trim(); } } /* Ghostly Wanderer captions are an h6 after the figure */
    return { el: n, img: im, cap: cap, capEl: capEl };
  }
  /* the Ghostly Wanderer's tabs (section bar links; ghostly-swap.js swaps them in place) */
  function tabs() {
    var bar = document.getElementById("section-bar");
    return bar && bar.classList.contains("gw-tabs") ? Array.prototype.map.call(bar.querySelectorAll("a[href]"), function (a) { return { href: a.getAttribute("href"), label: a.textContent.trim(), on: a.classList.contains("active") }; }) : [];
  }
  function seriesName() {
    if (RP) { var m = /^\/(codex|atlas)\//.exec(location.pathname); return m ? m[1].charAt(0).toUpperCase() + m[1].slice(1) : ""; }
    var bar = document.getElementById("section-bar"); return bar && bar.classList.contains("gw-tabs") ? (bar.getAttribute("aria-label") || "") : ""; }
  function pageTitle() {
    if (RP) return document.title.replace(/\s+-\s+Elorae\s*$/i, "");
    var t = tabs().filter(function (x) { return x.on; })[0];
    if (t) return t.label;
    var st = main.querySelector(":scope > p.ee-al-center strong");
    return (st && st.textContent.trim()) || document.title.replace(/\s+-\s+Elorae\s*$/i, "");
  }
  function scan() {
    var kids = main.children, list = [], c = null, seen = {};
    for (var i = 0; i < kids.length; i++) {
      var n = kids[i], m = !RP && /^H[12]$/.test(n.tagName) ? parseHead(n) : null;
      if (m) {
        var slug = n.id || (m.act + "-" + m.num).toLowerCase();
        while (seen[slug]) slug += "-b";
        seen[slug] = 1;
        c = { head: n, idx: i + 1, start: i + 1, end: i + 1, slug: slug, act: m.act.toUpperCase(), num: m.num.toUpperCase(), sub: m.sub,
              key: roman(m.act) * 10000 + roman(m.num), arts: [], order: list.length };
        list.push(c);
      } else if (c) {
        c.end = i + 1;
        var a = artOf(n);
        if (a) { a.idx = i + 1; a.capIdx = a.capEl ? i + 2 : 0; c.arts.push(a); }
      }
    }
    if (!list.length && kids.length) {
      /* a page without "Act, Chapter" headings (the Ghostly Wanderer tabs): the whole page is one entry */
      c = { head: null, idx: 0, start: 1, end: kids.length, slug: "page", act: "", num: "", sub: "", key: 0, arts: [], order: 0, page: true };
      for (var j = 0; j < kids.length; j++) { var a2 = artOf(kids[j]); if (a2) { a2.idx = j + 1; a2.capIdx = a2.capEl ? j + 2 : 0; c.arts.push(a2); } }
      list.push(c);
    }
    /* Newest first (the dropdown order), whatever order the page is in. */
    list.sort(function (a, b) { return b.key - a.key || a.order - b.order; });
    chapters = list; bySlug = {};
    list.forEach(function (ch, i) { ch.pos = i; ch.label = ch.page ? pageTitle() : ch.act + ". " + ch.num + (ch.sub ? " \u00b7 " + ch.sub : ""); bySlug[ch.slug] = ch; });
  }

  /* ---------- the built UI (outside main.read, data-ee-ui) ---------- */
  var dyn = document.createElement("style"); dyn.id = "jr-dyn"; document.head.appendChild(dyn);
  var stage = el("div", "jr-ui jr-stage");
  var arts = [el("img", "jr-art"), el("img", "jr-art")];
  arts.forEach(function (im) { im.alt = ""; im.setAttribute("aria-hidden", "true"); im.decoding = "async"; stage.appendChild(im); });
  var vig = el("div", "jr-vig"), veil = el("div", "jr-veil");
  stage.appendChild(vig); stage.appendChild(veil);
  var topfade = el("div", "jr-ui jr-topfade");
  var nav = el("nav", "jr-ui jr-nav"); nav.setAttribute("aria-label", "Journal chapters");
  var prevA = el("a", "jr-arrow jr-prev", ARROW_L), nextA = el("a", "jr-arrow jr-next", ARROW_R);
  prevA.rel = "prev"; nextA.rel = "next";
  var dd = el("details", "jr-dd"), sum = el("summary", ""), list = el("div", "jr-list");
  sum.setAttribute("aria-label", "Choose chapter");
  dd.appendChild(sum); dd.appendChild(list);
  nav.appendChild(prevA); nav.appendChild(dd); nav.appendChild(nextA);
  var hero = el("header", "jr-ui jr-hero");
  var kicker = el("div", "jr-kicker"), title = el("div", "jr-title"), sub = el("div", "jr-sub"), cue = el("button", "jr-cue", "<span>Scroll to read</span>" + '<svg viewBox="0 0 20 12" aria-hidden="true"><path d="m2 2 8 8 8-8"/></svg>');
  cue.type = "button";
  hero.appendChild(kicker); hero.appendChild(title); hero.appendChild(sub); hero.appendChild(cue);
  var cap = el("div", "jr-ui jr-cap"); cap.setAttribute("aria-hidden", "true");
  /* jr7: the small background control that pops up beside the caption (hover, or a tap on touch): previous / next / pick */
  var capUI = el("div", "jr-ui jr-capctl jr-capoff"); capUI.setAttribute("role", "group"); capUI.setAttribute("aria-label", "Background art");
  var cPrev = el("button", "jr-cb", ARROW_L), cDots = el("span", "jr-cdots"), cNext = el("button", "jr-cb", ARROW_R);
  cPrev.type = "button"; cNext.type = "button";
  cPrev.setAttribute("aria-label", "Previous background"); cNext.setAttribute("aria-label", "Next background");
  capUI.appendChild(cPrev); capUI.appendChild(cDots); capUI.appendChild(cNext);
  var foot = el("nav", "jr-ui jr-foot"); foot.setAttribute("aria-label", "Chapter navigation");
  var body = document.body;
  body.insertBefore(stage, body.firstChild);
  var mast = document.querySelector(".mast");
  /* fixed pieces + the opening, right before the column (aside.toc and #section-bar are hidden while Rise is on) */
  [topfade, nav, hero].forEach(function (n) { main.parentNode.insertBefore(n, main); });
  body.appendChild(cap); body.appendChild(capUI);
  main.parentNode.insertBefore(foot, main.nextSibling);

  /* Codex / Atlas section pill (jr8): a section heading reached from the pill arrows, the dropdown list or a #section
     link lands 24px below the pill's bottom edge instead of behind it. Read by --jr-sec-top in journal-rise.css. */
  var SEC_GAP = 24;
  function setSecTop() {
    if (!TD || editing() || getComputedStyle(nav).display === "none") { root.style.removeProperty("--jr-sec-top"); return; }
    root.style.setProperty("--jr-sec-top", Math.round(nav.getBoundingClientRect().bottom + SEC_GAP) + "px");
  }
  function setMast() {
    var b = mast ? Math.max(0, Math.round(mast.getBoundingClientRect().bottom)) : 0;
    if (RP) { /* the Codex / Atlas chrome: nav, the section row, and on phones the Contents row */
      var sb = document.getElementById("section-bar"), tc = document.querySelector("aside.toc");
      [sb, phoneMQ.matches ? tc : null].forEach(function (n) { if (n && getComputedStyle(n).display !== "none") b = Math.max(b, Math.round(n.getBoundingClientRect().bottom)); });
      b = Math.min(b, 260);
    }
    root.style.setProperty("--jr-mast", b + "px");
    setSecTop();
  }

  /* ---------- art layers ---------- */
  var BG = { sizes: "(max-aspect-ratio: 7/3) 234vh, 100vw", min: 640, max: 2560, fallback: 1920 };
  var front = 0, want = null;
  function srcOf(a) {
    var im = a.img, s = im.getAttribute("data-eimg-orig") || im.getAttribute("src") || "";
    if (im.getAttribute("data-ee-raw") || im.getAttribute("data-eimg-fell")) return im.currentSrc || im.src;
    return window.eloraeImg ? window.eloraeImg.orig(s) : s;
  }
  function showArt(a, fast) {
    var src = a ? srcOf(a) : "";
    stage.classList.toggle("jr-fast", !!fast); /* a new chapter's art fades in quickly; the 10s slideshow keeps the slow fade */
    stage.classList.toggle("jr-noart", !src); root.classList.toggle("jr-noart", !src);
    if (src === want) return;
    want = src;
    if (!src) { arts.forEach(function (im) { im.classList.remove("on"); }); return; }
    var next = arts[1 - front];
    if (arts[front].getAttribute("data-jr-src") === src) { arts[front].classList.add("on"); next.classList.remove("on"); return; }
    var shown = false;
    function show() {
      if (shown || want !== src) return;
      shown = true; next.onload = next.onerror = null;
      next.classList.add("on"); arts[front].classList.remove("on"); front = 1 - front;
    }
    next.onload = show;
    next.onerror = function () {
      /* resized or /assets/ copy not live yet: use what the page itself shows */
      var alt = a.img.currentSrc || a.img.src;
      next.onerror = null;
      if (alt && next.src !== alt) { next.removeAttribute("srcset"); next.removeAttribute("sizes"); next.src = alt; } else show();
    };
    next.setAttribute("data-jr-src", src);
    if (window.eloraeImg && /^\/|^https?:\/\/(www\.)?elorae\.world\//.test(src)) window.eloraeImg.set(next, src, BG);
    else { next.removeAttribute("srcset"); next.removeAttribute("sizes"); next.src = src; }
    if (next.complete && next.naturalWidth && next.getAttribute("data-jr-src") === src) show();
  }

  /* ---------- rendering a chapter ---------- */
  var P = "html.jr:not(.ee-editing) body.journal-rise main.read > ";
  function render() {
    if (!cur) { dyn.textContent = ""; return; }
    var css = P + ":not(:nth-child(n+" + cur.start + "):nth-child(-n+" + cur.end + ")){display:none!important}";
    if (cur.idx) css += P + ":nth-child(" + cur.idx + "){text-align:center!important;font-size:calc(22px * var(--fs,1.5094))!important;font-style:normal!important;text-align:center;margin-top:0!important;margin-bottom:26px!important;" +
      "padding:0 0 16px!important;border-top:0!important;border-bottom:1px solid rgba(243,238,230,.18)!important;text-shadow:0 1px 14px rgba(0,0,0,.9)}";
    /* Every picture (and its caption line) leaves the text flow: the art is the background slideshow. */
    var hide = [];
    cur.arts.forEach(function (a) { hide.push(P + ":nth-child(" + a.idx + ")"); if (a.capIdx) hide.push(P + ":nth-child(" + a.capIdx + ")"); });
    if (hide.length) css += hide.join(",") + "{display:none!important}";
    /* No blank lines at the edges of a paragraph (a trailing/leading <br> where a picture used to sit), no empty paragraphs.
       Done per paragraph by position, so a <br> in the middle of a paragraph is never touched. */
    var kids = main.children, edge = [], empty = [], artAt = {};
    cur.arts.forEach(function (a) { artAt[a.idx] = 1; if (a.capIdx) artAt[a.capIdx] = 1; });
    /* a rule that sat next to a picture (or another rule) would leave a stray divider/gap: hide it */
    for (var q = cur.start; q <= cur.end && q <= kids.length; q++) {
      if (kids[q - 1].tagName !== "HR") continue;
      var pv = kids[q - 2], nx2 = kids[q];
      if (artAt[q - 1] || artAt[q + 1] || (pv && pv.tagName === "HR") || (nx2 && nx2.tagName === "HR") || q === cur.start || q === cur.end) edge.push(P + ":nth-child(" + q + ")");
    }
    for (var k = cur.start; k <= cur.end && k <= kids.length; k++) {
      var pe = kids[k - 1];
      if (!pe || pe.tagName !== "P" || pe.querySelector("img")) continue;
      if (!pe.textContent.trim() && !pe.children.length) { empty.push(P + ":nth-child(" + k + ")"); continue; }
      var lead = 0, trail = 0, nodes = Array.prototype.filter.call(pe.childNodes, function (c) { return c.nodeType === 1 || (c.nodeType === 3 && c.nodeValue.trim()); });
      while (lead < nodes.length && nodes[lead].nodeName === "BR") lead++;
      while (trail < nodes.length - lead && nodes[nodes.length - 1 - trail].nodeName === "BR") trail++;
      if (lead) edge.push(P + ":nth-child(" + k + ") > br:nth-child(-n+" + lead + ")");
      if (trail) edge.push(P + ":nth-child(" + k + ") > br:nth-last-child(-n+" + trail + ")");
    }
    if (edge.length) css += edge.join(",") + "{display:none}";
    if (empty.length) css += empty.join(",") + "{display:none!important}";
    dyn.textContent = css;
    if (cur.page) { kicker.textContent = RP ? "" : seriesName(); title.textContent = cur.label; sub.textContent = ""; } // jr6: no "Codex" / "Atlas" kicker above the page name
    else if (cur.sub) { kicker.textContent = cur.act + " - " + cur.num; title.textContent = cur.sub; sub.textContent = ""; } // jr9: act and chapter on one line, "III - XLIX"; the given name is the large title
    else { kicker.textContent = cur.act + " - " + cur.num; title.textContent = "Chapter " + cur.num; sub.textContent = ""; } // jr9: unnamed chapters keep "Chapter N" as the large title
    var nb = TD ? { prev: null, next: null } : neighbours(), older = nb.prev, newer = nb.next;
    if (TD) syncSec(true);
    else {
      sum.textContent = cur.label;
      nav.classList.toggle("jr-solo", !older && !newer && !(cur.page && tabs().length > 1) && chapters.length < 2);
      arrow(prevA, older, "Previous"); arrow(nextA, newer, "Next");
    }
    foot.innerHTML = "";
    if (older) foot.appendChild(link(older, "jr-earlier", "\u2039\u2002" + older.label, "Previous, " + older.label));
    if (newer) foot.appendChild(link(newer, "jr-later", newer.label + "\u2002\u203a", "Next, " + newer.label));
    Array.prototype.forEach.call(list.querySelectorAll("a[data-jr]"), function (a) {
      var on = a.getAttribute("data-jr") === cur.slug;
      a.classList.toggle("on", on); if (on) a.setAttribute("aria-current", "true"); else a.removeAttribute("aria-current");
    });
    startShow();
    update();
  }
  /* previous = left arrow (the older chapter, or the previous tab); next = right arrow */
  function neighbours() {
    if (cur.page) {
      var t = tabs(), i = -1; t.forEach(function (x, k) { if (x.on) i = k; });
      return { prev: i > 0 ? t[i - 1] : null, next: i >= 0 && i < t.length - 1 ? t[i + 1] : null };
    }
    var o = chapters[cur.pos + 1], n = chapters[cur.pos - 1];
    return { prev: o ? { href: "#" + o.slug, label: o.label } : null, next: n ? { href: "#" + n.slug, label: n.label } : null };
  }
  function link(ch, cls, text, label) {
    var a = document.createElement("a"); a.className = cls; a.href = ch.href; a.textContent = text; a.setAttribute("aria-label", label); return a;
  }
  function arrow(a, ch, word) {
    if (ch) { a.href = ch.href; a.setAttribute("data-tip", ch.label); a.setAttribute("aria-label", word + ", " + ch.label); a.classList.remove("jr-dis"); a.removeAttribute("aria-disabled"); a.removeAttribute("tabindex"); }
    else { a.removeAttribute("href"); a.removeAttribute("data-tip"); a.setAttribute("aria-label", word); a.classList.add("jr-dis"); a.setAttribute("aria-disabled", "true"); a.tabIndex = -1; }
  }
  /* Codex: which section the reader is in (the last heading above the line under the pill), or -1 before the first one */
  function secIndex() {
    var mastH = parseFloat(getComputedStyle(root).getPropertyValue("--jr-mast")) || 0, line = mastH + 90, idx = -1;
    secs.forEach(function (x, i) { if (x.el.getBoundingClientRect().top <= line) idx = i; });
    if (tocJump && window.innerHeight + (window.scrollY || 0) >= root.scrollHeight - 2) secs.forEach(function (x, i) { if (x.id === tocJump) idx = i; });
    return idx;
  }
  function setSum(t) {
    var sp = sum.firstElementChild;
    if (!sp || sum.childNodes.length !== 1) { sum.textContent = ""; sp = document.createElement("span"); sp.className = "jr-sl"; sum.appendChild(sp); }
    sp.textContent = t;
  }
  function syncSec(force) {
    if (!TD) return;
    var i = secIndex();
    if (i === secCur && !force) return;
    secCur = i;
    setSum(i >= 0 ? secs[i].label : tocName());
    Array.prototype.forEach.call(list.querySelectorAll("a[data-sec]"), function (a, k) {
      var on = k === i; a.classList.toggle("on", on); if (on) a.setAttribute("aria-current", "true"); else a.removeAttribute("aria-current");
    });
    var pv = i > 0 ? secs[i - 1] : null, nx = i < secs.length - 1 ? secs[i + 1] : null;
    nav.classList.remove("jr-solo");
    arrow(prevA, pv && { href: pv.href, label: pv.label }, "Previous section"); arrow(nextA, nx && { href: nx.href, label: nx.label }, "Next section");
  }
  function buildTocList() {
    list.innerHTML = "";
    var h = document.createElement("div"); h.className = "jr-act"; h.textContent = tocName(); list.appendChild(h);
    secs.forEach(function (x) { var a = document.createElement("a"); a.href = x.href; a.textContent = x.label; a.setAttribute("data-sec", x.id); list.appendChild(a); });
  }
  function buildList() {
    if (TD) { buildTocList(); return; }
    list.innerHTML = "";
    var act = null;
    if (chapters.length && chapters[0].page) {
      var tl = tabs();
      if (tl.length) { var h0 = document.createElement("div"); h0.className = "jr-act"; h0.textContent = seriesName(); list.appendChild(h0); }
      tl.forEach(function (t) { var a = document.createElement("a"); a.href = t.href; a.textContent = t.label; if (t.on) a.className = "on"; list.appendChild(a); });
    }
    chapters.forEach(function (ch) {
      if (ch.page) return;
      if (ch.act !== act) { act = ch.act; var h = document.createElement("div"); h.className = "jr-act"; h.textContent = "Act " + act; list.appendChild(h); }
      var a = document.createElement("a"); a.href = "#" + ch.slug; a.textContent = ch.label; a.setAttribute("data-jr", ch.slug); list.appendChild(a);
    });
    var more = document.createElement("div"); more.className = "jr-more"; more.textContent = GW ? "Journals" : "Private journals"; more.hidden = !GW;
    list.appendChild(more);
    if (GW) { var home = document.createElement("a"); home.className = "jr-home"; home.href = "/journal/"; home.textContent = "The Journal"; list.appendChild(home); }
  }
  /* Private journals the viewer may see: copies of the rail's links (same private/data-owner
     gating; vis-gate.js may reveal more after load, so refreshed on every open). */
  function refreshMore() {
    var more = list.querySelector(".jr-more"); if (!more) return;
    Array.prototype.forEach.call(list.querySelectorAll("a.jr-pj"), function (a) { a.remove(); });
    var any = GW;
    Array.prototype.forEach.call(document.querySelectorAll('aside.toc .toc-list a[href]:not([href^="#"]):not([data-jc]):not([data-gwt])'), function (src) {
      var a = src.cloneNode(true);
      a.removeAttribute("style"); a.classList.add("jr-pj");
      list.appendChild(a);
      if (getComputedStyle(a).display !== "none") any = true;
    });
    more.hidden = !any;
  }

  /* ---------- background slideshow ---------- */
  var reduced = window.matchMedia("(prefers-reduced-motion: reduce)"), phoneMQ = window.matchMedia("(max-width: 800px)");
  var slides = [], slide = 0, timer = 0, INTERVAL = 10000;
  function setSlide(i, fast) {
    slide = i;
    markDots();
    showArt(slides[i] || null, fast);
    var nx = slides[(i + 1) % slides.length];
    if (nx && slides.length > 1) { var im = new Image(); im.src = srcOf(nx); } /* warm the next picture */
    queue();
  }
  var warm = [];
  /* load the first art of the next and previous chapter ahead of a click (same sizes the layer asks for) */
  function warmNeighbours() {
    warm = [];
    [chapters[cur.pos - 1], chapters[cur.pos + 1]].forEach(function (ch) {
      var a = ch && ch.arts[0]; if (!a) return;
      var src = srcOf(a), im = new Image();
      if (window.eloraeImg && /^\//.test(src)) window.eloraeImg.set(im, src, BG); else im.src = src;
      warm.push(im);
    });
  }
  function startShow() {
    clearInterval(timer); timer = 0;
    var seen = {};
    slides = (cur ? cur.arts : []).filter(function (a) { var k = srcOf(a); if (!k || seen[k]) return false; seen[k] = 1; return true; });
    slide = 0; held = -1;
    buildDots();
    setSlide(0, true);
    warmNeighbours();
    arm();
  }
  /* the 10s cycle; it waits while the caption control is open and starts a fresh 10s after a step or when the control closes */
  function arm() {
    clearInterval(timer); timer = 0;
    if (slides.length > 1) timer = setInterval(function () {
      if (document.hidden || editing() || reduced.matches || capOpen) return;
      setSlide((slide + 1) % slides.length);
    }, INTERVAL);
  }
  /* ---------- caption control (jr7) ---------- */
  var capOpen = false, capTouch = false, capLeaveT = 0, held = -1, heldY = 0;
  function buildDots() {
    cDots.textContent = "";
    var n = slides.length;
    if (n < 2) return;
    if (n > 12) { var ct = el("span", "jr-ccount"); ct.setAttribute("aria-live", "polite"); cDots.appendChild(ct); return; }
    slides.forEach(function (a, i) {
      var b = el("button", "jr-cd"); b.type = "button";
      b.setAttribute("aria-label", "Show background " + (i + 1) + " of " + n + (a.cap ? ": " + a.cap : "")); b.title = a.cap || "";
      b.addEventListener("click", function () { pick(i); });
      cDots.appendChild(b);
    });
  }
  function markDots() {
    var ds = cDots.children;
    if (slides.length > 12 && ds[0]) { ds[0].textContent = (slide + 1) + " / " + slides.length; return; }
    for (var i = 0; i < ds.length; i++) { var on = i === slide; ds[i].classList.toggle("on", on); if (on) ds[i].setAttribute("aria-current", "true"); else ds[i].removeAttribute("aria-current"); }
  }
  function pick(i) {
    if (slides.length < 2) return;
    i = (i + slides.length) % slides.length;
    if (reduced.matches) { held = i; heldY = window.scrollY || 0; }
    setSlide(i, true); arm();
  }
  function setCapOpen(on, touch) {
    clearTimeout(capLeaveT);
    if (on && (capUI.classList.contains("jr-capoff") || editing())) return;
    var was = capOpen;
    capOpen = !!on; capTouch = !!(on && touch);
    root.classList.toggle("jr-capfx", capOpen); capUI.classList.toggle("on", capOpen);
    if (capOpen) { root.classList.add("jr-capfx-t"); capUI.style.setProperty("--jr-caph", cap.offsetHeight + "px"); }
    else if (was) arm();
  }
  function capLeave() {
    clearTimeout(capLeaveT);
    capLeaveT = setTimeout(function () { if (!capTouch && !capUI.querySelector(":focus-visible")) setCapOpen(false); }, 280);
  }
  cPrev.addEventListener("click", function () { pick(slide - 1); });
  cNext.addEventListener("click", function () { pick(slide + 1); });
  [cap, capUI].forEach(function (n) {
    n.addEventListener("pointerenter", function (e) { if (e.pointerType === "mouse") setCapOpen(true, false); });
    n.addEventListener("pointerleave", function (e) { if (e.pointerType === "mouse") capLeave(); });
  });
  cap.addEventListener("pointerdown", function (e) { if (e.pointerType !== "mouse") setCapOpen(!capOpen, true); }); /* touch / pen: a tap opens or closes it */
  capUI.addEventListener("focusin", function () { setCapOpen(true, false); });
  capUI.addEventListener("focusout", function (e) { if (!e.relatedTarget || !capUI.contains(e.relatedTarget)) capLeave(); });
  document.addEventListener("pointerdown", function (e) { if (capOpen && !cap.contains(e.target) && !capUI.contains(e.target)) setCapOpen(false); }, true);
  window.addEventListener("scroll", function () { if (capOpen && capTouch) setCapOpen(false); }, { passive: true });
  document.addEventListener("keydown", function (e) { if (e.key === "Escape" && capOpen) { setCapOpen(false); var f = capUI.contains(document.activeElement) ? document.activeElement : null; if (f) f.blur(); } });
  if (reduced.addEventListener) reduced.addEventListener("change", queue);

  /* ---------- scrolling ---------- */
  var raf = 0;
  function update() {
    raf = 0;
    if (!cur || editing() || !root.classList.contains("jr")) return;
    var y = window.scrollY || 0, h = window.innerHeight || 1, max = root.scrollHeight - h;
    var heroT = clamp(y / (h * 0.34));
    root.style.setProperty("--jr-hero", (1 - heroT).toFixed(3));
    veil.style.opacity = (clamp(y / (h * 0.75)) * 0.72).toFixed(3);
    if (reduced.matches && slides.length > 1) {
      /* reduced motion: no timed cycling; the picture follows how far you have read */
      if (held >= 0 && Math.abs(y - heldY) > 40) held = -1; /* a step you picked stays until you scroll on */
      var k = held >= 0 ? held : Math.min(slides.length - 1, Math.floor((max > 0 ? clamp(y / max) : 0) * slides.length));
      if (k !== slide) setSlide(k);
    }
    topfade.style.opacity = clamp((y - h * 0.35) / (h * 0.3)).toFixed(2);
    if (TD) syncSec();
    /* caption (jr7): stays at full strength while reading, on every page and size; hidden when this background has none.
       With 2+ backgrounds it takes the pointer (hover / tap) to open the background control. */
    var c = slides[slide] ? slides[slide].cap : "";
    if (c && cap.textContent !== c) cap.textContent = c;
    cap.style.opacity = c ? "0.92" : "0";
    var live = !!c && slides.length > 1;
    cap.classList.toggle("jr-cap-live", live);
    capUI.classList.toggle("jr-capoff", !live);
    if (!live && capOpen) setCapOpen(false);
    else if (capOpen) capUI.style.setProperty("--jr-caph", cap.offsetHeight + "px");
  }
  function queue() { if (!raf) raf = requestAnimationFrame(update); }

  /* ---------- choosing a chapter ---------- */
  var userMoved = false;
  /* Codex / Atlas pages keep their own #section anchors: land on the section, not the top */
  function hashTarget() {
    if (!RP || !location.hash || location.hash.length < 2) return null;
    var id = location.hash.slice(1); try { id = decodeURIComponent(id); } catch (e) {}
    var t = document.getElementById(id);
    if (t) t.scrollIntoView();
    return t;
  }
  function go(slug, how) {
    var ch = bySlug[slug] || chapters[0];
    if (!ch) return;
    cur = ch;
    if (how === "push") { try { history.pushState(null, "", "#" + ch.slug); } catch (e) { location.hash = ch.slug; } }
    render();
    if (!hashTarget()) window.scrollTo(0, 0);
    dd.open = false;
  }
  function fromHash() {
    var h = (location.hash || "").replace(/^#\/?(journal\/)?/, "");
    try { h = decodeURIComponent(h); } catch (e) {}
    return bySlug[h] ? h : "";
  }
  function start() {
    scan(); readToc();
    root.classList.toggle("jr-tdd", TD); nav.classList.toggle("jr-tdd", TD);
    if (!chapters.length) { root.classList.remove("jr"); dyn.textContent = ""; done(); return false; }
    buildList();
    root.classList.add("jr");
    setMast();
    return true;
  }

  document.addEventListener("click", function (e) {
    if (editing() || !root.classList.contains("jr")) return;
    var a = e.target.closest && e.target.closest('a[href^="#"]');
    if (a) {
      var s = a.getAttribute("href").slice(1);
      if (bySlug[s] && !e.metaKey && !e.ctrlKey && !e.shiftKey) { e.preventDefault(); go(s, cur && cur.slug === s ? "none" : "push"); return; }
    }
    if (dd.open && !dd.contains(e.target)) dd.open = false;
  });
  dd.addEventListener("toggle", function () { if (dd.open) { refreshMore(); var on = list.querySelector("a.on"); if (on) list.scrollTop = on.offsetTop - list.clientHeight / 2 + on.offsetHeight / 2; } });
  document.addEventListener("keydown", function (e) { if (e.key === "Escape" && dd.open) { dd.open = false; sum.focus(); } });
  cue.addEventListener("click", function () {
    var top = main.getBoundingClientRect().top + window.scrollY - (parseFloat(getComputedStyle(root).getPropertyValue("--jr-mast")) || 0) - 70;
    window.scrollTo({ top: Math.max(0, top), behavior: "smooth" });
  });
  function onNav() {
    if (RP) return;
    if (editing() || !root.classList.contains("jr")) return;
    var s = fromHash();
    if (s && cur && s === cur.slug) return;
    go(s || (chapters[0] && chapters[0].slug), "none");
    requestAnimationFrame(function () { window.scrollTo(0, 0); });
  }
  window.addEventListener("popstate", onNav);
  window.addEventListener("hashchange", onNav);
  window.addEventListener("scroll", queue, { passive: true });
  window.addEventListener("resize", function () { setMast(); queue(); });
  ["wheel", "touchstart", "keydown"].forEach(function (t) { window.addEventListener(t, function () { userMoved = true; }, { passive: true, once: true }); });
  /* Codex: a pick from the list or an arrow is the section to show even where the page ends before it can reach the line */
  ["wheel", "touchstart", "mousedown", "keydown"].forEach(function (t) { window.addEventListener(t, function () { tocJump = ""; }, { passive: true }); });
  document.addEventListener("click", function (e) {
    if (!TD || editing()) return;
    var a = e.target.closest && e.target.closest(".jr-nav a[href^='#']");
    if (!a) return;
    tocJump = a.getAttribute("href").slice(1); dd.open = false; queue();
  }, true);
  if (location.hash.length > 1) { try { tocJump = decodeURIComponent(location.hash.slice(1)); } catch (e) { tocJump = location.hash.slice(1); } }

  /* Content changed (editor save, page swap): re-read the chapters, keep the one being read. */
  var rescanT = 0;
  function rescan() {
    clearTimeout(rescanT);
    rescanT = setTimeout(function () {
      if (editing()) return;
      var keep = cur && cur.slug;
      if (!start()) return;
      cur = bySlug[keep] || chapters[0];
      render();
    }, 60);
  }
  new MutationObserver(function () { if (!editing()) rescan(); }).observe(main, { childList: true });
  window.addEventListener("elorae-content-swapped", rescan);

  /* Edit mode: the classic Journal comes back (CSS); land on the chapter being read. */
  var wasEditing = editing();
  new MutationObserver(function () {
    var now = editing();
    if (now === wasEditing) return;
    wasEditing = now;
    if (now) {
      dd.open = false; clearInterval(timer); timer = 0; setCapOpen(false);
      var hd = cur && cur.head;
      if (hd && hd.isConnected) requestAnimationFrame(function () { hd.scrollIntoView({ block: "start" }); });
    } else {
      var keep = cur && cur.slug;
      if (!start()) return;
      cur = bySlug[keep] || chapters[0];
      render();
      requestAnimationFrame(function () {
        if (RP) { queue(); return; }
        var t = !cur.head ? 0 : cur.head.getBoundingClientRect().top + window.scrollY - (parseFloat(getComputedStyle(root).getPropertyValue("--jr-mast")) || 0) - 70;
        window.scrollTo(0, Math.max(0, t));
        queue();
      });
    }
  }).observe(root, { attributes: true, attributeFilter: ["class"] });

  setMast();
  if (window.ResizeObserver && mast) new ResizeObserver(function () { setMast(); queue(); }).observe(mast);
  if (start()) {
    var first = fromHash();
    go(first || chapters[0].slug, "none");
    /* the browser jumps to #iii-xlvii on load; a chapter link opens on its art */
    var reset = function () { if (RP) { setMast(); queue(); return; } if (!userMoved && fromHash() && !editing()) window.scrollTo(0, 0); setMast(); queue(); };
    document.addEventListener("DOMContentLoaded", reset);
    window.addEventListener("load", function () { reset(); setTimeout(reset, 60); });
    done();
  }
})();
