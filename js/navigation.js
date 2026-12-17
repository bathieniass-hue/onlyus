// OnlyUs V0.15 : retour des écrans secondaires (flèche à l'écran). Le retour Android / navigateur suit l'historique.
let avant = "";
window.addEventListener("hashchange", (e) => { avant = new URL(e.oldURL).hash; });
// Revient au parent sans empiler d'entrée : recule si on en vient, sinon (lien direct, notification) remplace l'adresse.
export function retour(parent) { if (avant === parent) history.back(); else location.replace(parent); }
export const CONVERSATION = "#/discussion/conversation";
export const conversationOuverte = () => location.hash === CONVERSATION;
