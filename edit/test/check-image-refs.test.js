"use strict";
const assert = require("assert");
const C = require("../../tools/check-image-refs.js");

let pass = 0, fail = 0;
function check(name, ok, detail) {
  if (ok) { pass++; console.log("PASS " + name); }
  else { fail++; console.log("FAIL " + name + (detail ? " — " + detail : "")); }
}

const a1 = C.assetFromSrc("/assets/nathalor.webp");
check("assetFromSrc root-absolute", a1.kind === "asset" && a1.rel === "assets/nathalor.webp");

const a2 = C.assetFromSrc("/cdn-cgi/image/width=960,quality=82,format=auto,fit=scale-down,onerror=redirect/assets/nathalor.webp");
check("assetFromSrc cdn-cgi (commas in options)", a2.kind === "asset" && a2.rel === "assets/nathalor.webp", JSON.stringify(a2));

const a3 = C.assetFromSrc("https://elorae.world/assets/l.webp?v=1#x");
check("assetFromSrc absolute elorae URL + query", a3.kind === "asset" && a3.rel === "assets/l.webp", JSON.stringify(a3));

const a4 = C.assetFromSrc("");
check("assetFromSrc empty", a4.kind === "empty");

const a5 = C.assetFromSrc("blob:https://elorae.world/abc");
check("assetFromSrc blob", a5.kind === "special");

const a6 = C.assetFromSrc("https://example.com/x.png");
check("assetFromSrc external", a6.kind === "external");

const a7 = C.assetFromSrc("/assets/Galand&#x27;s First Flight.png");
check("assetFromSrc html entity apostrophe", a7.kind === "asset" && a7.rel === "assets/Galand's First Flight.png", JSON.stringify(a7));

const commented = '<!-- No art yet: <img src="/assets/..."> and drop no-art when art exists. -->\n<img src="/assets/exists.webp">';
const csrc = C.imgSrcs(commented);
check("imgSrcs skips tags inside HTML comments", csrc.length === 1 && csrc[0] === "/assets/exists.webp", JSON.stringify(csrc));

const html = '<p>x</p><figure><img src="/assets/exists.webp" alt="ok"></figure>' +
  '<figure><img src="/assets/missing.webp" alt="dead"></figure>' +
  '<img src="">' +
  '<img src="/cdn-cgi/image/width=960,quality=82,format=auto,fit=scale-down,onerror=redirect/assets/exists.webp" srcset="/cdn-cgi/image/width=320,quality=82,format=auto,fit=scale-down,onerror=redirect/assets/exists.webp 320w">';
const srcs = C.imgSrcs(html);
check("imgSrcs count (src only, not srcset)", srcs.length === 4, JSON.stringify(srcs));
check("imgSrcs keeps empty src", srcs[2] === "");
check("imgSrcs leaves cdn-cgi src intact", /cdn-cgi\/image\//.test(srcs[3]));

const result = C.checkFiles([{ path: "journal/index.html", text: html }], {
  exists: (rel) => rel === "assets/exists.webp"
});
check("checkFiles ok count", result.ok === 2, "ok=" + result.ok);
check("checkFiles reports missing file", result.missing.some((m) => m.rel === "assets/missing.webp" && m.reason === "missing file"));
check("checkFiles reports empty src", result.missing.some((m) => m.reason === "empty src"));
check("formatReport mentions both", /missing\.webp/.test(C.formatReport(result)) && /empty src/.test(C.formatReport(result)));

const live = C.checkFiles(C.listedHtml(["journal/index.html", "journal.html"]));
check("live journal.html / journal/index.html have no missing srcs", live.missing.length === 0, C.formatReport(live));

const xlix = C.checkFiles(C.listedHtml(["journal/"]));
// journal/ includes chapter stubs plus the aggregate; report only if missing
check("live journal/ tree has no missing srcs", xlix.missing.length === 0, C.formatReport(xlix));

console.log(fail ? ("FAILED " + fail + " of " + (pass + fail)) : ("OK " + pass + " checks"));
process.exit(fail ? 1 : 0);
