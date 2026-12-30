// Discussion : volets Photos, Épinglés et Stickers.
import { definirEcoute } from "./envoi-fichiers.js";
import * as fichiers from "./fichiers.js";
import { ouvrirVolet } from "./volet.js";
import * as stickers from "./stickers.js";
import { CONVERSATION, naviguer, couche } from "../outils/navigation.js";
import { el, toast, heure, boutonRetour, lireFavoris, dateFavori, basculerFavoris, telechargerFichiers } from "../outils/ui.js";
import { envoyerSticker } from "./chat-envoi.js";
import * as menu from "./message-menu.js";
import * as photos from "./photos.js";
import { state } from "../outils/state.js";
import { sb } from "../outils/supabase.js";
import { retirer, garderCopie, oublies } from "./pieces.js";
import * as local from "../outils/local-db.js";
import { msgs, masques } from "./chat-partage.js";
import { images } from "./coupe.js";
import { messageDePhoto, ouvrirPhoto, auteurDe, ligneApercu, apercuDe, miniature, messagesPhotos, cheminDe } from "./chat-bulles.js";
import { envoyerPhotos } from "./chat-envoi.js";
import { selectionner, supprimerSelection, quitterSelection, elementsEpingles, allerAuMessage, basculerEpingle } from "./chat-actions.js";

// photos déjà dans la discussion (les plus récentes d'abord), proposées dans l'écran de sélection.
// ----- Volets des trois boutons -----
const agrandi = (element, faire) => { const f = element?.closest(".volet-feuille"); return f?.agrandirPuis ? f.agrandirPuis(faire) : faire(); };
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

const svg = (trace) => `<svg class="vg-ico" viewBox="0 0 24 24" aria-hidden="true">${trace}</svg>`;
const ICONES = {
  Favori: '<path d="M12 3.2c.5 0 .8.3 1 .7l2.2 4.6 5 .7c.9.1 1.2 1.2.6 1.8l-3.6 3.5.9 5c.2.9-.8 1.5-1.5 1.1L12 18.2l-4.6 2.4c-.8.4-1.7-.2-1.5-1.1l.9-5-3.6-3.5c-.6-.6-.3-1.7.6-1.8l5-.7 2.2-4.6c.2-.4.5-.7 1-.7z"/>',
  'Télécharger': '<path d="M12 4v11M7 11l5 5 5-5M5 20h14"/>',
  Renvoyer: '<path d="m14 5 6 6-6 6M20 11h-9a7 7 0 0 0-7 7v1"/>',
  Partager: '<circle cx="18" cy="5.5" r="2.5"/><circle cx="6" cy="12" r="2.5"/><circle cx="18" cy="18.5" r="2.5"/><path d="m8.2 10.8 7.6-4.1M8.2 13.2l7.6 4.1"/>',
  Supprimer: '<path d="M4 7h16M9.5 7V4.5h5V7M6.5 7l1 13h9l1-13M10 11v5M14 11v5"/>',
};

const BARRE = '<path d="M4 4l16 16"/>';
const dateCourte = (q) => (!q ? "" : new Date(q).toDateString() === new Date().toDateString() ? heure(q)
  : `${new Date(q).toLocaleDateString("fr-FR", { day: "numeric", month: "short" })} · ${heure(q)}`);
function caseDocument(audio) {
  const c = el("span", { class: "vg-vignette fi-case" });
  c.innerHTML = svg(audio ? '<path d="M9 18V5l11-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="17" cy="16" r="3"/>' : '<path d="M14 3H6v18h12V7zM14 3v4h4M9 13h6M9 17h6"/>');
  return c;
}
const versMessage = (id) => ouvrirPuis(() => allerAuMessage(id));
// « ⋮ » d'une barre de sélection : Renvoyer, et « Ouvrir dans la discussion » si un seul élément est choisi.
function troisPoints(hote, renvoyer, unSeul = () => null) {
  const b = el("button", { type: "button", class: "vg-btn vg-trois", "aria-label": "Plus d'options", onclick: () => {
    const id = unSeul();
    const choix = (texte, faire) => el("button", { type: "button", text: texte, onclick: () => { fermer(); faire(); } });
    const fermer = surcouche(hote(), "vg-menu", [...(renvoyer ? [choix("Renvoyer", renvoyer)] : []),
      ...(id ? [choix("Ouvrir dans la discussion", () => versMessage(id))] : [])]);
  } });
  b.innerHTML = svg('<path d="M12 5h.01M12 12h.01M12 19h.01"/>');
  return b;
}

// Fond un peu sombre + panneau : toucher à côté ferme seulement (rien d'autre ne réagit).
function surcouche(hote, classe, contenu, apres = () => {}) {
  const panneau = el("div", { class: classe }, ...contenu);
  const fond = el("div", { class: "vg-fond" }, panneau);
  let ouvert = true;
  const fermer = () => { if (!ouvert) return; ouvert = false; apres(); fond.classList.remove("ouvert"); setTimeout(() => fond.remove(), 220); };
  for (const n of ["pointerdown", "pointerup", "wheel"]) fond.addEventListener(n, (e) => e.stopPropagation());
  fond.addEventListener("click", (e) => { e.stopPropagation(); if (e.target === fond) fermer(); });
  if (classe === "vg-tri") {   // glisser vers le bas ferme la fenêtre
    let y0 = null, dy = 0;
    panneau.addEventListener("pointerdown", (e) => {
      const texte = e.target.closest(".vf-texte");
      y0 = (texte && texte.scrollTop > 0) || e.target.closest("input") ? null : e.clientY; dy = 0;
    });
    panneau.addEventListener("pointermove", (e) => {
      if (y0 === null) return;
      dy = Math.max(0, e.clientY - y0);
      if (dy < 8) return;
      panneau.setPointerCapture(e.pointerId);
      panneau.style.transition = "none"; panneau.style.transform = `translateY(${dy}px)`;
    });
    const lacher = () => {
      if (y0 === null) return;
      y0 = null; panneau.style.transition = panneau.style.transform = "";
      if (dy > 70) fermer();
    };
    panneau.addEventListener("pointerup", lacher);
    panneau.addEventListener("pointercancel", lacher);
  }
  hote.append(fond);
  fond.offsetHeight;
  fond.classList.add("ouvert");
  couche(fermer, () => ouvert && fond.isConnected);
  return fermer;
}

// Recherche (pas encore active) et trois points : « Tout sélectionner » et « Trier par ».
function outilsEntete(tete, courant) {
  const hote = tete.parentElement;
  let mode = "recent";
  const trier = () => courant()?.trier(mode);
  const trait = (classe, libelle, trace, auClic) => {
    const b = el("button", { type: "button", class: classe, "aria-label": libelle, onclick: auClic });
    b.innerHTML = svg(trace);
    return b;
  };
  function feuilleTri() {
    const choix = [["recent", "Plus récents"], ["ancien", "Moins récents"],
      ...(courant()?.parTaille ? [["gros", "Plus volumineux"], ["petit", "Moins volumineux"]] : [])];
    const fermer = surcouche(hote, "vg-tri", [el("h4", { text: "Trier par" }), ...choix.map(([cle, nom]) =>
      el("button", { type: "button", "aria-pressed": String(cle === mode), onclick: () => { mode = cle; fermer(); trier(); } },
        el("span", { text: nom }), el("b", { "aria-hidden": "true", text: cle === mode ? "✓" : "" })))]);
  }
  function menuPlus() {
    const choix = (texte, faire) => el("button", { type: "button", text: texte, onclick: () => { fermer(); faire(); } });
    const fermer = surcouche(hote, "vg-menu", [choix("Tout sélectionner", () => courant()?.tout()), choix("Trier par", feuilleTri)]);
  }
  tete.append(
    trait("vg-outil vg-loupe", "Rechercher", '<circle cx="11" cy="11" r="6.5"/><path d="m16 16 4.5 4.5"/>', () => toast("Recherche : bientôt disponible", "info")),
    trait("vg-outil vg-plus", "Plus d'options", '<path d="M12 5h.01M12 12h.01M12 19h.01"/>', menuPlus));
  return trier;   // réapplique le tri après un changement d'onglet
}

// Toucher = ouvrir ; appui long (ou sélection en cours) = sélectionner.
function touchable(t, ouvrir, basculer, enCours) {
  let minuteur = 0, avale = false, x = 0, y = 0;
  const lacher = () => clearTimeout(minuteur);
  t.addEventListener("pointerdown", (e) => { avale = false; x = e.clientX; y = e.clientY; lacher(); minuteur = setTimeout(() => { avale = true; navigator.vibrate?.(15); basculer(); }, 450); });
  t.addEventListener("pointermove", (e) => { if (Math.hypot(e.clientX - x, e.clientY - y) > 10) lacher(); });
  for (const n of ["pointerup", "pointercancel", "pointerleave"]) t.addEventListener(n, lacher);
  t.addEventListener("contextmenu", (e) => e.preventDefault());
  t.addEventListener("click", () => { if (avale) { avale = false; return; } if (enCours()) basculer(); else ouvrir(); });
}
const envoyerDepuisVolet = (fermer, s) => () => { fermer(); ouvrirPuis(() => envoyerSticker({ blob: s.blob, forme: s.forme, contour: s.contour })); };

function voletPhotos() {
  const { corps, fermer, tete } = ouvrirVolet("Photos", { plein: true });
  let api = null;
  outilsEntete(tete, () => api);
  api = grillePhotos(corps, fermer, { tete });
}

// Grille avec sélection (appui long), partagée par le volet « Photos » et l'écran d'envoi (« Dans la discussion »).
function grillePhotos(corps, fermer, { tete = null, sticker = false, depart = "tout", onglets = true } = {}) {
  const source = sticker ? stickersDeLaDiscussion : photosDeLaDiscussion;
  let onglet = depart, mode = "recent";
  const tailles = new Map();   // chemin -> octets
  const choisies = new Set();      // chemins sélectionnés
  const fichiers = new Map();      // chemin -> File, préparé d'avance : le partage exige un geste direct
  let avale = false, couchePosee = false;
  const grille = el("div", { class: "volet-grille" });
  const nb = el("span", { class: "vg-nb" });
  const ordre = () => source().filter((c) => choisies.has(c)).reverse();   // du plus ancien au plus récent
  const bouton = (icone, libelle, auClic) => el("button", { type: "button", class: "vg-btn", "aria-label": libelle, title: libelle, onclick: auClic }, menu.icone(icone, 22));
  const barre = el("div", { class: "vg-barre", hidden: true },
    tete ? boutonRetour("Annuler la sélection", () => quitter()) : el("button", { type: "button", class: "vg-x", "aria-label": "Annuler la sélection", text: "✕", onclick: () => quitter() }), nb,
    ...(tete ? [el("button", { type: "button", class: "vg-btn", "aria-label": "Favori", text: "☆", onclick: () => favori() })] : []),
    ...(sticker ? [] : [bouton("telecharger", "Télécharger", () => telecharger()), bouton("partager", "Partager", () => partager())]), bouton("supprimer", "Supprimer", () => supprimer()),
    ...(sticker && !tete ? [] : [troisPoints(() => tete?.parentElement || corps, sticker ? null : () => renvoyer(),
      () => (tete && choisies.size === 1 ? messageDePhoto([...choisies][0])?.id : null))]));
  for (const b of barre.querySelectorAll(".vg-btn")) if (ICONES[b.getAttribute("aria-label")]) b.innerHTML = svg(ICONES[b.getAttribute("aria-label")]);
  if (tete) {   // sélection : la barre remplace le titre, sur la même bande
    tete.append(barre);
    if (onglets) corps.append(barreOnglets((o) => { onglet = o; choisies.clear(); dessiner(); }));
    corps.append(grille);
  } else corps.append(barre, grille);

  function maj() {
    const n = choisies.size;
    barre.hidden = n === 0;
    if (sticker && tete) barre.querySelector(".vg-trois").hidden = n !== 1;
    nb.textContent = String(n); nb.setAttribute("aria-label", `${n} sélectionnée${n > 1 ? "s" : ""}`);
    grille.classList.toggle("en-choix", n > 0);
    if (!sticker) barre.querySelector('[aria-label="Favori"]')?.setAttribute("aria-pressed", String(n > 0 && [...choisies].every((c) => lireFavoris().has(c))));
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
    const marquer = () => t.append(el("span", { class: "fav-marque", "aria-label": "Favori", text: "★" }));
    if (!sticker) { if (lireFavoris().has(chemin)) marquer(); }
    else photos.blobPhoto(chemin).then(async (b) => { if (b && (await stickers.fichesDe([b]))[0]?.favori) marquer(); }).catch(() => {});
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
        const s = { blob, forme: stickers.formeDe(chemin), contour: stickers.contourDe(chemin) };
        const id = tete && messageDePhoto(chemin)?.id;
        agrandi(t, () => stickers.ouvrirFiche(s, { envoyer: envoyerDepuisVolet(fermer, s), voir: id ? () => versMessage(id) : null }));
      });
      const m = messageDePhoto(chemin);
      if (m && m.media) ouvrirPhoto(m, fermer, true, tete ? versMessage : null); else photos.ouvrirVisionneuse({ chemin });
    });
    return t;
  }
  function dessiner() {
    const tous = source();
    for (const c of [...choisies]) if (!tous.includes(c)) choisies.delete(c);   // éléments supprimés entre-temps
    if (!tete && !tous.length) return fermer();
    const chemins = tous.filter((c) => garde(onglet, messageDePhoto(c), c));
    const parTaille = mode === "gros" || mode === "petit";
    if (parTaille) chemins.sort((a, b) => (mode === "gros" ? 1 : -1) * ((tailles.get(b) || 0) - (tailles.get(a) || 0)));
    else if (mode === "ancien") chemins.reverse();
    grille.replaceChildren(...(parTaille ? chemins.map(tuile) : parJour(chemins, (c) => messageDePhoto(c)?.created_at, tuile)));   // par taille : sans les dates
    if (!chemins.length) grille.append(volet_vide(sticker ? "Aucun sticker ici." : "Aucune photo ici."));
    maj();
  }

  async function favori() {
    if (!sticker) { basculerFavoris([...choisies]); quitter(); return dessiner(); }
    const blobs = (await Promise.all([...choisies].map(async (c) => ({ c, blob: await photos.blobPhoto(c) })))).filter((x) => x.blob);
    if (!blobs.length) return toast("Sticker pas encore disponible.", "info");
    const fiches = await stickers.fichesDe(blobs.map((x) => x.blob));
    const ajouter = fiches.some((f) => !f?.favori);
    for (const { c, blob } of blobs) await stickers.noter({ blob, forme: stickers.formeDe(c), contour: stickers.contourDe(c) }, { favori: ajouter, favoriLe: Date.now() });
    toast(ajouter ? "Ajouté aux favoris" : "Retiré des favoris", "info");
    quitter();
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
  function telecharger() {
    const liste = ordre().map((c) => fichiers.get(c));
    if (liste.some((f) => !f)) return toast("Photos en cours de chargement…", "info");
    telechargerFichiers(liste);
    quitter();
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
  return {
    tout: () => { for (const t of grille.querySelectorAll(".vg-tuile")) basculer(t.dataset.chemin, true); },
    parTaille: !sticker,
    trier: async (m) => {
      mode = m;
      if (m === "gros" || m === "petit") {
        const manquants = source().filter((c) => !tailles.has(c));
        if (manquants.length) toast("Calcul des tailles…", "info");
        await Promise.all(manquants.map((c) => photos.blobPhoto(c).then((b) => { if (b) tailles.set(c, b.size); }).catch(() => {})));
        if (mode !== m) return;
      }
      dessiner();
    },
  };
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
  const { corps, tete, fermer: fermerTout } = ouvrirVolet("Épinglés", { plein: true });
  const feuille = tete.parentElement;
  const choisies = new Set();
  let onglet = "tout", inverse = false;
  const liste = el("div");
  const nb = el("span", { class: "vg-nb" });
  const bouton = (libelle, texte, auClic) => el("button", { type: "button", class: "vg-btn", "aria-label": libelle, title: libelle, onclick: auClic }, texte);
  const favori = bouton("Favori", "", () => { basculerFavoris([...choisies]); quitter(); });
  favori.innerHTML = svg(ICONES.Favori);
  const barre = el("div", { class: "vg-barre", hidden: true },
    boutonRetour("Annuler la sélection", () => quitter()), nb,
    favori,
    bouton("Désépingler", menu.icone("desepingler", 22), async () => { for (const id of [...choisies]) await basculerEpingle(id); quitter(); }),
    troisPoints(() => feuille, null, () => (choisies.size === 1 ? [...choisies][0] : null)));
  outilsEntete(tete, () => ({
    tout: () => {
      const ids = [...liste.querySelectorAll(".vg-epingle")].map((r) => r.dataset.id);
      if (!ids.length) return;
      if (!choisies.size) couche(quitter, () => choisies.size > 0);
      for (const id of ids) choisies.add(id);
      dessiner();
    },
    trier: (m) => { inverse = m === "ancien"; dessiner(); },
  }));
  tete.append(barre);
  corps.append(barreOnglets((o) => { onglet = o; quitter(); }), liste);
  function quitter() { choisies.clear(); dessiner(); }
  function basculer(id) {
    if (!choisies.size) couche(quitter, () => choisies.size > 0);
    if (!choisies.delete(id)) choisies.add(id);
    dessiner();
  }
  function ligne({ id, m }) {
    const a = m ? apercuDe(m) : { texte: "Chargement…" };
    const doc = m?.media ? fichiers.documentDe(m.media.path) : null;
    const choisie = choisies.has(id);
    const carte = el("button", { type: "button", class: m?.media ? "vg-carte avec-image" : "vg-carte" },
      doc ? caseDocument(doc.audio) : m?.media ? miniature(m, "vg-vignette") : null,
      el("span", { class: "vg-infos" },
        el("strong", { text: m ? auteurDe(m.sender_id) : "Message" }),
        el("span", { class: "vg-txt" }, a.icone ? menu.icone(a.icone, 16) : null, ` ${a.texte || ""}`),
        el("small", { class: lireFavoris().has(id) ? "heure-favori" : "", text: m ? dateCourte(m.created_at) : "" })),
      choisie ? el("i", { class: "vg-choix", "aria-label": "Sélectionné", text: "✓" }) : null);
    if (doc?.audio) carte.dataset.audio = m.media.path;
    let surCase = false;
    carte.addEventListener("pointerdown", (e) => { surCase = Boolean(e.target.closest(".fi-case")); });
    touchable(carte, () => (doc?.audio && surCase ? agrandi(carte, () => ouvrirLecteur([{ chemin: m.media.path, nom: doc.nom }], m.media.path)) : agrandi(carte, () => fenetreEpingle(id, m))), () => basculer(id), () => choisies.size > 0);
    const rang = el("div", { class: choisie ? "vg-epingle choisie" : "vg-epingle" }, carte);
    rang.dataset.id = id;
    return rang;
  }
  // Toucher un épinglé : fenêtre du bas avec l'aperçu et les actions.
  function fenetreEpingle(id, m) {
    let apercu;
    if (m?.media && stickers.formeDe(m.media.path)) {
      apercu = el("button", { type: "button", class: "vf-sticker", "aria-label": "Ouvrir le sticker", onclick: async () => {
        const blob = await photos.blobPhoto(m.media.path);
        if (!blob) return toast("Sticker pas encore disponible.", "info");
        const fond = apercu.closest(".vg-fond");
        fond.style.display = "none";
        stickers.ouvrirFiche({ blob, forme: stickers.formeDe(m.media.path), contour: stickers.contourDe(m.media.path) });
        const guet = new MutationObserver(() => { if (!document.querySelector(".stk-fiche")) { guet.disconnect(); fond.style.display = ""; } });
        guet.observe(document.body, { childList: true, subtree: true });
      } }, miniature(m, "vf-image"));
    } else if (m?.media && fichiers.documentDe(m.media.path)) {
      apercu = fichiers.bloc(m);
    } else if (m?.media) {
      const image = miniature(m, "vf-image");
      if (!photos.estVideo(m.media.path)) photos.urlPhoto(m.media.path).then((u) => { if (u) image.src = u; });
      apercu = el("button", { type: "button", class: "vf-photo", "aria-label": "Ouvrir la photo", onclick: () => ouvrirPhoto(m, fermerTout, true) }, image);
    } else apercu = el("div", { class: "vf-texte", text: m ? m.body : "Chargement…" });
    const action = (dessin, texte, faire) => {
      const b = el("button", { type: "button", class: "vf-action", onclick: faire });
      b.innerHTML = svg(dessin);
      b.append(el("span", { text: texte }));
      return b;
    };
    const fermer = surcouche(feuille, "vg-tri", [el("i", { class: "vf-poignee", "aria-hidden": "true" }), apercu, el("hr"),
      action(ICONES.Favori + (lireFavoris().has(id) ? BARRE : ""), lireFavoris().has(id) ? "Retirer des favoris" : "Ajouter aux favoris", () => { basculerFavoris([id]); fermer(); dessiner(); }),
      action('<path d="M4 5h16v11H9l-5 4z"/>', "Ouvrir dans la discussion", () => { fermer(); ouvrirPuis(() => allerAuMessage(id)); }),
      action('<path d="M9 3h6l-1 6 3.5 3.5V15h-11v-2.5L10 9zM12 15v6M4 4l16 16"/>', "Désépingler", async () => { fermer(); await basculerEpingle(id); dessiner(); })]);
    if (apercu.scrollHeight <= apercu.clientHeight) apercu.style.touchAction = "none";   // texte court : on peut glisser dessus
  }
  function dessiner() {
    barre.hidden = !choisies.size;
    barre.querySelector(".vg-trois").hidden = choisies.size !== 1;
    favori.setAttribute("aria-pressed", String([...choisies].every((c) => lireFavoris().has(c))));
    nb.textContent = String(choisies.size);
    const l = elementsEpingles().filter(({ id, m }) => garde(onglet, m, id));   // dernier épinglé en haut
    if (inverse) l.reverse();
    liste.replaceChildren(...l.map(ligne));
    fichiers.rafraichirLecture();
    if (!l.length) liste.append(volet_vide(onglet === "tout" ? "Aucun message épinglé. Appuyez longuement sur un message pour l'épingler." : "Rien ici."));
  }
  dessiner();
}

async function voletStickers() {
  const { corps, fermer, tete } = ouvrirVolet("Stickers", { plein: true });
  const zone = el("div");
  let api = null;
  const retrier = outilsEntete(tete, () => api);
  corps.append(barreOnglets((o) => { montrer(o); }), zone);

  async function montrer(o) {
    api = null;
    zone.replaceChildren();
    for (const b of tete.querySelectorAll(".vg-barre")) b.remove();
    const bloc = el("div");
    zone.append(bloc);
    api = o === "favoris" ? grilleFavoris(bloc) : grillePhotos(bloc, fermer, { tete, sticker: true, depart: o, onglets: false });
    retrier();
  }

  // Favoris : la bibliothèque de stickers favoris, avec la création.
  function grilleFavoris(bloc) {
    const choisis = new Set();   // identifiants de la bibliothèque
    let liste = [], inverse = false;
    const grille = el("div", { class: "volet-grille" }, ...[0, 1, 2].map(() => el("span", { class: "vg-attente" })));
    const nb = el("span", { class: "vg-nb" });
    const barre = el("div", { class: "vg-barre", hidden: true },
      boutonRetour("Annuler la sélection", () => quitter()), nb,
      el("button", { type: "button", class: "vg-btn", "aria-label": "Retirer des favoris", onclick: async () => {
        for (const s of liste.filter((x) => choisis.has(x.id))) await stickers.noter(s, { favori: false });
        quitter(); charger();
      } }),
      el("button", { type: "button", class: "vg-btn", "aria-label": "Supprimer de mes stickers", onclick: async () => {
        await stickers.retirerDeLaBibliotheque([...choisis]);
        quitter(); charger();
      } }, menu.icone("supprimer", 22)));
    barre.querySelector('[aria-label="Retirer des favoris"]').innerHTML = svg(ICONES.Favori);
    barre.querySelector('[aria-label="Retirer des favoris"]').setAttribute("aria-pressed", "true");
    tete.append(barre);
    bloc.append(grille);
    function quitter() { choisis.clear(); dessiner(); }
    function basculer(id, forcer = false) {
      if (!choisis.size) couche(quitter, () => choisis.size > 0);
      if (forcer || !choisis.has(id)) choisis.add(id); else choisis.delete(id);
      dessiner();
    }
    function dessiner() {
      barre.hidden = !choisis.size;
      nb.textContent = String(choisis.size);
      grille.classList.toggle("en-choix", choisis.size > 0);
      for (const b of grille.querySelectorAll(".vg-tuile")) b.classList.toggle("choisie", choisis.has(b.dataset.id));
    }
    async function charger() {
      try { liste = (await stickers.lister()).filter((s) => s.favori); } catch { return grille.replaceChildren(volet_vide("Stickers indisponibles sur cet appareil.")); }
      if (inverse) liste.reverse();
      grille.replaceChildren(el("button", { type: "button", class: "volet-creer", text: "+ Créer", onclick: () => { fermer(); ouvrirPuis(stickers.creerNouveau); } }),
        ...liste.map((s) => {
          const url = URL.createObjectURL(s.blob);
          const b = el("button", { type: "button", class: "vg-tuile contenir", "aria-label": "Voir le sticker" },
            el("img", { src: url, alt: "", draggable: "false", onload: () => { URL.revokeObjectURL(url); b.classList.add("prete"); } }),
            el("span", { class: "vg-coche", "aria-hidden": "true", text: "✓" }), el("span", { class: "fav-marque", "aria-label": "Favori", text: "★" }));
          b.dataset.id = s.id;
          touchable(b, () => agrandi(b, () => stickers.ouvrirFiche(s, { envoyer: envoyerDepuisVolet(fermer, s), surChange: charger })), () => basculer(s.id), () => choisis.size > 0);
          return b;
        }));
      dessiner();
    }
    charger();
    return {
      tout: () => { for (const s of liste) basculer(s.id, true); },
      trier: (m) => { const i = m === "ancien"; if (i !== inverse) { inverse = i; charger(); } },
    };
  }
  montrer("tout");
}

function photosDeLaDiscussion() {
  return messagesPhotos().reverse().map(cheminDe);   // les plus récentes d'abord (galerie et écran « Photos »)
}

export { vignettes, vignette, photosDeLaDiscussion, grillePhotos, voletPhotos, voletEpingles, voletStickers };

// Fichiers (transferts temporaires, 7 jours) et Musique (pas encore d'envoi de musique : liste vide).
export const messagesDocuments = (audio) => [...msgs.values()]
  .filter((m) => m.statut === "ok" && !m.supprime && !masques.has(m.id) && fichiers.documentDe(cheminDe(m))?.audio === audio)
  .map((m) => ({ id: m.id, sender_id: m.sender_id, created_at: m.created_at, chemin: cheminDe(m), garde: true, ...fichiers.documentDe(cheminDe(m)) }));
export const voletMusique = ({ envoyer }) => voletListe({ titre: "Musique", vide: "Aucune musique pour le moment.", envoyer,
  accept: fichiers.MUSIQUES,
  dessin: '<path d="M9 18V5l11-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="17" cy="16" r="3"/>', charger: async () => messagesDocuments(true) });
export const voletFichiers = ({ envoyer }) => voletListe({ titre: "Fichiers", vide: "Aucun fichier.", envoyer,
  accept: `${fichiers.DOCUMENTS},${fichiers.MUSIQUES}`,
  dessin: '<path d="M14 3H6v18h12V7zM14 3v4h4M9 13h6M9 17h6"/>',
  // Copies de l'appareil + fichiers encore sur le serveur (pas encore copiés : case grise).
  charger: async (montrer) => {
    const locaux = (await local.lireDocuments()).map((d) => ({ ...d, garde: true }));
    const sansMusique = (l) => l.filter((x) => !(fichiers.extensionDe(x.nom) in fichiers.AUDIO));   // la musique reste dans « Musique »
    const deja = sansMusique([...messagesDocuments(false), ...locaux]);
    if (deja.length) montrer(deja);
    const { data, error } = await sb.from("transfers").select("*");
    if (error && !locaux.length) throw error;
    const connus = new Set(locaux.map((d) => d.id));
    const envoyes = messagesDocuments(false);
    return sansMusique([...envoyes, ...locaux, ...(data || []).filter((t) => !connus.has(t.id) && new Date(t.expires_at) > new Date())]);
  } });

const poidsFichier = (n) => (n < 1048576 ? `${Math.ceil(n / 1024)} Ko` : `${(n / 1048576).toFixed(2).replace(".", ",")} Mo`);

// Fenêtre du bas : le fichier (icône, nom coupé par « … », taille), un trait, puis les actions.
function fenetreFichier(hote, x, { envoyer, lireBlob, telecharger, favori, supprimer, voir }) {
  let pret = null;   // préparé dès l'ouverture : le partage exige un geste direct
  const preparer = async () => { const b = await lireBlob(); if (b) pret = new File([b], x.nom, { type: fichiers.TYPES[fichiers.extensionDe(x.nom)] || b.type }); };
  preparer().catch(() => {});
  const avecFichier = (faire) => () => {
    if (pret) { fermer(); return faire(pret); }
    preparer().catch(() => {});
    toast("Fichier en cours de chargement, touchez à nouveau.", "info");
  };
  const action = (dessin, texte, faire) => {
    const b = el("button", { type: "button", class: "vf-action", onclick: faire });
    b.innerHTML = svg(dessin); b.append(el("span", { text: texte }));
    return b;
  };
  const kase = el("span", { class: "fi-case" });
  if (x.audio) kase.innerHTML = svg('<path d="M9 18V5l11-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="17" cy="16" r="3"/>');
  else kase.innerHTML = svg('<path d="M14 3H6v18h12V7zM14 3v4h4M9 13h6M9 17h6"/>');
  const fermer = surcouche(hote, "vg-tri", [
    el("div", { class: "ff-tete" }, kase, el("span", { class: "fi-infos" }, el("strong", { text: x.nom }), el("small", { text: poidsFichier(x.taille) }))),
    el("hr"),
    action(ICONES["Télécharger"], "Télécharger", () => { fermer(); telecharger(); }),
    action(ICONES.Partager, "Partager", avecFichier(async (f) => {
      if (!navigator.canShare?.({ files: [f] })) return toast("Ce type de fichier ne peut pas être partagé. Utilisez Télécharger.", "info");
      try { await navigator.share({ files: [f] }); }
      catch (e) { if (e.name !== "AbortError") toast("Partage impossible sur cet appareil.", "erreur"); }
    })),
    ...(envoyer ? [action(ICONES.Renvoyer, "Renvoyer", avecFichier(envoyer))] : []),
    ...(voir ? [action('<path d="M4 5h16v11H9l-5 4z"/>', "Ouvrir dans la discussion", () => { fermer(); voir(); })] : []),
    action(ICONES.Favori + (lireFavoris().has(x.id) ? BARRE : ""), lireFavoris().has(x.id) ? "Retirer des favoris" : "Ajouter aux favoris", () => { fermer(); favori(); }),
    action(ICONES.Supprimer, "Supprimer", () => { fermer(); supprimer(); })]);
  if (hote === document.body) hote.lastElementChild.classList.add("vg-fond-page");
}
// Toucher un fichier dans la discussion : la même fenêtre.
export function ouvrirFichierDiscussion(m, envoyer) {
  const chemin = m.media.path;
  fenetreFichier(document.body, { id: m.id, ...fichiers.documentDe(chemin) }, {
    envoyer, lireBlob: () => photos.blobPhoto(chemin), telecharger: () => fichiers.ouvrirDocument(chemin),
    favori: () => basculerFavoris([m.id]),
    supprimer: async () => { selectionner(m.id); await supprimerSelection(); quitterSelection(); },
  });
}

// La musique de la discussion : deux morceaux qui se suivent s'enchaînent.
fichiers.definirSuite((c) => {
  const l = [...msgs.values()].filter((m) => !m.supprime && !masques.has(m.id)).sort((a, b) => new Date(a.created_at) - new Date(b.created_at));
  const i = l.findIndex((m) => cheminDe(m) === c);
  const n = i >= 0 && l[i + 1] ? cheminDe(l[i + 1]) : null;
  return fichiers.documentDe(n)?.audio ? n : null;
});

definirEcoute((m) => ouvrirLecteur([m], m.chemin, { seul: true }));   // écran d'envoi
// Toucher une musique ouvre la fenêtre de lecture. Dans la discussion : la suite de messages musique collés les uns aux autres.
// Depuis un épinglé (bulle dans la fenêtre du bas) : ce morceau seul, et la fenêtre est masquée le temps de l'écoute.
fichiers.definirOuverture((m, bulle) => {
  const chemin = m.media.path, sous = bulle.closest(".vg-fond");
  const morceau = (c) => ({ chemin: c, nom: fichiers.documentDe(c).nom });
  if (sous) return ouvrirLecteur([morceau(chemin)], chemin, { sous });
  const l = [...msgs.values()].filter((x) => !x.supprime && !masques.has(x.id)).sort((a, b) => new Date(a.created_at) - new Date(b.created_at));
  const musique = (x) => Boolean(x && x.statut === "ok" && fichiers.documentDe(cheminDe(x))?.audio);
  const debut = l.findIndex((x) => x.id === m.id);
  let fin = debut;
  if (debut < 0) return ouvrirLecteur([morceau(chemin)], chemin);
  while (musique(l[fin + 1])) fin++;
  ouvrirLecteur(l.slice(debut, fin + 1).map((x) => morceau(cheminDe(x))), chemin);
});

const GENRES = { message: ["Message", '<path d="M4 5h16v11H9l-5 4z"/>'], photo: ["Photo", '<rect x="3" y="3" width="18" height="18" rx="4"/><path d="m21 15-5-5L5 21"/>'],
  sticker: ["Sticker", '<path d="M14 3H3v18h11l7-7V3zM14 21v-7h7"/>'], musique: ["Musique", '<path d="M9 18V5l11-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="17" cy="16" r="3"/>'],
  fichier: ["Fichier", '<path d="M14 3H6v18h12V7zM14 3v4h4"/>'] };
export function voletFavoris({ envoyer }) {
  const { corps, tete, fermer: fermerTout } = ouvrirVolet("Favoris", { plein: true });
  const feuille = tete.parentElement;
  const choisis = new Map();   // clé -> élément
  const prets = new Map();     // clé -> File, préparé dès la sélection
  let elements = [], onglet = "tout", ancien = false;
  const liste = el("div");
  const nb = el("span", { class: "vg-nb" });
  const bouton = (nom, dessin, faire) => {
    const b = el("button", { type: "button", class: "vg-btn", "aria-label": nom, onclick: faire });
    b.innerHTML = svg(dessin);
    return b;
  };
  const enMessage = (x) => Boolean(x.genre !== "sticker" && !x.doc && x.id);
  const blobDe = async (x) => x.blob || (x.chemin ? photos.blobPhoto(x.chemin) : x.doc && (await garderCopie(x.doc)) ? (await local.lireDocument(x.cle)).blob : null);
  async function preparer(x) {
    const b = await blobDe(x);
    if (b) prets.set(x.cle, x.nom ? new File([b], x.nom, { type: fichiers.TYPES[fichiers.extensionDe(x.nom)] || b.type }) : photos.enFichier(b, `onlyus-${prets.size + 1}`));
  }
  function avecFichiers(faire) {
    const sel = [...choisis.values()], medias = sel.filter((x) => x.genre !== "message");
    if (medias.some((x) => !prets.has(x.cle))) { medias.forEach((x) => preparer(x).catch(() => {})); return toast("Chargement en cours, touchez à nouveau.", "info"); }
    faire(medias.map((x) => prets.get(x.cle)), sel.filter((x) => x.genre === "message").map((x) => x.texte).join("\n"));
  }
  const barre = el("div", { class: "vg-barre", hidden: true },
    boutonRetour("Annuler la sélection", () => quitter()), nb,
    bouton("Retirer des favoris", ICONES.Favori, async () => {
      const sel = [...choisis.values()];
      for (const x of sel.filter((y) => y.genre === "sticker")) await stickers.noter(x.fiche, { favori: false });
      const cles = sel.filter((y) => y.genre !== "sticker").map((y) => y.cle);
      if (cles.length) basculerFavoris(cles);
      quitter(); charger();
    }),
    bouton("Partager", ICONES.Partager, () => avecFichiers(async (files, text) => {
      const donnees = { ...(files.length ? { files } : {}), ...(text ? { text } : {}) };
      if (!navigator.canShare?.(donnees)) return toast("Partage impossible sur cet appareil.", "info");
      try { await navigator.share(donnees); } catch (e) { if (e.name !== "AbortError") toast("Touchez à nouveau pour partager.", "info"); }
    })),
    bouton("Supprimer", ICONES.Supprimer, async () => {
      const ids = [...choisis.values()].map((x) => x.id).filter((id) => msgs.has(id));
      if (ids.length !== choisis.size) return toast("Ici, seuls les messages récents peuvent être supprimés.", "info");
      for (const id of ids) selectionner(id);
      await supprimerSelection(); quitterSelection(); quitter(); charger();
    }),
    troisPoints(() => feuille, () => avecFichiers((files) => {
      if (!files.length) return toast("Sélectionnez une photo ou un fichier à renvoyer.", "info");
      ouvrirPuis(() => envoyer(files));
    }), () => { const [x] = choisis.values(); return choisis.size === 1 && enMessage(x) ? x.id : null; }));
  barre.querySelector('[aria-label="Retirer des favoris"]').setAttribute("aria-pressed", "true");
  outilsEntete(tete, () => ({
    tout: () => { for (const x of visibles()) basculer(x, true); },
    trier: (m) => { ancien = m === "ancien"; dessiner(); },
  }));
  tete.append(barre);
  const onglets = [["tout", "Tout"], ["message", "Messages"], ["photo", "Photos"], ["sticker", "Stickers"], ["musique", "Musique"], ["fichier", "Fichiers"]].map(([cle, nom], i) =>
    el("button", { type: "button", role: "tab", "aria-selected": String(!i), text: nom, onclick: (e) => {
      for (const b of onglets) b.setAttribute("aria-selected", String(b === e.currentTarget));
      onglet = cle; quitter();
    } }));
  corps.append(el("div", { class: "vg-onglets fav-onglets", role: "tablist" }, ...onglets), liste);

  function quitter() { choisis.clear(); dessiner(); }
  function basculer(x, forcer = false) {
    if (!choisis.size) couche(quitter, () => choisis.size > 0);
    if (!forcer && choisis.has(x.cle)) choisis.delete(x.cle);
    else { choisis.set(x.cle, x); if (x.genre !== "message") preparer(x).catch(() => {}); }
    dessiner();
  }
  const visibles = () => elements.filter((x) => onglet === "tout" || x.genre === onglet)
    .sort((a, b) => (ancien ? -1 : 1) * (b.ajout - a.ajout));   // dernier ajouté en haut
  const jouerIci = (x, sous = null) => ouvrirLecteur([{ chemin: x.chemin, nom: x.nom }], x.chemin, { sous });
  const caseDe = (x, classe) => {
    const c = el("span", { class: classe });
    c.innerHTML = svg(GENRES[x.genre][1]);
    return c;
  };
  // Toucher un favori : fenêtre du bas, comme pour un épinglé.
  function fenetre(x) {
    let apercu;
    if (x.genre === "message") apercu = el("div", { class: "vf-texte", text: x.texte });
    else if (x.genre === "photo") {
      const image = el("img", { class: "vf-image", alt: "" });
      (photos.estVideo(x.chemin) ? vignette(x.chemin) : photos.urlPhoto(x.chemin)).then((u) => { if (u) image.src = u; }).catch(() => {});
      apercu = el("button", { type: "button", class: "vf-photo", "aria-label": "Ouvrir la photo", onclick: () => {
        const m = messageDePhoto(x.chemin);
        if (m?.media) ouvrirPhoto(m, fermerTout, true); else photos.ouvrirVisionneuse({ chemin: x.chemin });
      } }, image);
    } else if (x.genre === "sticker") {
      const u = URL.createObjectURL(x.blob);
      apercu = el("button", { type: "button", class: "vf-sticker", "aria-label": "Ouvrir le sticker", onclick: () => { fermer(); stickers.ouvrirFiche(x.fiche, { envoyer: envoyerDepuisVolet(fermerTout, x.fiche), surChange: charger }); } },
        el("img", { class: "vf-image contenir", alt: "", src: u, onload: () => URL.revokeObjectURL(u) }));
    } else {
      const musique = x.genre === "musique";
      apercu = el("button", { type: "button", class: "ff-tete", onclick: async () => {
        if (musique) return jouerIci(x, apercu.closest(".vg-fond"));
        const b = await blobDe(x); if (b) telechargerFichiers([new File([b], x.nom)]);
      } }, caseDe(x, "fi-case"), el("span", { class: "fi-infos" }, el("strong", { text: x.nom }), el("small", { text: poidsFichier(x.taille) })));
      if (musique) apercu.dataset.audio = x.chemin;
    }
    if (x.genre !== "message") preparer(x).catch(() => {});
    const action = (dessin, texte, faire) => {
      const b = el("button", { type: "button", class: "vf-action", onclick: faire });
      b.innerHTML = svg(dessin); b.append(el("span", { text: texte }));
      return b;
    };
    const avec = (faire) => () => {
      if (x.genre !== "message" && !prets.has(x.cle)) { preparer(x).catch(() => {}); return toast("Chargement en cours, touchez à nouveau.", "info"); }
      fermer(); faire(prets.get(x.cle));
    };
    const fermer = surcouche(feuille, "vg-tri", [el("i", { class: "vf-poignee", "aria-hidden": "true" }), apercu, el("hr"),
      action(ICONES.Partager, "Partager", avec(async (f) => {
        const donnees = f ? { files: [f] } : { text: x.texte };
        if (!navigator.canShare?.(donnees)) return toast("Partage impossible sur cet appareil.", "info");
        try { await navigator.share(donnees); } catch (e) { if (e.name !== "AbortError") toast("Touchez à nouveau pour partager.", "info"); }
      })),
      ...(x.genre !== "message" ? [action(ICONES.Renvoyer, "Renvoyer", avec((f) => ouvrirPuis(() => envoyer(f))))] : []),
      ...(enMessage(x) ? [action('<path d="M4 5h16v11H9l-5 4z"/>', "Ouvrir dans la discussion", () => { fermer(); ouvrirPuis(() => allerAuMessage(x.id)); })] : []),
      action(ICONES.Favori + BARRE, "Retirer des favoris", async () => {
        fermer();
        if (x.genre === "sticker") await stickers.noter(x.fiche, { favori: false }); else basculerFavoris([x.cle]);
        charger();
      })]);
    fichiers.rafraichirLecture();
  }
  function ligne(x) {
    let gauche = null;
    if (x.genre === "photo") { gauche = el("img", { class: "vg-vignette", alt: "" }); vignette(x.chemin).then((u) => { if (u) gauche.src = u; }).catch(() => {}); }
    else if (x.genre === "sticker") { const u = URL.createObjectURL(x.blob); gauche = el("img", { class: "vg-vignette contenir", alt: "", src: u, onload: () => URL.revokeObjectURL(u) }); }
    else if (x.genre !== "message") gauche = caseDe(x, "vg-vignette fi-case");
    const choisie = choisis.has(x.cle);
    const carte = el("button", { type: "button", class: gauche ? "vg-carte avec-image" : "vg-carte" }, gauche,
      el("span", { class: "vg-infos" }, el("strong", { text: x.auteur || GENRES[x.genre][0] }),
        el("span", { class: "vg-txt" }, x.apercu?.icone ? menu.icone(x.apercu.icone, 16) : ["sticker", "musique", "fichier"].includes(x.genre) ? menu.icone(x.genre, 16) : null,
          ` ${x.apercu?.texte || x.nom || GENRES[x.genre][0]}`),
        el("small", { class: "heure-favori", text: dateCourte(x.quand) })),
      choisie ? el("i", { class: "vg-choix", "aria-label": "Sélectionné", text: "✓" }) : null);
    if (x.genre === "musique") carte.dataset.audio = x.chemin;
    let surCase = false;   // toucher la case musique lance la lecture, le reste ouvre la fenêtre
    carte.addEventListener("pointerdown", (e) => { surCase = Boolean(e.target.closest(".fi-case")); });
    touchable(carte, () => (x.genre === "musique" && surCase ? agrandi(carte, () => jouerIci(x)) : agrandi(carte, () => fenetre(x))), () => basculer(x), () => choisis.size > 0);
    return el("div", { class: choisie ? "vg-epingle choisie" : "vg-epingle" }, carte);
  }
  function dessiner() {
    barre.hidden = !choisis.size;
    nb.textContent = String(choisis.size);
    const l = visibles();
    liste.replaceChildren(...l.map(ligne));
    fichiers.rafraichirLecture();
    if (!l.length) liste.append(volet_vide("Aucun favori ici."));
  }
  async function charger() {
    const cles = lireFavoris();
    const tous = new Map((await local.lireMessages({ limite: 100000 }).catch(() => [])).map((m) => [m.id, m]));
    for (const m of msgs.values()) tous.set(m.id, m);
    const trouves = new Map();
    for (const m of tous.values()) {
      if (m.supprime || masques.has(m.id)) continue;
      const chemin = cheminDe(m), doc = fichiers.documentDe(chemin), base = { id: m.id, quand: m.created_at, auteur: auteurDe(m.sender_id), apercu: apercuDe({ ...m, media: m.media || (chemin ? { path: chemin } : null) }) };
      if (doc) { if (cles.has(m.id)) trouves.set(m.id, { ...base, cle: m.id, chemin, genre: doc.audio ? "musique" : "fichier", nom: doc.nom, taille: doc.taille }); }
      else if (chemin) { if (!stickers.formeDe(chemin) && cles.has(chemin)) trouves.set(chemin, { ...base, cle: chemin, chemin, genre: "photo" }); }
      else if (cles.has(m.id)) trouves.set(m.id, { ...base, cle: m.id, genre: "message", texte: m.body });
    }
    for (const d of await local.lireDocuments().catch(() => [])) {
      if (cles.has(d.id) && !trouves.has(d.id)) trouves.set(d.id, { cle: d.id, id: d.id, quand: d.created_at, genre: "fichier", nom: d.nom, taille: d.taille, doc: d });
    }
    for (const s of (await stickers.lister().catch(() => [])).filter((y) => y.favori)) {
      trouves.set(s.id, { cle: s.id, genre: "sticker", quand: s.favoriLe || null, blob: s.blob, fiche: s });
    }
    elements = [...trouves.values()].map((x) => ({ ...x, ajout: x.genre === "sticker" ? x.fiche.favoriLe || 0 : dateFavori(x.cle) }));
    dessiner();
  }
  charger();
}

// Fenêtre de lecture : carte en bas. Glisser vers le haut = la liste « à suivre » ; vers le bas = replier, puis fermer.
export let fileMemorisee = null;   // ordre choisi par l'utilisateur, repris par la bulle musique
const MODES = { liste: ["Répéter la liste", '<path d="M17 3l3 3-3 3M20 6H8a4 4 0 0 0-4 4v1M7 21l-3-3 3-3M4 18h12a4 4 0 0 0 4-4v-1"/>'],
  ordre: ["S’arrêter à la fin", '<path d="M4 7h11M4 12h11M4 17h7M18 10v9M15.5 16.5 18 19l2.5-2.5"/>'],
  boucle: ["Répéter ce morceau", '<path d="M17 3l3 3-3 3M20 6H8a4 4 0 0 0-4 4v1M7 21l-3-3 3-3M4 18h12a4 4 0 0 0 4-4v-1M11 10.5l1.5-1v5"/>'],
  hasard: ["Lecture aléatoire", '<path d="M16 4h4v4M4 20 20 4M20 16v4h-4M14.5 14.5 20 20M4 4l5 5"/>'] };
let modeLecture = "ordre";
try { const m = localStorage.getItem("onlyus-mode-lecture"); if (MODES[m]) modeLecture = m; } catch { /* mode par défaut */ }

// seul : écoute d’essai (écran d’envoi), sans mode, précédent, suivant ni liste. sous : fenêtre du bas masquée jusqu'à la fermeture.
export function ouvrirLecteur(morceaux, chemin, { seul = false, sous = null, repos = false } = {}) {
  const lecteur = fichiers.lecteur;
  const remettre = seul ? fichiers.essai() : null;
  let courant = morceaux.some((m) => m.chemin === chemin) ? chemin : morceaux[0].chemin;
  let file = [];
  const ranger = () => {   // ordre de passage selon le mode
    file = [...morceaux];
    if (modeLecture !== "hasard") return;
    for (let k = file.length - 1; k > 0; k--) { const h = Math.floor(Math.random() * (k + 1)); [file[k], file[h]] = [file[h], file[k]]; }
    const c = file.findIndex((m) => m.chemin === courant);
    file.unshift(...file.splice(c, 1));
  };
  const rang = (c) => file.findIndex((m) => m.chemin === c);
  const voisin = (c, pas) => file[rang(c) + pas]?.chemin;
  const aLaFin = (c) => (seul ? null : modeLecture === "boucle" ? c : voisin(c, 1) ?? (modeLecture === "liste" ? file[0].chemin : null));   // boucle : le même morceau recommence
  const jouer = (c = courant) => { courant = c; fichiers.definirEnsuite(aLaFin); fichiers.jouer(c, aLaFin, morceaux.find((m) => m.chemin === c)?.fichier); peindre(); };
  const bouton = (classe, nom, faire) => el("button", { type: "button", class: classe, "aria-label": nom, onclick: faire });
  const icone = (contenu, classe = "") => `<svg class="${classe}" viewBox="0 0 24 24" aria-hidden="true">${contenu}</svg>`;
  const nom = el("strong");
  const barre = el("input", { type: "range", class: "lm-barre", min: "0", max: "1000", value: "0", "aria-label": "Position dans le morceau" });
  const passe = el("span"), total = el("span");
  const choisirMode = (m) => {
    modeLecture = m;
    try { localStorage.setItem("onlyus-mode-lecture", modeLecture); } catch { /* non mémorisé */ }
    ranger(); peindreMode(); dessinerListe(); peindre();
    toast(MODES[modeLecture][0], "info");
  };
  const mode = bouton("lm-btn lm-cote", "", () => {
    const noms = Object.keys(MODES);
    choisirMode(noms[(noms.indexOf(modeLecture) + 1) % noms.length]);
  });
  function peindreMode() {
    mode.innerHTML = icone(MODES[modeLecture][1], "lm-tourne");
    mode.setAttribute("aria-label", MODES[modeLecture][0]);
  }
  const avant = bouton("lm-btn", "Précédent", () => { const c = voisin(courant, -1); if (c) jouer(c); });
  const suivant = bouton("lm-btn", "Suivant", () => { const c = voisin(courant, 1); if (c) jouer(c); });
  avant.innerHTML = icone('<path d="M6 5v14M18.5 6v12L10 12z"/>', "lm-plein"); suivant.innerHTML = icone('<path d="M18 5v14M5.5 6v12L14 12z"/>', "lm-plein");
  const pause = bouton("lm-btn lm-pause", "Lecture ou pause", () => jouer());
  pause.innerHTML = icone('<path d="M8 5.5v13l11-6.5z"/>', "lm-plein lm-i-lire") + icone('<path d="M8.5 5v14M15.5 5v14"/>', "lm-plein lm-i-pause");
  const boutonListe = bouton("lm-btn lm-cote", "Musiques à suivre", () => deplier(!carte.classList.contains("depliee")));
  boutonListe.innerHTML = icone('<path d="M3 6h14M3 11h10M3 16h7M18 17V9.5l3 1.5"/><circle cx="16" cy="17.5" r="2"/>');
  const liste = el("div", { class: "lm-liste" });
  const points = bouton("lm-points", "Réglages de la liste", () => reglages());
  points.innerHTML = svg('<path d="M12 5h.01M12 12h.01M12 19h.01"/>');
  const suite = () => file.slice(rang(courant) + 1);
  const manquantes = () => {
    const la = new Set([courant, ...suite().map((m) => m.chemin)]);
    return messagesDocuments(true).filter((m) => !la.has(m.chemin)).map((m) => ({ chemin: m.chemin, nom: m.nom }));
  };
  function animer(anciennes) {   // les morceaux glissent à leur place ; les nouveaux montent l'un après l'autre
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let k = 0;
    for (const r of liste.querySelectorAll(".lm-ligne")) {
      const ancien = anciennes.get(r.dataset.chemin), options = { duration: 280, easing: "ease-out", fill: "backwards" };
      if (ancien === undefined) r.animate([{ opacity: 0, transform: "translateY(40px)" }, { opacity: 1, transform: "none" }], { ...options, delay: Math.min(k++, 10) * 45 });
      else {
        const ecart = ancien - r.getBoundingClientRect().top;
        if (ecart) r.animate([{ transform: `translateY(${ecart}px)` }, { transform: "none" }], options);
      }
    }
  }
  function changer(nouvelle) {   // nouvelle = morceaux « à suivre »
    const anciennes = new Map([...liste.querySelectorAll(".lm-ligne")].map((r) => [r.dataset.chemin, r.getBoundingClientRect().top]));
    file = [...file.filter((m) => m.chemin === courant || (rang(m.chemin) < rang(courant) && !nouvelle.some((n) => n.chemin === m.chemin)))];
    file.push(...nouvelle);
    if (modeLecture !== "hasard") morceaux = [...file];
    else morceaux = [...morceaux.filter((m) => file.some((f) => f.chemin === m.chemin)), ...file.filter((f) => !morceaux.some((m) => m.chemin === f.chemin))];
    dessinerListe(); animer(anciennes); peindre();
  }
  const ajouterTout = () => {
    const plus = manquantes(), ids = new Set(plus.map((m) => m.chemin));
    changer([...suite().filter((m) => !ids.has(m.chemin)), ...plus]);
  };
  function fenetre(titre, choix) {
    const fermerF = surcouche(fond, "vg-tri", [el("h4", { text: titre }), ...choix.map(([texte, faire, choisi, detail]) => {
      const b = el("button", { type: "button", onclick: () => { fermerF(); faire(); } },
        el("span", { class: "lm-choix" }, el("span", { text: texte }), ...(detail ? [el("small", { text: detail })] : [])), el("span", { text: choisi ? "✓" : "" }));
      if (choisi !== undefined) b.setAttribute("aria-pressed", String(choisi));
      return b;
    })]);
    fond.lastElementChild.firstElementChild.classList.add("lm-menu");
  }
  let triActif = null;
  const dates = () => new Map(messagesDocuments(true).map((m) => [m.chemin, new Date(m.created_at).getTime()]));
  const TRIS = { az: "Titre, de A à Z", za: "Titre, de Z à A", recent: "Les plus récentes d’abord", ancien: "Les plus anciennes d’abord" };
  function trier(t) {
    const d = dates(), alpha = (a, b) => a.nom.localeCompare(b.nom, "fr", { numeric: true }), age = (a, b) => (d.get(b.chemin) || 0) - (d.get(a.chemin) || 0);
    triActif = t;
    changer(suite().sort({ az: alpha, za: (a, b) => alpha(b, a), recent: age, ancien: (a, b) => age(b, a) }[t]));
  }
  function reglages() {
    fenetre("Réglages de la liste", [
      ["Trier par", () => fenetre("Trier par", Object.entries(TRIS).map(([k, v]) => [v, () => trier(k), triActif === k])), undefined, TRIS[triActif] || "Ordre personnalisé"],
      ["Mode de lecture", () => fenetre("Mode de lecture", ["liste", "ordre"].map((k) => [MODES[k][0], () => choisirMode(k), modeLecture === k])), undefined, MODES[modeLecture][0]],
      ...(manquantes().length ? [["Ajouter toutes les musiques", ajouterTout]] : []),
    ]);
  }
  function ligne(m) {
    const b = bouton("lm-piste", `Lire ${m.nom}`, () => { if (!glissee) jouer(m.chemin); });
    b.innerHTML = svg('<path d="M9 18V5l11-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="17" cy="16" r="3"/>');
    b.append(el("span", { text: m.nom }));
    const poignee = bouton("lm-poignee", `Déplacer ${m.nom}`, () => {});
    poignee.innerHTML = svg('<path d="M5 7h14M5 12h14M5 17h14"/>');
    const dedans = el("div", { class: "lm-glisse" }, b, poignee);
    const rangee = el("div", { class: "lm-ligne" }, el("span", { class: "lm-retirer", text: "Retirer" }), dedans);
    rangee.dataset.chemin = m.chemin;
    let g = null, glissee = false;
    dedans.addEventListener("pointerdown", (e) => {
      glissee = false;
      const rangees = [...liste.querySelectorAll(".lm-ligne")];
      g = { x: e.clientX, y: e.clientY, cy: e.clientY, dx: 0, sens: e.target.closest(".lm-poignee") ? "y" : null,
        rangees, i: rangees.indexOf(rangee), j: rangees.indexOf(rangee), h: rangee.offsetHeight, defil: liste.scrollTop,
        haut: rangee.getBoundingClientRect().top - liste.getBoundingClientRect().top };
      if (g.sens) { dedans.setPointerCapture(e.pointerId); rangee.classList.add("portee"); requestAnimationFrame(defiler); }
    });
    // Le morceau porté reste entre le haut et le bas visibles de la liste : jamais caché sous le titre.
    function placer() {
      const vue = Math.max(0, Math.min(liste.clientHeight - g.h, g.haut + g.cy - g.y));
      const d = Math.max(-g.i * g.h, Math.min((g.rangees.length - 1 - g.i) * g.h, vue - g.haut + liste.scrollTop - g.defil));
      g.j = g.i + Math.round(d / g.h);
      rangee.style.transform = `translateY(${d}px)`;
      g.rangees.forEach((r, k) => {
        if (r !== rangee) r.style.transform = k > g.i && k <= g.j ? `translateY(${-g.h}px)` : k < g.i && k >= g.j ? `translateY(${g.h}px)` : "";
      });
    }
    function defiler() {   // doigt maintenu près d'un bord : la liste continue de défiler
      if (!g || g.sens !== "y" || !rangee.isConnected) return;
      const vue = g.haut + g.cy - g.y, bas = liste.clientHeight - g.h;
      const dernier = g.rangees[g.rangees.length - 1];
      const resteBas = dernier.offsetTop - g.rangees[0].offsetTop + g.h - liste.scrollTop - liste.clientHeight;
      const pas = vue < 12 && liste.scrollTop > 0 ? -5 : vue > bas - 12 && resteBas > 0 ? 5 : 0;
      if (pas) { liste.scrollTop += pas; placer(); }
      requestAnimationFrame(defiler);
    }
    const seuil = () => Math.min(90, dedans.offsetWidth * 0.25);
    // Geste vers la gauche : la liste ne doit pas défiler en même temps.
    dedans.addEventListener("touchmove", (e) => {
      if (!g || !e.cancelable) return;
      const dx = e.touches[0].clientX - g.x, dy = e.touches[0].clientY - g.y;
      if (g.sens || (dx < 0 && -dx > Math.abs(dy) * 0.7)) e.preventDefault();
    }, { passive: false });
    dedans.addEventListener("pointermove", (e) => {
      if (!g) return;
      const dx = e.clientX - g.x, dy = e.clientY - g.y;
      if (!g.sens) {
        if (dx > -8 || -dx < Math.abs(dy) * 0.7) return;
        g.sens = "x"; dedans.setPointerCapture(e.pointerId);
      }
      glissee = true;
      g.cy = e.clientY;
      g.dx = Math.min(0, dx);
      // pendant un déplacement vertical, partir vers la gauche permet aussi de retirer
      const cote = g.sens === "x" ? g.dx : g.dx < -30 ? g.dx + 30 : 0;
      dedans.style.transition = "none";
      dedans.style.transform = cote ? `translateX(${cote}px)` : "";
      if (g.sens === "y") placer();
    });
    const fin = (e) => {
      if (!g) return;
      const { sens, dx, i, j, rangees, h } = g, annule = e.type === "pointercancel";
      const retrait = !annule && sens !== null && -dx >= seuil() + (sens === "y" ? 30 : 0);
      g = null;
      dedans.style.transition = "";
      rangee.classList.remove("portee");
      if (retrait) {
        for (const r of rangees) if (r !== rangee) r.style.transform = "";
        dedans.style.transform = "translateX(-110%)";
        setTimeout(() => changer(suite().filter((x) => x.chemin !== m.chemin)), 200);
        return;
      }
      dedans.style.transform = "";
      if (sens !== "y") return;
      rangee.style.transform = annule ? "" : `translateY(${(j - i) * h}px)`;
      if (annule || i === j) { for (const r of rangees) r.style.transform = ""; return; }
      const ordre = rangees.map((r) => r.dataset.chemin);
      ordre.splice(j, 0, ...ordre.splice(i, 1));
      setTimeout(() => {
        triActif = null;
        const par = new Map(suite().map((x) => [x.chemin, x]));
        changer(ordre.map((c) => par.get(c)).filter(Boolean));
      }, 200);
    };
    dedans.addEventListener("pointerup", fin);
    dedans.addEventListener("pointercancel", fin);
    return rangee;
  }
  const zone = el("div", { class: "lm-zone" }, el("div", { class: "lm-dedans" }, el("div", { class: "lm-titre" }, el("h4", { text: "À suivre" }), points), liste));
  let dessinePour = null;
  function dessinerListe() {
    dessinePour = courant;
    const defil = liste.scrollTop;
    liste.replaceChildren(...suite().map(ligne));
    if (!suite().length && !manquantes().length) liste.append(volet_vide("Aucune musique ensuite."));
    if (!seul && manquantes().length) liste.append(el("button", { type: "button", class: "lm-ajouter", text: "Ajouter toutes les musiques", onclick: ajouterTout }));
    liste.scrollTop = defil;
  }
  const deplier = (demande) => { const oui = demande && !seul; carte.classList.toggle("depliee", oui); boutonListe.setAttribute("aria-expanded", String(oui)); zone.inert = !oui; };
  let tire = false;
  const pret = () => fichiers.enLecture() === courant && isFinite(lecteur.duration) && lecteur.duration > 0;
  function peindre() {
    const joue = fichiers.enLecture();
    if (joue && rang(joue) >= 0 && joue !== courant && !lecteur.paused) courant = joue;   // enchaînement : le nom suit
    nom.textContent = file[rang(courant)].nom;
    const ici = pret();
    if (!tire) barre.value = String(ici ? Math.round((lecteur.currentTime / lecteur.duration) * 1000) : 0);
    barre.style.setProperty("--p", `${barre.value / 10}%`);
    barre.disabled = !ici;
    passe.textContent = fichiers.duree(ici ? lecteur.currentTime : 0);
    total.textContent = ici ? fichiers.duree(lecteur.duration) : "–:––";
    pause.classList.toggle("joue-son", joue === courant && !lecteur.paused);
    avant.disabled = !voisin(courant, -1); suivant.disabled = !voisin(courant, 1);
    mode.disabled = boutonListe.disabled = seul;
    if (dessinePour !== courant) dessinerListe();
  }
  barre.addEventListener("input", () => { tire = true; if (pret()) lecteur.currentTime = (barre.value / 1000) * lecteur.duration; peindre(); });
  barre.addEventListener("change", () => { tire = false; peindre(); });
  const evenements = ["play", "pause", "ended", "timeupdate", "loadedmetadata", "durationchange"];
  const kase = el("span", { class: "lm-pochette" });
  kase.innerHTML = svg('<path d="M9 18V5l11-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="17" cy="16" r="3"/>');
  const fermer = surcouche(document.body, "lm-carte", [el("i", { class: "vf-poignee", "aria-hidden": "true" }),
    el("div", { class: "lm-tete" }, kase, nom), barre, el("div", { class: "lm-temps" }, passe, total),
    el("div", { class: "lm-boutons" }, mode, avant, pause, suivant, boutonListe),
    ...(seul ? [el("p", { class: "lm-note", text: "Écoute d’essai : la musique s’arrête à la fermeture." })] : []), zone], () => {
    if (sous) sous.style.display = "";
    if (!seul) fileMemorisee = [...file];
    remettre?.();
    for (const n of evenements) lecteur.removeEventListener(n, peindre);
    window.removeEventListener("hashchange", fermer);
  });
  const fond = document.body.lastElementChild, carte = fond.firstElementChild;
  fond.classList.add("vg-fond-page", "lm-fond");
  if (seul) carte.classList.add("seul");
  if (sous) sous.style.display = "none";
  let y0 = null, dy = 0;
  carte.addEventListener("pointerdown", (e) => { y0 = e.target.closest("input, .lm-liste") ? null : e.clientY; dy = 0; });
  carte.addEventListener("pointermove", (e) => {
    if (y0 === null) return;
    dy = e.clientY - y0;
    if (Math.abs(dy) > 8 && !carte.hasPointerCapture(e.pointerId)) carte.setPointerCapture(e.pointerId);
    if (dy > 8 && !carte.classList.contains("depliee")) { carte.style.transition = "none"; carte.style.transform = `translateY(${dy}px)`; }
  });
  const lacher = () => {
    if (y0 === null) return;
    y0 = null; carte.style.transition = carte.style.transform = "";
    if (dy < -40) deplier(true);
    else if (dy > 60) { if (carte.classList.contains("depliee")) deplier(false); else fermer(); }
  };
  carte.addEventListener("pointerup", lacher);
  carte.addEventListener("pointercancel", lacher);
  for (const n of evenements) lecteur.addEventListener(n, peindre);
  window.addEventListener("hashchange", fermer);
  ranger(); peindreMode(); deplier(false);
  if (repos) { if (fichiers.enLecture() === courant) fichiers.definirEnsuite(aLaFin); deplier(true); peindre(); }   // bulle flottante : rien ne démarre tout seul
  else if (fichiers.enLecture() !== courant || lecteur.paused) jouer();
  else { fichiers.definirEnsuite(aLaFin); peindre(); }
}

function voletListe({ titre, dessin, vide, charger, envoyer, accept = fichiers.DOCUMENTS }) {
  const { corps, tete } = ouvrirVolet(titre, { plein: true });
  const feuille = tete.parentElement;
  const choisis = new Set();
  let elements = null, onglet = "tout", mode = "recent";
  const liste = el("div", { class: "fi-liste" });
  const nb = el("span", { class: "vg-nb" });
  const bouton = (nom, auClic) => {
    const b = el("button", { type: "button", class: "vg-btn", "aria-label": nom, onclick: auClic });
    b.innerHTML = svg(ICONES[nom]);
    return b;
  };
  const barre = el("div", { class: "vg-barre", hidden: true },
    boutonRetour("Annuler la sélection", () => quitter()), nb,
    bouton("Favori", () => { basculerFavoris([...choisis]); quitter(); }),
    bouton("Télécharger", () => surSelection((l) => { telechargerFichiers(l); quitter(); })),
    bouton("Partager", () => surSelection(async (l) => {
      if (!navigator.canShare?.({ files: l })) return toast("Ce type de fichier ne peut pas être partagé. Utilisez Télécharger.", "info");
      try { await navigator.share({ files: l }); }
      catch (e) { if (e.name !== "AbortError") toast("Touchez à nouveau pour partager.", "info"); }
    })),
    bouton("Supprimer", () => confirmer([...choisis])),
    troisPoints(() => feuille, envoyer ? () => surSelection((l) => ouvrirPuis(() => envoyer(l))) : null, () => messageChoisi()));
  outilsEntete(tete, () => ({
    parTaille: true,
    tout: () => { for (const x of visibles()) basculer(x.id, true); },
    trier: (m) => { mode = m; dessiner(); },
  }));
  tete.append(barre);
  corps.append(barreOnglets((o) => { onglet = o; quitter(); }), liste);
  if (envoyer) {
    const entree = el("input", { type: "file", accept, multiple: true, hidden: true });
    entree.addEventListener("change", () => { const l = [...entree.files]; entree.value = ""; if (l.length) ouvrirPuis(() => envoyer(l)); });
    corps.append(entree, el("button", { type: "button", class: "fi-ajouter", "aria-label": "Envoyer un fichier", text: "+", onclick: () => entree.click() }));
  }

  const messageChoisi = () => (choisis.size === 1 ? (elements || []).find((x) => choisis.has(x.id) && x.chemin)?.id : null);
  const prets = new Map();   // id -> File, préparé dès la sélection : le partage exige un geste direct
  async function preparer(x) {
    let blob = null;
    if (x.chemin) blob = await photos.blobPhoto(x.chemin);
    else if (await garderCopie(x)) blob = (await local.lireDocument(x.id)).blob;
    if (blob) prets.set(x.id, new File([blob], x.nom, { type: fichiers.TYPES[fichiers.extensionDe(x.nom)] || blob.type }));
  }
  function surSelection(faire) {
    const l = [...choisis].map((id) => prets.get(id));
    if (l.every(Boolean)) return faire(l);
    for (const x of elements) if (choisis.has(x.id) && !prets.has(x.id)) preparer(x).catch(() => {});
    toast("Fichiers en cours de chargement, touchez à nouveau.", "info");
  }
  function quitter() { choisis.clear(); dessiner(); }
  function basculer(id, forcer = false) {
    if (!choisis.size) couche(quitter, () => choisis.size > 0);
    if (forcer || !choisis.has(id)) choisis.add(id); else choisis.delete(id);
    if (choisis.has(id) && !prets.has(id)) preparer(elements.find((x) => x.id === id)).catch(() => {});
    dessiner();
  }
  function visibles() {
    const l = (elements || []).filter((x) => garde(onglet, x, x.id));
    if (mode === "gros" || mode === "petit") l.sort((a, b) => (mode === "gros" ? 1 : -1) * (b.taille - a.taille));
    else l.sort((a, b) => (mode === "ancien" ? -1 : 1) * (new Date(b.created_at) - new Date(a.created_at)));
    return l;
  }
  // La suppression retire le fichier pour les deux comptes : toujours confirmée.
  async function confirmer(ids) {
    const messages = ids.filter((id) => elements.find((x) => x.id === id)?.chemin);
    ids = ids.filter((id) => !messages.includes(id));
    if (messages.length) {   // même choix que pour les photos : pour moi ou pour tout le monde
      for (const id of messages) selectionner(id);
      await supprimerSelection(); quitterSelection();
      elements = elements.filter((x) => !(messages.includes(x.id) && (!msgs.get(x.id) || msgs.get(x.id).supprime || masques.has(x.id))));
      quitter();
    }
    if (!ids.length) return;
    const oui = el("button", { type: "button", text: ids.length > 1 ? `Supprimer ${ids.length} fichiers` : "Supprimer le fichier", onclick: async () => {
      fermer();
      try {
        for (const id of ids) {
          oublies.add(id);
          await retirer(id).catch((e) => { if (!elements.find((x) => x.id === id)?.garde) throw e; });   // déjà parti du serveur, ou hors ligne
          await local.retirerDocument(id);
          elements = elements.filter((x) => x.id !== id);
        }
      }
      catch { toast("Suppression impossible. Vérifiez la connexion."); }
      quitter();
    } });
    const fermer = surcouche(feuille, "vg-tri", [el("h4", { text: "Supprimer de ce téléphone ? S’il est encore sur le serveur, il en sera aussi retiré." }), oui, el("button", { type: "button", text: "Annuler", onclick: () => fermer() })]);
  }
  async function telecharger(x) {
    if (x.chemin) return fichiers.ouvrirDocument(x.chemin);
    if (!(await garderCopie(x))) return toast("Fichier indisponible. Vérifiez la connexion.");
    const data = (await local.lireDocument(x.id)).blob;
    const a = el("a", { href: URL.createObjectURL(data), download: x.nom });
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  }
  function options(x) {
    fenetreFichier(feuille, x, {
      envoyer: envoyer && ((f) => ouvrirPuis(() => envoyer(f))),
      lireBlob: async () => (x.chemin ? photos.blobPhoto(x.chemin) : (await garderCopie(x)) ? (await local.lireDocument(x.id)).blob : null),
      voir: x.chemin ? () => versMessage(x.id) : null,
      telecharger: () => telecharger(x), favori: () => { basculerFavoris([x.id]); dessiner(); }, supprimer: () => confirmer([x.id]),
    });
  }
  function ligne(x) {
    const choisi = choisis.has(x.id);
    const principal = el("button", { type: "button", class: "fi-principal" });
    principal.innerHTML = `<span class="${x.garde ? "fi-case" : "fi-case vg-attente"}">${choisi ? "✓" : x.garde ? svg(dessin) : ""}</span>`;
    principal.append(el("span", { class: "fi-infos" }, el("strong", { text: x.nom }),
      el("small", { class: lireFavoris().has(x.id) ? "heure-favori" : "", text: `${poidsFichier(x.taille)} • ${heure(x.created_at)}` })));
    if (x.audio) principal.dataset.audio = x.chemin;
    touchable(principal, () => {
      if (!x.audio) return agrandi(principal, () => options(x));
      agrandi(principal, () => ouvrirLecteur(visibles(), x.chemin));   // depuis la fenêtre : toute la liste s'enchaîne
    }, () => basculer(x.id), () => choisis.size > 0);
    const plus = el("button", { type: "button", class: "vg-outil vg-plus", "aria-label": "Options du fichier", onclick: () => agrandi(plus, () => options(x)) });
    plus.innerHTML = svg('<path d="M12 5h.01M12 12h.01M12 19h.01"/>');
    return el("div", { class: choisi ? "fi-ligne choisie" : "fi-ligne" }, principal, plus);
  }
  function dessiner() {
    barre.hidden = !choisis.size;
    barre.querySelector(".vg-trois").hidden = !envoyer && !messageChoisi();
    barre.querySelector('[aria-label="Favori"]').setAttribute("aria-pressed", String([...choisis].every((c) => lireFavoris().has(c))));
    nb.textContent = String(choisis.size);
    if (!elements) return;
    const l = visibles();
    liste.replaceChildren(...(mode === "gros" || mode === "petit" ? l.map(ligne) : parJour(l, (x) => x.created_at, ligne)));
    fichiers.rafraichirLecture();
    if (!l.length) liste.append(volet_vide(onglet === "tout" ? vide : "Rien ici."));
  }
  liste.append(...[0, 1, 2].map(() => el("div", { class: "vg-attente fi-attente" })));
  charger((d) => { elements = d; dessiner(); }).then((d) => {
    elements = d; dessiner();
    for (const x of d.filter((y) => y.chemin)) photos.urlPhoto(x.chemin);   // copie sur le téléphone : plus d'attente à l'ouverture
    for (const x of d.filter((y) => !y.garde)) garderCopie(x).then((ok) => { if (ok) { x.garde = true; dessiner(); } });
  }, () => { if (!elements) liste.replaceChildren(volet_vide("Liste indisponible. Vérifiez la connexion.")); });
}
