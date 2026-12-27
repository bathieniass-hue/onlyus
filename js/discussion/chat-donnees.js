// Discussion : lecture serveur, fusion, cache local et curseur.
import { sb } from "../outils/supabase.js";
import { state } from "../outils/state.js";
import * as local from "../outils/local-db.js";
import * as photos from "./photos.js";
import { msgs, actions, partage, aSauver, masques, epingles, notifier, ecouteurs } from "./chat-partage.js";
import { rendre } from "./chat-bulles.js";
import { fermerNotification, oublierPhotoDe } from "./chat-actions.js";

const PAGE = 40;
const COLONNES_BASE = "id, sender_id, body, created_at, reply_to, deleted_at";
const COLONNES_PHOTO = COLONNES_BASE + ", media_path, media_w, media_h";   // photos dans la discussion (supabase/chat_photos.sql)
const CLE_PHOTOS = "onlyus.photos.serveur";
const lireDrapeauPhotos = () => { try { return localStorage.getItem(CLE_PHOTOS); } catch { return null; } };
const ecrireDrapeauPhotos = (v) => { try { localStorage.setItem(CLE_PHOTOS, v); } catch { /* ignoré */ } };
let colonnes = lireDrapeauPhotos() === "0" ? COLONNES_BASE : COLONNES_PHOTO;
// Serveur pas encore mis à jour (colonnes absentes) : la discussion continue en texte seul, sans rien casser.
async function selectionner_messages(construire) {
  let r = await construire(colonnes);
  if (r.error && colonnes === COLONNES_PHOTO && /media_|42703|PGRST204/i.test(`${r.error.code} ${r.error.message}`)) {
    colonnes = COLONNES_BASE; ecrireDrapeauPhotos("0");
    r = await construire(colonnes);
  } else if (!r.error && colonnes === COLONNES_PHOTO && lireDrapeauPhotos() !== "1") ecrireDrapeauPhotos("1");
  return r;
}
async function sonderPhotos() {   // serveur mis à jour depuis ? (une seule requête, seulement si on l'avait cru absent)
  if (lireDrapeauPhotos() !== "0") return;
  try { const { error } = await sb.from("messages").select("media_path").limit(1); if (!error) { colonnes = COLONNES_PHOTO; ecrireDrapeauPhotos("1"); } } catch { /* ignoré */ }
}
const mediaDe = (r) => (r.media_path ? { path: r.media_path, w: r.media_w || 0, h: r.media_h || 0 } : null);

// Fusionne une ligne serveur ; renvoie true si le message était inconnu.
function fusionner(row) {
  const prec = msgs.get(row.id);
  // une suppression ne recule jamais (ni par un rattrapage tardif, ni tant que le serveur n'a pas confirmé la mienne).
  const supprime = Boolean(row.deleted_at) || Boolean(prec && prec.supprime) || actions.has("suppr:" + row.id);
  msgs.set(row.id, { id: row.id, sender_id: row.sender_id, body: supprime ? "" : row.body, created_at: row.created_at, statut: "ok",
    reply_to: row.reply_to || null, supprime, media: supprime ? null : mediaDe(row),
    lu: prec ? prec.lu : false, distribue: prec ? prec.distribue : false });
  if (supprime && !(prec && prec.supprime)) { fermerNotification(row.id); oublierPhotoDe(prec || row); }
  aSauvegarder(row.id);
  return !prec || prec.statut !== "ok";   // nouveau pour l'affichage (un message du cache n'est jamais « entrant »)
}

// Message relu depuis le cache local (déjà confirmé par le serveur lors d'une session précédente).
function fusionnerLocal(r) {
  if (msgs.has(r.id)) return false;
  const supprime = Boolean(r.supprime) || actions.has("suppr:" + r.id);
  msgs.set(r.id, { id: r.id, sender_id: r.sender_id, body: supprime ? "" : r.body, created_at: r.created_at, statut: "ok",
    reply_to: r.reply_to || null, supprime, media: supprime ? null : mediaDe(r),
    lu: partage.reglageActif && Boolean(r.lu), distribue: Boolean(r.distribue) });
  return true;
}

// ---------- V0.6 : sauvegarde locale (groupée, jamais bloquante) ----------
// Écriture immédiate, regroupée (un chargement de 200 messages = une seule transaction) : rien n'attend dans
// la mémoire si le téléphone ferme brutalement l'application.
function aSauvegarder(id) {
  aSauver.add(id);
  if (!partage.minuteurSauvegarde) { partage.minuteurSauvegarde = true; queueMicrotask(sauvegarder); }
}
async function sauvegarder() {
  partage.minuteurSauvegarde = null;
  const liste = [...aSauver].map((id) => msgs.get(id)).filter((m) => m && m.statut === "ok");
  aSauver.clear();
  if (!liste.length) return true;
  return (await local.enregistrerMessages(liste)) !== null;   // false : écriture impossible (le curseur ne doit pas avancer)
}

// curseur de rattrapage = date du dernier message dont TOUS les précédents sont déjà reçus ET écrits sur
// l'appareil. Seul un rattrapage complet le fait avancer (jamais un événement temps réel isolé : sinon un message
// arrivé en direct juste après une coupure ferait sauter les messages manqués pendant la coupure).
const CLE_CURSEUR = "curseur";
const MARGE_CURSEUR_MS = 60 * 1000;   // on revient 1 min en arrière : une écriture validée en retard ne peut pas être oubliée
async function lireCurseur() {
  const c = await local.lireMeta(CLE_CURSEUR);
  return c && typeof c.depuis === "string" && !Number.isNaN(Date.parse(c.depuis)) ? c.depuis : null;
}
async function avancerCurseur(date) {
  if (!date || !(await sauvegarder())) return;    // d'abord les messages sur l'appareil, ensuite seulement le curseur
  const prec = await lireCurseur();
  if (!prec || Date.parse(date) > Date.parse(prec)) await local.ecrireMeta(CLE_CURSEUR, { depuis: date });
}

async function chargerCache() {
  const [cache, attente, mas, epi, act] = await Promise.all([local.lireMessages({ limite: PAGE * 5 }), local.lireAttente(),
    local.lireMasques(), local.lireEpingles(), local.lireActions()]);
  // masquages, épingles et actions en attente sont lus AVANT le premier affichage (rien ne « clignote » ni ne réapparaît).
  for (const x of mas) masques.add(x.message_id);
  for (const e of epi) epingles.set(e.message_id, { pinned: e.pinned, changed_at: e.changed_at });
  for (const a of act) {
    // Une action « hide » ne peut venir que d'une version intermédiaire : le masquage est LOCAL, on ne l'envoie jamais. On la retire sans l'exécuter.
    if (a.type === "hide") local.retirerAction(a.cle); else actions.set(a.cle, a);
  }
  let n = 0;
  for (const r of cache) n += fusionnerLocal(r);
  for (const a of attente) {
    if (msgs.has(a.id) || !state.me || a.sender_id !== state.me.id) continue;
    msgs.set(a.id, { id: a.id, sender_id: a.sender_id, body: a.body, created_at: a.created_at, statut: a.bloque ? "echec" : "envoi", reply_to: a.reply_to || null,
      ...(a.media ? { media: a.media, fichier: a.fichier } : {}) });
    if (a.media && a.fichier) photos.retenir(a.media.path, a.fichier);
    n++;
  }
  if (n) { partage.plusAnciens = n >= PAGE; rendre({ versBas: true }); notifier(); }
  return cache.length;
}

function signalerEntrants(rows) {
  for (const r of rows) {
    if (r.sender_id !== state.me.id) ecouteurs.entrant.forEach((f) => f(r));
  }
}

export { selectionner_messages, PAGE, fusionner, avancerCurseur, fusionnerLocal, lireCurseur, MARGE_CURSEUR_MS, signalerEntrants, sonderPhotos, chargerCache, sauvegarder, aSauvegarder, mediaDe, colonnes };
