// OnlyUs V0.19 : éditeur d'une photo avant l'envoi : recadrer (poignées), tourner (90°), ajouter un texte (déplaçable).
// Réutilise la présentation de l'éditeur de stickers (classes stk-*). Résout { blob, w, h } ou null si annulé.
import { el } from "../outils/ui.js";
import { couche } from "../outils/navigation.js";

const SVG = "http://www.w3.org/2000/svg";
const TRACES = { fermer: "M6 6l12 12M18 6 6 18", texte: "M5 6V4h14v2M12 4v16M9 20h6", tourner: "M20 12a8 8 0 1 1-2.6-5.9M20 4v4h-4", valider: "M5 12.500l4.500 4.500L19 7.500" };
const trait = (nom) => {
  const s = document.createElementNS(SVG, "svg"), p = document.createElementNS(SVG, "path");
  s.setAttribute("viewBox", "0 0 24 24"); s.setAttribute("aria-hidden", "true"); p.setAttribute("d", TRACES[nom]); s.append(p); return s;
};
const MIN = 40, QUALITE = 0.85, PRISE = 30;   // plus petit recadrage (px de la photo) ; zone de saisie d'une poignée (px écran)

// mode "texte" : seulement le texte (ni cadre ni rotation) ; sinon recadrer / tourner (sans le bouton texte).
export async function editerPhoto({ blob }, mode = "recadrer") {
  const seulTexte = mode === "texte";
  const url = URL.createObjectURL(blob);
  const img = new Image(); img.src = url;
  try { await img.decode(); } catch { URL.revokeObjectURL(url); return null; }
  const nw = img.naturalWidth, nh = img.naturalHeight;

  return new Promise((fin) => {
    let tour = 0, rw = nw, rh = nh, crop = { x: 0, y: 0, w: nw, h: nh }, tx = 0.5, ty = 0.82;   // tx, ty : position du texte (part de la photo)
    let W = 0, H = 0, dpr = 1, s = 1, ox = 0, oy = 0, prise = null;
    const toile = el("canvas", { class: "stk-toile" });
    const champ = el("input", { type: "text", class: "stk-texte", maxlength: "60", placeholder: "Texte (facultatif)", "aria-label": "Texte sur la photo" });
    const ligneTexte = el("div", { class: "stk-texte-ligne", hidden: !seulTexte }, champ);

    const police = () => Math.max(14, Math.min(rw, rh) * 0.07);
    function tracer(g) {   // la photo tournée + le texte, en pixels de la photo (0..rw, 0..rh)
      g.save(); g.translate(rw / 2, rh / 2); g.rotate(tour * Math.PI / 2); g.drawImage(img, -nw / 2, -nh / 2); g.restore();
      const t = champ.value.trim(); if (!t) return;
      g.font = `bold ${police()}px system-ui, sans-serif`; g.textAlign = "center"; g.textBaseline = "middle"; g.lineJoin = "round";
      g.lineWidth = police() / 5; g.strokeStyle = "#000"; g.fillStyle = "#fff";
      g.strokeText(t, tx * rw, ty * rh, rw * 0.94); g.fillText(t, tx * rw, ty * rh, rw * 0.94);
    }
    function dessiner() {
      if (!W) return;
      const g = toile.getContext("2d");
      g.setTransform(dpr, 0, 0, dpr, 0, 0); g.fillStyle = "#111"; g.fillRect(0, 0, W, H);
      g.save(); g.translate(ox, oy); g.scale(s, s); tracer(g); g.restore();
      if (seulTexte) return;
      const x = ox + crop.x * s, y = oy + crop.y * s, w = crop.w * s, h = crop.h * s;
      g.fillStyle = "rgba(0,0,0,.55)"; g.beginPath(); g.rect(0, 0, W, H); g.rect(x, y, w, h); g.fill("evenodd");   // hors du cadre : assombri
      g.strokeStyle = "rgba(255,255,255,.45)"; g.lineWidth = 1; g.strokeRect(x, y, w, h);
      g.beginPath(); for (const k of [1, 2]) { g.moveTo(x + (w * k) / 3, y); g.lineTo(x + (w * k) / 3, y + h); g.moveTo(x, y + (h * k) / 3); g.lineTo(x + w, y + (h * k) / 3); } g.stroke();
      g.strokeStyle = "#fff"; g.lineWidth = 3; g.beginPath();   // coins en L
      for (const [px, py, dx, dy] of [[x, y, 1, 1], [x + w, y, -1, 1], [x, y + h, 1, -1], [x + w, y + h, -1, -1]]) { g.moveTo(px + 18 * dx, py); g.lineTo(px, py); g.lineTo(px, py + 18 * dy); }
      g.stroke();
    }
    function mesurer() {
      const r = toile.getBoundingClientRect(); if (!r.width || !r.height) return;
      dpr = Math.min(2, window.devicePixelRatio || 1); W = r.width; H = r.height;
      toile.width = Math.round(W * dpr); toile.height = Math.round(H * dpr);
      s = Math.min((W - 32) / rw, (H - 32) / rh); ox = (W - rw * s) / 2; oy = (H - rh * s) / 2;
      dessiner();
    }

    // Poignées : coins et milieux des côtés. Une prise = quels côtés bougent.
    function poignee(px, py) {
      const x = ox + crop.x * s, y = oy + crop.y * s, w = crop.w * s, h = crop.h * s;
      let meilleure = null, d2 = PRISE * PRISE;
      for (const [hx, hy, l, r, t, b] of [[x, y, 1, 0, 1, 0], [x + w, y, 0, 1, 1, 0], [x, y + h, 1, 0, 0, 1], [x + w, y + h, 0, 1, 0, 1],
        [x + w / 2, y, 0, 0, 1, 0], [x + w / 2, y + h, 0, 0, 0, 1], [x, y + h / 2, 1, 0, 0, 0], [x + w, y + h / 2, 0, 1, 0, 0]]) {
        const d = (px - hx) ** 2 + (py - hy) ** 2;
        if (d < d2) { d2 = d; meilleure = { type: "cadre", l, r, t, b }; }
      }
      return meilleure;
    }
    function surTexte(px, py) {
      if (!champ.value.trim()) return false;
      const g = toile.getContext("2d"); g.font = `bold ${police()}px system-ui, sans-serif`;
      const demi = Math.min(g.measureText(champ.value.trim()).width, rw * 0.94) / 2 * s + 12, haut = police() * s;
      return Math.abs(px - (ox + tx * rw * s)) < demi && Math.abs(py - (oy + ty * rh * s)) < haut;
    }
    const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
    toile.addEventListener("pointerdown", (e) => {
      const r = toile.getBoundingClientRect(), px = e.clientX - r.left, py = e.clientY - r.top;
      prise = (!seulTexte && poignee(px, py)) || (surTexte(px, py) ? { type: "texte" } : null);
      if (prise) toile.setPointerCapture(e.pointerId);
    });
    toile.addEventListener("pointermove", (e) => {
      if (!prise) return;
      const r = toile.getBoundingClientRect(), ix = (e.clientX - r.left - ox) / s, iy = (e.clientY - r.top - oy) / s;
      if (prise.type === "texte") { tx = clamp(ix / rw, 0, 1); ty = clamp(iy / rh, 0, 1); }
      else {
        let { x, y, w, h } = crop, droite = x + w, bas = y + h;
        if (prise.l) x = clamp(ix, 0, droite - MIN);
        if (prise.r) droite = clamp(ix, x + MIN, rw);
        if (prise.t) y = clamp(iy, 0, bas - MIN);
        if (prise.b) bas = clamp(iy, y + MIN, rh);
        crop = { x, y, w: droite - x, h: bas - y };
      }
      dessiner();
    });
    for (const ev of ["pointerup", "pointercancel"]) toile.addEventListener(ev, () => { prise = null; });
    champ.addEventListener("input", dessiner);

    const outil = (icone, nom, faire) => el("button", { type: "button", "aria-label": nom, title: nom, onclick: faire }, trait(icone));
    const btnTourner = outil("tourner", "Tourner", () => {
      tour = (tour + 1) % 4; [rw, rh] = tour % 2 ? [nh, nw] : [nw, nh]; crop = { x: 0, y: 0, w: rw, h: rh }; mesurer();   // un quart de tour : le cadre repart sur toute la photo
    });
    let ferme = false;
    const terminer = (res) => {
      if (ferme) return; ferme = true;
      window.removeEventListener("hashchange", annuler); obs.disconnect(); racine.remove(); URL.revokeObjectURL(url); fin(res);
    };
    const annuler = () => terminer(null);
    const valider = () => {
      const c = el("canvas", { width: Math.round(crop.w), height: Math.round(crop.h) }), g = c.getContext("2d");
      g.translate(-crop.x, -crop.y); tracer(g);
      c.toBlob((b) => terminer(b ? { blob: b, w: c.width, h: c.height } : null), "image/jpeg", QUALITE);
    };
    const racine = el("div", { class: "stk-editeur", role: "dialog", "aria-modal": "true", "aria-label": "Modifier la photo" },
      el("div", { class: "stk-entete" }, outil("fermer", "Annuler", annuler), el("div", { class: "stk-outils" }, seulTexte ? null : btnTourner, outil("valider", "Terminé", valider))),
      ligneTexte, el("div", { class: "stk-scene" }, toile));
    const obs = new ResizeObserver(mesurer);
    window.addEventListener("hashchange", annuler);
    couche(annuler, () => racine.isConnected);   // Retour du téléphone
    document.body.append(racine);
    obs.observe(toile);
    if (seulTexte) champ.focus();
  });
}
