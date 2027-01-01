// Rebond en fin de défilement : bandes de côté (.am-defile) et page (vers le bas seulement, le haut sert à fermer).
const DOUCE = "translate .32s cubic-bezier(.2, 1.4, .4, 1)";
export function activerRebonds(page) {
  let g = null, doigt = false;
  const poser = (zone, axe, d, anime) => {
    for (const n of zone === page ? page.children : zone.children) { n.style.transition = anime ? DOUCE : "none"; n.style.translate = d ? (axe === "x" ? `${d}px 0` : `0 ${d}px`) : ""; }
  };
  page.addEventListener("touchstart", (e) => {
    doigt = true;
    const t = e.touches[0];
    g = e.touches.length === 1 ? { x: t.clientX, y: t.clientY, bande: e.target.closest(".am-defile"), axe: null, origine: null } : null;
  }, { passive: true });
  page.addEventListener("touchmove", (e) => {
    if (!g) return;
    const t = e.touches[0], dx = t.clientX - g.x, dy = t.clientY - g.y;
    if (!g.axe) { if (Math.hypot(dx, dy) < 8) return; g.axe = Math.abs(dx) > Math.abs(dy) ? "x" : "y"; g.avant = g.axe === "x" ? g.x : g.y; }
    const zone = g.axe === "x" ? g.bande : page;
    if (!zone || (zone === page && !page.closest(".grand"))) return;
    const p = g.axe === "x" ? t.clientX : t.clientY, pas = p - g.avant;
    g.avant = p;
    const pos = g.axe === "x" ? zone.scrollLeft : zone.scrollTop;
    const max = g.axe === "x" ? zone.scrollWidth - zone.clientWidth : zone.scrollHeight - zone.clientHeight;
    if (g.origine === null && ((pas < 0 && pos >= max - 1 && max > 0) || (pas > 0 && pos <= 0 && g.axe === "x"))) { g.origine = p - pas; g.sens = Math.sign(pas); g.zone = zone; }
    if (g.origine === null) return;
    const d = p - g.origine;
    if (Math.sign(d) !== g.sens) { g.origine = null; return poser(zone, g.axe, 0); }
    if (e.cancelable) e.preventDefault();
    poser(zone, g.axe, d * 0.3);
  }, { passive: false });
  const fin = () => { doigt = false; if (g?.zone) poser(g.zone, g.axe, 0, true); g = null; };
  page.addEventListener("touchend", fin);
  page.addEventListener("touchcancel", fin);
  // Élan qui arrive au bout : petit rebond.
  const positions = new WeakMap();
  page.addEventListener("scroll", (e) => {
    const zone = e.target, x = zone !== page;
    if (x && !zone.classList.contains("am-defile")) return;
    const pos = x ? zone.scrollLeft : zone.scrollTop, max = x ? zone.scrollWidth - zone.clientWidth : zone.scrollHeight - zone.clientHeight;
    const pas = pos - (positions.get(zone) ?? pos);
    positions.set(zone, pos);
    const sens = pos >= max - 1 && pas > 6 ? -1 : x && pos <= 0 && pas < -6 ? 1 : 0;
    if (!sens || doigt) return;
    const d = sens * Math.min(28, Math.abs(pas));
    for (const n of zone.children) n.animate([{ translate: "0 0" }, { translate: x ? `${d}px 0` : `0 ${d}px` }, { translate: "0 0" }], { duration: 320, easing: "ease-out" });
  }, { capture: true, passive: true });
}
