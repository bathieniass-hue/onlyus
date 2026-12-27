// Profil, appareils autorisés, informations de sécurité, déconnexion.
import { attendre } from "../outils/attente.js";
import { effacerCompte } from "../outils/local-db.js";
import { sb } from "../outils/supabase.js";
import { state } from "../outils/state.js";
import { chargerProfils } from "./profiles.js";
import { listerAppareils, repondreAcces, revoquer, estCetAppareil } from "./devices.js";
import { el, toast, bloquer, traduireErreur, dateCourte, VERSION, boutonRetour } from "../outils/ui.js";
import { creerAvatar, appliquerAvatar } from "./avatar.js";
import { preparerPhoto } from "./avatar-image.js";
import { envoyerPhoto, supprimerPhoto } from "./avatar-api.js";
import { lireReglage } from "../discussion/receipts.js";
import * as reglages from "./reglages.js";
import * as chat from "../discussion/chat.js";
import { retour, couche } from "../outils/navigation.js";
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
let apercu = null;        // photo préparée (réduite, carrée) en attente de validation : { blob, url, taille }
let envoi = false;        // envoi ou suppression en cours
let sous = "";            // sous-écran affiché ("" = Profil principal)
const ENTREES = [["infos", "Modifier le profil", "Photo, pseudo, statut"], ["confidentialite", "Confidentialité", "Confirmations de lecture"],
  ["notifications", "Notifications", "Alertes et sons"], ["theme", "Thème de discussion", "Police, taille et fond"],
  ["appareils", "Appareils connectés", "Vos autres appareils"], ["securite", "Sécurité", "Protection du compte"], ["maj", "Mise à jour", "Version de l'application"]];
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
  maj: '<path d="M20 11a8 8 0 0 0-14-4L4 9m0-5v5h5M4 13a8 8 0 0 0 14 4l2-2m0 5v-5h-5"/>',
};
function iconeEntree(id) {
  const b = el("b", { class: "pr-ico", "aria-hidden": "true" });
  b.innerHTML = `<svg viewBox="0 0 24 24">${TRACES[id]}</svg>`;
  return b;
}

export function init(r) {
  racine = r;
  rendre();
  majChange(() => { if (!sous && racine.isConnected && !racine.hidden) rendre(); });   // « Nouvelle version disponible » dans la liste
  // l'état d'envoi des réglages (« en attente » / « enregistré ») suit en direct, sans redessiner la page.
  reglages.onChange(() => { if (champReglage && champReglage.isConnected) majReglage(); });
}

// la page s'affiche TOUT DE SUITE avec ce que l'appareil sait ; le serveur ne fait que la mettre à jour ensuite
// (une connexion lente ne bloque plus rien).
export function show(ecran = "") {
  sous = [...ENTREES, ...SOUS_THEME].some(([id]) => id === ecran) ? ecran : "";
  rendre();
  racine.scrollTop = 0;
  chargerAppareils();
  chargerReglage();
  if (carteNotif) carteNotif.actualiser();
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

  const form = el("form", { class: "formulaire", onsubmit: (e) => { e.preventDefault(); attendre("profil", () => enregistrer(e)); } },
    el("label", {}, "Prénom ou pseudo",
      el("input", { name: "display_name", type: "text", required: true, maxlength: "40", value: me.display_name })),
    el("label", {}, "Statut (visible par votre moitié)",
      el("input", { name: "status_text", type: "text", maxlength: "80", value: me.status_text || "", placeholder: "Ex. : en route pour le travail" })),
    el("button", { class: "btn btn-principal", type: "submit", text: "Enregistrer" }));

  avatarMoi = creerAvatar(me, "pr-photo");
  zonePhoto = el("div", { class: "photo-bloc" });
  majPhoto();

  zoneAppareils = el("ul", { class: "liste" }, el("li", { class: "discret", text: "Chargement…" }));
  const carteConfidentialite = construireConfidentialite();
  carteNotif = creerCarteNotifications();

  const contenus = {
    infos: () => [
      zonePhoto,
      el("div", { class: "pr-modif-photo" }, avatarMoi,
        boutonIcone("pr-voir", "Voir la photo en plein écran", ICONE_PHOTO, voirPhoto)),
      el("article", { class: "carte" }, form,
        el("p", { class: "discret", text: state.user.email + (me.role === "owner" ? " · propriétaire" : "") }))],
    confidentialite: () => [carteConfidentialite],
    notifications: () => [carteNotif.carte],
    theme: () => [creerMenuTheme()],
    maj: () => [creerEcranMaj()],
    ...Object.fromEntries(Object.entries(ECRANS).map(([id, ecran]) => [id, () => [ecran()]])),
    appareils: () => [
      el("article", { class: "carte" },
        el("p", { class: "discret", text:
          "5 appareils maximum par compte (10 au total). Pour quitter cet appareil-ci, utilisez « Se déconnecter » dans le Profil." }),
        zoneAppareils),
      el("div", { id: "place-invitation", class: "formulaire" })],
    securite: () => [
      el("article", { class: "carte" },
        el("h2", { text: "Sécurité" }),
        el("ul", { class: "liste-securite" },
          el("li", { text: "Connexion : mot de passe, puis code à 6 chiffres reçu par e-mail pour un appareil déjà connu." }),
          el("li", { text: "Invitation : code à 4 chiffres, à usage unique et valable 24 h, puis Valider par le propriétaire. Ni mot de passe ni code e-mail." }),
          el("li", { text: "Nouvel appareil : mot de passe, puis validation depuis un appareil autorisé. Sinon code e-mail, à confirmer ensuite par cet appareil." }),
          el("li", { text: "Les accès sont contrôlés par la base de données : une session non autorisée ne reçoit aucune donnée." })),
        el("div", { class: "note-securite", text:
          "Chiffrement de bout en bout : NON activé. Les messages sont protégés pendant le transport (HTTPS) et réservés aux deux comptes, " +
          "mais le service d'hébergement technique peut techniquement les lire." }))],
  };

  if (sous) {
    const leTheme = sous.startsWith("theme");
    const entete = el("header", { class: "sous-entete" },
      boutonRetour("Retour", () => retour(sous === "theme" || !leTheme ? "#/profil" : "#/profil/theme")),
      el("h1", { text: [...ENTREES, ...SOUS_THEME].find(([id]) => id === sous)[1] }));
    // Écrans du thème : titre + aperçu dans un bloc fixe, le réglage défile dessous.
    racine.replaceChildren(
      leTheme ? el("div", { class: "theme-fixe" }, entete, creerApercu()) : entete,
      el("div", { class: "page" }, ...contenus[sous]()));
    return;
  }
  const modifier = () => { location.hash = "#/profil/infos"; };
  racine.replaceChildren(
    el("div", { class: "page pr" },
      el("header", { class: "pr-tete" },
        boutonIcone("pr-crayon", "Modifier le profil", ICONE_CRAYON, modifier),
        el("button", { type: "button", class: "pr-identite", "aria-label": "Modifier le profil", onclick: modifier },
          creerAvatar(me, "pr-photo"), el("strong", { text: me.display_name }))),
      el("div", { class: "pr-bloc" },
      el("nav", { class: "entrees", "aria-label": "Réglages du profil" }, ...ENTREES.filter(([id]) => id !== "infos").map(([id, titre, detail]) =>
        el("a", { class: `entree entree-${id}`, href: `#/profil/${id}` }, iconeEntree(id), el("span", {}, el("strong", { text: titre }), el("small", { text: id === "maj" && majDispo() ? "Nouvelle version disponible" : detail })), el("i", { text: "›" })))),
      el("button", { class: "btn btn-secondaire", type: "button", text: "Se déconnecter", onclick: async () => {
        const oui = await confirmer({ titre: "Se déconnecter ?", texte: "Vous devrez vous reconnecter pour retrouver la discussion sur cet appareil.", bouton: "Déconnecter" });
        if (!oui) return;
        await attendre("sortie", async () => { await retirerAvantDeconnexion(); await sb.auth.signOut({ scope: "local" }); });
      } }),
      el("p", { class: "discret version", text: `OnlyUs v${VERSION}` }))));
}

const ICONE_CRAYON = '<path d="M4 20h4L19 9l-4-4L4 16zM13.500 6.500l4 4"/>';
const ICONE_PHOTO = '<rect x="3" y="5" width="18" height="14" rx="3"/><circle cx="8.500" cy="10" r="1.500"/><path d="m21 16-5-5-8 8"/>';
function boutonIcone(classe, libelle, trace, surClic) {
  const b = el("button", { type: "button", class: `pr-bouton ${classe}`, "aria-label": libelle, onclick: surClic });
  b.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${trace}</svg>`;
  return b;
}

// Photo de profil en plein écran ; toucher ou revenir en arrière la ferme.
function voirPhoto() {
  const source = avatarMoi?.querySelector("img")?.src;
  if (!source) return toast("Aucune photo de profil.", "info");
  const fermer = () => { window.removeEventListener("hashchange", fermer); vue.remove(); };
  const vue = el("div", { class: "pr-plein", role: "dialog", "aria-modal": "true", "aria-label": "Photo de profil", onclick: fermer },
    el("img", { src: source, alt: "Votre photo de profil" }),
    el("button", { type: "button", class: "pr-fermer", text: "✕", "aria-label": "Fermer" }));
  window.addEventListener("hashchange", fermer);
  couche(fermer, () => vue.isConnected);
  document.body.append(vue);
}

// ---------- Photo de profil ----------
function libererApercu() {
  if (apercu) URL.revokeObjectURL(apercu.url);
  apercu = null;
}

// Redessine la zone photo selon l'état : aperçu en attente, envoi en cours, ou simples boutons.
function majPhoto() {
  if (!zonePhoto || !state.me) return;
  appliquerAvatar(avatarMoi, state.me);
  if (avatarMoi.parentElement) avatarMoi.parentElement.hidden = Boolean(apercu);
  const aPhoto = Boolean(state.me.avatar_path);
  const champ = el("input", { type: "file", id: "champ-photo", accept: "image/jpeg,image/png,image/webp", hidden: true, onchange: choisirFichier });

  if (apercu) {
    zonePhoto.replaceChildren(...[
      el("div", { class: "photo-apercu" },
        el("img", { src: apercu.url, alt: "Aperçu de votre nouvelle photo de profil", class: "photo-ronde" }),
        el("p", { class: "discret", text: envoi ? "Envoi en cours…" : "Aperçu : voici votre nouvelle photo. Elle sera visible par votre moitié." })),
      envoi ? el("div", { class: "photo-attente", role: "status" }, el("div", { class: "spinner", "aria-hidden": "true" }), el("span", { class: "discret", text: "Envoi en cours…" })) : null,
      el("div", { class: "actions" },
        el("button", { class: "btn btn-principal btn-petit", type: "button", id: "btn-photo-valider", text: "Enregistrer la photo", disabled: envoi, onclick: () => attendre("photo", validerApercu) }),
        el("button", { class: "btn btn-secondaire btn-petit", type: "button", id: "btn-photo-annuler", text: "Annuler", disabled: envoi, onclick: annulerApercu })),
      champ].filter(Boolean));
    return;
  }
  zonePhoto.replaceChildren(...[
    envoi ? el("div", { class: "photo-attente", role: "status" }, el("div", { class: "spinner", "aria-hidden": "true" }), el("span", { class: "discret", text: "Suppression en cours…" })) : null,
    el("div", { class: "actions" },
      el("button", { class: "btn btn-secondaire btn-petit", type: "button", id: "btn-photo-choisir", disabled: envoi,
        text: aPhoto ? "Changer de photo" : "Ajouter une photo", onclick: () => champ.click() }),
      aPhoto ? el("button", { class: "btn btn-danger btn-petit", type: "button", id: "btn-photo-supprimer", disabled: envoi, text: "Supprimer la photo", onclick: () => attendre("photo", retirerPhoto) }) : null),
    champ].filter(Boolean));
}

async function choisirFichier(e) {
  const fichier = e.target.files && e.target.files[0];
  e.target.value = "";                         // permet de rechoisir le même fichier
  if (!fichier || envoi) return;
  try {
    const prete = await preparerPhoto(fichier);   // vérifications + recadrage + compression, sur le téléphone
    libererApercu();
    apercu = prete;
  } catch (err) {
    toast(traduireErreur(err), "erreur");
  }
  majPhoto();
}

function annulerApercu() {
  if (envoi) return;
  libererApercu();
  majPhoto();
}

async function validerApercu() {
  if (!apercu || envoi) return;
  envoi = true; majPhoto();
  let ok = false;
  try {
    await envoyerPhoto(apercu.blob);
    await chargerProfils();                    // la base fait foi : on relit avatar_path
    libererApercu();
    ok = true;
  } catch (err) {
    toast(traduireErreur(err), "erreur");      // l'aperçu est conservé pour réessayer
  }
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

// ---------- Confidentialité : confirmations de lecture ----------
function construireConfidentialite() {
  champReglage = el("input", { type: "checkbox", role: "switch", id: "reglage-lu", class: "interrupteur", onchange: basculerReglage });
  texteReglage = el("small", { class: "discret" });
  majReglage();
  return el("article", { class: "carte" },
    el("h2", { text: "Confidentialité" }),
    el("label", { class: "reglage", for: "reglage-lu" },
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
      ? "Activées : votre moitié voit quand vous avez lu ses messages, et vous voyez quand elle a lu les vôtres."
      : "Désactivées : vos nouvelles confirmations ne sont plus transmises, et vous ne voyez plus celles de votre moitié. Aucun message n'est supprimé.")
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

async function enregistrer(e) {
  e.preventDefault();
  const f = e.target;
  const nom = f.display_name.value.trim();
  if (!nom) return toast("Le nom ne peut pas être vide.", "erreur");
  bloquer(f, true);
  const { error } = await sb.from("profiles")
    .update({ display_name: nom, status_text: f.status_text.value.trim() || null })
    .eq("id", state.user.id);
  bloquer(f, false);
  if (error) return toast(traduireErreur(error), "erreur");
  try { await chargerProfils(); } catch { /* ignore */ }
  rendre();
  chargerAppareils();
  chargerReglage();
  if (carteNotif) carteNotif.actualiser();
  toast("Profil mis à jour.", "succes");
}

async function chargerAppareils() {
  if (!zoneAppareils) return;
  try {
    const liste = await listerAppareils();
    const autres = liste.filter((a) => !estCetAppareil(a.id));
    zoneAppareils.replaceChildren(...(autres.length ? autres.map(ligneAppareil) : [el("li", { class: "discret", text: "Aucun autre appareil connecté." })]));
  } catch (e) {
    zoneAppareils.replaceChildren(el("li", { class: "discret", text: traduireErreur(e) }));
  }
}

function ligneAppareil(a) {
  const attente = a.status === "pending" || a.a_revoir;
  const entete = el("div", { class: "haut" }, el("strong", { text: a.label }),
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
