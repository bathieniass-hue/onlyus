// Discussion : volets Photos, Épinglés et Stickers.
import { ouvrirVolet } from "./volet.js";
import * as stickers from "./stickers.js";
import { CONVERSATION, naviguer, couche } from "../outils/navigation.js";
import { el, toast, heure } from "../outils/ui.js";
import * as local from "../outils/local-db.js";
import * as menu from "./message-menu.js";
import * as photos from "./photos.js";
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
function voletPhotos() {
  const { corps, fermer } = ouvrirVolet("Photos");
  if (!photosDeLaDiscussion().length) return corps.append(volet_vide("Les photos de la discussion apparaîtront ici."));
  grillePhotos(corps, fermer);
}

// Grille avec sélection (appui long), partagée par le volet « Photos » et l'écran d'envoi (« Dans la discussion »).
function grillePhotos(corps, fermer) {
  const choisies = new Set();      // chemins sélectionnés
  const fichiers = new Map();      // chemin -> File, préparé d'avance : le partage exige un geste direct
  let avale = false, couchePosee = false;
  const grille = el("div", { class: "volet-grille" });
  const nb = el("span", { class: "vg-nb" });
  const ordre = () => photosDeLaDiscussion().filter((c) => choisies.has(c)).reverse();   // du plus ancien au plus récent
  const bouton = (icone, libelle, auClic) => el("button", { type: "button", class: "vg-btn", "aria-label": libelle, title: libelle, onclick: auClic }, menu.icone(icone, 22));
  const barre = el("div", { class: "vg-barre", hidden: true },
    el("button", { type: "button", class: "vg-x", "aria-label": "Annuler la sélection", text: "✕", onclick: () => quitter() }), nb,
    bouton("renvoyer", "Renvoyer", () => renvoyer()), bouton("partager", "Partager", () => partager()), bouton("supprimer", "Supprimer", () => supprimer()));
  corps.append(barre, grille);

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
      vignette(e.target.dataset.chemin).then((u) => { if (u) img.src = u; }).catch(() => {});
    }
  });
  function tuile(chemin) {
    const img = el("img", { alt: "", draggable: "false", decoding: "async" });
    const t = el("button", { type: "button", class: "vg-tuile", "aria-label": "Voir la photo" }, img, el("span", { class: "vg-coche", "aria-hidden": "true", text: "✓" }));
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
      const m = messageDePhoto(chemin);
      if (m && m.media) ouvrirPhoto(m, fermer, true); else photos.ouvrirVisionneuse({ chemin });
    });
    return t;
  }
  function dessiner() {
    const chemins = photosDeLaDiscussion();
    for (const c of [...choisies]) if (!chemins.includes(c)) choisies.delete(c);   // photos supprimées entre-temps
    if (!chemins.length) return fermer();
    let dernier = "";
    grille.replaceChildren(...chemins.flatMap((c) => {
      const periode = periodeDe(messageDePhoto(c)?.created_at);
      const titre = periode !== dernier ? el("h3", { class: "vg-periode", text: periode }) : null;
      dernier = periode;
      return titre ? [titre, tuile(c)] : [tuile(c)];
    }));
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
  const d = new Date(quand), ici = new Date();
  if (d.toDateString() === ici.toDateString()) return "Aujourd'hui";
  if (d.getMonth() === ici.getMonth() && d.getFullYear() === ici.getFullYear()) return "Ce mois-ci";
  return d.toLocaleDateString("fr-FR", { month: "long", year: "numeric" });
}

function voletEpingles() {
  const { corps } = ouvrirVolet("Épinglés");
  const liste = elementsEpingles();
  if (!liste.length) return corps.append(volet_vide("Aucun message épinglé. Appuyez longuement sur un message pour l'épingler."));
  corps.append(...liste.map(({ id, m }) => { const voir = el("button", { type: "button", class: "volet-ligne", onclick: () => ouvrirPuis(() => allerAuMessage(id)) },
    el("span", { class: "epingle-corps" },
      el("strong", { text: m ? auteurDe(m.sender_id) : "Message" }),
      ligneApercu(m ? apercuDe(m) : { texte: "Chargement…" }, 140),
      el("small", { text: m ? `${heure(m.created_at)} · Voir le message ›` : "" })),
    m && m.media ? miniature(m, "miniature grande") : null);
    const rang = el("div", { class: "vg-epingle" }, voir, el("button", { type: "button", class: "vg-retirer", text: "Désépingler", onclick: async (e) => {
      const b = e.currentTarget;
      b.disabled = true;
      await basculerEpingle(id);
      if (elementsEpingles().some((x) => x.id === id)) { b.disabled = false; return toast("Impossible de désépingler pour le moment.", "info"); }
      rang.remove();
      if (!corps.querySelector(".vg-epingle")) corps.append(volet_vide("Aucun message épinglé."));
    } }));
    return rang;
  }));
}

async function voletStickers() {
  const { corps, fermer } = ouvrirVolet("Stickers");
  let liste = [];
  try { liste = await stickers.lister(); } catch { return corps.append(volet_vide("Stickers indisponibles sur cet appareil.")); }
  const grille = el("div", { class: "volet-grille" },
    el("button", { type: "button", class: "volet-creer", text: "+ Créer", onclick: () => { fermer(); ouvrirPuis(stickers.creerNouveau); } }));
  for (const s of liste) {
    const url = URL.createObjectURL(s.blob);
    grille.append(el("button", { type: "button", "aria-label": "Envoyer le sticker", onclick: () => { fermer(); ouvrirPuis(() => stickers.envoyerEnregistre(s)); } },
      el("img", { src: url, alt: "", onload: () => URL.revokeObjectURL(url) })));
  }
  corps.append(grille);
}

function photosDeLaDiscussion() {
  return messagesPhotos().reverse().map(cheminDe);   // les plus récentes d'abord (galerie et écran « Photos »)
}

export { vignettes, vignette, photosDeLaDiscussion, grillePhotos, voletPhotos, voletEpingles, voletStickers };
