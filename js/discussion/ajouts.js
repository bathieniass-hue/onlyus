// Éléments ajoutés avec « + » dans Souvenirs et Musique : gardés sur CE téléphone, jamais envoyés ni ajoutés à la discussion.
// Base à part (comme les stickers) : la base principale ne change pas. Effacée à la déconnexion (voir local-db.js).
import { state } from "../outils/state.js";
import * as sauvegarde from "./sauvegarde.js";

let base = null, compte = null;
function ouvrir() {
  if (compte !== state.user.id || !base) {
    compte = state.user.id;
    base = new Promise((ok, ko) => {
      const r = indexedDB.open(`onlyus-ajouts-${compte}`, 2);
      r.onupgradeneeded = (e) => {
        if (e.oldVersion < 1) r.result.createObjectStore("ajouts", { keyPath: "chemin" });
        r.result.createObjectStore("albums", { keyPath: "id" });
      };
      r.onsuccess = () => { r.result.onversionchange = () => { r.result.close(); base = null; }; ok(r.result); };
      r.onerror = () => { base = null; ko(r.error); };
    });
  }
  return base;
}
async function operation(mode, faire, magasin = "ajouts") {
  const tx = (await ouvrir()).transaction(magasin, mode);
  const r = faire(tx.objectStore(magasin));
  await new Promise((ok, ko) => { tx.oncomplete = ok; tx.onerror = tx.onabort = () => ko(tx.error); });
  return r?.result;
}

export const restaurer = (a) => operation("readwrite", (s) => s.put(a));
export const enregistrer = (a) => { sauvegarde.reprendre(a.chemin); return restaurer(a).then(() => { sauvegarde.synchroniser(); }); };
export const oter = (chemin) => operation("readwrite", (s) => s.delete(chemin));   // déjà supprimé sur le serveur
export const retirer = (chemins) => operation("readwrite", (s) => { for (const c of chemins) s.delete(c); }).then(() => sauvegarde.supprimer(chemins));
export const tout = () => operation("readonly", (s) => s.getAll()).then((l) => l || []);
export const marquerSauve = (chemin) => operation("readwrite", (s) => { const r = s.get(chemin); r.onsuccess = () => { if (r.result) s.put({ ...r.result, sauve: true }); }; });
export const lireBlob = (chemin) => operation("readonly", (s) => s.get(chemin)).then((a) => a?.blob || null);
export const epingler = (chemins, oui) => operation("readwrite", (s) => {
  for (const c of chemins) { const r = s.get(c); r.onsuccess = () => { if (r.result) s.put({ ...r.result, epingle: oui }); }; }
});
// Même forme qu'un message, pour passer par les mêmes écrans.
export const lire = () => operation("readonly", (s) => s.getAll()).then((l) => (l || []).map((a) => (
  { id: a.id, sender_id: a.sender_id, created_at: a.created_at, body: "", statut: "ok", media: { path: a.chemin }, local: true, epingle: a.epingle })));

// Albums et compilations créés à la main : un nom et la liste des éléments (le premier sert de couverture).
export const lireAlbums = (musique) => operation("readonly", (s) => s.getAll(), "albums")
  .then((l) => (l || []).filter((a) => a.musique === musique).sort((a, b) => b.created_at.localeCompare(a.created_at)));
export const sauverAlbum = (a) => operation("readwrite", (s) => s.put(a), "albums");
export const retirerAlbum = (id) => operation("readwrite", (s) => s.delete(id), "albums");
