// Discussion privée : envoi optimiste, temps réel, rattrapage après coupure.
// Rappel : les messages sont en CLAIR côté serveur (pas de chiffrement de bout en bout en V0.1).
import { demarrer as demarrerBibliotheque } from "./bibliotheque.js";
import { ouvrirMoitie } from "../profil/moitie.js";
import { attendre } from "../outils/attente.js";
import * as ecrit from "./ecrit.js";
import { ouvrirFenetreTheme } from "./fenetre-theme.js";
import { creerSelecteur } from "./emoji.js";
import { creerPieces } from "./pieces.js";
import * as stickers from "./stickers.js";
import { retour, conversationOuverte, CONVERSATION, naviguer, couche } from "../outils/navigation.js";
import { sb } from "../outils/supabase.js";
import { state } from "../outils/state.js";
import { el, toast, traduireErreur, boutonRetour } from "../outils/ui.js";
import { appliquerAvatar } from "../profil/avatar.js";
import { chargerProfils } from "../profil/profiles.js";
import { lireReglage } from "./receipts.js";
import * as local from "../outils/local-db.js";
import * as reglages from "../profil/reglages.js";
import * as menu from "./message-menu.js";
import { creerBarre, activerGlissement } from "./selection.js";
import * as photos from "./photos.js";
import * as video from "./video.js";
import { duo } from "../outils/mascottes.js";
import { partage, ui, choisis, msgs, notifier, ms, triees, PAGES_RATTRAPAGE, connecte, aSauver, epingles, majConnexion, envoisEnVol, imgs, masques, actions, parentsExt, parentsEssayes } from "./chat-partage.js";
import { selectionner_messages, PAGE, fusionner, avancerCurseur, fusionnerLocal, lireCurseur, MARGE_CURSEUR_MS, signalerEntrants, sonderPhotos, chargerCache, sauvegarder } from "./chat-donnees.js";
import { messageDePhoto, ouvrirPhoto, idsDe, rendre } from "./chat-bulles.js";
import { envoyerSticker, envoyerPhotos, envoyer, estReseau, renvoyerAttente } from "./chat-envoi.js";
import { verifierLecture, signalerDistribution, chargerStatuts, reglageChange, appliquerLecture, appliquerDistribution } from "./chat-statuts.js";
import { ouvrirListeEpingles, annulerReponse, quitterSelection, supprimerSelection, copierSelection, epinglerSelection, repondreSelection, favoriSelection, telechargerSelection, plusSelection, selectionner, demarrerReponse, majSelection, synchroEtats, appliquerSuppression } from "./chat-actions.js";
import { montrerBulleMusique, retirerBulleMusique } from "./bulle-musique.js";
import { photosDeLaDiscussion, grillePhotos, voletPhotos, voletEpingles, voletStickers, voletFichiers, voletMusique, ouvrirFichierDiscussion, voletFavoris } from "./chat-galeries.js";
window.addEventListener("onlyus:favoris", () => { if (ui.liste?.isConnected) rendre(); });
window.addEventListener("onlyus:fichier", (e) => ouvrirFichierDiscussion(e.detail, (f) => ui.pieces.choisirFichier(f)));

// ---------- Interface ----------
export function init(racine) {
  if (partage.initDone) return;
  partage.initDone = true;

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
    enterkeyhint: matchMedia("(pointer: coarse)").matches ? "enter" : "send",   // sur téléphone, Entrée = saut de ligne -> le clavier affiche « retour », pas « Envoyer »
    autocomplete: "off",
  });
  ui.bouton = el("button", { class: "envoyer", type: "submit", "aria-label": "Envoyer" });
  ui.bouton.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3.4 20.4 21 12 3.4 3.6l-.01 6.5L15 12 3.39 13.9z"/></svg>';

  // accès aux messages épinglés (dans la discussion, aucune nouvelle page) et aperçu de la réponse en cours.
  ui.epingles = el("button", { class: "bandeau-epingles", type: "button", hidden: true, onclick: ouvrirListeEpingles });
  ui.apercuTitre = el("strong");
  ui.apercuTexte = el("span");
  ui.apercuMini = el("span", { class: "apercu-mini" });
  ui.apercu = el("div", { class: "apercu-reponse", hidden: true },
    el("div", { class: "apercu-corps" }, ui.apercuTitre, ui.apercuTexte), ui.apercuMini,
    el("button", { type: "button", class: "apercu-annuler", "aria-label": "Annuler la réponse", text: "✕", onclick: () => annulerReponse() }));
  // V0.10.2 (style WhatsApp) : l'aperçu de la réponse est DANS le bloc de saisie, au-dessus du texte.
  ui.emojis = creerSelecteur(ui.saisie, { autocollants: stickers.creerPanneau({ envoyer: (s) => attendre("sticker", () => envoyerSticker(s), 700) }) });
  setTimeout(() => video.nettoyer(), 8000);   // vidéos de plus de 7 jours
  ui.pieces = creerPieces(ui.saisie, { surPhotos: envoyerPhotos, recentes: photosDeLaDiscussion, galerie: grillePhotos,
    ouvrirPhoto: (chemin, avant) => { const m = messageDePhoto(chemin); if (m && m.media) ouvrirPhoto(m, avant, true); else photos.ouvrirVisionneuse({ chemin }); } });   // photos dans la discussion
  ui.champ = el("div", { class: "champ-saisie" }, ui.apercu, el("div", { class: "ligne-saisie" }, ui.emojis.bouton, ui.saisie, ui.pieces.bouton, ui.pieces.boutonGalerie));
  ui.form = el("form", { class: "composer", autocomplete: "off" }, ui.champ, ui.bouton);

  ui.barre = creerBarre({ retour: quitterSelection, supprimer: supprimerSelection, copier: copierSelection,
    epingler: epinglerSelection, repondre: repondreSelection,
    favori: favoriSelection, telecharger: telechargerSelection, plus: plusSelection });
  couche(quitterSelection, () => choisis.size > 0, true);   // Retour quitte la sélection de messages
  // présentation compacte / développée.
  const fleche = boutonRetour("Fermer la conversation", () => retour("#/discussion"), "chat-retour");
  const troisPoints = el("button", { type: "button", class: "btn-points", "aria-label": "Thème de discussion", text: "⋮", onclick: () => ouvrirFenetreTheme() });
  const voile = el("button", { type: "button", class: "chat-voile", "aria-label": "Ouvrir la conversation", onclick: () => naviguer(CONVERSATION) });
  // Trois boutons : chacun ouvre un volet par le bas, sans quitter la page Discussion.
  const action = (nom, trace, faire) => {
    const bloc = el("span", { class: "bloc", "aria-hidden": "true" });
    bloc.innerHTML = `<svg viewBox="0 0 24 24">${trace}</svg>`;
    return el("button", { type: "button", "aria-haspopup": "dialog", "data-nom": nom, onclick: faire }, bloc, el("small", { text: nom }));
  };
  const actionsHaut = el("div", { class: "chat-actions" },
    action("Photos", '<rect x="3" y="3" width="18" height="18" rx="4"/><circle cx="8.5" cy="8.5" r="1.6"/><path d="m21 15-5-5L5 21"/>', voletPhotos),
    action("Épinglés", '<path d="M9 3h6l-1 6 3.5 3.5V15h-11v-2.5L10 9zM12 15v6"/>', voletEpingles),
    action("Stickers", '<path d="M14 3H7a4 4 0 0 0-4 4v10a4 4 0 0 0 4 4h7l7-7V7a4 4 0 0 0-4-4zM14 21v-3a4 4 0 0 1 4-4h3M8 10h.01M15 10h.01M8.500 14c1 1.200 2.200 1.700 3.500 1.600"/>', voletStickers),
    action("Fichier", '<path d="M14 3H6v18h12V7zM14 3v4h4M9 13h6M9 17h6"/>', () => voletFichiers({ envoyer: (f) => ui.pieces.choisirFichier(f) })),
    action("Musique", '<path d="M9 18V5l11-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="17" cy="16" r="3"/>', () => voletMusique({ envoyer: (f) => ui.pieces.choisirFichier(f) })),
    action("Favoris", '<path d="M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1.1 5.9L12 16.9l-5.3 2.8 1.1-5.9-4.3-4.1 5.9-.8z"/>', () => voletFavoris({ envoyer: (f) => ui.pieces.choisirFichier(f) })));
  racine.append(
    actionsHaut,
    ui.chat = el("div", { class: "chat compact" },
      voile,
      ui.barre.element,
      ui.entete = el("div", { class: "chat-entete" }, fleche, ui.avatar, el("div", { class: "chat-id" }, ui.nom, el("small", {}, ui.point, ui.statut)), troisPoints),
      ui.epingles, ui.fil, ui.pieces.zone, ui.form, ui.emojis.panneau, ui.pieces.panneau)
  );
  for (const n of [ui.avatar, ui.nom.parentElement]) { n.style.cursor = "pointer"; n.addEventListener("click", ouvrirMoitie); }
  addEventListener("onlyus:surnom", majEntete);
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
  ui.liste.addEventListener("pointerdown", () => { partage.avalerClic = false; }, true);
  ui.liste.addEventListener("click", (e) => {
    e.target.closest(".emo, .bulle.sticker img")?.animate(matchMedia("(prefers-reduced-motion: reduce)").matches ? []
      : [{ scale: 1 }, { scale: 1.35, rotate: "-8deg" }, { scale: .95, rotate: "6deg" }, { scale: 1, rotate: "0deg" }], { duration: 500 });
  });
  ui.liste.addEventListener("click", (e) => {
    const li = e.target.closest("li.msg");
    if (partage.avalerClic) { partage.avalerClic = false; e.stopPropagation(); return; }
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
  // image collée (« Coller », clavier GIF) -> aperçu sticker avant envoi. Un texte collé garde le comportement normal.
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

let finAnimation = 0;
export function show(ecran = "") {
  const compact = ecran !== "conversation";
  clearTimeout(finAnimation);
  const change = ui.chat.classList.contains("compact") !== compact;
  const avant = ui.chat.getBoundingClientRect();
  ui.chat.classList.add("anime"); ui.chat.parentElement.classList.add("anime");
  ui.chat.classList.toggle("compact", compact);
  ui.chat.parentElement.classList.toggle("compacte", compact);
  // La mise en page change UNE fois ; seule l'apparence est animée (pas de recalcul à chaque image).
  if (change && avant.height && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
    const apres = ui.chat.getBoundingClientRect();
    ui.chat.animate(compact
      ? [{ transform: `translateY(${avant.top - apres.top}px)`, opacity: .5 }, { transform: "none", opacity: 1 }]
      : [{ clipPath: `inset(${Math.max(0, avant.top - apres.top)}px ${Math.max(0, apres.right - avant.right)}px ${Math.max(0, apres.bottom - avant.bottom)}px ${Math.max(0, avant.left - apres.left)}px round 24px)` }, { clipPath: "inset(0px 0px 0px 0px round 0px)" }],
      { duration: 300, easing: "cubic-bezier(.2,.8,.2,1)" });
  }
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
  partage.plusAnciens = data.length === PAGE;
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
  // d'abord ce qui est déjà sur l'appareil (fonctionne hors connexion), puis le serveur pour compléter.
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
    partage.plusAnciens = locaux.length + data.length === PAGE || Boolean(r.error);
  } else partage.plusAnciens = true;
  ui.plus.disabled = false;
  rendre({ conserverPosition: true });
  chargerStatuts();
}

// Récupère ce qui a pu être manqué (écran verrouillé, coupure réseau…)
async function rattraper() {
  if (!partage.demarre) return;
  const confirmes = [...msgs.values()].filter((m) => m.statut === "ok");
  try {
    if (!confirmes.length) return await chargerRecents();
    // on repart du curseur enregistré (et non du dernier message vu, qui peut venir du temps réel).
    // Sans curseur (première mise à jour) : ancien comportement, puis le curseur s'installe.
    const dernierVu = confirmes.reduce((a, b) => (ms(b) > ms(a) ? b : a)).created_at;
    const curseur = await lireCurseur();
    let depuis = curseur && Date.parse(curseur) < Date.parse(dernierVu)
      ? new Date(Date.parse(curseur) - MARGE_CURSEUR_MS).toISOString() : dernierVu;
    const nouveaux = [];
    // après une longue absence (cache local ancien), on rattrape page par page, sans trou.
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
  demarrerBibliotheque();
  if (partage.demarre) return;
  partage.demarre = true;
  montrerBulleMusique();
  statutConnexion(false);
  // « d'abord l'appareil ». Réglage de lecture et messages viennent du téléphone, la discussion s'affiche tout de
  // suite ; le serveur ne fait ensuite que compléter, en arrière-plan (une connexion lente ne bloque plus rien).
  partage.reglageActif = reglages.lire("lecture");
  const debutReglage = Date.now();
  sonderPhotos();
  const enCache = await chargerCache();
  lireReglage()
    .then((v) => { if (partage.demarre && reglages.recevoirServeur("lecture", v, debutReglage)) reglageChange(v); })
    .catch(() => { /* hors ligne ou lent : réglage de l'appareil conservé */ });
  (enCache ? rattraper() : chargerRecents()).catch((e) => { if (!enCache && !estReseau(e)) toast(traduireErreur(e), "erreur"); });
  chargerStatuts();
  if (!partage.ecouteReseau) {
    partage.ecouteReseau = true;
    window.addEventListener("online", () => { if (partage.demarre) { statutConnexion(connecte); rattraper(); renvoyerAttente(); } });
    window.addEventListener("offline", () => { if (partage.demarre) statutConnexion(false); });
    // Fermeture ou mise en arrière-plan : enregistrer tout de suite ce qui attend encore (téléphone qui tue l'app).
    window.addEventListener("pagehide", () => { if (aSauver.size) sauvegarder(); });
    document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden" && aSauver.size) sauvegarder(); });
  }

  partage.canal = sb.channel("onlyus-messages")
    .on("postgres_changes", { event: "INSERT", schema: "public", table: "messages" }, (p) => {
      const nouveau = fusionner(p.new);
      rendre();
      notifier();
      if (nouveau) signalerEntrants([p.new]);
      if (p.new.sender_id !== state.me.id) signalerDistribution();
    })
    .on("postgres_changes", { event: "UPDATE", schema: "public", table: "messages" }, (p) => {
      // seul changement possible d'un message = sa suppression pour tout le monde.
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
      if (partage.reglageActif && appliquerLecture(p.new.message_id)) rendre();
    })
    .on("postgres_changes", { event: "INSERT", schema: "public", table: "message_deliveries" }, (p) => {
      // la base ne diffuse que les statuts de MES messages ; indépendant du réglage de lecture.
      if (appliquerDistribution(p.new.message_id)) rendre();
    })
    .subscribe((statut) => {
      statutConnexion(statut === "SUBSCRIBED");
      majConnexion(statut === "SUBSCRIBED");
      if (statut === "SUBSCRIBED") rattraper();
    });

  // Filet de sécurité (iPhone : l'app suspendue peut manquer des événements temps réel)
  clearInterval(partage.minuteurLectures);
  partage.minuteurLectures = setInterval(() => { if (document.visibilityState === "visible") { chargerStatuts(); synchroEtats(); } }, 20000);   // suppressions, épingles et masquages aussi
}

export function stop() {
  retirerBulleMusique();
  quitterSelection();
  partage.demarre = false;
  sauvegarder();                     // ne rien perdre de ce qui était déjà reçu
  envoisEnVol.clear();
  clearInterval(partage.minuteurLectures); partage.minuteurLectures = null;
  partage.dernierMarque = null; partage.marquageEnCours = false; partage.marquageRelance = false; partage.reglageActif = true;
  partage.dernierDistribue = null; partage.distribEnCours = false; partage.distribRelance = false;
  if (partage.canal) { sb.removeChannel(partage.canal); partage.canal = null; }
  majConnexion(false);
  msgs.clear(); imgs.clear(); photos.toutOublier();
  masques.clear(); epingles.clear(); actions.clear(); parentsExt.clear(); parentsEssayes.clear();
  partage.reponseA = null; partage.actionsEnCours = false; partage.actionsRelance = false; partage.etatsEnCours = false;
  menu.fermerFeuille();
  partage.plusAnciens = true;
  if (ui.liste) rendre();
  notifier();
}

export { majEntete };

// Interface publique inchangée pour le reste de l'application.
export { onChange, onIncoming, tempsReelConnecte, onConnexion, dernierMessage } from "./chat-partage.js";
export { elementMessage } from "./chat-bulles.js";
export { reglageChange } from "./chat-statuts.js";
