// Discussion : « Distribué » et « Lu ».
import { conversationOuverte } from "../outils/navigation.js";
import { state } from "../outils/state.js";
import { marquerLu, lireConfirmations, marquerDistribue, lireDistributions } from "./receipts.js";
import * as reglages from "../profil/reglages.js";
import { ui, msgs, ms, partage } from "./chat-partage.js";
import { aSauvegarder } from "./chat-donnees.js";
import { rendre } from "./chat-bulles.js";
import { renvoyerAttente } from "./chat-envoi.js";
import { traiterActions } from "./chat-actions.js";

// ---------- Lecture : « Lu » seulement si la discussion est ouverte, l'écran visible et le message affiché ----------
const discussionOuverte = () => conversationOuverte() && Boolean(ui.fil) && !ui.fil.closest(".vue").hidden && document.visibilityState === "visible" && !document.body.classList.contains("verrouille");

// Dernier message de l'AUTRE dont le bas est réellement visible dans la zone de discussion.
function dernierEntrantVisible() {
  const zone = ui.fil.getBoundingClientRect();
  if (zone.height < 40) return null; // zone non affichée
  let trouve = null;
  for (const li of ui.liste.querySelectorAll("li.msg.autre:not(.supprime)")) {
    const b = li.getBoundingClientRect();
    if (b.top >= zone.bottom) break;
    if (b.bottom <= zone.bottom + 1 && b.bottom >= zone.top + 8) trouve = li.dataset.id;
  }
  return trouve ? msgs.get(trouve) || null : null;
}

const apres = (a, b) => ms(a) > ms(b) || (ms(a) === ms(b) && a.id > b.id);

async function verifierLecture() {
  if (!partage.demarre || !state.me || !discussionOuverte()) return;
  if (partage.marquageEnCours) { partage.marquageRelance = true; return; }
  const m = dernierEntrantVisible();
  if (!m || m.statut !== "ok" || m.sender_id === state.me.id) return;
  if (partage.dernierMarque && !apres(m, partage.dernierMarque)) return;
  if (!partage.reglageActif) { partage.dernierMarque = m; return; }   // réglage coupé sur l'appareil -> rien n'est transmis (même avant l'envoi du réglage au compte)
  partage.marquageEnCours = true;
  try {
    if (reglages.enAttente()) await reglages.envoyerEnAttente();   // le compte doit connaître le réglage AVANT de recevoir une confirmation
    if (!partage.reglageActif) partage.dernierMarque = m;          // coupé pendant l'attente
    else {
      const r = await marquerLu(m.id);
      // ok = transmis ; disabled = rien transmis (réglage coupé) : dans les deux cas on ne redemande pas
      if (r === "ok" || r === "disabled") partage.dernierMarque = m;
    }
  } catch { /* hors ligne ou session refusée : on réessaiera au prochain événement */ }
  partage.marquageEnCours = false;
  if (partage.marquageRelance) { partage.marquageRelance = false; verifierLecture(); }
}

// ---------- Confirmations reçues pour MES messages ----------
const mesNonLus = () => [...msgs.values()].filter((m) => m.sender_id === state.me.id && m.statut === "ok" && !m.lu);

async function chargerLectures() {
  if (!partage.demarre || !state.me || !partage.reglageActif) return;
  const ids = mesNonLus().map((m) => m.id);
  if (!ids.length) return;
  try {
    const lus = await lireConfirmations(ids);
    let change = false;
    for (const l of lus) change = appliquerLecture(l.message_id) || change;
    if (change) rendre();
  } catch { /* on réessaiera */ }
}

function appliquerLecture(idMessage) {
  const m = msgs.get(idMessage);
  if (!m || m.sender_id !== state.me.id || m.lu) return false;
  m.lu = true;
  aSauvegarder(m.id);
  return true;
}

// ---------- V0.5 : « Distribué » ----------
// Côté destinataire : dès que des messages de l'autre sont REÇUS par cet appareil (chargement, rattrapage, temps
// réel), on le signale. Pas besoin que la discussion soit affichée. Toujours actif (choix du propriétaire).
async function signalerDistribution() {
  if (!partage.demarre || !state.me) return;
  if (partage.distribEnCours) { partage.distribRelance = true; return; }
  const entrants = [...msgs.values()].filter((m) => m.statut === "ok" && m.sender_id !== state.me.id);
  if (!entrants.length) return;
  const m = entrants.reduce((a, b) => (apres(b, a) ? b : a));
  if (partage.dernierDistribue && !apres(m, partage.dernierDistribue)) return;
  partage.distribEnCours = true;
  try {
    const r = await marquerDistribue(m.id);
    if (r === "ok" || r === "not_found") {
      partage.dernierDistribue = m;
      // le serveur a tout marqué jusqu'à m ; les confirmations du service worker correspondantes sont devenues inutiles.
      try {
        const l = self.OnlyUsLivraison;
        if (l) l.retirer(entrants.filter((x) => !apres(x, m)).map((x) => x.id));
      } catch { /* ignoré */ }
    }
  } catch { /* hors ligne, ou serveur sans la V0.5 : on réessaiera au prochain message */ }
  partage.distribEnCours = false;
  if (partage.distribRelance) { partage.distribRelance = false; signalerDistribution(); }
}

// Côté expéditeur : statuts de MES messages pas encore « Distribué » (ni « Lu »).
const mesNonDistribues = () => [...msgs.values()].filter((m) => m.sender_id === state.me.id && m.statut === "ok" && !m.distribue && !m.lu);

async function chargerDistributions() {
  if (!partage.demarre || !state.me) return;
  const ids = mesNonDistribues().map((m) => m.id);
  if (!ids.length) return;
  try {
    const d = await lireDistributions(ids);
    let change = false;
    for (const x of d) change = appliquerDistribution(x.message_id) || change;
    if (change) rendre();
  } catch { /* on réessaiera */ }
}

function appliquerDistribution(idMessage) {
  const m = msgs.get(idMessage);
  if (!m || m.sender_id !== state.me.id || m.distribue) return false;
  m.distribue = true;
  aSauvegarder(m.id);
  return true;
}
// Rattrapage commun : lectures et distributions de mes messages, et ma propre distribution si un envoi avait échoué.
const chargerStatuts = () => { chargerLectures(); chargerDistributions(); signalerDistribution(); renvoyerAttente(); traiterActions(); };

// Appelé par le Profil quand le réglage change : la base masque / réaffiche les confirmations reçues.
export function reglageChange(actif) {
  partage.reglageActif = actif;
  if (!actif) { for (const m of msgs.values()) m.lu = false; if (ui.liste) rendre(); chargerDistributions(); }   // « Distribué » reste visible
  else { chargerLectures(); verifierLecture(); }
}

export { verifierLecture, signalerDistribution, chargerStatuts, appliquerLecture, appliquerDistribution };
