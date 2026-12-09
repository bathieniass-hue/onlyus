import { sb } from "./supabase.js";
import { state } from "./state.js";
import { garderSeulement } from "./avatar.js";

const COLONNES_BASE = "id, role, display_name, status_text";
const COLONNES = COLONNES_BASE + ", avatar_path";

// Charge les profils visibles (les deux personnes) et met à jour l'état partagé.
// Si la colonne avatar_path n'existe pas encore (site mis en ligne avant la migration 05), on retombe sur
// l'ancienne requête : le chat et les profils continuent de fonctionner, avec les initiales.
export async function chargerProfils() {
  let { data, error } = await sb.from("profiles").select(COLONNES);
  if (error) ({ data, error } = await sb.from("profiles").select(COLONNES_BASE));
  if (error) throw error;
  const moi = data.find((p) => p.id === state.user.id) || null;
  state.me = moi;
  state.partner = data.find((p) => p.id !== state.user.id) || null;
  garderSeulement([moi && moi.avatar_path, state.partner && state.partner.avatar_path]);
  return moi;
}
