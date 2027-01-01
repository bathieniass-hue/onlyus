// Discussion : sélection, épingles, réponses et suppressions.
import { apresEnregistrement } from "./bibliotheque.js";
import { sb } from "../outils/supabase.js";
import { state } from "../outils/state.js";
import { el, toast, traduireErreur, heure, lireFavoris, basculerFavoris, telechargerFichiers } from "../outils/ui.js";
import * as local from "../outils/local-db.js";
import * as menu from "./message-menu.js";
import * as photos from "./photos.js";
import * as fichiers from "./fichiers.js";
import { actions, triees, choisis, masques, partage, msgs, ui, epingles, parentsExt, parentsEssayes, notifier, MAX_ESSAIS_ACTION, imgs, PAGES_RATTRAPAGE } from "./chat-partage.js";
import { selectionner_messages, fusionnerLocal, fusionner, mediaDe, colonnes, aSauvegarder, MARGE_CURSEUR_MS, sauvegarder } from "./chat-donnees.js";
import { stickerDe, idsDe, estEpingle, legendeDe, albumDe, rendre, trouver, auteurDe, apercuDe, miniature, ligneApercu, extrait } from "./chat-bulles.js";
import { estReseau } from "./chat-envoi.js";
import { chargerStatuts } from "./chat-statuts.js";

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
  partage.avalerClic = true;
  if (!msgs.has(id) || !state.me) return;
  partage.derniereOuverture = Date.now();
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
    choix().some((m) => m.media), {
      favori: ok.length > 0 && ok.every((m) => lireFavoris().has(m.media && !fichiers.documentDe(m.media.path) ? m.media.path : m.id)),
      sticker: choix().some((m) => m.media && stickerDe(m)),
      fichiers: ok.length > 0 && ok.length === choisis.size && ok.every((m) => m.media && !stickerDe(m)) });
  ui.entete.hidden = choisis.size > 0;
  document.body.classList.toggle("en-selection", choisis.size > 0);
  for (const li of ui.liste.querySelectorAll("li.msg")) {
    const oui = idsDe(li).some((id) => choisis.has(id));
    li.classList.toggle("selection", oui);
    if (choisis.size) li.setAttribute("aria-selected", String(oui)); else li.removeAttribute("aria-selected");
  }
}

// Clé d'un favori : le chemin pour une photo ou vidéo (comme la galerie), l'identifiant du message sinon.
function favoriSelection() {
  const cles = confirmes().map((m) => (m.media && !fichiers.documentDe(m.media.path) ? m.media.path : m.id));
  if (!cles.length) return toast("Ces messages ne sont pas encore envoyés.", "info");
  basculerFavoris(cles);
  quitterSelection();
}

async function telechargerSelection() {
  const liste = await Promise.all(confirmes().filter((m) => m.media).map(async (m, k) => {
    const blob = await photos.blobPhoto(m.media.path), d = fichiers.documentDe(m.media.path);
    return blob && (d ? new File([blob], d.nom, { type: blob.type }) : photos.enFichier(blob, `onlyus-${Date.now()}-${k + 1}`));
  }));
  if (!liste.length || liste.some((f) => !f)) return toast("Fichier indisponible. Vérifiez la connexion.", "erreur");
  telechargerFichiers(liste);
  apresEnregistrement(confirmes().map((m) => m.media?.path));
  quitterSelection();
}

function plusSelection() {
  menu.ouvrirMenu({ message: { texte: "1 message sélectionné", moi: true },
    actions: [{ id: "repondre", libelle: "Répondre", icone: "repondre", onclick: repondreSelection }] });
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
  partage.reponseA = id;
  majApercuReponse();
  ui.saisie.focus();
}
function annulerReponse() { partage.reponseA = null; majApercuReponse(); }
function majApercuReponse() {
  if (!ui.apercu) return;
  const m = partage.reponseA ? trouver(partage.reponseA) : null;
  if (partage.reponseA && (!m || m.supprime || masques.has(partage.reponseA))) partage.reponseA = null;   // le message d'origine a disparu : on n'y répond plus
  ui.apercu.hidden = !partage.reponseA;
  if (!partage.reponseA) return;
  ui.apercuTitre.textContent = `Répondre à ${auteurDe(m.sender_id)}`;
  const a = apercuDe(m);
  ui.apercuTexte.replaceChildren(ligneApercu(a, 100));
  ui.apercuMini.replaceChildren(...(m.media && !a.document ? [miniature(m)] : []));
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
      partage.plusAnciens = true;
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
  if (!partage.demarre || !trouves.length) return;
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
  if (ids.includes(partage.reponseA)) partage.reponseA = null;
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
    if (partage.reponseA === id) partage.reponseA = null;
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
  if (!partage.demarre || !state.me) return;
  if (partage.actionsEnCours) { partage.actionsRelance = true; return; }
  partage.actionsEnCours = true;
  try {
    do {
      partage.actionsRelance = false;
      const liste = [...actions.values()].sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
      for (const a of liste) {
        if (!partage.demarre || actions.get(a.cle) !== a) continue;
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
    } while (partage.actionsRelance);
  } finally { partage.actionsEnCours = false; }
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


async function synchroEtats() {
  if (!partage.demarre || partage.etatsEnCours) return;
  partage.etatsEnCours = true;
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
  finally { partage.etatsEnCours = false; }
}

// Photo d'un message supprimé pour tout le monde : copie retirée de cet appareil.
function oublierPhotoDe(m) {
  const chemin = (m && m.media && m.media.path) || (m && m.media_path) || null;
  if (m && m.id) imgs.delete(m.id);
  if (chemin) photos.oublier(chemin);
}

export { basculerEpingle, fermerNotification, oublierPhotoDe, allerAuMessage, selectionner, supprimerSelection, quitterSelection, majSelection, majBandeauEpingles, majApercuReponse, resoudreInconnus, ouvrirListeEpingles, annulerReponse, copierSelection, epinglerSelection, repondreSelection, demarrerReponse, synchroEtats, appliquerSuppression, traiterActions, elementsEpingles, favoriSelection, telechargerSelection, plusSelection };
