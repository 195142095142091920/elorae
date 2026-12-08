/* article-rise.js (ar1): scroll values for the article Rise view (see article-rise.css). Sets two custom properties on <html>:
   --ar-hero (1 -> 0 over the first third of a screen: the title and switcher fade out) and --ar-veil (0 -> .72 over three quarters
   of a screen: the art darkens behind the rising text), and html.ar-past once the hero has faded. No DOM is touched. Idle in edit mode. */
(function () {
  "use strict";
  var r = document.documentElement, raf = 0;
  if (!/^\/articles\//.test(location.pathname)) return;
  function clamp(v) { return v < 0 ? 0 : v > 1 ? 1 : v; }
  function run() {
    raf = 0;
    if (r.classList.contains("ee-editing")) return;
    var y = window.scrollY || window.pageYOffset || 0, h = window.innerHeight || 1, k = clamp(y / (h * 0.34));
    r.style.setProperty("--ar-hero", (1 - k).toFixed(3));
    r.style.setProperty("--ar-veil", (clamp(y / (h * 0.75)) * 0.72).toFixed(3));
    r.classList.toggle("ar-past", k >= 1);
  }
  function queue() { if (!raf) raf = requestAnimationFrame(run); }
  window.addEventListener("scroll", queue, { passive: true });
  window.addEventListener("resize", queue);
  window.addEventListener("load", queue);
  document.addEventListener("DOMContentLoaded", queue);
  new MutationObserver(queue).observe(r, { attributes: true, attributeFilter: ["class"] });
  run();
})();
