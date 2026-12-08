// Discussion privée : envoi optimiste, temps réel, rattrapage après coupure.
// Rappel : les messages sont en CLAIR côté serveur (pas de chiffrement de bout en bout en V0.1).
import { sb } from "./supabase.js";
import { state } from "./state.js";
import { el, toast, traduireErreur, heure, jour, initiale } from "./ui.js";

const PAGE = 40;
const COLONNES = "id, sender_id, body, created_at";
const msgs = new Map(); // id -> { id, sender_id, body, created_at, statut: 'envoi'|'ok'|'echec' }
const ecouteurs = { change: new Set(), entrant: new Set() };
let ui = {};
let canal = null;
let demarre = false;
let plusAnciens = true;
let initDone = false;

export const onChange = (fn) => ecouteurs.change.add(fn);
export const onIncoming = (fn) => ecouteurs.entrant.add(fn);
const notifier = () => ecouteurs.change.forEach((f) => f());

const ms = (m) => Date.parse(m.created_at);
const triees = () => [...msgs.values()].sort((a, b) => ms(a) - ms(b) || (a.id < b.id ? -1 : 1));
export function dernierMessage() {
  const l = triees();
  return l.length ? l[l.length - 1] : null;
}

// Fusionne une ligne serveur ; renvoie true si le message était inconnu.
function fusionner(row) {
  const inconnu = !msgs.has(row.id);
  msgs.set(row.id, { id: row.id, sender_id: row.sender_id, body: row.body, created_at: row.created_at, statut: "ok" });
  return inconnu;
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

  document.addEventListener("visibilitychange", () => document.visibilityState === "visible" && rattraper());
  window.addEventListener("online", rattraper);
}

function majEntete() {
  const nom = state.partner ? state.partner.display_name : "Votre moitié";
  ui.nom.textContent = nom;
  ui.avatar.textContent = initiale(nom);
}

function statutConnexion(ok) {
  ui.point.className = ok ? "point ok" : "point";
  ui.statut.textContent = ok ? "Synchronisé" : "Reconnexion…";
}

function elementMessage(m) {
  const moi = m.sender_id === state.me.id;
  let info = heure(m.created_at);
  if (m.statut === "envoi") info += " · Envoi…";
  if (m.statut === "echec") info += " · Échec, toucher pour réessayer";
  const li = el("li", { class: `msg ${moi ? "moi" : "autre"} ${m.statut === "ok" ? "" : m.statut}` },
    el("div", { class: "bulle" }, el("p", { text: m.body }), el("small", { text: info })));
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
}

export function show() {
  rendre();
  requestAnimationFrame(() => { ui.fil.scrollTop = ui.fil.scrollHeight; });
}

// ---------- Données ----------
async function chargerRecents() {
  const { data, error } = await sb.from("messages").select(COLONNES)
    .order("created_at", { ascending: false }).limit(PAGE);
  if (error) throw error;
  data.forEach(fusionner);
  plusAnciens = data.length === PAGE;
  rendre({ versBas: true });
  notifier();
}

async function chargerAnciens() {
  const plusVieux = triees().find((m) => m.statut === "ok");
  if (!plusVieux) return;
  ui.plus.disabled = true;
  const { data, error } = await sb.from("messages").select(COLONNES)
    .lt("created_at", plusVieux.created_at).order("created_at", { ascending: false }).limit(PAGE);
  ui.plus.disabled = false;
  if (error) return toast(traduireErreur(error), "erreur");
  data.forEach(fusionner);
  plusAnciens = data.length === PAGE;
  rendre({ conserverPosition: true });
}

// Récupère ce qui a pu être manqué (écran verrouillé, coupure réseau…)
async function rattraper() {
  if (!demarre) return;
  const confirmes = [...msgs.values()].filter((m) => m.statut === "ok");
  try {
    if (!confirmes.length) return await chargerRecents();
    const dernier = confirmes.reduce((a, b) => (ms(b) > ms(a) ? b : a));
    const { data, error } = await sb.from("messages").select(COLONNES)
      .gt("created_at", dernier.created_at).order("created_at", { ascending: true }).limit(200);
    if (error) throw error;
    const nouveaux = data.filter(fusionner);
    if (nouveaux.length) { rendre(); notifier(); signalerEntrants(nouveaux); }
  } catch { /* hors ligne : on réessaiera au prochain événement */ }
}

export async function start() {
  if (demarre) return;
  demarre = true;
  statutConnexion(false);
  try { await chargerRecents(); }
  catch (e) { toast(traduireErreur(e), "erreur"); }

  canal = sb.channel("onlyus-messages")
    .on("postgres_changes", { event: "INSERT", schema: "public", table: "messages" }, (p) => {
      const nouveau = fusionner(p.new);
      rendre();
      notifier();
      if (nouveau) signalerEntrants([p.new]);
    })
    .subscribe((statut) => {
      statutConnexion(statut === "SUBSCRIBED");
      if (statut === "SUBSCRIBED") rattraper();
    });
}

export function stop() {
  demarre = false;
  if (canal) { sb.removeChannel(canal); canal = null; }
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
  rendre({ versBas: true });
  notifier();
  await transmettre(id);
}

async function transmettre(id) {
  const m = msgs.get(id);
  if (!m) return;
  if (m.statut === "echec") { m.statut = "envoi"; rendre(); }
  const { error } = await sb.from("messages").insert({ id, body: m.body });
  const actuel = msgs.get(id);
  if (!actuel) return;
  if (error && error.code !== "23505") { // 23505 = déjà enregistré : succès
    actuel.statut = "echec";
    toast(traduireErreur(error), "erreur");
  } else {
    actuel.statut = "ok";
  }
  rendre();
  notifier();
}
