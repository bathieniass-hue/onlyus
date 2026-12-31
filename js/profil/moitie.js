// Écran « Ma moitié » : photo (plein écran au toucher), surnom (visible par moi seulement) et sa modification.
import { sb } from "../outils/supabase.js";
import { state } from "../outils/state.js";
import { el, toast } from "../outils/ui.js";
import { couche } from "../outils/navigation.js";
import { creerAvatar, photo } from "./avatar.js";
import { naviguer } from "../outils/navigation.js";
import { enSourdine, finSourdine, regler } from "../outils/sourdine.js";
import { bulleMasquee, masquerBulle } from "../discussion/bulle-musique.js";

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

// Médias partagés : ouvre la fenêtre correspondante de la discussion.
function ouvrirMedias(nom) {
  const ouvrir = () => document.querySelector(`.chat-actions [data-nom="${nom}"]`)?.click();
  if (location.hash.startsWith("#/discussion")) return setTimeout(ouvrir, 50);
  addEventListener("hashchange", () => setTimeout(ouvrir, 50), { once: true });
  naviguer("#/discussion");
}
function reglagesMoitie(fermerEcran) {
  const medias = el("div", { class: "mo-medias" }, ...[["Photos", "Photos"], ["Épinglés", "Épinglés"], ["Fichier", "Fichiers"], ["Musique", "Musique"], ["Favoris", "Favoris"]]
    .map(([nom, texte]) => el("button", { type: "button", text: texte, onclick: () => { fermerEcran(); ouvrirMedias(nom); } })));

  const etat = el("small"), choix = el("div", { class: "mo-choix" });
  const dessiner = () => {
    const fin = finSourdine();
    etat.textContent = !enSourdine() ? "Désactivée" : fin >= Number.MAX_SAFE_INTEGER ? "Jusqu’à réactivation"
      : `Jusqu’à ${new Date(fin).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })}`;
    const bouton = (texte, fin2) => el("button", { type: "button", text: texte, onclick: async () => {
      try { await regler(fin2()); } catch { toast("Sourdine non enregistrée.", "erreur"); }
      dessiner();
    } });
    choix.replaceChildren(bouton("1 h", () => Date.now() + 3600000), bouton("8 h", () => Date.now() + 8 * 3600000),
      bouton("Toujours", () => Number.MAX_SAFE_INTEGER), ...(enSourdine() ? [bouton("Réactiver", () => 0)] : []));
  };
  dessiner();

  const bulle = el("input", { type: "checkbox", role: "switch", class: "interrupteur", checked: !bulleMasquee(), onchange: () => masquerBulle(!bulle.checked) });
  bulle.checked = !bulleMasquee();

  return el("div", { class: "mo-reglages" },
    el("section", { class: "mo-carte" }, el("h3", { text: "Médias partagés" }), medias),
    el("section", { class: "mo-carte" }, el("h3", { text: "Sourdine (ce téléphone)" }), etat, choix),
    el("label", { class: "mo-carte mo-ligne" }, el("span", { text: "Bulle musicale" }), bulle));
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
    zone,
    reglagesMoitie(() => fermer())]);
  dessiner();
}
