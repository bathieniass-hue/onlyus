// Point d'entrée : session -> appareil -> code e-mail -> approbation -> application.
// L'ACCÈS aux données est décidé par la base (RLS). Ces écrans ne servent qu'à guider :
// contourner le frontend ne donne accès à rien.
import { animerChargement } from "./outils/chargement.js";
import { rattacher } from "./connexion/invitation.js";
import { conversationOuverte, CONVERSATION, naviguer, armerRetour } from "./outils/navigation.js";
import { sb, configOk, cleRefusee, sessionEnregistree, sessionConnue, restaurerSession, sauvegarderSession, effacerSecours, sortieVolontaire, acquitterSortie } from "./outils/supabase.js";
import { $, afficherEcran, toast, traduireErreur, couleurBarre } from "./outils/ui.js";
import { appliquerFond } from "./discussion/fond-discussion.js";
import * as partage from "./discussion/theme-partage.js";
import { rafraichirFond } from "./profil/maj.js";
import * as ecrit from "./discussion/ecrit.js";
import { state, reinitialiser } from "./outils/state.js";
import { chargerProfils, chargerProfilsLocaux } from "./profil/profiles.js";
import * as local from "./outils/local-db.js";
import * as reglages from "./profil/reglages.js";
import { enregistrerSession, statutSession, signalerPresence, listerAppareils, estCetAppareil } from "./profil/devices.js";
import * as auth from "./connexion/auth.js";
import * as verification from "./connexion/verification.js";
import * as home from "./outils/home.js";
import * as chat from "./discussion/chat.js";
import * as profil from "./profil/profile.js";
import { initPWA } from "./outils/pwa.js";
import { viderPhotos } from "./profil/avatar.js";
import { demarrerVerrou } from "./profil/verrou.js";
import * as notif from "./profil/notifications.js";
import * as presence from "./discussion/presence.js";
import { actualiserPhotoNotif, effacerPhotoNotif } from "./profil/notif-photo.js";
import { initViewport } from "./outils/viewport.js";
import { confirmer } from "./discussion/message-menu.js";
// Chargés dès le démarrage : sinon, pendant une mise à jour, la page en cours pourrait recevoir leur nouvelle version.
import "./discussion/gif.js";
import "./discussion/sticker-video.js";

demarrerVerrou();

window.__onlyusPret = true;   // tous les fichiers sont chargés (sinon js/secours.js propose la réparation)
initViewport();   // mise en page suivant la zone réellement visible (clavier iPhone)
animerChargement($("#duo-chargement"));
initPWA();

const VUES = { accueil: home, discussion: chat, profil };
let vueCourante = "accueil";
let entre = null;          // id de l'utilisateur dont l'application est ouverte
let enCours = false;       // entrée en cours
let recuperation = /type=recovery/.test(location.hash); // lien « mot de passe oublié »
let appInitialisee = false;
let dernierControle = 0;
let minuteurDemandes = null;
let horsLigne = false;     // V0.6/V0.7 : application ouverte sur les données de l'appareil, pas encore revérifiée auprès du serveur
let demarrageLocal = Promise.resolve(false);   // ouverture immédiate depuis l'appareil (voir ouvrirDepuisAppareil)
let minuteurReprise = null;
let minuteurErreur = null;

// erreur de réseau (aucune réponse du serveur), à distinguer d'un refus du serveur.
const estReseau = (e) => !navigator.onLine || (Boolean(e) && !e.code && /Failed to fetch|NetworkError|Load failed|fetch|réseau|connexion/i.test(e.message || String(e)));
const marquerAutorise = (user) => {
  local.retenirCompte(user);   // à la prochaine ouverture, l'application s'affiche tout de suite depuis l'appareil
  return local.ecrireMeta("autorisation", { compte: user.id, le: Date.now() });
};

// Déconnexion de CET appareil uniquement (le défaut « global » couperait aussi l'autre appareil).
const deconnecter = async () => {
  await notif.retirerAvantDeconnexion();     // retire la présence puis l'abonnement Push de CET appareil
  return sb.auth.signOut({ scope: "local" });
};
// les boutons « Se déconnecter » demandent d'abord confirmation (Déconnecter / Annuler).
const deconnecterConfirme = async () => {
  const oui = await confirmer({ titre: "Se déconnecter ?", texte: "Vous devrez vous reconnecter pour utiliser OnlyUs sur cet appareil.", bouton: "Déconnecter" });
  if (oui) await deconnecter();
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
    deconnecter: deconnecterConfirme,
  });
  $("#btn-erreur-reessayer").addEventListener("click", async () => {
    const { data } = await sb.auth.getSession();
    data.session ? entrer(data.session.user, true) : sansSession();
  });
  $("#btn-erreur-quitter").addEventListener("click", deconnecterConfirme);
  window.addEventListener("hashchange", route);
  chat.onIncoming((msg) => {
    if (!conversationOuverte()) $("#pastille-chat").hidden = false;
    notif.messageEntrant(msg, conversationOuverte());
  });
  notif.ecouterOuverture(() => { naviguer(CONVERSATION); });
  notif.initVisibilite();
  // présence côté serveur (pas de notification système pour ce qu'on voit déjà à l'écran)
  presence.configurer({
    vue: () => (entre === null ? null : conversationOuverte() ? "discussion" : "app"),
    connecte: chat.tempsReelConnecte,
  });
  chat.onConnexion(() => presence.evaluer());
  notif.onChange(photoNotif);
  document.addEventListener("visibilitychange", () => { verifierAppareil(); verifierDemandes(); reprendreEnLigne(); });
  window.addEventListener("online", () => { reprendreEnLigne(); relancerSession(); });

  // si cet appareil a déjà une session et une autorisation récente, l'application s'ouvre TOUT DE SUITE sur ses
  // données (aucune attente du réseau, même très lent) ; la vérification auprès du serveur se fait ensuite en arrière-plan.
  demarrageLocal = ouvrirDepuisAppareil();

  sb.auth.onAuthStateChange((evenement, session) => {
    if (evenement === "PASSWORD_RECOVERY") { recuperation = true; return afficherEcran("nouveau-mdp"); }
    if (evenement === "SIGNED_OUT") {
      // déconnexion voulue -> connexion. Sinon (mauvaise connexion...) : on vérifie avant, jamais d'écran de connexion par erreur.
      const voulue = sortieVolontaire();
      acquitterSortie();
      return setTimeout(voulue ? sortir : verifierSortie, 0);
    }
    if (session && (evenement === "INITIAL_SESSION" || evenement === "SIGNED_IN" || evenement === "TOKEN_REFRESHED")) sauvegarderSession(session);
    if (evenement === "SIGNED_IN") acquitterSortie();
    if (evenement === "INITIAL_SESSION" || evenement === "SIGNED_IN") {
      // setTimeout : évite d'appeler Supabase à l'intérieur du callback (recommandation officielle)
      if (!session) return setTimeout(sansSession, 0);
      if (recuperation) return afficherEcran("nouveau-mdp");
      setTimeout(() => apresSession(session.user), 0);
    }
  });
}

// Aucune session renvoyée. Si elle est toujours enregistrée sur l'appareil, ce n'est PAS une déconnexion (Supabase n'a
// simplement pas pu la rafraîchir : réseau absent ou lent) -> jamais la page de connexion. Une session réellement refusée
// est effacée par Supabase, qui envoie alors SIGNED_OUT.
async function sansSession() {
  await demarrageLocal;
  if (!sessionConnue()) return entre !== null ? sortir() : afficherEcran("auth");
  if (entre !== null) return;   // application ouverte depuis l'appareil : reprendreEnLigne réessaie tout seul
  // Session connue mais non renvoyée : on tente la copie de secours, puis l'ouverture depuis l'appareil.
  if (!sessionEnregistree()) {
    const r = await restaurerSession();
    if (r === "ok") return;   // SIGNED_IN suit : parcours normal
    if (r === "refuse") return sortir();
  }
  if (entre === null && await ouvrirDepuisAppareil()) { horsLigne = true; minuteurReprise = setTimeout(reprendreEnLigne, REPRISE_RELANCE_MS); return; }
  connexionFaible();
}

// Écran « connexion trop faible » : jamais la page de connexion. Nouvel essai automatique toutes les 8 s et au retour du réseau.
function connexionFaible() {
  $("#erreur-texte").textContent = "Connexion trop faible pour le moment. Vous restez connecté : nouvel essai automatique.";
  afficherEcran("erreur");
  clearTimeout(minuteurErreur);
  minuteurErreur = setTimeout(relancerSession, 8000);
}
async function relancerSession() {
  if (entre !== null || enCours || document.body.dataset.ecran !== "erreur" || !sb) return;
  const { data } = await sb.auth.getSession();
  data.session ? entrer(data.session.user, true) : sansSession();
}

// Supabase a perdu la session sans que ce soit voulu : on la rétablit ; seul un refus explicite du serveur déconnecte.
async function verifierSortie() {
  if (recuperation || !local.dernierCompte()) return sortir();
  const r = await restaurerSession();
  if (r === "ok") return;
  if (r === "refuse") return sortir();
  if (entre === null) { await demarrageLocal; if (entre === null) sansSession(); return; }
  if (!horsLigne) { horsLigne = true; clearTimeout(minuteurReprise); minuteurReprise = setTimeout(reprendreEnLigne, REPRISE_RELANCE_MS); }
}

// Le serveur a confirmé la session. Si l'application est déjà ouverte depuis l'appareil : on la revérifie sans rien
// interrompre ; sinon (première connexion, appareil à autoriser…) : parcours complet.
async function apresSession(user) {
  await demarrageLocal;
  if (entre !== null && entre !== user.id) { arreterApp(); reinitialiser(); }   // autre compte que celui rouvert depuis l'appareil
  if (entre === user.id) {
    state.user = user;
    if (horsLigne) reprendreEnLigne();
    return;
  }
  entrer(user);
}

// ouverture immédiate depuis l'appareil. Conditions : une session est enregistrée sur l'appareil, ce compte y a
// été autorisé il y a moins de 30 jours et ses profils sont gardés localement. Sinon : parcours normal.
function ouvrirDepuisAppareil() {
  const dernier = local.dernierCompte();
  if (!dernier || recuperation || !sessionConnue()) return Promise.resolve(false);
  return (async () => {
    if (enCours || entre !== null) return false;
    enCours = true;
    const user = { id: dernier.id, email: dernier.email };
    try {
      state.user = user;
      reglages.ouvrir(user.id);
      await local.ouvrir(user.id);
      if (await ouvrirHorsLigne(user)) return true;
      reglages.fermer();
      state.user = null;
      return false;
    } catch {
      reglages.fermer();
      state.user = null;
      return false;
    } finally {
      enCours = false;
    }
  })();
}

async function entrer(user, forcer = false) {
  if (enCours || (entre === user.id && !forcer)) return;
  enCours = true;
  try {
    afficherEcran("chargement");
    state.user = user;
    reglages.ouvrir(user.id);      // réglages de CE compte, lus sur l'appareil (instantané)
    await local.ouvrir(user.id);   // base locale de CE compte (sans effet si indisponible)
    // 1. Lier la session à cet appareil (la base applique la limite de 5 appareils)
    let reg = await enregistrerSession();
    // Entrée par invitation : le code remplace le code e-mail, puis on attend la validation
    if (!reg.email_verified && reg.status === "pending" && await rattacher()) reg = await enregistrerSession();
    state.device = reg;
    if (reg.status === "revoked") { arreterApp(); await local.effacerCompte(user.id, "appareil révoqué"); return verification.afficherRevoque(); }
    // 2. Code e-mail : appareil déjà connu, tout premier appareil, ou choisi depuis l'écran d'attente
    if (!reg.email_verified && (reg.status !== "pending" || reg.first_device || verification.choisiParCode())) { arreterApp(); return verification.afficherCode(reg); }
    // 3. Nouvel appareil : validation depuis un appareil déjà autorisé
    if (reg.status !== "approved") { arreterApp(); verification.afficherAttente(reg);
      if (localStorage.getItem("onlyus-invitee")) $("#appareil-texte").textContent = "Votre demande est envoyée. Dès qu'elle sera validée, vous entrerez directement, même si vous fermez l'application.";
      return; }
    // 4. Session autorisée : la base accepte enfin de lire les profils
    verification.arreter();
    verification.oublierChoix();
    localStorage.removeItem("onlyus-invitee");   // validée : le texte d'attente redevient normal
    const moi = await chargerProfils();
    if (!moi) {
      // Sans session active (rafraîchissement impossible), une réponse vide ne prouve rien : on ne déconnecte pas.
      if (!(await sb.auth.getSession()).data.session) throw new TypeError("Failed to fetch : session non rafraîchie");
      toast("Ce compte n'est pas autorisé à utiliser OnlyUs.", "erreur");
      return await deconnecter();
    }
    signalerPresence();
    marquerAutorise(user);
    horsLigne = false;
    ouvrirApp(user);
  } catch (e) {
    // pas de réseau, mais cet appareil a été autorisé récemment pour ce compte -> données de l'appareil.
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
  appliquerFond().then(() => partage.demarrer(user.id));
  ecrit.demarrer(user.id);
  rafraichirFond();
  local.demanderPersistance();   // application installée -> données protégées de l'effacement automatique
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
    clearTimeout(minuteurReprise);
    minuteurReprise = setTimeout(reprendreEnLigne, REPRISE_RELANCE_MS);   // au cas où le réseau revient sans événement
    return true;
  } catch { return false; }
}

// Vérification complète auprès du serveur d'une application ouverte depuis l'appareil (V0.7 : dès l'ouverture, en
// arrière-plan ; V0.6 : réseau revenu). Sans écran de chargement. Appareil révoqué ou session refusée -> on sort,
// comme à une ouverture normale. Réseau absent ou lent -> on réessaiera tout seul.
let repriseEnCours = false;
const REPRISE_RELANCE_MS = 15000;
async function reprendreEnLigne() {
  if (!horsLigne || repriseEnCours || entre === null || !navigator.onLine) return;
  repriseEnCours = true;
  clearTimeout(minuteurReprise);
  try {
    const user = state.user;
    if (!(await sb.auth.getSession()).data.session) {
      const r = await restaurerSession();   // copie de secours avant de conclure quoi que ce soit
      if (r === "refuse") { horsLigne = false; return sortir(); }
      if (r !== "ok") throw new TypeError("Failed to fetch : session non rafraîchie");
    }
    const reg = await enregistrerSession();
    state.device = reg;
    if (reg.status === "revoked") { horsLigne = false; arreterApp(); await local.effacerCompte(user.id, "appareil révoqué"); return verification.afficherRevoque(); }
    if (!reg.email_verified || reg.status !== "approved") { horsLigne = false; return entrer(user, true); }
    const moi = await chargerProfils();
    if (!moi) { horsLigne = false; return entrer(user, true); }
    horsLigne = false;
    marquerAutorise(user);
    signalerPresence();
    notif.synchroniser();
    route();
    verifierDemandes(true);
  } catch (e) {
    if (/session invalide|compte non autorisé|appareil|42501|JWT/i.test((e && (e.message || e.code)) || "")) { horsLigne = false; entrer(state.user, true); }   // refus du serveur
    else minuteurReprise = setTimeout(reprendreEnLigne, REPRISE_RELANCE_MS);   // réseau absent ou lent : on réessaiera
  } finally { repriseEnCours = false; }
}

function arreterApp() {
  entre = null;
  presence.arreter();
  partage.arreter();
  ecrit.arreter();
  chat.stop();
  clearInterval(minuteurDemandes);
  $("#pastille-profil").hidden = true;
}

function route() {
  if (entre === null) return;
  armerRetour();   // bouton Retour du téléphone (voir navigation.js)
  const [nom, sous = ""] = location.hash.replace(/^#\/?/, "").split("/");
  vueCourante = VUES[nom] ? nom : "accueil";
  document.body.classList.toggle("sans-nav", vueCourante === nom && sous !== "");   // écrans secondaires : pas de barre du bas
  for (const n of Object.keys(VUES)) $(`#vue-${n}`).hidden = n !== vueCourante;
  $("#nav").dataset.actif = vueCourante;   // position de la case de sélection (voir .nav::before)
  document.querySelectorAll("#nav a").forEach((a) => {
    const actif = a.dataset.vue === vueCourante;
    a.classList.toggle("actif", actif);
    actif ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current");
  });
  if (conversationOuverte()) $("#pastille-chat").hidden = true;
  VUES[vueCourante].show(sous);
  document.body.dataset.vue = vueCourante;
  couleurBarre(vueCourante === "accueil" || (vueCourante === "profil" && !sous) || vueCourante === "discussion" && sous !== "conversation" ? "#0b6fe0" : vueCourante === "discussion" ? "#ffffff" : "#e0f2fe");   // barre du téléphone fondue avec l'écran
  presence.evaluer();
  photoNotif();
}

function sortir() {
  effacerSecours();
  localStorage.removeItem("onlyus-invitee");
  arreterApp();
  horsLigne = false;
  clearTimeout(minuteurReprise);
  local.oublierCompte();   // session terminée -> plus d'ouverture directe tant qu'on ne s'est pas reconnecté
  reglages.fermer();
  local.fermer();   // session terminée -> base locale fermée (effacée seulement si déconnexion volontaire)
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
    if ((await statutSession()).status === "revoked") return entrer(state.user, true);   // refusé ou retiré : on sort
    const liste = await listerAppareils();
    $("#pastille-profil").hidden = !liste.some((a) => !estCetAppareil(a.id) && (a.status === "pending" || a.a_revoir));
  } catch { /* ignore */ }
}
