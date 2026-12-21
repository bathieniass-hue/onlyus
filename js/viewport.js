// OnlyUs V0.11 : mise en page fiable quand le clavier s'ouvre ou se ferme (surtout iPhone).
// Problème : Safari iOS ne réduit PAS la page quand le clavier apparaît (la balise « interactive-widget » est ignorée).
// Il la fait défiler vers le haut : en-tête coupé, bande vide, barre de saisie mal placée, sauts au changement
// clavier <-> panneau d'emojis. Solution : la page occupe exactement la zone VISIBLE (visualViewport), en continu.
// --vvh = hauteur visible ; --vvt = décalage vertical de la zone visible par rapport à la page.
const vv = window.visualViewport;
const racine = document.documentElement;
let image = 0;
let plein = vv ? vv.height : window.innerHeight;   // plus grande hauteur visible vue (= sans clavier)
let gele = false, minuteurGel = 0;

function appliquer() {
  image = 0;
  if (gele) return;   // V0.16.3 : mise en page figée pendant un passage clavier <-> panneau
  // Pincement pour agrandir (photo plein écran, par exemple) : on ne touche à rien tant que la page est zoomée.
  if (vv && vv.scale > 1.01) return;
  const h = vv ? vv.height : window.innerHeight;
  const t = vv ? vv.offsetTop : 0;
  racine.style.setProperty("--vvh", Math.round(h) + "px");
  racine.style.setProperty("--h-fond", Math.round(Math.max(plein, h)) + "px");   // V0.19.10 : hauteur du fond, inchangée quand le clavier s'ouvre
  racine.style.setProperty("--vvt", Math.round(t) + "px");
  // iOS décale la page pour montrer le champ : on la remet en place, la mise en page suit déjà la zone visible.
  if (t > 0 || window.scrollY > 0) window.scrollTo(0, 0);
}
const planifier = () => { if (vv) plein = Math.max(plein, vv.height); if (!image) image = requestAnimationFrame(appliquer); };

export function initViewport() {
  document.addEventListener("gesturestart", (e) => e.preventDefault());   // iOS ignore user-scalable=no : on bloque le pincement ici
  appliquer();
  if (vv) { vv.addEventListener("resize", planifier); vv.addEventListener("scroll", planifier); }
  window.addEventListener("resize", planifier);
  window.addEventListener("orientationchange", () => { plein = 0; planifier(); setTimeout(planifier, 300); });
  // Après la fermeture du clavier, iOS laisse parfois la page décalée.
  document.addEventListener("focusout", () => { setTimeout(planifier, 60); setTimeout(planifier, 350); });
  document.addEventListener("scroll", () => { if (window.scrollY > 0) planifier(); }, { passive: true });
}

// ---------- V0.16.2 / V0.16.3 : clavier et panneau (emojis, fichiers) jamais ensemble, barre de saisie qui ne bouge pas ----------
// Principe : au moment du passage, la mise en page est FIGÉE (hauteur visible gardée telle quelle, barre du bas cachée),
// puis, quand le clavier a fini de partir / d'arriver (ou après un délai maximal), on bascule d'un coup : panneau affiché
// ou retiré ET mise en page libérée dans la même image. La barre de saisie reste donc exactement à la même place.
export const tactile = () => matchMedia("(pointer: coarse)").matches;   // pas de clavier à l'écran sur ordinateur : rien à figer
const DELAI_MAX = 300;   // durée maximale d'un passage (ms) ; le gel se lève aussi tout seul après 600 ms, quoi qu'il arrive
export function figerSaisie() {
  gele = true;
  document.body.classList.add("saisie-fige");
  clearTimeout(minuteurGel);
  minuteurGel = setTimeout(libererSaisie, 600);
}
export function libererSaisie() {
  clearTimeout(minuteurGel);
  if (!gele) return;
  gele = false;
  document.body.classList.remove("saisie-fige");
  appliquer();
}
function attendreClavier(pret, fn) {
  if (!vv) return fn();
  let fait = false;
  const fin = () => {
    if (fait) return;
    fait = true; clearTimeout(minuteur);
    vv.removeEventListener("resize", surResize);
    fn();
  };
  const surResize = () => { if (pret()) fin(); };
  const minuteur = setTimeout(fin, DELAI_MAX);
  vv.addEventListener("resize", surResize);
}
/** Clavier parti (hauteur visible revenue à son maximum) ou délai écoulé. */
export const apresFermetureClavier = (fn) => attendreClavier(() => vv.height >= plein - 24, fn);
/** Clavier arrivé (hauteur visible réduite) ou délai écoulé. */
export const apresOuvertureClavier = (fn) => attendreClavier(() => vv.height <= plein - 120, fn);

// Exécute `fn` quand le clavier a fini d'apparaître (ou après 450 ms au plus) : le panneau d'emojis / de pièces jointes
// reste affiché jusque-là, donc la barre de saisie ne « tombe » pas puis remonte.
export function apresClavier(fn) {
  let fait = false;
  const fin = () => {
    if (fait) return;
    fait = true; clearTimeout(minuteur);
    vv?.removeEventListener("resize", fin);
    fn();
  };
  const minuteur = setTimeout(fin, 450);
  vv?.addEventListener("resize", fin);
}
