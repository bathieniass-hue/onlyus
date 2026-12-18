// Accueil personnalisé.
import { state } from "./state.js";
import { chargerProfils } from "./profiles.js";
import { dernierMessage, onChange } from "./chat.js";
import { el, dateCourte } from "./ui.js";
import { creerAvatar } from "./avatar.js";
import { duo } from "./mascottes.js";

let racine;

export function init(r) {
  racine = r;
  onChange(() => { if (!racine.hidden) rendre(); });
  rendre();
}

// V0.7 : affichage immédiat avec les données de l'appareil ; le serveur met à jour ensuite (sans rien bloquer).
export function show() {
  rendre();
  chargerProfils().then(rendre).catch(() => { /* on affiche ce qu'on a */ });
}

function salutation() {
  const h = new Date().getHours();
  return h >= 5 && h < 18 ? "Bonjour," : "Bonsoir,";
}

function rendre() {
  if (!racine || !state.me) return;
  const p = state.partner;
  const dernier = dernierMessage();

  const carteMoitie = el("article", { class: "carte" },
    el("p", { class: "etiquette", text: "Votre moitié" }),
    p
      ? el("div", { class: "ligne" },
          creerAvatar(p),
          el("div", {}, el("strong", { text: p.display_name }),
            el("span", { class: "discret", text: p.status_text || "Pas de statut pour le moment" })))
      : el("p", { class: "discret", text: "Le second compte n'a pas encore été créé." }));

  let contenuDernier;
  if (!dernier) {
    contenuDernier = el("p", { class: "discret", text: "Aucun message pour l'instant." });
  } else {
    const moi = dernier.sender_id === state.me.id;
    const auteur = moi ? "Vous" : (p ? p.display_name : "…");
    contenuDernier = el("div", {},
      el("span", { class: "discret", text: `${auteur} · ${dateCourte(dernier.created_at)}` }),
      el("p", { class: "apercu", text: dernier.supprime ? "Message supprimé" : dernier.body }));
  }

  const carteMessage = el("article", { class: "carte" },
    el("p", { class: "etiquette", text: "Dernier message" }),
    contenuDernier,
    el("div", { class: "actions" },
      el("a", { class: "btn btn-principal", href: "#/discussion/conversation", text: "Ouvrir la discussion" })));

  racine.replaceChildren(
    el("div", { class: "page" },
      el("div", { class: "accueil-tete" }, duo({ salue: true }),
        el("p", { class: "salut", text: salutation() }),
        el("h2", { class: "grand", text: state.me.display_name })),
      carteMoitie, carteMessage));
}
