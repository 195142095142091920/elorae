/* Journal "Rise" (jr1, Dec 8 2026). See journal-rise.css for the look.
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
  var RE = /^\s*Act\s+([IVXLCDM]+)\s*,\s*Chapter\s+([IVXLCDM]+)\s*$/i;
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
    return { el: n, img: im, cap: cap, capEl: capEl };
  }
  function scan() {
    var kids = main.children, list = [], c = null, seen = {};
    for (var i = 0; i < kids.length; i++) {
      var n = kids[i], m = /^H[12]$/.test(n.tagName) ? RE.exec(n.textContent) : null;
      if (m) {
        var slug = n.id || (m[1] + "-" + m[2]).toLowerCase();
        while (seen[slug]) slug += "-b";
        seen[slug] = 1;
        c = { head: n, idx: i + 1, start: list.length ? i + 1 : 1, end: i + 1, slug: slug, act: m[1].toUpperCase(), num: m[2].toUpperCase(),
              key: roman(m[1]) * 10000 + roman(m[2]), arts: [], order: list.length };
        list.push(c);
      } else if (c) {
        c.end = i + 1;
        var a = artOf(n);
        if (a) { a.idx = i + 1; a.capIdx = a.capEl ? i + 2 : 0; c.arts.push(a); }
      }
    }
    /* Newest first (the dropdown order), whatever order the page is in. */
    list.sort(function (a, b) { return b.key - a.key || a.order - b.order; });
    chapters = list; bySlug = {};
    list.forEach(function (ch, i) { ch.pos = i; ch.label = ch.act + ". " + ch.num; bySlug[ch.slug] = ch; });
  }

  /* ---------- the built UI (outside main.read, data-ee-ui) ---------- */
  var dyn = document.createElement("style"); dyn.id = "jr-dyn"; document.head.appendChild(dyn);
  var stage = el("div", "jr-ui jr-stage");
  var arts = [el("img", "jr-art"), el("img", "jr-art")];
  arts.forEach(function (im) { im.alt = ""; im.setAttribute("aria-hidden", "true"); im.decoding = "async"; stage.appendChild(im); });
  var vig = el("div", "jr-vig"), veil = el("div", "jr-veil");
  stage.appendChild(vig); stage.appendChild(veil);
  var topfade = el("div", "jr-ui jr-topfade");
  var prog = el("div", "jr-ui jr-progress", "<i></i>"), progBar = prog.firstChild;
  var nav = el("nav", "jr-ui jr-nav"); nav.setAttribute("aria-label", "Journal chapters");
  var prevA = el("a", "jr-arrow jr-prev", ARROW_L), nextA = el("a", "jr-arrow jr-next", ARROW_R);
  prevA.rel = "prev"; nextA.rel = "next";
  var dd = el("details", "jr-dd"), sum = el("summary", ""), list = el("div", "jr-list");
  sum.setAttribute("aria-label", "Choose chapter");
  dd.appendChild(sum); dd.appendChild(list);
  nav.appendChild(prevA); nav.appendChild(dd); nav.appendChild(nextA);
  var hero = el("header", "jr-ui jr-hero");
  var kicker = el("div", "jr-kicker"), title = el("div", "jr-title"), cue = el("button", "jr-cue", "<span>Scroll to read</span>" + '<svg viewBox="0 0 20 12" aria-hidden="true"><path d="m2 2 8 8 8-8"/></svg>');
  cue.type = "button";
  hero.appendChild(kicker); hero.appendChild(title); hero.appendChild(cue);
  var cap = el("div", "jr-ui jr-cap"); cap.setAttribute("aria-hidden", "true");
  var foot = el("nav", "jr-ui jr-foot"); foot.setAttribute("aria-label", "Chapter navigation");
  var body = document.body;
  body.insertBefore(stage, body.firstChild);
  var mast = document.querySelector(".mast");
  /* fixed pieces + the opening, right before the column (aside.toc and #section-bar are hidden while Rise is on) */
  [topfade, prog, nav, hero].forEach(function (n) { main.parentNode.insertBefore(n, main); });
  body.appendChild(cap);
  main.parentNode.insertBefore(foot, main.nextSibling);

  function setMast() {
    var b = mast ? Math.max(0, Math.round(mast.getBoundingClientRect().bottom)) : 0;
    root.style.setProperty("--jr-mast", b + "px");
  }

  /* ---------- art layers ---------- */
  var BG = { sizes: "(max-aspect-ratio: 7/3) 234vh, 100vw", min: 640, max: 2560, fallback: 1920 };
  var front = 0, want = null;
  function srcOf(a) {
    var im = a.img, s = im.getAttribute("data-eimg-orig") || im.getAttribute("src") || "";
    if (im.getAttribute("data-ee-raw") || im.getAttribute("data-eimg-fell")) return im.currentSrc || im.src;
    return window.eloraeImg ? window.eloraeImg.orig(s) : s;
  }
  function showArt(a) {
    var src = a ? srcOf(a) : "";
    stage.classList.toggle("jr-noart", !src);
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
    css += P + ":nth-child(" + cur.idx + "){font-size:calc(22px * var(--fs,1.5094))!important;font-style:normal!important;text-align:center;margin-top:0!important;margin-bottom:26px!important;" +
      "padding:0 0 16px!important;border-top:0!important;border-bottom:1px solid rgba(243,238,230,.18)!important;text-shadow:0 1px 14px rgba(0,0,0,.9)}";
    cur.arts.forEach(function (a, i) {
      var sel = P + ":nth-child(" + a.idx + ")";
      if (i === 0) {
        css += sel + (a.capIdx ? "," + P + ":nth-child(" + a.capIdx + ")" : "") + "{display:none!important}";
      } else {
        css += sel + "{position:relative;height:74vh;height:74svh;max-width:none!important;margin:0 calc(-1 * var(--jr-pad,24px))!important;padding:0!important;pointer-events:none}";
        css += sel + " > *{visibility:hidden!important}";
        if (a.capIdx) css += P + ":nth-child(" + a.capIdx + "){display:none!important}";
      }
    });
    dyn.textContent = css;
    var hero0 = cur.arts[0];
    kicker.textContent = "Act " + cur.act;
    title.textContent = "Chapter " + cur.num;
    sum.textContent = cur.label;
    var older = chapters[cur.pos + 1], newer = chapters[cur.pos - 1];
    arrow(prevA, older, "Previous chapter"); arrow(nextA, newer, "Next chapter");
    foot.innerHTML = "";
    if (older) foot.appendChild(link(older, "jr-earlier", "\u2039\u2002" + older.label, "Previous chapter, " + older.label));
    if (newer) foot.appendChild(link(newer, "jr-later", newer.label + "\u2002\u203a", "Next chapter, " + newer.label));
    Array.prototype.forEach.call(list.querySelectorAll("a[data-jr]"), function (a) {
      var on = a.getAttribute("data-jr") === cur.slug;
      a.classList.toggle("on", on); if (on) a.setAttribute("aria-current", "true"); else a.removeAttribute("aria-current");
    });
    showArt(hero0 || null);
    update();
  }
  function link(ch, cls, text, label) {
    var a = document.createElement("a"); a.className = cls; a.href = "#" + ch.slug; a.textContent = text; a.setAttribute("aria-label", label); return a;
  }
  function arrow(a, ch, word) {
    if (ch) { a.href = "#" + ch.slug; a.setAttribute("data-tip", ch.label); a.setAttribute("aria-label", word + ", " + ch.label); a.classList.remove("jr-dis"); a.removeAttribute("aria-disabled"); a.removeAttribute("tabindex"); }
    else { a.removeAttribute("href"); a.removeAttribute("data-tip"); a.setAttribute("aria-label", word); a.classList.add("jr-dis"); a.setAttribute("aria-disabled", "true"); a.tabIndex = -1; }
  }
  function buildList() {
    list.innerHTML = "";
    var act = null;
    chapters.forEach(function (ch) {
      if (ch.act !== act) { act = ch.act; var h = document.createElement("div"); h.className = "jr-act"; h.textContent = "Act " + act; list.appendChild(h); }
      var a = document.createElement("a"); a.href = "#" + ch.slug; a.textContent = ch.label; a.setAttribute("data-jr", ch.slug); list.appendChild(a);
    });
    var more = document.createElement("div"); more.className = "jr-more"; more.textContent = "Private journals"; more.hidden = true;
    list.appendChild(more);
  }
  /* Private journals the viewer may see: copies of the rail's links (same private/data-owner
     gating; vis-gate.js may reveal more after load, so refreshed on every open). */
  function refreshMore() {
    var more = list.querySelector(".jr-more"); if (!more) return;
    Array.prototype.forEach.call(list.querySelectorAll("a.jr-pj"), function (a) { a.remove(); });
    var any = false;
    Array.prototype.forEach.call(document.querySelectorAll('aside.toc .toc-list a[href]:not([href^="#"])'), function (src) {
      var a = src.cloneNode(true);
      a.removeAttribute("style"); a.classList.add("jr-pj");
      list.appendChild(a);
      if (getComputedStyle(a).display !== "none") any = true;
    });
    more.hidden = !any;
  }

  /* ---------- scrolling ---------- */
  var raf = 0;
  function update() {
    raf = 0;
    if (!cur || editing() || !root.classList.contains("jr")) return;
    var y = window.scrollY || 0, h = window.innerHeight || 1, max = root.scrollHeight - h;
    var heroT = clamp(y / (h * 0.34));
    root.style.setProperty("--jr-hero", (1 - heroT).toFixed(3));
    var near = 1, active = cur.arts[0] || null, win = null;
    for (var i = 1; i < cur.arts.length; i++) {
      var r = cur.arts[i].el.getBoundingClientRect();
      if (!r.height) continue;
      var d = Math.abs(r.top + r.height / 2 - h / 2) / (h * 0.55);
      if (d < near) { near = d; win = cur.arts[i]; }
      if (r.top < h * 0.8) active = cur.arts[i];
    }
    near = clamp(near);
    var base = clamp(y / (h * 0.75)) * 0.84;
    veil.style.opacity = (base * (0.1 + 0.9 * near)).toFixed(3);
    topfade.style.opacity = clamp((y - h * 0.35) / (h * 0.3)).toFixed(2);
    progBar.style.width = (max > 0 ? clamp(y / max) * 100 : 0).toFixed(2) + "%";
    showArt(active);
    var c = "", o = 0;
    if (heroT < 1 && cur.arts[0]) { c = cur.arts[0].cap; o = 1 - heroT; }
    else if (win && near < 0.6) { c = win.cap; o = 1 - near / 0.6; }
    if (cap.textContent !== c && c) cap.textContent = c;
    cap.style.opacity = c ? o.toFixed(2) : "0";
  }
  function queue() { if (!raf) raf = requestAnimationFrame(update); }

  /* ---------- choosing a chapter ---------- */
  var userMoved = false;
  function go(slug, how) {
    var ch = bySlug[slug] || chapters[0];
    if (!ch) return;
    cur = ch;
    if (how === "push") { try { history.pushState(null, "", "#" + ch.slug); } catch (e) { location.hash = ch.slug; } }
    render();
    window.scrollTo(0, 0);
    dd.open = false;
  }
  function fromHash() {
    var h = (location.hash || "").replace(/^#\/?(journal\/)?/, "");
    try { h = decodeURIComponent(h); } catch (e) {}
    return bySlug[h] ? h : "";
  }
  function start() {
    scan();
    if (!chapters.length) { root.classList.remove("jr"); dyn.textContent = ""; done(); return false; }
    buildList();
    root.classList.add("jr");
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
      dd.open = false;
      var hd = cur && cur.head;
      if (hd && hd.isConnected) requestAnimationFrame(function () { hd.scrollIntoView({ block: "start" }); });
    } else {
      var keep = cur && cur.slug;
      if (!start()) return;
      cur = bySlug[keep] || chapters[0];
      render();
      requestAnimationFrame(function () {
        var t = cur.head.getBoundingClientRect().top + window.scrollY - (parseFloat(getComputedStyle(root).getPropertyValue("--jr-mast")) || 0) - 70;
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
    var reset = function () { if (!userMoved && fromHash() && !editing()) window.scrollTo(0, 0); setMast(); queue(); };
    document.addEventListener("DOMContentLoaded", reset);
    window.addEventListener("load", function () { reset(); setTimeout(reset, 60); });
    done();
  }
})();
