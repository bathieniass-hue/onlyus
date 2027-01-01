// Écran d'envoi plein écran : les fichiers et musiques choisis, écoutables et retirables avant l'envoi.
import { el, toast, boutonRetour } from "../outils/ui.js";
import { couche } from "../outils/navigation.js";
import * as fichiers from "./fichiers.js";

const NOTE = '<svg class="vg-ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 18V5l11-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="17" cy="16" r="3"/></svg>';
let fermerEcran = null, numero = 0, ecouter = null;
export const definirEcoute = (f) => { ecouter = f; };   // fenêtre de lecture, fournie par les galeries

export function ecranEnvoi(choix, envoyer, verbe = "Envoyer") {
  fermerEcran?.();
  const liste = choix.filter((f) => {
    const non = fichiers.refus(f);
    if (non) toast(`${f.name} : ${non}`, "erreur");
    return !non;
  }).map((f) => ({ f, cle: `envoi:${++numero}` }));
  if (!liste.length) return;
  const titre = el("h3");
  const cadre = el("div", { class: "ev-cadre" });
  const bouton = el("button", { type: "button", class: "ev-envoyer" });
  const fermer = () => {
    if (!ecran.isConnected) return;
    fichiers.arreter(liste.map((x) => x.cle));
    window.removeEventListener("hashchange", fermer);
    ecran.remove();
    fermerEcran = null;
  };
  const ecran = el("div", { class: "ev-ecran", role: "dialog", "aria-modal": "true", "aria-label": `${verbe} des fichiers` },
    el("div", { class: "ev-tete" }, boutonRetour("Retour", () => fermer()), titre), el("div", { class: "ev-corps" }, cadre), bouton);

  function ligne(x) {
    const ext = fichiers.extensionDe(x.f.name), audio = ext in fichiers.AUDIO;
    const kase = el(audio ? "button" : "span", { class: "fi-case", ...(audio ? { type: "button", "aria-label": "Écouter" } : { text: ext.toUpperCase() }) });
    if (audio) kase.innerHTML = NOTE;
    const infos = el("span", { class: "fi-infos" }, el("strong", { text: x.f.name }), el("small", { text: fichiers.poids(x.f.size) }));
    const retirer = el("button", { type: "button", class: "ev-retirer", "aria-label": `Retirer ${x.f.name}`, text: "✕", onclick: () => {
      fichiers.arreter([x.cle]);
      liste.splice(liste.indexOf(x), 1);
      if (liste.length) dessiner(); else fermer();
    } });
    const rang = el("div", { class: "ev-ligne" }, kase, infos, retirer);
    if (audio) {
      rang.dataset.audio = x.cle;
      kase.onclick = () => ecouter?.({ chemin: x.cle, nom: x.f.name, fichier: x.f });
    }
    return rang;
  }
  function dessiner() {
    titre.textContent = `${liste.length} élément${liste.length > 1 ? "s" : ""}`;
    bouton.textContent = `${verbe} (${liste.length})`;
    cadre.replaceChildren(...liste.map(ligne));
    fichiers.rafraichirLecture();
  }
  bouton.onclick = async () => {
    const aEnvoyer = liste.map((x) => x.f);
    fermer();
    await envoyer(aEnvoyer);
  };
  fermerEcran = fermer;
  window.addEventListener("hashchange", fermer);
  couche(fermer, () => ecran.isConnected);
  document.body.append(ecran);
  dessiner();
}
