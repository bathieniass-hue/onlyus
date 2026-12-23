// Page de test des écrans 1 puis 2 (ne fait pas partie de l'application).
import { jouerEcran1 } from "./ecran-1.js";
import { jouerEcran2 } from "./ecran-2.js";

const bouton = document.getElementById("rejouer");
let dernier = null;

async function lancer() {
  bouton.hidden = true;
  dernier?.retirer();
  const un = jouerEcran1();
  await un.fini;
  dernier = jouerEcran2();
  un.retirer();
  await dernier.fini;
  bouton.hidden = false;
}
bouton.addEventListener("click", lancer);
lancer();
