/* List <img> tags in site HTML whose src does not resolve to a file in the repo.
   Usage:
     node tools/check-image-refs.js
     node tools/check-image-refs.js journal/
     node tools/check-image-refs.js journal/index.html journal.html
   Exit 1 if any refs are missing. Does not change files.
   Only inspects each img's src (not srcset): srcset values contain commas, which
   also appear inside /cdn-cgi/image/ option lists, so splitting them is unsafe. */
"use strict";

const fs = require("fs");
const path = require("path");
const { execSync } = require("child_process");

const ROOT = path.resolve(__dirname, "..");

function unescapeHtml(s) {
  return String(s).replace(/&(#x[0-9a-fA-F]+|#\d+|amp|lt|gt|quot|apos|nbsp);/g, (all, ent) => {
    const e = ent.toLowerCase();
    if (e === "amp") return "&";
    if (e === "lt") return "<";
    if (e === "gt") return ">";
    if (e === "quot") return "\"";
    if (e === "apos") return "'";
    if (e === "nbsp") return " ";
    if (e.charAt(0) === "#") {
      const n = e.charAt(1) === "x" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      if (Number.isFinite(n) && n >= 0 && n <= 0x10ffff) {
        try { return String.fromCodePoint(n); } catch (err) { return all; }
      }
    }
    return all;
  });
}

function assetFromSrc(src) {
  const raw = unescapeHtml(String(src == null ? "" : src).trim());
  if (!raw) return { kind: "empty", src: raw };
  if (/^(data:|blob:|about:|javascript:)/i.test(raw)) return { kind: "special", src: raw };
  let u = raw.split("?")[0].split("#")[0];
  if (/^https?:\/\/(?:www\.)?elorae\.world\//i.test(u)) {
    u = u.replace(/^https?:\/\/(?:www\.)?elorae\.world/i, "");
  } else if (/^https?:\/\//i.test(u)) {
    return { kind: "external", src: raw };
  }
  const cdn = u.match(/\/cdn-cgi\/image\/[^/]+(\/.*)$/);
  if (cdn) u = cdn[1];
  const rel = decodeURIComponent(u.replace(/^\//, ""));
  if (!rel) return { kind: "empty", src: raw };
  return { kind: "asset", src: raw, rel: rel };
}

function imgSrcs(html) {
  // HTML comments may contain example <img> tags (e.g. "swap in <img src=...>"). Those are not live refs.
  html = String(html == null ? "" : html).replace(/<!--[\s\S]*?-->/g, "");
  const srcs = [];
  const re = /<img\b[^>]*>/gi;
  let m;
  while ((m = re.exec(html))) {
    const sm = /\bsrc\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i.exec(m[0]);
    srcs.push(sm ? (sm[1] != null ? sm[1] : sm[2] != null ? sm[2] : sm[3]) : "");
  }
  return srcs;
}

function listedHtml(filter) {
  const all = execSync("git ls-files '*.html'", { cwd: ROOT }).toString().split("\n").filter(Boolean);
  const want = (filter || []).filter(Boolean);
  const files = !want.length ? all : all.filter((p) => want.some((s) => {
    if (p === s) return true;
    const prefix = s.endsWith("/") ? s : s + "/";
    return p.startsWith(prefix);
  }));
  return files.map((p) => ({ path: p, text: fs.readFileSync(path.join(ROOT, p), "utf8") }));
}

function checkFiles(files, opts) {
  opts = opts || {};
  const exists = opts.exists || function (rel) {
    try { return fs.existsSync(path.join(ROOT, rel)) && fs.statSync(path.join(ROOT, rel)).isFile(); }
    catch (e) { return false; }
  };
  const missing = [];
  const special = [];
  let ok = 0;
  files.forEach((f) => {
    imgSrcs(f.text).forEach((src) => {
      const info = assetFromSrc(src);
      if (info.kind === "empty" || info.kind === "special") {
        special.push({ path: f.path, src: info.src, kind: info.kind });
        missing.push({ path: f.path, src: info.src, rel: "", reason: info.kind === "empty" ? "empty src" : info.kind + " src" });
        return;
      }
      if (info.kind === "external") return;
      if (exists(info.rel)) { ok++; return; }
      missing.push({ path: f.path, src: info.src, rel: info.rel, reason: "missing file" });
    });
  });
  return { ok, missing, special };
}

function formatReport(result) {
  const lines = [];
  if (!result.missing.length) {
    lines.push("check-image-refs: " + result.ok + " image src(s) ok, 0 missing.");
    return lines.join("\n");
  }
  lines.push("check-image-refs: " + result.missing.length + " broken image ref(s) (" + result.ok + " ok):");
  result.missing.forEach((m) => {
    lines.push("  " + m.path + ": " + (m.src || "(empty)") + (m.rel ? " -> " + m.rel : "") + " (" + m.reason + ")");
  });
  return lines.join("\n");
}

function main(argv) {
  const args = (argv || process.argv.slice(2)).filter((a) => a !== "--self-test");
  const result = checkFiles(listedHtml(args));
  const report = formatReport(result);
  console.log(report);
  return result.missing.length ? 1 : 0;
}

module.exports = { unescapeHtml, assetFromSrc, imgSrcs, listedHtml, checkFiles, formatReport, main, ROOT };

if (require.main === module) process.exit(main());
