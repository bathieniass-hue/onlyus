// Discussion : affichage des messages et des photos.
import { lireFavoris } from "../outils/ui.js";
import * as fichiers from "./fichiers.js";
import * as stickers from "./stickers.js";
import { state } from "../outils/state.js";
import { el, toast, heure, jour, avecEmojis } from "../outils/ui.js";
import * as menu from "./message-menu.js";
import * as photos from "./photos.js";
import * as video from "./video.js";
import { ui, msgs, ms, parentsExt, actions, epingles, masques, imgs, partage, choisis, triees } from "./chat-partage.js";
import { majEntete } from "./chat.js";
import { envoyer, envoyerSticker, envoyerPhotos, transmettre } from "./chat-envoi.js";
import { verifierLecture } from "./chat-statuts.js";
import { allerAuMessage, selectionner, supprimerSelection, quitterSelection, majSelection, majBandeauEpingles, majApercuReponse, resoudreInconnus } from "./chat-actions.js";
import { vignettes, vignette } from "./chat-galeries.js";

// Seuls les messages qui viennent d'arriver s'animent ; un réaffichage reprend l'animation où elle en était.
const apparus = new Map(); // id -> heure de première apparition
function animerNouveaux() {
  const premier = !apparus.size, maintenant = Date.now();
  for (const li of ui.liste.querySelectorAll("li.msg[data-id]")) {
    const id = li.dataset.id, m = msgs.get(id);
    if (!apparus.has(id)) apparus.set(id, !premier && m && maintenant - ms(m) < 60_000 ? maintenant : 0);
    const age = maintenant - apparus.get(id);
    if (age < 900) { li.classList.add("neuf"); li.style.setProperty("--age", `-${age}ms`); }
  }
}

const SVG = "http://www.w3.org/2000/svg";
// Une coche grise = Envoyé ; deux coches grises = Distribué (V0.5) ; deux coches bleues = Lu.
// Jamais la couleur seule : le nombre de coches et le libellé accessible changent aussi.
const LIBELLES = { envoye: "Envoyé", distribue: "Distribué", lu: "Lu" };
function cochesEnvoi(etat) {
  const deux = etat !== "envoye";
  const svg = document.createElementNS(SVG, "svg");
  svg.setAttribute("viewBox", deux ? "0.8 1.5 13.2 8" : "0.8 1.5 9.4 8");
  svg.setAttribute("class", "coches " + etat);
  svg.setAttribute("role", "img");
  svg.setAttribute("aria-label", LIBELLES[etat]);
  const trace = (d) => { const p = document.createElementNS(SVG, "path"); p.setAttribute("d", d); svg.append(p); };
  // Gabarit proche de la référence : traits épais, bouts ronds ; la 2e coche a un bras gauche COURT pour ne pas toucher la 1re.
  trace("M1.55 6.55 3.65 8.6 9.3 2.25");
  if (deux) trace("M7 7.85 7.85 8.65 13.25 2.25");
  return svg;
}

// Envoi en cours : petite horloge dans un carré arrondi (sur la même ligne que l'heure).
function iconeHorloge() {
  const svg = document.createElementNS(SVG, "svg");
  svg.setAttribute("viewBox", "0 0 14 14");
  svg.setAttribute("class", "horloge");
  svg.setAttribute("role", "img");
  svg.setAttribute("aria-label", "Envoi en cours");
  const rect = document.createElementNS(SVG, "rect");
  for (const [k, v] of Object.entries({ x: 1, y: 1, width: 12, height: 12, rx: 3.6 })) rect.setAttribute(k, v);
  const aig = document.createElementNS(SVG, "path");
  aig.setAttribute("d", "M7 4.1v3.1l2.1 1.2");
  svg.append(rect, aig);
  return svg;
}

const auteurDe = (idSender) => (idSender === state.me.id ? "Vous" : (state.partner ? state.partner.display_name : "…"));
const extrait = (t, n = 140) => { const x = String(t || "").replace(/\s+/g, " ").trim(); return x.length > n ? x.slice(0, n - 1) + "…" : x; };
const trouver = (id) => msgs.get(id) || parentsExt.get(id) || null;

// Épingle effective : l'action en attente (ma dernière intention) l'emporte sur l'état connu du serveur.
function estEpingle(id) {
  const a = actions.get("pin:" + id);
  if (a) return a.valeur;
  const e = epingles.get(id);
  return Boolean(e && e.pinned);
}

// aperçu d'un message cité / épinglé / en cours de réponse. Photo : icône dessinée + légende (ou « Photo ») + miniature ;
// sticker : icône + « Sticker » + miniature (dans une réponse : la petite image seule, sous le nom).
function apercuDe(m) {
  const d = m.media && fichiers.documentDe(m.media.path);
  if (d) return { icone: d.audio ? "musique" : "fichier", texte: d.nom, document: true };
  if (m.media && stickerDe(m)) return { icone: "sticker", texte: stickerDe(m) === "gif" ? "GIF" : "Sticker" };
  if (m.media && videoDe(m)) return { icone: "photo", texte: legendeDe(m) || "Vidéo" };
  if (m.media) return { icone: "photo", texte: legendeDe(m) || "Photo" };
  return { icone: null, texte: m.body };
}
function miniature(m, classe = "miniature") {
  if (fichiers.documentDe(cheminDe(m))) return el("span", { class: classe, text: "📄" });
  const img = el("img", { class: stickerDe(m) ? `${classe} contenir` : classe, alt: "", draggable: "false", decoding: "async" });
  if (stickerDe(m)) {
    const connue = photos.urlConnue(m.media.path);
    if (connue) img.src = connue; else photos.urlPhoto(m.media.path).then((u) => { if (u) img.src = u; });
  } else {   // photo : petite copie (320 px), la photo entière serait décodée pour une case de 46 px
    const v = vignettes.get(m.media.path);
    if (v) img.src = v; else vignette(m.media.path).then((u) => { if (u) img.src = u; });
  }
  return img;
}
const ligneApercu = (a, n) => el("span", { class: `ligne-apercu${a.icone ? "" : " plein"}` }, a.icone ? menu.icone(a.icone, 15) : null, el("span", { class: "lib", text: extrait(a.texte, n) }));

// Aperçu du message d'origine, dans la bulle d'une réponse.
function elementCitation(m) {
  const p = trouver(m.reply_to);
  const ok = p && !p.supprime && !masques.has(p.id);
  const indispo = Boolean(p) && !ok;
  const titre = !p ? "Message d'origine" : indispo ? "" : auteurDe(p.sender_id);
  const a = !p ? { texte: "…" } : indispo ? { texte: "Message supprimé" } : apercuDe(p);
  const avecMedia = ok && p.media;
  const b = el("button", { type: "button", class: `citation${indispo ? " indispo" : ""}`, "data-parent": m.reply_to,
    "aria-label": indispo ? "Message d'origine supprimé" : `Aller au message d'origine de ${titre}` },
    el("span", { class: "citation-corps" }, titre ? el("strong", { text: titre }) : null,
      ligneApercu(a, 120)),
    avecMedia && !a.document ? miniature(p) : null);
  b.addEventListener("click", (e) => { e.stopPropagation(); allerAuMessage(m.reply_to); });
  return b;
}

// message supprimé pour tout le monde -> la trace reste dans la conversation (texte jamais conservé).
// Il ne peut plus être supprimé que « pour moi » (masqué sur ce téléphone), comme dans WhatsApp.
function elementSupprime(m) {
  const moi = m.sender_id === state.me.id;
  return el("li", { class: `msg ${moi ? "moi" : "autre"} supprime`, "data-id": m.id },
    el("div", { class: "bulle" }, el("p", { class: "texte-supprime", text: "Message supprimé" }), el("small", {}, heure(m.created_at))));
}

// Cadre gris animé tant que l'image n'est pas affichée ; en cas d'échec il reste, avec « Télécharger » au centre.
function chargerImage(cadre, img, chemin) {
  if (img.getAttribute("src") && img.complete && img.naturalWidth) return;
  const rate = () => {
    cadre.classList.add("img-ratee");
    if (cadre.querySelector(".img-telecharger")) return;
    cadre.append(el("button", { type: "button", class: "img-telecharger", text: "Télécharger", onclick: (e) => { e.stopPropagation(); essayer(); } }));
  };
  function essayer() {
    cadre.classList.remove("img-ratee");
    cadre.querySelector(".img-telecharger")?.remove();
    photos.urlPhoto(chemin).then((u) => { if (!u) return rate(); if (img.getAttribute("src") !== u) img.src = u; }, rate);
  }
  cadre.classList.add("img-attente");
  img.onload = () => { cadre.classList.remove("img-attente", "img-ratee"); cadre.querySelector(".img-telecharger")?.remove(); };
  img.onerror = () => { img.removeAttribute("src"); rate(); };
  const connue = photos.urlConnue(chemin);
  if (connue) img.src = connue; else essayer();
}

// photo dans la bulle (cadre à la bonne proportion, chargée à la demande, ouvre la visionneuse au toucher).
function elementPhoto(m) {
  const { path, w, h } = m.media;
  const cadre = el("div", { class: "photo-cadre", role: "button", tabindex: "0", "aria-label": "Ouvrir la photo" });
  cadre.style.aspectRatio = String(w && h ? Math.min(1.6, Math.max(0.7, w / h)) : 1);
  let img = imgs.get(m.id);
  if (!img) { img = el("img", { alt: "Photo", draggable: "false", decoding: "async" }); imgs.set(m.id, img); }
  cadre.append(img);
  chargerImage(cadre, img, path);
  if (m.statut === "envoi") cadre.append(el("div", { class: "photo-etat" }, el("div", { class: "spinner", "aria-hidden": "true" })));
  else if (m.statut === "echec") cadre.append(el("div", { class: "photo-etat echec" }, el("span", { text: "↻ Réessayer" })));
  else {
    const ouvrir = () => {
      if (cadre.classList.contains("img-attente") || Date.now() - partage.derniereOuverture < 700) return;
      ouvrirPhoto(m);
    };
    cadre.addEventListener("click", ouvrir);
    cadre.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); ouvrir(); } });
  }
  return cadre;
}
const stickerDe = (m) => (!m.supprime && m.media && stickers.formeDe(m.media.path)) || null;
const videoDe = (m) => (!m.supprime && m.media && video.videoDe(m.media.path)) || null;
const legendeDe = (m) => (m.media && !fichiers.documentDe(m.media.path) && !stickerDe(m) && m.body !== photos.LEGENDE_DEFAUT && !(videoDe(m) && m.body === "Vidéo") ? m.body : "");

// un sticker est « libre » (pas de bulle) et ne s'ouvre jamais en plein écran.
function elementSticker(m) {
  const img = el("img", { alt: "Sticker", draggable: "false" });
  const cadre = el("div", { class: `sticker-img stk-${stickerDe(m)}${stickers.contourDe(m.media.path) ? " stk-contour" : ""}` }, img);
  const gif = stickerDe(m) === "gif";
  chargerImage(cadre, img, m.media.path);
  if (gif && m.media.w && m.media.h) img.style.aspectRatio = `${m.media.w} / ${m.media.h}`;
  if (!gif && m.media.w && m.media.h) {   // boîte maximale carrée ; l'autre côté suit les proportions
    const k = 150 / Math.max(m.media.w, m.media.h);
    cadre.style.width = `${Math.round(m.media.w * k)}px`; cadre.style.height = `${Math.round(m.media.h * k)}px`;
  }
  cadre.addEventListener("click", async () => {
    if (choisis.size || m.statut === "echec" || Date.now() - partage.derniereOuverture < 700) return;
    const blob = await photos.blobPhoto(m.media.path);
    if (gif) {   // toucher un GIF = le garder dans « Mes GIF »
      if (blob && await stickers.garderGif(blob)) toast("GIF gardé dans « Mes GIF »", "info");
      return;
    }
    if (blob) stickers.ouvrirFiche({ blob, forme: stickerDe(m), contour: stickers.contourDe(m.media.path) }); else toast("Sticker pas encore disponible sur cet appareil", "erreur");
  });
  return cadre;
}


// ---------- V0.13 : blocs de photos ----------
const albumDe = (m) => (!m.supprime && m.media && /_a([0-9a-f]{8})(?:_v\d+)?\.(?:jpg|mp4|mov)$/.exec(m.media.path)?.[1]) || null;
const idsDe = (li) => (li.dataset.ids || li.dataset.id).split(" ");

// 2 : deux moitiés ; 3 : une moitié + l'autre coupée en deux ; 4 : quatre cases ; 5 et plus : la 4e (en bas à droite) bleutée avec « +N ».
function elementAlbum(groupe) {
  const n = groupe.length;
  const grille = el("div", { class: `album album-${Math.min(n, 4)}` });
  groupe.slice(0, 4).forEach((m, i) => {
    const c = elementDe(m);
    if (n >= 5 && i === 3) {
      const plus = el("div", { class: "album-plus", role: "button", tabindex: "0", "aria-label": `Voir les ${n} photos`, text: `+${n - 3}` });
      const ouvrir = (e) => { e.stopPropagation(); ouvrirBloc(groupe); };
      plus.addEventListener("click", ouvrir);
      plus.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); ouvrir(e); } });
      c.append(plus);
    }
    grille.append(c);
  });
  return grille;
}

const elementDe = (m) => (videoDe(m) ? video.element(m, () => choisis.size > 0 || Date.now() - partage.derniereOuverture < 700, () => ouvrirPhoto(m)) : elementPhoto(m));

function ouvrirBloc(groupe) {
  if (Date.now() - partage.derniereOuverture < 700) return;
  photos.ouvrirAlbum(groupe.map((m) => ({ video: !!videoDe(m), chemin: m.media.path, w: m.media.w, h: m.media.h, vignette: () => vignette(m.media.path), ouvrir: () => ouvrirPhoto(m) })), auteurDe(groupe[0].sender_id));
}

// UNE seule visionneuse (photos.js) pour toutes les entrées : discussion, bloc « +N », galerie « Photos » du haut,
// écran « Photos » du champ de saisie. Elle reçoit toutes les photos de la discussion (de la plus ancienne à la plus récente)
// et la photo à ouvrir : balayage gauche/droite = autre photo, haut/bas = fermer.
// avant : fonction à appeler d'abord quand on répond, renvoie ou supprime (ferme la galerie ou l'écran « Photos » ouvert dessous).
function messagesPhotos() {
  return [...msgs.values()]
    .filter((m) => m.statut === "ok" && !m.supprime && !masques.has(m.id) && ((m.media && m.media.path) || m.media_path) && !fichiers.documentDe(cheminDe(m)) && !stickers.formeDe(m.media?.path || m.media_path))
    .sort((a, b) => new Date(a.created_at) - new Date(b.created_at));
}
const cheminDe = (m) => (m.media && m.media.path) || m.media_path;

function descripteurPhoto(m, avant) {
  const chemin = cheminDe(m);
  return {
    chemin, auteur: auteurDe(m.sender_id), quand: `${jour(m.created_at)} · ${heure(m.created_at)}`, legende: legendeDe(m),
    onSupprimer: async () => { avant?.(); photos.fermerAlbum(); selectionner(m.id); await supprimerSelection(); quitterSelection(); },
    // réponse directe depuis la photo, sans ouvrir le clavier de la discussion
    onRepondre: (r) => { avant?.(); photos.fermerAlbum(); partage.reponseA = m.id; if (typeof r === "string") envoyer(r);
      else if (r.sticker) envoyerSticker(r.sticker);
      else if (r.photos) envoyerPhotos(r.photos).then((ok) => { if (ok === false) partage.reponseA = null; });
      else { partage.reponseA = null; ui.pieces.choisirFichier(r.fichier); }   // un fichier est un transfert : pas de citation possible
    },
    // renvoyer : la photo repart comme un nouveau message, avec l'aperçu (légende possible)
    onRenvoyer: async () => {
      avant?.(); photos.fermerAlbum();
      const blob = await photos.blobPhoto(chemin);
      if (!blob) return toast("Photo indisponible pour le moment.", "info");
      envoyerPhotos([photos.enFichier(blob)]);
    },
  };
}

// toutesLesPhotos = false (photo touchée dans la discussion) : le défilement ne couvre que les photos reçues ou envoyées
// ensemble (le bloc de la photo ; une photo seule ne défile pas). true (galerie « Photos », écran « Photos ») : toute la discussion.
function ouvrirPhoto(m, avant = null, toutesLesPhotos = false, voir = null, adapter = (d) => d) {
  const bloc = albumDe(m);
  const toutes = Array.isArray(toutesLesPhotos) ? [...toutesLesPhotos] : toutesLesPhotos ? messagesPhotos() : bloc ? messagesPhotos().filter((x) => albumDe(x) === bloc) : [m];
  let index = toutes.findIndex((x) => x.id === m.id);
  if (index < 0) { toutes.push(m); index = toutes.length - 1; }
  photos.ouvrirVisionneuse({ liste: toutes.map((x) => adapter({ ...descripteurPhoto(x, avant), onVoir: voir && (() => { photos.fermerAlbum(); voir(x.id); }) }, x)), index, gaucheSuivante: !toutesLesPhotos });
}

function messageDePhoto(chemin) {
  return [...msgs.values()].find((m) => m.statut === "ok" && !m.supprime && (m.media?.path || m.media_path) === chemin) || null;
}

export function elementMessage(premier, groupe = [premier]) {
  if (premier.supprime) return elementSupprime(premier);
  const bloc = groupe.length > 1;
  const dernier = groupe[groupe.length - 1];
  // État du bloc : le moins avancé de ses photos.
  const m = bloc ? { ...dernier,
    statut: ["echec", "envoi"].find((s) => groupe.some((x) => x.statut === s)) || "ok",
    lu: groupe.every((x) => x.lu), distribue: groupe.every((x) => x.lu || x.distribue),
    reply_to: groupe.find((x) => x.reply_to)?.reply_to || null } : premier;
  const moi = m.sender_id === state.me.id;
  let info = heure(m.created_at);
  if (m.statut === "echec") info += " · Échec, toucher pour réessayer";
  const etat = m.lu ? "lu" : m.distribue ? "distribue" : "envoye";
  const coches = moi && m.statut === "ok" ? [cochesEnvoi(etat)] : moi && m.statut === "envoi" ? [iconeHorloge()] : [];
  const epingle = groupe.some((x) => estEpingle(x.id));
  const marque = epingle ? [menu.icone("epingler", 12)] : [];
  if (epingle) marque[0].classList.add("marque-epingle");
  const legende = groupe.map(legendeDe).find(Boolean) || "";
  const pied = el("small", {}, ...marque, info, ...coches);
  const favoris = lireFavoris();
  if (groupe.some((x) => favoris.has(x.media && !fichiers.documentDe(x.media.path) ? x.media.path : x.id))) pied.classList.add("heure-favori");
  // L'heure et les coches sont toujours sur leur propre ligne, sous le message.
  const sticker = !bloc && stickerDe(m);
  const doc = m.media && fichiers.documentDe(m.media.path);
  const contenu = doc ? [fichiers.bloc(m, () => choisis.size > 0), pied] : sticker ? [elementSticker(m), pied] : m.media
    ? [bloc ? elementAlbum(groupe) : elementDe(m), legende ? el("div", { class: "pied-photo" }, el("p", { class: "legende" }, ...avecEmojis(legende)), pied) : pied]
    : [el("p", {}, ...avecEmojis(m.body)), pied];
  const li = el("li", { class: `msg ${moi ? "moi" : "autre"} ${m.statut === "ok" ? "" : m.statut}${epingle ? " epingle" : ""}`, "data-id": m.id, "data-ids": groupe.map((x) => x.id).join(" ") },
    el("div", { class: sticker ? `bulle sticker${m.reply_to ? "" : " libre"}` : `bulle${m.media && !doc ? " photo" : ""}${m.media && !doc && !legende ? " sans-legende" : ""}` }, m.reply_to ? elementCitation(m) : null, ...contenu));
  if (m.statut === "echec") {
    li.setAttribute("role", "button");
    li.tabIndex = 0;
    li.addEventListener("click", () => { if (Date.now() - partage.derniereOuverture > 700) groupe.filter((x) => x.statut === "echec").forEach((x) => transmettre(x.id)); });
  }
  return li;
}

function rendre({ versBas = false, conserverPosition = false } = {}) {
  if (!ui.liste) return;
  const fil = ui.fil;
  const proche = fil.scrollHeight - fil.scrollTop - fil.clientHeight < 80;
  const ancienneHauteur = fil.scrollHeight;
  const ancienTop = fil.scrollTop;

  const liste = triees();
  const frag = document.createDocumentFragment();
  let jourPrec = "";
  const blocs = new Map();
  for (const m of liste) {
    const a = !masques.has(m.id) && albumDe(m);
    if (a) { const cle = m.sender_id + a; if (!blocs.has(cle)) blocs.set(cle, []); blocs.get(cle).push(m); }
  }
  for (const m of liste) {
    if (masques.has(m.id)) continue;   // « supprimé pour moi » : n'apparaît plus sur ce téléphone. Un message supprimé pour tous reste affiché (« Message supprimé »).
    const groupe = albumDe(m) ? blocs.get(m.sender_id + albumDe(m)) : [m];
    if (groupe[0] !== m) continue;   // déjà affichée dans son bloc
    const j = jour(m.created_at);
    if (j !== jourPrec) { frag.append(el("li", { class: "jour", text: j })); jourPrec = j; }
    frag.append(elementMessage(m, groupe));
  }
  ui.liste.replaceChildren(frag);
  animerNouveaux();
  ui.vide.hidden = liste.length > 0;
  ui.plus.hidden = !partage.plusAnciens || liste.length === 0;
  majEntete();
  majSelection();
  majBandeauEpingles();
  majApercuReponse();
  resoudreInconnus();

  if (conserverPosition) fil.scrollTop = ancienTop + (fil.scrollHeight - ancienneHauteur);
  else if (versBas || proche) fil.scrollTop = fil.scrollHeight;
  verifierLecture();
}

export { rendre, messageDePhoto, ouvrirPhoto, idsDe, albumDe, stickerDe, videoDe, estEpingle, legendeDe, trouver, auteurDe, apercuDe, miniature, ligneApercu, extrait, messagesPhotos, cheminDe };
