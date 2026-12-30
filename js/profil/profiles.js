import { sb } from "../outils/supabase.js";
import { state } from "../outils/state.js";
import { garderSeulement } from "./avatar.js";
import * as local from "../outils/local-db.js";

const COLONNES_BASE = "id, role, display_name, status_text";
const COLONNES = COLONNES_BASE + ", avatar_path";

// Charge les profils visibles (les deux personnes) et met à jour l'état partagé.
// Si la colonne avatar_path n'existe pas encore (site mis en ligne avant la migration 05), on retombe sur
// l'ancienne requête : le chat et les profils continuent de fonctionner, avec les initiales.
export async function chargerProfils() {
  let { data, error } = await sb.from("profiles").select(COLONNES);
  if (error) ({ data, error } = await sb.from("profiles").select(COLONNES_BASE));
  if (error) throw error;
  appliquer(data);
  if (state.me) local.ecrireMeta("profils", data);   // copie pour l'ouverture hors connexion
  return state.me;
}

function appliquer(data) {
  const moi = data.find((p) => p.id === state.user.id) || null;
  state.me = moi;
  state.partner = data.find((p) => p.id !== state.user.id) || null;
  // Surnom choisi par moi : remplace son nom partout sur mes écrans seulement.
  let surnom = state.user.user_metadata?.surnom;
  try { surnom ??= localStorage.getItem(`onlyus-surnom-${state.user.id}`); } catch { /* aucun */ }
  if (state.partner) state.partner = { ...state.partner, nom_compte: state.partner.display_name, display_name: surnom || state.partner.display_name };
  garderSeulement([moi && moi.avatar_path, state.partner && state.partner.avatar_path]);
}

// profils tels qu'ils étaient lors de la dernière synchronisation (hors connexion uniquement).
export async function chargerProfilsLocaux() {
  const data = await local.lireMeta("profils");
  if (!Array.isArray(data)) return null;
  appliquer(data);
  return state.me;
}
