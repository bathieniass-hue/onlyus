// Mise à jour de l'application (V0.18). L'état « une nouvelle version est prête » se DÉDUIT à chaque ouverture :
// version des fichiers que le service worker a installés (nom de son cache) comparée à celle de la page en cours.
// Il ne dépend donc plus d'un événement vu pendant que l'application était ouverte : fermer l'application ne le perd jamais.
import { el, toast, VERSION } from "../outils/ui.js";
import { couche } from "../outils/navigation.js";
import * as local from "../outils/local-db.js";
import { sb } from "../outils/supabase.js";
import { state } from "../outils/state.js";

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

// Bouton « Mettre à jour » (écran du profil et écran plein écran).
function boutonMaj(etat) {
  const bouton = el("button", { type: "button", class: "btn btn-principal btn-grand", text: "Mettre à jour", onclick: async () => {
    bouton.disabled = true; bouton.textContent = "Mise à jour…";
    const r = await appliquer();
    bouton.disabled = false; bouton.textContent = "Mettre à jour";
    if (r === "a-jour") etat.textContent = `Vous avez déjà la dernière version (${VERSION}).`;
    else if (r === "hors-ligne") etat.textContent = "Pas de connexion : réessayez une fois en ligne.";
  } });
  return bouton;
}

/** Écran Profil > Mise à jour. */
export function creerEcranMaj() {
  const etat = el("p", { class: "maj-etat", role: "status" });
  const dire = () => { etat.textContent = prete ? `Une nouvelle version est prête : ${prete}.` : ""; };
  dire(); onChange(() => { if (etat.isConnected) dire(); });
  return el("article", { class: "carte maj" },
    el("p", {}, el("strong", { text: `Version installée : ${VERSION}` })), etat, boutonMaj(etat),
    el("p", { class: "pr-aide", text: "Installe la dernière version de l'application." }),
    el("p", { class: "discret", text: "Les messages en cours d'écriture sont conservés par l'appareil. Si rien ne change, fermez puis rouvrez l'application." }),
    state.me?.role === "owner" && el("button", { type: "button", class: "btn btn-secondaire", text: "Personnaliser l'écran", onclick: personnaliser }),
    state.me?.role === "owner" && el("p", { class: "pr-aide", text: "Choisit la photo de l'écran de mise à jour." }));
}

// ---------- Écran plein écran, avec photo de fond facultative ----------
// La photo et son cadrage sont partagés (table ecran_maj, voir supabase/ecran_maj.sql) : seul le propriétaire les change.
// Copie sur l'appareil { path, blob, x, y, zoom } (x, y de 0 à 1) : l'écran s'affiche sans attendre le réseau.
const CLE_FOND = "maj-fond";
const borner = (v) => Math.min(1, Math.max(0, v));

// Même construction pour l'écran réel et l'aperçu : ce qu'on voit en réglant est ce qui s'affichera.
function creerEcran(version, actions) {
  const image = el("img", { class: "ecran-maj-photo", alt: "", draggable: "false", hidden: true });
  const racine = el("div", { class: "ecran-maj", role: "dialog", "aria-modal": "true", "aria-label": "Nouvelle version" },
    image,
    el("div", { class: "ecran-maj-corps" }, el("p", { class: "ecran-maj-texte", text: `La version ${version} d'OnlyUs est disponible.` }), ...actions));
  const montrer = (fond) => {
    if (image.src) URL.revokeObjectURL(image.src);
    racine.classList.toggle("avec-photo", Boolean(fond));
    image.hidden = !fond;
    if (!fond) return image.removeAttribute("src");
    image.src = URL.createObjectURL(fond.blob);
    cadrer(fond);
  };
  const cadrer = ({ x, y, zoom }) => {
    image.style.objectPosition = image.style.transformOrigin = `${x * 100}% ${y * 100}%`;
    image.style.transform = `scale(${zoom})`;
  };
  return { racine, image, montrer, cadrer };
}

const lireFond = () => local.lireMeta(CLE_FOND).catch(() => null);
let montrerReel = null;
const fichiers = () => sb.storage.from("ecran-maj");

// Met la copie de l'appareil à jour depuis le serveur. Hors ligne ou erreur : la copie est gardée.
async function synchroniser() {
  const copie = await lireFond();
  const { data, error } = await sb.from("ecran_maj").select("photo_path, x, y, zoom").single();
  if (error) return copie;
  let fond = null;
  if (data.photo_path) {
    let blob = copie?.path === data.photo_path ? copie.blob : null;
    if (!blob) blob = (await fichiers().download(data.photo_path)).data;
    if (!blob) return copie;
    fond = { path: data.photo_path, blob, x: data.x, y: data.y, zoom: data.zoom };
  }
  await local.ecrireMeta(CLE_FOND, fond);
  return fond;
}

// Envoie la photo (seulement si elle a changé) puis le cadrage ; l'ancien fichier est retiré ensuite.
async function publier(fond) {
  const avant = await sb.from("ecran_maj").select("photo_path").single();
  if (avant.error) throw avant.error;
  let path = fond?.path || null;
  if (fond && !path) {
    path = `${crypto.randomUUID()}.jpg`;
    const envoi = await fichiers().upload(path, fond.blob, { contentType: "image/jpeg" });
    if (envoi.error) throw envoi.error;
  }
  // .single() : un refus des règles d'accès ne modifie aucune ligne et doit compter comme un échec.
  const { error } = await sb.from("ecran_maj").update({ photo_path: path, x: fond?.x ?? 0.5, y: fond?.y ?? 0.5,
    zoom: fond?.zoom ?? 1, modifie_le: new Date().toISOString() }).eq("id", 1).select("id").single();
  if (error) {
    if (path && path !== fond.path) await fichiers().remove([path]);   // pas de fichier orphelin
    throw error;
  }
  const ancien = avant.data.photo_path;
  if (ancien && ancien !== path) await fichiers().remove([ancien]);
  await local.ecrireMeta(CLE_FOND, fond && { ...fond, path });
}

/** À l'ouverture du compte et à l'affichage de l'écran : d'abord la copie de l'appareil, puis le serveur. */
export async function rafraichirFond() {
  const afficher = (fond) => { if (document.getElementById("ecran-maj")) montrerReel?.(fond); };
  try { afficher(await lireFond()); afficher(await synchroniser()); } catch { /* la copie reste affichée */ }
}

// Photo réduite à 1600 px (entière : le cadrage reste modifiable).
async function reduire(fichier) {
  const img = await createImageBitmap(fichier, { imageOrientation: "from-image" });
  const k = Math.min(1, 1600 / Math.max(img.width, img.height));
  const c = el("canvas", { width: Math.round(img.width * k), height: Math.round(img.height * k) });
  c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
  img.close();
  return new Promise((ok, non) => c.toBlob((b) => (b ? ok(b) : non(new Error("image"))), "image/jpeg", 0.85));
}

/** Profil > Mise à jour > Personnaliser l'écran : aperçu plein écran, choix de la photo et cadrage. */
async function personnaliser() {
  let fond = await synchroniser().catch(lireFond), modifie = false;
  const inerte = { type: "button", disabled: true };
  const ecran = creerEcran(prete || VERSION, [
    el("button", { ...inerte, class: "btn btn-principal btn-grand", text: "Mettre à jour" }),
    el("button", { ...inerte, class: "lien", text: "Plus tard" })]);
  const { racine, image } = ecran;
  racine.classList.add("maj-essai");

  const fermer = () => { ecran.montrer(null); racine.remove(); };
  const champ = el("input", { type: "file", accept: "image/*", hidden: true });
  const choisir = el("button", { type: "button", class: "btn btn-secondaire btn-petit", onclick: () => champ.click() });
  const zoom = el("input", { type: "range", min: "1", max: "3", step: "0.01", "aria-label": "Zoom de la photo" });
  const retirer = el("button", { type: "button", class: "btn btn-secondaire btn-petit", text: "Retirer",
    onclick: () => { fond = null; modifie = true; afficher(); } });
  const valider = el("button", { type: "button", class: "btn btn-principal btn-petit", text: "Valider", onclick: async () => {
    valider.disabled = true;
    try {
      await publier(fond);
      toast("Écran enregistré pour tous les appareils.");
      fermer();
    } catch { valider.disabled = false; toast(navigator.onLine ? "Enregistrement impossible. Réessayez." : "Pas de connexion : réessayez une fois en ligne.", "erreur"); }
  } });
  const cadrage = el("div", { class: "maj-cadrage" }, el("p", { text: "Glissez la photo pour la placer." }), zoom);
  const outils = el("div", { class: "maj-outils" },
    el("div", { class: "maj-barre" },
      el("button", { type: "button", class: "btn btn-secondaire btn-petit", text: "Retour", onclick: fermer }), choisir, retirer, valider),
    cadrage, champ);

  const afficher = () => {
    ecran.montrer(fond);
    choisir.textContent = fond ? "Changer" : "Choisir une photo";
    retirer.hidden = cadrage.hidden = !fond;
    valider.hidden = !modifie;
    if (fond) zoom.value = fond.zoom;
  };
  champ.onchange = async () => {
    const fichier = champ.files[0];
    champ.value = "";
    if (!fichier) return;
    try { fond = { blob: await reduire(fichier), x: 0.5, y: 0.5, zoom: 1 }; modifie = true; afficher(); }
    catch { toast("Cette image ne peut pas être lue.", "erreur"); }
  };
  zoom.oninput = () => { fond.zoom = Number(zoom.value); modifie = true; valider.hidden = false; ecran.cadrer(fond); };

  let doigt = null;
  image.addEventListener("pointerdown", (e) => { doigt = { id: e.pointerId, x: e.clientX, y: e.clientY }; image.setPointerCapture(e.pointerId); });
  image.addEventListener("pointermove", (e) => {
    if (!fond || !doigt || e.pointerId !== doigt.id || !image.naturalWidth) return;
    const l = racine.clientWidth, h = racine.clientHeight, k = Math.max(l / image.naturalWidth, h / image.naturalHeight) * fond.zoom;
    const resteX = image.naturalWidth * k - l, resteY = image.naturalHeight * k - h;   // ce qui dépasse de l'écran
    if (resteX > 1) fond.x = borner(fond.x - (e.clientX - doigt.x) / resteX);
    if (resteY > 1) fond.y = borner(fond.y - (e.clientY - doigt.y) / resteY);
    doigt = { id: e.pointerId, x: e.clientX, y: e.clientY };
    modifie = true; valider.hidden = false; ecran.cadrer(fond);
  });
  for (const n of ["pointerup", "pointercancel"]) image.addEventListener(n, () => { doigt = null; });

  racine.append(outils);
  document.body.append(racine);
  couche(fermer, () => racine.isConnected);   // bouton Retour du téléphone
  afficher();
}

// dès qu'une nouvelle version est prête, un écran plein écran s'affiche, où que l'on soit dans l'application.
// « Plus tard » le masque jusqu'à la prochaine ouverture (le bandeau de l'Accueil et l'écran du profil restent).
let ecartee = null;
onChange(async () => {
  if (!prete || prete === ecartee || document.getElementById("ecran-maj")) return;
  const etat = el("p", { class: "maj-etat", role: "status" });
  const ecran = creerEcran(prete, [boutonMaj(etat), etat,
    el("button", { type: "button", class: "lien", text: "Plus tard", onclick: () => { ecartee = prete; ecran.montrer(null); ecran.racine.remove(); } })]);
  ecran.racine.id = "ecran-maj";
  document.body.append(ecran.racine);
  montrerReel = ecran.montrer;
  rafraichirFond();
});
