// OnlyUs : lecteur de l'introduction. Posé par-dessus l'application, sans la modifier.
import { jouerEcran1 } from "./ecran-1.js";
import { jouerEcran2 } from "./ecran-2.js";
import { jouerEcran3 } from "./ecran-3.js";
import { jouerEcran4 } from "./ecran-4.js";
import { jouerEcran5 } from "./ecran-5.js";
import { jouerEcran6 } from "./ecran-6.js";

// RÉGLAGE : "test" = à chaque ouverture ; "production" = première ouverture seulement ; "off" = désactivée.
// En production, ouvrir l'adresse avec ?intro=1 la rejoue.
const MODE = "test";
const CLE = "onlyus-intro-vue";
const ECRANS = [jouerEcran1, jouerEcran2, jouerEcran3, jouerEcran4, jouerEcran5, jouerEcran6];

function dejaVue() { try { return localStorage.getItem(CLE) === "1"; } catch { return false; } }
function memoriser() { try { localStorage.setItem(CLE, "1"); } catch { /* ignoré */ } }

function doitJouer() {
  // Jamais par-dessus un lien de connexion (mot de passe oublié) ni une ouverture directe sur la discussion (notification)
  if (/access_token|type=recovery|error_description|[?&]code=/.test(location.hash + location.search)) return false;
  if (location.hash.startsWith("#/discussion")) return false;
  if (MODE === "off") return false;
  return MODE === "test" || !dejaVue() || new URLSearchParams(location.search).has("intro");
}

async function lancer() {
  const dessous = [document.getElementById("contenu"), document.getElementById("nav")].filter(Boolean);
  dessous.forEach((n) => { n.inert = true; });

  const passer = document.createElement("button");
  passer.type = "button";
  passer.className = "intro-passer";
  passer.textContent = "Passer";
  const passe = new Promise((r) => passer.addEventListener("click", () => r(true), { once: true }));
  document.body.append(passer);

  let courant = null;
  try {
    for (const jouer of ECRANS) {
      const suivant = jouer();
      courant?.retirer();
      courant = suivant;
      passer.hidden = jouer === jouerEcran6;   // la lettre a son propre bouton « Entrer »
      if (await Promise.race([courant.fini, passe])) break;
    }
    memoriser();
    if (!location.hash || location.hash.startsWith("#/accueil")) location.hash = "#/discussion/conversation";
  } catch (e) {
    console.error("Introduction interrompue", e);   // l'application reste accessible
  } finally {
    courant?.retirer();
    passer.remove();
    dessous.forEach((n) => { n.inert = false; });
  }
}

if (doitJouer()) lancer();
