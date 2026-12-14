/* Elorae edit mode: shared config, session storage and GitHub API helpers.
   The ONLY credential is the editor's own fine-grained token, pasted by them and kept in
   their browser (sessionStorage, or localStorage if they tick "remember"). It is sent
   only to api.github.com. Nothing secret is stored in the repository. */
(function () {
  "use strict";
  if (window.EloraeEdit) return;
  var REPO = "195142095142091920/elorae";
  var BRANCH = "main";
  var API = "https://api.github.com";
  var KEY = "elorae-edit-session";

  function siteRoot() {
    var s = document.querySelector('script[src*="edit/edit.js"]') || document.querySelector('script[src*="edit/core.js"]');
    var u = s ? new URL(s.getAttribute("src"), location.href) : new URL(location.href);
    return new URL("../", u).href; // edit/edit.js -> site root
  }
  var ROOT = siteRoot();

  function pagePath() {
    var rootPath = new URL(ROOT).pathname;
    var p = location.pathname;
    if (p.indexOf(rootPath) === 0) p = p.slice(rootPath.length);
    p = decodeURIComponent(p);
    if (p === "" || /\/$/.test(p)) p += "index.html";
    else if (!/\.[a-z0-9]+$/i.test(p)) p += ".html"; // pretty URL /journal -> journal.html
    return p;
  }

  var LINKED_KEY = "elorae-gh-linked";
  function markLinked(person, login) {
    try {
      var raw = localStorage.getItem(LINKED_KEY);
      var o = raw ? JSON.parse(raw) : {};
      if (!o || typeof o !== "object") o = {};
      if (person) o[String(person).toLowerCase()] = 1;
      if (login) o["@" + String(login).toLowerCase()] = 1;
      localStorage.setItem(LINKED_KEY, JSON.stringify(o));
    } catch (e) {}
  }
  /* Owner GitHub login → person (and reverse) for Connect / Edit identity. */
  var LOGIN_PERSON = { "195142095142091920": "devin" };
  function personAliases(who) {
    var out = [], seen = {};
    function add(x) {
      x = String(x || "").toLowerCase();
      if (!x || seen[x]) return;
      seen[x] = 1; out.push(x);
    }
    add(who);
    var w = String(who || "").toLowerCase();
    if (LOGIN_PERSON[w]) add(LOGIN_PERSON[w]);
    Object.keys(LOGIN_PERSON).forEach(function (login) {
      if (LOGIN_PERSON[login] === w) add(login);
    });
    return out;
  }
  function wasLinked(who) {
    try {
      var raw = localStorage.getItem(LINKED_KEY);
      var o = raw ? JSON.parse(raw) : null;
      if (!o || typeof o !== "object") return false;
      if (!who) return Object.keys(o).length > 0;
      var aliases = personAliases(who), i, a;
      for (i = 0; i < aliases.length; i++) {
        a = aliases[i];
        if (o[a] || o["@" + a]) return true;
      }
      return false;
    } catch (e) { return false; }
  }
  function normalizeToken(t) {
    t = String(t || "").replace(/^\uFEFF/, "").replace(/^Bearer\s+/i, "").replace(/\s+/g, "");
    return t;
  }
  function looksLikeToken(t) {
    t = normalizeToken(t);
    return /^(ghp_|github_pat_|gho_|ghu_|ghs_)/.test(t);
  }
  function readPhraseWho() {
    try {
      var m = document.cookie.match(/(?:^|;\s*)elorae-login=([a-z]+)/);
      if (m) return m[1];
    } catch (e) {}
    try {
      var m2 = document.cookie.match(/(?:^|;\s*)elorae-seal=([a-z]+)/);
      if (m2) return m2[1];
    } catch (e2) {}
    try {
      return localStorage.getItem("elorae-login") || localStorage.getItem("elorae-seal") || "";
    } catch (e3) { return ""; }
  }
  /* Recover a Connect token even if JSON is partial or under a legacy shape. */
  function parseSessionRaw(raw) {
    if (raw == null || raw === "") return null;
    /* Bare token string stored by an older path. */
    if (typeof raw === "string" && looksLikeToken(raw)) {
      var bare = { token: normalizeToken(raw), login: "", remember: true };
      var whoBare = String(readPhraseWho() || "").toLowerCase();
      if (whoBare === "devin") bare.login = "195142095142091920";
      if (!bare.login) return null;
      bare.person = LOGIN_PERSON[bare.login] || whoBare || "";
      return bare;
    }
    var s;
    try { s = JSON.parse(raw); } catch (e) { return null; }
    /* Double-encoded JSON string from older helpers. */
    if (typeof s === "string") {
      if (looksLikeToken(s)) {
        return parseSessionRaw(JSON.stringify({ token: normalizeToken(s) }));
      }
      try { s = JSON.parse(s); } catch (e3) { return null; }
    }
    if (!s || typeof s !== "object") return null;
    var token = normalizeToken(s.token || s.access_token || s.ghToken || s.githubToken || s.pat || "");
    if (!looksLikeToken(token)) return null;
    var login = s.login || s.user || s.username || s.ghLogin || "";
    if (!login) {
      var person = String(s.person || "").toLowerCase();
      Object.keys(LOGIN_PERSON).forEach(function (gh) {
        if (!login && LOGIN_PERSON[gh] === person) login = gh;
      });
    }
    if (!login) {
      var who = String(readPhraseWho() || "").toLowerCase();
      if (who === "devin") login = "195142095142091920";
    }
    if (!login) return null;
    s.token = token;
    s.login = login;
    if (!s.person) s.person = LOGIN_PERSON[String(login).toLowerCase()] || s.person || "";
    return s;
  }
  /* Scan every LS/SS key for a leftover Connect token (pre-flag Connect, odd keys). */
  function salvageFromStore(store) {
    if (!store) return null;
    var i, k, raw, s, found = null;
    try {
      for (i = 0; i < store.length; i++) {
        k = store.key(i);
        if (!k) continue;
        try { raw = store.getItem(k); } catch (e) { continue; }
        s = parseSessionRaw(raw);
        if (s && s.token) {
          /* Prefer keys that look edit/github related; otherwise keep first hit. */
          if (/elorae|edit|github|gh|seal|token|session/i.test(k)) return s;
          if (!found) found = s;
        }
        /* Nested JSON: { session: {...} } or arrays. */
        try {
          var obj = JSON.parse(raw);
          if (obj && typeof obj === "object" && !Array.isArray(obj)) {
            var nest = parseSessionRaw(JSON.stringify(obj.session || obj.edit || obj.github || obj.data || obj));
            if (nest && nest.token) {
              if (/elorae|edit|github|gh|seal|token|session/i.test(k)) return nest;
              if (!found) found = nest;
            }
          }
        } catch (eNest) {}
      }
    } catch (eLoop) {}
    return found;
  }
  function salvageAnyToken() {
    var s = salvageFromStore(typeof localStorage !== "undefined" ? localStorage : null)
      || salvageFromStore(typeof sessionStorage !== "undefined" ? sessionStorage : null);
    if (!s) return null;
    try {
      s.remember = true;
      var healed = JSON.stringify(s);
      localStorage.setItem(KEY, healed);
      sessionStorage.setItem(KEY, healed);
      stampSessionLinked(s);
    } catch (e) {}
    return s;
  }
  function stampSessionLinked(s) {
    if (!s) return;
    var person = s.person || LOGIN_PERSON[String(s.login || "").toLowerCase()] || "";
    markLinked(person, s.login);
    /* Also stamp the phrase identity currently signed in (login Connect → Edit reuse). */
    try {
      var who = readPhraseWho();
      if (who) markLinked(who, s.login);
      if (String(who).toLowerCase() === "devin" || person === "devin") {
        markLinked("devin", s.login);
        markLinked("195142095142091920", s.login);
      }
    } catch (e) {}
  }
  var session = {
    get: function () {
      var ls = null, ss = null;
      try { ls = localStorage.getItem(KEY); } catch (e) {}
      try { ss = sessionStorage.getItem(KEY); } catch (e) {}
      /* Parse each store on its own. A non-null but invalid LS value (tombstone,
         partial JSON, cleared token) must NOT shadow a good SS Connect token —
         the old `parse(ls || ss)` path did, which re-opened Make-token after login Connect. */
      var sLs = parseSessionRaw(ls);
      var sSs = parseSessionRaw(ss);
      var s = sLs || sSs;
      /* Named key empty/corrupt — scan the whole browser store for a leftover Connect. */
      if (!s) s = salvageAnyToken();
      if (!s) return null;
      /* Both valid: prefer remembered localStorage over a tab-only copy. */
      if (sLs && sSs) s = sLs;
      /* Heal storage: always persist the winner to both so Edit / login agree. */
      try {
        s.remember = true;
        var healed = JSON.stringify(s);
        localStorage.setItem(KEY, healed);
        sessionStorage.setItem(KEY, healed);
      } catch (e) {}
      /* Every successful read re-stamps linked (migrates Connect from before elorae-gh-linked). */
      stampSessionLinked(s);
      return s;
    },
    set: function (s) {
      try {
        /* Connect is permanent on this device — always persist so Edit never re-prompts. */
        if (s && s.token) s.token = normalizeToken(s.token);
        s.remember = true;
        var raw = JSON.stringify(s);
        sessionStorage.setItem(KEY, raw);
        localStorage.setItem(KEY, raw);
        stampSessionLinked(s);
      } catch (e) {}
    },
    clear: function () {
      /* Drop tokens only — permanent linked flag stays so Connect is not re-prompted. */
      try { sessionStorage.removeItem(KEY); localStorage.removeItem(KEY); } catch (e) {}
      /* Signing out also forgets any just-saved page copies kept for instant reloads (recent.js). */
      try { localStorage.removeItem("elorae-edit-recent"); if (window.indexedDB) indexedDB.deleteDatabase("elorae-edit-recent-img"); } catch (e2) {}
    },
    wasLinked: wasLinked,
    markLinked: markLinked,
    personAliases: personAliases,
    salvage: salvageAnyToken,
    dropTabSession: function () {
      try { sessionStorage.removeItem(KEY); } catch (e) {}
    }
  };

  function ApiError(status, message, data) {
    var e = new Error(message || ("GitHub API error " + status));
    e.status = status; e.data = data; return e;
  }

  var TIMEOUTS = { read: 45000, write: 120000 }; // ms; exposed as EloraeEdit.timeouts
  function api(path, opts) {
    opts = opts || {};
    var s = opts.token ? { token: opts.token } : session.get();
    var headers = { "Accept": opts.accept || "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28" };
    if (s && s.token) headers.Authorization = "Bearer " + s.token;
    if (opts.body !== undefined) headers["Content-Type"] = "application/json";
    /* sv1: every GitHub call has a deadline, so a request that never answers ends in a clear error
       instead of leaving the editor on "Saving..." for ever (reads 45 s, writes 120 s: the journal
       is a ~3 MB file, so its blob upload is slow on a weak connection). */
    var method = opts.method || "GET", limit = opts.timeout || (method === "GET" ? TIMEOUTS.read : TIMEOUTS.write);
    var ctl = typeof AbortController === "function" ? new AbortController() : null, timedOut = false, timer = null;
    if (ctl) timer = setTimeout(function () { timedOut = true; try { ctl.abort(); } catch (e) {} }, limit);
    function timeoutErr() {
      var e = ApiError(0, method === "GET"
        ? "GitHub did not answer in time. Nothing was saved. Your changes are still here — press Save again."
        : "GitHub took too long to confirm the save. Your changes are still here — wait a moment and press Save again.");
      e.timeout = true; return e;
    }
    return fetch(API + path, {
      method: method,
      headers: headers,
      body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
      cache: "no-store",
      signal: ctl ? ctl.signal : undefined
    }).then(function (r) {
      var ct = r.headers.get("content-type") || "";
      // ed1: opts.text reads the body as text even when GitHub labels it JSON (the raw media type
      // answers "application/vnd.github.raw+json", so r.json() used to fail on files > 1 MB).
      var p = (!opts.text && /json/.test(ct)) ? r.json() : r.text();
      return p.then(function (data) {
        if (timer) clearTimeout(timer);
        if (!r.ok) throw ApiError(r.status, (data && data.message) || r.statusText, data);
        if (opts.withHeaders) return { data: data, scopes: r.headers.get("x-oauth-scopes") };
        return data;
      }, function () {
        if (timer) clearTimeout(timer);
        if (timedOut) throw timeoutErr();
        if (!r.ok) throw ApiError(r.status, r.statusText);
        return null;
      });
    }, function (err) {
      if (timer) clearTimeout(timer);
      if (timedOut) throw timeoutErr();
      throw err;
    });
  }

  function enc(path) { return path.split("/").map(encodeURIComponent).join("/"); }
  function repoPath(p) { return "/repos/" + REPO + p; }

  function b64EncodeUtf8(str) {
    var bytes = new TextEncoder().encode(str), s = "";
    for (var i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return btoa(s);
  }
  function b64EncodeBytes(u8) {
    var s = "";
    for (var i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000));
    return btoa(s);
  }
  function b64DecodeUtf8(b64) {
    var s = atob(String(b64).replace(/\s+/g, "")), u = new Uint8Array(s.length);
    for (var i = 0; i < s.length; i++) u[i] = s.charCodeAt(i);
    return new TextDecoder().decode(u);
  }

  // Current file at ref -> { sha, text }. Falls back to the raw media type for files > 1 MB.
  function getFile(path, ref) {
    var url = repoPath("/contents/" + enc(path) + "?ref=" + encodeURIComponent(ref || BRANCH));
    return api(url).then(function (d) {
      if (!d || Array.isArray(d) || d.type !== "file") throw ApiError(404, "Not a file: " + path);
      if (d.content && d.encoding === "base64") return { sha: d.sha, text: b64DecodeUtf8(d.content) };
      return api(url, { accept: "application/vnd.github.raw+json", text: true }).then(function (t) {
        if (typeof t !== "string") throw ApiError(502, "Could not read " + path + " from GitHub.");
        return { sha: d.sha, text: t };
      });
    });
  }

  // Directory listing via Contents API -> [{ name, path, type, sha, size }].
  function listDir(path, ref) {
    var url = repoPath("/contents/" + enc(path) + "?ref=" + encodeURIComponent(ref || BRANCH));
    return api(url).then(function (d) {
      if (!Array.isArray(d)) throw ApiError(404, "Not a directory: " + path);
      return d.map(function (e) {
        return { name: e.name, path: e.path, type: e.type, sha: e.sha, size: e.size };
      });
    });
  }

  // Every file path at ref (one recursive tree read) -> [path].
  function listTree(ref) {
    return (ref && /^[0-9a-f]{40}$/.test(ref) ? Promise.resolve(ref) : headSha(ref || BRANCH)).then(function (sha) {
      return api(repoPath("/git/commits/" + sha));
    }).then(function (c) {
      return api(repoPath("/git/trees/" + c.tree.sha + "?recursive=1"));
    }).then(function (t) {
      return (t.tree || []).filter(function (e) { return e.type === "blob"; }).map(function (e) { return e.path; });
    });
  }

  /* sg1 (2026-11-04): stale-page save guard. The page's own file (and its twin copy) is recorded
     at load as the git blob sha of the HTML this browser was served (cache "force-cache", the copy
     the page was built from), plus any copy of it this browser saved in the last minutes
     (recent.js). Every write of those paths (commitFiles / putFile) first checks main's current
     blob: if someone changed it since this page loaded, nothing is written; a small pill shows and
     the page reloads once the site serves the new version. Own saves add their blob sha, so
     consecutive saves in one session pass. */
  function twinOf(p) {
    var m;
    if ((m = /^(.+)\/index\.html$/.exec(p))) return m[1] + ".html";
    if ((m = /^(.+)\.html$/.exec(p)) && !/(^|\/)index$/.test(m[1])) return m[1] + "/index.html";
    return null;
  }
  function blobSha(text) {
    if (!window.crypto || !crypto.subtle || !window.TextEncoder) return Promise.resolve(null);
    var body = new TextEncoder().encode(text), head = new TextEncoder().encode("blob " + body.length + "\0"), all = new Uint8Array(head.length + body.length);
    all.set(head); all.set(body, head.length);
    return crypto.subtle.digest("SHA-1", all).then(function (d) { return Array.prototype.map.call(new Uint8Array(d), function (b) { return ("0" + b.toString(16)).slice(-2); }).join(""); });
  }
  var PAGE = pagePath(), PAGES = [PAGE, twinOf(PAGE)].filter(Boolean), known = {}, staleHit = false;
  function servedText(mode) {
    var ctl = typeof AbortController === "function" ? new AbortController() : null, t = ctl ? setTimeout(function () { try { ctl.abort(); } catch (e) {} }, 30000) : null;
    return fetch(location.pathname + location.search, { cache: mode, credentials: "same-origin", signal: ctl ? ctl.signal : undefined })
      .then(function (r) { return r.ok ? r.text().then(function (x) { if (t) clearTimeout(t); return x; }) : (t && clearTimeout(t), null); }, function () { if (t) clearTimeout(t); return null; });
  }
  // sg2: the copy the page was built from (force-cache) AND a fresh read right now: a browser cache
  // holding an older copy must not make an up-to-date page look stale.
  // lp1 (Dec 14 2026): the two reads wait until the page has loaded and gone idle (or the first guarded write, if
  // sooner), so they no longer compete with the page's own load (3 MB for the Journal). The editor's own recent saves
  // are taken now, before recent.js prunes them.
  var recentTexts = [];
  try { var o = JSON.parse(localStorage.getItem("elorae-edit-recent") || "null"); PAGES.forEach(function (p) { var e = o && o.files && o.files[p]; if (e && typeof e.text === "string") recentTexts.push(e.text); }); } catch (e) {}
  var baselineP = null;
  function baseline() {
    return baselineP || (baselineP = (/\.html$/.test(PAGE) ? Promise.all([servedText("force-cache"), servedText("no-store")]) : Promise.resolve([])).then(function (two) {
      var texts = two.filter(function (x) { return x != null; }), t = texts.length ? texts[0] : null;
      return Promise.all(texts.concat(recentTexts).map(blobSha)).then(function (shas) { shas.forEach(function (x) { if (x) known[x] = 1; }); return t != null; });
    }).catch(function () { return false; }));
  }
  (function () {
    function soon() { (window.requestIdleCallback || function (f) { return setTimeout(f, 200); })(baseline, { timeout: 2000 }); }
    if (document.readyState === "complete") soon(); else window.addEventListener("load", soon, { once: true });
  })();
  function tracked(path) { return PAGES.indexOf(path) >= 0; }
  function stalePill() {
    if (document.getElementById("ee-stale")) return;
    var el = document.createElement("div"); el.id = "ee-stale"; el.className = "ee-toast ee-stale"; el.setAttribute("role", "status"); el.setAttribute("aria-label", "Page updated elsewhere; reloading"); el.setAttribute("data-ee-ui", "1");
    el.innerHTML = '<span class="ee-stale-ic" aria-hidden="true">\u21bb</span><span class="ee-msg">Updated</span>';
    document.body.appendChild(el);
  }
  // Reload once the site serves main's version (deploys lag ~1 min); sg2: reload anyway after 90 s.
  function staleReload(want) {
    var t0 = Date.now(), done = false;
    function go() { if (done) return; done = true; window.EloraeEdit.__reload(); }
    setTimeout(go, 90000);
    (function tick() {
      if (done) return;
      fetch(location.pathname + (location.search ? location.search + "&" : "?") + "ee=" + Date.now(), { cache: "no-store", credentials: "same-origin" })
        .then(function (r) { return r.ok ? r.text() : null; }).then(function (t) { return t == null ? null : blobSha(t); })
        .then(function (sha) {
          if (!want || (sha && want[sha]) || Date.now() - t0 > 90000) { go(); return; }
          setTimeout(tick, 3000);
        }, function () { setTimeout(tick, 3000); });
    })();
  }
  /* sv1: the editor registers hasUnsaved (edit mode open). A stale page that still holds unsaved
     edits is never reloaded behind the person's back (that was the "stuck on Updated, then the browser
     warns the page may reload" hang): the write is refused with a plain message, the edits stay, and the
     guard is not latched, so the next Save (which merges onto the latest main) can go through. */
  var staleApi = { hasUnsaved: null };
  function stale(want) {
    var keep = false;
    try { keep = !!(staleApi.hasUnsaved && staleApi.hasUnsaved()); } catch (e) {}
    if (keep) {
      var se = new Error("This page changed on the site after you opened it, so nothing was saved. Your changes are still here — press Save again.");
      se.stale = true; return Promise.reject(se);
    }
    staleHit = true; window.__eeStale = true; stalePill();
    // sg2: no "Saving…" left on the bar.
    var m = document.querySelector("#ee-bar .ee-msg"); if (m) m.textContent = "";
    staleReload(want);
    return new Promise(function () {}); // never settles: nothing written, no error text; the page reloads
  }
  // [{ path, sha }] current on main -> resolves when safe, or never (stale).
  function guardShas(list) {
    if (staleHit) return new Promise(function () {});
    if (!list.length) return Promise.resolve();
    return baseline().then(function (have) {
      if (!have) return; // could not read what the page was built from: do not block saves
      var bad = list.filter(function (x) { return x.sha && !known[x.sha]; });
      window.__eeStaleInfo = { at: new Date().toISOString(), page: PAGE, known: Object.keys(known), main: list }; // sg2: for diagnosis
      if (!bad.length) return;
      var want = {}; bad.forEach(function (x) { want[x.sha] = 1; });
      return stale(want);
    });
  }
  function guardCommit(files, ref) {
    var mine = files.filter(function (f) { return tracked(f.path) && !f.delete; });
    if (!mine.length) return Promise.resolve();
    return Promise.all(mine.map(function (f) { return getFile(f.path, ref).then(function (x) { return { path: f.path, sha: x.sha }; }, function () { return { path: f.path, sha: null }; }); }))
      .then(guardShas);
  }
  function learn(files) {
    return Promise.all(files.filter(function (f) { return tracked(f.path) && typeof f.text === "string"; }).map(function (f) { return blobSha(f.text).then(function (x) { if (x) known[x] = 1; }); }));
  }

  /* sv1: opts.merged = the caller just read this file at the commit it writes on top of and merged only
     its own edited regions into it (the editor's Save: buildOutput refuses with a conflict if an edited
     region itself changed). Such a write cannot overwrite anyone else's change, so the whole-file
     stale guard does not apply: a push that only touched other parts of the file (a ?v= bump, a new
     chapter elsewhere) no longer blocks the save. */
  function putFile(path, text, sha, message, branch, opts) {
    if (tracked(path) && !(opts && opts.merged)) {
      return guardShas([{ path: path, sha: sha }]).then(function () { return putFile0(path, text, sha, message, branch); })
        .then(function (r) { return learn([{ path: path, text: text }]).then(function () { return r; }); });
    }
    return putFile0(path, text, sha, message, branch);
  }
  function putFile0(path, text, sha, message, branch) {
    var body = { message: message, content: b64EncodeUtf8(text), branch: branch || BRANCH };
    if (sha) body.sha = sha;
    return api(repoPath("/contents/" + enc(path)), { method: "PUT", body: body });
  }

  function headSha(branch) {
    return api(repoPath("/git/ref/heads/" + enc(branch || BRANCH))).then(function (d) { return d.object.sha; });
  }

  // One atomic commit with several files (non-forced ref update => detects concurrent pushes).
  // files: [{ path, text }]. parentSha (optional): the commit the edit was based on; if the
  // branch moved since, GitHub refuses the ref update (422) instead of overwriting.
  /* uo1: a commit that writes or deletes site pages also updates edit/media/usage.json (Gallery
     "Used on"), read at the same parent so a retried save recomputes it. Never blocks a save. */
  function withUsage(files, ref) {
    var U = window.EloraeUsage;
    // Only admins may write edit/** (edit-guard), so player saves leave the manifest alone.
    if (!U || !U.admin || files.some(function (f) { return f.path === U.PATH; }) || !files.some(function (f) { return /\.html$/.test(f.path); })) return Promise.resolve(files);
    return getFile(U.PATH, ref).then(function (f) {
      var t = U.update(f.text, files);
      return t ? files.concat([{ path: U.PATH, text: t }]) : files;
    }).catch(function () { return files; });
  }
  /* al1: a commit that writes the Gallery catalog, usage.json or an article page also refreshes
     autolink.json (site-wide auto-links: article names + Capitalised Gallery tags), read at
     the same parent. Admin saves only: a player renaming their own article is picked up the next
     time Devin saves that article (or by tools/build-autolink.js). Never blocks a save. */
  function withAutolink(files, ref) {
    var A = window.EloraeAutolinkMap, U = window.EloraeUsage;
    if (!A || !U || !U.admin || files.some(function (f) { return f.path === A.PATH; })) return Promise.resolve(files);
    if (!files.some(function (f) { return f.path === A.CATALOG || f.path === A.USAGE || A.slugOf(f.path); })) return Promise.resolve(files);
    function txt(p) {
      for (var i = 0; i < files.length; i++) if (files[i].path === p && !files[i].delete) return Promise.resolve(files[i].text);
      return getFile(p, ref).then(function (f) { return f.text; }, function () { return "{}"; });
    }
    return Promise.all([getFile(A.PATH, ref).then(function (f) { return f.text; }), txt(A.CATALOG), txt(A.USAGE)]).then(function (r) {
      var t = A.update(r[0], files, r[1], r[2]);
      return t ? files.concat([{ path: A.PATH, text: t }]) : files;
    }).catch(function () { return files; });
  }
  /* bg1: blob uploads for a commit.
     - Identical content is uploaded ONCE per commit (the journal and its twin copy are the same ~3 MB:
       the save used to send it twice) and once per session (a save retried after a race re-sends nothing
       that GitHub already has: the picture, the catalog, an unchanged twin).
     - A transient failure (network drop, 5xx, 429, a secondary rate limit) is retried twice with backoff
       before the save fails; blob creation is idempotent, so retrying can never write anything twice. */
  var blobSent = new Map();
  function transientBlobErr(e) {
    if (!e) return false;
    if (e.timeout || e.status === undefined || e.status === 0) return true; // network error / abort / deadline
    return e.status >= 500 || e.status === 429 || (e.status === 403 && /rate limit|abuse|retry/i.test(String(e.message || "")));
  }
  function uploadBlob(content) {
    if (blobSent.has(content)) return blobSent.get(content);
    var tries = 0;
    function go() {
      return api(repoPath("/git/blobs"), { method: "POST", body: { content: content, encoding: "base64" } }).then(function (b) { return b.sha; }, function (e) {
        if (tries < 2 && transientBlobErr(e)) { tries++; return new Promise(function (r) { setTimeout(r, 900 * tries); }).then(go); }
        throw e;
      });
    }
    var p = go();
    blobSent.set(content, p);
    while (blobSent.size > 6) blobSent.delete(blobSent.keys().next().value); // bounded: a few MB of strings at most
    p.catch(function () { if (blobSent.get(content) === p) blobSent.delete(content); }); // never cache a failure
    return p;
  }
  function commitFiles(files, message, branch, parentSha, opts) {
    branch = branch || BRANCH;
    var parent, baseTree;
    return (parentSha ? Promise.resolve(parentSha) : headSha(branch)).then(function (sha) {
      parent = sha;
      return withUsage(files, sha).then(function (fs1) { return withAutolink(fs1, sha); });
    }).then(function (fs2) {
      files = fs2;
      return opts && opts.merged ? null : guardCommit(files, parent);
    }).then(function () {
      return api(repoPath("/git/commits/" + parent));
    }).then(function (c) {
      baseTree = c.tree.sha;
      // A few blobs at a time (a rename can touch every article; GitHub dislikes bursts).
      var out = [], i = 0;
      function one() {
        if (i >= files.length) return Promise.resolve();
        var k = i++, f = files[k];
        // { path, delete: true } removes the file in the same commit.
        if (f.delete) { out[k] = { path: f.path, mode: "100644", type: "blob", sha: null }; return one(); }
        var content = f.binary ? (f.contentBase64 || b64EncodeBytes(f.bytes)) : b64EncodeUtf8(f.text);
        return uploadBlob(content).then(function (sha) { out[k] = { path: f.path, mode: "100644", type: "blob", sha: sha }; return one(); });
      }
      var workers = [];
      for (var w = 0; w < Math.min(6, files.length); w++) workers.push(one());
      return Promise.all(workers).then(function () { return out; });
    }).then(function (tree) {
      return api(repoPath("/git/trees"), { method: "POST", body: { base_tree: baseTree, tree: tree } });
    }).then(function (t) {
      return api(repoPath("/git/commits"), { method: "POST", body: { message: message, tree: t.sha, parents: [parent] } });
    }).then(function (commit) {
      return api(repoPath("/git/refs/heads/" + enc(branch)), { method: "PATCH", body: { sha: commit.sha, force: false } })
        .then(function () { blobSent.clear(); return learn(files); }).then(function () { return commit; }); // bg1: the next save has other content
    });
  }

  /* Save races. GitHub refuses a ref update that is not a fast-forward (422 "Update is not a fast
     forward") or a contents write whose sha is stale (409), when someone else (another tab, a
     player, a deploy push) saved to main in between. retrySave(fn) runs fn(attempt) again —
     fn must re-read the latest main itself and re-apply the user's change on top — up to 3 more
     times with backoff; only then does it fail, with err.race and a plain message. The edits on
     screen are never touched by this. */
  var RACE_MSG = "Someone else saved at the same time \u2014 try Save again. Your changes are still here.";
  function isRace(err) {
    if (!err || err.conflict) return false;
    var m = String(err.message || "");
    return err.status === 409 || /not a fast.?forward/i.test(m) ||
      (err.status === 422 && /fast.?forward|reference update|does not match|is at [0-9a-f]|sha/i.test(m));
  }
  function retrySave(fn, onRetry) {
    var delays = [700, 1600, 3200];
    function go(n) {
      return Promise.resolve().then(function () { return fn(n); }).catch(function (err) {
        if (!isRace(err)) throw err;
        if (n < delays.length) {
          if (onRetry) { try { onRetry(n + 1); } catch (e0) {} }
          return new Promise(function (r) { setTimeout(r, delays[n] + Math.floor(Math.random() * 400)); }).then(function () { return go(n + 1); });
        }
        var e = new Error(RACE_MSG); e.race = true; e.status = err.status; e.cause = err;
        throw e;
      });
    }
    return go(0);
  }

  function loadJSON(path) {
    // Prefer the authoritative copy on GitHub (fresh); fall back to the deployed copy.
    var s = session.get();
    var viaApi = s ? getFile(path).then(function (f) { return JSON.parse(f.text); }) : Promise.reject(new Error("no session"));
    return viaApi.catch(function () {
      return fetch(ROOT + path + "?t=" + Date.now(), { cache: "no-store" }).then(function (r) {
        if (!r.ok) throw new Error("Could not load " + path);
        return r.json();
      });
    });
  }

  function loadScript(src) {
    return new Promise(function (res, rej) {
      var el = document.createElement("script");
      el.src = src; el.onload = res; el.onerror = function () { rej(new Error("load " + src)); };
      document.head.appendChild(el);
    });
  }

  // Token kinds by prefix (GitHub's documented token formats).
  function tokenKind(t) {
    t = String(t || "");
    if (/^github_pat_/.test(t)) return "fine-grained";
    if (/^ghp_/.test(t)) return "classic";
    if (/^gho_/.test(t)) return "oauth";
    if (/^(ghu|ghs)_/.test(t)) return "app";
    return "unknown";
  }
  var owner = REPO.split("/")[0];
  // Pre-filled "new token" pages. Classic: description + scopes are pre-filled (GitHub doesn't
  // pre-fill the expiry). Fine-grained (owner only; see SIGNIN-UX.md): name, description, owner,
  // expiry and permissions are pre-filled; the repository must still be picked by hand.
  var TOKEN_LINKS = {
    classic: "https://github.com/settings/tokens/new?description=" + encodeURIComponent("Elorae edit mode") + "&scopes=public_repo",
    fineGrained: "https://github.com/settings/personal-access-tokens/new?name=" + encodeURIComponent("Elorae edit mode") +
      "&description=" + encodeURIComponent("Edit pages of elorae.world in the browser (" + REPO + ")") +
      "&target_name=" + encodeURIComponent(owner) + "&expires_in=90&contents=write&pull_requests=write",
    invitations: "https://github.com/" + REPO + "/invitations",
    tokens: "https://github.com/settings/tokens"
  };

  // Phone: the Categories panel (Index / article rail) opens over the page by default.
  // While editing it starts closed; the visitor's saved preference is put back afterwards.
  function closePhoneRail() {
    if (!window.matchMedia || !window.matchMedia("(max-width: 800px)").matches) return null;
    var t = document.querySelector('#section-bar .sec-toggle[aria-expanded="true"]');
    if (!t) return null;
    var KEY = "elorae-cats-rail", raw = null;
    try { raw = localStorage.getItem(KEY); } catch (e) {}
    try { t.click(); } catch (e2) { return null; }
    return function () {
      try { if (raw == null) localStorage.removeItem(KEY); else localStorage.setItem(KEY, raw); } catch (e3) {}
    };
  }

  window.EloraeEdit = {
    timeouts: TIMEOUTS,
    closePhoneRail: closePhoneRail,
    tokenKind: tokenKind, TOKEN_LINKS: TOKEN_LINKS, OWNER: owner,
    REPO: REPO, BRANCH: BRANCH, API: API, ROOT: ROOT,
    pagePath: pagePath, staleGuard: { baseline: baseline, known: known, check: guardShas, setHasUnsaved: function (fn) { staleApi.hasUnsaved = fn; } }, __reload: function () { location.reload(); }, session: session, api: api, repoPath: repoPath,
    getFile: getFile, listDir: listDir, listTree: listTree, putFile: putFile, headSha: headSha, commitFiles: commitFiles, isRace: isRace, retrySave: retrySave, RACE_MSG: RACE_MSG, loadJSON: loadJSON, loadScript: loadScript,
    b64EncodeUtf8: b64EncodeUtf8, b64EncodeBytes: b64EncodeBytes, b64DecodeUtf8: b64DecodeUtf8,
    loginWho: function () { return readPhraseWho(); }
  };
})();
