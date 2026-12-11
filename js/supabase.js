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

// V0.7 : délai maximal d'une requête. Sans cela, une connexion très lente (ou « connectée » sans internet) laisse
// l'application attendre sans fin. Au-delà : erreur de réseau classique (« Failed to fetch »), donc l'application
// continue avec les données de l'appareil. Les photos (stockage) ont un délai plus long.
const DELAI_MS = 20000;
const DELAI_STOCKAGE_MS = 90000;
function fetchAvecDelai(entree, options = {}) {
  const url = typeof entree === "string" ? entree : (entree && entree.url) || "";
  const ctrl = new AbortController();
  const arret = setTimeout(() => ctrl.abort(), /\/storage\/v1\//.test(url) ? DELAI_STOCKAGE_MS : DELAI_MS);
  const externe = options.signal;
  if (externe) externe.aborted ? ctrl.abort() : externe.addEventListener("abort", () => ctrl.abort(), { once: true });
  return fetch(entree, { ...options, signal: ctrl.signal })
    .catch((e) => { throw ctrl.signal.aborted && !(externe && externe.aborted) ? new TypeError("Failed to fetch : délai dépassé") : e; })
    .finally(() => clearTimeout(arret));
}

export const sb = configOk && !cleRefusee
  ? createClient(SUPABASE_URL, SUPABASE_KEY, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
      global: { fetch: fetchAvecDelai },
    })
  : null;

// V0.7 : une session est-elle enregistrée sur l'appareil ? (lecture locale, aucun réseau)
export function sessionEnregistree() {
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith("sb-") && k.endsWith("-auth-token")) return Boolean(localStorage.getItem(k));
    }
  } catch { /* ignoré */ }
  return false;
}
