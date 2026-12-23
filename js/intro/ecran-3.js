// OnlyUs : introduction, écran 3 « Ce petit bonheur ». Indépendant du reste de l'application.
// jouerEcran3(parent) affiche l'écran et renvoie { fini, retirer } : « fini » se résout après environ 8 s.
// Réutilise les classes de css/intro.css ; les mouvements propres à cet écran passent par element.animate().

// La phrase arrive en trois souffles (départ en millisecondes)
const SOUFFLES = [
  { lignes: ["Peu à peu, ta présence"], depart: 800 },
  { lignes: ["est devenue ce petit bonheur"], depart: 2300 },
  { lignes: ["qui rend mes journées", "plus belles…"], depart: 3900 },
];
// Pétales : position (%), taille (px), départ (ms), durée (ms), dérive (px)
const PETALES = [[12, 14, 0, 9500, 40], [82, 12, 900, 10000, -36], [66, 9, 2800, 9000, 24], [28, 10, 3900, 8800, -20]];
const NB_LUEURS = 14;
const DUREE = 8000;

function creer(classe, styles = {}, tag = "div") {
  const n = document.createElement(tag);
  n.className = classe;
  Object.assign(n.style, styles);   // autorisé par la politique de sécurité (pas d'attribut style)
  return n;
}
const hasard = (min, max) => min + Math.random() * (max - min);

export function jouerEcran3(parent = document.body) {
  const calme = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const ecran = creer("intro-ecran");
  ecran.append(creer("intro-fond"));

  // Une chaleur rose qui grandit derrière la phrase : le « petit bonheur »
  const chaleur = creer("", {
    position: "absolute", left: "50%", top: "50%", width: "120vmin", height: "120vmin",
    margin: "-60vmin 0 0 -60vmin", borderRadius: "50%", pointerEvents: "none",
    background: "radial-gradient(circle, rgba(255, 214, 205, .85) 0%, rgba(246, 201, 212, .45) 38%, rgba(246, 211, 218, 0) 68%)",
  });
  ecran.append(chaleur);
  chaleur.animate([
    { opacity: 0, transform: calme ? "none" : "scale(.55)" },
    { opacity: .8, transform: calme ? "none" : "scale(.95)", offset: .45 },
    { opacity: 1, transform: calme ? "none" : "scale(1.12)" },
  ], { duration: DUREE, easing: "ease-in-out", fill: "both" });

  for (let i = 0; i < NB_LUEURS; i++) {
    const taille = hasard(5, 11) + "px";
    ecran.append(creer("intro-lueur", {
      left: hasard(6, 92) + "%", top: hasard(14, 90) + "%", width: taille, height: taille,
      animationDuration: hasard(4.5, 7) + "s", animationDelay: hasard(-2, 3) + "s",
    }));
  }

  // Pétales plus lents, qui se balancent doucement
  for (const [x, taille, delay, duration, derive] of PETALES) {
    const petale = creer("intro-petale", {
      left: x + "%", width: taille + "px", height: taille * 1.15 + "px", animationName: "none",
    });
    ecran.append(petale);
    petale.animate([
      { opacity: 0, transform: "translate3d(0, 0, 0) rotate(0deg)" },
      { opacity: .75, transform: `translate3d(${derive}px, 28vh, 0) rotate(50deg)`, offset: .25 },
      { opacity: .75, transform: `translate3d(${-derive}px, 62vh, 0) rotate(-30deg)`, offset: .6 },
      { opacity: 0, transform: `translate3d(${derive}px, 112vh, 0) rotate(60deg)` },
    ], { delay, duration, easing: "ease-in-out", fill: "both" });
  }

  const phrase = creer("intro-phrase", {}, "p");
  for (const { lignes, depart } of SOUFFLES) {
    const souffle = creer("", { display: "block" }, "span");
    for (const texte of lignes) {
      const ligne = creer("", { display: "block" }, "span");
      ligne.textContent = texte + " ";
      souffle.append(ligne);
    }
    phrase.append(souffle);
    souffle.animate([
      { opacity: 0, transform: calme ? "none" : "translateY(10px) scale(.97)", filter: calme ? "none" : "blur(4px)" },
      { opacity: 1, transform: "none", filter: "none" },
    ], { delay: depart, duration: 1500, easing: "cubic-bezier(.22, .61, .36, 1)", fill: "both" });
  }

  const voile = creer("intro-voile", { animationDelay: "6.7s" });
  const horloge = creer("intro-horloge", { animationDuration: DUREE + "ms" });
  ecran.append(phrase, voile, horloge);

  const fini = new Promise((resoudre) => horloge.addEventListener("animationend", () => resoudre(), { once: true }));
  parent.append(ecran);
  return { fini, retirer: () => ecran.remove() };
}
