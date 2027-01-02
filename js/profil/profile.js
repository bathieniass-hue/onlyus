// Profil, appareils autorisés, informations de sécurité, déconnexion.
import * as bibliotheque from "../discussion/bibliotheque.js";
import { attendre } from "../outils/attente.js";
import { effacerCompte } from "../outils/local-db.js";
import { sb } from "../outils/supabase.js";
import { state } from "../outils/state.js";
import { chargerProfils } from "./profiles.js";
import { listerAppareils, repondreAcces, revoquer, estCetAppareil } from "./devices.js";
import { el, toast, traduireErreur, dateCourte, VERSION, boutonRetour } from "../outils/ui.js";
import { creerAvatar, appliquerAvatar } from "./avatar.js";
import { preparerPhoto } from "./avatar-image.js";
import { icone, voirPhoto, editerTexte, recadrer } from "./editeurs.js";
import { creerEcranVerrou } from "./verrou.js";
import { envoyerPhoto, supprimerPhoto } from "./avatar-api.js";
import { lireReglage } from "../discussion/receipts.js";
import * as reglages from "./reglages.js";
import * as chat from "../discussion/chat.js";
import { retour, couche, naviguer } from "../outils/navigation.js";
import { confirmer } from "../discussion/message-menu.js";
import { creerCarteNotifications } from "./notifications-ui.js";
import { creerEcranMaj, disponible as majDispo, onChange as majChange } from "./maj.js";
import { creerApercu, creerMenuTheme, ECRANS } from "../discussion/theme-discussion.js";
import { retirerAvantDeconnexion } from "./notifications.js";

let racine;
let zoneAppareils;
let champReglage, texteReglage;
let avatarMoi = null;     // pastille ronde en haut de la carte
let zonePhoto = null;     // boutons / aperçu de la photo de profil
let envoi = false;        // envoi ou suppression en cours
let sous = "";            // sous-écran affiché ("" = Profil principal)
const ENTREES = [["infos", "Modifier le profil", "Photo, pseudo, statut"], ["confidentialite", "Confidentialité", "Confirmations de lecture"],
  ["notifications", "Notifications", "Alertes et sons"], ["theme", "Thème de discussion", "Police, taille et fond"],
  ["appareils", "Appareils connectés", "Vos autres appareils"], ["securite", "Sécurité", "Protection du compte"], ["verrouillage", "Verrouillage", "Code et empreinte"], ["musique", "Bibliothèque", "Photos et musiques"], ["maj", "Mise à jour", "Version de l'application"]];
const SOUS_THEME = [["theme-police", "Police"], ["theme-taille", "Taille des messages"]];   // écrans du thème, hors liste du profil
let carteNotif = null;    // section « Notifications » (V0.4)
// icônes des lignes du Profil (SVG fixes, aucun contenu utilisateur).
const TRACES = {
  appareils: '<rect x="7" y="3" width="10" height="18" rx="2"/><path d="M11 18h2"/>',
  infos: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
  confidentialite: '<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  notifications: '<path d="M6 16v-5a6 6 0 0 1 12 0v5l2 2H4zM10 21h4"/>',
  theme: '<path d="M12 4c5 0 9 3 9 7.500S17 19 12 19c-1 0-2-.1-3-.4L4 21l1.300-4.300C4 15.300 3 13.500 3 11.500 3 7 7 4 12 4z"/>',
  securite: '<path d="M12 3 4 6v6c0 5 3.500 8 8 9 4.500-1 8-4 8-9V6z"/>',
  verrouillage: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
  musique: '<path d="M9 18V5l11-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="17" cy="16" r="3"/>',
  maj: '<path d="M20 11a8 8 0 0 0-14-4L4 9m0-5v5h5M4 13a8 8 0 0 0 14 4l2-2m0 5v-5h-5"/>',
};
function pointSecurite(trace, titre, texte) {
  return el("li", {}, iconeEntree(trace), el("span", {}, el("strong", { text: titre }), el("small", { text: texte })));
}
function iconeEntree(id) {
  const b = el("b", { class: "pr-ico", "aria-hidden": "true" });
  b.innerHTML = `<svg viewBox="0 0 24 24">${TRACES[id]}</svg>`;
  return b;
}

// Barre du crayon : elle reste en haut et devient un bloc quand les réglages l'atteignent.
function majBarre() {
  const barre = racine?.querySelector(".pr-barre"), bloc = racine?.querySelector(".pr-bloc");
  if (barre && bloc) { const r = bloc.getBoundingClientRect(), defile = racine.scrollTop || document.scrollingElement.scrollTop;
    barre.classList.toggle("colle", defile > 0 && r.height > 0 && r.top <= barre.getBoundingClientRect().bottom); }
}

export function init(r) {
  racine = r;
  rebond();
  document.addEventListener("scroll", majBarre, { capture: true, passive: true });
  rendre();
  majChange(() => { if (!sous && racine.isConnected && !racine.hidden) rendre(); });   // « Nouvelle version disponible » dans la liste
  // l'état d'envoi des réglages (« en attente » / « enregistré ») suit en direct, sans redessiner la page.
  reglages.onChange(() => { if (champReglage && champReglage.isConnected) majReglage(); });
}

// la page s'affiche TOUT DE SUITE avec ce que l'appareil sait ; le serveur ne fait que la mettre à jour ensuite
// (une connexion lente ne bloque plus rien).
// Fin de liste : la page se soulève puis revient (seulement si elle défile).
function rebond() {
  let y0 = null;
  racine.addEventListener("touchstart", () => { y0 = null; }, { passive: true });
  racine.addEventListener("touchmove", (e) => {
    const blocs = [...racine.children], y = e.touches[0].clientY;
    const bas = racine.scrollHeight > racine.clientHeight + 2 && racine.scrollTop + racine.clientHeight >= racine.scrollHeight - 2;
    if (!blocs.length || !bas) { y0 = null; return; }
    y0 ??= y;
    for (const b of blocs) { b.style.transition = "none"; b.style.transform = y < y0 ? `translateY(${Math.max(-60, (y - y0) * 0.3)}px)` : ""; }
  }, { passive: true });
  for (const ev of ["touchend", "touchcancel"]) racine.addEventListener(ev, () => {
    for (const b of racine.children) if (b.style.transform) { b.style.transition = "transform .25s ease-out"; b.style.transform = ""; }
  }, { passive: true });
}

// L'écran ENTIER glisse (bandeau compris) : l'ancien sort pendant que le nouveau entre.
function glisser(sens, dessiner) {
  const racineDoc = document.documentElement;
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return dessiner();
  if (!document.startViewTransition) {          // navigateur ancien : seul le nouvel écran entre
    dessiner();
    racine.animate([{ transform: `translateX(${sens === "entree" ? 100 : -100}%)` }, { transform: "none" }], { duration: 200, easing: "ease-out" });
    return;
  }
  racineDoc.dataset.glisse = sens;
  const t = document.startViewTransition(dessiner);
  t.finished.finally(() => { delete racineDoc.dataset.glisse; });
}

export function show(ecran = "") {
  const avantSous = sous, niveau = (s) => (!s ? 0 : s.startsWith("theme-") ? 2 : 1);
  sous = [...ENTREES, ...SOUS_THEME].some(([id]) => id === ecran) ? ecran : "";
  const dessiner = () => {
    rendre();
    racine.scrollTop = 0;
    chargerAppareils();
    chargerReglage();
    if (carteNotif) carteNotif.actualiser();
  };
  if (avantSous !== sous) glisser(niveau(sous) >= niveau(avantSous) ? "entree" : "retour", dessiner);
  else dessiner();
  const avant = JSON.stringify(state.me);
  chargerProfils().then(() => {
    if (JSON.stringify(state.me) === avant) return;
    rendre(); chargerAppareils(); chargerReglage();
    if (carteNotif) carteNotif.actualiser();
  }).catch(() => { /* garde l'état courant */ });
}

const LIBELLES = { approved: "Autorisé", pending: "En attente", revoked: "Révoqué" };

function rendre() {
  if (!racine || !state.me) return;
  const me = state.me;

  avatarMoi = creerAvatar(me, "pr-photo");
  zonePhoto = el("div", { class: "photo-bloc" });
  majPhoto();

  zoneAppareils = el("ul", { class: "liste" }, el("li", { class: "discret", text: "Chargement…" }));
  const carteConfidentialite = construireConfidentialite();
  carteNotif = creerCarteNotifications();

  const contenus = {
    infos: () => [
      el("div", { class: "pr-modif-photo" },
        el("button", { type: "button", class: "pr-grand", "aria-label": "Photo de profil", onclick: toucherPhoto },
          avatarMoi, el("span", { class: "pr-dans" }, icone(ICONE_PHOTO)))),
      zonePhoto,
      el("div", { class: "pr-liste" },
        ligneChamp(ICONE_NOM, "Nom", me.display_name, () => modifierChamp("display_name", "Nom", 40, true)),
        ligneChamp(ICONE_STATUT, "Statut", me.status_text || "Ajouter un statut", () => modifierChamp("status_text", "Statut", 80, false)),
        el("div", { class: "pr-champ pr-fixe" }, icone(ICONE_EMAIL), el("span", {}, el("small", { text: "E-mail" }), el("strong", { text: state.user.email }))))],
    confidentialite: () => [carteConfidentialite],
    notifications: () => [carteNotif.carte],
    theme: () => [creerMenuTheme()],
    verrouillage: () => [creerEcranVerrou()],
    musique: () => [creerCarteBibliotheque()],
    maj: () => [creerEcranMaj()],
    ...Object.fromEntries(Object.entries(ECRANS).map(([id, ecran]) => [id, () => [ecran()]])),
    appareils: () => [
      el("article", { class: "carte" },
        el("p", { class: "discret", text:
          "5 appareils maximum par compte (10 au total). Pour quitter cet appareil-ci, utilisez « Se déconnecter » dans le Profil." }),
        zoneAppareils),
      el("div", { id: "place-invitation", class: "formulaire" }),
      el("p", { class: "pr-aide", text: "L'invitation permet d'ajouter un appareil. Le code est valable 24 h." })],
    securite: () => [
      el("article", { class: "carte" },
        el("ul", { class: "liste-securite" },
          pointSecurite("appareils", "Connexion", "Mot de passe, puis code par e-mail sur un appareil connu."),
          pointSecurite("notifications", "Invitation", "Code à 4 chiffres, unique, valable 24 h, validé par le propriétaire."),
          pointSecurite("appareils", "Nouvel appareil", "Mot de passe, puis validation d'un appareil autorisé, ou code e-mail."),
          pointSecurite("securite", "Accès", "La base de données refuse toute session non autorisée.")),
        el("div", { class: "note-securite", text:
          "Chiffrement de bout en bout : NON activé. Les messages sont protégés pendant le transport (HTTPS), " +
          "mais le service d'hébergement peut techniquement les lire." }))],
  };

  if (sous) {
    const leTheme = sous.startsWith("theme");
    const entete = el("header", { class: "sous-entete" },
      boutonRetour("Retour", () => retour(sous === "theme" || !leTheme ? "#/profil" : "#/profil/theme")),
      el("h1", { text: [...ENTREES, ...SOUS_THEME].find(([id]) => id === sous)[1] }));
    // Écrans du thème : titre + aperçu dans un bloc fixe, le réglage défile dessous.
    racine.replaceChildren(
      leTheme ? el("div", { class: "theme-fixe" }, entete, creerApercu()) : entete,
      el("div", { class: ["infos", "notifications"].includes(sous) ? "page pr-plat" : "page" }, ...contenus[sous]()));
    return;
  }
  const modifier = () => naviguer("#/profil/infos");
  racine.replaceChildren(
    el("div", { class: "page pr" },
      el("div", { class: "pr-barre" },
        el("button", { type: "button", class: "pr-crayon", "aria-label": "Modifier le profil", onclick: modifier }, icone(ICONE_CRAYON))),
      el("header", { class: "pr-tete" },
        el("button", { type: "button", class: "pr-identite", "aria-label": "Modifier le profil", onclick: modifier },
          creerAvatar(me, "pr-photo"), el("strong", { text: me.display_name }))),
      el("div", { class: "pr-bloc" },
      el("nav", { class: "entrees", "aria-label": "Réglages du profil" }, ...ENTREES.filter(([id]) => id !== "infos").map(([id, titre, detail]) =>
        el("a", { class: `entree entree-${id}`, href: `#/profil/${id}` }, iconeEntree(id), el("span", {}, el("strong", { text: titre }), el("small", { text: id === "maj" && majDispo() ? "Nouvelle version disponible" : detail })), el("i", { text: "›" })))),
      el("button", { class: "btn btn-secondaire", type: "button", text: "Se déconnecter", onclick: async () => {
        const oui = await confirmer({ titre: "Se déconnecter ?", texte: "Cet appareil devra être de nouveau autorisé pour retrouver la discussion.", bouton: "Déconnecter" });
        if (!oui) return;
        await attendre("sortie", async () => { await retirerAvantDeconnexion(); await sb.rpc("quitter_appareil"); await sb.auth.signOut({ scope: "local" }); });
      } }),
      el("p", { class: "discret version", text: `OnlyUs v${VERSION}` }))));
  majBarre();
}

const ICONE_CRAYON = '<path d="M4 20h4L19 9l-4-4L4 16zM13.500 6.500l4 4"/>';
const ICONE_PHOTO = '<path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.500"/>';
const ICONE_NOM = '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>';
const ICONE_STATUT = '<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.500v.1"/>';
const ICONE_EMAIL = '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/>';
const champPhoto = el("input", { type: "file", accept: "image/jpeg,image/png,image/webp", onchange: choisirFichier });

const ligneChamp = (trace, nom, valeur, faire) => el("button", { type: "button", class: "pr-champ", onclick: faire },
  icone(trace), el("span", {}, el("small", { text: nom }), el("strong", { text: valeur })), el("i", { text: "›", "aria-hidden": "true" }));

function modifierChamp(colonne, titre, max, obligatoire) {
  editerTexte({ titre, valeur: state.me[colonne] || "", max, obligatoire, enregistrer: (v) => attendre("profil", () => enregistrer(colonne, v)) });
}

function toucherPhoto() {
  if (envoi) return;
  const source = avatarMoi?.querySelector("img")?.src;
  if (!source) return champPhoto.click();
  voirPhoto(source, { changer: () => champPhoto.click(), supprimer: () => attendre("photo", retirerPhoto) });
}

// ---------- Photo de profil ----------
// Indique l'envoi ou la suppression en cours sous la photo.
function majPhoto() {
  if (!zonePhoto || !state.me) return;
  appliquerAvatar(avatarMoi, state.me);
  zonePhoto.replaceChildren(...(envoi ? [el("p", { class: "discret pr-etat", role: "status", text: "Mise à jour de la photo…" })] : []));
}

async function choisirFichier(e) {
  const fichier = e.target.files && e.target.files[0];
  e.target.value = "";                         // permet de rechoisir le même fichier
  if (!fichier || envoi) return;
  recadrer(fichier, (blob) => attendre("photo", () => envoyerCadrage(blob)));
}

async function envoyerCadrage(blob) {
  if (envoi) return;
  envoi = true; majPhoto();
  let ok = false, prete = null;
  try {
    prete = await preparerPhoto(blob);         // vérifications + compression, sur le téléphone
    await envoyerPhoto(prete.blob);
    await chargerProfils();                    // la base fait foi : on relit avatar_path
    ok = true;
  } catch (err) {
    toast(traduireErreur(err), "erreur");
  }
  if (prete) URL.revokeObjectURL(prete.url);
  envoi = false; majPhoto();
  if (ok) toast("Photo de profil mise à jour.", "succes");
}

async function retirerPhoto() {
  if (envoi || !confirm("Supprimer votre photo de profil ? Vous reviendrez à l'initiale de votre prénom.")) return;
  envoi = true; majPhoto();
  let ok = false;
  try {
    await supprimerPhoto();
    await chargerProfils();
    ok = true;
  } catch (err) {
    toast(traduireErreur(err), "erreur");
  }
  envoi = false; majPhoto();
  if (ok) toast("Photo de profil supprimée.", "succes");
}

// ---------- Bibliothèque : ajout des photos et musiques (réglages propres à ce téléphone) ----------
function creerCarteBibliotheque() {
  const ligne = (nom, titre, detail) => {
    const champ = el("input", { type: "checkbox", role: "switch", id: `reglage-biblio-${nom}`, class: "interrupteur",
      onchange: () => bibliotheque.regler(nom, champ.checked) });
    champ.checked = bibliotheque.reglages()[nom];
    return el("label", { class: "reglage", for: champ.id }, iconeEntree("musique"),
      el("span", { class: "reglage-texte" }, el("strong", { text: titre }), el("small", { class: "discret", text: detail })), champ);
  };
  return el("article", { class: "carte" },
    ligne("autoPhotos", "Ajouter les photos reçues", "Les nouvelles vont directement dans mes Souvenirs."),
    ligne("enregistrerPhotos", "Ajouter les photos enregistrées", "« Télécharger » une photo l’ajoute aussi à mes Souvenirs."),
    ligne("auto", "Ajouter les musiques reçues", "Les nouvelles vont directement dans ma Musique."),
    ligne("enregistrer", "Ajouter les musiques enregistrées", "« Télécharger » une musique l’ajoute aussi à ma Musique."));
}

// ---------- Confidentialité : confirmations de lecture ----------
function construireConfidentialite() {
  champReglage = el("input", { type: "checkbox", role: "switch", id: "reglage-lu", class: "interrupteur", onchange: basculerReglage });
  texteReglage = el("small", { class: "discret" });
  majReglage();
  return el("article", { class: "carte" },
    el("label", { class: "reglage", for: "reglage-lu" }, icone('<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>'),
      el("span", { class: "reglage-texte" }, el("strong", { text: "Confirmations de lecture" }), texteReglage),
      champReglage));
}

function majReglage() {
  if (!champReglage) return;
  const actif = reglages.lire("lecture");
  champReglage.checked = actif;
  champReglage.disabled = false;
  texteReglage.textContent =
    (actif
      ? "Chacun voit quand l'autre a lu ses messages."
      : "Personne ne voit plus quand l'autre a lu.")
    + (reglages.enAttente() ? " (Enregistré sur cet appareil, envoi à votre compte en attente.)" : "");
}

// Lecture du serveur en arrière-plan : met à jour l'appareil sauf si le réglage vient d'être modifié ici.
async function chargerReglage() {
  const debut = Date.now();
  try {
    const v = await lireReglage();
    if (reglages.recevoirServeur("lecture", v, debut)) chat.reglageChange(v);
  } catch { /* connexion absente ou lente : réglage de l'appareil conservé */ }
  majReglage();
}

// appliqué et enregistré sur l'appareil tout de suite (même sans connexion), puis envoyé au compte.
function basculerReglage(e) {
  const voulu = e.target.checked;
  reglages.modifier("lecture", voulu);
  chat.reglageChange(voulu);
  toast(voulu ? "Confirmations de lecture activées." : "Confirmations de lecture désactivées.", "succes");
  majReglage();
}

async function enregistrer(colonne, valeur) {
  const { error } = await sb.from("profiles").update({ [colonne]: valeur || null }).eq("id", state.user.id);
  if (error) { toast(traduireErreur(error), "erreur"); return false; }
  try { await chargerProfils(); } catch { /* ignore */ }
  rendre();
  chargerAppareils();
  chargerReglage();
  if (carteNotif) carteNotif.actualiser();
  toast("Profil mis à jour.", "succes");
  return true;
}

async function chargerAppareils() {
  if (!zoneAppareils) return;
  try {
    const liste = await listerAppareils();
    const autres = liste.filter((a) => !estCetAppareil(a.id));
    const ici = liste.find((a) => estCetAppareil(a.id));
    zoneAppareils.replaceChildren(
      el("li", { class: "appareil" }, el("div", { class: "haut" }, iconeEntree("appareils"), el("strong", { text: ici?.label || "Cet appareil" }), el("span", { class: "badge ok", text: "Cet appareil" })),
        el("span", { class: "discret", text: "Actif maintenant" })),
      ...(autres.length ? autres.map(ligneAppareil) : [el("li", { class: "appareil discret", text: "Aucun autre appareil connecté." })]));
  } catch (e) {
    zoneAppareils.replaceChildren(el("li", { class: "discret", text: traduireErreur(e) }));
  }
}

function ligneAppareil(a) {
  const attente = a.status === "pending" || a.a_revoir;
  const entete = el("div", { class: "haut" }, iconeEntree("appareils"), el("strong", { text: a.label }),
    el("span", { class: `badge ${attente ? "pending" : a.status}`, text: a.a_revoir ? "À confirmer" : LIBELLES[a.status] || a.status }));

  if (attente) {
    return el("li", { class: "appareil" }, entete, el("div", { class: "actions" },
      el("button", { class: "btn btn-principal btn-petit", type: "button", text: "Valider", onclick: () => attendre("appareil", () => repondre(a, true)) }),
      el("button", { class: "btn btn-danger btn-petit", type: "button", text: "Refuser", onclick: () => attendre("appareil", () => repondre(a, false)) })));
  }
  return el("li", { class: "appareil" }, entete,
    el("span", { class: "discret", text: `vu ${dateCourte(a.last_seen_at)}` }),
    el("div", { class: "actions" },
      el("button", { class: "btn btn-danger btn-petit", type: "button", text: "Révoquer", onclick: () => retirer(a, false) })));
}

async function repondre(a, accepter) {
  try {
    const fait = await repondreAcces(a.id, accepter);
    toast(!fait ? "Cette demande n'est plus valable." : accepter ? "Appareil validé." : "Appareil refusé.", fait ? "succes" : "erreur");
  } catch (e) { toast(traduireErreur(e), "erreur"); }
  chargerAppareils();
}

async function retirer(a, refus) {
  const moi = estCetAppareil(a.id);
  const question = refus ? "Refuser cette demande ?"
    : moi ? "Révoquer CET appareil ? Vous serez déconnecté·e." : "Révoquer cet appareil ?";
  if (!confirm(question)) return;
  try {
    const r = await attendre("appareil", () => revoquer(a.id));
    if (r === undefined) return;
    if (r === "last_device") return toast("Impossible : c'est le dernier appareil autorisé de ce compte.", "erreur");
    if (r === "revoked" && moi) {   // appareil révoqué = raison explicite d'effacer ses données locales
      await effacerCompte(state.user.id, "appareil révoqué");
      return sb.auth.signOut({ scope: "local" });
    }
    toast(r === "revoked" ? (refus ? "Demande refusée." : "Appareil révoqué.") : "Appareil introuvable.", r === "revoked" ? "succes" : "erreur");
  } catch (e) {
    toast(traduireErreur(e), "erreur");
  }
  chargerAppareils();
}
