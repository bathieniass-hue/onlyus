// Discussion : envoi des textes, photos et stickers.
import * as fichiers from "./fichiers.js";
import * as stickers from "./stickers.js";
import { sb } from "../outils/supabase.js";
import { state } from "../outils/state.js";
import { toast, traduireErreur, signalerReseau, reseauRetabli } from "../outils/ui.js";
import * as local from "../outils/local-db.js";
import * as photos from "./photos.js";
import { msgs, notifier, partage, masques, envoisEnVol } from "./chat-partage.js";
import { aSauvegarder } from "./chat-donnees.js";
import { rendre, albumDe, stickerDe, videoDe } from "./chat-bulles.js";

async function envoyerSticker({ blob, forme, contour }) {
  if (!state.me) return;
  const gif = forme === "gif";
  let w = 384, h = 384;
  {   // dimensions réelles : la place est réservée avant le chargement
    const image = await createImageBitmap(blob).catch(() => null);
    if (image) { w = image.width; h = image.height; image.close(); }
  }
  const m = msgs.get(await preparerPhoto({ blob, w, h }, true, null, gif ? "" : stickers.suffixe(forme, contour), gif ? "gif" : blob.type === "image/gif" ? "gif" : blob.type === "image/webp" ? "webp" : blob.type === "image/png" ? "png" : "jpg"));
  m.body = gif ? stickers.CORPS_GIF : stickers.CORPS_STICKER;
  await local.mettreEnAttente(m);
  rendre({ versBas: true });
  notifier();
  await transmettre(m.id);
}

// ---------- Envoi ----------
// photos. Aperçu plein écran (légende, plusieurs photos) puis chaque photo devient un message de la discussion.
async function envoyerPhotos(fichiers) {
  if (!state.me) return;
  const liste = await photos.ouvrirApercu(fichiers);
  if (!liste || !liste.length) return false;
  // plusieurs photos avec une seule légende (ou aucune) = un seul bloc. Deux légendes ou plus = messages séparés.
  const album = liste.length > 1 && liste.filter((p) => p.legende).length <= 1 ? crypto.randomUUID().slice(0, 8) : null;
  const ids = [];
  for (const [i, p] of liste.entries()) ids.push(await preparerPhoto(p, i === 0, album, p.secondes === undefined ? "" : `_v${p.secondes}`, p.ext));
  rendre({ versBas: true });
  notifier();
  for (const id of ids) await transmettre(id);
}

async function preparerPhoto({ blob, w, h, legende }, premiere, album, sticker = "", ext = "jpg") {
  const id = crypto.randomUUID();
  const chemin = `${state.me.id}/${id}${album ? `_a${album}` : ""}${sticker}.${ext}`;   // « _a… » : identifiant du bloc (aucune colonne ajoutée)   // dossier = mon identifiant : seul moi peux y déposer (politique du serveur)
  const origine = premiere && partage.reponseA ? msgs.get(partage.reponseA) : null;
  const reply_to = origine && origine.statut === "ok" && !origine.supprime && !masques.has(origine.id) ? origine.id : null;
  if (premiere) partage.reponseA = null;
  photos.retenir(chemin, blob);
  msgs.set(id, { id, sender_id: state.me.id, body: legende || (sticker.startsWith("_v") ? "Vidéo" : photos.LEGENDE_DEFAUT), created_at: new Date().toISOString(), statut: "envoi",
    reply_to, media: { path: chemin, w, h }, fichier: blob });   // fichier : gardé tant que l'envoi n'est pas confirmé
  local.mettreEnAttente(msgs.get(id));
  return id;
}

// Tous les fichiers choisis s'affichent d'abord « en attente », puis partent un par un, le premier en premier.
const enFile = new Set();
async function envoyerFichiers(liste) {
  if (!state.me) return;
  const origine = partage.reponseA ? msgs.get(partage.reponseA) : null;
  let reply_to = origine && origine.statut === "ok" && !origine.supprime && !masques.has(origine.id) ? origine.id : null;
  const ids = [], sauvegardes = [], debut = Date.now();
  for (const f of liste) {
    const non = fichiers.refus(f);
    if (non) { toast(non, "erreur"); continue; }
    const ext = fichiers.extensionDe(f.name);
    const id = crypto.randomUUID(), chemin = fichiers.cheminFichier(state.me.id, id, f);
    const blob = new Blob([f], { type: fichiers.TYPES[ext] });
    photos.retenir(chemin, blob);
    msgs.set(id, { id, sender_id: state.me.id, body: f.name.slice(0, 200), created_at: new Date(debut + ids.length).toISOString(), statut: "envoi", reply_to, media: { path: chemin, w: null, h: null }, fichier: blob });
    reply_to = null;   // la réponse ne s'attache qu'au premier
    ids.push(id); enFile.add(id);
    sauvegardes.push(local.mettreEnAttente(msgs.get(id)));
  }
  if (!ids.length) return;
  partage.reponseA = null;
  rendre({ versBas: true });
  notifier();
  try {
    await Promise.all(sauvegardes);
    for (const id of ids) { await transmettre(id); enFile.delete(id); }
  } finally { for (const id of ids) enFile.delete(id); }
}
export { envoyerFichiers };

async function envoyer(texte) {
  const body = texte.trim();
  if (!body) return;
  if (body.length > 4000) return toast("Message trop long (4000 caractères maximum).", "erreur");
  const id = crypto.randomUUID(); // id fixé par le client : pas de doublon avec l'écho temps réel
  const origine = partage.reponseA ? msgs.get(partage.reponseA) : null;
  const reply_to = origine && origine.statut === "ok" && !origine.supprime && !masques.has(origine.id) ? origine.id : null;
  partage.reponseA = null;
  msgs.set(id, { id, sender_id: state.me.id, body, created_at: new Date().toISOString(), statut: "envoi", reply_to });
  const sauvegarde = local.mettreEnAttente(msgs.get(id));   // survit à une fermeture avant l'envoi
  rendre({ versBas: true });   // la bulle s'affiche sans attendre l'écriture sur l'appareil
  notifier();
  await sauvegarde;
  await transmettre(id);
}

// Erreur de RÉSEAU (pas de réponse du serveur) : le message reste en attente et repart seul au retour du réseau.
function estReseau(e) {
  return Boolean(e) && (!e.code || /Failed to fetch|NetworkError|Load failed|fetch/i.test(e.message || ""));
}

// L'identifiant est fixé par le client : renvoyer un message déjà enregistré ne crée jamais de doublon (23505).
async function transmettre(id) {
  const m = msgs.get(id);
  if (!m || envoisEnVol.has(id)) return;
  envoisEnVol.add(id);
  if (!navigator.onLine) signalerReseau(false);
  if (m.statut === "echec") { m.statut = "envoi"; rendre(); }
  let error = null, reseau = false;
  // photo -> d'abord le fichier (bucket privé), ensuite seulement le message.
  if (m.media && !m.media.envoye) {
    if (!m.fichier) error = new Error("Photo perdue (application fermée avant l'envoi). Renvoyez-la.");
    else {
      error = await photos.televerser(m.media.path, m.fichier);
      if (error && /exist|duplicate|409/i.test(`${error.message} ${error.statusCode}`)) error = null;   // déjà déposé avant la coupure
      reseau = photos.erreurReseau(error);
      if (!error) m.media.envoye = true;
    }
  }
  if (!error) {
    const ligne = { id, body: m.body };
    if (m.reply_to) ligne.reply_to = m.reply_to;
    if (m.media) { ligne.media_path = m.media.path; ligne.media_w = m.media.w; ligne.media_h = m.media.h; }
    try { ({ error } = await sb.from("messages").insert(ligne)); }
    catch (e) { error = e; }
    if (error && error.code === "23503" && m.reply_to) {
      // Le message d'origine a été supprimé entre-temps (ou n'existe plus) : le texte part quand même, sans lien de réponse.
      m.reply_to = null;
      if (!m.media) await local.mettreEnAttente(m);
      toast("Le message d'origine a été supprimé : votre message est envoyé sans réponse liée.", "info");
      delete ligne.reply_to;
      try { ({ error } = await sb.from("messages").insert(ligne)); } catch (e) { error = e; }
    }
    reseau = estReseau(error);
  }
  // Refus reçu alors que la session n'a pas pu être rafraîchie : c'est le réseau, le message reste en attente.
  if (error && !reseau && error.code !== "23505" && !(await sb.auth.getSession()).data.session) reseau = true;
  if (reseau) signalerReseau(false);
  envoisEnVol.delete(id);
  const actuel = msgs.get(id);
  if (!actuel) return;
  // si le serveur refuse le nom de fichier d'un bloc, la photo repart seule sous le nom habituel.
  if (error && !reseau && error.code !== "23505" && actuel.fichier && (albumDe(actuel) || stickerDe(actuel)) && stickerDe(actuel) !== "gif" && !videoDe(actuel)) {
    const ancien = actuel.media.path;
    actuel.media = { ...actuel.media, path: `${state.me.id}/${id}.jpg`, envoye: false };
    photos.retenir(actuel.media.path, actuel.fichier);
    photos.supprimerFichier(ancien);
    return transmettre(id);
  }
  if (error && error.code !== "23505") { // 23505 = déjà enregistré : succès
    if (reseau) {
      actuel.statut = "envoi";                     // en attente (horloge), sans message d'erreur répété
    } else {
      actuel.statut = "echec";
      if (!actuel.media) local.mettreEnAttente({ ...actuel, bloque: true });
      toast(traduireErreur(error), "erreur");
    }
  } else {
    actuel.statut = "ok";
    reseauRetabli();                               // envoi réussi après une coupure -> « Connexion rétablie »
    actuel.fichier = null;                         // la copie reste sur l'appareil (photos.retenir) et sur le serveur
    aSauvegarder(id);                              // passe de la file d'attente au cache confirmé
  }
  rendre();
  notifier();
}

// Renvoie les messages restés en attente (réseau revenu, réouverture de l'application…).
async function renvoyerAttente() {
  if (!partage.demarre || !state.me) return;
  const attente = [...msgs.values()].filter((m) => m.statut === "envoi" && m.sender_id === state.me.id)
    .sort((a, b) => new Date(a.created_at) - new Date(b.created_at));
  for (const m of attente) if (m.statut === "envoi" && !envoisEnVol.has(m.id) && !enFile.has(m.id)) await transmettre(m.id);
}

export { envoyer, envoyerSticker, envoyerPhotos, transmettre, estReseau, renvoyerAttente };
