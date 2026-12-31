// Petite fenêtre au-dessus d’un écran : fond assombri, fermeture au toucher, au glissement ou par Retour.
import { el } from "../outils/ui.js";
import { couche } from "../outils/navigation.js";

export const volet_vide = (texte) => el("p", { class: "volet-vide", text: texte });
export const svg = (trace) => `<svg class="vg-ico" viewBox="0 0 24 24" aria-hidden="true">${trace}</svg>`;

// Fond un peu sombre + panneau : toucher à côté ferme seulement (rien d'autre ne réagit).
export function surcouche(hote, classe, contenu, apres = () => {}) {
  const panneau = el("div", { class: classe }, ...contenu);
  const fond = el("div", { class: "vg-fond" }, panneau);
  let ouvert = true;
  const fermer = () => { if (!ouvert) return; ouvert = false; apres(); fond.classList.remove("ouvert"); setTimeout(() => fond.remove(), 220); };
  for (const n of ["pointerdown", "pointerup", "wheel"]) fond.addEventListener(n, (e) => e.stopPropagation());
  fond.addEventListener("click", (e) => { e.stopPropagation(); if (e.target === fond) fermer(); });
  if (classe === "vg-tri") {   // glisser vers le bas ferme la fenêtre
    let y0 = null, dy = 0;
    panneau.addEventListener("pointerdown", (e) => {
      const texte = e.target.closest(".vf-texte");
      y0 = (texte && texte.scrollTop > 0) || e.target.closest("input") ? null : e.clientY; dy = 0;
    });
    panneau.addEventListener("pointermove", (e) => {
      if (y0 === null) return;
      dy = Math.max(0, e.clientY - y0);
      if (dy < 8) return;
      panneau.setPointerCapture(e.pointerId);
      panneau.style.transition = "none"; panneau.style.transform = `translateY(${dy}px)`;
    });
    const lacher = () => {
      if (y0 === null) return;
      y0 = null; panneau.style.transition = panneau.style.transform = "";
      if (dy > 70) fermer();
    };
    panneau.addEventListener("pointerup", lacher);
    panneau.addEventListener("pointercancel", lacher);
  }
  hote.append(fond);
  fond.offsetHeight;
  fond.classList.add("ouvert");
  couche(fermer, () => ouvert && fond.isConnected);
  return fermer;
}
