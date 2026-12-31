// Accueil personnalisé.
import { state } from "./state.js";
import { chargerProfils } from "../profil/profiles.js";
import { dernierMessage, onChange } from "../discussion/chat.js";
import { el, dateCourte, toast } from "./ui.js";
import { creerAvatar } from "../profil/avatar.js";
import { ouvrirPageMusique } from "../discussion/page-musique.js";
import { ouvrirSouvenirs } from "../discussion/souvenirs.js";
import { ouvrirMoitie } from "../profil/moitie.js";
import { apercuDe } from "../discussion/chat-bulles.js";
import { icone as iconeMessage } from "../discussion/message-menu.js";

let racine;

export function init(r) {
  racine = r;
  onChange(() => { if (!racine.hidden) rendre(); });
  addEventListener("onlyus:surnom", rendre);
  // À l'ouverture, l'écran de chargement recouvre encore l'Accueil : on anime quand l'application apparaît vraiment.
  new MutationObserver(([m]) => {
    if (m.oldValue !== "app" && document.body.dataset.ecran === "app" && !racine.hidden) lancerEntree();
  }).observe(document.body, { attributeFilter: ["data-ecran"], attributeOldValue: true });
  rendre();
}

// à l'arrivée sur l'Accueil, le haut (logo, photo, salutation) reste fixe ; le reste monte, un bloc après l'autre.
const BLOCS = ".ac > .ac-carte, .ac-raccourci, .ac-pied";
const DUREE = 260, ECART = 55;   // ms : durée d'un bloc, décalage entre deux blocs
let debut = 0;                   // instant de l'arrivée (0 : pas d'animation en cours)

function lancerEntree() {
  if (document.body.dataset.ecran !== "app" || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  debut = performance.now();
  animer();
}

// Si l'Accueil est redessiné pendant l'animation (profil ou message reçu), elle reprend au même point, sans clignoter.
function animer() {
  if (!debut) return;
  const ecoule = performance.now() - debut;
  const blocs = racine.querySelectorAll(BLOCS);
  if (ecoule >= DUREE + ECART * blocs.length) { debut = 0; return; }
  blocs.forEach((b, i) => {
    b.getAnimations().forEach((a) => a.cancel());
    const a = b.animate([{ opacity: 0, transform: "translateY(24px)" }, { opacity: 1, transform: "none" }],
      { duration: DUREE, delay: i * ECART, easing: "cubic-bezier(.2, .8, .3, 1)", fill: "backwards" });
    a.currentTime = ecoule;
  });
}

// affichage immédiat avec les données de l'appareil ; le serveur met à jour ensuite (sans rien bloquer).
export function show() {
  const arrivee = document.body.dataset.vue !== "accueil";   // on vient d'un autre écran (ou on ouvre l'application)
  rendre();
  if (arrivee) lancerEntree();
  chargerProfils().then(rendre).catch(() => { /* on affiche ce qu'on a */ });
}

function salutation() {
  const h = new Date().getHours();
  return h >= 5 && h < 18 ? "Bonjour," : "Bonsoir,";
}

// Icônes dessinées pour l'Accueil (SVG fixes, aucun contenu utilisateur).
const ICONES = {
  logo: '<path d="M20 34C9 27 3 21 3 13.5 3 8 7 4 12 4c3.500 0 6.500 2 8 5 1.500-3 4.500-5 8-5 5 0 9 4 9 9.500C37 21 31 27 20 34z"/>',
  coeur: '<path d="M12 20S3 14.500 3 8.500C3 5.500 5.200 3.500 7.800 3.500c1.900 0 3.400 1 4.200 2.600.8-1.600 2.300-2.600 4.200-2.600C18.800 3.500 21 5.500 21 8.500 21 14.500 12 20 12 20z"/>',
  reglage: '<circle cx="12" cy="12" r="3"/><path d="M10.300 3h3.400l.5 2.500 1.700 1 2.400-.8 1.700 2.900-1.900 1.700v2l1.900 1.700-1.700 2.900-2.400-.8-1.700 1-.5 2.500h-3.400l-.5-2.500-1.700-1-2.400.8L4 14l1.900-1.700v-2L4 8.600l1.700-2.900 2.400.8 1.7-1z"/>',
  duo: '<circle cx="9" cy="8" r="4"/><circle cx="17" cy="9" r="3"/><path d="M2 20a7 7 0 0 1 14 0zM17 20c0-2.500-.7-4.500-2-6 4-1.500 7 1.500 7 6z"/>',
  bulle: '<path d="M12 4c5 0 9 3.200 9 7.500S17 19 12 19c-1 0-2-.1-2.900-.4L4 21l1.300-4.300C3.900 15.300 3 13.500 3 11.500 3 7.200 7 4 12 4z"/><path d="M8 11.500h.01M12 11.500h.01M16 11.500h.01"/>',
  suite: '<path d="m9 5 7 7-7 7"/>',
  image: '<rect x="3" y="4" width="18" height="16" rx="3"/><circle cx="9" cy="9.500" r="1.600"/><path d="m4 18 5-5 4 4 3-3 4 4"/>',
  musique: '<path d="M9 18V5l11-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="17" cy="16" r="3"/>',
  calendrier: '<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M3 10h18M8 3v4M16 3v4M8 14h.01M12 14h.01M16 14h.01M8 17h.01M12 17h.01"/>',
};
function icone(nom, classe = "") {
  const s = el("span", { class: `ac-ico ico-${nom} ${classe}`, "aria-hidden": "true" });
  s.innerHTML = `<svg viewBox="${nom === "logo" ? "0 0 40 38" : "0 0 24 24"}">${ICONES[nom]}</svg>`;
  return s;
}

// Raccourcis : décor seulement pour l'instant.
const raccourci = (ico, nom, faire) => el("button", { type: "button", class: `ac-raccourci r-${ico}`,
  onclick: faire || (() => toast(`${nom} : bientôt disponible`, "info", 2000)) }, icone(ico), el("span", { text: nom }));

const titre = (ico, texte, fin) => el("div", { class: "ac-titre" }, icone(ico), el("h3", { text: texte }), fin);

function rendre() {
  if (!racine || !state.me) return;
  const p = state.partner;
  const dernier = dernierMessage();

  const carteMoitie = el("article", { class: "ac-carte" },
    titre("duo", "Votre moitié", icone("suite", "ac-fin")),
    p
      ? el("div", { class: "ligne" },
          creerAvatar(p),
          el("div", {}, el("strong", { text: p.display_name }),
            el("span", { class: "discret", text: p.status_text || "Pas de statut pour le moment" })))
      : el("p", { class: "discret", text: "Le second compte n'a pas encore été créé." }));

  if (p) { carteMoitie.onclick = ouvrirMoitie; carteMoitie.style.cursor = "pointer"; }

  let quand = null, texte = el("p", { class: "discret", text: "Aucun message pour l'instant." });
  if (dernier) {
    const auteur = dernier.sender_id === state.me.id ? "Vous" : (p ? p.display_name : "…");
    quand = el("span", { class: "ac-quand", text: `${auteur} · ${dateCourte(dernier.created_at)}` });
    const chemin = dernier.media?.path || dernier.media_path;
    const a = dernier.supprime ? { texte: "Message supprimé" } : apercuDe({ ...dernier, media: dernier.media || (chemin ? { path: chemin } : null) });
    texte = el("p", { class: "apercu" }, a.icone ? iconeMessage(a.icone, 18) : null, a.texte || "");
  }
  const carteMessage = el("article", { class: "ac-carte" },
    titre("bulle", "Dernier message", quand),
    texte,
    el("a", { class: "ac-ouvrir", href: "#/discussion/conversation" },
      icone("bulle"), el("span", { text: "Ouvrir la discussion" }), icone("suite")));

  racine.replaceChildren(
    el("div", { class: "page ac" },
      el("header", { class: "ac-haut" },
        el("h1", { class: "ac-logo", "aria-label": "OnlyUs" }, icone("logo"), el("span", { text: "only" }), el("em", { text: "Us" })),
        el("a", { class: "ac-reglage", href: "#/profil", "aria-label": "Profil et réglages" }, icone("reglage"))),
      el("div", { class: "ac-scene" },
        el("img", { class: "ac-duo", src: "img/accueil-duo.webp", alt: "", draggable: "false" }),
        [1, 2, 3, 4].map((i) => icone("coeur", `ac-c c${i}`)),
        el("p", { class: "ac-devise", text: "Toi & Moi pour toujours" })),
      el("div", { class: "ac-salut" },
        el("p", { text: salutation() }),
        el("h2", {}, state.me.display_name, " ", icone("coeur"))),
      carteMoitie,
      el("div", { class: "ac-raccourcis" },
        raccourci("image", "Souvenirs", ouvrirSouvenirs), raccourci("musique", "Musique", ouvrirPageMusique), raccourci("calendrier", "Moments"), raccourci("coeur", "Options")),
      carteMessage,
      el("div", { class: "ac-pied", "aria-hidden": "true" }, icone("coeur"), icone("coeur"))));
  animer();
}
