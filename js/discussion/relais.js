// Le serveur transmet les fichiers de la discussion sans les garder : chaque appareil confirme sa copie,
// puis l'expéditeur efface le fichier quand TOUS les appareils approuvés des deux comptes l'ont confirmée.
import * as local from "../outils/local-db.js";
import { sb } from "../outils/supabase.js";
import { state } from "../outils/state.js";

const BUCKET = "chat-photos";

// Sans stockage durable (simple onglet du navigateur), on ne confirme pas : rien n'est effacé.
async function durable() {
  if (window.matchMedia("(display-mode: standalone)").matches || navigator.standalone) return true;
  return Boolean(await navigator.storage?.persisted?.());
}

async function confirmer(chemin) {
  let copie = await local.lirePhoto(chemin);
  if (!copie) {
    const { data, error } = await sb.storage.from(BUCKET).download(chemin);
    if (error || !data) return;
    await local.enregistrerPhoto(chemin, data);
    copie = await local.lirePhoto(chemin);   // relue : on confirme seulement ce qui est vraiment gardé
    if (copie?.size !== data.size) return;
  }
  if (copie.size) await sb.rpc("confirmer_media", { p_chemin: chemin });
}

async function passer() {
  const moi = state.user?.id;
  if (!moi || !navigator.onLine) return;
  if (await durable()) {
    const { data, error } = await sb.rpc("medias_a_confirmer");
    if (error) throw error;
    for (const chemin of data || []) {
      if (state.user?.id !== moi) return;
      await confirmer(chemin).catch(() => { /* ce fichier attendra le prochain passage */ });
    }
  }
  const { data, error } = await sb.rpc("medias_a_effacer");
  if (!error && data?.length && state.user?.id === moi) await sb.storage.from(BUCKET).remove(data);
}

let enCours = null;
export function relayer() {
  enCours ||= passer().catch(() => { /* réessayé au prochain passage */ }).finally(() => { enCours = null; });
  return enCours;
}
