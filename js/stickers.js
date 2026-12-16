// OnlyUs V0.14 : autocollants (récents, favoris, mes stickers, création). La bibliothèque reste sur CET appareil.
// Un sticker envoyé est une petite photo (384 px) ; sa forme est notée dans le nom du fichier (« _s » ou « _sc »).
import { el, toast } from "./ui.js";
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

// ---------- Panneau ----------
export function creerPanneau({ envoyer }) {
  const ONGLETS = [["recents", "Récents"], ["favoris", "Favoris"], ["miens", "Mes stickers"]];
  let onglet = "recents", urls = [], choisi = null;
  const entree = el("input", { type: "file", accept: "image/*", hidden: true, "aria-hidden": "true" });
  entree.addEventListener("change", () => {
    const f = entree.files?.[0]; entree.value = "";
    if (f) ouvrirEditeur(f, async (s) => { await noter(s, { mien: true, utilise: Date.now() }); envoyer(s); afficher(); });
  });
  const barre = el("div", { class: "stk-onglets", role: "group", "aria-label": "Stickers" }, ...ONGLETS.map(([id, nom]) =>
    el("button", { type: "button", "data-id": id, text: nom, onclick: () => { onglet = id; afficher(); } })));
  const actions = el("div", { class: "stk-actions", hidden: true });
  const grille = el("div", { class: "stk-grille" });
  const element = el("div", { class: "stk-vue", hidden: true }, barre, actions, grille, entree);

  function menu(s) {
    choisi = s;
    const bouton = (text, faire) => el("button", { type: "button", text, onclick: async () => { actions.hidden = true; await faire?.(); afficher(); } });
    actions.replaceChildren(
      bouton(s.favori ? "Retirer des favoris" : "Ajouter aux favoris", () => base("readwrite", (st) => st.put({ ...choisi, favori: !choisi.favori }))),
      bouton("Supprimer", () => base("readwrite", (st) => st.delete(choisi.id))),
      bouton("Annuler"));
    actions.hidden = false;
  }

  function tuile(s) {
    const url = URL.createObjectURL(s.blob); urls.push(url);
    const b = el("button", { type: "button", class: `stk-tuile stk-${s.forme}`, "aria-label": "Envoyer le sticker" }, el("img", { src: url, alt: "", draggable: "false" }));
    let delai = 0, long = false, x = 0, y = 0;
    const annuler = () => clearTimeout(delai);
    b.addEventListener("pointerdown", (e) => { long = false; x = e.clientX; y = e.clientY; delai = setTimeout(() => { long = true; menu(s); }, 450); });
    b.addEventListener("pointermove", (e) => { if (Math.hypot(e.clientX - x, e.clientY - y) > 10) annuler(); });
    for (const ev of ["pointerup", "pointercancel", "pointerleave"]) b.addEventListener(ev, annuler);
    b.addEventListener("contextmenu", (e) => { e.preventDefault(); annuler(); long = true; menu(s); });
    b.addEventListener("click", async () => {
      if (long) return;
      envoyer({ blob: s.blob, forme: s.forme });
      await base("readwrite", (st) => st.put({ ...s, utilise: Date.now() }));
    });
    return b;
  }

  async function afficher() {
    for (const b of barre.children) b.setAttribute("aria-pressed", String(b.dataset.id === onglet));
    actions.hidden = true;
    let liste = [];
    try { liste = await tous(); } catch { toast("Stickers indisponibles sur cet appareil.", "erreur"); }
    liste = liste.filter((s) => (onglet === "favoris" ? s.favori : onglet === "miens" ? s.mien : s.utilise)).sort((a, b) => b.utilise - a.utilise);
    urls.forEach(URL.revokeObjectURL); urls = [];
    const creer = el("button", { type: "button", class: "stk-tuile stk-creer", onclick: () => entree.click() }, el("span", { text: "+" }), el("small", { text: "Créer" }));
    grille.replaceChildren(creer, ...liste.map(tuile));
  }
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
  document.activeElement?.blur?.();
  document.body.append(racine);
  dessiner();
}
