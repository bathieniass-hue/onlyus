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
const DELAI_MS = 12000;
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

// V0.19.3 : COPIE DE SECOURS de la session (même stockage que Supabase, jamais ailleurs). Si Supabase efface sa session à
// cause d'une mauvaise connexion (réponse illisible, délai dépassé...), on la restaure au lieu d'afficher la connexion.
// Seul un refus EXPLICITE du serveur (jeton invalide) ou une déconnexion voulue mène à la page de connexion.
const CLE_SECOURS = "onlyus.sessionSecours";
let volontaire = false;
export const sortieVolontaire = () => volontaire;
export const acquitterSortie = () => { volontaire = false; };

export function sauvegarderSession(s) {
  if (!s || !s.access_token || !s.refresh_token) return;
  try { localStorage.setItem(CLE_SECOURS, JSON.stringify({ a: s.access_token, r: s.refresh_token })); } catch { /* ignoré */ }
}
export function effacerSecours() { try { localStorage.removeItem(CLE_SECOURS); } catch { /* ignoré */ } }
export function secoursExiste() { try { return Boolean(localStorage.getItem(CLE_SECOURS)); } catch { return false; } }
export const sessionConnue = () => sessionEnregistree() || secoursExiste();

// Première fois (appareil déjà connecté avant cette version) : on copie la session actuelle de Supabase.
try {
  if (!secoursExiste()) {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith("sb-") && k.endsWith("-auth-token")) { sauvegarderSession(JSON.parse(localStorage.getItem(k))); break; }
    }
  }
} catch { /* ignoré */ }

// Toute déconnexion passant par signOut() est « voulue » : la copie de secours est effacée.
if (sb) {
  const signOutOrigine = sb.auth.signOut.bind(sb.auth);
  sb.auth.signOut = (options) => { volontaire = true; effacerSecours(); return signOutOrigine(options); };
}

// "ok" = session rétablie ; "reseau" = impossible de savoir (on reste connecté) ; "refuse" = le serveur refuse vraiment.
export async function restaurerSession() {
  try {
    const s = JSON.parse(localStorage.getItem(CLE_SECOURS));
    if (!s || !s.a || !s.r) return "refuse";
    const { data, error } = await sb.auth.setSession({ access_token: s.a, refresh_token: s.r });
    if (!error && data && data.session) return "ok";
    if (error && [400, 401, 403, 422].includes(error.status) && navigator.onLine) return "refuse";
    return "reseau";
  } catch { return "reseau"; }
}
