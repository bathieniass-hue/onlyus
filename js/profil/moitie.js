// Écran « Ma moitié » : photo (plein écran au toucher), surnom (visible par moi seulement) et sa modification.
import { sb } from "../outils/supabase.js";
import { state } from "../outils/state.js";
import { el, toast } from "../outils/ui.js";
import { couche } from "../outils/navigation.js";
import { creerAvatar, photo } from "./avatar.js";

const RETOUR = '<path d="m15 5-7 7 7 7"/>';
const CRAYON = '<path d="M4 20h4L19 9l-4-4L4 16zM13.500 6.500l4 4"/>';
const calme = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

function bouton(classe, libelle, trace, auClic) {
  const b = el("button", { type: "button", class: classe, "aria-label": libelle, onclick: auClic });
  b.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${trace}</svg>`;
  return b;
}
// Plein écran par-dessus l'application ; fermé par la flèche, le bouton Retour ou un changement d'écran.
function ecran(classe, contenu) {
  const n = el("div", { class: `mo-ecran ${classe}`, role: "dialog", "aria-modal": "true" }, ...contenu);
  let ouvert = true;
  const fermer = () => {
    if (!ouvert) return;
    ouvert = false;
    removeEventListener("hashchange", fermer);
    const a = n.animate(calme() ? [] : [{ transform: "none" }, { transform: "translateX(100%)" }], { duration: 220, easing: "ease-in", fill: "forwards" });
    a.finished.finally(() => n.remove());
  };
  document.body.append(n);
  if (!calme()) n.animate([{ transform: "translateX(100%)" }, { transform: "none" }], { duration: 240, easing: "ease-out" });
  addEventListener("hashchange", fermer);
  couche(fermer, () => ouvert && n.isConnected);
  return fermer;
}

async function agrandirPhoto(vignette) {
  const url = state.partner?.avatar_path && await photo(state.partner.avatar_path);
  if (!url || document.querySelector(".mo-plein")) return;
  const img = el("img", { src: url, alt: "Photo", draggable: "false" });
  let ouvert = true;
  const vers = () => {   // de la pastille ronde à la photo entière
    const a = vignette.getBoundingClientRect(), b = img.getBoundingClientRect();
    const k = a.width / Math.min(b.width, b.height);
    return [{ transform: `translate(${a.x + a.width / 2 - b.x - b.width / 2}px, ${a.y + a.height / 2 - b.y - b.height / 2}px) scale(${k})`, borderRadius: "50%" },
      { transform: "none", borderRadius: "0" }];
  };
  const fermer = () => {
    if (!ouvert) return;
    ouvert = false;
    removeEventListener("hashchange", fermer);
    const t = calme() ? 0 : 260;
    if (vignette.isConnected) img.animate(vers().reverse(), { duration: t, easing: "ease-in-out", fill: "forwards" });
    n.animate([{ opacity: 1 }, { opacity: 1, offset: .5 }, { opacity: 0 }], { duration: t, fill: "forwards" }).finished.finally(() => n.remove());
  };
  const n = el("div", { class: "mo-plein", role: "dialog", "aria-modal": "true" }, bouton("mo-btn", "Retour", RETOUR, () => fermer()), img);
  await img.decode().catch(() => {});
  document.body.append(n);
  if (!calme()) {
    img.animate(vers(), { duration: 280, easing: "cubic-bezier(.2,.8,.2,1)" });
    n.animate([{ backgroundColor: "transparent" }, { backgroundColor: "#000" }], { duration: 280 });
  }
  addEventListener("hashchange", fermer);
  couche(fermer, () => ouvert && n.isConnected);
}

function modifierNom(apres) {
  const compte = state.partner.nom_compte || state.partner.display_name;
  const champ = el("input", { type: "text", maxlength: "30", value: state.partner.display_name, placeholder: compte, "aria-label": "Surnom" });
  const valider = el("button", { type: "button", class: "mo-valider", text: "Enregistrer", onclick: async () => {
    const surnom = champ.value.trim();
    valider.disabled = true;
    const { data, error } = await sb.auth.updateUser({ data: { surnom } });
    valider.disabled = false;
    if (error) return toast("Nom non enregistré. Vérifiez la connexion.", "erreur");
    state.user = data.user;
    try { localStorage.setItem(`onlyus-surnom-${data.user.id}`, surnom); } catch { /* non mémorisé */ }
    state.partner = { ...state.partner, nom_compte: compte, display_name: surnom || compte };
    dispatchEvent(new CustomEvent("onlyus:surnom"));
    fermer(); apres();
  } });
  const fermer = ecran("mo-edition", [
    el("div", { class: "mo-haut" }, bouton("mo-btn", "Retour", RETOUR, () => fermer()), el("h2", { text: "Surnom" })),
    champ,
    el("p", { class: "discret", text: `Visible par vous seulement. Nom de son compte : ${compte}. Laissez vide pour le reprendre.` }),
    valider]);
  champ.focus();
}

export function ouvrirMoitie() {
  if (!state.partner || document.querySelector(".mo-ecran")) return;
  const zone = el("div", { class: "mo-corps" });
  const dessiner = () => {
    const avatar = el("button", { type: "button", class: "mo-photo", "aria-label": "Voir la photo", onclick: () => agrandirPhoto(avatar) }, creerAvatar(state.partner));
    zone.replaceChildren(avatar, el("button", { type: "button", class: "mo-nom", text: state.partner.display_name, onclick: () => modifierNom(dessiner) }));
  };
  const fermer = ecran("", [
    el("div", { class: "mo-haut" }, bouton("mo-btn", "Retour", RETOUR, () => fermer()), bouton("mo-btn", "Modifier le nom", CRAYON, () => modifierNom(dessiner))),
    zone]);
  dessiner();
}
