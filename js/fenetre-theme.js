// V0.19.69 : ⋮ de la discussion > Thème. La discussion sert d'aperçu ; le contenu est CELUI de Profil > Thème de
// discussion (mêmes fonctions) : toute entrée ou tout écran ajouté là apparaît aussi ici.
import { el } from "./ui.js";
import { couche } from "./navigation.js";
import { creerMenuTheme, ECRANS } from "./theme-discussion.js";
import { ouvrirFonds } from "./fond-discussion.js";

let ouverte = null;

export function ouvrirFenetreTheme() {
  if (ouverte) return;
  document.activeElement?.blur();   // le clavier se ferme : on voit la discussion
  const titre = el("h3", {});
  const retour = el("button", { type: "button", class: "fenetre-btn", "aria-label": "Retour aux réglages", text: "‹", onclick: () => menu() });
  const croix = el("button", { type: "button", class: "fenetre-btn", "aria-label": "Fermer", text: "✕" });
  const corps = el("div", { class: "fenetre-corps" });
  const fond = el("div", { class: "fenetre-theme" },
    el("div", { class: "fenetre-panneau", role: "dialog", "aria-label": "Thème de discussion" },
      el("div", { class: "fenetre-tete" }, retour, titre, croix), corps));
  let nettoyer = null;   // libère les images de la galerie quand on la quitte
  const afficher = (texte, contenu, sous) => {
    nettoyer?.(); nettoyer = null;
    titre.textContent = texte; retour.style.visibility = sous ? "" : "hidden"; corps.replaceChildren(contenu); corps.scrollTop = 0;
    if (sous) couche(menu, () => !fermee && contenu.isConnected);   // Retour du téléphone : revient aux réglages
  };
  const galerie = () => ouvrirFonds(() => {}, (contenu, liberer) => { afficher("Fond", contenu, true); nettoyer = liberer; });
  const menu = () => afficher("Thème de discussion", creerMenuTheme({ fond: galerie }), false);

  corps.addEventListener("click", (e) => {
    const lien = e.target.closest("a.entree");
    if (!lien) return;
    const ecran = ECRANS[lien.getAttribute("href").split("/").pop()];
    if (!ecran) return;
    e.preventDefault();   // on reste dans la discussion
    afficher(lien.querySelector("strong").textContent, ecran(), true);
  });
  const recu = () => { if (corps.querySelector(".page-theme")) menu(); };   // réglage reçu de la moitié

  let fermee = false;
  const fermer = () => {
    if (fermee) return;
    fermee = true; ouverte = null;
    const d = document.querySelector(".chat-fil");
    if (d) d.style.paddingBottom = "";
    nettoyer?.();
    window.removeEventListener("hashchange", fermer);
    window.removeEventListener("onlyus:partage", recu);
    fond.classList.remove("visible");
    setTimeout(() => fond.remove(), 250);   // le temps de l'animation
  };
  croix.onclick = fermer;
  fond.addEventListener("click", (e) => { if (e.target === fond) fermer(); });
  window.addEventListener("hashchange", fermer);
  window.addEventListener("onlyus:partage", recu);

  // V0.19.72 : pendant un réglage, le message visible juste au-dessus de la fenêtre reste à sa place.
  let repere = null;
  const noter = () => {
    const fil = document.querySelector(".chat-fil"), haut = corps.parentElement.getBoundingClientRect().top;
    const li = [...(fil?.querySelectorAll("li.msg") || [])];
    const m = li.findLast((x) => x.getBoundingClientRect().bottom <= haut) || li.find((x) => x.getBoundingClientRect().bottom > fil.getBoundingClientRect().top);
    repere = m ? { fil, m, bas: m.getBoundingClientRect().bottom } : null;
  };
  const replacer = () => { if (repere?.m.isConnected) repere.fil.scrollTop += repere.m.getBoundingClientRect().bottom - repere.bas; };
  for (const type of ["input", "click"]) {
    corps.addEventListener(type, noter, true);   // avant le réglage
    corps.addEventListener(type, () => { replacer(); document.fonts?.ready.then(() => requestAnimationFrame(replacer)); });   // après
  }

  menu();
  document.body.append(fond);
  // Marge sous la discussion le temps du réglage : sans elle, les derniers messages ne pourraient pas rester en place.
  const discussion = document.querySelector(".chat-fil");
  if (discussion) discussion.style.paddingBottom = `${corps.parentElement.offsetHeight}px`;
  ouverte = fermer;
  couche(fermer, () => !fermee);   // le bouton Retour du téléphone ferme la fenêtre
  fond.offsetHeight;               // état de départ posé avant l'animation
  fond.classList.add("visible");
}
