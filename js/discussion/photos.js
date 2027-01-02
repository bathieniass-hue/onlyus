// OnlyUs V0.11 : photos dans la discussion, comme WhatsApp.
// - préparation : la photo est redimensionnée (1600 px) et recompressée en JPEG avant l'envoi ;
// - aperçu plein écran avant l'envoi (légende, plusieurs photos) ;
// - affichage : le bucket « chat-photos » est PRIVÉ ; la photo est téléchargée avec la session, gardée sur l'appareil ;
// - visionneuse plein écran UNIQUE pour toute l'application (V0.16.9) : liste de photos, balayage gauche/droite pour
//   changer de photo, haut/bas pour fermer, répondre, renvoyer, partager, supprimer.
// Aucune donnée de discussion ici : chat.js décide quoi envoyer, afficher ou supprimer.
import * as ajouts from "./ajouts.js";
import { apresEnregistrement, ajouterChemins } from "./bibliotheque.js";
import { sb } from "../outils/supabase.js";
import { el, toast, lireFavoris, basculerFavoris } from "../outils/ui.js";
import { couche } from "../outils/navigation.js";
import * as local from "../outils/local-db.js";
import { creerSelecteur } from "./emoji.js";
import * as coupe from "./coupe.js";
import { editerPhoto } from "./editeur-photo.js";

export const BUCKET = "chat-photos";
export const LEGENDE_DEFAUT = "📷 Photo";   // texte du message quand la photo n'a pas de légende (aperçu, notification)
export const MAX_PHOTOS = 10;
const COTE_MAX = 1600;
const QUALITE = 0.82;

// ---------- Icônes (trait) ----------
const SVG = "http://www.w3.org/2000/svg";
const TRACES = {
  fermer: "M6 6l12 12M18 6 6 18",
  modifier: "M6 2v14a2 2 0 0 0 2 2h14M2 6h14a2 2 0 0 1 2 2v14",
  retour: "M15 5l-7 7 7 7",
  tourner: "M20 12a8 8 0 1 1-2.6-5.9M20 4v4h-4",
  envoyer: "M3.4 20.4 21 12 3.4 3.6l-.01 6.5L15 12 3.39 13.9z",
  supprimer: "M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v6M14 11v6",
  partager: "M18 8a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM6 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM18 22a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM8.6 13.5l6.8 4M15.4 6.5l-6.8 4",
  telecharger: "M12 3v12M7 10l5 5 5-5M5 19h14",
  plus: "M12 8a2 2 0 1 0 0-4 2 2 0 0 0 0 4zm0 6a2 2 0 1 0 0-4 2 2 0 0 0 0 4zm0 6a2 2 0 1 0 0-4 2 2 0 0 0 0 4z",
  texte: "M5 6V4h14v2M12 4v16M9 20h6",
  joindre: "M20 11.500 12.3 19a5 5 0 0 1-7-7l8.200-8a3.300 3.300 0 0 1 4.700 4.700L10 16.600a1.700 1.700 0 0 1-2.400-2.400L15 7",
  galerie: "M5 4h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2zM8.5 10a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3zM21 16l-5-5-8 8",
  favori: "M12 3l2.6 5.6 6.1.7-4.5 4.2 1.2 6L12 16.5 6.6 19.500l1.2-6-4.500-4.200 6.100-.7z",
  renvoyer: "M15 4l6 6-6 6M21 10H9a6 6 0 0 0-6 6v4",
};
function icone(nom, taille = 24, plein = false) {
  const s = document.createElementNS(SVG, "svg");
  s.setAttribute("viewBox", "0 0 24 24"); s.setAttribute("width", taille); s.setAttribute("height", taille);
  s.setAttribute("aria-hidden", "true"); s.setAttribute("class", plein ? "ico-plein" : "ico-trait");
  const p = document.createElementNS(SVG, "path"); p.setAttribute("d", TRACES[nom]); s.append(p);
  return s;
}

// ---------- Préparation d'une photo ----------
/** Lit la photo, la réduit et la recompresse. Renvoie { blob, w, h, url } (url : aperçu local, à révoquer). */
export async function preparer(fichier) {
  const source = URL.createObjectURL(fichier);
  try {
    const img = new Image();
    img.decoding = "async";
    img.src = source;
    await img.decode();   // l'orientation EXIF (photo prise à la verticale) est appliquée par le navigateur
    const w0 = img.naturalWidth, h0 = img.naturalHeight;
    if (!w0 || !h0) throw new Error("vide");
    const k = Math.min(1, COTE_MAX / Math.max(w0, h0));
    const w = Math.max(1, Math.round(w0 * k)), h = Math.max(1, Math.round(h0 * k));
    const c = document.createElement("canvas");
    c.width = w; c.height = h;
    const g = c.getContext("2d");
    g.fillStyle = "#fff"; g.fillRect(0, 0, w, h);   // PNG transparent -> fond blanc
    g.drawImage(img, 0, 0, w, h);
    const blob = await new Promise((ok) => c.toBlob(ok, "image/jpeg", QUALITE));
    c.width = c.height = 0;   // libère la mémoire (iPhone)
    if (!blob || !blob.size) throw new Error("vide");
    return { blob, w, h, url: URL.createObjectURL(blob) };
  } catch {
    throw new Error("Photo illisible ou format non pris en charge.");
  } finally { URL.revokeObjectURL(source); }
}

export const estVideo = (x) => /^video\/|\.(mp4|mov)$/i.test(x || "");
export const enFichier = (blob, nom = `onlyus-${Date.now()}`) => {
  const ext = blob.type === "video/quicktime" ? "mov" : estVideo(blob.type) ? "mp4" : "jpg";
  return new File([blob], `${nom}.${ext}`, { type: blob.type || "image/jpeg" });
};

async function preparerVideo(fichier) {
  const mov = fichier.type === "video/quicktime" || /\.mov$/i.test(fichier.name);
  const blob = new Blob([fichier], { type: mov ? "video/quicktime" : "video/mp4" });
  const url = URL.createObjectURL(blob);
  try {
    const m = await new Promise((ok, non) => { const v = document.createElement("video"); v.preload = "metadata"; v.onloadedmetadata = () => ok({ w: v.videoWidth || 720, h: v.videoHeight || 1280 }); v.onerror = non; v.src = url; });
    const info = await coupe.analyser(blob);
    const film = await coupe.images(blob, 8);
    return { video: true, mov, blob, url, ...m, info, film, vue: film[0] || "", debut: 0, fin: info.finMax(0), rot: 0 };
  } catch { URL.revokeObjectURL(url); throw new Error("Cette vidéo ne peut pas être lue sur ce téléphone."); }
}

// ---------- Photos reçues / envoyées : cache mémoire + appareil ----------
const promesses = new Map();   // chemin -> Promise<string|null>
const connues = new Map();     // chemin -> url (lecture immédiate, sans attendre)
const blobs = new Map();       // chemin -> Blob

export const urlConnue = (chemin) => connues.get(chemin) || null;

function memoriser(chemin, blob) {
  const prec = connues.get(chemin);
  if (prec) URL.revokeObjectURL(prec);
  const url = URL.createObjectURL(blob);
  connues.set(chemin, url); blobs.set(chemin, blob);
  return url;
}

/** Ma propre photo, juste après la prise : affichée tout de suite, copie gardée sur l'appareil. */
export function retenir(chemin, blob) {
  const url = memoriser(chemin, blob);
  promesses.set(chemin, Promise.resolve(url));
  local.enregistrerPhoto(chemin, blob);
  return url;
}

async function charger(chemin) {
  if (chemin.startsWith("local/")) {   // ajouté avec « + » : n'existe que sur ce téléphone
    const b = await ajouts.lireBlob(chemin);
    return b ? memoriser(chemin, b) : null;
  }
  const locale = await local.lirePhoto(chemin);
  if (locale) return memoriser(chemin, locale);
  const { data, error } = await sb.storage.from(BUCKET).download(chemin);
  if (error || !data) return null;
  local.enregistrerPhoto(chemin, data);
  return memoriser(chemin, data);
}

/** Adresse locale de la photo (téléchargée une seule fois). null si impossible pour l'instant : on réessaiera. */
export function urlPhoto(chemin) {
  if (!promesses.has(chemin)) {
    const p = charger(chemin).catch(() => null);
    promesses.set(chemin, p);
    p.then((u) => { if (!u && promesses.get(chemin) === p) promesses.delete(chemin); });
  }
  return promesses.get(chemin);
}

export async function blobPhoto(chemin) { await urlPhoto(chemin); return blobs.get(chemin) || null; }

// Image d'aperçu d'une vidéo : calculée une fois, gardée sur l'appareil (évite le cadre noir).
const affiches = new Map();
export function affiche(chemin) {
  if (!affiches.has(chemin)) affiches.set(chemin, (async () => {
    const garde = await local.lirePhoto(`${chemin}.affiche`);
    if (garde) return garde.text();
    const video = await blobPhoto(chemin);
    const [image] = video ? await coupe.images(video, 1, 640) : [];
    if (image) local.enregistrerPhoto(`${chemin}.affiche`, new Blob([image]));
    else affiches.delete(chemin);
    return image || null;
  })().catch(() => { affiches.delete(chemin); return null; }));
  return affiches.get(chemin);
}

/** La photo n'existe plus (message supprimé) : on retire la copie de cet appareil. */
export function oublier(chemin) {
  if (!chemin) return;
  const u = connues.get(chemin); if (u) URL.revokeObjectURL(u);
  connues.delete(chemin); blobs.delete(chemin); promesses.delete(chemin);
  local.retirerPhoto(chemin);
  affiches.delete(chemin); local.retirerPhoto(`${chemin}.affiche`);
}

export function toutOublier() {
  for (const u of connues.values()) URL.revokeObjectURL(u);
  connues.clear(); blobs.clear(); promesses.clear(); fermerAlbum();
}

// ---------- Serveur ----------
/** Dépose la photo dans le bucket privé. Renvoie null si OK, sinon l'erreur. « Existe déjà » = un essai précédent avait réussi. */
export async function televerser(chemin, blob) {
  let error = null;
  try {
    ({ error } = await sb.storage.from(BUCKET).upload(chemin, blob, { contentType: /\.(pdf|txt|docx|xlsx|pptx|mp3|m4a|aac|ogg|opus|wav)$/.test(chemin) ? blob.type : /^(image\/(gif|png|webp)|video\/(mp4|quicktime))$/.test(blob.type) ? blob.type : "image/jpeg", upsert: false, cacheControl: "31536000" }));
  } catch (e) { error = e; }
  if (error && /already exists|duplicate|409/i.test(`${error.message} ${error.statusCode}`)) return null;
  return error;
}

export const erreurReseau = (e) => Boolean(e) && (!navigator.onLine || /Failed to fetch|NetworkError|Load failed|fetch|network/i.test(e.message || ""));

export async function supprimerFichier(chemin) {
  oublier(chemin);
  try { await sb.storage.from(BUCKET).remove([chemin]); } catch { /* sans gravité */ }
}

// ---------- Aperçu avant l'envoi ----------
/**
 * Ouvre l'aperçu plein écran. Résout avec la liste [{ blob, w, h, legende }] à envoyer, ou null si annulé.
 */
export function ouvrirApercu(fichiers, { ajout = false } = {}) {   // ajout : Souvenirs (rien n'est envoyé, pas de légende)
  const max = ajout ? 30 : MAX_PHOTOS;
  if (ajout && fichiers.length > max) toast(`${max} éléments au maximum à la fois.`, "info");
  fichiers = [...fichiers].slice(0, max);
  if (!fichiers.length) return Promise.resolve(null);
  return new Promise((fin) => {
    const liste = [];
    let courant = 0, pret = false, ferme = false;

    const image = el("img", { class: "ap-image", alt: "" });
    const chargement = el("div", { class: "ap-chargement" }, el("div", { class: "spinner", "aria-hidden": "true" }), el("p", { text: "Préparation…" }));
    const bande = el("div", { class: "ap-bande", hidden: true });
    const legende = el("textarea", { rows: "1", class: "ap-legende", placeholder: "Légende", maxlength: "1000",
      enterkeyhint: matchMedia("(pointer: coarse)").matches ? "enter" : "send", autocomplete: "off", autocapitalize: "sentences", "aria-label": "Légende de la photo" });
    const btnEnvoyer = el("button", { type: "button", class: "ap-envoyer", "aria-label": "Envoyer", disabled: true }, icone("envoyer", 22, true));
    const btnFermer = el("button", { type: "button", class: "ap-bouton", "aria-label": "Annuler" }, icone("fermer", 26));
    const btnRetirer = el("button", { type: "button", class: "ap-bouton", "aria-label": "Retirer cette photo", hidden: true }, icone("supprimer", 24));
    const btnModifier = el("button", { type: "button", class: "ap-bouton", "aria-label": "Recadrer, tourner" }, icone("modifier", 24));
    const btnRotation = el("button", { type: "button", class: "ap-bouton", "aria-label": "Tourner la vidéo", hidden: true }, icone("tourner", 24));
    const film = el("video", { class: "ap-image ap-video", playsinline: true, preload: "auto", hidden: true });
    const zoneCoupe = el("div", { class: "ap-coupe" });
    const jouer = el("span", { class: "video-jouer", text: "▶", hidden: true });
    const btnTexte = el("button", { type: "button", class: "ap-bouton", "aria-label": "Ajouter un texte" }, icone("texte", 24));
    const titre = el("strong", { class: "ap-titre", text: "" });
    const emojis = creerSelecteur(legende);   // même sélecteur d'emojis que la discussion (sans stickers)
    const scene = el("div", { class: "ap-scene" }, image, film, jouer, zoneCoupe, chargement);
    const pied = el("div", { class: "ap-pied" }, bande, el("div", { class: "ap-saisie" }, el("div", { class: "ap-champ" }, emojis.bouton, legende), btnEnvoyer));
    const racine = el("div", { class: "apercu-photo", role: "dialog", "aria-modal": "true", "aria-label": "Aperçu avant l'envoi" },
      el("div", { class: "ap-barre" }, btnFermer, titre, btnTexte, btnModifier, btnRotation, btnRetirer), scene, pied, emojis.panneau);

    const tourner = () => {
      const p = liste[courant]; if (!p?.video) return;
      const q = p.rot % 180 !== 0;
      film.style.width = q ? `${scene.clientHeight}px` : ""; film.style.height = q ? `${scene.clientWidth}px` : "";
      film.style.inset = q ? "auto" : ""; film.style.transform = `rotate(${p.rot}deg)`;
    };
    const nettoyer = () => { film.pause(); for (const p of liste) URL.revokeObjectURL(p.url); };
    const terminer = (res) => {
      if (ferme) return;
      ferme = true;
      document.removeEventListener("keydown", touche, true);
      window.removeEventListener("hashchange", annuler);
      emojis.fermer();
      racine.remove();
      nettoyer();
      fin(res);
    };
    const annuler = () => terminer(null);
    const envoyer = () => {
      if (!pret || !liste.length) return;
      legende.blur(); film.pause();
      pret = false; btnEnvoyer.disabled = true; chargement.hidden = false;
      (async () => {
        const res = [];
        for (const p of liste) {
          if (!p.video) { res.push({ blob: p.blob, w: p.w, h: p.h, legende: p.legende.trim() }); continue; }
          const blob = await coupe.exporter(p);
          if (blob.size > coupe.MAX_VIDEO) throw new Error("Extrait encore trop lourd : raccourcissez-le.");
          const q = p.rot % 180 !== 0;
          res.push({ blob, w: q ? p.h : p.w, h: q ? p.w : p.h, legende: p.legende.trim(), ext: p.mov ? "mov" : "mp4", secondes: Math.round(p.fin - p.debut) });
        }
        terminer(res);
      })().catch((e) => { toast(e.message || "Découpe impossible.", "erreur"); pret = true; btnEnvoyer.disabled = false; chargement.hidden = true; });
    };
    const touche = (e) => { if (e.key === "Escape") { e.stopPropagation(); annuler(); } };

    function afficher() {
      const p = liste[courant];
      if (!p) return;
      chargement.hidden = true;
      film.pause();
      image.hidden = Boolean(p.video); film.hidden = !p.video;
      btnModifier.hidden = btnTexte.hidden = Boolean(p.video); btnRotation.hidden = !p.video;
      zoneCoupe.replaceChildren();
      if (p.video) {
        film.src = p.url; film.currentTime = p.debut; film.muted = Boolean(p.muet); tourner();
        zoneCoupe.append(coupe.barre(p, (t) => { film.pause(); film.currentTime = t; }, () => { film.muted = Boolean(p.muet); }));
      } else image.src = p.url;
      jouer.hidden = !p.video;
      legende.setAttribute("aria-label", p.video ? "Légende de la vidéo" : "Légende de la photo");
      legende.value = p.legende; requestAnimationFrame(() => grandir(legende));
      titre.textContent = liste.length > 1 ? `${courant + 1} / ${liste.length}` : "";
      btnRetirer.hidden = liste.length < 2;
      bande.hidden = liste.length < 2;
      bande.replaceChildren(...liste.map((q, i) => {
        const b = el("button", { type: "button", class: `ap-mini${i === courant ? " actif" : ""}`, "aria-label": `Photo ${i + 1}`, onclick: () => { courant = i; afficher(); } });
        b.append(el("img", { alt: "", src: q.video ? q.vue : q.url }));
        if (q.video) b.classList.add("est-video");
        return b;
      }));
    }

    legende.addEventListener("input", () => { grandir(legende); if (liste[courant]) liste[courant].legende = legende.value; });
    legende.addEventListener("keydown", (e) => { if (e.key === "Enter" && !e.shiftKey && matchMedia("(pointer: fine)").matches) { e.preventDefault(); envoyer(); } });
    btnEnvoyer.addEventListener("pointerdown", (e) => e.preventDefault());
    btnEnvoyer.addEventListener("click", envoyer);
    btnFermer.addEventListener("click", annuler);
    const modifier = async (mode) => {   // la photo modifiée remplace l'originale
      const p = liste[courant]; if (!p) return;
      emojis.fermer(); legende.blur();
      const r = await editerPhoto(p, mode);
      if (!r || ferme || liste[courant] !== p) return;
      URL.revokeObjectURL(p.url);
      Object.assign(p, { blob: r.blob, w: r.w, h: r.h, url: URL.createObjectURL(r.blob) });
      afficher();
    };
    btnModifier.addEventListener("click", () => modifier("recadrer"));
    btnRotation.addEventListener("click", () => { const p = liste[courant]; if (p?.video) { p.rot = (p.rot + 90) % 360; tourner(); } });
    film.addEventListener("click", (e) => {
      if (!film.paused) { e.stopPropagation(); film.pause(); }
    });
    jouer.addEventListener("click", (e) => {
      e.stopPropagation(); const p = liste[courant];
      if (film.currentTime < p.debut || film.currentTime >= p.fin - 0.1) film.currentTime = p.debut;
      film.play().catch(() => {});
    });
    film.addEventListener("timeupdate", () => { const p = liste[courant]; if (p?.video && !film.paused && film.currentTime >= p.fin) film.currentTime = p.debut; });
    film.addEventListener("play", () => { jouer.hidden = true; });
    film.addEventListener("pause", () => { jouer.hidden = !liste[courant]?.video; });
    btnTexte.addEventListener("click", () => modifier("texte"));
    // Défilement entre les photos choisies (comme la visionneuse) : la voisine suit le doigt. Vers la gauche = suivante.
    const voisine = el("img", { class: "ap-image ap-voisine", alt: "", draggable: "false", hidden: true });
    scene.append(voisine);
    let g = null, bouge = false;
    const placer = (dx, cote, anime) => {
      const p = liste[courant], actif = p?.video ? film : image;
      actif.style.transition = voisine.style.transition = anime ? "transform .18s ease-out" : "none";
      actif.style.transform = `translateX(${dx}px)${p?.video ? ` rotate(${p.rot}deg)` : ""}`;
      voisine.style.transform = `translateX(${dx + cote * scene.clientWidth}px)`;
    };
    scene.addEventListener("touchstart", (e) => { bouge = false; g = e.touches.length === 1 && liste.length > 1 ? { x: e.touches[0].clientX, y: e.touches[0].clientY, dx: 0 } : null; }, { passive: true });
    scene.addEventListener("touchmove", (e) => {
      if (!g) return;
      const dx = e.touches[0].clientX - g.x, dy = e.touches[0].clientY - g.y;
      if (!bouge) {
        if (Math.hypot(dx, dy) < 10) return;
        if (Math.abs(dy) > Math.abs(dx)) { g = null; return; }
        bouge = true; legende.blur();
      }
      if (e.cancelable) e.preventDefault();
      const cote = dx < 0 ? 1 : -1, p = liste[courant + cote];
      g.dx = dx; g.cote = cote; voisine.hidden = !p;
      if (p) voisine.src = p.video ? p.vue : p.url;
      placer(p ? dx : dx * 0.3, cote, false);
    }, { passive: false });
    const lacher = () => {
      const s = g; g = null;
      if (!s || !bouge) return;
      const va = Math.abs(s.dx) > 60 && Boolean(liste[courant + s.cote]);
      placer(va ? -s.cote * scene.clientWidth : 0, s.cote, true);
      setTimeout(() => {
        if (va) { courant += s.cote; afficher(); }
        image.style.transition = image.style.transform = film.style.transition = ""; voisine.hidden = true;
        tourner();
      }, 190);
    };
    scene.addEventListener("touchend", lacher);
    scene.addEventListener("touchcancel", lacher);
    scene.addEventListener("click", (e) => { if (bouge) { bouge = false; e.stopImmediatePropagation(); } }, true);
    epurerAuToucher(scene, racine, () => legende.blur());
    btnRetirer.addEventListener("click", () => {
      const [p] = liste.splice(courant, 1);
      if (p) URL.revokeObjectURL(p.url);
      courant = Math.min(courant, liste.length - 1);
      if (!liste.length) return annuler();
      afficher();
    });
    if (ajout) {
      legende.closest(".ap-champ").hidden = true;
      btnEnvoyer.classList.add("ajout"); btnEnvoyer.textContent = "Ajouter"; btnEnvoyer.setAttribute("aria-label", "Ajouter");
      racine.setAttribute("aria-label", "Aperçu avant l'ajout");
    }
    document.addEventListener("keydown", touche, true);
    window.addEventListener("hashchange", annuler);
    document.body.append(racine);
    couche(annuler, () => !ferme);   // Retour du téléphone

    // Préparation une par une : la première s'affiche tout de suite.
    (async () => {
      for (const f of fichiers) {
        if (ferme) return;
        try {
          const p = f.type.startsWith("video/") || estVideo(f.name) ? await preparerVideo(f) : await preparer(f);
          if (ferme) { URL.revokeObjectURL(p.url); return; }
          liste.push({ ...p, legende: "" });
          afficher();
        } catch (e) { toast(e.message, "erreur"); }
      }
      if (ferme) return;
      if (!liste.length) return annuler();
      pret = true; btnEnvoyer.disabled = false;
      afficher();
    })();
  });
}

// ---------- Visionneuse plein écran ----------
let visionneuseOuverte = null;
export function fermerVisionneuse() { if (visionneuseOuverte) visionneuseOuverte(); }

/** Ouvre une photo de la discussion en grand. onSupprimer (facultatif) : bouton corbeille. */
// toutes les photos d'un bloc (ouvert par la case « +N »).
let fermerBloc = null;
export function fermerAlbum() { fermerBloc?.(); }
export function ouvrirAlbum(liste, auteur = "") {
  fermerAlbum();
  const retour = el("button", { type: "button", class: "ap-bouton", "aria-label": "Fermer" }, icone("retour", 26));
  const corps = el("div", { class: "album-liste" }, ...liste.map((p) => {
    const img = el("img", { alt: "Photo", draggable: "false" });
    if (p.w && p.h) img.style.aspectRatio = `${p.w} / ${p.h}`;
    (p.vignette ? p.vignette() : urlPhoto(p.chemin)).then((u) => { if (u) img.src = u; });
    const b = el("button", { type: "button", "aria-label": "Ouvrir la photo" }, img);
    if (p.video) b.append(el("span", { class: "video-jouer", text: "▶" }));
    b.addEventListener("click", p.ouvrir);
    return b;
  }));
  const racine = el("div", { class: "visionneuse", role: "dialog", "aria-modal": "true", "aria-label": "Photos" },
    el("div", { class: "ap-barre" }, retour, el("div", { class: "vis-titre" }, el("strong", { text: auteur }), el("small", { text: `${liste.length} photos` }))), corps);
  const fermer = () => { window.removeEventListener("hashchange", fermer); racine.remove(); fermerBloc = null; };
  fermerBloc = fermer;
  couche(fermer, () => racine.isConnected);   // V0.16
  retour.addEventListener("click", fermer);
  window.addEventListener("hashchange", fermer);
  document.body.append(racine);
}

// La zone de saisie grandit avec le texte (pour les navigateurs sans « field-sizing »)
function grandir(champ) {
  if (CSS.supports("field-sizing", "content")) return;
  champ.style.height = "auto";
  champ.style.height = `${champ.scrollHeight}px`;
}

// Un toucher sur la photo masque / réaffiche les commandes (barre du haut, saisie du bas).
function epurerAuToucher(zone, racine, auMasquage) {
  zone.addEventListener("click", (e) => {
    if (e.target.closest("button, input, a")) return;
    const masque = racine.classList.toggle("epure");
    if (masque && auMasquage) auMasquage();
  });
}

/**
 * Visionneuse plein écran unique. Chaque appelant fournit la LISTE des photos et celle à ouvrir :
 *   liste : [{ chemin, auteur, quand, legende, onSupprimer?, onRepondre?(texte), onRenvoyer? }] de la plus ancienne à la plus récente ;
 *   index : position de départ.
 *   gaucheSuivante : balayage vers la gauche = photo suivante (sinon : moins récente).
 * (Ancien appel avec un seul « chemin » toujours accepté.) Une action (répondre, renvoyer, supprimer) ferme la visionneuse
 * puis appelle la fonction de la photo affichée.
 */
export async function ouvrirVisionneuse(opts) {
  const stk = await import("./stickers.js");   // chargé à la demande (évite une dépendance circulaire)
  const liste = opts.liste || [{ chemin: opts.chemin, auteur: opts.auteur || "", quand: opts.quand || "", legende: opts.legende || "",
    onSupprimer: opts.onSupprimer || null, onRepondre: opts.onRepondre || null, onRenvoyer: opts.onRenvoyer || null }];
  if (!liste.length) return;
  let i = Math.min(Math.max(opts.index || 0, 0), liste.length - 1);
  // gaucheSuivante : balayage vers la gauche = photo SUIVANTE (bloc envoyé/reçu) ; sinon = photo moins récente (galeries).
  const gaucheSuivante = Boolean(opts.gaucheSuivante);
  const cibleGeste = (dx) => i + ((dx < 0) === gaucheSuivante ? 1 : -1);
  fermerVisionneuse();

  const img = el("img", { class: "vis-image", alt: "Photo", draggable: "false" });
  const lecteur = el("video", { class: "vis-image", controls: true, playsinline: true, hidden: true });
  const image = el("div", { class: "vis-cadre" }, img, lecteur);
  const attente = el("div", { class: "ap-chargement" });
  const auteurTxt = el("strong"), quandTxt = el("small");
  const btnRetour = el("button", { type: "button", class: "ap-bouton", "aria-label": "Fermer" }, icone("retour", 26));
  const btnFavori = el("button", { type: "button", class: "ap-bouton", "aria-label": "Favori" }, icone("favori", 24));
  const btnRenvoyer = el("button", { type: "button", class: "vis-menu-item vis-neutre", role: "menuitem" }, icone("renvoyer", 22), el("span", { text: "Renvoyer" }));
  const btnPartager = el("button", { type: "button", class: "ap-bouton", "aria-label": "Partager" }, icone("partager", 24));
  const btnTelecharger = el("button", { type: "button", class: "ap-bouton", "aria-label": "Télécharger" }, icone("telecharger", 24));
  // Supprimer est dans le menu « trois points » (tout à droite de la barre).
  const btnPlus = el("button", { type: "button", class: "ap-bouton", "aria-label": "Plus d'options", "aria-haspopup": "menu" }, icone("plus", 24, true));
  const btnSupprimer = el("button", { type: "button", class: "vis-menu-item", role: "menuitem" }, icone("supprimer", 22), el("span", { text: "Supprimer" }));
  const btnVoir = el("button", { type: "button", class: "vis-menu-item vis-neutre", role: "menuitem" }, el("span", { text: "Ouvrir dans la discussion" }));
  const btnEnregistrer = el("button", { type: "button", class: "vis-menu-item vis-neutre", role: "menuitem", onclick: () => { menuPlus.hidden = true; ajouterChemins([liste[i].chemin]); } }, el("span", { text: "⤓ Enregistrer dans mes souvenirs" }));
  const menuPlus = el("div", { class: "vis-menu", role: "menu", hidden: true }, btnVoir, btnRenvoyer, btnEnregistrer, btnSupprimer);
  const voileMenu = el("div", { class: "vis-voile" });   // toucher hors du menu le ferme seulement
  const voisine = el("img", { class: "vis-image vis-voisine", alt: "", draggable: "false", hidden: true });   // la photo voisine suit le doigt, collée à la photo affichée
  const scene = el("div", { class: "ap-scene" }, image, voisine, attente);
  const legendeTxt = el("span"), voirPlus = el("button", { type: "button", text: "Voir plus" });
  const legendeEl = el("div", { class: "vis-legende" }, legendeTxt, voirPlus);
  const champ = el("textarea", { rows: "1", class: "ap-legende", placeholder: "Répondre", maxlength: "1000",
    enterkeyhint: matchMedia("(pointer: coarse)").matches ? "enter" : "send", autocomplete: "off", autocapitalize: "sentences", "aria-label": "Répondre à cette photo" });
  const btnEnvoyer = el("button", { type: "button", class: "ap-envoyer", "aria-label": "Envoyer la réponse", disabled: true }, icone("envoyer", 22, true));
  // le même bloc que la discussion : emojis + stickers (réponse par un sticker = onRepondre({ sticker })).
  const emojis = creerSelecteur(champ, { autocollants: stk.creerPanneau({ envoyer: (sticker) => agir("onRepondre", { sticker }) }) });
  const entreeFichier = el("input", { type: "file", accept: ".pdf,.docx,.xlsx,.pptx,.txt", hidden: true });
  entreeFichier.addEventListener("change", () => { const f = entreeFichier.files[0]; if (f) agir("onRepondre", { fichier: f }); });
  const outil = (nom, libelle, faire) => el("button", { type: "button", class: "btn-emoji btn-photo", "aria-label": libelle, onclick: () => { champ.blur(); emojis.fermer(); faire(); } }, icone(nom, 24));
  const btnFichier = outil("joindre", "Joindre un fichier", () => entreeFichier.click());
  const btnPhotos = outil("galerie", "Photos", async () => {
    const { ouvrirSelecteur } = await import("./selecteur-photos.js");
    const fs = await ouvrirSelecteur();
    if (fs?.length) agir("onRepondre", { photos: fs });
  });
  const pied = el("div", { class: "ap-pied vis-reponse" }, el("div", { class: "ap-saisie" }, el("div", { class: "ap-champ" }, emojis.bouton, champ, btnFichier, btnPhotos), btnEnvoyer), entreeFichier);
  const racine = el("div", { class: "visionneuse", role: "dialog", "aria-modal": "true", "aria-label": "Photo" },
    el("div", { class: "ap-barre" }, btnRetour, el("div", { class: "vis-titre" }, auteurTxt, quandTxt), btnPartager, btnTelecharger,
      btnFavori, btnPlus),
    voileMenu, voileMenu, menuPlus, scene, legendeEl, pied, emojis.panneau);

  let fichier = null, jeton = 0, enAnimation = false;
  const attendre = () => attente.replaceChildren(el("div", { class: "spinner", "aria-hidden": "true" }));

  const caler = () => {
    const masque = racine.classList.contains("epure");
    lecteur.controls = !masque;
    lecteur.style.height = `calc(100% - ${masque ? 0 : pied.offsetHeight + legendeEl.offsetHeight}px)`;
  };
  // « Voir plus » ouvre la légende ; toucher le texte la referme
  legendeEl.addEventListener("click", () => {
    if (voirPlus.hidden && !legendeEl.classList.contains("ouverte")) return;
    voirPlus.hidden = legendeEl.classList.toggle("ouverte");
    legendeTxt.scrollTop = 0;
    caler();
  });

  function afficher() {
    const it = liste[i], mien = ++jeton;
    auteurTxt.textContent = it.auteur || "";
    quandTxt.textContent = [it.quand, liste.length > 1 ? `${i + 1} / ${liste.length}` : ""].filter(Boolean).join(" · ");
    legendeTxt.textContent = it.legende || ""; legendeEl.hidden = !it.legende;
    legendeEl.classList.remove("ouverte");
    requestAnimationFrame(() => { voirPlus.hidden = legendeTxt.scrollHeight <= legendeTxt.clientHeight + 1; caler(); });
    btnRenvoyer.hidden = btnFavori.hidden = !it.onRenvoyer;
    btnSupprimer.hidden = !it.onSupprimer;
    btnVoir.hidden = !it.onVoir;
    btnFavori.setAttribute("aria-pressed", String(lireFavoris().has(it.chemin)));
    btnPlus.hidden = !it.onSupprimer && !it.onRenvoyer; menuPlus.hidden = true;
    btnEnregistrer.hidden = it.chemin.startsWith("local/");
    pied.hidden = !it.onRepondre;
    champ.value = ""; btnEnvoyer.disabled = true;
    const vid = estVideo(it.chemin);
    lecteur.pause(); lecteur.removeAttribute("src"); lecteur.removeAttribute("poster"); lecteur.hidden = !vid; img.hidden = vid;
    const poser = (url) => {
      if (mien !== jeton) return;
      if (!url) { attente.hidden = false; attente.replaceChildren(el("p", { text: vid ? "Vidéo indisponible (conservée 7 jours)." : "Photo indisponible pour le moment." })); img.removeAttribute("src"); return; }
      (vid ? lecteur : img).src = url; attente.hidden = true;
      if (vid) affiche(it.chemin).then((a) => { if (a && lecteur.getAttribute("src") === url) lecteur.poster = a; });
    };
    const connue = urlConnue(it.chemin);
    if (connue) poser(connue);
    else { img.removeAttribute("src"); attente.hidden = false; attendre(); Promise.resolve(urlPhoto(it.chemin)).then(poser).catch(() => poser(null)); }
    // Le partage exige un geste direct : le fichier est préparé d'avance. Les photos voisines sont chargées d'avance aussi.
    fichier = null;
    blobPhoto(it.chemin).then((b) => { if (b && mien === jeton) fichier = enFichier(b); }).catch(() => {});
    for (const k of [i - 1, i + 1]) if (liste[k]) Promise.resolve(urlPhoto(liste[k].chemin)).catch(() => {});
  }

  const fermer = () => {
    document.removeEventListener("keydown", touche, true);
    window.removeEventListener("hashchange", fermer);
    emojis.fermer();
    racine.remove();
    if (visionneuseOuverte === fermer) visionneuseOuverte = null;
  };
  const agir = (nom, ...args) => { const f = liste[i][nom]; if (!f) return; fermer(); f(...args); };

  // ---------- Balayage : gauche/droite = autre photo, haut/bas = fermer ----------
  let voisineDe = null, cote = 1;   // cote : +1 = la voisine arrive par la droite, -1 = par la gauche
  const poserVoisine = (cible) => {
    if (voisineDe === cible) return;
    voisineDe = cible;
    if (estVideo(liste[cible].chemin)) { voisine.removeAttribute("src"); return; }
    const u = urlConnue(liste[cible].chemin);
    if (u) { voisine.src = u; return; }
    voisine.removeAttribute("src");
    Promise.resolve(urlPhoto(liste[cible].chemin)).then((url) => { if (url && voisineDe === cible) voisine.src = url; }).catch(() => {});
  };
  const cacherVoisine = () => { voisine.hidden = true; voisine.style.transition = ""; voisine.style.transform = ""; voisineDe = null; };
  const rebond = () => {
    scene.style.transition = image.style.transition = racine.style.transition = "transform .18s ease-out, opacity .18s";
    scene.style.transform = image.style.transform = ""; racine.style.opacity = "";
    if (!voisine.hidden) { voisine.style.transition = "transform .18s ease-out"; voisine.style.transform = `translateX(${cote * scene.clientWidth}px)`; }
    setTimeout(() => { scene.style.transition = image.style.transition = racine.style.transition = ""; cacherVoisine(); }, 200);
  };
  function aller(cible, dir, dx0 = 0) {   // dir : +1 = la photo sort vers la gauche (balayage vers la gauche), -1 = vers la droite ; dx0 : position du doigt
    enAnimation = true;
    const L = scene.clientWidth;
    poserVoisine(cible);
    voisine.hidden = false; voisine.style.transition = image.style.transition = "none";
    voisine.style.transform = `translateX(${dir * L + dx0}px)`; image.style.transform = `translateX(${dx0}px)`;
    void image.offsetWidth;
    voisine.style.transition = image.style.transition = "transform .18s ease-out";
    voisine.style.transform = "translateX(0)"; image.style.transform = `translateX(${-dir * L}px)`;
    setTimeout(() => {
      i = cible; afficher();
      image.style.transition = "none"; image.style.transform = "";
      // la copie glissée reste affichée tant que la nouvelle photo n'est pas décodée : aucune coupure
      const prete = img.getAttribute("src") && !img.hidden ? img.decode().catch(() => {}) : Promise.resolve();
      prete.then(() => { cacherVoisine(); image.style.transition = ""; enAnimation = false; });
    }, 190);
  }
  function sortir(dy) {
    enAnimation = true;
    scene.style.transition = "transform .2s ease-in"; racine.style.transition = "opacity .2s";
    scene.style.transform = `translateY(${dy > 0 ? "100%" : "-100%"})`; racine.style.opacity = "0";
    setTimeout(fermer, 190);
  }
  let g = null, aGlisse = false;
  scene.addEventListener("touchstart", (e) => {
    aGlisse = false;
    if ((e.target === lecteur && e.touches[0].clientY > lecteur.getBoundingClientRect().bottom - 70) || e.touches.length !== 1 || enAnimation || (window.visualViewport && window.visualViewport.scale > 1.01)) { g = null; return; }   // pincement / zoom : on ne touche à rien
    const t = e.touches[0];
    g = { x: t.clientX, y: t.clientY, axe: null, dx: 0, dy: 0, px: t.clientX, py: t.clientY, pt: performance.now(), vx: 0, vy: 0 };
  }, { passive: true });
  scene.addEventListener("touchmove", (e) => {
    if (!g) return;
    if (e.touches.length !== 1) { if (g.axe) rebond(); g = null; return; }
    const t = e.touches[0], maintenant = performance.now();
    g.dx = t.clientX - g.x; g.dy = t.clientY - g.y;
    if (!g.axe) {
      if (Math.hypot(g.dx, g.dy) < 10) return;
      g.axe = Math.abs(g.dy) > Math.abs(g.dx) * 1.5 ? "y" : "x";   // en biais : on change de photo, on ne ferme pas
      aGlisse = true;
      if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    }
    if (e.cancelable) e.preventDefault();
    const dt = Math.max(1, maintenant - g.pt);
    g.vx = (t.clientX - g.px) / dt; g.vy = (t.clientY - g.py) / dt; g.px = t.clientX; g.py = t.clientY; g.pt = maintenant;
    if (g.axe === "x") {
      const cible = cibleGeste(g.dx), bout = !liste[cible];   // plus de photo de ce côté : on résiste
      image.style.transform = `translateX(${g.dx * (bout ? 0.3 : 1)}px)`;
      if (bout) cacherVoisine();
      else {
        cote = g.dx < 0 ? 1 : -1;
        poserVoisine(cible);
        voisine.hidden = false; voisine.style.transition = "none";
        voisine.style.transform = `translateX(${g.dx + cote * scene.clientWidth}px)`;
      }
    } else {
      scene.style.transform = `translateY(${g.dy}px)`;
      racine.style.opacity = String(1 - Math.min(Math.abs(g.dy) / 320, 0.65));
    }
  }, { passive: false });
  const finGeste = () => {
    const s = g; g = null;
    if (!s || !s.axe) return;
    if (s.axe === "x") {
      const sens = s.dx < 0 ? 1 : -1;   // 1 : balayage vers la gauche ; -1 : vers la droite
      const assez = Math.abs(s.dx) > 60 || (Math.abs(s.vx) > 0.5 && Math.sign(s.vx) === -sens);   // distance, ou coup de doigt rapide dans le bon sens
      if (assez && liste[cibleGeste(s.dx)]) return aller(cibleGeste(s.dx), sens, s.dx);
      rebond();
    } else if (Math.abs(s.dy) > 100 || Math.abs(s.vy) > 0.6) sortir(s.dy);
    else rebond();
  };
  scene.addEventListener("touchend", finGeste);
  scene.addEventListener("touchcancel", () => { if (g?.axe) rebond(); g = null; });
  // Un simple toucher masque / réaffiche les commandes (un balayage ne compte pas).
  scene.addEventListener("click", (e) => {
    if (e.target === lecteur && e.clientY > lecteur.getBoundingClientRect().bottom - 70) return;   // barre de lecture
    if (aGlisse) { aGlisse = false; return; }
    if (racine.classList.toggle("epure")) champ.blur();
    caler();
  });

  const touche = (e) => {
    if (e.key === "Escape") { e.stopPropagation(); fermer(); }
    else if (e.key === "ArrowRight" && liste[cibleGeste(1)] && !enAnimation && document.activeElement !== champ) aller(cibleGeste(1), -1);
    else if (e.key === "ArrowLeft" && liste[cibleGeste(-1)] && !enAnimation && document.activeElement !== champ) aller(cibleGeste(-1), 1);
  };
  visionneuseOuverte = fermer;
  couche(fermer, () => racine.isConnected);   // Retour du téléphone
  document.addEventListener("keydown", touche, true);
  window.addEventListener("hashchange", fermer);
  btnRetour.addEventListener("click", fermer);
  btnSupprimer.addEventListener("click", () => agir("onSupprimer"));
  btnVoir.addEventListener("click", () => agir("onVoir"));
  btnPlus.addEventListener("click", () => { menuPlus.hidden = !menuPlus.hidden; });
  for (const n of ["pointerdown", "pointerup"]) voileMenu.addEventListener(n, (e) => e.stopPropagation());
  voileMenu.addEventListener("click", (e) => { e.stopPropagation(); menuPlus.hidden = true; });
  btnFavori.addEventListener("click", () => { const c = liste[i].chemin; basculerFavoris([c]); btnFavori.setAttribute("aria-pressed", String(lireFavoris().has(c))); });
  btnRenvoyer.addEventListener("click", () => agir("onRenvoyer"));
  const envoyerReponse = () => { const texte = champ.value.trim(); if (!texte) return; champ.blur(); agir("onRepondre", texte); };
  champ.addEventListener("input", () => { grandir(champ); btnEnvoyer.disabled = !champ.value.trim(); });
  champ.addEventListener("keydown", (e) => { if (e.key === "Enter" && !e.shiftKey && matchMedia("(pointer: fine)").matches) { e.preventDefault(); envoyerReponse(); } });
  btnEnvoyer.addEventListener("pointerdown", (e) => e.preventDefault());
  btnEnvoyer.addEventListener("click", envoyerReponse);
  const telecharger = () => {
    const a = el("a", { href: URL.createObjectURL(fichier), download: fichier.name });
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
    apresEnregistrement([liste[i].chemin]);
  };
  btnPartager.addEventListener("click", async () => {
    if (!fichier) return toast("Photo en cours de chargement…", "info");
    try {
      if (navigator.canShare?.({ files: [fichier] })) await navigator.share({ files: [fichier] });
      else telecharger();   // pas de partage sur cet appareil : on télécharge
    } catch (e) { if (e.name !== "AbortError") toast("Partage impossible sur cet appareil.", "erreur"); }
  });
  btnTelecharger.addEventListener("click", () => {
    if (!fichier) return toast("Photo en cours de chargement…", "info");
    try { telecharger(); } catch { toast("Téléchargement impossible sur cet appareil.", "erreur"); }
  });
  document.body.append(racine);
  afficher();
}
