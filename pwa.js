// Service worker, bouton d'installation, bandeau hors ligne.
import { $ } from "./ui.js";

export function initPWA() {
  if ("serviceWorker" in navigator) {
    window.addEventListener("load", () => navigator.serviceWorker.register("sw.js").catch(() => {}));
  }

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
