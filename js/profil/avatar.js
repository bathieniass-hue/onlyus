// Affichage des photos de profil. AUCUNE URL publique, AUCUNE URL signée : chaque photo est téléchargée avec la
// session connectée (la base vérifie is_member() + is_authorized_session()), puis affichée via une URL locale (blob:)
// qui n'existe qu'en mémoire dans cet onglet et disparaît à la déconnexion.
import { sb } from "../outils/supabase.js";
import { el, initiale } from "../outils/ui.js";
import * as local from "../outils/local-db.js";

export const BUCKET = "avatars";
const TYPES_OK = /^image\/(jpeg|png|webp)$/;
const cache = new Map();   // chemin -> Promise<string|null> (URL locale)
let generation = 0;        // change à la déconnexion : invalide les avatars déjà dessinés (leurs URL locales sont libérées)

// la photo reçue est gardée sur l'appareil (base locale du compte, effacée à la déconnexion) : affichage
// immédiat et hors connexion. Le chemin change à chaque nouvelle photo : jamais d'ancienne photo affichée à tort.
async function telecharger(chemin) {
  try {
    const locale = await local.lireFichier(chemin);
    if (locale && TYPES_OK.test(locale.type)) return URL.createObjectURL(locale);
    const { data, error } = await sb.storage.from(BUCKET).download(chemin);
    if (error || !data) throw error || new Error("vide");
    if (!TYPES_OK.test(data.type)) throw new Error("type inattendu");
    local.enregistrerFichier(chemin, data);
    return URL.createObjectURL(data);
  } catch {
    cache.delete(chemin);   // pas de mémorisation d'un échec : on réessaiera
    return null;
  }
}

export function photo(chemin) {
  if (!cache.has(chemin)) cache.set(chemin, telecharger(chemin));
  return cache.get(chemin);
}

function liberer(promesse) { promesse.then((u) => u && URL.revokeObjectURL(u)); }

// Ne garde en mémoire que les photos encore utilisées (ancienne photo remplacée -> libérée un peu plus tard,
// le temps que les écrans affichés soient redessinés).
export function garderSeulement(chemins) {
  const utiles = new Set(chemins.filter(Boolean));
  local.garderFichiers([...utiles]);   // photo remplacée ou retirée sur le serveur -> copie locale retirée
  for (const [chemin, promesse] of [...cache]) {
    if (utiles.has(chemin)) continue;
    cache.delete(chemin);
    setTimeout(() => liberer(promesse), 60000);
  }
}

// À la déconnexion : plus rien en mémoire.
export function viderPhotos() {
  generation += 1;
  for (const promesse of cache.values()) liberer(promesse);
  cache.clear();
}

// Dessine l'avatar d'une personne dans `noeud` : l'initiale tout de suite, puis la photo quand elle est téléchargée.
export function appliquerAvatar(noeud, profil) {
  const nom = profil ? profil.display_name : null;
  const chemin = (profil && profil.avatar_path) || "";
  const cle = `${generation}|${nom}|${chemin}`;
  if (noeud.dataset.cle === cle) return noeud;          // déjà à jour : pas de clignotement
  noeud.dataset.cle = cle;
  noeud.classList.remove("avec-photo");
  noeud.replaceChildren(initiale(nom));
  noeud.setAttribute("role", "img");
  noeud.setAttribute("aria-label", nom ? `Photo de ${nom}` : "Photo de profil");
  if (!chemin) return noeud;
  photo(chemin).then((url) => {
    if (!url || noeud.dataset.cle !== cle) return;      // échec, ou l'avatar a changé entre-temps
    const img = el("img", { src: url, alt: "", draggable: "false" });
    img.addEventListener("error", () => {
      if (noeud.dataset.cle !== cle) return;
      cache.delete(chemin);
      noeud.classList.remove("avec-photo");
      noeud.replaceChildren(initiale(nom));
    });
    noeud.replaceChildren(img);
    noeud.classList.add("avec-photo");
  });
  return noeud;
}

export const creerAvatar = (profil, classes = "") => appliquerAvatar(el("div", { class: `avatar ${classes}`.trim() }), profil);
