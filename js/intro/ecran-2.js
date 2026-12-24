// OnlyUs : introduction, écran 2 « La nôtre parmi toutes ». Indépendant du reste de l'application.
// jouerEcran2(parent) affiche l'écran et renvoie { fini, retirer } : « fini » se résout après environ 7,8 s.
// Réutilise les classes de css/intro.css ; les mouvements propres à cet écran passent par element.animate().

const LIGNES = [
  { texte: "Penser à toi suffit", depart: 700 },     // millisecondes
  { texte: "à illuminer mes pensées,", depart: 1900 },
  { texte: "même dans mes journées les plus compliquées 💗", depart: 3100 },
];
const ECART_MOTS = 190;
// Pétales : position (%), taille (px), départ (ms), durée (ms), dérive (px)
const PETALES = [[8, 13, 0, 8200, 70], [88, 11, 600, 8600, -60], [70, 9, 2200, 7600, -90], [22, 10, 3000, 7200, 80]];
const NB_LUEURS = 12;
const DUREE = 7800;

function creer(classe, styles = {}, tag = "div") {
  const n = document.createElement(tag);
  n.className = classe;
  Object.assign(n.style, styles);   // autorisé par la politique de sécurité (pas d'attribut style)
  return n;
}
const hasard = (min, max) => min + Math.random() * (max - min);

export function jouerEcran2(parent = document.body) {
  const calme = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const ecran = creer("intro-ecran");
  ecran.append(creer("intro-fond"));

  for (let i = 0; i < NB_LUEURS; i++) {
    const taille = hasard(4, 10) + "px";
    ecran.append(creer("intro-lueur", {
      left: hasard(6, 92) + "%", top: hasard(12, 88) + "%", width: taille, height: taille,
      animationDuration: hasard(4, 6.5) + "s", animationDelay: hasard(-2, 3) + "s",
    }));
  }

  // Les pétales glissent en se balançant, des bords vers le centre
  for (const [x, taille, delay, duration, derive] of PETALES) {
    const petale = creer("intro-petale", {
      left: x + "%", width: taille + "px", height: taille * 1.15 + "px", animationName: "none",
    });
    ecran.append(petale);
    petale.animate([
      { opacity: 0, transform: "translate3d(0, 0, 0) rotate(-20deg)" },
      { opacity: .75, transform: `translate3d(${derive}px, 30vh, 0) rotate(60deg)`, offset: .3 },
      { opacity: .75, transform: `translate3d(${derive * .4}px, 65vh, 0) rotate(20deg)`, offset: .65 },
      { opacity: 0, transform: `translate3d(${derive * 1.3}px, 112vh, 0) rotate(130deg)` },
    ], { delay, duration, easing: "ease-in-out", fill: "both" });
  }

  // La phrase se révèle mot à mot, du flou vers le net
  const phrase = creer("intro-phrase", {}, "p");
  for (const { texte, depart } of LIGNES) {
    const ligne = creer("", { display: "block" }, "span");
    texte.split(" ").forEach((mot, i) => {
      const span = creer("", { display: "inline-block" }, "span");
      span.textContent = mot;
      ligne.append(span, " ");
      span.animate([
        { opacity: 0, filter: calme ? "none" : "blur(6px)", transform: calme ? "none" : "translateY(6px)" },
        { opacity: 1, filter: "none", transform: "none" },
      ], { delay: depart + i * ECART_MOTS, duration: 1300, easing: "cubic-bezier(.22, .61, .36, 1)", fill: "both" });
    });
    phrase.append(ligne);
  }

  // Un seul pétale vient se poser sous la phrase : « une » histoire parmi toutes
  if (!calme) {
    const choisi = creer("intro-petale", {
      position: "relative", display: "block", top: "0", width: "18px", height: "21px",
      margin: "22px auto -43px", animationName: "none",
    });
    phrase.append(choisi);
    choisi.animate([
      { opacity: 0, transform: "translate3d(-70px, -38vh, 0) rotate(-160deg)" },
      { opacity: .9, transform: "translate3d(28px, -16vh, 0) rotate(-50deg)", offset: .55 },
      { opacity: 1, transform: "translate3d(0, 0, 0) rotate(20deg)" },
    ], { delay: 2400, duration: 3400, easing: "cubic-bezier(.3, .5, .3, 1)", fill: "both" });
  }

  const voile = creer("intro-voile", { animationDelay: "6.5s" });
  const horloge = creer("intro-horloge", { animationDuration: DUREE + "ms" });
  ecran.append(phrase, voile, horloge);

  const fini = new Promise((resoudre) => horloge.addEventListener("animationend", () => resoudre(), { once: true }));
  parent.append(ecran);
  return { fini, retirer: () => ecran.remove() };
}
