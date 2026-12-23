// OnlyUs : introduction, écran 1 « Une histoire commence ». Indépendant du reste de l'application.
// jouerEcran1(parent) affiche l'écran et renvoie { fini, retirer } : « fini » se résout après environ 7,5 s.
// L'écran reste en place (voile blanc) : la séquence le retire avec retirer(), une fois le suivant prêt.

const LIGNES = ["Dans ce vaste monde,", "certaines histoires méritent", "un endroit à part…"];
const DEPARTS = [1.2, 2.3, 3.6];   // secondes
// Pétales : position (%), taille (px), départ (s), durée (s)
const PETALES = [[14, 15, .8, 7.5], [78, 12, 1.9, 8], [56, 10, 3.4, 7], [30, 13, 4.3, 6.5], [88, 16, .2, 9]];
const NB_LUEURS = 16;

function creer(classe, styles = {}, tag = "div") {
  const n = document.createElement(tag);
  n.className = classe;
  Object.assign(n.style, styles);   // autorisé par la politique de sécurité (pas d'attribut style)
  return n;
}
const hasard = (min, max) => min + Math.random() * (max - min);

export function jouerEcran1(parent = document.body) {
  const ecran = creer("intro-ecran");
  ecran.append(creer("intro-fond"));

  for (let i = 0; i < NB_LUEURS; i++) {
    const taille = hasard(5, 12) + "px";
    ecran.append(creer("intro-lueur", {
      left: hasard(4, 94) + "%", top: hasard(8, 92) + "%", width: taille, height: taille,
      animationDuration: hasard(3.5, 6) + "s", animationDelay: hasard(-2, 3) + "s",
    }));
  }
  for (const [x, taille, depart, duree] of PETALES) {
    ecran.append(creer("intro-petale", {
      left: x + "%", width: taille + "px", height: taille * 1.15 + "px",
      animationDelay: depart + "s", animationDuration: duree + "s",
    }));
  }

  const phrase = creer("intro-phrase", {}, "p");
  LIGNES.forEach((texte, i) => {
    const ligne = creer("intro-ligne", { animationDelay: DEPARTS[i] + "s" }, "span");
    ligne.textContent = texte + " ";
    phrase.append(ligne);
  });

  const horloge = creer("intro-horloge");
  ecran.append(phrase, creer("intro-voile"), horloge);

  const fini = new Promise((resoudre) => horloge.addEventListener("animationend", () => resoudre(), { once: true }));
  parent.append(ecran);
  return { fini, retirer: () => ecran.remove() };
}
