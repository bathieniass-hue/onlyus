// OnlyUs V0.16 : bouton RETOUR du téléphone (et du navigateur), partout, de façon prévisible.
//
// Règle unique, dans cet ordre, à chaque appui sur Retour :
//   1. un panneau / une fenêtre est ouvert  -> on ferme le plus récent (un seul par appui) ;
//   2. le clavier est ouvert (champ actif)   -> on le ferme ;
//   3. sinon on remonte d'un niveau, toujours le même :
//        conversation -> discussion -> Accueil      sous-page du profil -> profil -> Accueil
//   4. sur l'Accueil, sans rien d'ouvert         -> 1er Retour : bandeau « Touchez deux fois pour quitter » ;
//                                                   2e Retour dans les 2 secondes : on quitte l'application.
//
// Fonctionnement : l'historique du navigateur ne sert que de « garde ». Il contient toujours exactement deux entrées
// [GARDE, VIVANTE]. Tout changement d'écran REMPLACE l'entrée vivante (jamais d'empilement : Retour ne dépend donc
// plus du chemin parcouru). Un appui sur Retour tombe sur la GARDE ; on applique alors la règle ci-dessus, puis on
// revient sur l'entrée vivante.
//
// V0.16.4 : Chrome/Android (et d'autres navigateurs) IGNORENT, au bouton Retour, les entrées d'historique créées
// sans que l'utilisateur ait touché l'écran (protection anti-piège). Deux changements en découlent :
//   - la garde est posée au PREMIER TOUCHER (pas au chargement de la page) ;
//   - après un Retour, on ne recrée plus d'entrée (pushState sans toucher = entrée « ignorable ») : on REVIENT sur
//     l'entrée vivante qui existe déjà (history.forward). Plus aucune entrée n'est créée en dehors d'un toucher.
import { toast } from "./ui.js";

const ACCUEIL = "#/accueil";
const DELAI_QUITTER = 2000;   // V0.16.5 : deux Retour de suite, dans ce délai (ms), pour quitter depuis l'Accueil
let dernierRetourAccueil = 0;
export const CONVERSATION = "#/discussion/conversation";
export const conversationOuverte = () => location.hash === CONVERSATION;

const normal = (h) => (!h || h === "#" || h === "#/" ? ACCUEIL : h);

/** Écran « parent » d'un écran (null pour l'Accueil : on quitte l'application). */
export function parentDe(h) {
  const [nom, ...reste] = normal(h).replace(/^#\/?/, "").split("/").filter(Boolean);
  if (nom !== "discussion" && nom !== "profil") return null;   // Accueil (ou adresse inconnue, affichée comme l'Accueil)
  return reste.length ? (/^theme-/.test(reste[0]) ? `#/${nom}/theme` : `#/${nom}`) : ACCUEIL;   // Police / Taille -> menu du thème
}

/** Change d'écran SANS ajouter d'entrée dans l'historique. */
export function naviguer(h) {
  if (restauration) { restauration.suite = () => naviguer(h); return; }   // retour sur l'entrée vivante en cours : on attend
  if (normal(location.hash) === normal(h)) return;
  dernierRetourAccueil = 0;
  courant = normal(h);
  location.replace(h);
  if (armee) history.replaceState({ vivante: 1 }, "");   // location.replace efface le marqueur de l'entrée : on le remet (rechargement de la page)
}
/** Flèche à l'écran : même résultat que le bouton Retour du téléphone pour la navigation. */
export const retour = (parent) => naviguer(parent);

// ---------- Panneaux et fenêtres ----------
// couche(fermer, ouvert, fixe) : à appeler à l'ouverture d'un panneau.
//   fermer() : le ferme ; ouvert() : vrai tant qu'il est affiché ; fixe : panneau créé une fois pour toutes (emojis…).
// Le plus récemment enregistré et encore ouvert est fermé en premier.
const pile = [];
const estOuvert = (c) => { try { return Boolean(c.ouvert()); } catch { return false; } };
export function couche(fermer, ouvert = () => true, fixe = false) {
  for (let i = pile.length - 1; i >= 0; i--) if (!pile[i].fixe && !estOuvert(pile[i])) pile.splice(i, 1);   // ménage
  const c = { fermer, ouvert, fixe };
  pile.push(c);
  return () => { const i = pile.indexOf(c); if (i >= 0) pile.splice(i, 1); };
}
function sommet() {
  for (let i = pile.length - 1; i >= 0; i--) {
    if (estOuvert(pile[i])) return pile[i];
    if (!pile[i].fixe) pile.splice(i, 1);
  }
  return null;
}

// ---------- Historique « garde » ----------
let courant = normal(location.hash);   // écran affiché
let armee = false;
let ignorer = 0;                       // « hashchange » parasites provoqués par notre propre aller-retour sur la garde
let restauration = null;               // retour sur l'entrée vivante en cours : { apres, suite, t }

// Doit passer AVANT tous les autres écouteurs (ce module est chargé en premier) : un retour qui ne fait que fermer
// un panneau ne doit pas être pris pour un changement d'écran (sinon il fermerait tous les panneaux, quitterait la sélection…).
window.addEventListener("hashchange", (e) => {
  if (ignorer > 0) { ignorer--; e.stopImmediatePropagation(); return; }
  courant = normal(location.hash);
}, true);

// Tous les liens internes (#/...) changent d'écran sans empiler d'entrée.
document.addEventListener("click", (e) => {
  const a = e.target instanceof Element ? e.target.closest('a[href^="#/"]') : null;
  if (!a || a.closest(".fenetre-theme") || e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey) return;
  e.preventDefault();
  naviguer(a.getAttribute("href"));
}, true);

const modifiable = (x) => x instanceof HTMLElement && (x.isContentEditable || x instanceof HTMLTextAreaElement
  || (x instanceof HTMLInputElement && !/^(button|submit|checkbox|radio|range|file|image|reset|color)$/.test(x.type)));

// Pose réelle de la garde (doit avoir lieu PENDANT un toucher, sinon le navigateur ignorera l'entrée au bouton Retour).
function poserGarde() {
  if (armee) return;
  armee = true;
  courant = normal(location.hash);
  const ici = location.hash || ACCUEIL;
  history.replaceState({ garde: 1 }, "", ACCUEIL);   // l'entrée d'origine devient la garde (Retour y mène toujours)
  history.pushState({ vivante: 1 }, "", ici);
  surveillerClavier();
}
let enAttente = false;
const GESTES = ["pointerup", "touchend", "click", "keydown"];
function auGeste() {
  // Navigateurs qui savent dire si le geste compte comme « toucher » : on attend un vrai toucher.
  if (navigator.userActivation && !navigator.userActivation.isActive) return;
  GESTES.forEach((n) => window.removeEventListener(n, auGeste, true));
  enAttente = false;
  poserGarde();
}

/** Une fois l'application affichée : prépare la garde. Sans effet si déjà préparée. */
export function armerRetour() {
  if (armee || enAttente) return;
  if (history.state && history.state.vivante) { armee = true; courant = normal(location.hash); surveillerClavier(); return; }   // page rechargée : la garde existe déjà
  enAttente = true;
  GESTES.forEach((n) => window.addEventListener(n, auGeste, true));   // posée au premier toucher (avant les gestionnaires de l'application)
}

// Revient sur l'entrée vivante (celle qu'on vient de quitter avec Retour) SANS créer d'entrée.
function revenir(apres) {
  const r = { apres, suite: null, t: 0 };
  restauration = r;
  r.t = setTimeout(() => {   // secours : l'entrée vivante n'existe plus -> on la recrée
    if (restauration !== r) return;
    restauration = null; ignorer = 0;
    history.pushState({ vivante: 1 }, "", courant);
    if (apres) apres();
    if (r.suite) r.suite();
  }, 500);
  history.forward();
}

window.addEventListener("popstate", (e) => {
  if (!armee) return;
  const etat = e.state || {};
  if (etat.vivante) {   // on est de retour sur l'entrée vivante
    const r = restauration;
    if (!r) return;
    restauration = null; clearTimeout(r.t);
    if (r.apres) r.apres();
    if (r.suite) r.suite();
    return;
  }
  if (!etat.garde || restauration) return;

  // Retour pressé : on est tombé sur la GARDE (adresse « accueil »).
  ignorer = normal(location.hash) !== courant ? 2 : 0;   // un « hashchange » vers la garde, un autre au retour sur l'entrée vivante
  if (ignorer) setTimeout(() => { ignorer = 0; }, 700);

  const c = sommet();
  if (c) { revenir(); c.fermer(); return; }

  const actif = document.activeElement;
  if (modifiable(actif)) { revenir(); actif.blur(); return; }

  const parent = parentDe(courant);
  if (parent) { revenir(() => naviguer(parent)); return; }

  // Accueil, rien d'ouvert : un premier Retour affiche un bandeau, un second dans les 2 secondes quitte l'application.
  const maintenant = Date.now();
  if (maintenant - dernierRetourAccueil < DELAI_QUITTER) {
    dernierRetourAccueil = 0;
    armee = false;
    ignorer = 0;
    history.back();
    return;
  }
  dernierRetourAccueil = maintenant;
  toast("Touchez deux fois pour quitter", "info bas", 1800);
  revenir();
});

// ---------- Clavier ----------
// Sur Android, Retour referme le clavier SANS prévenir la page : le champ garde le focus. Sans ce retrait du focus,
// l'appui suivant serait « perdu » à retirer un focus invisible. Quand le clavier disparaît, on retire donc le focus.
function surveillerClavier() {
  const vv = window.visualViewport;
  if (!vv) return;
  let plein = vv.height, ouvert = false;
  window.addEventListener("orientationchange", () => { plein = 0; });
  vv.addEventListener("resize", () => {
    plein = Math.max(plein, vv.height);
    const maintenant = vv.height < plein - 120;
    const etait = ouvert;
    ouvert = maintenant;
    if (!etait || maintenant) return;
    const b = document.body.classList;
    if (b.contains("emojis-ouverts") || b.contains("pieces-ouvertes")) return;   // ces panneaux gardent le champ actif sans clavier
    if (modifiable(document.activeElement)) document.activeElement.blur();
  });
}
