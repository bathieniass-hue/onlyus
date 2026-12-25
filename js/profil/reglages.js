// Réglages du compte (V0.7) : volume, contenu des notifications, confirmations de lecture.
// Principe « d'abord le téléphone » : chaque changement est enregistré IMMÉDIATEMENT sur l'appareil (fonctionne sans
// connexion, même très lente), puis envoyé au serveur en arrière-plan. Tant que le serveur ne l'a pas confirmé,
// le changement reste « en attente » et il est renvoyé tout seul (retour du réseau, retour dans l'application).
// - Un réglage en attente n'est JAMAIS écrasé par la valeur du serveur ; sinon le serveur fait foi (autre appareil).
// - Une copie par compte, effacée à la déconnexion volontaire (voir local-db.js > effacerCompte).
import { sb } from "../outils/supabase.js";
import { CLE_REGLAGES } from "../outils/local-db.js";

export const DEFAUTS = { mode: "discreet", volume: 70, lecture: true };
const VALIDES = {
  mode: (v) => v === "full" || v === "discreet" || v === "off",
  volume: (v) => Number.isInteger(v) && v >= 0 && v <= 100,
  lecture: (v) => typeof v === "boolean",
};
// Envoi au serveur : c'est LUI qui applique le réglage (le client ne décide rien de la confidentialité).
const ENVOI = {
  mode: (v) => sb.rpc("set_notification_mode", { p_mode: v }),
  volume: (v) => sb.rpc("set_sound_volume", { p_volume: v }),
  lecture: (v) => sb.rpc("set_read_receipts", { p_enabled: v }),
};
const DELAI_RELANCE_MS = 20000;

let compte = null;
let valeurs = { ...DEFAUTS };
let attente = {};          // réglage -> numéro de version (présent = modifié ici, pas encore confirmé par le serveur)
let modifLe = {};          // réglage -> heure de la dernière modification locale (mémoire seulement)
let minuteur = null;
let courant = null;        // envoi en cours (promesse)
const ecouteurs = new Set();

export const onChange = (fn) => { ecouteurs.add(fn); return () => ecouteurs.delete(fn); };
const prevenir = () => ecouteurs.forEach((f) => { try { f(); } catch { /* un écouteur ne doit jamais bloquer */ } });

// Erreur de RÉSEAU (aucune réponse du serveur) : à distinguer d'un refus du serveur.
const estReseau = (e) => !navigator.onLine || (Boolean(e) && (!e.code || /Failed to fetch|NetworkError|Load failed|fetch|délai/i.test(e.message || "")));

function sauver() {
  if (!compte) return;
  try { localStorage.setItem(CLE_REGLAGES + compte, JSON.stringify({ v: valeurs, a: attente })); } catch { /* stockage plein : ignoré */ }
}

// Ouvre les réglages du compte depuis l'appareil (synchrone : disponibles dès le premier affichage).
export function ouvrir(idCompte) {
  if (!idCompte) return;
  if (compte === idCompte) return;
  fermer();
  compte = idCompte;
  let brut = null;
  try { brut = JSON.parse(localStorage.getItem(CLE_REGLAGES + idCompte)); } catch { brut = null; }
  if (brut && brut.v) {
    for (const k of Object.keys(DEFAUTS)) if (VALIDES[k](brut.v[k])) valeurs[k] = brut.v[k];
    for (const k of Object.keys(DEFAUTS)) if (brut.a && Number.isInteger(brut.a[k])) attente[k] = brut.a[k];
  } else {
    // Reprise de l'ancienne copie du volume (V0.4.1) pour ne rien perdre à la mise à jour.
    try {
      const v = Number(localStorage.getItem("onlyus.notif.volume." + idCompte));
      if (localStorage.getItem("onlyus.notif.volume." + idCompte) !== null && VALIDES.volume(v)) valeurs.volume = v;
    } catch { /* ignoré */ }
  }
  if (enAttente()) envoyerEnAttente();
}

export function fermer() {
  clearTimeout(minuteur); minuteur = null;
  compte = null; valeurs = { ...DEFAUTS }; attente = {}; modifLe = {};
}

export const lire = (cle) => valeurs[cle];
export const enAttente = () => Object.keys(attente).length > 0;

// Change un réglage : appliqué et enregistré sur l'appareil tout de suite, envoyé au serveur ensuite.
export function modifier(cle, valeur) {
  if (!compte || !VALIDES[cle] || !VALIDES[cle](valeur)) return false;
  valeurs[cle] = valeur;
  attente[cle] = (attente[cle] || 0) + 1;
  modifLe[cle] = Date.now();
  sauver();
  prevenir();
  envoyerEnAttente();
  return true;
}

// Valeur lue sur le serveur. Ignorée si le réglage a été modifié ici (en attente, ou modifié après le début de la
// lecture : `depuis`). Renvoie true si la valeur affichée a changé.
export function recevoirServeur(cle, valeur, depuis = 0) {
  if (!compte || !VALIDES[cle] || !VALIDES[cle](valeur)) return false;
  if (attente[cle] || (depuis && (modifLe[cle] || 0) > depuis)) return false;
  if (valeurs[cle] === valeur) return false;
  valeurs[cle] = valeur;
  sauver();
  prevenir();
  return true;
}

function planifier() {
  if (minuteur || !compte) return;
  minuteur = setTimeout(() => { minuteur = null; envoyerEnAttente(); }, DELAI_RELANCE_MS);
}

async function vider(pour) {
  let reseauKO = false;
  while (!reseauKO && compte === pour && enAttente()) {
    for (const cle of Object.keys(attente)) {
      const version = attente[cle];
      let erreur = null;
      try { ({ error: erreur } = await ENVOI[cle](valeurs[cle])); } catch (e) { erreur = e; }
      if (compte !== pour) return;
      if (erreur && estReseau(erreur)) { reseauKO = true; break; }
      // Confirmé, ou refus définitif du serveur (alors c'est lui qui fait foi, relu à la prochaine synchronisation) :
      // dans les deux cas on ne renvoie pas en boucle. Si le réglage a encore changé pendant l'envoi, il reste en attente.
      if (attente[cle] === version) delete attente[cle];
      sauver();
      prevenir();
    }
  }
  if (reseauKO) planifier();
}

// Envoie les réglages en attente (jamais d'erreur levée). Renvoie la promesse de l'envoi en cours.
export function envoyerEnAttente() {
  if (courant) return courant;
  if (!compte || !enAttente()) return Promise.resolve();
  if (!navigator.onLine) { planifier(); return Promise.resolve(); }
  const pour = compte;
  courant = vider(pour).catch(() => { /* réessayé plus tard */ }).finally(() => { courant = null; });
  return courant;
}

window.addEventListener("online", () => { envoyerEnAttente(); });
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") envoyerEnAttente(); });
