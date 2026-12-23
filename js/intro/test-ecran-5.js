// Page de test des écrans 1 à 5 (ne fait pas partie de l'application).
import { jouerEcran1 } from "./ecran-1.js";
import { jouerEcran2 } from "./ecran-2.js";
import { jouerEcran3 } from "./ecran-3.js";
import { jouerEcran4 } from "./ecran-4.js";
import { jouerEcran5 } from "./ecran-5.js";

const bouton = document.getElementById("rejouer");
let courant = null;

async function lancer() {
  bouton.hidden = true;
  courant?.retirer();
  courant = null;
  for (const jouer of [jouerEcran1, jouerEcran2, jouerEcran3, jouerEcran4, jouerEcran5]) {
    const suivant = jouer();
    courant?.retirer();
    courant = suivant;
    await courant.fini;
  }
  bouton.hidden = false;
}
bouton.addEventListener("click", lancer);
lancer();
