// Présence temporaire côté serveur (V0.4.1).
// But : ne pas recevoir de notification système pour un message qu'on voit déjà arriver à l'écran (correctif iPhone).
// Principe : tant qu'OnlyUs est VISIBLE sur cet appareil ET que le temps réel est connecté, l'appareil le signale au
// serveur toutes les 15 s. Le serveur garde cette information 35 s seulement (durée fixée par la base, pas par le client).
// Fermeture, arrière-plan, écran verrouillé, perte de réseau : plus de signal -> la présence expire seule et les
// notifications reprennent. Le serveur n'exclut QUE cet appareil : l'autre appareil autorisé du compte reste notifié.
// Le client ne choisit jamais l'appareil : la base le déduit de la session (voir supabase/07_notifications_v041.sql).
import { sb } from "../outils/supabase.js";

export const INTERVALLE_MS = 15000;
let actif = false;
let vueActuelle = () => null;         // fournie par main.js : "discussion" | "app" | null
let estConnecte = () => false;        // fourni par main.js : temps réel abonné ?
let annonce = null;                   // dernier état ENVOYÉ au serveur
let dernierEnvoi = 0;
let minuteur = null;
let enVol = null;
let ecoutes = false;

export function configurer({ vue, connecte }) {
  if (vue) vueActuelle = vue;
  if (connecte) estConnecte = connecte;
}

// État qui doit être annoncé maintenant.
function voulu() {
  if (!actif || document.visibilityState !== "visible" || !estConnecte()) return null;
  const v = vueActuelle();
  return v === "discussion" || v === "app" ? v : null;
}

async function envoyer(v) {
  annonce = v; dernierEnvoi = Date.now();
  const appel = (async () => {
    try { await sb.rpc("set_chat_presence", { p_view: v }); }
    catch { /* réseau ou serveur sans la V0.4.1 : sans présence, les notifications restent envoyées (sûr) */ }
  })();
  enVol = appel;
  await appel;
}

// À appeler à chaque changement (page, visibilité, connexion). Renouvelle aussi avant l'expiration.
export function evaluer() {
  const v = voulu();
  const aRenouveler = v !== null && Date.now() - dernierEnvoi >= INTERVALLE_MS - 1000;
  if (v !== annonce || aRenouveler) return envoyer(v);
  return Promise.resolve();
}

function surCache() {             // l'app passe en arrière-plan / se ferme : retirer tout de suite (au mieux)
  if (annonce !== null) envoyer(null);
}

export function demarrer() {
  actif = true;
  if (!ecoutes) {
    ecoutes = true;
    document.addEventListener("visibilitychange", () => (document.visibilityState === "visible" ? evaluer() : surCache()));
    window.addEventListener("pagehide", surCache);
    document.addEventListener("freeze", surCache);
    window.addEventListener("online", () => evaluer());
    window.addEventListener("offline", () => { annonce = null; });   // le serveur fera expirer la présence seul
  }
  clearInterval(minuteur);
  minuteur = setInterval(evaluer, 5000);   // vérifie souvent, n'envoie que si nécessaire (au plus toutes les ~15 s)
  return evaluer();
}

// Déconnexion / sortie de l'application : retrait immédiat (sans jamais bloquer plus de 2,5 s).
export async function arreter() {
  actif = false;
  clearInterval(minuteur); minuteur = null;
  if (annonce === null) return;
  await Promise.race([envoyer(null), new Promise((r) => setTimeout(r, 2500))]);
}

export const etatAnnonce = () => annonce;   // pour les tests
