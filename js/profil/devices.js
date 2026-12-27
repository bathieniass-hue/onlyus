// Registre des appareils : le CLIENT NE DÉCIDE RIEN.
// Toutes les décisions (limite de 5 appareils, approbation, accès aux données) sont
// prises par la base (RPC + RLS, voir supabase/01_schema.sql). Ce module ne fait que
// les appeler et afficher leur résultat.
import { sb } from "../outils/supabase.js";
import { state } from "../outils/state.js";

const CLE = "onlyus.deviceKey";

// Identifiant aléatoire propre à ce navigateur. Il n'est jamais stocké en clair côté serveur (hash).
function cleAppareil() {
  try {
    let k = localStorage.getItem(CLE);
    if (!k) { k = crypto.randomUUID(); localStorage.setItem(CLE, k); }
    return k;
  } catch {
    return null; // stockage indisponible : appareil non identifiable
  }
}

function libelle() {
  const ua = navigator.userAgent;
  const os = /Android/i.test(ua) ? "Android" : /iPhone|iPad/i.test(ua) ? "iOS"
    : /Windows/i.test(ua) ? "Windows" : /Mac/i.test(ua) ? "Mac" : /Linux/i.test(ua) ? "Linux" : "Appareil";
  const nav = /Edg\//.test(ua) ? "Edge" : /Firefox\//.test(ua) ? "Firefox"
    : /Chrome\//.test(ua) ? "Chrome" : /Safari\//.test(ua) ? "Safari" : "navigateur";
  return `${os} · ${nav}`;
}

// Lie la session courante à cet appareil. Renvoie { device_id, status, email_verified,
// confirm_code, expires_at, first_device }. N'ouvre AUCUN accès par elle-même.
export async function enregistrerSession() {
  const cle = cleAppareil();
  if (!cle) throw new Error("Le stockage local est indisponible : impossible d'identifier cet appareil.");
  const { data, error } = await sb.rpc("register_device_session", {
    p_device_key: cle, p_label: libelle(), p_user_agent: navigator.userAgent.slice(0, 300),
  });
  if (error) throw error;
  return data;
}

// État de la session courante : { status: none|pending|approved|revoked, email_verified, confirm_code, ... }
export async function statutSession() {
  const { data, error } = await sb.rpc("my_device_status");
  if (error) throw error;
  return data;
}

export async function signalerPresence() {
  try { await sb.rpc("touch_device"); } catch { /* non bloquant */ }
}

// Mes appareils actifs (lecture soumise à la RLS : session autorisée uniquement)
export async function listerAppareils() {
  const { data, error } = await sb.from("devices")
    .select("id, label, status, a_revoir, created_at, last_seen_at")
    .neq("status", "revoked")
    .order("created_at", { ascending: true });
  if (error) throw error;
  return data;
}

// Valider ou refuser un appareil (en attente, ou déjà entré par code e-mail). false : demande plus valable.
export async function repondreAcces(idAppareil, accepter) {
  const { data, error } = await sb.rpc("repondre_acces", { p_device_id: idAppareil, p_accepter: accepter });
  if (error) throw error;
  return data;
}

// Retourne : revoked | already_revoked | last_device | not_found
export async function revoquer(idAppareil) {
  const { data, error } = await sb.rpc("revoke_device", { p_device_id: idAppareil });
  if (error) throw error;
  return data;
}

export const estCetAppareil = (id) => Boolean(state.device && state.device.device_id === id);
