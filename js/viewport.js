// OnlyUs V0.11 : mise en page fiable quand le clavier s'ouvre ou se ferme (surtout iPhone).
// Problème : Safari iOS ne réduit PAS la page quand le clavier apparaît (la balise « interactive-widget » est ignorée).
// Il la fait défiler vers le haut : en-tête coupé, bande vide, barre de saisie mal placée, sauts au changement
// clavier <-> panneau d'emojis. Solution : la page occupe exactement la zone VISIBLE (visualViewport), en continu.
// --vvh = hauteur visible ; --vvt = décalage vertical de la zone visible par rapport à la page.
const vv = window.visualViewport;
const racine = document.documentElement;
let image = 0;

function appliquer() {
  image = 0;
  // Pincement pour agrandir (photo plein écran, par exemple) : on ne touche à rien tant que la page est zoomée.
  if (vv && vv.scale > 1.01) return;
  const h = vv ? vv.height : window.innerHeight;
  const t = vv ? vv.offsetTop : 0;
  racine.style.setProperty("--vvh", Math.round(h) + "px");
  racine.style.setProperty("--vvt", Math.round(t) + "px");
  // iOS décale la page pour montrer le champ : on la remet en place, la mise en page suit déjà la zone visible.
  if (t > 0 || window.scrollY > 0) window.scrollTo(0, 0);
}
const planifier = () => { if (!image) image = requestAnimationFrame(appliquer); };

export function initViewport() {
  appliquer();
  if (vv) { vv.addEventListener("resize", planifier); vv.addEventListener("scroll", planifier); }
  window.addEventListener("resize", planifier);
  window.addEventListener("orientationchange", () => { planifier(); setTimeout(planifier, 300); });
  // Après la fermeture du clavier, iOS laisse parfois la page décalée.
  document.addEventListener("focusout", () => { setTimeout(planifier, 60); setTimeout(planifier, 350); });
  document.addEventListener("scroll", () => { if (window.scrollY > 0) planifier(); }, { passive: true });
}

// V0.16.2 : le clavier et un panneau (emojis, fichiers) ne sont JAMAIS affichés en même temps.
// Ouverture d'un panneau : `fn` s'exécute quand le clavier est refermé (au plus 200 ms ; tout de suite s'il n'y avait pas de clavier).
export function apresFermetureClavier(fn, clavierEtaitOuvert) {
  if (!clavierEtaitOuvert || !vv) return fn();
  let fait = false;
  const fin = () => {
    if (fait) return;
    fait = true; clearTimeout(minuteur);
    vv.removeEventListener("resize", fin);
    fn();
  };
  const minuteur = setTimeout(fin, 200);
  vv.addEventListener("resize", fin);
}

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
