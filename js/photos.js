// OnlyUs V0.11 : photos dans la discussion, comme WhatsApp.
// - préparation : la photo est redimensionnée (1600 px) et recompressée en JPEG avant l'envoi ;
// - aperçu plein écran avant l'envoi (légende, plusieurs photos) ;
// - affichage : le bucket « chat-photos » est PRIVÉ ; la photo est téléchargée avec la session, gardée sur l'appareil ;
// - visionneuse plein écran (enregistrer / partager, supprimer).
// Aucune donnée de discussion ici : chat.js décide quoi envoyer, afficher ou supprimer.
import { sb } from "./supabase.js";
import { el, toast } from "./ui.js";
import { couche } from "./navigation.js";
import * as local from "./local-db.js";

export const BUCKET = "chat-photos";
export const LEGENDE_DEFAUT = "📷 Photo";   // texte du message quand la photo n'a pas de légende (aperçu, notification)
export const MAX_PHOTOS = 10;
const COTE_MAX = 1600;
const QUALITE = 0.82;

// ---------- Icônes (trait) ----------
const SVG = "http://www.w3.org/2000/svg";
const TRACES = {
  fermer: "M6 6l12 12M18 6 6 18",
  retour: "M15 5l-7 7 7 7",
  envoyer: "M3.4 20.4 21 12 3.4 3.6l-.01 6.5L15 12 3.39 13.9z",
  supprimer: "M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v6M14 11v6",
  partager: "M12 3v12M7 8l5-5 5 5M5 14v5a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-5",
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

/** La photo n'existe plus (message supprimé) : on retire la copie de cet appareil. */
export function oublier(chemin) {
  if (!chemin) return;
  const u = connues.get(chemin); if (u) URL.revokeObjectURL(u);
  connues.delete(chemin); blobs.delete(chemin); promesses.delete(chemin);
  local.retirerPhoto(chemin);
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
    ({ error } = await sb.storage.from(BUCKET).upload(chemin, blob, { contentType: "image/jpeg", upsert: false, cacheControl: "31536000" }));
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
export function ouvrirApercu(fichiers) {
  fichiers = [...fichiers].slice(0, MAX_PHOTOS);
  if (!fichiers.length) return Promise.resolve(null);
  return new Promise((fin) => {
    const liste = [];
    let courant = 0, pret = false, ferme = false;

    const image = el("img", { class: "ap-image", alt: "" });
    const chargement = el("div", { class: "ap-chargement" }, el("div", { class: "spinner", "aria-hidden": "true" }), el("p", { text: "Préparation…" }));
    const bande = el("div", { class: "ap-bande", hidden: true });
    const legende = el("input", { type: "text", class: "ap-legende", placeholder: "Ajouter une légende…", maxlength: "1000",
      enterkeyhint: "send", autocomplete: "off", autocapitalize: "sentences", "aria-label": "Légende de la photo" });
    const btnEnvoyer = el("button", { type: "button", class: "ap-envoyer", "aria-label": "Envoyer", disabled: true }, icone("envoyer", 22, true));
    const btnFermer = el("button", { type: "button", class: "ap-bouton", "aria-label": "Annuler" }, icone("fermer", 26));
    const btnRetirer = el("button", { type: "button", class: "ap-bouton", "aria-label": "Retirer cette photo", hidden: true }, icone("supprimer", 24));
    const titre = el("strong", { class: "ap-titre", text: "" });
    const scene = el("div", { class: "ap-scene" }, image, chargement);
    const pied = el("div", { class: "ap-pied" }, bande, el("div", { class: "ap-saisie" }, legende, btnEnvoyer));
    const racine = el("div", { class: "apercu-photo", role: "dialog", "aria-modal": "true", "aria-label": "Aperçu avant l'envoi" },
      el("div", { class: "ap-barre" }, btnFermer, titre, btnRetirer), scene, pied);

    const nettoyer = () => { for (const p of liste) URL.revokeObjectURL(p.url); };
    const terminer = (res) => {
      if (ferme) return;
      ferme = true;
      document.removeEventListener("keydown", touche, true);
      window.removeEventListener("hashchange", annuler);
      racine.remove();
      nettoyer();
      fin(res);
    };
    const annuler = () => terminer(null);
    const envoyer = () => {
      if (!pret || !liste.length) return;
      legende.blur();
      terminer(liste.map((p) => ({ blob: p.blob, w: p.w, h: p.h, legende: p.legende.trim() })));
    };
    const touche = (e) => { if (e.key === "Escape") { e.stopPropagation(); annuler(); } };

    function afficher() {
      const p = liste[courant];
      if (!p) return;
      chargement.hidden = true;
      image.src = p.url;
      legende.value = p.legende;
      titre.textContent = liste.length > 1 ? `${courant + 1} / ${liste.length}` : "";
      btnRetirer.hidden = liste.length < 2;
      bande.hidden = liste.length < 2;
      bande.replaceChildren(...liste.map((q, i) => {
        const b = el("button", { type: "button", class: `ap-mini${i === courant ? " actif" : ""}`, "aria-label": `Photo ${i + 1}`, onclick: () => { courant = i; afficher(); } });
        const im = el("img", { alt: "", src: q.url }); b.append(im);
        return b;
      }));
    }

    epurerAuToucher(scene, racine, () => legende.blur());
    legende.addEventListener("input", () => { if (liste[courant]) liste[courant].legende = legende.value; });
    legende.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); envoyer(); } });
    btnEnvoyer.addEventListener("pointerdown", (e) => e.preventDefault());
    btnEnvoyer.addEventListener("click", envoyer);
    btnFermer.addEventListener("click", annuler);
    btnRetirer.addEventListener("click", () => {
      const [p] = liste.splice(courant, 1);
      if (p) URL.revokeObjectURL(p.url);
      courant = Math.min(courant, liste.length - 1);
      if (!liste.length) return annuler();
      afficher();
    });
    document.addEventListener("keydown", touche, true);
    window.addEventListener("hashchange", annuler);
    document.body.append(racine);
    couche(annuler, () => !ferme);   // V0.16 : Retour du téléphone

    // Préparation une par une : la première s'affiche tout de suite.
    (async () => {
      for (const f of fichiers) {
        if (ferme) return;
        try {
          const p = await preparer(f);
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
// V0.13 : toutes les photos d'un bloc (ouvert par la case « +N »).
let fermerBloc = null;
export function fermerAlbum() { fermerBloc?.(); }
export function ouvrirAlbum(liste, auteur = "") {
  fermerAlbum();
  const retour = el("button", { type: "button", class: "ap-bouton", "aria-label": "Fermer" }, icone("retour", 26));
  const corps = el("div", { class: "album-liste" }, ...liste.map((p) => {
    const img = el("img", { alt: "Photo", draggable: "false" });
    if (p.w && p.h) img.style.aspectRatio = `${p.w} / ${p.h}`;
    urlPhoto(p.chemin).then((u) => { if (u) img.src = u; });
    const b = el("button", { type: "button", "aria-label": "Ouvrir la photo" }, img);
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

// Un toucher sur la photo masque / réaffiche les commandes (barre du haut, saisie du bas).
function epurerAuToucher(zone, racine, auMasquage) {
  zone.addEventListener("click", (e) => {
    if (e.target.closest("button, input, a")) return;
    const masque = racine.classList.toggle("epure");
    if (masque && auMasquage) auMasquage();
  });
}

export async function ouvrirVisionneuse({ chemin, auteur = "", quand = "", legende = "", onSupprimer = null, onRepondre = null }) {
  fermerVisionneuse();
  const image = el("img", { class: "vis-image", alt: "Photo" });
  const attente = el("div", { class: "ap-chargement" }, el("div", { class: "spinner", "aria-hidden": "true" }));
  const btnRetour = el("button", { type: "button", class: "ap-bouton", "aria-label": "Fermer" }, icone("retour", 26));
  const btnPartager = el("button", { type: "button", class: "ap-bouton", "aria-label": "Enregistrer ou partager" }, icone("partager", 24));
  const btnSupprimer = onSupprimer ? el("button", { type: "button", class: "ap-bouton", "aria-label": "Supprimer" }, icone("supprimer", 24)) : null;
  const racine = el("div", { class: "visionneuse", role: "dialog", "aria-modal": "true", "aria-label": "Photo" },
    el("div", { class: "ap-barre" }, btnRetour,
      el("div", { class: "vis-titre" }, el("strong", { text: auteur }), el("small", { text: quand })),
      btnPartager, btnSupprimer),
    el("div", { class: "ap-scene" }, image, attente),
    legende ? el("p", { class: "vis-legende", text: legende }) : null);
  epurerAuToucher(racine.querySelector(".ap-scene"), racine, () => champReponse?.blur());

  // Saisie pour répondre à la photo (V0.16.6)
  let champReponse = null;
  if (onRepondre) {
    champReponse = el("input", { type: "text", class: "ap-legende", placeholder: "Répondre à cette photo…", maxlength: "1000",
      enterkeyhint: "send", autocomplete: "off", autocapitalize: "sentences", "aria-label": "Répondre à cette photo" });
    const bouton = el("button", { type: "button", class: "ap-envoyer", "aria-label": "Envoyer la réponse", disabled: true }, icone("envoyer", 22, true));
    const envoyerReponse = () => {
      const texte = champReponse.value.trim();
      if (!texte) return;
      champReponse.blur();
      fermer();
      onRepondre(texte);
    };
    champReponse.addEventListener("input", () => { bouton.disabled = !champReponse.value.trim(); });
    champReponse.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); envoyerReponse(); } });
    bouton.addEventListener("pointerdown", (e) => e.preventDefault());
    bouton.addEventListener("click", envoyerReponse);
    racine.append(el("div", { class: "ap-pied vis-reponse" }, el("div", { class: "ap-saisie" }, champReponse, bouton)));
  }

  const fermer = () => {
    document.removeEventListener("keydown", touche, true);
    window.removeEventListener("hashchange", fermer);
    racine.remove();
    if (visionneuseOuverte === fermer) visionneuseOuverte = null;
  };
  const touche = (e) => { if (e.key === "Escape") { e.stopPropagation(); fermer(); } };
  visionneuseOuverte = fermer;
  couche(fermer, () => racine.isConnected);   // V0.16
  document.addEventListener("keydown", touche, true);
  window.addEventListener("hashchange", fermer);
  btnRetour.addEventListener("click", fermer);
  if (btnSupprimer) btnSupprimer.addEventListener("click", () => { fermer(); onSupprimer(); });
  document.body.append(racine);

  const connue = urlConnue(chemin);
  const url = connue || await urlPhoto(chemin);
  if (!racine.isConnected) return;
  if (!url) { attente.replaceChildren(el("p", { text: "Photo indisponible pour le moment." })); return; }
  image.src = url;
  attente.hidden = true;

  // Le partage exige un geste direct : le fichier est donc préparé d'avance.
  let fichier = null;
  blobPhoto(chemin).then((b) => { if (b) fichier = new File([b], `onlyus-${Date.now()}.jpg`, { type: "image/jpeg" }); });
  btnPartager.addEventListener("click", async () => {
    if (!fichier) return toast("Photo en cours de chargement…", "info");
    try {
      if (navigator.canShare?.({ files: [fichier] })) await navigator.share({ files: [fichier] });   // iPhone : « Enregistrer l'image »
      else {
        const a = el("a", { href: URL.createObjectURL(fichier), download: fichier.name });
        document.body.append(a); a.click(); a.remove();
        setTimeout(() => URL.revokeObjectURL(a.href), 60000);
      }
    } catch (e) { if (e.name !== "AbortError") toast("Enregistrement impossible sur cet appareil.", "erreur"); }
  });
}
