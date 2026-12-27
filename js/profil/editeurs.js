// Écrans plein écran du Profil : photo agrandie, recadrage à deux doigts, modification d'un texte.
import { el, toast, boutonRetour } from "../outils/ui.js";
import { couche } from "../outils/navigation.js";
import { typeReel, MAX_OCTETS, COTE } from "./avatar-image.js";

export function icone(trace) {
  const s = el("span", { class: "pr-trait", "aria-hidden": "true" });
  s.innerHTML = `<svg viewBox="0 0 24 24">${trace}</svg>`;
  return s;
}
const CHANGER = '<path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.500"/>';
const SUPPRIMER = '<path d="M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13"/>';
const TOURNER = '<path d="M20 11a8 8 0 1 0-2.500 6M20 4v7h-7"/>';
const VALIDER = '<path d="m5 12.500 5 5 9-10"/>';
const bouton = (classe, nom, trace, faire, texte) =>
  el("button", { type: "button", class: classe, "aria-label": nom, onclick: faire }, icone(trace), texte ? el("span", { text: texte }) : null);

export function ecran(classe, nom, liberer = () => {}) {
  const fermer = () => { window.removeEventListener("hashchange", fermer); vue.remove(); liberer(); };
  const vue = el("div", { class: `pr-ecran ${classe}`, role: "dialog", "aria-modal": "true", "aria-label": nom },
    el("div", { class: "pr-haut" }, boutonRetour("Retour", () => fermer())));
  window.addEventListener("hashchange", fermer);
  couche(fermer, () => vue.isConnected);
  document.activeElement?.blur?.();
  document.body.append(vue);
  return { vue, haut: vue.firstChild, fermer };
}

export function voirPhoto(source, { changer, supprimer }) {
  const { vue, fermer } = ecran("pr-voir", "Photo de profil");
  vue.append(el("img", { src: source, alt: "Votre photo de profil" }),
    el("div", { class: "pr-actions" },
      bouton("pr-action", "Changer la photo", CHANGER, () => { fermer(); changer(); }, "Changer"),
      bouton("pr-action", "Supprimer la photo", SUPPRIMER, () => { fermer(); supprimer(); })));
}

export function editerTexte({ titre, valeur, max, obligatoire, enregistrer }) {
  const { vue, haut, fermer } = ecran("pr-texte", titre);
  const champ = el("input", { type: "text", maxlength: String(max), value: valeur, "aria-label": titre });
  const ok = el("button", { type: "submit", class: "btn btn-principal", text: "Valider", disabled: true });
  champ.addEventListener("input", () => {
    const v = champ.value.trim();
    ok.disabled = v === valeur || (obligatoire && !v);
  });
  haut.append(el("h1", { text: titre }));
  vue.append(el("form", { class: "formulaire", onsubmit: async (e) => {
    e.preventDefault();
    if (ok.disabled) return;
    ok.disabled = true;
    if (await enregistrer(champ.value.trim())) fermer(); else ok.disabled = false;
  } }, champ, ok));
  champ.focus();
}

// Recadrage : un doigt déplace, deux doigts zooment (molette sur ordinateur). `fini` reçoit un JPEG carré.
export async function recadrer(fichier, fini) {
  if (fichier.size > MAX_OCTETS) return toast("Photo trop volumineuse (5 Mo maximum).", "erreur");
  if (!(await typeReel(fichier))) return toast("Choisissez une photo JPEG, PNG ou WebP.", "erreur");
  const url = URL.createObjectURL(fichier), img = new Image();
  img.src = url;
  try { await img.decode(); } catch { URL.revokeObjectURL(url); return toast("Cette image est illisible.", "erreur"); }
  const w = img.naturalWidth, h = img.naturalHeight;
  if (w * h > 64e6) { URL.revokeObjectURL(url); return toast("Image trop grande.", "erreur"); }

  const { vue, haut, fermer } = ecran("pr-cadrer", "Recadrer la photo", () => URL.revokeObjectURL(url));
  const toile = el("canvas", { class: "pr-toile" });
  const S = Math.min(window.innerWidth, window.innerHeight - 200, 560), dpr = window.devicePixelRatio || 1;
  toile.width = toile.height = Math.round(S * dpr);
  toile.style.width = toile.style.height = `${S}px`;
  let quart = 0, k = S / Math.min(w, h), x = 0, y = 0;

  const borner = () => {
    const rw = quart % 2 ? h : w, rh = quart % 2 ? w : h, min = S / Math.min(rw, rh);
    k = Math.min(Math.max(k, min), min * 6);
    const mx = (rw * k - S) / 2, my = (rh * k - S) / 2;
    x = Math.min(Math.max(x, -mx), mx);
    y = Math.min(Math.max(y, -my), my);
  };
  const peindre = (g, cote) => {
    const f = cote / S;
    g.save();
    g.fillStyle = "#fff"; g.fillRect(0, 0, cote, cote);
    g.translate(cote / 2 + x * f, cote / 2 + y * f);
    g.rotate(quart * Math.PI / 2);
    g.scale(k * f, k * f);
    g.drawImage(img, -w / 2, -h / 2);
    g.restore();
  };
  const dessiner = () => {
    borner();
    const g = toile.getContext("2d"), c = toile.width;
    peindre(g, c);
    g.beginPath(); g.rect(0, 0, c, c); g.arc(c / 2, c / 2, c / 2, 0, Math.PI * 2);
    g.fillStyle = "rgba(0, 0, 0, .55)"; g.fill("evenodd");
  };

  const doigts = new Map();
  const mesure = () => {
    const [a, b = a] = [...doigts.values()], r = toile.getBoundingClientRect();
    return { mx: (a.x + b.x) / 2 - r.left - S / 2, my: (a.y + b.y) / 2 - r.top - S / 2, d: Math.hypot(a.x - b.x, a.y - b.y) };
  };
  const zoomer = (mx, my, ratio) => {
    const avant = k;
    k *= ratio; borner();
    x = mx + (x - mx) * (k / avant); y = my + (y - my) * (k / avant);
  };
  toile.addEventListener("pointerdown", (e) => { toile.setPointerCapture(e.pointerId); doigts.set(e.pointerId, { x: e.clientX, y: e.clientY }); });
  toile.addEventListener("pointermove", (e) => {
    if (!doigts.has(e.pointerId)) return;
    const p = mesure();
    doigts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const n = mesure();
    if (p.d && n.d) zoomer(p.mx, p.my, n.d / p.d);
    x += n.mx - p.mx; y += n.my - p.my;
    dessiner();
  });
  for (const ev of ["pointerup", "pointercancel"]) toile.addEventListener(ev, (e) => doigts.delete(e.pointerId));
  toile.addEventListener("wheel", (e) => { e.preventDefault(); zoomer(0, 0, e.deltaY < 0 ? 1.1 : 0.9); dessiner(); }, { passive: false });

  haut.append(bouton("pr-rond", "Tourner la photo", TOURNER, () => { quart = (quart + 1) % 4; [x, y] = [-y, x]; dessiner(); }));
  let pris = false;
  vue.append(toile, el("div", { class: "pr-bas" }, bouton("pr-ok", "Valider", VALIDER, () => {
    if (pris) return;
    pris = true;
    const sortie = el("canvas", { width: COTE, height: COTE });
    peindre(sortie.getContext("2d"), COTE);
    sortie.toBlob((blob) => { fermer(); if (blob) fini(blob); }, "image/jpeg", 0.9);
  })));
  dessiner();
}
