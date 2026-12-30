// OnlyUs V0.9 : interface des actions sur un message (feuille du bas, confirmation, liste des épingles, appui long).
// Aucun état de discussion ici : chat.js décide quelles actions existent et ce qu'elles font.
import { el } from "../outils/ui.js";
import { couche } from "../outils/navigation.js";

const SVG = "http://www.w3.org/2000/svg";
const ICONES = {
  telecharger: "M5 20h14v-2H5zM19 9h-4V3H9v6H5l7 7z",
  etoile: "M12 17.3 6.2 21l1.6-6.7L2.6 9.8l6.9-.6L12 3l2.5 6.2 6.9.6-5.2 4.5 1.6 6.7z",
  retour: "M15.4 5.6 14 4.2 6.2 12 14 19.8l1.4-1.4L9 12z",
  plus: "M12 8a2 2 0 1 0 0-4 2 2 0 0 0 0 4zm0 2a2 2 0 1 0 0 4 2 2 0 0 0 0-4zm0 6a2 2 0 1 0 0 4 2 2 0 0 0 0-4z",
  repondre: "M10 9V5l-7 7 7 7v-4.1c5 0 8.5 1.6 11 5.1-1-5-4-10-11-11z",
  copier: "M16 1H4a2 2 0 0 0-2 2v14h2V3h12zm3 4H8a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2zm0 16H8V7h11z",
  epingler: "M16 9V4h1c.55 0 1-.45 1-1s-.45-1-1-1H7c-.55 0-1 .45-1 1s.45 1 1 1h1v5c0 1.66-1.34 3-3 3v2h5.97v7l1 1 1-1v-7H19v-2c-1.66 0-3-1.34-3-3z",
  desepingler: "M14 4v5c0 1.12.37 2.16 1 3H9c.65-.86 1-1.9 1-3V4zm3-2H7c-.55 0-1 .45-1 1s.45 1 1 1h1v5c0 1.66-1.34 3-3 3v2h5.97v7l1 1 1-1v-7H19v-2c-1.66 0-3-1.34-3-3V4h1c.55 0 1-.45 1-1s-.45-1-1-1z",
  masquer: "M12 7c2.76 0 5 2.24 5 5 0 .65-.13 1.26-.36 1.83l2.92 2.92c1.51-1.26 2.7-2.89 3.43-4.75-1.73-4.39-6-7.5-11-7.5-1.4 0-2.74.25-3.98.7l2.16 2.16C10.74 7.13 11.35 7 12 7zM2 4.27l2.28 2.28.46.46C3.08 8.3 1.78 10.02 1 12c1.73 4.39 6 7.5 11 7.5 1.55 0 3.03-.3 4.38-.84l.42.42L19.73 22 21 20.73 3.27 3 2 4.27zM7.53 9.8l1.55 1.55c-.05.21-.08.43-.08.65 0 1.66 1.34 3 3 3 .22 0 .44-.03.65-.08l1.55 1.55c-.67.33-1.41.53-2.2.53-2.76 0-5-2.24-5-5 0-.79.2-1.53.53-2.2z",
  renvoyer: "M14 9V5l7 7-7 7v-4.1c-5 0-8.5 1.6-11 5.1 1-5 4-10 11-11z",
  partager: "M18 16.08c-.76 0-1.44.3-1.96.77L8.91 12.7c.05-.23.09-.46.09-.7s-.04-.47-.09-.7l7.05-4.11c.54.5 1.25.81 2.04.81 1.66 0 3-1.34 3-3s-1.34-3-3-3-3 1.34-3 3c0 .24.04.47.09.7L8.04 9.81C7.5 9.31 6.79 9 6 9c-1.66 0-3 1.34-3 3s1.34 3 3 3c.79 0 1.5-.31 2.04-.81l7.12 4.16c-.05.21-.08.43-.08.65 0 1.61 1.31 2.92 2.92 2.92s2.92-1.31 2.92-2.92-1.31-2.92-2.92-2.92z",
  supprimer: "M6 19c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2V7H6zM19 4h-3.5l-1-1h-5l-1 1H5v2h14z",
};
// Icônes « au trait », comme les boutons Photos / Stickers de l'accueil de la discussion.
const TRAITS = {
  musique: "M9 18V5l11-2v13M9 18a3 3 0 1 1-6 0 3 3 0 0 1 6 0zM20 16a3 3 0 1 1-6 0 3 3 0 0 1 6 0z",
  fichier: "M14 3H6v18h12V7zM14 3v4h4",
  photo: "M7 3h10a4 4 0 0 1 4 4v10a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4V7a4 4 0 0 1 4-4zM8.5 6.9a1.6 1.6 0 1 1 0 3.2 1.6 1.6 0 0 1 0-3.2zM21 15l-5-5L5 21",
  sticker: "M14 3H7a4 4 0 0 0-4 4v10a4 4 0 0 0 4 4h7l7-7V7a4 4 0 0 0-4-4zM14 21v-3a4 4 0 0 1 4-4h3M8 10h.01M15 10h.01M8.5 14c1 1.2 2.2 1.7 3.5 1.6",
};
export function icone(nom, taille = 20) {
  const svg = document.createElementNS(SVG, "svg");
  svg.setAttribute("viewBox", "0 0 24 24"); svg.setAttribute("width", taille); svg.setAttribute("height", taille);
  svg.setAttribute("aria-hidden", "true"); svg.setAttribute("class", "ico");
  const p = document.createElementNS(SVG, "path"); p.setAttribute("d", TRAITS[nom] || ICONES[nom] || "");
  if (TRAITS[nom]) for (const [k, v] of Object.entries({ fill: "none", stroke: "currentColor", "stroke-width": "2", "stroke-linecap": "round", "stroke-linejoin": "round" })) p.setAttribute(k, v);
  svg.append(p);
  return svg;
}

let ouverte = null;   // une seule feuille à la fois

export function feuilleOuverte() { return Boolean(ouverte); }
export function fermerFeuille() { if (ouverte) ouverte.fermer(); }

// Feuille du bas générique. `contenu` : éléments ; `onFermer` appelé à toute fermeture ; `titre` : libellé accessible.
function feuille({ titre, contenu, onFermer }) {
  fermerFeuille();
  const precedent = document.activeElement;
  const fond = el("div", { class: "feuille-fond" });
  const panneau = el("div", { class: "feuille", role: "dialog", "aria-modal": "true", "aria-label": titre, tabindex: "-1" }, ...contenu);
  fond.append(panneau);
  let fermee = false;
  const fermer = () => {
    if (fermee) return; fermee = true;
    document.removeEventListener("keydown", touche, true);
    fond.remove();
    ouverte = null;
    try { if (precedent && precedent.isConnected && precedent !== document.body) precedent.focus({ preventScroll: true }); } catch { /* ignoré */ }
    if (onFermer) onFermer();
  };
  const touche = (e) => {
    if (e.key === "Escape") { e.stopPropagation(); fermer(); }
    else if (e.key === "Tab") {   // le focus reste dans la feuille
      const f = [...panneau.querySelectorAll("button:not([disabled])")];
      if (!f.length) return;
      const i = f.indexOf(document.activeElement);
      if (e.shiftKey && i <= 0) { e.preventDefault(); f[f.length - 1].focus(); }
      else if (!e.shiftKey && (i === f.length - 1)) { e.preventDefault(); f[0].focus(); }
    }
  };
  fond.addEventListener("click", (e) => { if (e.target === fond) fermer(); });   // toucher en dehors = fermer sans rien faire
  document.addEventListener("keydown", touche, true);
  document.body.append(fond);
  ouverte = { fermer };
  couche(fermer, () => !fermee);   // Retour du téléphone
  requestAnimationFrame(() => { fond.classList.add("visible"); const b = panneau.querySelector("button"); (b || panneau).focus({ preventScroll: true }); });
  return { fermer, panneau };
}

// Menu d'actions. message : { texte, moi, supprime } ; actions : [{ id, libelle, icone, danger, onclick }]
export function ouvrirMenu({ message, actions, onFermer }) {
  const apercu = el("div", { class: `feuille-apercu ${message.moi ? "moi" : "autre"}` },
    el("p", { text: message.supprime ? "Message supprimé" : message.texte }));
  const liste = actions.map((a) => {
    const b = el("button", { type: "button", class: `feuille-action${a.danger ? " danger" : ""}`, "data-action": a.id },
      icone(a.icone), el("span", { text: a.libelle }));
    b.addEventListener("click", () => { f.fermer(); a.onclick(); });
    return b;
  });
  const annuler = el("button", { type: "button", class: "feuille-annuler", text: "Annuler" });
  const f = feuille({ titre: "Actions du message", contenu: [apercu, el("div", { class: "feuille-actions" }, ...liste), annuler], onFermer });
  annuler.addEventListener("click", () => f.fermer());
  return f;
}

// Confirmation : renvoie une promesse (true = confirmé). Fermer ou annuler = false, sans rien faire.
export function confirmer({ titre, texte, bouton, danger = true }) {
  return new Promise((ok) => {
    let reponse = false;
    const oui = el("button", { type: "button", class: `feuille-confirmer${danger ? " danger" : ""}`, text: bouton });
    const non = el("button", { type: "button", class: "feuille-annuler", text: "Annuler" });
    const f = feuille({
      titre,
      contenu: [el("h3", { text: titre }), el("p", { class: "feuille-texte", text: texte }), oui, non],
      onFermer: () => ok(reponse),
    });
    oui.addEventListener("click", () => { reponse = true; f.fermer(); });
    non.addEventListener("click", () => f.fermer());
  });
}

// Choix entre plusieurs actions : renvoie l'id choisi, ou null (Annuler / fermeture).
export function choisir({ titre, texte, choix }) {
  return new Promise((ok) => {
    let reponse = null;
    const boutons = choix.map((c) => el("button", { type: "button", class: "feuille-confirmer danger", "data-choix": c.id, text: c.libelle,
      onclick: () => { reponse = c.id; f.fermer(); } }));
    const non = el("button", { type: "button", class: "feuille-annuler", text: "Annuler", onclick: () => f.fermer() });
    const f = feuille({ titre, contenu: [el("h3", { text: titre }), el("p", { class: "feuille-texte", text: texte }), ...boutons, non],
      onFermer: () => ok(reponse) });
  });
}

// Liste des messages épinglés. elements : [{ id, auteur, texte, heure, attente }] ; onChoisir(id) ; onDesepingler(id)
export function ouvrirEpingles({ elements, onChoisir, onDesepingler }) {
  const lignes = elements.map((e) => {
    const ouvrir = el("button", { type: "button", class: "epingle-ligne", "data-id": e.id },
      el("span", { class: "epingle-corps" },
        el("span", { class: "epingle-qui", text: `${e.auteur} · ${e.heure}${e.attente ? " · en attente de synchronisation" : ""}` }),
        e.ligne ? el("span", { class: "epingle-texte ligne" }, e.ligne) : el("span", { class: "epingle-texte", text: e.texte })),
      e.mini || null);
    ouvrir.addEventListener("click", () => { f.fermer(); onChoisir(e.id); });
    const retirer = el("button", { type: "button", class: "epingle-retirer", "aria-label": "Désépingler ce message", title: "Désépingler" }, icone("desepingler", 18));
    retirer.addEventListener("click", () => { f.fermer(); onDesepingler(e.id); });
    return el("div", { class: "epingle-item" }, ouvrir, retirer);
  });
  const fermer = el("button", { type: "button", class: "feuille-annuler", text: "Fermer" });
  const f = feuille({
    titre: "Messages épinglés",
    contenu: [el("h3", { text: `Messages épinglés (${elements.length})` }),
      el("div", { class: "epingle-liste" }, ...(lignes.length ? lignes : [el("p", { class: "feuille-texte", text: "Aucun message épinglé." })])), fermer],
  });
  fermer.addEventListener("click", () => f.fermer());
  return f;
}

// Appui long sur un message, sans gêner le défilement : on annule si le doigt bouge, si la liste défile ou si le doigt se lève.
// Souris / clavier : menu contextuel (clic droit, touche « menu »). `ouvrir(li)` reçoit l'élément du message.
export function activerAppuiLong(zone, ouvrir, { delai = 480, tolerance = 10 } = {}) {
  let minuteur = null, depart = null, ouvertParAppui = false;
  const annuler = () => { if (minuteur) { clearTimeout(minuteur); minuteur = null; } depart = null; };
  const cible = (e) => (e.target instanceof Element ? e.target.closest("li.msg") : null);

  zone.addEventListener("pointerdown", (e) => {
    if (e.pointerType === "mouse" || e.button > 0) return;
    const li = cible(e); if (!li || e.target.closest("a, button")) return;
    depart = { x: e.clientX, y: e.clientY };
    annuler(); depart = { x: e.clientX, y: e.clientY };
    minuteur = setTimeout(() => {
      minuteur = null; ouvertParAppui = true; setTimeout(() => { ouvertParAppui = false; }, 900);
      if (navigator.vibrate) { try { navigator.vibrate(12); } catch { /* ignoré */ } }
      ouvrir(li);
    }, delai);
  }, { passive: true });
  zone.addEventListener("pointermove", (e) => {
    if (depart && Math.hypot(e.clientX - depart.x, e.clientY - depart.y) > tolerance) annuler();
  }, { passive: true });
  for (const n of ["pointerup", "pointercancel", "pointerleave"]) zone.addEventListener(n, annuler, { passive: true });
  zone.addEventListener("scroll", annuler, { passive: true });
  // Android déclenche aussi « contextmenu » après un appui long : on évite la double ouverture et le menu du navigateur.
  zone.addEventListener("contextmenu", (e) => {
    const li = cible(e); if (!li) return;
    e.preventDefault();
    if (ouvertParAppui) { ouvertParAppui = false; return; }
    if (!feuilleOuverte()) ouvrir(li);
  });
}
