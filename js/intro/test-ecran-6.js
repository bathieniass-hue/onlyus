// Page de test de l'écran 6, seul ou après les écrans 1 à 5 (ne fait pas partie de l'application).
import { jouerEcran1 } from "./ecran-1.js";
import { jouerEcran2 } from "./ecran-2.js";
import { jouerEcran3 } from "./ecran-3.js";
import { jouerEcran4 } from "./ecran-4.js";
import { jouerEcran5 } from "./ecran-5.js";
import { jouerEcran6 } from "./ecran-6.js";

const tout = document.getElementById("rejouer");
const seul = tout.cloneNode();
seul.id = "seul";
seul.textContent = "Écran 6 seul";
// Mêmes styles que #rejouer, placé au-dessus
seul.style.cssText = "position:fixed;left:50%;bottom:90px;transform:translateX(-50%);z-index:600;min-height:48px;padding:0 28px;border:0;border-radius:24px;background:#24466b;color:#fff;font:600 16px system-ui,sans-serif;white-space:nowrap";
tout.textContent = "Toute l’introduction";
tout.style.whiteSpace = "nowrap";
document.body.append(seul);
let courant = null;

async function lancer(ecrans) {
  tout.hidden = seul.hidden = true;
  seul.style.display = "none";
  courant?.retirer();
  courant = null;
  for (const jouer of ecrans) {
    const suivant = jouer();
    courant?.retirer();
    courant = suivant;
    await courant.fini;
  }
  tout.hidden = seul.hidden = false;
  seul.style.display = "";
}
seul.addEventListener("click", () => lancer([jouerEcran6]));
tout.addEventListener("click", () => lancer([jouerEcran1, jouerEcran2, jouerEcran3, jouerEcran4, jouerEcran5, jouerEcran6]));
tout.hidden = seul.hidden = false;
