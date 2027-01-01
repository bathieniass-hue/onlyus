// Volet qui monte du bas jusqu'au milieu, s'agrandit en glissant vers le haut, et se ferme.
// le volet garde toujours la même hauteur (92 % de l'écran) et ne fait que se DÉPLACER (transform) :
// plus de recalcul de la mise en page à chaque mouvement du doigt, le glissement reste fluide.
import { el, boutonRetour, couleurBarre } from "../outils/ui.js";
import { couche } from "../outils/navigation.js";

let fermerCourant = null;
export const fermerVolet = () => fermerCourant?.();

export function ouvrirVolet(titre, { plein = false } = {}) {
  fermerVolet();
  const corps = el("div", { class: "volet-corps" });
  const croix = el("button", { type: "button", class: "volet-fermer", "aria-label": "Fermer", text: "✕" });
  const tete = el("div", { class: "volet-tete" }, el("i", { "aria-hidden": "true" }), el("h3", { text: titre }), croix);
  const feuille = el("div", { class: "volet-feuille", role: "dialog", "aria-modal": "true", "aria-label": titre }, tete, corps);
  const voile = el("div", { class: "volet" }, feuille);
  if (plein) {
    feuille.classList.add("plein");
    tete.prepend(boutonRetour("Retour", () => (feuille.retour || fermer)(), "volet-retour"));
  }

  let couleurAvant = null;
  const haut = () => feuille.offsetHeight;                                   // hauteur du volet
  const yDemi = () => Math.max(0, haut() - Math.round(innerHeight * 0.5));   // position « à moitié » (le haut du volet à mi-écran)
  const aller = (y) => { feuille.style.transform = `translateY(${y}px)`; };
  const agrandir = (oui) => {
    feuille.classList.toggle("grand", oui); aller(oui ? 0 : yDemi());
    if (!plein) return;   // en plein écran, la barre du téléphone devient blanche elle aussi
    couleurAvant ??= document.querySelector('meta[name="theme-color"]')?.content;
    couleurBarre(oui ? getComputedStyle(feuille).backgroundColor : couleurAvant);
  };
  const estGrand = () => feuille.classList.contains("grand");
  // Agrandit le volet, puis seulement ensuite ouvre la fenêtre demandée.
  feuille.agrandirPuis = (faire) => { if (estGrand()) return faire(); agrandir(true); setTimeout(() => { if (fermerCourant === fermer) faire(); }, 270); };

  // Sous-écran : ouvert en grand, et un glissement vers le bas ne le ferme pas.
  let fixe = false;
  feuille.fixer = (oui) => { fixe = oui; if (oui && !estGrand()) agrandir(true); };

  const fermer = () => {
    if (fermerCourant !== fermer) return;
    fermerCourant = null;
    window.removeEventListener("hashchange", fermer);
    document.removeEventListener("keydown", echap);
    if (couleurAvant) couleurBarre(couleurAvant);
    voile.classList.remove("visible");
    feuille.classList.remove("glisse");
    feuille.style.transform = "translateY(100%)";
    setTimeout(() => voile.remove(), 260);
  };
  const echap = (e) => { if (e.key === "Escape") fermer(); };

  // Glissement depuis n'importe où quand le volet est à moitié ; depuis l'en-tête seulement quand il est agrandi (le contenu défile alors).
  let depart = null, departX = 0, y0 = 0, y = 0, glisse = false, avale = false;
  feuille.addEventListener("pointerdown", (e) => {
    avale = false;
    if (fixe) return;
    if (estGrand() && !tete.contains(e.target)) return;
    depart = e.clientY; departX = e.clientX; y0 = estGrand() ? 0 : yDemi(); y = y0; glisse = false;
  });
  feuille.addEventListener("pointermove", (e) => {
    if (depart === null) return;
    const dy = e.clientY - depart;
    if (!glisse && Math.abs(dy) < 8) return;
    if (!glisse && Math.abs(e.clientX - departX) > Math.abs(dy)) { depart = null; return; }   // geste de côté : défilement des blocs
    if (!glisse) { glisse = true; feuille.setPointerCapture(e.pointerId); feuille.classList.add("glisse"); }
    y = Math.min(haut(), Math.max(0, y0 + dy));
    aller(y);
  });
  const fin = () => {
    if (depart === null) return;
    depart = null;
    if (!glisse) return;
    avale = true;
    feuille.classList.remove("glisse");
    const dy = y - y0;
    if (haut() - y < innerHeight * 0.35 || (plein && y0 === 0 && dy > 60)) return fermer();   // en haut : vers le bas = fermer
    agrandir(dy < -40 ? true : dy > 40 ? false : estGrand());
  };
  feuille.addEventListener("pointerup", fin);
  feuille.addEventListener("pointercancel", fin);
  feuille.addEventListener("click", (e) => { if (avale) { avale = false; e.stopPropagation(); e.preventDefault(); } }, true);
  feuille.addEventListener("wheel", (e) => { if (fixe) return; if (e.deltaY > 0) agrandir(true); else if (corps.scrollTop <= 0) agrandir(false); }, { passive: true });

  // Agrandi et tout en haut du contenu : tirer vers le bas suit le doigt puis ferme le volet ; sinon le contenu défile normalement.
  let t0 = null, tx = 0, tdy = 0;
  corps.addEventListener("touchstart", (e) => { t0 = (!fixe || feuille.retour) && estGrand() && corps.scrollTop <= 0 ? e.touches[0].clientY : null; tx = e.touches[0].clientX; tdy = 0; }, { passive: true });
  corps.addEventListener("touchmove", (e) => {
    if (t0 === null) return;
    tdy = e.touches[0].clientY - t0;
    if (!feuille.classList.contains("glisse") && Math.abs(e.touches[0].clientX - tx) > Math.abs(tdy)) { t0 = null; return; }   // geste de côté
    if (tdy <= 0 || corps.scrollTop > 0) { if (tdy <= 0) t0 = null; return; }
    if (e.cancelable) e.preventDefault();
    feuille.classList.add("glisse");
    aller(Math.min(haut(), tdy));
  }, { passive: false });
  const finTouch = () => {
    if (t0 === null) return;
    t0 = null; feuille.classList.remove("glisse");
    if (tdy <= (plein ? 70 : 100)) aller(0);
    else if (fixe) { aller(0); feuille.retour(); }   // sous-écran : retour à la page
    else fermer();
    tdy = 0;
  };
  corps.addEventListener("touchend", finTouch);
  corps.addEventListener("touchcancel", finTouch);

  croix.addEventListener("click", fermer);
  voile.addEventListener("click", (e) => { if (e.target === voile) fermer(); });
  window.addEventListener("hashchange", fermer);
  document.addEventListener("keydown", echap);
  fermerCourant = fermer;
  couche(fermer, () => fermerCourant === fermer);   // Retour du téléphone
  document.body.append(voile);
  voile.offsetHeight;   // déclenche l'animation d'entrée
  voile.classList.add("visible");
  aller(yDemi());
  return { corps, fermer, tete };
}
