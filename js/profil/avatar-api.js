// Envoi, remplacement et suppression de MA photo de profil.
// Le client ne décide rien : le bucket est privé, les politiques Storage et les fonctions set_my_avatar /
// remove_my_avatar (supabase/05_profile_avatar.sql) imposent « mon dossier », « session autorisée » et le format.
import { sb } from "../outils/supabase.js";
import { state } from "../outils/state.js";
import { BUCKET } from "./avatar.js";

const stockage = () => sb.storage.from(BUCKET);
const AGE_ORPHELIN_MS = 10 * 60 * 1000;

async function supprimerFichiers(chemins) {
  const liste = chemins.filter(Boolean);
  if (!liste.length) return;
  try { await stockage().remove(liste); } catch { /* sans gravité : nettoyé plus tard */ }
}

// Fichiers de MON dossier qui ne sont plus référencés (échec à mi-parcours, autre appareil...).
// On ne touche jamais au fichier courant ni à un fichier récent (un autre de mes appareils est peut-être en train d'envoyer).
async function nettoyerOrphelins(courant) {
  try {
    const { data, error } = await stockage().list(state.user.id, { limit: 100 });
    if (error || !data) return;
    const vieux = data
      .filter((f) => f.name && `${state.user.id}/${f.name}` !== courant)
      .filter((f) => f.created_at && Date.now() - Date.parse(f.created_at) > AGE_ORPHELIN_MS)
      .map((f) => `${state.user.id}/${f.name}`);
    await supprimerFichiers(vieux);
  } catch { /* ignore */ }
}

// 1. envoi d'un NOUVEAU fichier (jamais d'écrasement) ; 2. la base bascule avatar_path ; 3. l'ancien fichier est supprimé.
export async function envoyerPhoto(blob) {
  const chemin = `${state.user.id}/${crypto.randomUUID()}.jpg`;
  const { error } = await stockage().upload(chemin, blob, { contentType: "image/jpeg", upsert: false, cacheControl: "3600" });
  if (error) throw error;
  const { data: ancien, error: e2 } = await sb.rpc("set_my_avatar", { p_path: chemin });
  if (e2) { await supprimerFichiers([chemin]); throw e2; }
  await supprimerFichiers([ancien]);
  nettoyerOrphelins(chemin);
  return chemin;
}

export async function supprimerPhoto() {
  const { data: ancien, error } = await sb.rpc("remove_my_avatar");
  if (error) throw error;
  await supprimerFichiers([ancien]);
  nettoyerOrphelins(null);
}
