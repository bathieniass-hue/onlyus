// Photo de l'expéditeur dans les notifications (V0.4.1), quand le téléphone le permet (Android / Chrome).
// Le bucket « avatars » reste PRIVÉ : aucune URL publique, aucune URL signée, aucun lien n'est placé dans la notification.
// Comment : quand OnlyUs est OUVERT (session autorisée), la photo de l'autre personne est déjà téléchargée par le système
// d'avatars V0.3 ; on en garde ici une MINIATURE (96 px) dans le cache privé de CET appareil. Le service worker la lit
// localement au moment d'afficher une notification « complète ». Rien n'est envoyé au serveur ni aux services Push.
// La miniature n'existe qu'en mode « complet » (en discret, le nom n'est pas montré : la photo non plus) ; elle est
// effacée à la déconnexion, au passage en mode discret/désactivé et quand l'autre personne retire sa photo.
// iPhone : Safari affiche toujours l'icône de l'application dans ses notifications ; la miniature n'y est pas utilisée.
import { photo } from "./avatar.js";

export const CACHE_PHOTO = "onlyus-notif-prive";      // même nom dans sw.js (cache NON supprimé aux mises à jour)
const CHEMIN = "__onlyus/photo-expediteur";           // adresse locale fictive, jamais demandée au réseau
const TAILLE = 96;
const cle = () => new URL(CHEMIN, document.baseURI).href;
const disponible = () => typeof caches !== "undefined";

export async function effacerPhotoNotif() {
  if (!disponible()) return;
  try { await (await caches.open(CACHE_PHOTO)).delete(cle()); } catch { /* ignoré */ }
}

async function miniature(urlLocale) {
  const img = new Image();
  img.src = urlLocale;
  await img.decode();
  const c = document.createElement("canvas");
  c.width = c.height = TAILLE;
  const cote = Math.min(img.naturalWidth, img.naturalHeight);
  c.getContext("2d").drawImage(img, (img.naturalWidth - cote) / 2, (img.naturalHeight - cote) / 2, cote, cote, 0, 0, TAILLE, TAILLE);
  return await new Promise((ok) => c.toBlob(ok, "image/jpeg", 0.82));
}

let enCours = null;
// mode : mode de notification du compte ; partenaire : profil de l'autre personne (avatar_path).
export function actualiserPhotoNotif(mode, partenaire) {
  const suite = (enCours || Promise.resolve()).then(() => faire(mode, partenaire)).catch(() => {});
  enCours = suite;
  return suite;
}

async function faire(mode, partenaire) {
  if (!disponible()) return;
  const chemin = partenaire && partenaire.avatar_path;
  if (mode !== "full" || !chemin) return effacerPhotoNotif();
  const cache = await caches.open(CACHE_PHOTO);
  const existant = await cache.match(cle());
  if (existant && existant.headers.get("x-onlyus-version") === chemin) return;   // déjà à jour
  const url = await photo(chemin);                    // téléchargement authentifié V0.3 (déjà en mémoire le plus souvent)
  if (!url) return;                                   // échec : on garde l'icône OnlyUs, on réessaiera plus tard
  const blob = await miniature(url);
  if (!blob || blob.size > 48 * 1024) return;
  await cache.put(cle(), new Response(blob, { headers: { "Content-Type": "image/jpeg", "x-onlyus-version": chemin } }));
}
