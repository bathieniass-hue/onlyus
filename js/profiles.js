import { sb } from "./supabase.js";
import { state } from "./state.js";

// Charge les profils visibles (les deux personnes) et met à jour l'état partagé.
export async function chargerProfils() {
  const { data, error } = await sb.from("profiles").select("id, role, display_name, status_text");
  if (error) throw error;
  const moi = data.find((p) => p.id === state.user.id) || null;
  state.me = moi;
  state.partner = data.find((p) => p.id !== state.user.id) || null;
  return moi;
}
