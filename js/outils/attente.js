// Attente plein écran : la roue tourne, l'écran est bloqué, une même action ne part jamais deux fois.
import { el, toast } from "./ui.js";

const enCours = new Set();
const LENT = "Vérifiez votre connexion.";
let actives = 0, voile = null;

export async function attendre(cle, tache, minimum = 0) {
  if (enCours.has(cle)) return;
  enCours.add(cle);
  document.activeElement?.blur?.();
  voile ||= el("div", { class: "attente", role: "status", "aria-label": "Chargement en cours" }, el("div", { class: "spinner" }));
  if (++actives === 1) document.body.append(voile);
  let affiche = true;
  const retirer = () => { if (!affiche) return; affiche = false; if (--actives === 0) voile.remove(); };
  if (!navigator.onLine) toast(LENT, "erreur");
  const lent = setTimeout(() => toast(LENT, "erreur"), 8000);
  const limite = setTimeout(retirer, 20000);   // l'écran n'est jamais bloqué pour toujours (l'action reste verrouillée)
  const debut = Date.now();
  try { return await tache(); }
  catch (e) { toast(/fetch|network|load failed/i.test(e?.message || "") ? LENT : "L'action a échoué. Réessayez.", "erreur"); }
  finally {
    clearTimeout(lent);
    await new Promise((r) => setTimeout(r, Math.max(0, minimum - (Date.now() - debut))));
    clearTimeout(limite);
    retirer();
    enCours.delete(cle);
  }
}
