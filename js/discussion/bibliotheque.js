// Bibliothèque (musiques et photos) : des copies gardées sur CE téléphone, et les réglages d'ajout.
import * as ajouts from "./ajouts.js";
import { synchroniser } from "./sauvegarde.js";
import { relayer } from "./relais.js";
import * as photos from "./photos.js";
import * as fichiers from "./fichiers.js";
import * as stickers from "./stickers.js";
import { lireHistorique } from "./historique.js";
import { cheminDe } from "./chat-bulles.js";
import { onIncoming } from "./chat-partage.js";
import { state } from "../outils/state.js";
import { actions, epingles } from "./chat-partage.js";
import { el, toast, lireFavoris, basculerFavoris } from "../outils/ui.js";

// Une même musique a toujours la même clé dans la bibliothèque : jamais de doublon.
export const enBibliotheque = (c) => (c.startsWith("local/") ? c : `local/${c.split("/").pop()}`);
// Deux sortes : les musiques et les photos (vidéos comprises, stickers exclus).
const estMusique = (m) => Boolean(cheminDe(m) && fichiers.documentDe(cheminDe(m))?.audio);
const estPhoto = (m) => { const c = cheminDe(m); return Boolean(c && !fichiers.documentDe(c) && !stickers.formeDe(c)); };
const SORTES = { musique: { garde: estMusique, suffixe: "" }, photo: { garde: estPhoto, suffixe: "Photos" } };

// Par sorte : auto (ajouter les reçues, depuis = date d'activation) et enregistrer (« Télécharger » ajoute aussi).
const DEFAUTS = { auto: false, enregistrer: true, depuis: "", vus: [], favoris: false, epingles: false, pris: [], favorisPhotos: false, epinglesPhotos: false, prisPhotos: [], autoPhotos: false, enregistrerPhotos: true, depuisPhotos: "", vusPhotos: [] };
const cle = () => `onlyus-bibliotheque-${state.user.id}`;
export function reglages() {
  try { return { ...DEFAUTS, ...JSON.parse(localStorage.getItem(cle()) || "{}") }; } catch { return { ...DEFAUTS }; }
}
function noter(changes) {
  try { localStorage.setItem(cle(), JSON.stringify({ ...reglages(), ...changes })); } catch { toast("Réglage non enregistré.", "erreur"); }
}
export function regler(nom, oui) {
  const s = nom.endsWith("Photos") ? "Photos" : "";
  noter(nom.startsWith("auto") && oui ? { [nom]: true, [`depuis${s}`]: new Date().toISOString(), [`vus${s}`]: [] } : { [nom]: oui });
}

// Ajoute les éléments de ces messages qui ne sont pas encore dans la bibliothèque.
async function ajouter(messages, regle = null) {
  const deja = new Set((await ajouts.lire()).map(cheminDe));
  const faits = [];
  let ajoutees = 0, echecs = 0;
  for (const m of messages) {
    const c = enBibliotheque(cheminDe(m));
    if (!deja.has(c)) {
      const blob = await photos.blobPhoto(cheminDe(m)).catch(() => null);
      if (!blob) { echecs++; continue; }
      await ajouts.enregistrer({ chemin: c, id: m.id, sender_id: m.sender_id, created_at: m.created_at, blob, regle });
      // Les favoris des photos sont notés par chemin : la copie garde le cœur.
      if (estPhoto(m) && lireFavoris().has(cheminDe(m)) && !lireFavoris().has(c)) basculerFavoris([c]);
      deja.add(c);
      ajoutees++;
    }
    faits.push(m.id);
  }
  return { ajoutees, echecs, faits };
}
// Une seule opération à la fois.
let file = Promise.resolve();
const aLaSuite = (f) => { const p = file.then(f); file = p.catch(() => {}); return p; };

// Ce qui a été supprimé « définitivement » de Souvenirs avant la bibliothèque n'est pas repris.
function lireRetires() { try { return new Set(JSON.parse(localStorage.getItem(`onlyus-souvenirs-retires-${state.user.id}`) || "[]")); } catch { return new Set(); } }
const recues = async (sorte) => {
  const retires = lireRetires();
  return (await lireHistorique()).filter((m) => m.sender_id !== state.user.id && SORTES[sorte].garde(m) && !retires.has(cheminDe(m)));
};
export const ajouterRecues = (sorte) => aLaSuite(async () => ajouter(await recues(sorte)));

// Ajout automatique : seulement les nouveaux. Ce qui est retiré de la bibliothèque n'y revient pas.
export const balayer = () => aLaSuite(async () => {
  if (!state.user) return;
  for (const [sorte, { suffixe }] of Object.entries(SORTES)) {
    const r = reglages(), vusAvant = r[`vus${suffixe}`];
    await appliquerRegles(sorte, suffixe);
    if (!r[`auto${suffixe}`]) continue;
    const vus = new Set(vusAvant);
    await Promise.resolve();
    const nouveaux = (await recues(sorte)).filter((m) => !vus.has(m.id) && new Date(m.created_at) > new Date(r[`depuis${suffixe}`]));
    if (!nouveaux.length) continue;
    const { faits } = await ajouter(nouveaux);
    noter({ [`vus${suffixe}`]: [...vusAvant, ...faits] });
  }
}).catch(() => { /* réessayé au prochain passage */ });

// Après « Télécharger » dans la discussion.
export function apresEnregistrement(chemins) {
  const r = reglages();
  const voulus = new Set(chemins.filter((c) => c && !c.startsWith("local/")));
  if (!voulus.size) return;
  const voulu = (m) => voulus.has(cheminDe(m)) && ((r.enregistrer && estMusique(m)) || (r.enregistrerPhotos && estPhoto(m)));
  aLaSuite(async () => ajouter((await lireHistorique()).filter(voulu)))
    .catch(() => toast("Ajout à la bibliothèque impossible.", "erreur"));
}

let demarree = false;
export function demarrer() {
  if (!demarree) {
    demarree = true;
    window.addEventListener("onlyus:favoris", () => { balayer(); });
    onIncoming(() => { balayer(); relayer(); });
    document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") { balayer(); synchroniser(); relayer(); } });
    window.addEventListener("online", () => { balayer(); synchroniser(); relayer(); });
  }
  balayer();
  synchroniser();
  relayer();
}

// Favoris et épinglés de la discussion : ajoutés tout seuls, retirés quand le cœur ET l'épingle sont enlevés.
// Seules les copies venues de cette règle (champ « regle ») sont retirées ; les ajouts à la main restent.
const epingle = (m) => actions.get("pin:" + m.id)?.valeur ?? epingles.get(m.id)?.pinned;
const favori = (m) => lireFavoris().has(m.id) || lireFavoris().has(cheminDe(m));
async function appliquerRegles(sorte, suffixe) {
  const r = reglages(), pris = new Set(r[`pris${suffixe}`]);
  const ici = new Map((await ajouts.tout()).map((a) => [a.chemin, a]));
  const aRetirer = [];
  for (const m of (await lireHistorique()).filter(SORTES[sorte].garde)) {
    const c = enBibliotheque(cheminDe(m)), a = ici.get(c), fav = favori(m), pin = epingle(m) === true;
    if ((r[`favoris${suffixe}`] && fav) || (r[`epingles${suffixe}`] && pin)) {
      if (a) { if (a.regle && pin && !a.regle.pin) await ajouts.restaurer({ ...a, regle: { pin: true } }); continue; }
      if (pris.has(m.id)) continue;   // retiré à la main de la bibliothèque : on ne l'y remet pas
      if ((await ajouter([m], { pin })).faits.length) pris.add(m.id);
    } else if (!fav && !pin) {
      // Une épingle n'est tenue pour retirée que si le retrait est connu (jamais sur une liste pas encore chargée).
      if (a?.regle && (!a.regle.pin || epingle(m) === false)) { aRetirer.push(c); pris.delete(m.id); }
      else if (!a) pris.delete(m.id);
    }
  }
  if (aRetirer.length) await ajouts.retirer(aRetirer);
  noter({ [`pris${suffixe}`]: [...pris] });
}

// Bouton « Ajouter » de la discussion.
export function ajouterChemins(chemins) {
  const voulus = new Set(chemins.filter(Boolean));
  return aLaSuite(async () => {
    const liste = (await lireHistorique()).filter((m) => voulus.has(cheminDe(m)) && (estPhoto(m) || estMusique(m)));
    const { echecs } = await ajouter(liste);
    for (const a of await ajouts.tout()) if (a.regle && liste.some((m) => enBibliotheque(cheminDe(m)) === a.chemin)) await ajouts.restaurer({ ...a, regle: null });
    toast(!liste.length || echecs ? "Certains éléments n’ont pas pu être ajoutés." : liste.every(estMusique) ? "Ajouté à ma musique" : "Ajouté à mes souvenirs", "info");
  }).catch(() => toast("Ajout impossible.", "erreur"));
}

export function carteReglages(sorte, icone = () => "") {
  const s = SORTES[sorte].suffixe, quoi = sorte === "musique" ? "musiques" : "photos", ou = sorte === "musique" ? "ma musique" : "mes souvenirs";
  const ligne = (nom, titre, detail) => {
    const champ = el("input", { type: "checkbox", role: "switch", id: `reglage-${nom}${s}-${crypto.randomUUID()}`, class: "interrupteur",
      onchange: () => { regler(nom + s, champ.checked); balayer(); } });
    champ.checked = reglages()[nom + s];
    return el("label", { class: "reglage", for: champ.id }, icone(), el("span", { class: "reglage-texte" }, el("strong", { text: titre }), el("small", { class: "discret", text: detail })), champ);
  };
  return el("article", { class: "carte" },
    ligne("auto", `Ajouter les ${quoi} reçues`, `Les nouvelles vont directement dans ${ou}.`),
    ligne("enregistrer", `Ajouter les ${quoi} enregistrées`, `« Télécharger » les ajoute aussi à ${ou}.`),
    ligne("favoris", "Garder les favoris", `Les favoris de la discussion vont dans ${ou} ; retirer le cœur les enlève.`),
    ligne("epingles", "Garder les épinglés", `Les épinglés de la discussion vont dans ${ou} ; désépingler les enlève.`));
}
