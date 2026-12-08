// Client Supabase unique. Version PINNÉE (pas de "@2" flottant).
import { createClient } from "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.111.0/+esm";

const { SUPABASE_URL, SUPABASE_KEY } = window.APP_CONFIG || {};

export const configOk = Boolean(
  SUPABASE_URL && SUPABASE_KEY &&
  !SUPABASE_URL.includes("VOTRE-PROJET") && !SUPABASE_KEY.includes("VOTRE_CLE")
);

// Refuse une clé secrète collée par erreur dans le frontend.
export function cleDangereuse(cle) {
  if (!cle) return false;
  if (cle.startsWith("sb_secret_")) return true;
  const parties = cle.split(".");
  if (parties.length === 3) {
    try {
      const charge = JSON.parse(atob(parties[1].replace(/-/g, "+").replace(/_/g, "/")));
      return charge.role === "service_role";
    } catch { /* clé non JWT : on laisse passer */ }
  }
  return false;
}

export const cleRefusee = configOk && cleDangereuse(SUPABASE_KEY);

export const sb = configOk && !cleRefusee
  ? createClient(SUPABASE_URL, SUPABASE_KEY, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
    })
  : null;
