// Notifications (V0.4, volume en V0.4.1) : réglages, abonnement Web Push de CET appareil, alertes internes.
// Principe : le CLIENT NE DÉCIDE RIEN de ce qui concerne la confidentialité. Le mode (complet / discret / désactivé)
// est enregistré dans Supabase et appliqué par le SERVEUR au moment de construire la notification
// (voir supabase/06_notifications.sql et edge-function/index.ts).
import { sb } from "./supabase.js";
import { state } from "./state.js";
import { el } from "./ui.js";
import * as sons from "./sounds.js";
import { arreter as arreterPresence } from "./presence.js";
import * as local from "./local-db.js";

export const MODES = ["full", "discreet", "off"];
const CLE_SON = "onlyus.notif.son";        // choix du son : propre à CET appareil (jamais envoyé au serveur)
const CLE_ACTIF = "onlyus.notif.appareil"; // « j'ai activé les notifications sur cet appareil »

let mode = "discreet";                      // dernier mode connu (défaut serveur : discret)
let volume = sons.VOLUME_DEFAUT;            // volume des sons INTERNES, réglage du COMPTE (enregistré dans Supabase)
const CLE_VOLUME = "onlyus.notif.volume.";  // + id du compte : copie locale, seulement pour le hors-ligne
const ecouteurs = new Set();
export const onChange = (fn) => ecouteurs.add(fn);
const prevenir = () => ecouteurs.forEach((f) => f());

// ---------- Stockage local (jamais bloquant) ----------
const lire = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
const ecrire = (k, v) => { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch { /* ignoré */ } };

export const lireSon = () => { const s = lire(CLE_SON); return sons.SONS.some((x) => x.id === s) ? s : sons.SON_DEFAUT; };
export const ecrireSon = (id) => { if (sons.SONS.some((x) => x.id === id)) ecrire(CLE_SON, id); };
export const modeCourant = () => mode;
export const volumeCourant = () => volume;
const volumeValide = (v) => Number.isInteger(v) && v >= 0 && v <= 100;
const cleVolume = () => (state.user ? CLE_VOLUME + state.user.id : null);
function volumeLocal() {
  const k = cleVolume(); const v = k ? Number(lire(k)) : NaN;
  return k && lire(k) !== null && volumeValide(v) ? v : null;
}
function retenirVolume(v) { volume = v; const k = cleVolume(); if (k) ecrire(k, String(v)); }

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

// État de CET appareil :
// non-supporte | ios-installer | bloque (permission refusée) | inactif | actif
export async function etatAppareil() {
  const c = compatibilite();
  if (c !== "ok") return c;
  if (permission() === "denied") return "bloque";
  if (permission() !== "granted") return "inactif";
  try {
    const { sub } = await abonnementLocal();
    if (!sub) return "inactif";
    const { data, error } = await sb.rpc("push_subscription_registered", { p_endpoint: sub.endpoint });
    return !error && data === true ? "actif" : "inactif";
  } catch { return "inactif"; }
}

// ---------- Mode (enregistré côté serveur) ----------
// Mode + volume du compte. Si la colonne du volume n'existe pas encore (migration 07 non appliquée), on retombe sur
// la lecture du seul mode : la V0.4 continue de fonctionner, le volume reste à sa valeur locale.
export async function chargerMode() {
  const lc = volumeLocal(); if (lc !== null) volume = lc;
  let { data, error } = await sb.from("notification_prefs").select("mode, sound_volume").maybeSingle();
  if (error) ({ data, error } = await sb.from("notification_prefs").select("mode").maybeSingle());
  if (error) throw error;
  mode = data && MODES.includes(data.mode) ? data.mode : "discreet";
  if (data && volumeValide(data.sound_volume)) retenirVolume(data.sound_volume);
  else if (!data) volume = lc !== null ? lc : sons.VOLUME_DEFAUT;   // rien d'enregistré : défaut, sans rien écrire
  prevenir();
  return mode;
}

// Enregistre le volume sur le COMPTE (restauré après reconnexion, sur tous ses appareils).
export async function ecrireVolume(voulu) {
  const v = Math.round(Number(voulu));
  if (!volumeValide(v)) throw new Error("Volume invalide.");
  const { data, error } = await sb.rpc("set_sound_volume", { p_volume: v });
  if (error) throw error;
  retenirVolume(volumeValide(data) ? data : v);
  return volume;
}

export async function ecrireMode(voulu) {
  const { data, error } = await sb.rpc("set_notification_mode", { p_mode: voulu });
  if (error) throw error;
  mode = MODES.includes(data) ? data : mode;
  prevenir();
  return mode;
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
// V0.4.1 : retire aussi la présence de cet appareil (avant, tant que la session est encore valide).
export async function retirerAvantDeconnexion() {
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
    // V0.6 : déconnexion VOLONTAIRE = raison explicite d'effacer les données locales de CE compte sur CET appareil
    // (après le nettoyage serveur, qui a encore besoin de la session). Jamais bloquant (3 s max).
    if (compte) await local.effacerCompte(compte, "déconnexion volontaire");
  }
}

// À chaque ouverture (jamais de demande d'autorisation ici) : garde l'abonnement serveur à jour.
export async function synchroniser() {
  try {
    await chargerMode();
  } catch { /* hors ligne : on garde le dernier mode connu */ }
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
  if (mode === "off") return;
  if (document.visibilityState !== "visible") { document.title = "● OnlyUs"; return; }
  if (vueDiscussion) return;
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
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") document.title = "OnlyUs"; });
  // Toucher une notification : le service worker demande d'ouvrir la discussion.
  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.addEventListener("message", (e) => {
      if (e.data && e.data.type === "open-chat") aller();
    });
  }
}
export { sons };
