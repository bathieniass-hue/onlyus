// Point d'entrée : session -> appareil -> code e-mail -> approbation -> application.
// L'ACCÈS aux données est décidé par la base (RLS). Ces écrans ne servent qu'à guider :
// contourner le frontend ne donne accès à rien.
import { sb, configOk, cleRefusee } from "./supabase.js";
import { $, afficherEcran, toast, traduireErreur } from "./ui.js";
import { state, reinitialiser } from "./state.js";
import { chargerProfils, chargerProfilsLocaux } from "./profiles.js";
import * as local from "./local-db.js";
import { enregistrerSession, statutSession, signalerPresence, listerAppareils } from "./devices.js";
import * as auth from "./auth.js";
import * as verification from "./verification.js";
import * as home from "./home.js";
import * as chat from "./chat.js";
import * as profil from "./profile.js";
import { initPWA } from "./pwa.js";
import { viderPhotos } from "./avatar.js";
import * as notif from "./notifications.js";
import * as presence from "./presence.js";
import { actualiserPhotoNotif, effacerPhotoNotif } from "./notif-photo.js";

initPWA();

const VUES = { accueil: home, discussion: chat, profil };
let vueCourante = "accueil";
let entre = null;          // id de l'utilisateur dont l'application est ouverte
let enCours = false;       // entrée en cours
let recuperation = /type=recovery/.test(location.hash); // lien « mot de passe oublié »
let appInitialisee = false;
let dernierControle = 0;
let minuteurDemandes = null;
let horsLigne = false;     // V0.6 : application ouverte sur les données de l'appareil, en attendant le réseau

// V0.6 : erreur de réseau (aucune réponse du serveur), à distinguer d'un refus du serveur.
const estReseau = (e) => !navigator.onLine || (Boolean(e) && !e.code && /Failed to fetch|NetworkError|Load failed|fetch|réseau|connexion/i.test(e.message || String(e)));
const marquerAutorise = (user) => local.ecrireMeta("autorisation", { compte: user.id, le: Date.now() });

// Déconnexion de CET appareil uniquement (le défaut « global » couperait aussi l'autre appareil).
const deconnecter = async () => {
  await notif.retirerAvantDeconnexion();     // retire la présence puis l'abonnement Push de CET appareil
  return sb.auth.signOut({ scope: "local" });
};
const photoNotif = () => { if (entre !== null) actualiserPhotoNotif(notif.modeCourant(), state.partner); };

if (cleRefusee) {
  afficherEcran("config");
  $("#ecran-config").querySelector("p").textContent =
    "Clé refusée : il s'agit d'une clé SECRÈTE (service_role). Utilisez uniquement la clé publique (anon / publishable).";
} else if (!configOk) {
  afficherEcran("config");
} else {
  demarrer();
}

function demarrer() {
  afficherEcran("chargement");

  auth.init({
    onMotDePasseChange: (user) => { recuperation = false; user ? entrer(user) : afficherEcran("auth"); },
  });
  verification.init({
    relancerEntree: () => state.user && entrer(state.user, true),
    deconnecter,
  });
  $("#btn-erreur-reessayer").addEventListener("click", async () => {
    const { data } = await sb.auth.getSession();
    data.session ? entrer(data.session.user, true) : afficherEcran("auth");
  });
  $("#btn-erreur-quitter").addEventListener("click", deconnecter);
  window.addEventListener("hashchange", route);
  chat.onIncoming((msg) => {
    if (vueCourante !== "discussion") $("#pastille-chat").hidden = false;
    notif.messageEntrant(msg, vueCourante === "discussion");
  });
  notif.ecouterOuverture(() => { location.hash = "#/discussion"; });
  notif.initVisibilite();
  // V0.4.1 : présence côté serveur (pas de notification système pour ce qu'on voit déjà à l'écran)
  presence.configurer({
    vue: () => (entre === null ? null : vueCourante === "discussion" ? "discussion" : "app"),
    connecte: chat.tempsReelConnecte,
  });
  chat.onConnexion(() => presence.evaluer());
  notif.onChange(photoNotif);
  document.addEventListener("visibilitychange", () => { verifierAppareil(); verifierDemandes(); reprendreEnLigne(); });
  window.addEventListener("online", reprendreEnLigne);

  sb.auth.onAuthStateChange((evenement, session) => {
    if (evenement === "PASSWORD_RECOVERY") { recuperation = true; return afficherEcran("nouveau-mdp"); }
    if (evenement === "SIGNED_OUT") return setTimeout(sortir, 0);
    if (evenement === "INITIAL_SESSION" || evenement === "SIGNED_IN") {
      if (!session) return afficherEcran("auth");
      if (recuperation) return afficherEcran("nouveau-mdp");
      // setTimeout : évite d'appeler Supabase à l'intérieur du callback (recommandation officielle)
      setTimeout(() => entrer(session.user), 0);
    }
  });
}

async function entrer(user, forcer = false) {
  if (enCours || (entre === user.id && !forcer)) return;
  enCours = true;
  try {
    afficherEcran("chargement");
    state.user = user;
    await local.ouvrir(user.id);   // V0.6 : base locale de CE compte (sans effet si indisponible)
    // 1. Lier la session à cet appareil (la base applique la limite de 2 appareils)
    const reg = await enregistrerSession();
    state.device = reg;
    if (reg.status === "revoked") { arreterApp(); await local.effacerCompte(user.id, "appareil révoqué"); return verification.afficherRevoque(); }
    // 2. Code e-mail (obligatoire à chaque nouvelle session)
    if (!reg.email_verified) { arreterApp(); return verification.afficherCode(reg); }
    // 3. Nouvel appareil : approbation depuis un appareil déjà autorisé
    if (reg.status !== "approved") { arreterApp(); return verification.afficherAttente(reg); }
    // 4. Session autorisée : la base accepte enfin de lire les profils
    verification.arreter();
    const moi = await chargerProfils();
    if (!moi) {
      toast("Ce compte n'est pas autorisé à utiliser OnlyUs.", "erreur");
      return await deconnecter();
    }
    signalerPresence();
    marquerAutorise(user);
    horsLigne = false;
    ouvrirApp(user);
  } catch (e) {
    // V0.6 : pas de réseau, mais cet appareil a été autorisé récemment pour ce compte -> données de l'appareil.
    if (estReseau(e) && await ouvrirHorsLigne(user)) return;
    arreterApp();
    $("#erreur-texte").textContent = traduireErreur(e);
    afficherEcran("erreur");
  } finally {
    enCours = false;
  }
}

function ouvrirApp(user) {
  entre = user.id;
  if (!appInitialisee) {
    home.init($("#vue-accueil"));
    chat.init($("#vue-discussion"));
    profil.init($("#vue-profil"));
    appInitialisee = true;
  }
  chat.start();
  local.demanderPersistance();   // V0.6 : application installée -> données protégées de l'effacement automatique
  local.surveillerPlace();
  notif.synchroniser();          // met à jour le mode et l'abonnement Push (jamais de demande d'autorisation ici)
  presence.demarrer();
  afficherEcran("app");
  route();
  verifierDemandes(true);
  clearInterval(minuteurDemandes);
  minuteurDemandes = setInterval(verifierDemandes, 30000);
}

// Ouverture hors connexion : seulement ce qui est DÉJÀ sur l'appareil, pour un compte dont la session est encore
// enregistrée et dont l'appareil a été vérifié comme autorisé il y a moins de 30 jours. Aucune donnée nouvelle
// n'est accessible sans le serveur (RLS) ; la vérification complète est refaite dès que le réseau revient.
async function ouvrirHorsLigne(user) {
  try {
    const a = await local.lireMeta("autorisation");
    if (!a || a.compte !== user.id || Date.now() - a.le > local.VALIDITE_HORS_LIGNE_MS) return false;
    const moi = await chargerProfilsLocaux();
    if (!moi) return false;
    horsLigne = true;
    ouvrirApp(user);
    return true;
  } catch { return false; }
}

// Réseau revenu (ou retour au premier plan) après une ouverture hors connexion : vérification complète, sans écran
// de chargement. Appareil révoqué ou session refusée entre-temps -> on sort, comme à une ouverture normale.
let repriseEnCours = false;
async function reprendreEnLigne() {
  if (!horsLigne || repriseEnCours || entre === null || !navigator.onLine) return;
  repriseEnCours = true;
  try {
    const user = state.user;
    const reg = await enregistrerSession();
    state.device = reg;
    if (reg.status === "revoked") { arreterApp(); await local.effacerCompte(user.id, "appareil révoqué"); return verification.afficherRevoque(); }
    if (!reg.email_verified || reg.status !== "approved") { horsLigne = false; return entrer(user, true); }
    const moi = await chargerProfils();
    if (!moi) { horsLigne = false; return entrer(user, true); }
    horsLigne = false;
    marquerAutorise(user);
    signalerPresence();
    notif.synchroniser();
    route();
    verifierDemandes(true);
  } catch { /* toujours hors ligne : on réessaiera */ }
  finally { repriseEnCours = false; }
}

function arreterApp() {
  entre = null;
  presence.arreter();
  chat.stop();
  clearInterval(minuteurDemandes);
  $("#pastille-profil").hidden = true;
}

function route() {
  if (entre === null) return;
  const nom = location.hash.replace(/^#\/?/, "");
  vueCourante = VUES[nom] ? nom : "accueil";
  for (const n of Object.keys(VUES)) $(`#vue-${n}`).hidden = n !== vueCourante;
  document.querySelectorAll("#nav a").forEach((a) => {
    const actif = a.dataset.vue === vueCourante;
    a.classList.toggle("actif", actif);
    actif ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current");
  });
  if (vueCourante === "discussion") $("#pastille-chat").hidden = true;
  VUES[vueCourante].show();
  presence.evaluer();
  photoNotif();
}

function sortir() {
  arreterApp();
  local.fermer();   // V0.6 : session terminée -> base locale fermée (effacée seulement si déconnexion volontaire)
  viderPhotos();
  effacerPhotoNotif();
  verification.arreter();
  reinitialiser();
  $("#pastille-chat").hidden = true;
  if (!recuperation) afficherEcran("auth");
}

// Si cet appareil est révoqué pendant que l'app est ouverte (la base bloque déjà les données)
async function verifierAppareil() {
  if (document.visibilityState !== "visible" || entre === null) return;
  if (Date.now() - dernierControle < 60000) return;
  dernierControle = Date.now();
  try {
    const s = await statutSession();
    if (s.status === "revoked") { arreterApp(); await local.effacerCompte(state.user.id, "appareil révoqué"); verification.afficherRevoque(); }
    else if (s.status !== "approved" || !s.email_verified) entrer(state.user, true);
  } catch { /* hors ligne : on ne bloque pas */ }
}

// Pastille sur « Profil » quand un nouvel appareil attend votre approbation
async function verifierDemandes(force = false) {
  if (entre === null || (!force && document.visibilityState !== "visible")) return;
  try {
    const liste = await listerAppareils();
    $("#pastille-profil").hidden = !liste.some((a) => a.status === "pending");
  } catch { /* ignore */ }
}
