// Service worker, bouton d'installation, bandeau hors ligne.
import { $, signalerReseau } from "./ui.js";
import { verifier, controler, disponible, onChange } from "./maj.js";

export function initPWA() {
  if ("serviceWorker" in navigator) {
    // V0.18 : « nouvelle version prête » se déduit à chaque ouverture / retour au premier plan (voir maj.js) et reste affiché
    // jusqu'à la mise à jour, dans son propre écran (Profil > Mise à jour). Jamais de rechargement automatique.
    navigator.serviceWorker.addEventListener("controllerchange", controler);
    window.addEventListener("load", () => navigator.serviceWorker.register("sw.js").then(() => verifier()).catch(() => {}));
    document.addEventListener("visibilitychange", () => { if (!document.hidden) verifier(); });
    window.addEventListener("online", verifier);
  }
  onChange(() => ($("#bandeau-maj").hidden = !disponible()));

  let invite;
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
