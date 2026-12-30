// OnlyUs V0.14 (V0.19.7 : plusieurs packs par sticker, récents = derniers envoyés, mode « Gérer ») : autocollants (récents, favoris, mes stickers, création). La bibliothèque reste sur CET appareil.
// Un sticker envoyé est une petite photo (384 px) ; sa forme est notée dans le nom du fichier (« _s » ou « _sc »).
import { el, toast } from "../outils/ui.js";
import { couche } from "../outils/navigation.js";
import { state } from "../outils/state.js";

export const CORPS_STICKER = "Sticker";
export const CORPS_GIF = "GIF";
const GIF_MAX = 2 * 1024 * 1024;
const COTE = 384, QUALITE = 0.7;
export const formeDe = (chemin) => { const r = /_s(c?)o?\.(?:jpg|png|webp|gif)$/.exec(chemin || ""); if (r) return r[1] ? "rond" : "carre"; return /\.gif$/.test(chemin || "") ? "gif" : null; };
// le trait de contour n'est PAS dans l'image (« Modifier » peut donc l'enlever) : il est noté dans le nom du fichier
// (« o » en plus) et dessiné par l'affichage, pour tous les appareils.
export const contourDe = (chemin) => /_sc?o\.(?:jpg|png|webp|gif)$/.test(chemin || "");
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
// Plusieurs panneaux coexistent (discussion, visionneuse) : on vise ceux qui sont réellement affichés.
const panneaux = [];
const vivants = () => panneaux.filter((p) => p.element.isConnected);
const envoyerSticker = (s) => vivants().at(-1)?.envoyer(s);
const rafraichir = () => { for (const p of vivants()) if (!p.element.hidden) p.afficher(); };
const PACK_DEFAUT = "Mes stickers";
// un sticker peut être dans plusieurs packs (champ « packs »). Les anciens stickers (champ « pack » unique) sont lus tels quels.
const packsDe = (s) => (s?.packs ? [...s.packs] : s?.pack ? [s.pack] : s?.mien ? [PACK_DEFAUT] : []);
const dateDans = (s, n) => s?.packsLe?.[n] ?? s?.packLe ?? 0;
const portes = (s) => { const packs = packsDe(s); return { packs, packsLe: Object.fromEntries(packs.map((p) => [p, dateDans(s, p)])) }; };
const versPack = (s, n) => { const c = portes(s); return c.packs.includes(n) ? c : { packs: [...c.packs, n], packsLe: { ...c.packsLe, [n]: Date.now() } }; };
const nomsDePacks = async () => [...new Set((await tous()).flatMap(packsDe))];
/** Met à jour plusieurs stickers d'un coup (fn renvoie le nouvel objet, ou null pour supprimer). Lit la version la plus récente. */
async function majPlusieurs(ids, fn) {
  const db = await ouvrirBase();
  try {
    await new Promise((ok, non) => {
      const tx = db.transaction("stickers", "readwrite"), st = tx.objectStore("stickers");
      for (const id of ids) { const r = st.get(id); r.onsuccess = () => { if (!r.result) return; const n = fn(r.result); if (n === null) st.delete(id); else st.put(n); }; }
      tx.oncomplete = ok; tx.onerror = tx.onabort = () => non(tx.error);
    });
  } finally { db.close(); }
}
// Un sticker ENVOYÉ passe en tête des récents (on relit la fiche enregistrée : on n'écrase jamais un favori ou un pack modifié entre-temps).
const marquerEnvoye = (id) => majPlusieurs([id], (s) => ({ ...s, utilise: Date.now() }));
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

const action = (icone, nom, faire) => el("button", { type: "button", class: "stk-action", onclick: faire }, trait(icone), el("span", { text: nom }));
/** Page « Ajouter au pack » : nouveau pack en haut (saisie), puis les packs où le sticker n'est pas encore. Favoris : à la création. */
async function feuillePacks(ranger, deja = null, { favoris = false } = {}) {
  const noms = (await nomsDePacks()).filter((n) => !packsDe(deja).includes(n));
  const fermer = () => { window.removeEventListener("hashchange", fermer); racine.remove(); };
  let multiple = false;
  const ligne = (texte, icone) => {
    const b = el("button", { type: "button", class: "stk-action stk-choix", "aria-pressed": "false" }, trait(icone), el("span", { text: texte }));
    // Toucher : range tout de suite. Appui long : choix multiple, puis « Valider ».
    let minuteur = 0, long = false;
    const cocher = () => { b.setAttribute("aria-pressed", String(!actif(b))); majValider(); };
    b.addEventListener("pointerdown", () => { long = false; minuteur = setTimeout(() => { long = true; multiple = true; cocher(); }, 450); });
    for (const ev of ["pointerup", "pointercancel", "pointerleave"]) b.addEventListener(ev, () => clearTimeout(minuteur));
    b.addEventListener("contextmenu", (e) => e.preventDefault());
    b.addEventListener("click", () => {
      if (long) { long = false; return; }
      if (multiple) return cocher();
      b.setAttribute("aria-pressed", "true"); finir(choix());
    });
    return b;
  };
  const actif = (b) => Boolean(b) && b.getAttribute("aria-pressed") === "true";
  const favori = favoris ? ligne("Favoris", "favori") : null;
  const lignes = noms.map((n) => [n, ligne(n, "pack")]);
  const choix = () => ({ favori: actif(favori), noms: lignes.filter(([, b]) => actif(b)).map(([n]) => n) });
  const finir = (c) => { fermer(); ranger(c); };
  const valider = el("button", { type: "button", class: "btn btn-principal stk-valider", text: "Valider", hidden: true, onclick: () => finir(choix()) });
  const majValider = () => { const c = choix(); valider.hidden = !saisie.hidden || (!c.favori && !c.noms.length); };
  const nom = el("input", { type: "text", class: "stk-nom", maxlength: "24", placeholder: "Nom du nouveau pack", "aria-label": "Nom du nouveau pack" });
  const enregistrer = () => {
    const n = nom.value.trim(); if (!n) return nom.focus();
    const c = choix(); finir({ favori: c.favori, noms: [...c.noms, n] });
  };
  const basculerSaisie = (ouverte) => { saisie.hidden = !ouverte; nouveau.hidden = ouverte; nom.value = ""; majValider(); if (ouverte) nom.focus(); };
  const nouveau = action("creer", "Nouveau pack", () => basculerSaisie(true));
  const saisie = el("div", { class: "stk-saisie-pack", hidden: true }, nom, el("div", { class: "stk-saisie-boutons" },
    el("button", { type: "button", class: "stk-mot discret-mot", text: "Annuler", onclick: () => basculerSaisie(false) }),
    el("button", { type: "button", class: "stk-mot", text: "Enregistrer", onclick: enregistrer })));
  nom.addEventListener("keydown", (e) => { if (e.key === "Enter") enregistrer(); });
  const page = el("div", { class: "stk-feuille stk-page" },
    el("div", { class: "stk-page-tete" }, el("button", { type: "button", class: "stk-page-fermer", text: "✕", "aria-label": "Fermer", onclick: fermer }), el("strong", { text: "Ajouter au pack" })),
    el("div", { class: "stk-menu" }, nouveau, saisie, favori, ...lignes.map(([, b]) => b)), valider);
  const racine = el("div", { class: "stk-fiche", role: "dialog", "aria-modal": "true", "aria-label": "Ajouter au pack" }, page);
  couche(fermer, () => racine.isConnected);
  window.addEventListener("hashchange", fermer);
  document.body.append(racine);
}
/** Champs à enregistrer pour un sticker après le choix. */
function range(s, { favori, noms }) {
  let c = { ...s };
  for (const n of noms) c = { ...c, ...versPack(c, n) };
  return { ...(noms.length ? { packs: c.packs, packsLe: c.packsLe } : {}), ...(favori ? { favori: true, favoriLe: s.favori ? s.favoriLe || 0 : Date.now() } : {}) };
}

/** Garde un GIF dans « Mes GIF » ; renvoie sa fiche, ou null (trop lourd, stockage indisponible). */
export async function garderGif(fichier, champs = {}) {
  if (fichier.size > GIF_MAX) { toast("GIF trop lourd (2 Mo maximum).", "erreur"); return null; }
  const gif = { blob: new Blob([fichier], { type: "image/gif" }), forme: "gif", contour: false };
  try { await noter(gif, { utilise: Date.now(), ...champs }); }
  catch { toast("Impossible de garder ce GIF sur cet appareil.", "erreur"); return null; }
  rafraichir();
  return gif;
}

function choisirGif() {
  const entree = el("input", { type: "file", accept: "image/gif" });
  entree.addEventListener("change", async () => {
    const f = entree.files?.[0]; if (!f) return;
    const gif = await garderGif(f, { utilise: Date.now() });
    if (gif) envoyerSticker(gif);
  });
  entree.click();
}

function choisirImage(fini) {
  const entree = el("input", { type: "file", accept: "image/*,video/mp4,video/quicktime,video/webm" });
  entree.addEventListener("change", async () => {
    const f = entree.files?.[0]; if (!f) return;
    if (!f.type.startsWith("video/")) return ouvrirEditeur(f, fini);
    const { ouvrirCoupeSticker } = await import("./sticker-video.js");
    ouvrirCoupeSticker(f, (images) => ouvrirEditeur(null, fini, { images }));
  });
  entree.click();
}
// Sticker à montrer dans le panneau au prochain affichage (après un ajout aux favoris ou à un pack)
let viser = null;
const sectionDe = (c, avant = []) => { const n = c.noms.find((x) => !avant.includes(x)) || c.noms[0]; return n ? `pack:${n}` : "favoris"; };

async function garderEtEnvoyer(s, champs = {}) {
  await noter(s, { mien: true, utilise: Date.now(), ...champs });
  envoyerSticker(s);
  rafraichir();
}

let fermerFiche = null;
export async function ouvrirFiche({ blob, forme, contour }, { rangee = false, pack = null, envoyer = null, surChange = null, voir = null } = {}) {
  fermerFiche?.();
  let id, garde;
  try { id = await empreinte(blob); garde = await base("readonly", (s) => s.get(id)); }
  catch { return toast("Stickers indisponibles sur cet appareil.", "erreur"); }
  fermerFiche?.();
  const url = URL.createObjectURL(blob), ouverte = Date.now();
  const liste = el("div", { class: "stk-menu" });
  const fermer = () => { window.removeEventListener("hashchange", fermer); racine.remove(); URL.revokeObjectURL(url); fermerFiche = null; };
  const terminer = async (champs, message) => { fermer(); await noter({ blob, forme, contour }, champs); rafraichir(); surChange?.(); toast(message, "info"); };

  const choisirPack = () => feuillePacks((c) => {
    viser = { id, cle: sectionDe(c, garde ? packsDe(garde) : []) };
    terminer(range(garde || {}, c), "Sticker rangé");
  }, garde);

  liste.append(
    action(garde?.favori ? "retirer" : "favori", garde?.favori ? "Retirer des favoris" : "Ajouter aux favoris",
      () => {
      if (!garde?.favori) viser = { id, cle: "favoris" };
      terminer({ favori: !garde?.favori, favoriLe: Date.now() }, garde?.favori ? "Retiré des favoris" : "Ajouté aux favoris");
    }),
    action("pack", "Ajouter au pack de stickers", choisirPack),
    // Retirer d'UN pack (seulement si le sticker reste rangé ailleurs : il ne devient jamais introuvable).
    ...(rangee && pack && garde && packsDe(garde).includes(pack) && (packsDe(garde).length > 1 || garde.favori)
      ? [action("pack", `Retirer du pack « ${pack} »`, () => terminer({ packs: packsDe(garde).filter((p) => p !== pack) }, "Retiré du pack"))] : []),
    ...(blob.type === "image/gif" ? [] : [action("modifier", "Modifier", () => { fermer(); ouvrirEditeur(blob, async (s) => {
      // Depuis le panneau, la version modifiée remplace l'ancienne ; depuis la discussion, elle s'ajoute.
      if (rangee) await base("readwrite", (st) => st.delete(id));
      await garderEtEnvoyer(s, garde ? { favori: garde.favori, favoriLe: garde.favoriLe, ...(packsDe(garde).length ? portes(garde) : {}) } : {});
    }, { forme, contour, entier: true }); })]),
    action("creer", "Créez le vôtre", () => { fermer(); choisirImage(garderEtEnvoyer); }),
    ...(rangee ? [action("supprimer", "Supprimer", async () => { fermer(); await base("readwrite", (st) => st.delete(id)); rafraichir(); })] : []));

  if (voir) {
    const b = action("pack", "Ouvrir dans la discussion", () => { fermer(); voir(); });
    const dessin = b.querySelector("svg");
    if (dessin) dessin.innerHTML = '<path d="M4 5h16v11H9l-5 4z"/>';
    liste.prepend(b);
  }

  const feuille = el("div", { class: "stk-feuille" },
    el("div", { class: "stk-tete" }, el("div", { class: "sp-poignee", "aria-hidden": "true" }),
      el("button", { type: "button", class: "stk-fermer", text: "✕", "aria-label": "Fermer", onclick: fermer }),
      el("img", { class: `stk-apercu stk-${forme}${contour ? " stk-contour" : ""}`, src: url, alt: "Sticker" })),
    liste);
  if (envoyer) {
    const b = el("button", { type: "button", class: "stk-envoi-fiche", "aria-label": "Envoyer le sticker", onclick: () => { fermer(); envoyer(); } });
    b.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20l17-8L4 4v6l11 2-11 2z"/></svg>';
    feuille.append(b);
  }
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
// « Gérer » (bouton de l'en-tête) = sélection de plusieurs stickers : favori, ajouter au pack, supprimer.
export function creerPanneau({ envoyer }) {
  let urls = [], sections = new Map(), tabs = new Map(), rang = 0, gestion = false, armeSuppr = 0, gifs = false;
  const choisis = new Set();
  const defile = el("div", { class: "emoji-defile stk-defile" });
  const onglets = el("div", { class: "emoji-onglets stk-barre", role: "group", "aria-label": "Stickers" });
  const outil = (icone, nom, faire) => el("button", { type: "button", "aria-label": nom, title: nom, onclick: faire }, trait(icone));
  const nb = el("span", { text: "" });
  const bFavori = outil("favori", "Favoris : ajouter ou retirer", () => lot(async (sel) => {
    const tousFavoris = sel.every((s) => s.favori);
    await majPlusieurs(sel.map((s) => s.id), (s) => ({ ...s, favori: !tousFavoris, favoriLe: s.favori ? s.favoriLe || 0 : Date.now() }));
    toast(tousFavoris ? "Retirés des favoris" : "Ajoutés aux favoris", "info");
  }));
  const bPack = outil("pack", "Ajouter au pack", () => { if (choisis.size) feuillePacks((c) => lot(async (sel) => {
    await majPlusieurs(sel.map((s) => s.id), (s) => ({ ...s, ...range(s, c) }));
    toast("Stickers rangés", "info");
  })); });
  const bSuppr = outil("supprimer", "Supprimer", async () => {
    if (!choisis.size) return;
    if (!armeSuppr) {   // un 1er appui demande confirmation (3 s), le 2e supprime
      bSuppr.classList.add("stk-confirme"); bSuppr.replaceChildren(`Supprimer (${choisis.size}) ?`);
      armeSuppr = setTimeout(desarmer, 3000); return;
    }
    desarmer();
    await lot(async (sel) => { await majPlusieurs(sel.map((s) => s.id), () => null); toast(sel.length > 1 ? "Stickers supprimés" : "Sticker supprimé", "info"); });
  });
  const barre = el("div", { class: "stk-gestion-barre", hidden: true }, nb, bFavori, bPack, bSuppr);
  const element = el("div", { class: "stk-vue", hidden: true }, barre, defile, onglets);
  const activer = (cle) => { for (const [c, t] of tabs) t.setAttribute("aria-pressed", String(c === cle)); };

  function desarmer() { clearTimeout(armeSuppr); armeSuppr = 0; bSuppr.classList.remove("stk-confirme"); bSuppr.replaceChildren(trait("supprimer")); }
  function majBarre() {
    desarmer();
    nb.textContent = choisis.size ? `${choisis.size} sélectionné${choisis.size > 1 ? "s" : ""}` : "Touchez des stickers";
    for (const b of [bFavori, bPack, bSuppr]) b.disabled = !choisis.size;
  }
  /** Applique une action aux stickers sélectionnés (versions enregistrées les plus récentes), puis vide la sélection. */
  async function lot(faire) {
    try {
      const sel = (await tous()).filter((s) => choisis.has(s.id));
      if (sel.length) await faire(sel);
    } catch { toast("Action impossible sur cet appareil.", "erreur"); }
    choisis.clear(); majBarre(); afficher();
  }
  function basculer() {
    gestion = !gestion; choisis.clear();
    element.classList.toggle("stk-gestion", gestion); barre.hidden = !gestion;
    majBarre(); rafraichir();
    return gestion;
  }
  const quitter = () => { if (gestion) basculer(); };

  defile.addEventListener("scroll", () => {
    let courant = null;
    for (const [c, s] of sections) if (s.offsetTop <= defile.scrollTop + 12) courant = c;
    if (courant) activer(courant);
  }, { passive: true });

  function tuile(s, nomPack = null) {
    const url = URL.createObjectURL(s.blob); urls.push(url);
    const b = el("button", { type: "button", class: `stk-tuile stk-${s.forme}${s.contour ? " stk-contour" : ""}${choisis.has(s.id) ? " stk-choisi" : ""}`, "aria-label": gifs ? "Envoyer le GIF" : "Envoyer le sticker", "data-id": s.id }, el("img", { src: url, alt: "", draggable: "false" }));
    let delai = 0, long = false, x = 0, y = 0;
    const annuler = () => clearTimeout(delai);
    const fiche = () => { annuler(); if (!long && !gestion && s.forme !== "gif") { long = true; ouvrirFiche(s, { rangee: true, pack: nomPack }); } };
    b.addEventListener("pointerdown", (e) => { long = false; x = e.clientX; y = e.clientY; delai = setTimeout(fiche, 450); });
    b.addEventListener("pointermove", (e) => { if (Math.hypot(e.clientX - x, e.clientY - y) > 10) annuler(); });
    for (const ev of ["pointerup", "pointercancel", "pointerleave"]) b.addEventListener(ev, annuler);
    b.addEventListener("contextmenu", (e) => { e.preventDefault(); fiche(); });
    b.addEventListener("click", async () => {
      if (gestion) {   // mode « Gérer » : toucher = (dé)sélectionner, partout où ce sticker apparaît
        const on = !choisis.has(s.id); if (on) choisis.add(s.id); else choisis.delete(s.id);
        for (const t of defile.querySelectorAll(`.stk-tuile[data-id="${s.id}"]`)) t.classList.toggle("stk-choisi", on);
        majBarre(); return;
      }
      if (long) return;
      envoyer({ blob: s.blob, forme: s.forme, contour: s.contour });
      try { await marquerEnvoye(s.id); replacer(); } catch { /* récents indisponibles : l'envoi reste valable */ }
    });
    return b;
  }

  // les tuiles glissent vers leur nouvelle place, puis la nouvelle apparaît.
  const cleDe = (t) => `${t.closest("section").dataset.cle}|${t.dataset.id}`;
  const places = () => new Map([...defile.querySelectorAll(".stk-tuile[data-id]")].map((t) => [cleDe(t), { r: t.getBoundingClientRect(), premier: t === t.parentElement.querySelector(".stk-tuile[data-id]") }]));
  function animer(avant) {
    if (!avant.size || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    for (const [cle, { r, premier }] of places()) {
      const t = [...defile.querySelectorAll(".stk-tuile[data-id]")].find((x) => cleDe(x) === cle), v = avant.get(cle);
      if (!v || (premier && !v.premier && cle.startsWith("recents|"))) {
        t.animate([{ opacity: 0, transform: "scale(.5)" }, { opacity: 1, transform: "none" }], { duration: 120, easing: "ease-out", fill: "backwards" });
      } else if (v.r.left !== r.left || v.r.top !== r.top) {
        t.animate([{ transform: `translate(${v.r.left - r.left}px, ${v.r.top - r.top}px)` }, { transform: "none" }], { duration: 160, easing: "cubic-bezier(.2, .8, .3, 1)" });
      }
    }
  }
  // Envois rapides : on ne reconstruit pas la grille sous le doigt (sinon le toucher suivant serait perdu).
  let doigt = false, attente = 0, bouge = -1000;
  defile.addEventListener("scroll", (e) => { if (e.isTrusted) bouge = performance.now(); }, { passive: true });
  const replacer = () => { clearTimeout(attente); attente = setTimeout(() => (doigt ? replacer() : rafraichir()), 60); };
  defile.addEventListener("pointerdown", () => { doigt = true; });
  for (const n of ["pointerup", "pointercancel"]) defile.addEventListener(n, () => { doigt = false; });
  async function afficher() {
    const mien = ++rang;
    let liste = [];
    try { liste = await tous(); } catch { toast("Stickers indisponibles sur cet appareil.", "erreur"); }
    if (mien !== rang) return;
    liste = liste.filter((s) => (s.forme === "gif") === gifs);
        urls.forEach(URL.revokeObjectURL); urls = [];
    for (const id of [...choisis]) if (!liste.some((s) => s.id === id)) choisis.delete(id);
    const packs = new Map(), entrees = [];
    for (const s of liste) for (const n of packsDe(s)) entrees.push([n, s, dateDans(s, n)]);
    for (const [n, s] of entrees.sort((a, b) => b[2] - a[2])) { if (!packs.has(n)) packs.set(n, []); packs.get(n).push(s); }
    const groupes = [
      ["recents", "Récents", liste.filter((s) => s.utilise).sort((a, b) => b.utilise - a.utilise).slice(0, 15), trait("recents")],   // derniers ENVOYÉS
      ["favoris", "Favoris", liste.filter((s) => s.favori).sort((a, b) => (b.favoriLe || 0) - (a.favoriLe || 0)), trait("favori")],   // le dernier ajouté est en premier
      // L'icône d'un pack est son premier sticker.
      ...[...packs].map(([n, l]) => { const u = URL.createObjectURL(l.at(-1).blob); urls.push(u); return [`pack:${n}`, n, l, el("img", { src: u, alt: "" })]; }),
    ];
    if (gifs) groupes.splice(0, groupes.length, ["recents", "Mes GIF", liste.sort((a, b) => (b.utilise || 0) - (a.utilise || 0)), trait("recents")]);
    onglets.hidden = gifs; bFavori.hidden = bPack.hidden = gifs;
    sections = new Map(); tabs = new Map();
    for (const [cle, nom, contenu, icone] of groupes) {
      const grille = el("div", { class: "stk-grille" });
      if (cle === "recents") grille.append(el("button", { type: "button", class: "stk-tuile stk-creer", onclick: () => (gifs ? choisirGif() : choisirImage(garderEtEnvoyer)) },
        el("span", { text: "+" }), el("small", { text: gifs ? "Importer" : "Créer" })));
      grille.append(...contenu.map((s) => tuile(s, cle.startsWith("pack:") ? nom : null)));
      sections.set(cle, el("section", { "data-cle": cle }, el("h3", { text: nom }), grille));
      tabs.set(cle, el("button", { type: "button", "aria-label": nom, title: nom, onclick: () => { activer(cle); defile.scrollTop = sections.get(cle).offsetTop; } }, icone));
    }
    await Promise.all([...sections.values()].flatMap((s) => [...s.querySelectorAll("img")]).map((i) => i.decode().catch(() => {})));   // pas de clignotement
    if (mien !== rang) return;
    // Pendant un défilement (même après le lever du doigt), on attend : la position n'est plus ramenée en arrière
    if ((doigt || performance.now() - bouge < 250) && defile.querySelector(".stk-tuile")) return replacer();
    const position = defile.scrollTop;   // lue au dernier moment
    const avant = places();
    defile.replaceChildren(...sections.values());
    onglets.replaceChildren(...tabs.values());
    defile.scrollTop = position;
    animer(avant);
    activer("recents");
    const cible = viser && sections.get(viser.cle)?.querySelector(`.stk-tuile[data-id="${viser.id}"]`);
    if (cible && defile.clientHeight) {   // seulement si le panneau est affiché
      defile.scrollTop += cible.getBoundingClientRect().top - defile.getBoundingClientRect().top - 40;
      viser = null;
    }
    defile.dispatchEvent(new Event("scroll"));
  }
  panneaux.push({ element, envoyer, afficher });
  const choisirType = (g) => { if (g !== gifs) { quitter(); gifs = g; defile.replaceChildren(); onglets.replaceChildren(); defile.scrollTop = 0; } };
  return { element, barre, afficher, basculer, quitter, choisirType };
}

// ---------- Création : la photo entière est visible, seul le cadre est net ----------
// Un doigt : déplacer la photo. Deux doigts : zoomer. En haut : texte, forme (rond / carré), rotation. En bas à droite : envoyer.
export async function ouvrirEditeur(fichier, fini, initial = {}) {
  const film = initial.images;   // sticker vidéo : images déjà extraites
  const source = film ? "" : URL.createObjectURL(fichier);
  let img = film ? film[0] : new Image();
  if (!film) img.src = source;
  try { if (!film) await img.decode(); } catch { URL.revokeObjectURL(source); return toast("Photo illisible ou format non pris en charge.", "erreur"); }

  const toile = el("canvas", { class: "stk-toile" });
  const champ = el("input", { type: "text", class: "stk-texte", maxlength: "30", placeholder: "Texte (facultatif)", "aria-label": "Texte du sticker" });
  const ligneTexte = el("div", { class: "stk-texte-ligne", hidden: true }, champ);
  let tour = 0, k = 0, dx = 0, dy = 0, forme = initial.forme || "carre", contour = initial.contour ?? true, touche = false, W = 0, H = 0, dpr = 1;
  const nw = img.naturalWidth || img.width, nh = img.naturalHeight || img.height;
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

  // Partie du cadre réellement couverte par l'image (et le texte).
  function bornes(F, x, y, cx, cy, ks) {
    const [l, h] = tour % 2 ? [nh * ks, nw * ks] : [nw * ks, nh * ks];
    let x1 = Math.max(x, cx - l / 2), y1 = Math.max(y, cy - h / 2), x2 = Math.min(x + F, cx + l / 2), y2 = Math.min(y + F, cy + h / 2);
    if (champ.value.trim()) { x1 = Math.min(x1, x + F * 0.04); x2 = Math.max(x2, x + F * 0.96); y1 = Math.min(y1, y + F * 0.8); y2 = Math.max(y2, y + F * 0.98); }
    return { x: x1, y: y1, w: x2 - x1, h: y2 - y1 };
  }
  function dessiner() {
    if (!W) return;
    k = Math.min(kMax(), Math.max(kMin(), k));
    const F = cadre(), x = (W - F) / 2, y = (H - F) / 2, g = toile.getContext("2d");
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.fillStyle = "#111"; g.fillRect(0, 0, W, H);
    if (touche) photo(g, W / 2 + dx, H / 2 + dy, k, 0.35);          // le reste de la photo n'apparaît que pendant le toucher
    g.save(); trace(g, x, y, F); g.clip();
        photo(g, W / 2 + dx, H / 2 + dy, k, 1);                          // le cadre : net
    ecrire(g, W / 2, y, F);
    if (contour) {   // le trait suit l'image, pas le cadre vide
      const b = bornes(F, x, y, W / 2 + dx, H / 2 + dy, k);
      if (forme === "rond") trace(g, x, y, F); else { g.beginPath(); g.rect(b.x, b.y, b.w, b.h); }
      g.lineWidth = 4; g.strokeStyle = "#fff"; g.stroke();
    }
    g.restore();
    if (touche) { trace(g, x, y, F); g.setLineDash([6, 6]); g.lineWidth = 2; g.strokeStyle = "#38bdf8"; g.stroke(); g.setLineDash([]); }   // limite fixe du sticker, visible seulement au toucher
  }
  function mesurer() {
    const r = toile.getBoundingClientRect(); if (!r.width || !r.height) return;
    dpr = Math.min(2, window.devicePixelRatio || 1); W = r.width; H = r.height;
    toile.width = Math.round(W * dpr); toile.height = Math.round(H * dpr);
    if (!k) k = kMin();   // au départ : la photo entière est visible dans le cadre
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
  const produire = async (suite) => {
    if (film) return produireAnime(suite);
    const F = cadre(), s = COTE / F, c = el("canvas", { width: COTE, height: COTE }), g = c.getContext("2d");
    if (forme === "rond") { trace(g, 0, 0, COTE); g.clip(); }
    photo(g, COTE / 2 + dx * s, COTE / 2 + dy * s, k * s, 1);
    ecrire(g, COTE / 2, 0, COTE);
    // Carré : on retire le vide autour de l'image (le sticker garde ses proportions). WebP, ou PNG si le téléphone ne sait pas l'écrire.
    const b = forme === "rond" ? { x: 0, y: 0, w: COTE, h: COTE } : bornes(COTE, 0, 0, COTE / 2 + dx * s, COTE / 2 + dy * s, k * s);
    if (b.w < 8 || b.h < 8) { valider.disabled = false; return toast("L'image est hors du cadre.", "erreur"); }
    const sortie = el("canvas", { width: Math.round(b.w), height: Math.round(b.h) });
    sortie.getContext("2d").drawImage(c, -b.x, -b.y);
    sortie.toBlob((blob) => { fermer(); if (blob) suite({ blob, forme, contour }); }, "image/webp", 0.85);
  };
  // Même cadrage, forme et texte sur chaque image, puis assemblage en GIF (2 Mo au plus)
  const produireAnime = async (suite) => {
    const { encoder } = await import("./gif.js");
    await new Promise((r) => setTimeout(r, 30));
    clearInterval(animation);
    let blob;
    for (const cote of [256, 200, 160, 128]) {
      const s = cote / cadre(), images = [];
      const b = forme === "rond" ? { x: 0, y: 0, w: cote, h: cote } : bornes(cote, 0, 0, cote / 2 + dx * s, cote / 2 + dy * s, k * s);
      if (b.w < 8 || b.h < 8) { valider.disabled = false; return toast("L'image est hors du cadre.", "erreur"); }
      for (const vue of film) {
        img = vue;
        const c = el("canvas", { width: cote, height: cote }), g = c.getContext("2d", { willReadFrequently: true });
        if (forme === "rond") { trace(g, 0, 0, cote); g.clip(); }
        photo(g, cote / 2 + dx * s, cote / 2 + dy * s, k * s, 1);
        ecrire(g, cote / 2, 0, cote);
        images.push(g.getImageData(Math.round(b.x), Math.round(b.y), Math.round(b.w), Math.round(b.h)));
      }
      blob = encoder(images, 8);
      if (blob.size <= GIF_MAX) break;
    }
    fermer();
    if (blob.size > GIF_MAX) return toast("Sticker trop lourd : choisissez un extrait plus court.", "erreur");
    suite({ blob, forme, contour });
  };
  let animation = 0, rangVue = 0;
  const valider = el("button", { type: "button", class: "envoyer stk-envoyer", "aria-label": "Envoyer", onclick: () => { if (valider.disabled) return; valider.disabled = true; produire(fini); } });
  // ranger dans un pack SANS envoyer ; tout se ferme ensuite.
  const auPack = el("button", { type: "button", class: "stk-au-pack", onclick: () => feuillePacks((c) => produire(async (s) => {
    try {
      const id = await empreinte(s.blob), ancien = await base("readonly", (st) => st.get(id));
      await noter(s, { mien: true, ...range(ancien || {}, c) });
      viser = { id, cle: sectionDe(c, ancien ? packsDe(ancien) : []) };
      rafraichir(); toast("Sticker rangé", "info");
    } catch { toast("Stickers indisponibles sur cet appareil.", "erreur"); }
  }), null, { favoris: true }) }, trait("pack"), el("span", { text: "Ajouter au pack" }));
  valider.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3.4 20.4 21 12 3.4 3.6l-.01 6.5L15 12 3.39 13.9z"/></svg>';

  const racine = el("div", { class: "stk-editeur", role: "dialog", "aria-modal": "true", "aria-label": "Créer un sticker" },
    el("div", { class: "stk-entete" }, outil("fermer", "Annuler", fermer), el("div", { class: "stk-outils" }, btnTexte, btnForme, btnContour, btnTourner)),
    ligneTexte, el("div", { class: "stk-scene" }, toile), auPack, valider);
  const obs = new ResizeObserver(mesurer);
  window.addEventListener("hashchange", fermer);
  couche(fermer, () => racine.isConnected);   // V0.16
  document.activeElement?.blur?.();
  document.body.append(racine);
  obs.observe(toile);
  if (film) animation = setInterval(() => {
    if (!racine.isConnected) return clearInterval(animation);
    img = film[++rangVue % film.length]; dessiner();
  }, 80);
}

// ---------- Volet « Stickers » de la page Discussion ----------
export const lister = async () => (await tous()).filter((s) => s.forme !== "gif").sort((a, b) => (b.utilise || 0) - (a.utilise || 0));
export const creerNouveau = () => choisirImage(garderEtEnvoyer);
// image collée. Elle est montrée entière au départ (un sticker ou un emoji ne doit pas être rogné).
export const creerDepuisImage = (fichier) => ouvrirEditeur(fichier, garderEtEnvoyer, { entier: true });
export async function envoyerEnregistre(s) {
  envoyerSticker({ blob: s.blob, forme: s.forme, contour: s.contour });
  await marquerEnvoye(s.id);
}

// Bibliothèque : fiches des images données, favoris et suppression (fenêtre « Stickers »).
export const fichesDe = async (blobs) => Promise.all(blobs.map(async (b) => { const id = await empreinte(b); return base("readonly", (s) => s.get(id)); }));
export const retirerDeLaBibliotheque = (ids) => Promise.all(ids.map((id) => base("readwrite", (s) => s.delete(id))));
