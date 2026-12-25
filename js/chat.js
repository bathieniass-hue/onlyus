// Discussion privée : envoi optimiste, temps réel, rattrapage après coupure.
// Rappel : les messages sont en CLAIR côté serveur (pas de chiffrement de bout en bout en V0.1).
import * as ecrit from "./ecrit.js";
import { ouvrirFenetreTheme } from "./fenetre-theme.js";
import { ouvrirVolet } from "./volet.js";
import { creerSelecteur } from "./emoji.js";
import { creerPieces } from "./pieces.js";
import * as stickers from "./stickers.js";
import { retour, conversationOuverte, CONVERSATION, naviguer, couche } from "./navigation.js";
import { sb } from "./supabase.js";
import { state } from "./state.js";
import { el, toast, traduireErreur, heure, jour, boutonRetour, signalerReseau, reseauRetabli, avecEmojis } from "./ui.js";
import { appliquerAvatar } from "./avatar.js";
import { chargerProfils } from "./profiles.js";
import { lireReglage, marquerLu, lireConfirmations, marquerDistribue, lireDistributions } from "./receipts.js";
import * as local from "./local-db.js";
import * as reglages from "./reglages.js";
import * as menu from "./message-menu.js";
import { creerBarre, activerGlissement } from "./selection.js";
import * as photos from "./photos.js";
import * as video from "./video.js";
import { images } from "./coupe.js";
import { duo } from "./mascottes.js";

const choisis = new Set();   // V0.10 : ids des messages sélectionnés (mémoire seulement)
let avalerClic = false;      // le « clic » qui suit un appui long ne doit pas désélectionner

const PAGE = 40;
const COLONNES_BASE = "id, sender_id, body, created_at, reply_to, deleted_at";
const COLONNES_PHOTO = COLONNES_BASE + ", media_path, media_w, media_h";   // V0.11 : photos dans la discussion (supabase/chat_photos.sql)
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
const imgs = new Map();   // id du message -> <img> déjà chargée (la liste est reconstruite souvent : la photo ne clignote pas)
const msgs = new Map(); // id -> { id, sender_id, body, created_at, statut: 'envoi'|'ok'|'echec', lu: boolean, distribue: boolean }
let reglageActif = true;   // MES confirmations de lecture (la base applique le réglage ; ici : affichage seulement)
let dernierMarque = null;  // dernier message de l'autre déjà signalé comme vu
let marquageEnCours = false, marquageRelance = false;
let minuteurLectures = null;
let dernierDistribue = null;  // V0.5 : dernier message de l'autre déjà signalé comme arrivé sur cet appareil
let distribEnCours = false, distribRelance = false;
const ecouteurs = { change: new Set(), entrant: new Set() };
let ui = {};
let canal = null;
let connecte = false;      // temps réel réellement abonné (V0.4.1 : condition de la présence côté serveur)
const ecouteursConnexion = new Set();
let demarre = false;
let plusAnciens = true;
let initDone = false;
// V0.6 : cache local persistant (voir local-db.js). Supabase reste la référence ; le cache n'est qu'une copie.
const aSauver = new Set();
// V0.9 : actions sur les messages
const masques = new Set();        // « supprimé pour moi » : ids masqués sur CE téléphone uniquement (IndexedDB). Jamais envoyé ni relu depuis le serveur.
const epingles = new Map();       // id -> { pinned, changed_at } : épingles COMMUNES, dernier état confirmé par le serveur
const actions = new Map();        // cle -> action en attente de confirmation du serveur (une seule par type et message : jamais de doublon)
const parentsExt = new Map();     // id -> message d'origine d'une réponse, quand il est plus ancien que ce qui est affiché
const parentsEssayes = new Set();
let reponseA = null;              // id du message auquel on est en train de répondre
let actionsEnCours = false, actionsRelance = false;
let derniereOuverture = 0;        // évite qu'un appui long soit pris pour un toucher
const MAX_ESSAIS_ACTION = 6;       // erreurs serveur répétées (hors réseau) avant d'abandonner proprement
let minuteurSauvegarde = null;
const envoisEnVol = new Set();
let ecouteReseau = false;
const PAGES_RATTRAPAGE = 25;   // au plus 25 x 200 messages rattrapés d'un coup après une longue absence

export const onChange = (fn) => ecouteurs.change.add(fn);
export const onIncoming = (fn) => ecouteurs.entrant.add(fn);
export const tempsReelConnecte = () => connecte;
export const onConnexion = (fn) => ecouteursConnexion.add(fn);
function majConnexion(etat) { if (etat === connecte) return; connecte = etat; ecouteursConnexion.forEach((f) => f(etat)); }
const notifier = () => ecouteurs.change.forEach((f) => f());

const ms = (m) => Date.parse(m.created_at);
const rangs = new Map(); // id -> heure d'écriture : la place d'un message envoyé d'ici ne bouge plus à la confirmation
const rang = (m) => rangs.get(m.id) ?? ms(m);
// Seuls les messages qui viennent d'arriver s'animent ; un réaffichage reprend l'animation où elle en était.
const apparus = new Map(); // id -> heure de première apparition
function animerNouveaux() {
  const premier = !apparus.size, maintenant = Date.now();
  for (const li of ui.liste.querySelectorAll("li.msg[data-id]")) {
    const id = li.dataset.id, m = msgs.get(id);
    if (!apparus.has(id)) apparus.set(id, !premier && m && maintenant - ms(m) < 60_000 ? maintenant : 0);
    const age = maintenant - apparus.get(id);
    if (age < 900) { li.classList.add("neuf"); li.style.setProperty("--age", `-${age}ms`); }
  }
}

const triees = () => {
  for (const m of msgs.values()) if (m.statut !== "ok" && !rangs.has(m.id)) rangs.set(m.id, ms(m));
  return [...msgs.values()].sort((a, b) => rang(a) - rang(b) || (a.id < b.id ? -1 : 1));
};
export function dernierMessage() {
  const l = triees().filter((m) => !masques.has(m.id));   // V0.10.4 : un message supprimé pour tous reste visible (« Message supprimé »)
  return l.length ? l[l.length - 1] : null;
}

// Fusionne une ligne serveur ; renvoie true si le message était inconnu.
function fusionner(row) {
  const prec = msgs.get(row.id);
  // V0.9 : une suppression ne recule jamais (ni par un rattrapage tardif, ni tant que le serveur n'a pas confirmé la mienne).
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
    lu: reglageActif && Boolean(r.lu), distribue: Boolean(r.distribue) });
  return true;
}

// ---------- V0.6 : sauvegarde locale (groupée, jamais bloquante) ----------
// Écriture immédiate, regroupée (un chargement de 200 messages = une seule transaction) : rien n'attend dans
// la mémoire si le téléphone ferme brutalement l'application.
function aSauvegarder(id) {
  aSauver.add(id);
  if (!minuteurSauvegarde) { minuteurSauvegarde = true; queueMicrotask(sauvegarder); }
}
async function sauvegarder() {
  minuteurSauvegarde = null;
  const liste = [...aSauver].map((id) => msgs.get(id)).filter((m) => m && m.statut === "ok");
  aSauver.clear();
  if (!liste.length) return true;
  return (await local.enregistrerMessages(liste)) !== null;   // false : écriture impossible (le curseur ne doit pas avancer)
}

// V0.8.1 : curseur de rattrapage = date du dernier message dont TOUS les précédents sont déjà reçus ET écrits sur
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
  // V0.9 : masquages, épingles et actions en attente sont lus AVANT le premier affichage (rien ne « clignote » ni ne réapparaît).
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
  if (n) { plusAnciens = true; rendre({ versBas: true }); notifier(); }
  return cache.length;
}

function signalerEntrants(rows) {
  for (const r of rows) {
    if (r.sender_id !== state.me.id) ecouteurs.entrant.forEach((f) => f(r));
  }
}

// ---------- Interface ----------
export function init(racine) {
  if (initDone) return;
  initDone = true;

  ui.avatar = el("div", { class: "avatar petit" });
  ui.nom = el("strong");
  ui.point = el("span", { class: "point" });
  ui.statut = el("span", { text: "Connexion…" });
  ui.plus = el("button", { class: "lien plus", type: "button", text: "Messages précédents", onclick: chargerAnciens });
  ui.liste = el("ul", { class: "msgs" });
  ui.vide = el("div", { class: "vide" }, duo({ petit: true }), el("p", { text: "Pas encore de message. Dites bonjour 👋" }));
  ui.fil = el("div", { class: "chat-fil", role: "log", "aria-live": "polite" }, ui.plus, ui.liste, ui.vide);

  ui.saisie = el("textarea", {
    rows: "1", maxlength: "4000", placeholder: "Message", "aria-label": "Message",
    enterkeyhint: matchMedia("(pointer: coarse)").matches ? "enter" : "send",   // V0.16.1 : sur téléphone, Entrée = saut de ligne -> le clavier affiche « retour », pas « Envoyer »
    autocomplete: "off",
  });
  ui.bouton = el("button", { class: "envoyer", type: "submit", "aria-label": "Envoyer" });
  ui.bouton.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3.4 20.4 21 12 3.4 3.6l-.01 6.5L15 12 3.39 13.9z"/></svg>';

  // V0.9 : accès aux messages épinglés (dans la discussion, aucune nouvelle page) et aperçu de la réponse en cours.
  ui.epingles = el("button", { class: "bandeau-epingles", type: "button", hidden: true, onclick: ouvrirListeEpingles });
  ui.apercuTitre = el("strong");
  ui.apercuTexte = el("span");
  ui.apercuMini = el("span", { class: "apercu-mini" });
  ui.apercu = el("div", { class: "apercu-reponse", hidden: true },
    el("div", { class: "apercu-corps" }, ui.apercuTitre, ui.apercuTexte), ui.apercuMini,
    el("button", { type: "button", class: "apercu-annuler", "aria-label": "Annuler la réponse", text: "✕", onclick: () => annulerReponse() }));
  // V0.10.2 (style WhatsApp) : l'aperçu de la réponse est DANS le bloc de saisie, au-dessus du texte.
  ui.emojis = creerSelecteur(ui.saisie, { autocollants: stickers.creerPanneau({ envoyer: envoyerSticker }) });
  setTimeout(() => video.nettoyer(), 8000);   // vidéos de plus de 7 jours
  ui.pieces = creerPieces(ui.saisie, { surPhotos: envoyerPhotos, recentes: photosDeLaDiscussion, galerie: grillePhotos,
    ouvrirPhoto: (chemin, avant) => { const m = messageDePhoto(chemin); if (m && m.media) ouvrirPhoto(m, avant, true); else photos.ouvrirVisionneuse({ chemin }); } });   // V0.11 : photos dans la discussion
  ui.champ = el("div", { class: "champ-saisie" }, ui.apercu, el("div", { class: "ligne-saisie" }, ui.emojis.bouton, ui.saisie, ui.pieces.bouton, ui.pieces.boutonGalerie));
  ui.form = el("form", { class: "composer", autocomplete: "off" }, ui.champ, ui.bouton);

  ui.barre = creerBarre({ retour: quitterSelection, supprimer: supprimerSelection, copier: copierSelection,
    epingler: epinglerSelection, repondre: repondreSelection, plus: () => {} });
  couche(quitterSelection, () => choisis.size > 0, true);   // V0.16 : Retour quitte la sélection de messages
  // V0.15 : présentation compacte / développée.
  const fleche = boutonRetour("Fermer la conversation", () => retour("#/discussion"), "chat-retour");
  const troisPoints = el("button", { type: "button", class: "btn-points", "aria-label": "Thème de discussion", text: "⋮", onclick: () => ouvrirFenetreTheme() });
  const voile = el("button", { type: "button", class: "chat-voile", "aria-label": "Ouvrir la conversation", onclick: () => naviguer(CONVERSATION) });
  // Trois boutons : chacun ouvre un volet par le bas, sans quitter la page Discussion.
  const action = (nom, trace, faire) => {
    const bloc = el("span", { class: "bloc", "aria-hidden": "true" });
    bloc.innerHTML = `<svg viewBox="0 0 24 24">${trace}</svg>`;
    return el("button", { type: "button", "aria-haspopup": "dialog", onclick: faire }, bloc, el("small", { text: nom }));
  };
  const actionsHaut = el("div", { class: "chat-actions" },
    action("Photos", '<rect x="3" y="3" width="18" height="18" rx="4"/><circle cx="8.5" cy="8.5" r="1.6"/><path d="m21 15-5-5L5 21"/>', voletPhotos),
    action("Épinglés", '<path d="M9 3h6l-1 6 3.5 3.5V15h-11v-2.5L10 9zM12 15v6"/>', voletEpingles),
    action("Stickers", '<path d="M14 3H7a4 4 0 0 0-4 4v10a4 4 0 0 0 4 4h7l7-7V7a4 4 0 0 0-4-4zM14 21v-3a4 4 0 0 1 4-4h3M8 10h.01M15 10h.01M8.500 14c1 1.200 2.200 1.700 3.500 1.600"/>', voletStickers));
  racine.append(
    actionsHaut,
    ui.chat = el("div", { class: "chat compact" },
      voile,
      ui.barre.element,
      ui.entete = el("div", { class: "chat-entete" }, fleche, ui.avatar, el("div", { class: "chat-id" }, ui.nom, el("small", {}, ui.point, ui.statut)), troisPoints),
      ui.epingles, ui.fil, ui.pieces.zone, ui.form, ui.emojis.panneau, ui.pieces.panneau)
  );
  // Bouton « revenir en bas » : saut près de la fin, puis court glissement (rapide même de très haut)
  const versBas = el("button", { type: "button", class: "vers-bas", "aria-label": "Aller au dernier message", hidden: true });
  versBas.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>';
  ui.fil.after(el("div", { class: "vers-bas-ancre" }, versBas));
  ui.fil.addEventListener("scroll", () => { versBas.hidden = ui.fil.scrollHeight - ui.fil.scrollTop - ui.fil.clientHeight < 300; }, { passive: true });
  versBas.addEventListener("pointerdown", (e) => e.preventDefault());   // le clavier reste ouvert
  versBas.addEventListener("click", () => {
    const fin = ui.fil.scrollHeight - ui.fil.clientHeight;
    const doux = !matchMedia("(prefers-reduced-motion: reduce)").matches;
    ui.fil.style.overflowY = "hidden";   // arrête l'élan du doigt (iPhone)
    if (fin - ui.fil.scrollTop > 500) ui.fil.scrollTop = fin - 500;
    ui.fil.style.overflowY = "";
    ui.fil.scrollTo({ top: ui.fil.scrollHeight, behavior: doux ? "smooth" : "auto" });
  });
  ui.fil.addEventListener("pointerdown", (e) => {
    if (e.target.closest(".bulle.sticker") && document.activeElement === ui.saisie) e.preventDefault();   // le clavier ne se ferme pas
  });
  ui.apercu.querySelector(".apercu-annuler").addEventListener("pointerdown", (e) => e.preventDefault());   // comme « Envoyer » : le champ garde le focus, la mise en page ne bouge pas pendant le toucher
  menu.activerAppuiLong(ui.liste, (li) => idsDe(li).forEach(selectionner));
  activerGlissement(ui.liste, {
    peut: (li) => { const m = msgs.get(li.dataset.id); return !choisis.size && m?.statut === "ok" && !m.supprime; },
    repondre: (li) => demarrerReponse(li.dataset.id),
  });
  ui.liste.addEventListener("pointerdown", () => { avalerClic = false; }, true);
  ui.liste.addEventListener("click", (e) => {
    e.target.closest(".emo, .bulle.sticker img")?.animate(matchMedia("(prefers-reduced-motion: reduce)").matches ? []
      : [{ scale: 1 }, { scale: 1.35, rotate: "-8deg" }, { scale: .95, rotate: "6deg" }, { scale: 1, rotate: "0deg" }], { duration: 500 });
  });
  ui.liste.addEventListener("click", (e) => {
    const li = e.target.closest("li.msg");
    if (avalerClic) { avalerClic = false; e.stopPropagation(); return; }
    if (!choisis.size || !li) return;
    e.preventDefault(); e.stopPropagation();   // en sélection : ni citation ouverte, ni renvoi d'un échec
    const ids = idsDe(li);
    const retirer = ids.some((id) => choisis.has(id));
    ids.forEach((id) => (retirer ? choisis.delete(id) : choisis.add(id)));
    majSelection();
  }, true);
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && choisis.size && !menu.feuilleOuverte()) quitterSelection(); });
  window.addEventListener("hashchange", () => { quitterSelection(); menu.fermerFeuille(); if (!conversationOuverte()) ui.saisie.blur(); });
  // En compact ou pendant l'animation, les derniers messages restent visibles.
  let colle = true;   // le dernier message reste visible à l'ouverture du clavier si on était déjà en bas
  ui.fil.addEventListener("scroll", () => { colle = ui.fil.scrollHeight - ui.fil.scrollTop - ui.fil.clientHeight < 40; }, { passive: true });
  const enBas = new ResizeObserver(() => { if (document.querySelector(".fenetre-theme")) return; if (colle || ui.chat.matches(".compact, .anime")) ui.fil.scrollTop = ui.fil.scrollHeight; });
  enBas.observe(ui.fil); enBas.observe(ui.liste);

  const ajuster = () => {
    ui.saisie.style.height = "auto";
    ui.saisie.style.height = Math.min(ui.saisie.scrollHeight, 140) + "px";
    ui.saisie.classList.toggle("plein", ui.saisie.scrollHeight > 140);
    ui.form.classList.toggle("avec-texte", ui.saisie.value.trim() !== "");   // comme WhatsApp : l'appareil photo laisse la place au texte
  };
  ui.saisie.addEventListener("input", ajuster);
  ui.saisie.addEventListener("keydown", (e) => {
    // Entrée envoie sur ordinateur ; sur mobile, Entrée = saut de ligne
    if (e.key === "Enter" && !e.shiftKey && matchMedia("(pointer: fine)").matches) {
      e.preventDefault();
      ui.form.requestSubmit();
    }
  });
  // V0.19.8 : image collée (« Coller », clavier GIF) -> aperçu sticker avant envoi. Un texte collé garde le comportement normal.
  ui.saisie.addEventListener("paste", (e) => {
    const presse = e.clipboardData;
    if (!presse || presse.getData("text/plain").trim()) return;
    const image = [...presse.items].find((i) => i.kind === "file" && i.type.startsWith("image/"))?.getAsFile();
    if (!image) return;
    e.preventDefault();
    stickers.creerDepuisImage(image);
  });
  ui.saisie.addEventListener("focus", () => document.body.classList.add("clavier"));
  ui.saisie.addEventListener("blur", () => document.body.classList.remove("clavier"));
  ui.bouton.addEventListener("pointerdown", (e) => e.preventDefault()); // garde le clavier ouvert
  ui.pieces.bouton.addEventListener("click", () => ui.emojis.fermer());   // un seul panneau à la fois : pièces jointes ou emojis
  ui.emojis.bouton.addEventListener("click", () => ui.pieces.fermer());
  ecrit.brancher({ zone: ui.fil, saisie: ui.saisie, formulaire: ui.form });
  ui.form.addEventListener("submit", (e) => {
    e.preventDefault();   // le panneau d'emojis reste ouvert après l'envoi, comme dans WhatsApp
    const texte = ui.saisie.value;
    ui.saisie.value = "";
    ajuster();
    envoyer(texte);
  });

  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") { rattraper(); verifierLecture(); } });
  window.addEventListener("online", () => { rattraper(); verifierLecture(); });
  let attenteDefil = null;
  ui.fil.addEventListener("scroll", () => {
    if (attenteDefil) return;
    attenteDefil = setTimeout(() => { attenteDefil = null; verifierLecture(); }, 250);
  }, { passive: true });
  window.addEventListener("resize", () => verifierLecture());
}

function majEntete() {
  ui.nom.textContent = state.partner ? state.partner.display_name : "Votre moitié";
  appliquerAvatar(ui.avatar, state.partner || { display_name: "Votre moitié", avatar_path: null });
}

function statutConnexion(ok) {
  ui.point.className = ok ? "point ok" : "point";
  ui.statut.textContent = ok ? "Synchronisé" : navigator.onLine ? "Connexion…" : "Hors ligne";
}

const SVG = "http://www.w3.org/2000/svg";
// Une coche grise = Envoyé ; deux coches grises = Distribué (V0.5) ; deux coches bleues = Lu.
// Jamais la couleur seule : le nombre de coches et le libellé accessible changent aussi.
const LIBELLES = { envoye: "Envoyé", distribue: "Distribué", lu: "Lu" };
function cochesEnvoi(etat) {
  const deux = etat !== "envoye";
  const svg = document.createElementNS(SVG, "svg");
  svg.setAttribute("viewBox", deux ? "0.8 1.5 13.2 8" : "0.8 1.5 9.4 8");
  svg.setAttribute("class", "coches " + etat);
  svg.setAttribute("role", "img");
  svg.setAttribute("aria-label", LIBELLES[etat]);
  const trace = (d) => { const p = document.createElementNS(SVG, "path"); p.setAttribute("d", d); svg.append(p); };
  // Gabarit proche de la référence : traits épais, bouts ronds ; la 2e coche a un bras gauche COURT pour ne pas toucher la 1re.
  trace("M1.55 6.55 3.65 8.6 9.3 2.25");
  if (deux) trace("M7 7.85 7.85 8.65 13.25 2.25");
  return svg;
}

// Envoi en cours : petite horloge dans un carré arrondi (sur la même ligne que l'heure).
function iconeHorloge() {
  const svg = document.createElementNS(SVG, "svg");
  svg.setAttribute("viewBox", "0 0 14 14");
  svg.setAttribute("class", "horloge");
  svg.setAttribute("role", "img");
  svg.setAttribute("aria-label", "Envoi en cours");
  const rect = document.createElementNS(SVG, "rect");
  for (const [k, v] of Object.entries({ x: 1, y: 1, width: 12, height: 12, rx: 3.6 })) rect.setAttribute(k, v);
  const aig = document.createElementNS(SVG, "path");
  aig.setAttribute("d", "M7 4.1v3.1l2.1 1.2");
  svg.append(rect, aig);
  return svg;
}

const auteurDe = (idSender) => (idSender === state.me.id ? "Vous" : (state.partner ? state.partner.display_name : "…"));
const extrait = (t, n = 140) => { const x = String(t || "").replace(/\s+/g, " ").trim(); return x.length > n ? x.slice(0, n - 1) + "…" : x; };
const trouver = (id) => msgs.get(id) || parentsExt.get(id) || null;

// Épingle effective : l'action en attente (ma dernière intention) l'emporte sur l'état connu du serveur.
function estEpingle(id) {
  const a = actions.get("pin:" + id);
  if (a) return a.valeur;
  const e = epingles.get(id);
  return Boolean(e && e.pinned);
}

// V0.16.16 : aperçu d'un message cité / épinglé / en cours de réponse. Photo : icône dessinée + légende (ou « Photo ») + miniature ;
// sticker : icône + « Sticker » + miniature (dans une réponse : la petite image seule, sous le nom).
function apercuDe(m) {
  if (m.media && stickerDe(m)) return { icone: "sticker", texte: stickerDe(m) === "gif" ? "GIF" : "Sticker", sticker: true };
  if (m.media && videoDe(m)) return { icone: "photo", texte: legendeDe(m) || "Vidéo" };
  if (m.media) return { icone: "photo", texte: legendeDe(m) || "Photo" };
  return { icone: null, texte: m.body };
}
function miniature(m, classe = "miniature") {
  const img = el("img", { class: stickerDe(m) ? `${classe} contenir` : classe, alt: "", draggable: "false", decoding: "async" });
  if (stickerDe(m)) {
    const connue = photos.urlConnue(m.media.path);
    if (connue) img.src = connue; else photos.urlPhoto(m.media.path).then((u) => { if (u) img.src = u; });
  } else {   // photo : petite copie (320 px), la photo entière serait décodée pour une case de 46 px
    const v = vignettes.get(m.media.path);
    if (v) img.src = v; else vignette(m.media.path).then((u) => { if (u) img.src = u; });
  }
  return img;
}
const ligneApercu = (a, n) => el("span", { class: `ligne-apercu${a.icone ? "" : " plein"}` }, a.icone ? menu.icone(a.icone, 15) : null, el("span", { class: "lib", text: extrait(a.texte, n) }));

// Aperçu du message d'origine, dans la bulle d'une réponse.
function elementCitation(m) {
  const p = trouver(m.reply_to);
  const ok = p && !p.supprime && !masques.has(p.id);
  const indispo = Boolean(p) && !ok;
  const titre = !p ? "Message d'origine" : indispo ? "" : auteurDe(p.sender_id);
  const a = !p ? { texte: "…" } : indispo ? { texte: "Message supprimé" } : apercuDe(p);
  const avecMedia = ok && p.media;
  const b = el("button", { type: "button", class: `citation${indispo ? " indispo" : ""}`, "data-parent": m.reply_to,
    "aria-label": indispo ? "Message d'origine supprimé" : `Aller au message d'origine de ${titre}` },
    el("span", { class: "citation-corps" }, titre ? el("strong", { text: titre }) : null,
      avecMedia && a.sticker ? miniature(p, "citation-sticker") : ligneApercu(a, 120)),
    avecMedia && !a.sticker ? miniature(p) : null);
  b.addEventListener("click", (e) => { e.stopPropagation(); allerAuMessage(m.reply_to); });
  return b;
}

// V0.10.4 : message supprimé pour tout le monde -> la trace reste dans la conversation (texte jamais conservé).
// Il ne peut plus être supprimé que « pour moi » (masqué sur ce téléphone), comme dans WhatsApp.
function elementSupprime(m) {
  const moi = m.sender_id === state.me.id;
  return el("li", { class: `msg ${moi ? "moi" : "autre"} supprime`, "data-id": m.id },
    el("div", { class: "bulle" }, el("p", { class: "texte-supprime", text: "Message supprimé" }), el("small", {}, heure(m.created_at))));
}

// V0.11 : photo dans la bulle (cadre à la bonne proportion, chargée à la demande, ouvre la visionneuse au toucher).
function elementPhoto(m) {
  const { path, w, h } = m.media;
  const cadre = el("div", { class: "photo-cadre", role: "button", tabindex: "0", "aria-label": "Ouvrir la photo" });
  cadre.style.aspectRatio = String(w && h ? Math.min(1.6, Math.max(0.7, w / h)) : 1);
  let img = imgs.get(m.id);
  if (!img) { img = el("img", { alt: "Photo", draggable: "false", decoding: "async" }); imgs.set(m.id, img); }
  if (!img.getAttribute("src")) {
    const connue = photos.urlConnue(path);
    if (connue) img.src = connue;
    else if (!img.dataset.attente) {
      img.dataset.attente = "1";
      photos.urlPhoto(path).then((u) => { delete img.dataset.attente; if (u) img.src = u; });   // hors ligne : on réessaiera au prochain affichage
    }
  }
  cadre.append(img);
  if (m.statut === "envoi") cadre.append(el("div", { class: "photo-etat" }, el("div", { class: "spinner", "aria-hidden": "true" })));
  else if (m.statut === "echec") cadre.append(el("div", { class: "photo-etat echec" }, el("span", { text: "↻ Réessayer" })));
  else {
    const ouvrir = () => {
      if (Date.now() - derniereOuverture < 700) return;
      ouvrirPhoto(m);
    };
    cadre.addEventListener("click", ouvrir);
    cadre.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); ouvrir(); } });
  }
  return cadre;
}
const stickerDe = (m) => (!m.supprime && m.media && stickers.formeDe(m.media.path)) || null;
const videoDe = (m) => (!m.supprime && m.media && video.videoDe(m.media.path)) || null;
const legendeDe = (m) => (m.media && !stickerDe(m) && m.body !== photos.LEGENDE_DEFAUT && !(videoDe(m) && m.body === "Vidéo") ? m.body : "");

// V0.14 : un sticker est « libre » (pas de bulle) et ne s'ouvre jamais en plein écran.
function elementSticker(m) {
  const img = el("img", { alt: "Sticker", draggable: "false" });
  const connue = photos.urlConnue(m.media.path);
  if (connue) img.src = connue; else photos.urlPhoto(m.media.path).then((u) => { if (u) img.src = u; });
  const cadre = el("div", { class: `sticker-img stk-${stickerDe(m)}${stickers.contourDe(m.media.path) ? " stk-contour" : ""}` }, img);
  const gif = stickerDe(m) === "gif";
  if (gif && m.media.w && m.media.h) img.style.aspectRatio = `${m.media.w} / ${m.media.h}`;
  if (!gif && m.media.w && m.media.h) {   // boîte maximale carrée ; l'autre côté suit les proportions
    const k = 150 / Math.max(m.media.w, m.media.h);
    cadre.style.width = `${Math.round(m.media.w * k)}px`; cadre.style.height = `${Math.round(m.media.h * k)}px`;
  }
  cadre.addEventListener("click", async () => {
    if (choisis.size || m.statut === "echec" || Date.now() - derniereOuverture < 700) return;
    const blob = await photos.blobPhoto(m.media.path);
    if (gif) {   // toucher un GIF = le garder dans « Mes GIF »
      if (blob && await stickers.garderGif(blob)) toast("GIF gardé dans « Mes GIF »", "info");
      return;
    }
    if (blob) stickers.ouvrirFiche({ blob, forme: stickerDe(m), contour: stickers.contourDe(m.media.path) }); else toast("Sticker pas encore disponible sur cet appareil", "erreur");
  });
  return cadre;
}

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


// ---------- V0.13 : blocs de photos ----------
const albumDe = (m) => (!m.supprime && m.media && /_a([0-9a-f]{8})(?:_v\d+)?\.(?:jpg|mp4|mov)$/.exec(m.media.path)?.[1]) || null;
const idsDe = (li) => (li.dataset.ids || li.dataset.id).split(" ");

// 2 : deux moitiés ; 3 : une moitié + l'autre coupée en deux ; 4 : quatre cases ; 5 et plus : la 4e (en bas à droite) bleutée avec « +N ».
function elementAlbum(groupe) {
  const n = groupe.length;
  const grille = el("div", { class: `album album-${Math.min(n, 4)}` });
  groupe.slice(0, 4).forEach((m, i) => {
    const c = elementDe(m);
    if (n >= 5 && i === 3) {
      const plus = el("div", { class: "album-plus", role: "button", tabindex: "0", "aria-label": `Voir les ${n} photos`, text: `+${n - 3}` });
      const ouvrir = (e) => { e.stopPropagation(); ouvrirBloc(groupe); };
      plus.addEventListener("click", ouvrir);
      plus.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); ouvrir(e); } });
      c.append(plus);
    }
    grille.append(c);
  });
  return grille;
}

const elementDe = (m) => (videoDe(m) ? video.element(m, () => choisis.size > 0 || Date.now() - derniereOuverture < 700, () => ouvrirPhoto(m)) : elementPhoto(m));

function ouvrirBloc(groupe) {
  if (Date.now() - derniereOuverture < 700) return;
  photos.ouvrirAlbum(groupe.map((m) => ({ video: !!videoDe(m), chemin: m.media.path, w: m.media.w, h: m.media.h, vignette: () => vignette(m.media.path), ouvrir: () => ouvrirPhoto(m) })), auteurDe(groupe[0].sender_id));
}

// V0.16.9 : UNE seule visionneuse (photos.js) pour toutes les entrées : discussion, bloc « +N », galerie « Photos » du haut,
// écran « Photos » du champ de saisie. Elle reçoit toutes les photos de la discussion (de la plus ancienne à la plus récente)
// et la photo à ouvrir : balayage gauche/droite = autre photo, haut/bas = fermer.
// avant : fonction à appeler d'abord quand on répond, renvoie ou supprime (ferme la galerie ou l'écran « Photos » ouvert dessous).
function messagesPhotos() {
  return [...msgs.values()]
    .filter((m) => m.statut === "ok" && !m.supprime && !masques.has(m.id) && ((m.media && m.media.path) || m.media_path) && !stickers.formeDe(m.media?.path || m.media_path))
    .sort((a, b) => new Date(a.created_at) - new Date(b.created_at));
}
const cheminDe = (m) => (m.media && m.media.path) || m.media_path;

function descripteurPhoto(m, avant) {
  const chemin = cheminDe(m);
  return {
    chemin, auteur: auteurDe(m.sender_id), quand: `${jour(m.created_at)} · ${heure(m.created_at)}`, legende: legendeDe(m),
    onSupprimer: async () => { avant?.(); photos.fermerAlbum(); selectionner(m.id); await supprimerSelection(); quitterSelection(); },
    // réponse directe depuis la photo, sans ouvrir le clavier de la discussion
    onRepondre: (r) => { avant?.(); photos.fermerAlbum(); reponseA = m.id; if (typeof r === "string") envoyer(r);
      else if (r.sticker) envoyerSticker(r.sticker);
      else if (r.photos) envoyerPhotos(r.photos).then((ok) => { if (ok === false) reponseA = null; });
      else { reponseA = null; ui.pieces.choisirFichier(r.fichier); }   // un fichier est un transfert : pas de citation possible
    },
    // renvoyer : la photo repart comme un nouveau message, avec l'aperçu (légende possible)
    onRenvoyer: async () => {
      avant?.(); photos.fermerAlbum();
      const blob = await photos.blobPhoto(chemin);
      if (!blob) return toast("Photo indisponible pour le moment.", "info");
      envoyerPhotos([photos.enFichier(blob)]);
    },
  };
}

// toutesLesPhotos = false (photo touchée dans la discussion) : le défilement ne couvre que les photos reçues ou envoyées
// ensemble (le bloc de la photo ; une photo seule ne défile pas). true (galerie « Photos », écran « Photos ») : toute la discussion.
function ouvrirPhoto(m, avant = null, toutesLesPhotos = false) {
  const bloc = albumDe(m);
  const toutes = toutesLesPhotos ? messagesPhotos() : bloc ? messagesPhotos().filter((x) => albumDe(x) === bloc) : [m];
  let index = toutes.findIndex((x) => x.id === m.id);
  if (index < 0) { toutes.push(m); index = toutes.length - 1; }
  photos.ouvrirVisionneuse({ liste: toutes.map((x) => descripteurPhoto(x, avant)), index, gaucheSuivante: !toutesLesPhotos });
}

function messageDePhoto(chemin) {
  return [...msgs.values()].find((m) => m.statut === "ok" && !m.supprime && (m.media?.path || m.media_path) === chemin) || null;
}

export function elementMessage(premier, groupe = [premier]) {
  if (premier.supprime) return elementSupprime(premier);
  const bloc = groupe.length > 1;
  const dernier = groupe[groupe.length - 1];
  // État du bloc : le moins avancé de ses photos.
  const m = bloc ? { ...dernier,
    statut: ["echec", "envoi"].find((s) => groupe.some((x) => x.statut === s)) || "ok",
    lu: groupe.every((x) => x.lu), distribue: groupe.every((x) => x.lu || x.distribue),
    reply_to: groupe.find((x) => x.reply_to)?.reply_to || null } : premier;
  const moi = m.sender_id === state.me.id;
  let info = heure(m.created_at);
  if (m.statut === "echec") info += " · Échec, toucher pour réessayer";
  const etat = m.lu ? "lu" : m.distribue ? "distribue" : "envoye";
  const coches = moi && m.statut === "ok" ? [cochesEnvoi(etat)] : moi && m.statut === "envoi" ? [iconeHorloge()] : [];
  const epingle = groupe.some((x) => estEpingle(x.id));
  const marque = epingle ? [menu.icone("epingler", 12)] : [];
  if (epingle) marque[0].classList.add("marque-epingle");
  const legende = groupe.map(legendeDe).find(Boolean) || "";
  const pied = el("small", {}, ...marque, info, ...coches);
  // L'heure et les coches sont toujours sur leur propre ligne, sous le message.
  const sticker = !bloc && stickerDe(m);
  const contenu = sticker ? [elementSticker(m), pied] : m.media
    ? [bloc ? elementAlbum(groupe) : elementDe(m), legende ? el("div", { class: "pied-photo" }, el("p", { class: "legende" }, ...avecEmojis(legende)), pied) : pied]
    : [el("p", {}, ...avecEmojis(m.body)), pied];
  const li = el("li", { class: `msg ${moi ? "moi" : "autre"} ${m.statut === "ok" ? "" : m.statut}${epingle ? " epingle" : ""}`, "data-id": m.id, "data-ids": groupe.map((x) => x.id).join(" ") },
    el("div", { class: sticker ? `bulle sticker${m.reply_to ? "" : " libre"}` : `bulle${m.media ? " photo" : ""}${m.media && !legende ? " sans-legende" : ""}` }, m.reply_to ? elementCitation(m) : null, ...contenu));
  if (m.statut === "echec") {
    li.setAttribute("role", "button");
    li.tabIndex = 0;
    li.addEventListener("click", () => { if (Date.now() - derniereOuverture > 700) groupe.filter((x) => x.statut === "echec").forEach((x) => transmettre(x.id)); });
  }
  return li;
}

function rendre({ versBas = false, conserverPosition = false } = {}) {
  if (!ui.liste) return;
  const fil = ui.fil;
  const proche = fil.scrollHeight - fil.scrollTop - fil.clientHeight < 80;
  const ancienneHauteur = fil.scrollHeight;
  const ancienTop = fil.scrollTop;

  const liste = triees();
  const frag = document.createDocumentFragment();
  let jourPrec = "";
  const blocs = new Map();
  for (const m of liste) {
    const a = !masques.has(m.id) && albumDe(m);
    if (a) { const cle = m.sender_id + a; if (!blocs.has(cle)) blocs.set(cle, []); blocs.get(cle).push(m); }
  }
  for (const m of liste) {
    if (masques.has(m.id)) continue;   // « supprimé pour moi » : n'apparaît plus sur ce téléphone. Un message supprimé pour tous reste affiché (« Message supprimé »).
    const groupe = albumDe(m) ? blocs.get(m.sender_id + albumDe(m)) : [m];
    if (groupe[0] !== m) continue;   // déjà affichée dans son bloc
    const j = jour(m.created_at);
    if (j !== jourPrec) { frag.append(el("li", { class: "jour", text: j })); jourPrec = j; }
    frag.append(elementMessage(m, groupe));
  }
  ui.liste.replaceChildren(frag);
  animerNouveaux();
  ui.vide.hidden = liste.length > 0;
  ui.plus.hidden = !plusAnciens || liste.length === 0;
  majEntete();
  majSelection();
  majBandeauEpingles();
  majApercuReponse();
  resoudreInconnus();

  if (conserverPosition) fil.scrollTop = ancienTop + (fil.scrollHeight - ancienneHauteur);
  else if (versBas || proche) fil.scrollTop = fil.scrollHeight;
  verifierLecture();
}

// ---------- Lecture : « Lu » seulement si la discussion est ouverte, l'écran visible et le message affiché ----------
const discussionOuverte = () => conversationOuverte() && Boolean(ui.fil) && !ui.fil.closest(".vue").hidden && document.visibilityState === "visible";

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
  if (!demarre || !state.me || !discussionOuverte()) return;
  if (marquageEnCours) { marquageRelance = true; return; }
  const m = dernierEntrantVisible();
  if (!m || m.statut !== "ok" || m.sender_id === state.me.id) return;
  if (dernierMarque && !apres(m, dernierMarque)) return;
  if (!reglageActif) { dernierMarque = m; return; }   // V0.7 : réglage coupé sur l'appareil -> rien n'est transmis (même avant l'envoi du réglage au compte)
  marquageEnCours = true;
  try {
    if (reglages.enAttente()) await reglages.envoyerEnAttente();   // le compte doit connaître le réglage AVANT de recevoir une confirmation
    if (!reglageActif) dernierMarque = m;          // coupé pendant l'attente
    else {
      const r = await marquerLu(m.id);
      // ok = transmis ; disabled = rien transmis (réglage coupé) : dans les deux cas on ne redemande pas
      if (r === "ok" || r === "disabled") dernierMarque = m;
    }
  } catch { /* hors ligne ou session refusée : on réessaiera au prochain événement */ }
  marquageEnCours = false;
  if (marquageRelance) { marquageRelance = false; verifierLecture(); }
}

// ---------- Confirmations reçues pour MES messages ----------
const mesNonLus = () => [...msgs.values()].filter((m) => m.sender_id === state.me.id && m.statut === "ok" && !m.lu);

async function chargerLectures() {
  if (!demarre || !state.me || !reglageActif) return;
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
  if (!demarre || !state.me) return;
  if (distribEnCours) { distribRelance = true; return; }
  const entrants = [...msgs.values()].filter((m) => m.statut === "ok" && m.sender_id !== state.me.id);
  if (!entrants.length) return;
  const m = entrants.reduce((a, b) => (apres(b, a) ? b : a));
  if (dernierDistribue && !apres(m, dernierDistribue)) return;
  distribEnCours = true;
  try {
    const r = await marquerDistribue(m.id);
    if (r === "ok" || r === "not_found") {
      dernierDistribue = m;
      // V0.8 : le serveur a tout marqué jusqu'à m ; les confirmations du service worker correspondantes sont devenues inutiles.
      try {
        const l = self.OnlyUsLivraison;
        if (l) l.retirer(entrants.filter((x) => !apres(x, m)).map((x) => x.id));
      } catch { /* ignoré */ }
    }
  } catch { /* hors ligne, ou serveur sans la V0.5 : on réessaiera au prochain message */ }
  distribEnCours = false;
  if (distribRelance) { distribRelance = false; signalerDistribution(); }
}

// Côté expéditeur : statuts de MES messages pas encore « Distribué » (ni « Lu »).
const mesNonDistribues = () => [...msgs.values()].filter((m) => m.sender_id === state.me.id && m.statut === "ok" && !m.distribue && !m.lu);

async function chargerDistributions() {
  if (!demarre || !state.me) return;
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
  reglageActif = actif;
  if (!actif) { for (const m of msgs.values()) m.lu = false; if (ui.liste) rendre(); chargerDistributions(); }   // « Distribué » reste visible
  else { chargerLectures(); verifierLecture(); }
}

let finAnimation = 0;
export function show(ecran = "") {
  const compact = ecran !== "conversation";
  clearTimeout(finAnimation);
  ui.chat.classList.add("anime"); ui.chat.parentElement.classList.add("anime");
  ui.chat.classList.toggle("compact", compact);
  ui.chat.parentElement.classList.toggle("compacte", compact);
  finAnimation = setTimeout(() => { ui.chat.classList.remove("anime"); ui.chat.parentElement.classList.remove("anime"); verifierLecture(); }, 320);
  rendre();
  // La photo de l'autre a pu changer depuis la dernière visite (les profils ne sont pas diffusés en temps réel).
  chargerProfils().then(majEntete).catch(() => { /* on garde l'affichage actuel */ });
  requestAnimationFrame(() => { ui.fil.scrollTop = ui.fil.scrollHeight; verifierLecture(); });
}

// ---------- Données ----------
async function chargerRecents() {
  const { data, error } = await selectionner_messages((c) => sb.from("messages").select(c)
    .order("created_at", { ascending: false }).limit(PAGE));
  if (error) throw error;
  data.forEach(fusionner);
  plusAnciens = plusAnciens || data.length === PAGE;
  rendre({ versBas: true });
  notifier();
  signalerDistribution();
  local.ecrireMeta("synchro", { derniere: new Date().toISOString() });
  if (data.length) await avancerCurseur(data.reduce((a, b) => (ms(b) > ms(a) ? b : a)).created_at);
  synchroEtats();
}

async function chargerAnciens() {
  const plusVieux = triees().find((m) => m.statut === "ok");
  if (!plusVieux) return;
  ui.plus.disabled = true;
  // V0.6 : d'abord ce qui est déjà sur l'appareil (fonctionne hors connexion), puis le serveur pour compléter.
  const locaux = await local.lireMessages({ avant: plusVieux.created_at, limite: PAGE });
  locaux.forEach(fusionnerLocal);
  let data = [];
  if (locaux.length < PAGE) {
    const depuis = locaux.length ? locaux[0].created_at : plusVieux.created_at;
    const r = await selectionner_messages((c) => sb.from("messages").select(c)
      .lt("created_at", depuis).order("created_at", { ascending: false }).limit(PAGE - locaux.length));
    if (r.error && !locaux.length) { ui.plus.disabled = false; return toast(traduireErreur(r.error), "erreur"); }
    data = r.error ? [] : r.data;
    data.forEach(fusionner);
    plusAnciens = locaux.length + data.length === PAGE || Boolean(r.error);
  } else plusAnciens = true;
  ui.plus.disabled = false;
  rendre({ conserverPosition: true });
  chargerStatuts();
}

// Récupère ce qui a pu être manqué (écran verrouillé, coupure réseau…)
async function rattraper() {
  if (!demarre) return;
  const confirmes = [...msgs.values()].filter((m) => m.statut === "ok");
  try {
    if (!confirmes.length) return await chargerRecents();
    // V0.8.1 : on repart du curseur enregistré (et non du dernier message vu, qui peut venir du temps réel).
    // Sans curseur (première mise à jour) : ancien comportement, puis le curseur s'installe.
    const dernierVu = confirmes.reduce((a, b) => (ms(b) > ms(a) ? b : a)).created_at;
    const curseur = await lireCurseur();
    let depuis = curseur && Date.parse(curseur) < Date.parse(dernierVu)
      ? new Date(Date.parse(curseur) - MARGE_CURSEUR_MS).toISOString() : dernierVu;
    const nouveaux = [];
    // V0.6 : après une longue absence (cache local ancien), on rattrape page par page, sans trou.
    for (let page = 0; page < PAGES_RATTRAPAGE; page++) {
      const { data, error } = await selectionner_messages((c) => sb.from("messages").select(c)
        .gt("created_at", depuis).order("created_at", { ascending: true }).limit(200));
      if (error) throw error;
      nouveaux.push(...data.filter(fusionner));
      if (data.length) await avancerCurseur(data[data.length - 1].created_at);   // page reçue ET écrite : le curseur avance
      if (data.length < 200) break;
      depuis = data[data.length - 1].created_at;
    }
    if (!curseur) await avancerCurseur(dernierVu);
    local.ecrireMeta("synchro", { derniere: new Date().toISOString() });
    if (nouveaux.length) { rendre(); notifier(); signalerEntrants(nouveaux); signalerDistribution(); }
    chargerStatuts();
    synchroEtats();
  } catch { /* hors ligne : on réessaiera au prochain événement */ }
}

export async function start() {
  if (demarre) return;
  demarre = true;
  statutConnexion(false);
  // V0.7 : « d'abord l'appareil ». Réglage de lecture et messages viennent du téléphone, la discussion s'affiche tout de
  // suite ; le serveur ne fait ensuite que compléter, en arrière-plan (une connexion lente ne bloque plus rien).
  reglageActif = reglages.lire("lecture");
  const debutReglage = Date.now();
  sonderPhotos();
  const enCache = await chargerCache();
  lireReglage()
    .then((v) => { if (demarre && reglages.recevoirServeur("lecture", v, debutReglage)) reglageChange(v); })
    .catch(() => { /* hors ligne ou lent : réglage de l'appareil conservé */ });
  (enCache ? rattraper() : chargerRecents()).catch((e) => { if (!enCache && !estReseau(e)) toast(traduireErreur(e), "erreur"); });
  chargerStatuts();
  if (!ecouteReseau) {
    ecouteReseau = true;
    window.addEventListener("online", () => { if (demarre) { statutConnexion(connecte); rattraper(); renvoyerAttente(); } });
    window.addEventListener("offline", () => { if (demarre) statutConnexion(false); });
    // Fermeture ou mise en arrière-plan : enregistrer tout de suite ce qui attend encore (téléphone qui tue l'app).
    window.addEventListener("pagehide", () => { if (aSauver.size) sauvegarder(); });
    document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden" && aSauver.size) sauvegarder(); });
  }

  canal = sb.channel("onlyus-messages")
    .on("postgres_changes", { event: "INSERT", schema: "public", table: "messages" }, (p) => {
      const nouveau = fusionner(p.new);
      rendre();
      notifier();
      if (nouveau) signalerEntrants([p.new]);
      if (p.new.sender_id !== state.me.id) signalerDistribution();
    })
    .on("postgres_changes", { event: "UPDATE", schema: "public", table: "messages" }, (p) => {
      // V0.9 : seul changement possible d'un message = sa suppression pour tout le monde.
      if (p.new && p.new.deleted_at) { appliquerSuppression(p.new.id); rendre({ conserverPosition: true }); notifier(); }
    })
    .on("postgres_changes", { event: "*", schema: "public", table: "message_pins" }, (p) => {
      if (!p.new || !p.new.message_id) return;
      epingles.set(p.new.message_id, { pinned: p.new.pinned, changed_at: p.new.changed_at });
      local.ecrireEpingles([{ message_id: p.new.message_id, pinned: p.new.pinned, changed_at: p.new.changed_at }]);
      rendre({ conserverPosition: true });
    })
    .on("postgres_changes", { event: "INSERT", schema: "public", table: "message_reads" }, (p) => {
      // La base ne diffuse que ce que je suis autorisé à voir ; je ne retiens que mes propres messages.
      if (reglageActif && appliquerLecture(p.new.message_id)) rendre();
    })
    .on("postgres_changes", { event: "INSERT", schema: "public", table: "message_deliveries" }, (p) => {
      // V0.5 : la base ne diffuse que les statuts de MES messages ; indépendant du réglage de lecture.
      if (appliquerDistribution(p.new.message_id)) rendre();
    })
    .subscribe((statut) => {
      statutConnexion(statut === "SUBSCRIBED");
      majConnexion(statut === "SUBSCRIBED");
      if (statut === "SUBSCRIBED") rattraper();
    });

  // Filet de sécurité (iPhone : l'app suspendue peut manquer des événements temps réel)
  clearInterval(minuteurLectures);
  minuteurLectures = setInterval(() => { if (document.visibilityState === "visible") { chargerStatuts(); synchroEtats(); } }, 20000);   // V0.9 : suppressions, épingles et masquages aussi
}

export function stop() {
  quitterSelection();
  demarre = false;
  sauvegarder();                     // ne rien perdre de ce qui était déjà reçu
  envoisEnVol.clear();
  clearInterval(minuteurLectures); minuteurLectures = null;
  dernierMarque = null; marquageEnCours = false; marquageRelance = false; reglageActif = true;
  dernierDistribue = null; distribEnCours = false; distribRelance = false;
  if (canal) { sb.removeChannel(canal); canal = null; }
  majConnexion(false);
  msgs.clear(); imgs.clear(); photos.toutOublier();
  masques.clear(); epingles.clear(); actions.clear(); parentsExt.clear(); parentsEssayes.clear();
  reponseA = null; actionsEnCours = false; actionsRelance = false; etatsEnCours = false;
  menu.fermerFeuille();
  plusAnciens = true;
  if (ui.liste) rendre();
  notifier();
}

// ---------- V0.9 : actions sur un message ----------
// États d'une action : EN ATTENTE (écrite sur l'appareil, pas encore confirmée par le serveur), SYNCHRONISÉE (confirmée :
// elle sort de la file) ou ÉCHOUÉE (refusée par le serveur : l'effet local est annulé et l'utilisateur est prévenu).
// « Supprimer pour moi » est PUREMENT LOCAL : écrit dans IndexedDB de ce téléphone, jamais envoyé au serveur, jamais relu
// depuis le serveur, jamais partagé avec l'autre compte ni avec les autres appareils.
const dateAction = () => new Date().toISOString();
async function poserAction(a) {
  actions.set(a.cle, a);
  await local.ecrireAction(a);
}
async function finirAction(cle) {
  actions.delete(cle);
  await local.retirerAction(cle);
}

function fermerNotification(id) {
  // Retire de l'écran du téléphone la notification de ce message si elle y est encore (impossible de rappeler une notification déjà lue).
  try {
    if (!("serviceWorker" in navigator)) return;
    navigator.serviceWorker.getRegistration().then((r) => (r ? r.getNotifications({ tag: "msg-" + id.replace(/-/g, "") }) : []))
      .then((l) => l.forEach((n) => n.close())).catch(() => { /* ignoré */ });
  } catch { /* ignoré */ }
}

async function copierTexte(t) {
  try { await navigator.clipboard.writeText(t); return true; } catch { /* repli ci-dessous */ }
  try {
    const z = el("textarea", { "aria-hidden": "true", tabindex: "-1", readonly: "true", style: "position:fixed;top:0;left:0;opacity:0" });
    z.value = t; document.body.append(z); z.select(); z.setSelectionRange(0, t.length);
    const ok = document.execCommand("copy"); z.remove(); return ok;
  } catch { return false; }
}

// ----- V0.10 : sélection multiple -----
const choix = () => triees().filter((m) => choisis.has(m.id) && !masques.has(m.id));   // ordre chronologique (V0.10.4 : inclut les messages supprimés pour tous)
const confirmes = () => choix().filter((m) => m.statut === "ok" && !m.supprime);   // messages « vivants » : répondre, épingler, copier
const supprimables = () => choix().filter((m) => m.statut === "ok");               // + les traces « Message supprimé » (suppression pour moi seulement)
const pluriel = (n, mot) => `${n} ${mot}${n > 1 ? "s" : ""}`;

function selectionner(id) {   // idempotent : appui long + « contextmenu » Android ne désélectionnent jamais
  avalerClic = true;
  if (!msgs.has(id) || !state.me) return;
  derniereOuverture = Date.now();
  choisis.add(id);
  majSelection();
}
const nbChoisis = () => [...ui.liste.querySelectorAll("li.msg")].filter((li) => idsDe(li).some((id) => choisis.has(id))).length;
function quitterSelection() { if (!choisis.size) return; choisis.clear(); majSelection(); }
function majSelection() {
  if (!ui.barre) return;
  const valides = new Set(choix().map((m) => m.id));
  for (const id of choisis) if (!valides.has(id)) choisis.delete(id);
  const ok = confirmes();
  const seulementSupprimes = choisis.size > 0 && choix().every((m) => m.supprime);
  ui.barre.maj(nbChoisis(), ok.length > 0 && ok.every((m) => estEpingle(m.id)), seulementSupprimes,
    choix().some((m) => m.media));
  ui.entete.hidden = choisis.size > 0;
  document.body.classList.toggle("en-selection", choisis.size > 0);
  for (const li of ui.liste.querySelectorAll("li.msg")) {
    const oui = idsDe(li).some((id) => choisis.has(id));
    li.classList.toggle("selection", oui);
    if (choisis.size) li.setAttribute("aria-selected", String(oui)); else li.removeAttribute("aria-selected");
  }
}

async function copierSelection() {
  const textes = choix().map((m) => (m.media ? legendeDe(m) : m.body)).filter((t) => t && t.trim());
  if (!textes.length) return toast("Aucun texte à copier.", "info");
  const ok = await copierTexte(textes.join("\n\n"));
  if (ok) quitterSelection();
  toast(ok ? `${pluriel(textes.length, "message")} copié${textes.length > 1 ? "s" : ""}` : "Copie impossible sur cet appareil", ok ? "info" : "erreur");
}

function repondreSelection() {
  if (nbChoisis() > 1) return toast("Sélectionnez un seul message pour répondre.", "info");
  const m = confirmes()[0];
  if (!m) return toast("Ce message n'est pas encore envoyé.", "info");
  quitterSelection();
  demarrerReponse(m.id);
}

// Tout est déjà épinglé : on désépingle. Sinon on épingle seulement ceux qui ne le sont pas (aucun doublon).
async function epinglerSelection() {
  const ok = confirmes();
  if (!ok.length) return toast("Ces messages ne sont pas encore envoyés.", "info");
  const valeur = !ok.every((m) => estEpingle(m.id));
  let cibles = ok.filter((m) => estEpingle(m.id) !== valeur);
  if (valeur) {   // un bloc de photos ne s'épingle qu'une fois
    const vus = new Set();
    cibles = cibles.filter((m) => { const a = albumDe(m); if (!a) return true; if (vus.has(a) || ok.some((x) => albumDe(x) === a && estEpingle(x.id))) return false; vus.add(a); return true; });
  }
  const deja = ok.length - cibles.length, ignores = choisis.size - ok.length;
  quitterSelection();
  for (const m of cibles) await poserAction({ cle: "pin:" + m.id, type: "pin", message_id: m.id, valeur, at: dateAction(), essais: 0 });
  rendre({ conserverPosition: true });
  const s = cibles.length > 1 ? "s" : "";
  let texte = valeur ? `${cibles.length} message${s} épinglé${s}` : `${cibles.length} épingle${s} retirée${s}`;
  if (deja) texte += `, ${deja} déjà fait`;
  if (ignores) texte += `, ${ignores} non envoyé(s) ignoré(s)`;
  toast(texte, "info");
  traiterActions();
}

async function supprimerSelection() {
  const ok = supprimables();
  if (!ok.length) return toast("Ces messages ne sont pas encore envoyés.", "info");
  const miens = ok.filter((m) => m.sender_id === state.me.id && !m.supprime && !actions.has("suppr:" + m.id));
  const possibles = [{ id: "moi", libelle: "Supprimer pour moi" }];
  // « Pour tout le monde » : seulement si TOUS les messages choisis sont les miens ET pas déjà supprimés pour tous.
  // Un message déjà supprimé pour tout le monde ne peut plus l'être : il peut seulement disparaître de CE téléphone.
  const tousMiens = miens.length === ok.length;
  if (tousMiens) possibles.push({ id: "tous", libelle: "Supprimer pour tout le monde" });
  const aSupprimes = ok.some((m) => m.supprime);
  const reponse = await menu.choisir({
    titre: `Supprimer ${pluriel(ok.length, "message")} ?`,
    texte: tousMiens ? "« Pour moi » ne concerne que ce téléphone."
      : aSupprimes ? "Déjà supprimé pour tout le monde : il sera retiré de ce téléphone uniquement."
      : "Sur ce téléphone uniquement. Seuls vos propres messages peuvent être supprimés pour tout le monde.",
    choix: possibles,
  });
  if (reponse === "moi") await masquerPourMoi(ok.map((m) => m.id));
  else if (reponse === "tous") await supprimerPourTous(miens.map((m) => m.id), ok.length - miens.length);
}

// ----- Répondre -----
function demarrerReponse(id) {
  const m = msgs.get(id);
  if (!m || m.supprime || m.statut !== "ok") return;
  reponseA = id;
  majApercuReponse();
  ui.saisie.focus();
}
function annulerReponse() { reponseA = null; majApercuReponse(); }
function majApercuReponse() {
  if (!ui.apercu) return;
  const m = reponseA ? trouver(reponseA) : null;
  if (reponseA && (!m || m.supprime || masques.has(reponseA))) reponseA = null;   // le message d'origine a disparu : on n'y répond plus
  ui.apercu.hidden = !reponseA;
  if (!reponseA) return;
  ui.apercuTitre.textContent = `Répondre à ${auteurDe(m.sender_id)}`;
  const a = apercuDe(m);
  ui.apercuTexte.replaceChildren(a.sticker ? miniature(m, "citation-sticker") : ligneApercu(a, 100));
  ui.apercuMini.replaceChildren(...(m.media && !a.sticker ? [miniature(m)] : []));
}

// Retrouver le message d'origine (dans l'écran, sur l'appareil, ou sur le serveur) puis le mettre en évidence.
function montrer(id) {
  const li = ui.liste.querySelector(`li.msg[data-id="${CSS.escape(id)}"], li.msg[data-ids~="${CSS.escape(id)}"]`);
  if (!li) return false;
  li.scrollIntoView({ block: "center", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  li.classList.remove("surligne"); void li.offsetWidth; li.classList.add("surligne");
  setTimeout(() => li.classList.remove("surligne"), 2200);
  return true;
}
async function allerAuMessage(id) {
  const cible = trouver(id);
  if (cible && (cible.supprime || masques.has(id))) return toast("Ce message a été supprimé.", "info");
  if (montrer(id)) return;
  try {
    let c = cible || (await local.lireMessagesParId([id]))[0];
    if (!c) {
      const { data, error } = await selectionner_messages((c) => sb.from("messages").select(c).eq("id", id).maybeSingle());
      if (error) throw error;
      c = data;
    }
    if (!c || c.supprime || c.deleted_at || masques.has(id)) return toast("Ce message a été supprimé.", "info");
    // Charge tout ce qui sépare ce message du plus ancien message affiché (au plus 500).
    const plusVieux = triees().find((m) => m.statut === "ok");
    if (plusVieux && Date.parse(c.created_at) < Date.parse(plusVieux.created_at)) {
      const locaux = (await local.lireMessages({ avant: plusVieux.created_at, limite: 500 })).filter((m) => Date.parse(m.created_at) >= Date.parse(c.created_at));
      locaux.forEach(fusionnerLocal);
      if (!msgs.has(id)) {
        const r = await selectionner_messages((col) => sb.from("messages").select(col).gte("created_at", c.created_at).lt("created_at", plusVieux.created_at)
          .order("created_at", { ascending: true }).limit(500));
        if (r.error) throw r.error;
        r.data.forEach(fusionner);
      }
      plusAnciens = true;
      rendre({ conserverPosition: true });
      chargerStatuts();
    }
    if (!montrer(id)) toast("Message d'origine introuvable dans l'historique chargé.", "info");
  } catch (e) {
    toast(estReseau(e) ? "Hors connexion : ce message plus ancien n'est pas sur l'appareil." : traduireErreur(e), "info");
  }
}

// Messages d'origine (réponses) et messages épinglés qui ne sont pas dans la liste affichée : appareil d'abord, serveur ensuite.
async function resoudreInconnus() {
  const voulus = new Set();
  for (const m of msgs.values()) if (m.reply_to) voulus.add(m.reply_to);
  for (const [id, e] of epingles) if (e.pinned) voulus.add(id);
  for (const a of actions.values()) if (a.type === "pin" && a.valeur) voulus.add(a.message_id);
  const manquants = [...voulus].filter((id) => !msgs.has(id) && !parentsExt.has(id) && !parentsEssayes.has(id));
  if (!manquants.length) return;
  manquants.forEach((id) => parentsEssayes.add(id));
  let trouves = (await local.lireMessagesParId(manquants)).map((r) => ({ id: r.id, sender_id: r.sender_id, body: r.body, created_at: r.created_at, supprime: Boolean(r.supprime), media: r.supprime ? null : mediaDe(r) }));
  const reste = manquants.filter((id) => !trouves.some((t) => t.id === id));
  if (reste.length) {
    try {
      const { data, error } = await sb.from("messages").select(colonnes).in("id", reste);
      if (!error && data) trouves = trouves.concat(data.map((r) => ({ id: r.id, sender_id: r.sender_id, body: r.deleted_at ? "" : r.body, created_at: r.created_at, supprime: Boolean(r.deleted_at), media: r.deleted_at ? null : mediaDe(r) })));
      else reste.forEach((id) => parentsEssayes.delete(id));   // hors ligne : on réessaiera plus tard
    } catch { reste.forEach((id) => parentsEssayes.delete(id)); }
  }
  if (!demarre || !trouves.length) return;
  trouves.forEach((t) => parentsExt.set(t.id, t));
  rendre({ conserverPosition: true });
}

// ----- Épingler / désépingler (communes aux deux comptes) -----
async function basculerEpingle(id) {
  const m = trouver(id);   // peut être plus ancien que l'affichage (liste des épingles)
  if (!m || m.supprime || (msgs.has(id) && m.statut !== "ok")) return;
  const valeur = !estEpingle(id);
  await poserAction({ cle: "pin:" + id, type: "pin", message_id: id, valeur, at: dateAction(), essais: 0 });
  rendre({ conserverPosition: true });
  toast(valeur ? "Message épinglé" : "Épingle retirée", "info");
  traiterActions();
}

function elementsEpingles() {
  const ids = new Set();
  for (const [id, e] of epingles) if (e.pinned) ids.add(id);
  for (const a of actions.values()) if (a.type === "pin") { if (a.valeur) ids.add(a.message_id); else ids.delete(a.message_id); }
  const quand = (id) => (actions.get("pin:" + id) || epingles.get(id) || {}).changed_at || (actions.get("pin:" + id) || {}).at || "";
  return [...ids].filter((id) => !masques.has(id)).map((id) => ({ id, m: trouver(id) }))
    .filter(({ m }) => !m || !m.supprime)
    .sort((a, b) => Date.parse(quand(b.id) || 0) - Date.parse(quand(a.id) || 0));
}
function majBandeauEpingles() {
  if (!ui.epingles) return;
  const l = elementsEpingles();
  ui.epingles.hidden = l.length === 0;
  if (!l.length) return;
  const premier = l[0].m;
  ui.epingles.replaceChildren(...[menu.icone("epingler", 16),
    el("span", { class: "bandeau-texte" }, ligneApercu(premier ? apercuDe(premier) : { texte: "Message épinglé" }, 70)),
    l.length > 1 ? el("span", { class: "bandeau-nb", text: `${l.length} épinglés` }) : null,
    premier && premier.media ? miniature(premier, "miniature mini-bandeau") : null].filter(Boolean));
  ui.epingles.setAttribute("aria-label", `${l.length} message${l.length > 1 ? "s" : ""} épinglé${l.length > 1 ? "s" : ""} : afficher la liste`);
}
function ouvrirListeEpingles() {
  const l = elementsEpingles();
  menu.ouvrirEpingles({
    elements: l.map(({ id, m }) => ({ id, auteur: m ? auteurDe(m.sender_id) : "Message", texte: m ? extrait(m.body, 140) : "Chargement…", ligne: m ? ligneApercu(apercuDe(m), 140) : null, mini: m && m.media ? miniature(m) : null,
      heure: m ? heure(m.created_at) : "", attente: actions.has("pin:" + id) })),
    onChoisir: (id) => allerAuMessage(id),
    onDesepingler: (id) => basculerEpingle(id),
  });
}

// ----- Supprimer pour moi (local uniquement, aucun appel serveur) -----
async function masquerPourMoi(ids) {
  quitterSelection();
  ids.forEach((id) => masques.add(id));
  if (ids.includes(reponseA)) reponseA = null;
  await local.ajouterMasques(ids);
  rendre({ conserverPosition: true });
  notifier();
  toast(`${pluriel(ids.length, "message")} supprimé${ids.length > 1 ? "s" : ""} sur ce téléphone`, "info");
}

// ----- Supprimer pour tout le monde (auteur uniquement : le serveur le vérifie pour CHAQUE message) -----
async function supprimerPourTous(ids, recus) {
  const liste = ids.map((id) => msgs.get(id)).filter(Boolean);
  const apercu = liste.slice(0, 5).map((m) => `• ${extrait(m.body, 50)}`);
  if (liste.length > 5) apercu.push(`… et ${liste.length - 5} autre(s)`);
  if (recus) apercu.push("", `Messages reçus non supprimés : ${recus}.`);
  const oui = await menu.confirmer({ titre: `Supprimer ${pluriel(liste.length, "message")} pour tout le monde ?`, texte: apercu.join("\n"), bouton: "Supprimer pour tout le monde" });
  if (!oui) return;
  quitterSelection();
  let n = 0;
  for (const m of liste) {
    if (m.statut !== "ok" || m.sender_id !== state.me.id || m.supprime) continue;
    const id = m.id;
    await poserAction({ cle: "suppr:" + id, type: "suppr", message_id: id, at: dateAction(), essais: 0, texte: m.body, media: m.media || null });
    m.supprime = true; m.body = "";
    if (actions.get("pin:" + id)) await finirAction("pin:" + id);
    epingles.set(id, { pinned: false, changed_at: dateAction() });
    if (reponseA === id) reponseA = null;
    aSauvegarder(id);
    n++;
  }
  rendre({ conserverPosition: true });
  notifier();
  toast(navigator.onLine === false ? "Suppression en attente de connexion" : `${pluriel(n, "message")} supprimé${n > 1 ? "s" : ""} pour tout le monde`, "info");
  traiterActions();
}

// ----- File d'actions : envoi au serveur, sans doublon, sans jamais bloquer la discussion -----
const refusDefinitif = (e) => Boolean(e) && /^(42501|22023|23503|22P02|P0001)$/.test(String(e.code || ""));
async function traiterActions() {
  if (!demarre || !state.me) return;
  if (actionsEnCours) { actionsRelance = true; return; }
  actionsEnCours = true;
  try {
    do {
      actionsRelance = false;
      const liste = [...actions.values()].sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
      for (const a of liste) {
        if (!demarre || actions.get(a.cle) !== a) continue;
        let data = null, error = null;
        try {
          if (a.type === "pin") ({ data, error } = await sb.rpc("set_message_pin", { p_message_id: a.message_id, p_pinned: a.valeur, p_at: a.at }));
          else if (a.type === "suppr") ({ data, error } = await sb.rpc("delete_message_for_all", { p_message_id: a.message_id }));
          else { await finirAction(a.cle); continue; }
        } catch (e) { error = e; }
        if (error && estReseau(error)) break;                               // hors ligne : elle reste EN ATTENTE
        if (error) {
          a.essais = (a.essais || 0) + 1;
          if (refusDefinitif(error) || a.essais >= MAX_ESSAIS_ACTION) await echecAction(a, error);
          else await local.ecrireAction(a);                                 // erreur passagère : nouvel essai plus tard
          continue;
        }
        await actionSynchronisee(a, data);                                  // SYNCHRONISÉE : confirmée par le serveur
      }
    } while (actionsRelance);
  } finally { actionsEnCours = false; }
}

async function actionSynchronisee(a, resultat) {
  await finirAction(a.cle);
  if (a.type === "pin") {
    if (resultat === "ok") { epingles.set(a.message_id, { pinned: a.valeur, changed_at: a.at }); local.ecrireEpingles([{ message_id: a.message_id, pinned: a.valeur, changed_at: a.at }]); }
    else synchroEtats();                                                    // « stale » (action plus récente ailleurs), supprimé ou inconnu : on prend l'état du serveur
  } else if (a.type === "suppr" && resultat === "not_found") {
    await restaurerSuppression(a, "Ce message n'existe plus sur le serveur.");
    return;
  } else if (a.type === "suppr" && a.media) {
    imgs.delete(a.message_id);
    photos.supprimerFichier(a.media.path);   // la photo disparaît aussi du stockage du serveur
  }
  rendre({ conserverPosition: true });
}

async function echecAction(a, error) {
  await finirAction(a.cle);
  if (a.type === "pin") {
    toast("Épinglage non synchronisé : " + traduireErreur(error), "erreur");
    synchroEtats();
  } else if (a.type === "suppr") {
    await restaurerSuppression(a, "Suppression refusée : " + traduireErreur(error));
    return;
  }
  rendre({ conserverPosition: true });
}

async function restaurerSuppression(a, raison) {
  const m = msgs.get(a.message_id);
  if (m && a.texte) { m.supprime = false; m.body = a.texte; m.media = a.media || m.media || null; aSauvegarder(m.id); }
  toast(raison, "erreur");
  rendre({ conserverPosition: true });
}

// ----- État du serveur : suppressions pour tous et épingles (rattrapage et temps réel) -----
function appliquerSuppression(id) {
  const m = msgs.get(id);
  if (m && !m.supprime) { oublierPhotoDe(m); m.supprime = true; m.body = ""; m.media = null; aSauvegarder(id); }
  const p = parentsExt.get(id); if (p) { p.supprime = true; p.body = ""; }
  const e = epingles.get(id); if (e) e.pinned = false;
  fermerNotification(id);
}

let etatsEnCours = false;
async function synchroEtats() {
  if (!demarre || etatsEnCours) return;
  etatsEnCours = true;
  try {
    // 1. Messages supprimés pour tout le monde : curseur propre aux suppressions (un message ancien supprimé aujourd'hui n'est pas rattrapé par la date de création).
    const curs = await local.lireMeta("curseur_suppr");
    let depuis = curs && curs.depuis ? new Date(Date.parse(curs.depuis) - MARGE_CURSEUR_MS).toISOString() : null;
    let dernier = curs && curs.depuis ? curs.depuis : null, nb = 0;
    const supprimes = [];
    for (let page = 0; page < PAGES_RATTRAPAGE; page++) {
      let q = sb.from("messages").select("id, deleted_at").not("deleted_at", "is", null);
      if (depuis) q = q.gt("deleted_at", depuis);
      const { data, error } = await q.order("deleted_at", { ascending: true }).limit(200);
      if (error) throw error;
      for (const r of data) { appliquerSuppression(r.id); supprimes.push(r.id); }
      nb += data.length;
      if (data.length) { dernier = data[data.length - 1].deleted_at; depuis = dernier; }
      if (data.length < 200) break;
    }
    if (supprimes.length) await local.marquerSupprimes(supprimes);
    if (await sauvegarder()) await local.ecrireMeta("curseur_suppr", { depuis: dernier || new Date(Date.now() - 10 * 60 * 1000).toISOString() });

    // 2. Épingles communes : l'état du serveur remplace la copie locale (mes actions en attente restent visibles par-dessus).
    const pins = await sb.from("message_pins").select("message_id, pinned, changed_at");
    if (pins.error) throw pins.error;
    epingles.clear();
    for (const e of pins.data) epingles.set(e.message_id, { pinned: e.pinned, changed_at: e.changed_at });
    await local.ecrireEpingles(pins.data, true);

    // (Les messages « supprimés pour moi » ne passent JAMAIS par le serveur : rien à relire ici.)
    if (nb || pins.data.length || epingles.size) { rendre({ conserverPosition: true }); notifier(); }
  } catch { /* hors ligne : au prochain événement */ }
  finally { etatsEnCours = false; }
}

// Photo d'un message supprimé pour tout le monde : copie retirée de cet appareil.
function oublierPhotoDe(m) {
  const chemin = (m && m.media && m.media.path) || (m && m.media_path) || null;
  if (m && m.id) imgs.delete(m.id);
  if (chemin) photos.oublier(chemin);
}

// V0.12 : photos déjà dans la discussion (les plus récentes d'abord), proposées dans l'écran de sélection.
// ----- Volets des trois boutons -----
const volet_vide = (texte) => el("p", { class: "volet-vide", text: texte });
function ouvrirPuis(faire) {
  window.addEventListener("hashchange", () => setTimeout(faire), { once: true });
  naviguer(CONVERSATION);
}

// Galerie « Photos » (accueil de la discussion et discussion). Toucher = ouvrir la photo ; APPUI LONG = sélectionner
// (puis toucher pour ajouter / retirer) ; barre : Renvoyer, Partager, Supprimer ; Retour ou ✕ = quitter la sélection.
// V0.16.18 : petite copie (320 px) de chaque photo pour la grille : le défilement reste fluide (les photos entières pèsent lourd à décoder).
const vignettes = new Map();   // chemin -> url ; shortcut: gardées jusqu'à la fermeture de l'app, quelques Ko chacune
const vignettesEnCours = new Map();
let fileVignettes = Promise.resolve();   // une à la fois : pas de pic de décodage pendant l'ouverture du volet
function vignette(chemin) {
  if (vignettes.has(chemin)) return Promise.resolve(vignettes.get(chemin));
  if (!vignettesEnCours.has(chemin)) {
    const p = fileVignettes.then(() => creerVignette(chemin));
    fileVignettes = p.catch(() => {});
    vignettesEnCours.set(chemin, p);
    p.finally(() => vignettesEnCours.delete(chemin)).catch(() => {});
  }
  return vignettesEnCours.get(chemin);
}
async function creerVignette(chemin) {
  try {
    if (photos.estVideo(chemin)) {   // vidéo : jamais téléchargée juste pour sa vignette
      const locale = await local.lirePhoto(chemin);
      const url = locale ? (await images(locale))[0] : null;
      if (url) vignettes.set(chemin, url);
      return url;
    }
    const blob = await photos.blobPhoto(chemin);
    if (!blob) return null;
    const bmp = await createImageBitmap(blob, { resizeWidth: 320, resizeQuality: "medium" });
    const c = el("canvas"); c.width = bmp.width; c.height = bmp.height;
    c.getContext("2d").drawImage(bmp, 0, 0); bmp.close();
    const petite = await new Promise((ok) => c.toBlob(ok, "image/jpeg", 0.8));
    if (!petite) throw new Error("vignette");
    const url = URL.createObjectURL(petite);
    vignettes.set(chemin, url);
    return url;
  } catch { return photos.urlPhoto(chemin); }   // navigateur sans redimensionnement : la photo entière, comme avant
}
function voletPhotos() {
  const { corps, fermer } = ouvrirVolet("Photos");
  if (!photosDeLaDiscussion().length) return corps.append(volet_vide("Les photos de la discussion apparaîtront ici."));
  grillePhotos(corps, fermer);
}

// Grille avec sélection (appui long), partagée par le volet « Photos » et l'écran d'envoi (« Dans la discussion »).
function grillePhotos(corps, fermer) {
  const choisies = new Set();      // chemins sélectionnés
  const fichiers = new Map();      // chemin -> File, préparé d'avance : le partage exige un geste direct
  let avale = false, couchePosee = false;
  const grille = el("div", { class: "volet-grille" });
  const nb = el("span", { class: "vg-nb" });
  const ordre = () => photosDeLaDiscussion().filter((c) => choisies.has(c)).reverse();   // du plus ancien au plus récent
  const bouton = (icone, libelle, auClic) => el("button", { type: "button", class: "vg-btn", "aria-label": libelle, title: libelle, onclick: auClic }, menu.icone(icone, 22));
  const barre = el("div", { class: "vg-barre", hidden: true },
    el("button", { type: "button", class: "vg-x", "aria-label": "Annuler la sélection", text: "✕", onclick: () => quitter() }), nb,
    bouton("renvoyer", "Renvoyer", () => renvoyer()), bouton("partager", "Partager", () => partager()), bouton("supprimer", "Supprimer", () => supprimer()));
  corps.append(barre, grille);

  function maj() {
    const n = choisies.size;
    barre.hidden = n === 0;
    nb.textContent = String(n); nb.setAttribute("aria-label", `${n} sélectionnée${n > 1 ? "s" : ""}`);
    grille.classList.toggle("en-choix", n > 0);
    for (const t of grille.children) t.classList.toggle("choisie", choisies.has(t.dataset.chemin));
    if (n && !couchePosee) { couchePosee = true; couche(quitter, () => choisies.size > 0); }   // Retour du téléphone : d'abord quitter la sélection
    if (!n) couchePosee = false;
  }
  function quitter() { choisies.clear(); maj(); }
  function basculer(chemin, forcer = false) {
    if (forcer || !choisies.has(chemin)) choisies.add(chemin); else choisies.delete(chemin);
    if (choisies.has(chemin) && !fichiers.has(chemin)) {
      photos.blobPhoto(chemin).then((b) => { if (b) fichiers.set(chemin, photos.enFichier(b, `onlyus-${fichiers.size + 1}-${Date.now()}`)); }).catch(() => {});
    }
    maj();
  }
  const vue = new IntersectionObserver((entrees) => {   // V0.16.17 : chaque photo ne se charge que quand sa case devient visible (le volet s'ouvre vite)
    for (const e of entrees) {
      if (!e.isIntersecting) continue;
      vue.unobserve(e.target);
      const img = e.target.querySelector("img");
      vignette(e.target.dataset.chemin).then((u) => { if (u) img.src = u; }).catch(() => {});
    }
  });
  function tuile(chemin) {
    const img = el("img", { alt: "", draggable: "false", decoding: "async" });
    const t = el("button", { type: "button", class: "vg-tuile", "aria-label": "Voir la photo" }, img, el("span", { class: "vg-coche", "aria-hidden": "true", text: "✓" }));
    t.dataset.chemin = chemin;
    if (photos.estVideo(chemin)) t.classList.add("est-video");
    vue.observe(t);
    let minuteur = 0, x0 = 0, y0 = 0;
    const lacher = () => { clearTimeout(minuteur); minuteur = 0; };
    t.addEventListener("pointerdown", (e) => {
      avale = false; x0 = e.clientX; y0 = e.clientY; lacher();
      minuteur = setTimeout(() => { minuteur = 0; avale = true; navigator.vibrate?.(15); basculer(chemin, true); }, 450);
    });
    t.addEventListener("pointermove", (e) => { if (minuteur && Math.hypot(e.clientX - x0, e.clientY - y0) > 10) lacher(); });
    for (const n of ["pointerup", "pointercancel", "pointerleave"]) t.addEventListener(n, lacher);
    t.addEventListener("contextmenu", (e) => e.preventDefault());
    t.addEventListener("click", () => {
      if (avale) { avale = false; return; }   // le relâchement qui suit l'appui long ne compte pas
      if (choisies.size) return basculer(chemin);
      const m = messageDePhoto(chemin);
      if (m && m.media) ouvrirPhoto(m, fermer, true); else photos.ouvrirVisionneuse({ chemin });
    });
    return t;
  }
  function dessiner() {
    const chemins = photosDeLaDiscussion();
    for (const c of [...choisies]) if (!chemins.includes(c)) choisies.delete(c);   // photos supprimées entre-temps
    if (!chemins.length) return fermer();
    grille.replaceChildren(...chemins.map(tuile));
    maj();
  }

  async function supprimer() {
    const ms = ordre().map(messageDePhoto).filter(Boolean);
    if (!ms.length) return;
    for (const m of ms) selectionner(m.id);
    await supprimerSelection();
    quitterSelection();
    dessiner();   // retire les photos supprimées ; si l'on a annulé, la sélection reste
  }
  async function renvoyer() {
    const chems = ordre();
    if (!chems.length) return;
    const blobs = await Promise.all(chems.map((c) => photos.blobPhoto(c)));
    const liste = blobs.map((b, k) => b && photos.enFichier(b, `onlyus-${k + 1}`)).filter(Boolean);
    if (!liste.length) return toast("Photos indisponibles pour le moment.", "info");
    fermer();
    envoyerPhotos(liste);   // aperçu : légendes possibles avant l'envoi
  }
  async function partager() {
    const liste = ordre().map((c) => fichiers.get(c));
    if (!liste.length) return;
    if (liste.some((f) => !f)) return toast("Photos en cours de chargement…", "info");
    try {
      if (navigator.canShare?.({ files: liste })) await navigator.share({ files: liste });
      else {
        for (const f of liste) {
          const a = el("a", { href: URL.createObjectURL(f), download: f.name });
          document.body.append(a); a.click(); a.remove();
          setTimeout(() => URL.revokeObjectURL(a.href), 60000);
        }
      }
    } catch (e) { if (e.name !== "AbortError") toast("Partage impossible sur cet appareil.", "erreur"); }
  }
  dessiner();
}

function voletEpingles() {
  const { corps } = ouvrirVolet("Épinglés");
  const liste = elementsEpingles();
  if (!liste.length) return corps.append(volet_vide("Aucun message épinglé. Appuyez longuement sur un message pour l'épingler."));
  corps.append(...liste.map(({ id, m }) => el("button", { type: "button", class: "volet-ligne", onclick: () => ouvrirPuis(() => allerAuMessage(id)) },
    el("span", { class: "epingle-corps" },
      el("strong", { text: m ? auteurDe(m.sender_id) : "Message" }),
      ligneApercu(m ? apercuDe(m) : { texte: "Chargement…" }, 140),
      el("small", { text: m ? heure(m.created_at) : "" })),
    m && m.media ? miniature(m, "miniature grande") : null)));
}

async function voletStickers() {
  const { corps, fermer } = ouvrirVolet("Stickers");
  let liste = [];
  try { liste = await stickers.lister(); } catch { return corps.append(volet_vide("Stickers indisponibles sur cet appareil.")); }
  const grille = el("div", { class: "volet-grille" },
    el("button", { type: "button", class: "volet-creer", text: "+ Créer", onclick: () => { fermer(); ouvrirPuis(stickers.creerNouveau); } }));
  for (const s of liste) {
    const url = URL.createObjectURL(s.blob);
    grille.append(el("button", { type: "button", "aria-label": "Envoyer le sticker", onclick: () => { fermer(); ouvrirPuis(() => stickers.envoyerEnregistre(s)); } },
      el("img", { src: url, alt: "", onload: () => URL.revokeObjectURL(url) })));
  }
  corps.append(grille);
}

function photosDeLaDiscussion() {
  return messagesPhotos().reverse().map(cheminDe);   // les plus récentes d'abord (galerie et écran « Photos »)
}

// ---------- Envoi ----------
// V0.11 : photos. Aperçu plein écran (légende, plusieurs photos) puis chaque photo devient un message de la discussion.
async function envoyerPhotos(fichiers) {
  if (!state.me) return;
  const liste = await photos.ouvrirApercu(fichiers);
  if (!liste || !liste.length) return false;
  // V0.13 : plusieurs photos avec une seule légende (ou aucune) = un seul bloc. Deux légendes ou plus = messages séparés.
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
  const origine = premiere && reponseA ? msgs.get(reponseA) : null;
  const reply_to = origine && origine.statut === "ok" && !origine.supprime && !masques.has(origine.id) ? origine.id : null;
  if (premiere) reponseA = null;
  photos.retenir(chemin, blob);
  msgs.set(id, { id, sender_id: state.me.id, body: legende || (sticker.startsWith("_v") ? "Vidéo" : photos.LEGENDE_DEFAUT), created_at: new Date().toISOString(), statut: "envoi",
    reply_to, media: { path: chemin, w, h }, fichier: blob });   // fichier : gardé tant que l'envoi n'est pas confirmé
  local.mettreEnAttente(msgs.get(id));
  return id;
}

async function envoyer(texte) {
  const body = texte.trim();
  if (!body) return;
  if (body.length > 4000) return toast("Message trop long (4000 caractères maximum).", "erreur");
  const id = crypto.randomUUID(); // id fixé par le client : pas de doublon avec l'écho temps réel
  const origine = reponseA ? msgs.get(reponseA) : null;
  const reply_to = origine && origine.statut === "ok" && !origine.supprime && !masques.has(origine.id) ? origine.id : null;
  reponseA = null;
  msgs.set(id, { id, sender_id: state.me.id, body, created_at: new Date().toISOString(), statut: "envoi", reply_to });
  await local.mettreEnAttente(msgs.get(id));   // V0.6 : survit à une fermeture avant l'envoi
  rendre({ versBas: true });
  notifier();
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
  // V0.11 : photo -> d'abord le fichier (bucket privé), ensuite seulement le message.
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
  // V0.13 : si le serveur refuse le nom de fichier d'un bloc, la photo repart seule sous le nom habituel.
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
    reseauRetabli();                               // V0.19.3 : envoi réussi après une coupure -> « Connexion rétablie »
    actuel.fichier = null;                         // la copie reste sur l'appareil (photos.retenir) et sur le serveur
    aSauvegarder(id);                              // passe de la file d'attente au cache confirmé
  }
  rendre();
  notifier();
}

// Renvoie les messages restés en attente (réseau revenu, réouverture de l'application…).
function renvoyerAttente() {
  if (!demarre || !state.me) return;
  for (const m of msgs.values()) {
    if (m.statut === "envoi" && m.sender_id === state.me.id && !envoisEnVol.has(m.id)) transmettre(m.id);
  }
}
