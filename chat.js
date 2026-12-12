// Discussion privée : envoi optimiste, temps réel, rattrapage après coupure.
// Rappel : les messages sont en CLAIR côté serveur (pas de chiffrement de bout en bout en V0.1).
import { sb } from "./supabase.js";
import { state } from "./state.js";
import { el, toast, traduireErreur, heure, jour } from "./ui.js";
import { appliquerAvatar } from "./avatar.js";
import { chargerProfils } from "./profiles.js";
import { lireReglage, marquerLu, lireConfirmations, marquerDistribue, lireDistributions } from "./receipts.js";
import * as local from "./local-db.js";
import * as reglages from "./reglages.js";

const PAGE = 40;
const COLONNES = "id, sender_id, body, created_at";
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
const triees = () => [...msgs.values()].sort((a, b) => ms(a) - ms(b) || (a.id < b.id ? -1 : 1));
export function dernierMessage() {
  const l = triees();
  return l.length ? l[l.length - 1] : null;
}

// Fusionne une ligne serveur ; renvoie true si le message était inconnu.
function fusionner(row) {
  const prec = msgs.get(row.id);
  msgs.set(row.id, { id: row.id, sender_id: row.sender_id, body: row.body, created_at: row.created_at, statut: "ok",
    lu: prec ? prec.lu : false, distribue: prec ? prec.distribue : false });
  aSauvegarder(row.id);
  return !prec || prec.statut !== "ok";   // nouveau pour l'affichage (un message du cache n'est jamais « entrant »)
}

// Message relu depuis le cache local (déjà confirmé par le serveur lors d'une session précédente).
function fusionnerLocal(r) {
  if (msgs.has(r.id)) return false;
  msgs.set(r.id, { id: r.id, sender_id: r.sender_id, body: r.body, created_at: r.created_at, statut: "ok",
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
  const [cache, attente] = await Promise.all([local.lireMessages({ limite: PAGE * 5 }), local.lireAttente()]);
  let n = 0;
  for (const r of cache) n += fusionnerLocal(r);
  for (const a of attente) {
    if (msgs.has(a.id) || !state.me || a.sender_id !== state.me.id) continue;
    msgs.set(a.id, { id: a.id, sender_id: a.sender_id, body: a.body, created_at: a.created_at, statut: a.bloque ? "echec" : "envoi" });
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
  ui.vide = el("p", { class: "vide", text: "Pas encore de message. Dites bonjour 👋" });
  ui.fil = el("div", { class: "chat-fil", role: "log", "aria-live": "polite" }, ui.plus, ui.liste, ui.vide);

  ui.saisie = el("textarea", {
    rows: "1", maxlength: "4000", placeholder: "Écrire un message…", "aria-label": "Message",
    enterkeyhint: "send", autocomplete: "off",
  });
  ui.bouton = el("button", { class: "envoyer", type: "submit", "aria-label": "Envoyer" });
  ui.bouton.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3.4 20.4 21 12 3.4 3.6l-.01 6.5L15 12 3.39 13.9z"/></svg>';
  ui.form = el("form", { class: "composer", autocomplete: "off" }, ui.saisie, ui.bouton);

  racine.append(
    el("div", { class: "chat" },
      el("div", { class: "chat-entete" }, ui.avatar, el("div", {}, ui.nom, el("small", {}, ui.point, ui.statut))),
      ui.fil, ui.form)
  );

  const ajuster = () => {
    ui.saisie.style.height = "auto";
    ui.saisie.style.height = Math.min(ui.saisie.scrollHeight, 140) + "px";
  };
  ui.saisie.addEventListener("input", ajuster);
  ui.saisie.addEventListener("keydown", (e) => {
    // Entrée envoie sur ordinateur ; sur mobile, Entrée = saut de ligne
    if (e.key === "Enter" && !e.shiftKey && matchMedia("(pointer: fine)").matches) {
      e.preventDefault();
      ui.form.requestSubmit();
    }
  });
  ui.saisie.addEventListener("focus", () => document.body.classList.add("clavier"));
  ui.saisie.addEventListener("blur", () => document.body.classList.remove("clavier"));
  ui.bouton.addEventListener("pointerdown", (e) => e.preventDefault()); // garde le clavier ouvert
  ui.form.addEventListener("submit", (e) => {
    e.preventDefault();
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

function elementMessage(m) {
  const moi = m.sender_id === state.me.id;
  let info = heure(m.created_at);
  if (m.statut === "echec") info += " · Échec, toucher pour réessayer";
  const etat = m.lu ? "lu" : m.distribue ? "distribue" : "envoye";
  const coches = moi && m.statut === "ok" ? [cochesEnvoi(etat)] : moi && m.statut === "envoi" ? [iconeHorloge()] : [];
  const li = el("li", { class: `msg ${moi ? "moi" : "autre"} ${m.statut === "ok" ? "" : m.statut}`, "data-id": m.id },
    el("div", { class: "bulle" }, el("p", { text: m.body }), el("small", {}, info, ...coches)));
  if (m.statut === "echec") {
    li.setAttribute("role", "button");
    li.tabIndex = 0;
    li.addEventListener("click", () => transmettre(m.id));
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
  for (const m of liste) {
    const j = jour(m.created_at);
    if (j !== jourPrec) { frag.append(el("li", { class: "jour", text: j })); jourPrec = j; }
    frag.append(elementMessage(m));
  }
  ui.liste.replaceChildren(frag);
  ui.vide.hidden = liste.length > 0;
  ui.plus.hidden = !plusAnciens || liste.length === 0;
  majEntete();

  if (conserverPosition) fil.scrollTop = ancienTop + (fil.scrollHeight - ancienneHauteur);
  else if (versBas || proche) fil.scrollTop = fil.scrollHeight;
  verifierLecture();
}

// ---------- Lecture : « Lu » seulement si la discussion est ouverte, l'écran visible et le message affiché ----------
const discussionOuverte = () => Boolean(ui.fil) && !ui.fil.closest(".vue").hidden && document.visibilityState === "visible";

// Dernier message de l'AUTRE dont le bas est réellement visible dans la zone de discussion.
function dernierEntrantVisible() {
  const zone = ui.fil.getBoundingClientRect();
  if (zone.height < 40) return null; // zone non affichée
  let trouve = null;
  for (const li of ui.liste.querySelectorAll("li.msg.autre")) {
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
const chargerStatuts = () => { chargerLectures(); chargerDistributions(); signalerDistribution(); renvoyerAttente(); };

// Appelé par le Profil quand le réglage change : la base masque / réaffiche les confirmations reçues.
export function reglageChange(actif) {
  reglageActif = actif;
  if (!actif) { for (const m of msgs.values()) m.lu = false; if (ui.liste) rendre(); chargerDistributions(); }   // « Distribué » reste visible
  else { chargerLectures(); verifierLecture(); }
}

export function show() {
  rendre();
  // La photo de l'autre a pu changer depuis la dernière visite (les profils ne sont pas diffusés en temps réel).
  chargerProfils().then(majEntete).catch(() => { /* on garde l'affichage actuel */ });
  requestAnimationFrame(() => { ui.fil.scrollTop = ui.fil.scrollHeight; verifierLecture(); });
}

// ---------- Données ----------
async function chargerRecents() {
  const { data, error } = await sb.from("messages").select(COLONNES)
    .order("created_at", { ascending: false }).limit(PAGE);
  if (error) throw error;
  data.forEach(fusionner);
  plusAnciens = plusAnciens || data.length === PAGE;
  rendre({ versBas: true });
  notifier();
  signalerDistribution();
  local.ecrireMeta("synchro", { derniere: new Date().toISOString() });
  if (data.length) await avancerCurseur(data.reduce((a, b) => (ms(b) > ms(a) ? b : a)).created_at);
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
    const r = await sb.from("messages").select(COLONNES)
      .lt("created_at", depuis).order("created_at", { ascending: false }).limit(PAGE - locaux.length);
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
      const { data, error } = await sb.from("messages").select(COLONNES)
        .gt("created_at", depuis).order("created_at", { ascending: true }).limit(200);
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
  minuteurLectures = setInterval(() => { if (document.visibilityState === "visible") chargerStatuts(); }, 20000);
}

export function stop() {
  demarre = false;
  sauvegarder();                     // ne rien perdre de ce qui était déjà reçu
  envoisEnVol.clear();
  clearInterval(minuteurLectures); minuteurLectures = null;
  dernierMarque = null; marquageEnCours = false; marquageRelance = false; reglageActif = true;
  dernierDistribue = null; distribEnCours = false; distribRelance = false;
  if (canal) { sb.removeChannel(canal); canal = null; }
  majConnexion(false);
  msgs.clear();
  plusAnciens = true;
  if (ui.liste) rendre();
  notifier();
}

// ---------- Envoi ----------
async function envoyer(texte) {
  const body = texte.trim();
  if (!body) return;
  if (body.length > 4000) return toast("Message trop long (4000 caractères maximum).", "erreur");
  const id = crypto.randomUUID(); // id fixé par le client : pas de doublon avec l'écho temps réel
  msgs.set(id, { id, sender_id: state.me.id, body, created_at: new Date().toISOString(), statut: "envoi" });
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
  if (m.statut === "echec") { m.statut = "envoi"; rendre(); }
  let error = null;
  try { ({ error } = await sb.from("messages").insert({ id, body: m.body })); }
  catch (e) { error = e; }
  envoisEnVol.delete(id);
  const actuel = msgs.get(id);
  if (!actuel) return;
  if (error && error.code !== "23505") { // 23505 = déjà enregistré : succès
    if (estReseau(error)) {
      actuel.statut = "envoi";                     // en attente (horloge), sans message d'erreur répété
    } else {
      actuel.statut = "echec";
      local.mettreEnAttente({ ...actuel, bloque: true });
      toast(traduireErreur(error), "erreur");
    }
  } else {
    actuel.statut = "ok";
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
