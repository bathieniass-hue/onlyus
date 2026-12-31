// Page Musique (Accueil) : toutes les musiques partagées, ouvertes dans le lecteur.
import { el, heure, lireFavoris, basculerFavoris } from "../outils/ui.js";
import { CONVERSATION, naviguer } from "../outils/navigation.js";
import { state } from "../outils/state.js";
import * as local from "../outils/local-db.js";
import * as fichiers from "./fichiers.js";
import { msgs, masques } from "./chat-partage.js";
import { cheminDe } from "./chat-bulles.js";
import { ouvrirVolet } from "./volet.js";
import { ouvrirLecteur } from "./chat-galeries.js";
import { allerAuMessage } from "./chat-actions.js";

async function lireMusiques() {
  const tous = new Map((await local.lireMessages({ limite: 100000 }).catch(() => [])).map((m) => [m.id, m]));
  for (const m of msgs.values()) tous.set(m.id, m);
  return [...tous.values()]
    .filter((m) => !m.supprime && !masques.has(m.id) && (!m.statut || m.statut === "ok") && fichiers.documentDe(cheminDe(m))?.audio)
    .map((m) => ({ id: m.id, moi: m.sender_id === state.user.id, quand: m.created_at, chemin: cheminDe(m), nom: fichiers.documentDe(cheminDe(m)).nom }))
    .sort((a, b) => new Date(b.quand) - new Date(a.quand));
}
function icone(classe, libelle, trace, faire) {
  const b = el("button", { type: "button", class: classe, "aria-label": libelle, onclick: faire });
  b.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${trace}</svg>`;
  return b;
}
const COEUR = '<path d="M12 20S4 15 4 9.500A4.500 4.500 0 0 1 12 7a4.500 4.500 0 0 1 8 2.500C20 15 12 20 12 20z"/>';
const BULLE = '<path d="M4 5h16v11H9l-5 4z"/>';

export function ouvrirPageMusique() {
  const { corps, fermer } = ouvrirVolet("Musique", { plein: true });
  const zone = el("div", { class: "pm" });
  let tous = null, onglet = "tout";
  const jouer = (liste, chemin) => ouvrirLecteur(liste.map((x) => ({ chemin: x.chemin, nom: x.nom })), chemin);
  const voir = (id) => { addEventListener("hashchange", () => setTimeout(() => allerAuMessage(id)), { once: true }); naviguer(CONVERSATION); };
  const vide = (texte) => el("p", { class: "volet-vide", text: texte });

  function dessiner() {
    if (!tous) return;
    const favoris = lireFavoris();
    const liste = tous.filter((x) => onglet === "tout" || (onglet === "favoris" ? favoris.has(x.id) : x.moi === (onglet === "moi")));
    if (!liste.length) return zone.replaceChildren(vide(onglet === "favoris" ? "Aucune musique favorite." : "Aucune musique pour le moment."));
    const melange = () => {
      const l = [...liste];
      for (let i = l.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [l[i], l[j]] = [l[j], l[i]]; }
      jouer(l, l[0].chemin);
    };
    zone.replaceChildren(
      el("div", { class: "pm-actions" },
        el("button", { type: "button", class: "pm-principal", text: "▶ Tout écouter", onclick: () => jouer(liste, liste[0].chemin) }),
        el("button", { type: "button", text: "Aléatoire", onclick: melange })),
      ...liste.map((x) => {
        const coeur = icone(`pm-icone${favoris.has(x.id) ? " actif" : ""}`, favoris.has(x.id) ? "Retirer des favoris" : "Ajouter aux favoris", COEUR, () => { basculerFavoris([x.id]); dessiner(); });
        return el("div", { class: "pm-ligne" },
          el("button", { type: "button", class: "pm-titre", onclick: () => jouer(liste, x.chemin) },
            el("strong", { text: x.nom }),
            el("small", { text: `${x.moi ? "Vous" : state.partner?.display_name || "Ma moitié"} · ${new Date(x.quand).toLocaleDateString("fr-FR")} ${heure(x.quand)}` })),
          coeur, icone("pm-icone", "Ouvrir dans la discussion", BULLE, () => { fermer(); voir(x.id); }));
      }));
  }

  const boutons = [["tout", "Tout"], ["favoris", "Favoris"], ["recu", "Reçues"], ["moi", "Envoyées"]].map(([cle, nom], i) =>
    el("button", { type: "button", role: "tab", "aria-selected": String(!i), text: nom, onclick: (e) => {
      for (const x of boutons) x.setAttribute("aria-selected", String(x === e.currentTarget));
      onglet = cle; dessiner();
    } }));
  zone.append(vide("Chargement…"));
  corps.append(el("div", { class: "vg-onglets", role: "tablist" }, ...boutons), zone);
  lireMusiques().then((l) => { tous = l; dessiner(); }, () => zone.replaceChildren(vide("Musique indisponible.")));
}
