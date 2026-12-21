// OnlyUs V0.14 : autocollants (récents, favoris, mes stickers, création). La bibliothèque reste sur CET appareil.
// Un sticker envoyé est une petite photo (384 px) ; sa forme est notée dans le nom du fichier (« _s » ou « _sc »).
import { el, toast } from "./ui.js";
import { couche } from "./navigation.js";
import { state } from "./state.js";

export const CORPS_STICKER = "Sticker";
const COTE = 384, QUALITE = 0.7;
export const formeDe = (chemin) => { const r = /_s(c?)o?\.jpg$/.exec(chemin || ""); return r ? (r[1] ? "rond" : "carre") : null; };
// V0.18.2 : le trait de contour n'est PAS dans l'image (« Modifier » peut donc l'enlever) : il est noté dans le nom du fichier
// (« o » en plus) et dessiné par l'affichage, pour tous les appareils.
export const contourDe = (chemin) => /_sc?o\.jpg$/.test(chemin || "");
export const suffixe = (forme, contour) => (forme === "rond" ? "_sc" : "_s") + (contour ? "o" : "");

// ---------- Bibliothèque (IndexedDB propre au compte, effacée à la déconnexion par local-db.js) ----------
const ouvrirBase = () => new Promise((ok, non) => {
  const r = indexedDB.open(`onlyus-stickers-${state.me.id}`, 1);
  r.onupgradeneeded = () => r.result.createObjectStore("stickers", { keyPath: "id" });
  r.onsuccess = () => ok(r.result);
  r.onerror = () => non(r.error);
});
async function base(mode, action) {
  const db = await ouvrirBase();
  try {
    return await new Promise((ok, non) => {
      const tx = db.transaction("stickers", mode);
      const req = action(tx.objectStore("stickers"));
      tx.oncomplete = () => ok(req?.result);
      tx.onerror = tx.onabort = () => non(tx.error);
    });
  } finally { db.close(); }
}
const tous = () => base("readonly", (s) => s.getAll());
const empreinte = async (blob) => [...new Uint8Array(await crypto.subtle.digest("SHA-256", await blob.arrayBuffer()))].map((o) => o.toString(16).padStart(2, "0")).join("");

/** Ajoute ou met à jour un sticker (même image = même entrée). */
export async function noter({ blob, forme, contour }, champs) {
  const id = await empreinte(blob);
  const ancien = await base("readonly", (s) => s.get(id));
  await base("readwrite", (s) => s.put({ mien: false, favori: false, utilise: 0, ...ancien, id, blob, forme, contour: Boolean(contour), ...champs }));
}

// ---------- Fiche d'un sticker (envoyé, reçu : toucher ; dans le panneau : appui long) ----------
let envoyerSticker = () => {}, rafraichir = () => {};
const PACK_DEFAUT = "Mes stickers";
const packDe = (s) => s.pack || (s.mien ? PACK_DEFAUT : "");
const TRAITS = {
  favori: "M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1 5.9-5.2-2.8-5.2 2.8 1-5.9-4.3-4.1 5.9-.8z",
  retirer: "M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1 5.9-5.2-2.8-5.2 2.8 1-5.9-4.3-4.1 5.9-.8zM4 4l16 16",
  pack: "M9 7h9a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H9a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2zM4 15V6a2 2 0 0 1 2-2h9M13.500 10.500v6M10.500 13.500h6",
  modifier: "M4 20h4L19 9l-4-4L4 16zM13.500 6.500l4 4",
  creer: "M7 4h10a3 3 0 0 1 3 3v6l-7 7H7a3 3 0 0 1-3-3V7a3 3 0 0 1 3-3zM20 13h-4a3 3 0 0 0-3 3v4",
  supprimer: "M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13",
  recents: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 7v5l3 2",
  fermer: "M6 6l12 12M18 6 6 18",
  texte: "M5 6V4h14v2M12 4v16M9 20h6",
  rond: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z",
  contour: "M7 3h10a4 4 0 0 1 4 4v10a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4V7a4 4 0 0 1 4-4zM8 8h8v8H8z",
  carre: "M7 4h10a3 3 0 0 1 3 3v10a3 3 0 0 1-3 3H7a3 3 0 0 1-3-3V7a3 3 0 0 1 3-3z",
  tourner: "M20 12a8 8 0 1 1-2.6-5.9M20 4v4h-4",
};
function trait(nom) {
  const NS = "http://www.w3.org/2000/svg", svg = document.createElementNS(NS, "svg"), p = document.createElementNS(NS, "path");
  svg.setAttribute("viewBox", "0 0 24 24"); svg.setAttribute("aria-hidden", "true"); p.setAttribute("d", TRAITS[nom]); svg.append(p);
  return svg;
}

function choisirImage(fini) {
  const entree = el("input", { type: "file", accept: "image/*" });
  entree.addEventListener("change", () => { const f = entree.files?.[0]; if (f) ouvrirEditeur(f, fini); });
  entree.click();
}
async function garderEtEnvoyer(s, champs = {}) {
  await noter(s, { mien: true, utilise: Date.now(), ...champs });
  envoyerSticker(s);
  rafraichir();
}

let fermerFiche = null;
export async function ouvrirFiche({ blob, forme, contour }, { rangee = false } = {}) {
  fermerFiche?.();
  let id, garde;
  try { id = await empreinte(blob); garde = await base("readonly", (s) => s.get(id)); }
  catch { return toast("Stickers indisponibles sur cet appareil.", "erreur"); }
  fermerFiche?.();
  const url = URL.createObjectURL(blob), ouverte = Date.now();
  const action = (icone, nom, faire) => el("button", { type: "button", class: "stk-action", onclick: faire }, trait(icone), el("span", { text: nom }));
  const liste = el("div", { class: "stk-menu" });
  const fermer = () => { window.removeEventListener("hashchange", fermer); racine.remove(); URL.revokeObjectURL(url); fermerFiche = null; };
  const terminer = async (champs, message) => { fermer(); await noter({ blob, forme, contour }, champs); rafraichir(); toast(message, "info"); };

  async function choisirPack() {
    const noms = [...new Set((await tous()).map(packDe).filter(Boolean))];
    const nom = el("input", { type: "text", class: "stk-nom", maxlength: "24", placeholder: "Nom du nouveau pack" });
    const ranger = (n) => { n = n.trim(); if (n) terminer({ pack: n, packLe: Date.now() }, `Ajouté au pack « ${n} »`); };
    nom.addEventListener("keydown", (e) => { if (e.key === "Enter") ranger(nom.value); });
    liste.replaceChildren(...noms.map((n) => action("pack", n, () => ranger(n))), nom, action("pack", "Créer ce pack", () => (nom.value.trim() ? ranger(nom.value) : nom.focus())));
  }

  liste.append(
    action(garde?.favori ? "retirer" : "favori", garde?.favori ? "Retirer des favoris" : "Ajouter aux favoris",
      () => terminer({ favori: !garde?.favori }, garde?.favori ? "Retiré des favoris" : "Ajouté aux favoris")),
    action("pack", "Ajouter au pack de stickers", choisirPack),
    action("modifier", "Modifier", () => { fermer(); ouvrirEditeur(blob, async (s) => {
      // Depuis le panneau, la version modifiée remplace l'ancienne ; depuis la discussion, elle s'ajoute.
      if (rangee) await base("readwrite", (st) => st.delete(id));
      await garderEtEnvoyer(s, garde ? { favori: garde.favori, pack: garde.pack, packLe: garde.packLe } : {});
    }, { forme, contour }); }),
    action("creer", "Créez le vôtre", () => { fermer(); choisirImage(garderEtEnvoyer); }),
    ...(rangee ? [action("supprimer", "Supprimer", async () => { fermer(); await base("readwrite", (st) => st.delete(id)); rafraichir(); })] : []));

  const feuille = el("div", { class: "stk-feuille" },
    el("div", { class: "stk-tete" }, el("div", { class: "sp-poignee", "aria-hidden": "true" }),
      el("button", { type: "button", class: "stk-fermer", text: "✕", "aria-label": "Fermer", onclick: fermer }),
      el("img", { class: `stk-apercu stk-${forme}${contour ? " stk-contour" : ""}`, src: url, alt: "Sticker" })),
    liste);
  const racine = el("div", { class: "stk-fiche", role: "dialog", "aria-modal": "true", "aria-label": "Sticker" }, feuille);
  // Le relâchement de l'appui long ne doit pas refermer la fiche.
  racine.addEventListener("click", (e) => { if (e.target === racine && Date.now() - ouverte > 500) fermer(); });
  let y = null;
  const tete = feuille.firstChild;
  tete.addEventListener("touchstart", (e) => { y = e.touches[0].clientY; }, { passive: true });
  tete.addEventListener("touchend", (e) => { if (y !== null && e.changedTouches[0].clientY - y > 60) fermer(); y = null; });
  fermerFiche = fermer;
  couche(fermer, () => racine.isConnected);   // V0.16
  window.addEventListener("hashchange", fermer);
  document.activeElement?.blur?.();
  document.body.append(racine);
}

// ---------- Panneau : sections qui défilent, barre en bas (comme les emojis) ----------
export function creerPanneau({ envoyer }) {
  envoyerSticker = envoyer;
  let urls = [], sections = new Map(), tabs = new Map(), rang = 0;
  const defile = el("div", { class: "emoji-defile stk-defile" });
  const onglets = el("div", { class: "emoji-onglets stk-barre", role: "group", "aria-label": "Stickers" });
  const element = el("div", { class: "stk-vue", hidden: true }, defile, onglets);
  const activer = (cle) => { for (const [c, t] of tabs) t.setAttribute("aria-pressed", String(c === cle)); };
  defile.addEventListener("scroll", () => {
    let courant = null;
    for (const [c, s] of sections) if (s.offsetTop <= defile.scrollTop + 12) courant = c;
    if (courant) activer(courant);
  }, { passive: true });

  function tuile(s) {
    const url = URL.createObjectURL(s.blob); urls.push(url);
    const b = el("button", { type: "button", class: `stk-tuile stk-${s.forme}${s.contour ? " stk-contour" : ""}`, "aria-label": "Envoyer le sticker" }, el("img", { src: url, alt: "", draggable: "false" }));
    let delai = 0, long = false, x = 0, y = 0;
    const annuler = () => clearTimeout(delai);
    const fiche = () => { annuler(); if (!long) { long = true; ouvrirFiche(s, { rangee: true }); } };
    b.addEventListener("pointerdown", (e) => { long = false; x = e.clientX; y = e.clientY; delai = setTimeout(fiche, 450); });
    b.addEventListener("pointermove", (e) => { if (Math.hypot(e.clientX - x, e.clientY - y) > 10) annuler(); });
    for (const ev of ["pointerup", "pointercancel", "pointerleave"]) b.addEventListener(ev, annuler);
    b.addEventListener("contextmenu", (e) => { e.preventDefault(); fiche(); });
    b.addEventListener("click", async () => {
      if (long) return;
      envoyer({ blob: s.blob, forme: s.forme, contour: s.contour });
      await base("readwrite", (st) => st.put({ ...s, utilise: Date.now() }));
    });
    return b;
  }

  async function afficher() {
    const mien = ++rang;
    let liste = [];
    try { liste = await tous(); } catch { toast("Stickers indisponibles sur cet appareil.", "erreur"); }
    if (mien !== rang) return;
    const position = defile.scrollTop;
    urls.forEach(URL.revokeObjectURL); urls = [];
    const packs = new Map();
    for (const s of [...liste].sort((a, b) => (a.packLe || 0) - (b.packLe || 0))) {
      const n = packDe(s);
      if (n) { if (!packs.has(n)) packs.set(n, []); packs.get(n).push(s); }
    }
    const groupes = [
      ["recents", "Récents", liste.filter((s) => s.utilise).sort((a, b) => b.utilise - a.utilise).slice(0, 24), trait("recents")],
      ["favoris", "Favoris", liste.filter((s) => s.favori), trait("favori")],
      // L'icône d'un pack est son premier sticker.
      ...[...packs].map(([n, l]) => { const u = URL.createObjectURL(l[0].blob); urls.push(u); return [`pack:${n}`, n, l, el("img", { src: u, alt: "" })]; }),
    ];
    sections = new Map(); tabs = new Map();
    for (const [cle, nom, contenu, icone] of groupes) {
      const grille = el("div", { class: "stk-grille" });
      if (cle === "recents") grille.append(el("button", { type: "button", class: "stk-tuile stk-creer", onclick: () => choisirImage(garderEtEnvoyer) },
        el("span", { text: "+" }), el("small", { text: "Créer" })));
      grille.append(...contenu.map(tuile));
      sections.set(cle, el("section", {}, el("h3", { text: nom }), grille));
      tabs.set(cle, el("button", { type: "button", "aria-label": nom, title: nom, onclick: () => { activer(cle); defile.scrollTop = sections.get(cle).offsetTop; } }, icone));
    }
    defile.replaceChildren(...sections.values());
    onglets.replaceChildren(...tabs.values());
    defile.scrollTop = position;
    activer("recents");
    defile.dispatchEvent(new Event("scroll"));
  }
  rafraichir = () => { if (!element.hidden) afficher(); };
  return { element, afficher };
}

// ---------- Création : la photo entière est visible, seul le cadre est net ----------
// Un doigt : déplacer la photo. Deux doigts : zoomer. En haut : texte, forme (rond / carré), rotation. En bas à droite : envoyer.
export async function ouvrirEditeur(fichier, fini, initial = {}) {
  const source = URL.createObjectURL(fichier);
  const img = new Image(); img.src = source;
  try { await img.decode(); } catch { URL.revokeObjectURL(source); return toast("Photo illisible ou format non pris en charge.", "erreur"); }

  const toile = el("canvas", { class: "stk-toile" });
  const champ = el("input", { type: "text", class: "stk-texte", maxlength: "30", placeholder: "Texte (facultatif)", "aria-label": "Texte du sticker" });
  const ligneTexte = el("div", { class: "stk-texte-ligne", hidden: true }, champ);
  let tour = 0, k = 0, dx = 0, dy = 0, forme = initial.forme || "carre", contour = Boolean(initial.contour), touche = false, W = 0, H = 0, dpr = 1;
  const nw = img.naturalWidth, nh = img.naturalHeight;
  const cadre = () => Math.min(W, H) * 0.8;          // côté du cadre (px à l'écran)
  const kMin = () => cadre() / Math.max(nw, nh), kMax = () => (cadre() / Math.min(nw, nh)) * 5;

  const photo = (g, x, y, ks, alpha) => {
    g.save(); g.globalAlpha = alpha; g.translate(x, y); g.rotate(tour * Math.PI / 2); g.scale(ks, ks);
    g.drawImage(img, -nw / 2, -nh / 2); g.restore();
  };
  const trace = (g, x, y, F) => {   // contour du cadre : rond ou carré arrondi
    g.beginPath();
    if (forme === "rond") g.arc(x + F / 2, y + F / 2, F / 2, 0, Math.PI * 2);
    else { const r = F * 18 / COTE; g.moveTo(x + r, y); g.arcTo(x + F, y, x + F, y + F, r); g.arcTo(x + F, y + F, x, y + F, r); g.arcTo(x, y + F, x, y, r); g.arcTo(x, y, x + F, y, r); g.closePath(); }
  };
  const ecrire = (g, cx, y0, F) => {   // texte en bas du cadre (y0 = haut du cadre)
    const t = champ.value.trim(); if (!t) return;
    g.font = `bold ${F * 40 / COTE}px system-ui, sans-serif`; g.textAlign = "center"; g.lineJoin = "round"; g.lineWidth = F * 8 / COTE;
    g.strokeStyle = "#000"; g.fillStyle = "#fff";
    const y = y0 + F - F * (forme === "rond" ? 62 : 24) / COTE, large = forme === "rond" ? F * 250 / COTE : F - F * 30 / COTE;
    g.strokeText(t, cx, y, large); g.fillText(t, cx, y, large);
  };

  function dessiner() {
    if (!W) return;
    k = Math.min(kMax(), Math.max(kMin(), k));
    const F = cadre(), x = (W - F) / 2, y = (H - F) / 2, g = toile.getContext("2d");
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.fillStyle = "#111"; g.fillRect(0, 0, W, H);
    if (touche) photo(g, W / 2 + dx, H / 2 + dy, k, 0.35);          // le reste de la photo n'apparaît que pendant le toucher
    g.save(); trace(g, x, y, F); g.clip();
    g.fillStyle = "#fff"; g.fillRect(x, y, F, F);
    photo(g, W / 2 + dx, H / 2 + dy, k, 1);                          // le cadre : net
    ecrire(g, W / 2, y, F);
    if (contour) { trace(g, x, y, F); g.lineWidth = 6; g.strokeStyle = "#fff"; g.stroke(); }   // aperçu du trait (3 px visibles, comme à l'affichage)
    g.restore();
    if (!contour) { trace(g, x, y, F); g.setLineDash([2, 7]); g.lineCap = "round"; g.lineWidth = 2; g.strokeStyle = "#fff"; g.stroke(); g.setLineDash([]); }   // sans contour : simples points
  }
  function mesurer() {
    const r = toile.getBoundingClientRect(); if (!r.width || !r.height) return;
    dpr = Math.min(2, window.devicePixelRatio || 1); W = r.width; H = r.height;
    toile.width = Math.round(W * dpr); toile.height = Math.round(H * dpr);
    if (!k) k = cadre() / Math.min(nw, nh);   // au départ : la photo remplit le cadre
    dessiner();
  }
  champ.addEventListener("input", dessiner);

  const doigts = new Map();
  const ecart = () => { const [a, b] = [...doigts.values()]; return Math.hypot(a.x - b.x, a.y - b.y); };
  toile.addEventListener("pointerdown", (e) => { toile.setPointerCapture(e.pointerId); doigts.set(e.pointerId, { x: e.clientX, y: e.clientY }); touche = true; dessiner(); });
  toile.addEventListener("pointermove", (e) => {
    const p = doigts.get(e.pointerId); if (!p) return;
    const avant = doigts.size === 2 ? ecart() : 0, mx = e.clientX - p.x, my = e.clientY - p.y;
    p.x = e.clientX; p.y = e.clientY;
    if (avant) k *= ecart() / avant; else { dx += mx; dy += my; }
    dessiner();
  });
  for (const ev of ["pointerup", "pointercancel"]) toile.addEventListener(ev, (e) => { doigts.delete(e.pointerId); touche = doigts.size > 0; dessiner(); });

  const outil = (icone, nom, faire) => el("button", { type: "button", "aria-label": nom, title: nom, onclick: faire }, trait(icone));
  const btnTexte = outil("texte", "Ajouter un texte", () => { ligneTexte.hidden = !ligneTexte.hidden; if (!ligneTexte.hidden) champ.focus(); });
  // L'icône montre la forme VERS laquelle on bascule : rond si le sticker est carré, carré s'il est rond.
  const btnForme = outil(forme === "carre" ? "rond" : "carre", forme === "carre" ? "Passer en rond" : "Passer en carré", () => {
    forme = forme === "carre" ? "rond" : "carre";
    btnForme.replaceChildren(trait(forme === "carre" ? "rond" : "carre"));
    const nom = forme === "carre" ? "Passer en rond" : "Passer en carré"; btnForme.title = nom; btnForme.setAttribute("aria-label", nom);
    dessiner();
  });
  const btnContour = outil("contour", "Trait de contour", () => {
    contour = !contour; btnContour.setAttribute("aria-pressed", String(contour)); dessiner();
  });
  btnContour.setAttribute("aria-pressed", String(contour));
  const btnTourner = outil("tourner", "Tourner", () => { tour = (tour + 1) % 4; dessiner(); });

  const fermer = () => { window.removeEventListener("hashchange", fermer); obs.disconnect(); URL.revokeObjectURL(source); racine.remove(); };
  const valider = el("button", { type: "button", class: "envoyer stk-envoyer", "aria-label": "Envoyer", onclick: () => {
    valider.disabled = true;
    const F = cadre(), s = COTE / F, c = el("canvas", { width: COTE, height: COTE }), g = c.getContext("2d");
    g.fillStyle = "#fff"; g.fillRect(0, 0, COTE, COTE);
    photo(g, COTE / 2 + dx * s, COTE / 2 + dy * s, k * s, 1);
    ecrire(g, COTE / 2, 0, COTE);
    c.toBlob((blob) => { fermer(); if (blob) fini({ blob, forme, contour }); }, "image/jpeg", QUALITE);
  } });
  valider.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3.4 20.4 21 12 3.4 3.6l-.01 6.5L15 12 3.39 13.9z"/></svg>';

  const racine = el("div", { class: "stk-editeur", role: "dialog", "aria-modal": "true", "aria-label": "Créer un sticker" },
    el("div", { class: "stk-entete" }, outil("fermer", "Annuler", fermer), el("div", { class: "stk-outils" }, btnTexte, btnForme, btnContour, btnTourner)),
    ligneTexte, el("div", { class: "stk-scene" }, toile), valider);
  const obs = new ResizeObserver(mesurer);
  window.addEventListener("hashchange", fermer);
  couche(fermer, () => racine.isConnected);   // V0.16
  document.activeElement?.blur?.();
  document.body.append(racine);
  obs.observe(toile);
}

// ---------- Volet « Stickers » de la page Discussion ----------
export const lister = async () => (await tous()).sort((a, b) => (b.utilise || 0) - (a.utilise || 0));
export const creerNouveau = () => choisirImage(garderEtEnvoyer);
export async function envoyerEnregistre(s) {
  envoyerSticker({ blob: s.blob, forme: s.forme, contour: s.contour });
  await base("readwrite", (st) => st.put({ ...s, utilise: Date.now() }));
}
