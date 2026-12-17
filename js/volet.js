// Volet qui monte du bas jusqu'au milieu, s'agrandit en glissant vers le haut, et se ferme.
import { el } from "./ui.js";
import { couche } from "./navigation.js";

let fermerCourant = null;
export const fermerVolet = () => fermerCourant?.();

export function ouvrirVolet(titre) {
  fermerVolet();
  const corps = el("div", { class: "volet-corps" });
  const croix = el("button", { type: "button", class: "volet-fermer", "aria-label": "Fermer", text: "✕" });
  const tete = el("div", { class: "volet-tete" }, el("i", { "aria-hidden": "true" }), el("h3", { text: titre }), croix);
  const feuille = el("div", { class: "volet-feuille", role: "dialog", "aria-modal": "true", "aria-label": titre }, tete, corps);
  const voile = el("div", { class: "volet" }, feuille);

  const fermer = () => {
    if (fermerCourant !== fermer) return;
    fermerCourant = null;
    window.removeEventListener("hashchange", fermer);
    document.removeEventListener("keydown", echap);
    voile.classList.remove("visible");
    feuille.style.height = "";
    feuille.style.transform = "translateY(100%)";
    setTimeout(() => voile.remove(), 260);
  };
  const echap = (e) => { if (e.key === "Escape") fermer(); };
  const agrandir = (oui) => feuille.classList.toggle("grand", oui);

  let depart = null, hauteur = 0, dy = 0, glisse = false, avale = false;
  feuille.addEventListener("pointerdown", (e) => {
    avale = false;
    // Agrandi : le contenu défile normalement, on ne glisse que par l'en-tête.
    if (feuille.classList.contains("grand") && !tete.contains(e.target)) return;
    depart = e.clientY; hauteur = feuille.offsetHeight; dy = 0; glisse = false;
  });
  feuille.addEventListener("pointermove", (e) => {
    if (depart === null) return;
    dy = e.clientY - depart;
    if (!glisse && Math.abs(dy) < 8) return;
    if (!glisse) { glisse = true; feuille.setPointerCapture(e.pointerId); feuille.classList.add("glisse"); }
    feuille.style.height = `${Math.min(innerHeight * 0.92, hauteur - dy)}px`;
  });
  const fin = () => {
    if (depart === null) return;
    depart = null;
    if (!glisse) return;
    avale = true;
    feuille.classList.remove("glisse");
    const h = feuille.offsetHeight;
    if (h < innerHeight * 0.35) return fermer();
    agrandir(dy < -40 ? true : dy > 40 ? false : feuille.classList.contains("grand"));
    feuille.style.height = "";
  };
  feuille.addEventListener("pointerup", fin);
  feuille.addEventListener("pointercancel", fin);
  feuille.addEventListener("click", (e) => { if (avale) { avale = false; e.stopPropagation(); e.preventDefault(); } }, true);
  feuille.addEventListener("wheel", (e) => { if (e.deltaY > 0) agrandir(true); else if (corps.scrollTop <= 0) agrandir(false); }, { passive: true });

  croix.addEventListener("click", fermer);
  voile.addEventListener("click", (e) => { if (e.target === voile) fermer(); });
  window.addEventListener("hashchange", fermer);
  document.addEventListener("keydown", echap);
  fermerCourant = fermer;
  couche(fermer, () => fermerCourant === fermer);   // V0.16 : Retour du téléphone
  document.body.append(voile);
  voile.offsetHeight;   // déclenche l'animation d'entrée
  voile.classList.add("visible");
  return { corps, fermer };
}
