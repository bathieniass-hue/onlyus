// OnlyUs V0.14 : autocollants (récents, favoris, mes stickers, création). La bibliothèque reste sur CET appareil.
// Un sticker envoyé est une petite photo (384 px) ; sa forme est notée dans le nom du fichier (« _s » ou « _sc »).
import { el, toast } from "./ui.js";
import { couche } from "./navigation.js";
import { state } from "./state.js";

export const CORPS_STICKER = "Autocollant";
const COTE = 384, QUALITE = 0.7;
export const formeDe = (chemin) => { const r = /_s(c?)\.jpg$/.exec(chemin || ""); return r ? (r[1] ? "rond" : "carre") : null; };
export const suffixe = (forme) => (forme === "rond" ? "_sc" : "_s");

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
export async function noter({ blob, forme }, champs) {
  const id = await empreinte(blob);
  const ancien = await base("readonly", (s) => s.get(id));
  await base("readwrite", (s) => s.put({ mien: false, favori: false, utilise: 0, ...ancien, id, blob, forme, ...champs }));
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
export async function ouvrirFiche({ blob, forme }, { rangee = false } = {}) {
  fermerFiche?.();
  let id, garde;
  try { id = await empreinte(blob); garde = await base("readonly", (s) => s.get(id)); }
  catch { return toast("Stickers indisponibles sur cet appareil.", "erreur"); }
  fermerFiche?.();
  const url = URL.createObjectURL(blob), ouverte = Date.now();
  const action = (icone, nom, faire) => el("button", { type: "button", class: "stk-action", onclick: faire }, trait(icone), el("span", { text: nom }));
  const liste = el("div", { class: "stk-menu" });
  const fermer = () => { window.removeEventListener("hashchange", fermer); racine.remove(); URL.revokeObjectURL(url); fermerFiche = null; };
  const terminer = async (champs, message) => { fermer(); await noter({ blob, forme }, champs); rafraichir(); toast(message, "info"); };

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
    }); }),
    action("creer", "Créez le vôtre", () => { fermer(); choisirImage(garderEtEnvoyer); }),
    ...(rangee ? [action("supprimer", "Supprimer", async () => { fermer(); await base("readwrite", (st) => st.delete(id)); rafraichir(); })] : []));

  const feuille = el("div", { class: "stk-feuille" },
    el("div", { class: "stk-tete" }, el("div", { class: "sp-poignee", "aria-hidden": "true" }),
      el("button", { type: "button", class: "stk-fermer", text: "✕", "aria-label": "Fermer", onclick: fermer }),
      el("img", { class: `stk-apercu stk-${forme}`, src: url, alt: "Autocollant" })),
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
    const b = el("button", { type: "button", class: `stk-tuile stk-${s.forme}`, "aria-label": "Envoyer le sticker" }, el("img", { src: url, alt: "", draggable: "false" }));
    let delai = 0, long = false, x = 0, y = 0;
    const annuler = () => clearTimeout(delai);
    const fiche = () => { annuler(); if (!long) { long = true; ouvrirFiche(s, { rangee: true }); } };
    b.addEventListener("pointerdown", (e) => { long = false; x = e.clientX; y = e.clientY; delai = setTimeout(fiche, 450); });
    b.addEventListener("pointermove", (e) => { if (Math.hypot(e.clientX - x, e.clientY - y) > 10) annuler(); });
    for (const ev of ["pointerup", "pointercancel", "pointerleave"]) b.addEventListener(ev, annuler);
    b.addEventListener("contextmenu", (e) => { e.preventDefault(); fiche(); });
    b.addEventListener("click", async () => {
      if (long) return;
      envoyer({ blob: s.blob, forme: s.forme });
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

// ---------- Création : déplacer, zoomer, tourner, forme, texte ----------
export async function ouvrirEditeur(fichier, fini) {
  const source = URL.createObjectURL(fichier);
  const img = new Image(); img.src = source;
  try { await img.decode(); } catch { URL.revokeObjectURL(source); return toast("Photo illisible ou format non pris en charge.", "erreur"); }

  const toile = el("canvas", { class: "stk-toile stk-carre", width: COTE, height: COTE });
  const zoom = el("input", { type: "range", min: "0", max: "1000", "aria-label": "Zoom" });
  const texte = el("input", { type: "text", class: "stk-texte", maxlength: "30", placeholder: "Texte (facultatif)" });
  let tour = 0, k, dx = 0, dy = 0, forme = "carre";
  const contient = () => COTE / Math.max(img.naturalWidth, img.naturalHeight);
  const remplit = () => COTE / Math.min(img.naturalWidth, img.naturalHeight);
  const kMax = () => remplit() * 5;
  k = remplit();

  function dessiner() {
    k = Math.min(kMax(), Math.max(contient(), k));
    zoom.value = String(Math.round(1000 * Math.log(k / contient()) / Math.log(kMax() / contient())));
    const g = toile.getContext("2d");
    g.fillStyle = "#fff"; g.fillRect(0, 0, COTE, COTE);
    g.save(); g.translate(COTE / 2 + dx, COTE / 2 + dy); g.rotate(tour * Math.PI / 2); g.scale(k, k);
    g.drawImage(img, -img.naturalWidth / 2, -img.naturalHeight / 2); g.restore();
    const t = texte.value.trim();
    if (t) {
      g.font = "bold 40px system-ui, sans-serif"; g.textAlign = "center"; g.lineJoin = "round"; g.lineWidth = 8;
      g.strokeStyle = "#000"; g.fillStyle = "#fff";
      const y = forme === "rond" ? COTE - 62 : COTE - 24, large = forme === "rond" ? 250 : COTE - 30;
      g.strokeText(t, COTE / 2, y, large); g.fillText(t, COTE / 2, y, large);
    }
  }
  zoom.addEventListener("input", () => { k = contient() * (kMax() / contient()) ** (zoom.value / 1000); dessiner(); });
  texte.addEventListener("input", dessiner);

  // Un doigt : déplacer. Deux doigts : zoomer.
  const doigts = new Map();
  const ecart = () => { const [a, b] = [...doigts.values()]; return Math.hypot(a.x - b.x, a.y - b.y); };
  toile.addEventListener("pointerdown", (e) => { toile.setPointerCapture(e.pointerId); doigts.set(e.pointerId, { x: e.clientX, y: e.clientY }); });
  toile.addEventListener("pointermove", (e) => {
    const p = doigts.get(e.pointerId); if (!p) return;
    const r = COTE / toile.clientWidth, avant = doigts.size === 2 ? ecart() : 0, mx = e.clientX - p.x, my = e.clientY - p.y;
    p.x = e.clientX; p.y = e.clientY;
    if (avant) k *= ecart() / avant; else { dx += mx * r; dy += my * r; }
    dessiner();
  });
  for (const ev of ["pointerup", "pointercancel"]) toile.addEventListener(ev, (e) => doigts.delete(e.pointerId));

  const formes = el("div", { class: "stk-formes" }, ...[["carre", "Carré"], ["rond", "Rond"]].map(([id, nom]) =>
    el("button", { type: "button", text: nom, "aria-pressed": String(id === forme), onclick: (e) => {
      forme = id; toile.className = `stk-toile stk-${id}`;
      for (const b of formes.querySelectorAll("[aria-pressed]")) b.setAttribute("aria-pressed", String(b === e.currentTarget));
      dessiner();
    } })), el("button", { type: "button", text: "⟳ Tourner", onclick: () => { tour = (tour + 1) % 4; dessiner(); } }));

  const fermer = () => { window.removeEventListener("hashchange", fermer); URL.revokeObjectURL(source); racine.remove(); };
  const valider = el("button", { type: "button", class: "stk-valider", text: "Envoyer", onclick: () => {
    valider.disabled = true;
    toile.toBlob((blob) => { fermer(); if (blob) fini({ blob, forme }); }, "image/jpeg", QUALITE);
  } });
  const racine = el("div", { class: "stk-editeur", role: "dialog", "aria-modal": "true", "aria-label": "Créer un sticker" },
    el("div", { class: "stk-entete" }, el("button", { type: "button", text: "✕", "aria-label": "Annuler", onclick: fermer }), el("strong", { text: "Créer un sticker" }), valider),
    el("div", { class: "stk-scene" }, toile), zoom, formes, texte);
  window.addEventListener("hashchange", fermer);
  couche(fermer, () => racine.isConnected);   // V0.16
  document.activeElement?.blur?.();
  document.body.append(racine);
  dessiner();
}

// ---------- Volet « Stickers » de la page Discussion ----------
export const lister = async () => (await tous()).sort((a, b) => (b.utilise || 0) - (a.utilise || 0));
export const creerNouveau = () => choisirImage(garderEtEnvoyer);
export async function envoyerEnregistre(s) {
  envoyerSticker({ blob: s.blob, forme: s.forme });
  await base("readwrite", (st) => st.put({ ...s, utilise: Date.now() }));
}
