// Service worker, bouton d'installation, bandeau hors ligne.
import { $, signalerReseau } from "./ui.js";
import { verifier, controler, disponible, onChange } from "../profil/maj.js";

export function initPWA() {
  if ("serviceWorker" in navigator) {
    // « nouvelle version prête » se déduit à chaque ouverture / retour au premier plan (voir maj.js) et reste affiché
    // jusqu'à la mise à jour, dans son propre écran (Profil > Mise à jour). Jamais de rechargement automatique.
    navigator.serviceWorker.addEventListener("controllerchange", controler);
    window.addEventListener("load", () => navigator.serviceWorker.register("sw.js").then(() => verifier()).catch(() => {}));
    document.addEventListener("visibilitychange", () => { if (!document.hidden) verifier(); });
    window.addEventListener("online", verifier);
  }
  onChange(() => ($("#bandeau-maj").hidden = !disponible()));

  let invite;
  // Grand bouton sur l'écran de connexion, tant que l'application n'est pas installée
  const installee = matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
  const formulaire = $("#form-connexion");
  if (!installee && formulaire) {
    const aide = document.createElement("p");
    aide.hidden = true;
    const bouton = document.createElement("button");
    bouton.type = "button";
    bouton.className = "btn btn-principal";
    bouton.textContent = "Installer l’application";
    bouton.addEventListener("click", async () => {
      if (invite) {   // Android et ordinateur : fenêtre d'installation du navigateur
        invite.prompt();
        await invite.userChoice;
        invite = null;
        return;
      }
      // iPhone (et navigateurs sans fenêtre d'installation) : seule la personne peut le faire
      aide.textContent = /iPhone|iPad|iPod/.test(navigator.userAgent)
        ? "Sur iPhone : ouvrez ce lien dans Safari, touchez le bouton Partager, puis « Sur l’écran d’accueil »."
        : "Ouvrez le menu ⋮ du navigateur, puis « Installer l’application » ou « Ajouter à l’écran d’accueil ».";
      aide.hidden = false;
    });
    formulaire.before(bouton, aide);
    window.addEventListener("appinstalled", () => { bouton.hidden = true; aide.textContent = "Installée ✓ Ouvrez OnlyUs depuis l’écran d’accueil."; aide.hidden = false; });
  }
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    invite = e;
    $("#btn-installer").hidden = false;
  });
  $("#btn-installer").addEventListener("click", async () => {
    if (!invite) return;
    invite.prompt();
    await invite.userChoice;
    invite = null;
    $("#btn-installer").hidden = true;
  });
  window.addEventListener("appinstalled", () => ($("#btn-installer").hidden = true));

  window.addEventListener("online", () => signalerReseau(true));
  window.addEventListener("offline", () => signalerReseau(false));
  if (!navigator.onLine) signalerReseau(false);
}
