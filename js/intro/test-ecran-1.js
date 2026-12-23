// Page de test de l'écran 1 (ne fait pas partie de l'application).
import { jouerEcran1 } from "./ecran-1.js";

const bouton = document.getElementById("rejouer");
let courant = null;

async function lancer() {
  bouton.hidden = true;
  courant?.retirer();
  courant = jouerEcran1();
  await courant.fini;
  bouton.hidden = false;
}
bouton.addEventListener("click", lancer);
lancer();
