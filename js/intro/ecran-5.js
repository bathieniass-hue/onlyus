// OnlyUs : introduction, écran 5 « Je te choisirais encore ». Indépendant du reste de l'application.
// jouerEcran5(parent) affiche l'écran et renvoie { fini, retirer } : « fini » se résout après environ 9 s.
// Réutilise les classes de css/intro.css ; les mouvements propres à cet écran passent par element.animate().

// Ligne par ligne : [texte, départ en millisecondes, mis en valeur]
const LIGNES = [
  [["Si je devais recommencer", 700]],
  [["cette histoire,", 1500]],
  [["je te choisirais", 2600, true]],
  [["encore… et encore,", 3600]],
  [["sans hésiter.", 4900, true], ["❤️", 6100]],
];
// Pétales : position (%), taille (px), départ (ms), durée (ms), dérive (px)
const PETALES = [[9, 13, 0, 10200, 46], [87, 12, 500, 10600, -50], [74, 10, 2600, 9800, -30], [18, 11, 3600, 9600, 38], [52, 8, 4800, 9000, -22]];
const NB_LUEURS = 14;
const DUREE = 9000;

function creer(classe, styles = {}, tag = "div") {
  const n = document.createElement(tag);
  n.className = classe;
  Object.assign(n.style, styles);   // autorisé par la politique de sécurité (pas d'attribut style)
  return n;
}
const hasard = (min, max) => min + Math.random() * (max - min);

export function jouerEcran5(parent = document.body) {
  const calme = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const ecran = creer("intro-ecran");
  ecran.append(creer("intro-fond"));

  // Les deux côtés s'illuminent ensemble sur « encore… et encore »
  for (const [cote, couleur] of [["left", "255, 253, 253"], ["right", "244, 184, 198"]]) {
    const clarte = creer("", {
      position: "absolute", top: "0", bottom: "0", width: "75%", [cote]: "0", pointerEvents: "none",
      background: `radial-gradient(ellipse at ${cote}, rgba(${couleur}, .9) 0%, rgba(${couleur}, 0) 70%)`,
    });
    ecran.append(clarte);
    clarte.animate([{ opacity: 0 }, { opacity: 1, offset: .4 }, { opacity: .65 }],
      { delay: 3600, duration: 3000, easing: "ease-in-out", fill: "both" });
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
      { opacity: 0, transform: "translate3d(0, 0, 0) rotate(-10deg)" },
      { opacity: .75, transform: `translate3d(${derive}px, 32vh, 0) rotate(55deg)`, offset: .3 },
      { opacity: .75, transform: `translate3d(${derive * .3}px, 68vh, 0) rotate(0deg)`, offset: .65 },
      { opacity: 0, transform: `translate3d(${derive}px, 112vh, 0) rotate(100deg)` },
    ], { delay, duration, easing: "ease-in-out", fill: "both" });
  }

  const phrase = creer("intro-phrase", {}, "p");
  for (const groupes of LIGNES) {
    const ligne = creer("", { display: "block" }, "span");
    for (const [texte, depart, valeur] of groupes) {
      const groupe = creer("", { display: "inline-block" }, "span");
      groupe.textContent = texte;
      ligne.append(groupe, " ");
      groupe.animate([
        { opacity: 0, filter: calme ? "none" : "blur(5px)", transform: calme ? "none" : "translateY(8px)" },
        { opacity: 1, filter: "none", transform: "none" },
      ], { delay: depart, duration: 1200, easing: "cubic-bezier(.22, .61, .36, 1)", fill: "both" });
      // Mise en valeur : une lueur douce, même police et même couleur
      if (valeur) {
        groupe.animate([
          { textShadow: "0 0 0 rgba(255, 255, 255, 0)" },
          { textShadow: "0 0 10px #fff, 0 0 22px rgba(244, 160, 184, .9)" },
        ], { delay: depart + 500, duration: 1400, easing: "ease-out", fill: "both" });
      }
      // Le cœur, arrivé en dernier, bat une seule fois
      if (texte === "❤️" && !calme) {
        groupe.animate([{ scale: "1" }, { scale: "1.35" }, { scale: "1" }],
          { delay: depart + 800, duration: 800, easing: "ease-in-out" });
      }
    }
    phrase.append(ligne);
  }

  const voile = creer("intro-voile", { animationDelay: "7.7s" });
  const horloge = creer("intro-horloge", { animationDuration: DUREE + "ms" });
  ecran.append(phrase, voile, horloge);

  const fini = new Promise((resoudre) => horloge.addEventListener("animationend", () => resoudre(), { once: true }));
  parent.append(ecran);
  return { fini, retirer: () => ecran.remove() };
}
