// Discussion : volets Photos, Épinglés et Stickers.
import { ouvrirVolet } from "./volet.js";
import * as stickers from "./stickers.js";
import { CONVERSATION, naviguer, couche } from "../outils/navigation.js";
import { el, toast, heure } from "../outils/ui.js";
import * as local from "../outils/local-db.js";
import * as menu from "./message-menu.js";
import * as photos from "./photos.js";
import { state } from "../outils/state.js";
import { msgs, masques } from "./chat-partage.js";
import { images } from "./coupe.js";
import { messageDePhoto, ouvrirPhoto, auteurDe, ligneApercu, apercuDe, miniature, messagesPhotos, cheminDe } from "./chat-bulles.js";
import { envoyerPhotos } from "./chat-envoi.js";
import { selectionner, supprimerSelection, quitterSelection, elementsEpingles, allerAuMessage, basculerEpingle } from "./chat-actions.js";

// photos déjà dans la discussion (les plus récentes d'abord), proposées dans l'écran de sélection.
// ----- Volets des trois boutons -----
const volet_vide = (texte) => el("p", { class: "volet-vide", text: texte });
function ouvrirPuis(faire) {
  window.addEventListener("hashchange", () => setTimeout(faire), { once: true });
  naviguer(CONVERSATION);
}

// Galerie « Photos » (accueil de la discussion et discussion). Toucher = ouvrir la photo ; APPUI LONG = sélectionner
// (puis toucher pour ajouter / retirer) ; barre : Renvoyer, Partager, Supprimer ; Retour ou ✕ = quitter la sélection.
// petite copie (320 px) de chaque photo pour la grille : le défilement reste fluide (les photos entières pèsent lourd à décoder).
const vignettes = new Map();   // chemin -> url ; shortcut: gardées jusqu'à la fermeture de l'app, quelques Ko chacune
const vignettesEnCours = new Map();
let fileVignettes = Promise.resolve();   // une à la fois : pas de pic de décodage pendant l'ouverture du volet
function vignette(chemin) {
  if (vignettes.has(chemin)) return Promise.resolve(vignettes.get(chemin));
  if (!vignettesEnCours.has(chemin)) {
    const p = fileVignettes.then(() => creerVignette(chemin));
    fileVignettes = p.catch(() => {});
    vignettesEnCours.set(chemin, p);
    p.finally(() => vignettesEnCours.delete(chemin)).catch(() => {});
  }
  return vignettesEnCours.get(chemin);
}
async function creerVignette(chemin) {
  try {
    if (photos.estVideo(chemin)) {   // vidéo : jamais téléchargée juste pour sa vignette
      const locale = await local.lirePhoto(chemin);
      const url = locale ? (await images(locale))[0] : null;
      if (url) vignettes.set(chemin, url);
      return url;
    }
    const blob = await photos.blobPhoto(chemin);
    if (!blob) return null;
    const bmp = await createImageBitmap(blob, { resizeWidth: 320, resizeQuality: "medium" });
    const c = el("canvas"); c.width = bmp.width; c.height = bmp.height;
    c.getContext("2d").drawImage(bmp, 0, 0); bmp.close();
    const petite = await new Promise((ok) => c.toBlob(ok, "image/jpeg", 0.8));
    if (!petite) throw new Error("vignette");
    const url = URL.createObjectURL(petite);
    vignettes.set(chemin, url);
    return url;
  } catch { return photos.urlPhoto(chemin); }   // navigateur sans redimensionnement : la photo entière, comme avant
}
// Favoris (photos, épingles) : gardés sur ce téléphone.
const CLE = "onlyus-favoris";
const lireFavoris = () => { try { return new Set(JSON.parse(localStorage.getItem(CLE)) || []); } catch { return new Set(); } };
function basculerFavoris(cles) {
  const f = lireFavoris(), ajouter = cles.some((c) => !f.has(c));
  for (const c of cles) if (ajouter) f.add(c); else f.delete(c);
  try { localStorage.setItem(CLE, JSON.stringify([...f])); } catch { return toast("Favoris indisponibles.", "info"); }
  toast(ajouter ? "Ajouté aux favoris" : "Retiré des favoris", "info");
}
const garde = (onglet, m, cle) => onglet === "tout" || (onglet === "favoris" ? lireFavoris().has(cle) : Boolean(m) && (m.sender_id === state.me.id) === (onglet === "envoye"));
function barreOnglets(choisir) {
  const boutons = [["tout", "Tout"], ["favoris", "Favoris"], ["recu", "Reçu"], ["envoye", "Envoyé"]].map(([cle, nom], i) =>
    el("button", { type: "button", role: "tab", "aria-selected": String(!i), text: nom, onclick: (e) => {
      for (const x of boutons) x.setAttribute("aria-selected", String(x === e.currentTarget));
      choisir(cle);
    } }));
  return el("div", { class: "vg-onglets", role: "tablist" }, ...boutons);
}
const parJour = (liste, quand, faire) => {
  let dernier = "";
  return liste.flatMap((x) => {
    const j = periodeDe(quand(x));
    const titre = j !== dernier ? el("h3", { class: "vg-periode", text: j }) : null;
    dernier = j;
    return titre ? [titre, faire(x)] : [faire(x)];
  });
};
const stickersDeLaDiscussion = () => [...msgs.values()]
  .filter((m) => m.statut === "ok" && !m.supprime && !masques.has(m.id) && stickers.formeDe(cheminDe(m)))
  .sort((a, b) => new Date(b.created_at) - new Date(a.created_at)).map(cheminDe);

function voletPhotos() {
  const { corps, fermer, tete } = ouvrirVolet("Photos", { plein: true });
  grillePhotos(corps, fermer, { tete });
}

// Grille avec sélection (appui long), partagée par le volet « Photos » et l'écran d'envoi (« Dans la discussion »).
function grillePhotos(corps, fermer, { tete = null, sticker = false, depart = "tout", onglets = true } = {}) {
  const source = sticker ? stickersDeLaDiscussion : photosDeLaDiscussion;
  let onglet = depart;
  const choisies = new Set();      // chemins sélectionnés
  const fichiers = new Map();      // chemin -> File, préparé d'avance : le partage exige un geste direct
  let avale = false, couchePosee = false;
  const grille = el("div", { class: "volet-grille" });
  const nb = el("span", { class: "vg-nb" });
  const ordre = () => source().filter((c) => choisies.has(c)).reverse();   // du plus ancien au plus récent
  const bouton = (icone, libelle, auClic) => el("button", { type: "button", class: "vg-btn", "aria-label": libelle, title: libelle, onclick: auClic }, menu.icone(icone, 22));
  const barre = el("div", { class: "vg-barre", hidden: true },
    el("button", { type: "button", class: "vg-x", "aria-label": "Annuler la sélection", text: tete ? "←" : "✕", onclick: () => quitter() }), nb,
    ...(tete ? [el("button", { type: "button", class: "vg-btn", "aria-label": "Favori", text: "☆", onclick: () => { basculerFavoris([...choisies]); quitter(); dessiner(); } })] : []),
    ...(sticker ? [] : [bouton("renvoyer", "Renvoyer", () => renvoyer()), bouton("partager", "Partager", () => partager())]), bouton("supprimer", "Supprimer", () => supprimer()));
  if (tete) {   // sélection : la barre remplace le titre, sur la même bande
    tete.append(barre);
    if (onglets) corps.append(barreOnglets((o) => { onglet = o; choisies.clear(); dessiner(); }));
    corps.append(grille);
  } else corps.append(barre, grille);

  function maj() {
    const n = choisies.size;
    barre.hidden = n === 0;
    nb.textContent = String(n); nb.setAttribute("aria-label", `${n} sélectionnée${n > 1 ? "s" : ""}`);
    grille.classList.toggle("en-choix", n > 0);
    for (const t of grille.children) t.classList.toggle("choisie", choisies.has(t.dataset.chemin));
    if (n && !couchePosee) { couchePosee = true; couche(quitter, () => choisies.size > 0); }   // Retour du téléphone : d'abord quitter la sélection
    if (!n) couchePosee = false;
  }
  function quitter() { choisies.clear(); maj(); }
  function basculer(chemin, forcer = false) {
    if (forcer || !choisies.has(chemin)) choisies.add(chemin); else choisies.delete(chemin);
    if (choisies.has(chemin) && !fichiers.has(chemin)) {
      photos.blobPhoto(chemin).then((b) => { if (b) fichiers.set(chemin, photos.enFichier(b, `onlyus-${fichiers.size + 1}-${Date.now()}`)); }).catch(() => {});
    }
    maj();
  }
  const vue = new IntersectionObserver((entrees) => {   // chaque photo ne se charge que quand sa case devient visible (le volet s'ouvre vite)
    for (const e of entrees) {
      if (!e.isIntersecting) continue;
      vue.unobserve(e.target);
      const img = e.target.querySelector("img");
      (sticker ? photos.urlPhoto(e.target.dataset.chemin) : vignette(e.target.dataset.chemin)).then((u) => { if (u) img.src = u; }).catch(() => {});
    }
  });
  function tuile(chemin) {
    const img = el("img", { alt: "", draggable: "false", decoding: "async", onload: () => t.classList.add("prete") });
    const t = el("button", { type: "button", class: sticker ? "vg-tuile contenir" : "vg-tuile", "aria-label": sticker ? "Voir le sticker" : "Voir la photo" }, img, el("span", { class: "vg-coche", "aria-hidden": "true", text: "✓" }));
    t.dataset.chemin = chemin;
    if (photos.estVideo(chemin)) t.classList.add("est-video");
    vue.observe(t);
    let minuteur = 0, x0 = 0, y0 = 0;
    const lacher = () => { clearTimeout(minuteur); minuteur = 0; };
    t.addEventListener("pointerdown", (e) => {
      avale = false; x0 = e.clientX; y0 = e.clientY; lacher();
      minuteur = setTimeout(() => { minuteur = 0; avale = true; navigator.vibrate?.(15); basculer(chemin, true); }, 450);
    });
    t.addEventListener("pointermove", (e) => { if (minuteur && Math.hypot(e.clientX - x0, e.clientY - y0) > 10) lacher(); });
    for (const n of ["pointerup", "pointercancel", "pointerleave"]) t.addEventListener(n, lacher);
    t.addEventListener("contextmenu", (e) => e.preventDefault());
    t.addEventListener("click", () => {
      if (avale) { avale = false; return; }   // le relâchement qui suit l'appui long ne compte pas
      if (choisies.size) return basculer(chemin);
      if (sticker) return photos.blobPhoto(chemin).then((blob) => {
        if (!blob) return toast("Sticker pas encore disponible.", "info");
        fermer(); stickers.ouvrirFiche({ blob, forme: stickers.formeDe(chemin), contour: stickers.contourDe(chemin) });
      });
      const m = messageDePhoto(chemin);
      if (m && m.media) ouvrirPhoto(m, fermer, true); else photos.ouvrirVisionneuse({ chemin });
    });
    return t;
  }
  function dessiner() {
    const tous = source();
    for (const c of [...choisies]) if (!tous.includes(c)) choisies.delete(c);   // éléments supprimés entre-temps
    if (!tete && !tous.length) return fermer();
    const chemins = tous.filter((c) => garde(onglet, messageDePhoto(c), c));
    grille.replaceChildren(...parJour(chemins, (c) => messageDePhoto(c)?.created_at, tuile));
    if (!chemins.length) grille.append(volet_vide(sticker ? "Aucun sticker ici." : "Aucune photo ici."));
    maj();
  }

  async function supprimer() {
    const ms = ordre().map(messageDePhoto).filter(Boolean);
    if (!ms.length) return;
    for (const m of ms) selectionner(m.id);
    await supprimerSelection();
    quitterSelection();
    dessiner();   // retire les photos supprimées ; si l'on a annulé, la sélection reste
  }
  async function renvoyer() {
    const chems = ordre();
    if (!chems.length) return;
    const blobs = await Promise.all(chems.map((c) => photos.blobPhoto(c)));
    const liste = blobs.map((b, k) => b && photos.enFichier(b, `onlyus-${k + 1}`)).filter(Boolean);
    if (!liste.length) return toast("Photos indisponibles pour le moment.", "info");
    fermer();
    envoyerPhotos(liste);   // aperçu : légendes possibles avant l'envoi
  }
  async function partager() {
    const liste = ordre().map((c) => fichiers.get(c));
    if (!liste.length) return;
    if (liste.some((f) => !f)) return toast("Photos en cours de chargement…", "info");
    try {
      if (navigator.canShare?.({ files: liste })) await navigator.share({ files: liste });
      else {
        for (const f of liste) {
          const a = el("a", { href: URL.createObjectURL(f), download: f.name });
          document.body.append(a); a.click(); a.remove();
          setTimeout(() => URL.revokeObjectURL(a.href), 60000);
        }
      }
    } catch (e) { if (e.name !== "AbortError") toast("Partage impossible sur cet appareil.", "erreur"); }
  }
  dessiner();
}

function periodeDe(quand) {
  if (!quand) return "Plus anciennes";
  const d = new Date(quand), hier = new Date();
  if (d.toDateString() === hier.toDateString()) return "Aujourd'hui";
  hier.setDate(hier.getDate() - 1);
  if (d.toDateString() === hier.toDateString()) return "Hier";
  return d.toLocaleDateString("fr-FR", { day: "numeric", month: "short", year: "numeric" });
}

function voletEpingles() {
  const { corps, tete } = ouvrirVolet("Épinglés", { plein: true });
  const choisies = new Set();
  let onglet = "tout", avale = false;
  const liste = el("div");
  const nb = el("span", { class: "vg-nb" });
  const bouton = (libelle, texte, auClic) => el("button", { type: "button", class: "vg-btn", "aria-label": libelle, title: libelle, onclick: auClic }, texte);
  const barre = el("div", { class: "vg-barre", hidden: true },
    bouton("Annuler la sélection", "←", () => quitter()), nb,
    bouton("Favori", "☆", () => { basculerFavoris([...choisies]); quitter(); }),
    bouton("Désépingler", menu.icone("supprimer", 22), async () => { for (const id of [...choisies]) await basculerEpingle(id); quitter(); }));
  tete.append(barre);
  corps.append(barreOnglets((o) => { onglet = o; quitter(); }), liste);
  function quitter() { choisies.clear(); dessiner(); }
  function basculer(id) {
    if (!choisies.size) couche(quitter, () => choisies.size > 0);
    if (!choisies.delete(id)) choisies.add(id);
    dessiner();
  }
  function ligne({ id, m }) {
    let minuteur = 0;
    const lacher = () => clearTimeout(minuteur);
    const voir = el("button", { type: "button", class: "volet-ligne", onclick: () => {
      if (avale) { avale = false; return; }
      if (choisies.size) return basculer(id);
      ouvrirPuis(() => allerAuMessage(id));
    } },
      m && m.media ? miniature(m, "miniature grande") : null,
      el("span", { class: "epingle-corps" },
        el("strong", { text: m ? auteurDe(m.sender_id) : "Message" }),
        ligneApercu(m ? apercuDe(m) : { texte: "Chargement…" }, 140),
        el("small", { text: m ? heure(m.created_at) : "" })));
    voir.addEventListener("pointerdown", () => { avale = false; lacher(); minuteur = setTimeout(() => { avale = true; navigator.vibrate?.(15); basculer(id); }, 450); });
    for (const n of ["pointerup", "pointercancel", "pointerleave"]) voir.addEventListener(n, lacher);
    voir.addEventListener("contextmenu", (e) => e.preventDefault());
    const epingle = el("button", { type: "button", class: "vg-punaise", "aria-label": "Désépingler", onclick: async () => { await basculerEpingle(id); dessiner(); } });
    epingle.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 3h6l-1 6 3.5 3.5V15h-11v-2.5L10 9zM12 15v6"/></svg>';
    return el("div", { class: choisies.has(id) ? "vg-epingle choisie" : "vg-epingle" }, voir, epingle);
  }
  function dessiner() {
    barre.hidden = !choisies.size;
    nb.textContent = String(choisies.size);
    const l = elementsEpingles().filter(({ id, m }) => garde(onglet, m, id))
      .sort((a, b) => new Date(b.m?.created_at || 0) - new Date(a.m?.created_at || 0));
    liste.replaceChildren(...parJour(l, (x) => x.m?.created_at, ligne));
    if (!l.length) liste.append(volet_vide(onglet === "tout" ? "Aucun message épinglé. Appuyez longuement sur un message pour l'épingler." : "Rien ici."));
  }
  dessiner();
}

async function voletStickers() {
  const { corps, fermer, tete } = ouvrirVolet("Stickers", { plein: true });
  const zone = el("div");
  const favoris = el("div", { class: "volet-grille" });
  corps.append(barreOnglets(montrer), zone);
  // Favoris : la bibliothèque de stickers favoris (envoi d'un toucher) et la création.
  async function montrer(o) {
    zone.replaceChildren();
    tete.querySelector(".vg-barre")?.remove();
    if (o !== "favoris") {
      const bloc = el("div");
      zone.append(bloc);
      grillePhotos(bloc, fermer, { tete, sticker: true, depart: o, onglets: false });
      return;
    }
    favoris.replaceChildren(el("button", { type: "button", class: "volet-creer", text: "+ Créer", onclick: () => { fermer(); ouvrirPuis(stickers.creerNouveau); } }),
      ...[0, 1].map(() => el("span", { class: "vg-attente" })));
    zone.append(favoris);
    let l;
    try { l = (await stickers.lister()).filter((s) => s.favori); } catch { return zone.replaceChildren(volet_vide("Stickers indisponibles sur cet appareil.")); }
    for (const x of favoris.querySelectorAll(".vg-attente")) x.remove();
    for (const s of l) {
      const url = URL.createObjectURL(s.blob);
      favoris.append(el("button", { type: "button", "aria-label": "Envoyer le sticker", onclick: () => { fermer(); ouvrirPuis(() => stickers.envoyerEnregistre(s)); } },
        el("img", { src: url, alt: "", onload: () => URL.revokeObjectURL(url) })));
    }
  }
  montrer("tout");
}

function photosDeLaDiscussion() {
  return messagesPhotos().reverse().map(cheminDe);   // les plus récentes d'abord (galerie et écran « Photos »)
}

export { vignettes, vignette, photosDeLaDiscussion, grillePhotos, voletPhotos, voletEpingles, voletStickers };
