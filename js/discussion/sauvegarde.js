// Souvenirs gardés sur le serveur (privés à chaque compte). Le téléphone garde sa copie.
// Une suppression est NOTÉE sur le serveur (supprime_le) : l'absence d'une ligne n'efface jamais rien ici.
import * as ajouts from "./ajouts.js";
import { sb } from "../outils/supabase.js";
import { state } from "../outils/state.js";
import { toast } from "../outils/ui.js";

const BUCKET = "souvenirs", PAGE = 500;
const estSouvenir = (c) => /^local\/[^/]+\.(jpg|jpeg|png|webp|gif|mp4|mov)$/i.test(c);
const distant = (c) => `${state.user.id}/${c.slice("local/".length)}`;

// Suppressions faites ici, pas encore transmises (hors connexion).
const cle = () => `onlyus-souvenirs-a-supprimer-${state.user.id}`;
function aSupprimer() { try { return new Set(JSON.parse(localStorage.getItem(cle()) || "[]")); } catch { return new Set(); } }
function noter(s) { try { localStorage.setItem(cle(), JSON.stringify([...s])); } catch { /* stockage plein */ } }

export function supprimer(chemins) {
  const s = aSupprimer();
  for (const c of chemins) if (estSouvenir(c)) s.add(c);
  noter(s);
  synchroniser();
}
export function reprendre(chemin) {   // ajouté à nouveau : la suppression en attente ne compte plus
  const s = aSupprimer();
  if (s.delete(chemin)) noter(s);
}

async function lignes() {
  const toutes = [];
  for (let i = 0; ; i += PAGE) {
    const { data, error } = await sb.from("souvenirs").select("chemin,sender_id,created_at,supprime_le").order("chemin").range(i, i + PAGE - 1);
    if (error) throw error;
    toutes.push(...data);
    if (data.length < PAGE) return toutes;
  }
}

let prevenu = false;
async function passer() {
  const moi = state.user?.id;
  if (!moi || !navigator.onLine) return;
  const meme = () => state.user?.id === moi;

  // 1. Transmettre les suppressions.
  for (const c of aSupprimer()) {
    const { error } = await sb.from("souvenirs").update({ supprime_le: new Date().toISOString() }).eq("chemin", c);
    if (error || !meme()) return;
    const { error: e } = await sb.storage.from(BUCKET).remove([distant(c)]);
    if (e || !meme()) return;
    const s = aSupprimer(); s.delete(c); noter(s);
  }

  const serveur = new Map((await lignes()).map((l) => [l.chemin, l]));
  const ici = (await ajouts.tout()).filter((a) => estSouvenir(a.chemin));
  const presents = new Set(ici.map((a) => a.chemin));

  // 2. Envoyer ce qui n'est pas encore sur le serveur ; retirer ce qui a été supprimé sur un autre appareil.
  let echecs = 0;
  for (const a of ici) {
    if (!meme()) return;
    const l = serveur.get(a.chemin);
    if (l?.supprime_le && a.sauve) { await ajouts.oter(a.chemin); continue; }
    if (l && !l.supprime_le) { if (!a.sauve) await ajouts.marquerSauve(a.chemin); continue; }
    const { error } = await sb.storage.from(BUCKET).upload(distant(a.chemin), a.blob, { contentType: a.blob.type || "image/jpeg" });
    if (error && !/exists|Duplicate/i.test(error.message)) { echecs++; continue; }
    const { error: e } = await sb.from("souvenirs").upsert({ user_id: moi, chemin: a.chemin, sender_id: a.sender_id, created_at: a.created_at, supprime_le: null });
    if (e) { echecs++; continue; }
    await ajouts.marquerSauve(a.chemin);
  }

  // 3. Reprendre ce que ce téléphone n'a pas (nouvel appareil, reconnexion).
  for (const l of serveur.values()) {
    if (l.supprime_le || presents.has(l.chemin) || aSupprimer().has(l.chemin)) continue;
    const { data, error } = await sb.storage.from(BUCKET).download(distant(l.chemin));
    if (!meme()) return;
    if (error || !data) continue;
    await ajouts.restaurer({ chemin: l.chemin, id: crypto.randomUUID(), sender_id: l.sender_id, created_at: l.created_at, blob: data, sauve: true });
  }
  if (echecs && !prevenu) { prevenu = true; toast(`${echecs} souvenir(s) pas encore sauvegardé(s) sur le serveur.`, "info"); }
}

// Une seule synchronisation à la fois ; une demande pendant un passage en relance un.
let enCours = null, encore = false;
export function synchroniser() {
  if (enCours) { encore = true; return enCours; }
  enCours = (async () => {
    do { encore = false; await passer(); } while (encore);
  })().catch(() => { /* réessayé au prochain passage */ }).finally(() => { enCours = null; });
  return enCours;
}
