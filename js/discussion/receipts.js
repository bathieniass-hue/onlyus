// Confirmations de lecture (V0.2) : appels serveur uniquement.
// Le CLIENT NE DÉCIDE RIEN : qui peut marquer, qui peut voir, et l'effet du réglage sont imposés
// par la base (fonctions mark_read / set_read_receipts + RLS, voir supabase/04_read_receipts.sql).
import { sb } from "../outils/supabase.js";

// Mon réglage (ligne absente = activé, valeur par défaut). Lecture soumise à la RLS.
export async function lireReglage() {
  const { data, error } = await sb.from("member_settings").select("read_receipts_enabled").maybeSingle();
  if (error) throw error;
  return data ? data.read_receipts_enabled : true;
}

export async function ecrireReglage(actif) {
  const { data, error } = await sb.rpc("set_read_receipts", { p_enabled: actif });
  if (error) throw error;
  return data === true;
}

// « J'ai vu les messages de l'autre jusqu'à celui-ci. » → ok | disabled | own_message | not_found
export async function marquerLu(idMessage) {
  const { data, error } = await sb.rpc("mark_read", { p_up_to_message_id: idMessage });
  if (error) throw error;
  return data;
}

// Confirmations visibles pour mes messages (la base masque tout si MON réglage est désactivé).
export async function lireConfirmations(ids) {
  const trouves = [];
  for (let i = 0; i < ids.length; i += 80) {
    const { data, error } = await sb.from("message_reads")
      .select("message_id, read_at").in("message_id", ids.slice(i, i + 80));
    if (error) throw error;
    trouves.push(...data);
  }
  return trouves;
}

// ---------- V0.5 : « Distribué » (toujours actif, indépendant du réglage ci-dessus) ----------
// « Les messages de l'autre jusqu'à celui-ci sont arrivés sur cet appareil. » → ok | own_message | not_found
export async function marquerDistribue(idMessage) {
  const { data, error } = await sb.rpc("mark_delivered", { p_up_to_message_id: idMessage });
  if (error) throw error;
  return data;
}

// Statuts « Distribué » de MES messages (la base ne montre que ceux de mes propres messages).
export async function lireDistributions(ids) {
  const trouves = [];
  for (let i = 0; i < ids.length; i += 80) {
    const { data, error } = await sb.from("message_deliveries").select("message_id").in("message_id", ids.slice(i, i + 80));
    if (error) throw error;
    trouves.push(...data);
  }
  return trouves;
}
