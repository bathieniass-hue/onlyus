// Une même action ne part jamais deux fois (sans écran de chargement), avec alerte si le réseau coupe.
import { toast } from "./ui.js";

const enCours = new Set();
const LENT = "Vérifiez votre connexion.";

export async function attendre(cle, tache, minimum = 0) {
  if (enCours.has(cle)) return;
  enCours.add(cle);
  if (!navigator.onLine) toast(LENT, "erreur");
  const lent = setTimeout(() => toast(LENT, "erreur"), 8000);
  const debut = Date.now();
  try { return await tache(); }
  catch (e) { toast(/fetch|network|load failed/i.test(e?.message || "") ? LENT : "L'action a échoué. Réessayez.", "erreur"); }
  finally {
    clearTimeout(lent);
    setTimeout(() => enCours.delete(cle), Math.max(0, minimum - (Date.now() - debut)));
  }
}
