// Service worker, bouton d'installation, bandeau hors ligne.
import { $ } from "./ui.js";

export function initPWA() {
  if ("serviceWorker" in navigator) {
    // V0.7 : nouvelle version installée pendant que l'application est ouverte -> proposition d'actualiser (jamais de
    // rechargement automatique : un message en cours d'écriture ne doit pas être perdu).
    const dejaControle = Boolean(navigator.serviceWorker.controller);
    navigator.serviceWorker.addEventListener("controllerchange", () => { if (dejaControle) $("#bandeau-maj").hidden = false; });
    window.addEventListener("load", () => navigator.serviceWorker.register("sw.js").catch(() => {}));
  }
  $("#btn-maj").addEventListener("click", () => location.reload());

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

  const maj = () => ($("#bandeau-horsligne").hidden = navigator.onLine);
  window.addEventListener("online", maj);
  window.addEventListener("offline", maj);
  maj();
}
