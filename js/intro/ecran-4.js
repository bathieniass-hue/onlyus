// OnlyUs : introduction, écran 4 « Le choix du cœur ». Indépendant du reste de l'application.
// jouerEcran4(parent) affiche l'écran et renvoie { fini, retirer } : « fini » se résout après environ 8,5 s.
// Réutilise les classes de css/intro.css ; les mouvements propres à cet écran passent par element.animate().

// Petits groupes de mots, ligne par ligne (départ en millisecondes)
const LIGNES = [
  [["Et sans même", 700]],
  [["que je m’en rende compte,", 1600]],
  [["tu es devenue une personne", 2900]],
  [["que mon cœur", 4100], ["choisit chaque jour…", 4900]],
];
// Pétales : position (%), taille (px), départ (ms), durée (ms), dérive (px)
const PETALES = [[10, 12, 0, 9800, 34], [86, 14, 700, 10200, -44], [72, 9, 3000, 9200, -26], [20, 10, 4200, 9000, 30]];
const NB_LUEURS = 12;
const DUREE = 8500;

function creer(classe, styles = {}, tag = "div") {
  const n = document.createElement(tag);
  n.className = classe;
  Object.assign(n.style, styles);   // autorisé par la politique de sécurité (pas d'attribut style)
  return n;
}
const hasard = (min, max) => min + Math.random() * (max - min);

export function jouerEcran4(parent = document.body) {
  const calme = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const ecran = creer("intro-ecran");
  ecran.append(creer("intro-fond"));

  // Un halo rose qui bat trois fois derrière la phrase : le cœur, sans le dessiner
  const halo = creer("", {
    position: "absolute", left: "50%", top: "50%", width: "120vmin", height: "120vmin",
    margin: "-60vmin 0 0 -60vmin", borderRadius: "50%", pointerEvents: "none",
    background: "radial-gradient(circle, rgba(244, 184, 198, .8) 0%, rgba(246, 201, 212, .45) 36%, rgba(246, 211, 218, 0) 68%)",
  });
  ecran.append(halo);
  halo.animate([{ opacity: 0 }, { opacity: .85 }], { duration: 1800, easing: "ease-out", fill: "both" });
  if (!calme) {
    halo.animate([
      { transform: "scale(.9)" },
      { transform: "scale(1.08)", offset: .18 },
      { transform: "scale(.96)", offset: .34 },
      { transform: "scale(1.03)", offset: .48 },
      { transform: "scale(.9)" },
    ], { delay: 1400, duration: 2000, iterations: 3, easing: "ease-in-out", fill: "both" });
  }

  for (let i = 0; i < NB_LUEURS; i++) {
    const taille = hasard(4, 10) + "px";
    ecran.append(creer("intro-lueur", {
      left: hasard(6, 92) + "%", top: hasard(14, 90) + "%", width: taille, height: taille,
      animationDuration: hasard(4.5, 7) + "s", animationDelay: hasard(-2, 3) + "s",
    }));
  }

  for (const [x, taille, delay, duration, derive] of PETALES) {
    const petale = creer("intro-petale", {
      left: x + "%", width: taille + "px", height: taille * 1.15 + "px", animationName: "none",
    });
    ecran.append(petale);
    petale.animate([
      { opacity: 0, transform: "translate3d(0, 0, 0) rotate(10deg)" },
      { opacity: .75, transform: `translate3d(${derive}px, 30vh, 0) rotate(70deg)`, offset: .3 },
      { opacity: .75, transform: `translate3d(0, 68vh, 0) rotate(-10deg)`, offset: .65 },
      { opacity: 0, transform: `translate3d(${derive}px, 112vh, 0) rotate(90deg)` },
    ], { delay, duration, easing: "ease-in-out", fill: "both" });
  }

  const phrase = creer("intro-phrase", {}, "p");
  for (const groupes of LIGNES) {
    const ligne = creer("", { display: "block" }, "span");
    for (const [texte, depart] of groupes) {
      const groupe = creer("", { display: "inline-block" }, "span");
      groupe.textContent = texte;
      ligne.append(groupe, " ");
      groupe.animate([
        { opacity: 0, filter: calme ? "none" : "blur(5px)", transform: calme ? "none" : "translateY(8px)" },
        { opacity: 1, filter: "none", transform: "none" },
      ], { delay: depart, duration: 1200, easing: "cubic-bezier(.22, .61, .36, 1)", fill: "both" });
    }
    phrase.append(ligne);
  }

  const voile = creer("intro-voile", { animationDelay: "7.2s" });
  const horloge = creer("intro-horloge", { animationDuration: DUREE + "ms" });
  ecran.append(phrase, voile, horloge);

  const fini = new Promise((resoudre) => horloge.addEventListener("animationend", () => resoudre(), { once: true }));
  parent.append(ecran);
  return { fini, retirer: () => ecran.remove() };
}
