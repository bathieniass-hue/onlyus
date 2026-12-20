// Mise à jour de l'application (V0.18). L'état « une nouvelle version est prête » se DÉDUIT à chaque ouverture :
// version des fichiers que le service worker a installés (nom de son cache) comparée à celle de la page en cours.
// Il ne dépend donc plus d'un événement vu pendant que l'application était ouverte : fermer l'application ne le perd jamais.
import { el, VERSION } from "./ui.js";

const PREFIXE = "onlyus-v";   // cache du site = « onlyus-v<version> » (voir sw.js ; la photo de notification a un autre nom)
let prete = null;             // version installée plus récente que celle de la page, sinon null
const ecoutes = [];
export const versionPrete = () => prete;
export const disponible = () => Boolean(prete);
export const onChange = (f) => ecoutes.push(f);

async function versionInstallee() {
  try {
    const v = (await caches.keys()).filter((n) => n.startsWith(PREFIXE)).map((n) => n.slice(PREFIXE.length));
    return v.sort((a, b) => a.localeCompare(b, undefined, { numeric: true })).pop() || null;
  } catch { return null; }
}
async function evaluer() {
  const v = await versionInstallee(), nouvelle = v && v !== VERSION ? v : null;
  if (nouvelle !== prete) { prete = nouvelle; ecoutes.forEach((f) => f()); }
  return Boolean(prete);
}
export const controler = evaluer;   // le service worker vient de prendre la main

/** Demande au serveur s'il existe une version plus récente, puis met l'état à jour. */
export async function verifier() {
  if (!("serviceWorker" in navigator)) return false;
  try { const reg = await navigator.serviceWorker.getRegistration(); if (reg) await reg.update(); } catch { /* hors ligne : on garde l'état connu */ }
  return evaluer();
}

/** Bouton « Mettre à jour » : récupère la nouvelle version, attend qu'elle soit installée, puis recharge. */
export async function appliquer() {
  await verifier();
  try {
    const reg = await navigator.serviceWorker.getRegistration();
    for (let i = 0; reg && (reg.installing || reg.waiting) && i < 40; i++) await new Promise((r) => setTimeout(r, 250));   // 10 s au plus
  } catch { /* sans service worker : rien à attendre */ }
  if (await evaluer()) { location.reload(); return "recharge"; }
  return navigator.onLine ? "a-jour" : "hors-ligne";
}

/** Écran Profil > Mise à jour. */
export function creerEcranMaj() {
  const etat = el("p", { class: "maj-etat", role: "status" });
  const bouton = el("button", { type: "button", class: "btn btn-principal btn-grand", text: "Mettre à jour", onclick: async () => {
    bouton.disabled = true; bouton.textContent = "Mise à jour…";
    const r = await appliquer();
    bouton.disabled = false; bouton.textContent = "Mettre à jour";
    if (r === "a-jour") etat.textContent = `Vous avez déjà la dernière version (${VERSION}).`;
    else if (r === "hors-ligne") etat.textContent = "Pas de connexion : réessayez une fois en ligne.";
  } });
  const dire = () => { etat.textContent = prete ? `Une nouvelle version est prête : ${prete}.` : ""; };
  dire(); onChange(() => { if (etat.isConnected) dire(); });
  return el("article", { class: "carte maj" },
    el("p", {}, el("strong", { text: `Version installée : ${VERSION}` })), etat, bouton,
    el("p", { class: "discret", text: "Les messages en cours d'écriture sont conservés par l'appareil. Si rien ne change, fermez puis rouvrez l'application." }));
}
