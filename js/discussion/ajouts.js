// Éléments ajoutés avec « + » dans Souvenirs et Musique : gardés sur CE téléphone, jamais envoyés ni ajoutés à la discussion.
// Base à part (comme les stickers) : la base principale ne change pas. Effacée à la déconnexion (voir local-db.js).
import { state } from "../outils/state.js";

let base = null, compte = null;
function ouvrir() {
  if (compte !== state.user.id || !base) {
    compte = state.user.id;
    base = new Promise((ok, ko) => {
      const r = indexedDB.open(`onlyus-ajouts-${compte}`, 1);
      r.onupgradeneeded = () => r.result.createObjectStore("ajouts", { keyPath: "chemin" });
      r.onsuccess = () => { r.result.onversionchange = () => { r.result.close(); base = null; }; ok(r.result); };
      r.onerror = () => { base = null; ko(r.error); };
    });
  }
  return base;
}
async function operation(mode, faire) {
  const tx = (await ouvrir()).transaction("ajouts", mode);
  const r = faire(tx.objectStore("ajouts"));
  await new Promise((ok, ko) => { tx.oncomplete = ok; tx.onerror = tx.onabort = () => ko(tx.error); });
  return r?.result;
}

export const enregistrer = (a) => operation("readwrite", (s) => s.put(a));
export const retirer = (chemins) => operation("readwrite", (s) => { for (const c of chemins) s.delete(c); });
export const lireBlob = (chemin) => operation("readonly", (s) => s.get(chemin)).then((a) => a?.blob || null);
export const epingler = (chemins, oui) => operation("readwrite", (s) => {
  for (const c of chemins) { const r = s.get(c); r.onsuccess = () => { if (r.result) s.put({ ...r.result, epingle: oui }); }; }
});
// Même forme qu'un message, pour passer par les mêmes écrans.
export const lire = () => operation("readonly", (s) => s.getAll()).then((l) => (l || []).map((a) => (
  { id: a.id, sender_id: a.sender_id, created_at: a.created_at, body: "", statut: "ok", media: { path: a.chemin }, local: true, epingle: a.epingle })));
