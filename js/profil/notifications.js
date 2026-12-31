// Notifications (V0.4, volume en V0.4.1) : réglages, abonnement Web Push de CET appareil, alertes internes.
// Principe : le CLIENT NE DÉCIDE RIEN de ce qui concerne la confidentialité. Le mode (complet / discret / désactivé)
// est enregistré dans Supabase et appliqué par le SERVEUR au moment de construire la notification
// (voir supabase/06_notifications.sql et edge-function/index.ts).
import { enSourdine } from "../outils/sourdine.js";
import { sb } from "../outils/supabase.js";
import { state } from "../outils/state.js";
import { el } from "../outils/ui.js";
import * as sons from "./sounds.js";
import { arreter as arreterPresence } from "../discussion/presence.js";
import * as local from "../outils/local-db.js";
import * as reglages from "./reglages.js";
import "../discussion/delivery-queue.js";   // publie self.OnlyUsLivraison (partagé avec le service worker)

const livraison = () => self.OnlyUsLivraison || null;
const RENOUVELLEMENT_JETON_MS = 7 * 24 * 3600 * 1000;   // jeton technique de distribution : renouvelé au moins chaque semaine

export const MODES = ["full", "discreet", "off"];
const CLE_SON = "onlyus.notif.son";        // choix du son : propre à CET appareil (jamais envoyé au serveur)
const CLE_ACTIF = "onlyus.notif.appareil"; // « j'ai activé les notifications sur cet appareil »

// mode et volume sont des réglages du compte, enregistrés d'abord SUR L'APPAREIL (voir reglages.js) puis envoyés
// au serveur en arrière-plan : on peut les modifier sans connexion.
const ecouteurs = new Set();
export const onChange = (fn) => { ecouteurs.add(fn); return () => ecouteurs.delete(fn); };
const prevenir = () => ecouteurs.forEach((f) => f());
reglages.onChange(prevenir);

// ---------- Stockage local (jamais bloquant) ----------
const lire = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
const ecrire = (k, v) => { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch { /* ignoré */ } };

export const lireSon = () => { const s = lire(CLE_SON); return sons.SONS.some((x) => x.id === s) ? s : sons.SON_DEFAUT; };
export const ecrireSon = (id) => { if (sons.SONS.some((x) => x.id === id)) ecrire(CLE_SON, id); };
// Alertes dans l'application : réglage propre à cet appareil.
const CLE_APP = "onlyus-alertes-app";
export const alertesApp = () => { const v = lire(CLE_APP); return v ? v === "1" : modeCourant() !== "off"; };
export const ecrireAlertesApp = (oui) => ecrire(CLE_APP, oui ? "1" : "0");
export const modeCourant = () => reglages.lire("mode");
export const volumeCourant = () => reglages.lire("volume");
export const reglagesEnAttente = () => reglages.enAttente();

// ---------- Compatibilité ----------
const estIOS = () => /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
const estInstallee = () => navigator.standalone === true || (window.matchMedia && window.matchMedia("(display-mode: standalone)").matches);

// « ok » | « ios-installer » (iPhone hors application installée) | « non-supporte »
export function compatibilite() {
  if (estIOS() && !estInstallee()) return "ios-installer";
  if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) return "non-supporte";
  return "ok";
}
export const permission = () => ("Notification" in window ? Notification.permission : "denied");

async function abonnementLocal() {
  const reg = await navigator.serviceWorker.ready;
  return { reg, sub: await reg.pushManager.getSubscription() };
}

const b64uVersBytes = (s) => {
  const bin = atob(s.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - (s.length % 4)) % 4));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
};
const memeCle = (sub, cle) => {
  try {
    const a = new Uint8Array(sub.options.applicationServerKey), b = cle;
    return a.length === b.length && a.every((v, i) => v === b[i]);
  } catch { return false; }
};

// État de CET appareil, d'après l'appareil lui-même (instantané, sans réseau) :
// non-supporte | ios-installer | bloque (permission refusée) | inactif | actif
export function etatLocal() {
  const c = compatibilite();
  if (c !== "ok") return c;
  if (permission() === "denied") return "bloque";
  if (permission() !== "granted") return "inactif";
  return lire(CLE_ACTIF) === "1" ? "actif" : "inactif";
}

// Même état, confirmé par le serveur quand c'est possible. Sans réseau : l'état de l'appareil.
export async function etatAppareil() {
  const local = etatLocal();
  if (local !== "actif" || !navigator.onLine) return local;
  try {
    const { sub } = await abonnementLocal();
    if (!sub) return "inactif";
    const { data, error } = await sb.rpc("push_subscription_registered", { p_endpoint: sub.endpoint });
    if (error) return local;                    // réseau lent ou coupé : on garde ce que l'appareil sait
    return data === true ? "actif" : "inactif";
  } catch { return local; }
}

// ---------- Mode et volume ----------
// Lecture sur le serveur : met à jour l'appareil SAUF pour un réglage modifié ici et pas encore envoyé.
// Si la colonne du volume n'existe pas encore (migration 07 non appliquée), on retombe sur le seul mode.
export async function chargerMode() {
  const debut = Date.now();
  let { data, error } = await sb.from("notification_prefs").select("mode, sound_volume").maybeSingle();
  if (error) ({ data, error } = await sb.from("notification_prefs").select("mode").maybeSingle());
  if (error) throw error;
  if (data) {
    reglages.recevoirServeur("mode", data.mode, debut);
    reglages.recevoirServeur("volume", data.sound_volume, debut);
  }
  return modeCourant();
}

// Enregistre le volume : appliqué tout de suite sur l'appareil, envoyé au compte dès que possible.
export function ecrireVolume(voulu) {
  const v = Math.round(Number(voulu));
  if (!reglages.modifier("volume", v)) throw new Error("Volume invalide.");
  return v;
}

export function ecrireMode(voulu) {
  if (!reglages.modifier("mode", voulu)) throw new Error("Mode invalide.");
  return voulu;
}

// ---------- Abonnement de cet appareil ----------
async function cleServeur() {
  const { data, error } = await sb.rpc("push_public_key");
  if (error) throw error;
  if (!data) throw new Error("Les notifications ne sont pas encore prêtes côté serveur.");
  return b64uVersBytes(data);
}

async function enregistrer(sub) {
  const j = sub.toJSON();
  const { error } = await sb.rpc("register_push_subscription", { p_endpoint: j.endpoint, p_p256dh: j.keys.p256dh, p_auth: j.keys.auth });
  if (error) throw error;
  await preparerLivraison(sub);
}

// jeton TECHNIQUE de CET appareil, uniquement pour que le service worker confirme « Distribué » quand un Push
// est réellement reçu (voir supabase/09_push_delivery_confirm.sql). Ce n'est pas le jeton de connexion, qui n'est jamais
// copié hors de Supabase. Renouvelé s'il manque, s'il a été refusé par le serveur, si l'abonnement a changé ou chaque semaine.
// Serveur sans la migration 09 : on ignore (aucune confirmation par le téléphone, le reste fonctionne comme avant).
async function preparerLivraison(sub) {
  try {
    const l = livraison();
    if (!l) return;
    const { SUPABASE_URL, SUPABASE_KEY } = window.APP_CONFIG || {};
    const cfg = await l.lireConfig();
    const valide = cfg && !cfg.invalide && cfg.endpoint === sub.endpoint && cfg.url === SUPABASE_URL && cfg.apikey === SUPABASE_KEY
      && Date.now() - cfg.cree_le < RENOUVELLEMENT_JETON_MS;
    if (!valide) {
      const { data, error } = await sb.rpc("issue_delivery_token", { p_endpoint: sub.endpoint });
      if (error || typeof data !== "string") return;
      await l.configurer({ url: SUPABASE_URL, apikey: SUPABASE_KEY, token: data, endpoint: sub.endpoint });
    }
    l.vider();   // confirmations restées en attente (réseau coupé au moment du Push) : envoyées dès l'ouverture
  } catch { /* réessayé à la prochaine ouverture */ }
}

// À appeler UNIQUEMENT depuis un clic : c'est ce clic qui déclenche la demande d'autorisation du navigateur.
export async function activer() {
  if (compatibilite() !== "ok") throw new Error("Ce navigateur ne permet pas les notifications.");
  const reponse = await Notification.requestPermission();
  if (reponse !== "granted") return reponse;                    // « denied » ou « default » : rien d'autre à faire
  const cle = await cleServeur();
  const { reg, sub: ancien } = await abonnementLocal();
  let sub = ancien;
  if (sub && !memeCle(sub, cle)) { await sub.unsubscribe(); sub = null; }   // clés serveur changées : on repart proprement
  if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: cle });
  await enregistrer(sub);
  ecrire(CLE_ACTIF, "1");
  prevenir();
  return "granted";
}

// Désactive sur CET appareil (l'autre appareil et le mode du compte ne changent pas).
export async function desactiverAppareil() {
  ecrire(CLE_ACTIF, null);
  try { const l = livraison(); if (l) await l.effacer(); } catch { /* ignoré */ }   // plus de jeton ni de confirmation en attente
  try {
    const { sub } = await abonnementLocal();
    if (sub) {
      try { await sb.rpc("unregister_push_subscription", { p_endpoint: sub.endpoint }); } catch { /* réseau : le serveur nettoiera */ }
      await sub.unsubscribe();
    }
  } catch { /* ignoré */ }
  prevenir();
}

// Avant une déconnexion volontaire : cet appareil ne doit plus rien recevoir. Ne bloque jamais la déconnexion.
// retire aussi la présence de cet appareil (avant, tant que la session est encore valide).
export async function retirerAvantDeconnexion() {
  // réglages modifiés hors connexion -> dernier essai d'envoi avant que la session et les données locales disparaissent.
  try { await Promise.race([reglages.envoyerEnAttente(), new Promise((r) => setTimeout(r, 2500))]); } catch { /* ignoré */ }
  await arreterPresence();                    // jamais bloquant (2,5 s max), utile même sans Push (iPhone non installé)
  const compte = state.user && state.user.id;
  try {
    if (compatibilite() !== "ok") return;
    const { sub } = await Promise.race([abonnementLocal(), new Promise((_, rej) => setTimeout(rej, 2500))]);
    if (sub) {
      await Promise.race([sb.rpc("unregister_push_subscription", { p_endpoint: sub.endpoint }), new Promise((r) => setTimeout(r, 2500))]);
      await sub.unsubscribe();
    }
  } catch { /* la déconnexion continue quoi qu'il arrive */ }
  finally {
    // plus de jeton de distribution ni de confirmation en attente sur cet appareil (après le nettoyage serveur ; 1,5 s max).
    try { const l = livraison(); if (l) await Promise.race([l.effacer(), new Promise((r) => setTimeout(r, 1500))]); } catch { /* ignoré */ }
    // déconnexion VOLONTAIRE = raison explicite d'effacer les données locales de CE compte sur CET appareil
    // (après le nettoyage serveur, qui a encore besoin de la session). Jamais bloquant (3 s max).
    if (compte) await local.effacerCompte(compte, "déconnexion volontaire");
  }
}

// À chaque ouverture (jamais de demande d'autorisation ici) : garde l'abonnement serveur à jour.
export async function synchroniser() {
  reglages.envoyerEnAttente();
  try { const l = livraison(); if (l) l.vider(); } catch { /* ignoré */ }   // confirmations restées en attente
  try {
    await chargerMode();
  } catch { /* hors ligne : on garde les réglages de l'appareil */ }
  try {
    if (compatibilite() !== "ok" || permission() !== "granted" || lire(CLE_ACTIF) !== "1") return;
    const cle = await cleServeur();
    const { reg, sub } = await abonnementLocal();
    let courant = sub;
    if (courant && !memeCle(courant, cle)) { await courant.unsubscribe(); courant = null; }
    if (!courant) courant = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: cle });
    await enregistrer(courant);
  } catch { /* réessayé à la prochaine ouverture */ }
}

export async function tester() {
  const { data, error } = await sb.rpc("request_test_push");
  if (error) throw error;
  return data;   // sent | too_soon | off | unavailable
}

// ---------- Alertes internes (application ouverte) ----------
let bandeau = null, minuteurBandeau = null;
const FRAICHEUR_MS = 20000;   // au-delà, le message vient d'un rattrapage (retour au premier plan) : déjà signalé par Push

export function ecouterOuverture(fn) { aller = fn; }
let aller = () => {};

function afficherBandeau(titre, texte) {
  if (!bandeau) {
    bandeau = el("button", { type: "button", class: "alerte-appli", id: "alerte-appli", hidden: true, onclick: () => { masquerBandeau(); aller(); } });
    document.body.append(bandeau);
  }
  bandeau.replaceChildren(el("strong", { text: titre }), el("span", { text: texte }));
  bandeau.hidden = false;
  clearTimeout(minuteurBandeau);
  minuteurBandeau = setTimeout(masquerBandeau, 6000);
}
function masquerBandeau() { if (bandeau) bandeau.hidden = true; clearTimeout(minuteurBandeau); }

// Message entrant reçu en temps réel. vueDiscussion = la discussion est affichée.
// - discussion affichée : rien (elle se met à jour toute seule) ;
// - application ouverte ailleurs : alerte discrète + son choisi, selon le mode ;
// - application masquée : le Push s'en charge (ici seulement un repère dans le titre de l'onglet).
export function messageEntrant(msg, vueDiscussion) {
  const mode = modeCourant(), volume = volumeCourant();
  if (!alertesApp()) return;
  if (document.visibilityState !== "visible") { document.title = "● OnlyUs"; return; }
  if (vueDiscussion || enSourdine()) return;
  if (Date.now() - new Date(msg.created_at).getTime() > FRAICHEUR_MS) return;
  if (mode === "full") {
    const nom = (state.partner && state.partner.display_name) || "Nouveau message";
    afficherBandeau(nom, String(msg.body).replace(/\s+/g, " ").slice(0, 100));
  } else {
    afficherBandeau("OnlyUs", "Nouveau message");
  }
  const son = lireSon();
  if (son !== "aucun" && volume > 0) sons.jouer(son, volume);   // 0 % : aucun son interne
}

export function initVisibilite() {
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState !== "visible") return;
    document.title = "OnlyUs";
    try { const l = livraison(); if (l) l.vider(); } catch { /* ignoré */ }   // nouvel essai des confirmations en attente
  });
  window.addEventListener("online", () => { try { const l = livraison(); if (l) l.vider(); } catch { /* ignoré */ } });
  // Toucher une notification : le service worker demande d'ouvrir la discussion.
  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.addEventListener("message", (e) => {
      if (e.data && e.data.type === "open-chat") aller();
    });
  }
}
export { sons };
