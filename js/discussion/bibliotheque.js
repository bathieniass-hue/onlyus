// Bibliothèque musicale : des copies gardées sur CE téléphone, et les deux réglages d'ajout.
import * as ajouts from "./ajouts.js";
import * as photos from "./photos.js";
import * as fichiers from "./fichiers.js";
import { lireHistorique } from "./historique.js";
import { cheminDe } from "./chat-bulles.js";
import { onIncoming } from "./chat-partage.js";
import { state } from "../outils/state.js";
import { toast } from "../outils/ui.js";

// Une même musique a toujours la même clé dans la bibliothèque : jamais de doublon.
export const enBibliotheque = (c) => (c.startsWith("local/") ? c : `local/${c.split("/").pop()}`);
const estMusique = (m) => Boolean(cheminDe(m) && fichiers.documentDe(cheminDe(m))?.audio);

// auto : ajouter les musiques reçues (depuis = date d'activation) ; enregistrer : « Télécharger » ajoute aussi.
const DEFAUTS = { auto: false, enregistrer: true, depuis: "", vus: [] };
const cle = () => `onlyus-bibliotheque-${state.user.id}`;
export function reglages() {
  try { return { ...DEFAUTS, ...JSON.parse(localStorage.getItem(cle()) || "{}") }; } catch { return { ...DEFAUTS }; }
}
function noter(changes) {
  try { localStorage.setItem(cle(), JSON.stringify({ ...reglages(), ...changes })); } catch { toast("Réglage non enregistré.", "erreur"); }
}
export function regler(nom, oui) {
  noter(nom === "auto" && oui ? { auto: true, depuis: new Date().toISOString(), vus: [] } : { [nom]: oui });
}

// Ajoute les musiques de ces messages qui ne sont pas encore dans la bibliothèque.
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

const recues = async () => (await lireHistorique()).filter((m) => m.sender_id !== state.user.id && estMusique(m));
export const ajouterRecues = () => aLaSuite(async () => ajouter(await recues()));

// Ajout automatique : seulement les nouvelles. Une musique retirée de la bibliothèque n'y revient pas.
const balayer = () => aLaSuite(async () => {
  if (!state.user) return;
  const r = reglages();
  if (!r.auto) return;
  const vus = new Set(r.vus);
  const nouvelles = (await recues()).filter((m) => !vus.has(m.id) && new Date(m.created_at) > new Date(r.depuis));
  if (!nouvelles.length) return;
  const { faits } = await ajouter(nouvelles);
  noter({ vus: [...r.vus, ...faits] });
}).catch(() => { /* réessayé au prochain passage */ });

// Après « Télécharger » dans la discussion.
export function apresEnregistrement(chemins) {
  if (!reglages().enregistrer) return;
  const voulus = new Set(chemins.filter((c) => c && !c.startsWith("local/")));
  if (!voulus.size) return;
  aLaSuite(async () => ajouter((await lireHistorique()).filter((m) => voulus.has(cheminDe(m)) && estMusique(m))))
    .catch(() => toast("Ajout à la bibliothèque impossible.", "erreur"));
}

let demarree = false;
export function demarrer() {
  if (!demarree) {
    demarree = true;
    onIncoming(() => { balayer(); });
    document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") balayer(); });
    window.addEventListener("online", () => { balayer(); });
  }
  balayer();
}
