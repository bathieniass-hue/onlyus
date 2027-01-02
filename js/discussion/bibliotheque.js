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
import { toast, lireFavoris, basculerFavoris } from "../outils/ui.js";

// Une même musique a toujours la même clé dans la bibliothèque : jamais de doublon.
export const enBibliotheque = (c) => (c.startsWith("local/") ? c : `local/${c.split("/").pop()}`);
// Deux sortes : les musiques et les photos (vidéos comprises, stickers exclus).
const estMusique = (m) => Boolean(cheminDe(m) && fichiers.documentDe(cheminDe(m))?.audio);
const estPhoto = (m) => { const c = cheminDe(m); return Boolean(c && !fichiers.documentDe(c) && !stickers.formeDe(c)); };
const SORTES = { musique: { garde: estMusique, suffixe: "" }, photo: { garde: estPhoto, suffixe: "Photos" } };

// Par sorte : auto (ajouter les reçues, depuis = date d'activation) et enregistrer (« Télécharger » ajoute aussi).
const DEFAUTS = { auto: false, enregistrer: true, depuis: "", vus: [], autoPhotos: false, enregistrerPhotos: true, depuisPhotos: "", vusPhotos: [] };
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
async function ajouter(messages) {
  const deja = new Set((await ajouts.lire()).map(cheminDe));
  const faits = [];
  let ajoutees = 0, echecs = 0;
  for (const m of messages) {
    const c = enBibliotheque(cheminDe(m));
    if (!deja.has(c)) {
      const blob = await photos.blobPhoto(cheminDe(m)).catch(() => null);
      if (!blob) { echecs++; continue; }
      await ajouts.enregistrer({ chemin: c, id: m.id, sender_id: m.sender_id, created_at: m.created_at, blob });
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
const balayer = () => aLaSuite(async () => {
  if (!state.user) return;
  for (const [sorte, { suffixe }] of Object.entries(SORTES)) {
    const r = reglages(), vusAvant = r[`vus${suffixe}`];
    if (!r[`auto${suffixe}`]) continue;
    const vus = new Set(vusAvant);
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
    onIncoming(() => { balayer(); relayer(); });
    document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") { balayer(); synchroniser(); relayer(); } });
    window.addEventListener("online", () => { balayer(); synchroniser(); relayer(); });
  }
  balayer();
  synchroniser();
  relayer();
}
