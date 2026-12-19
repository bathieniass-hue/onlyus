// Thème de discussion (V0.17) : taille et police des messages, réglées dans Profil > Thème de discussion.
// Réglage PERSONNEL, gardé sur cet appareil (localStorage) : rien n'est envoyé au serveur, et il s'applique tout de suite,
// même hors connexion. Les polices sont celles du téléphone (aucun téléchargement : l'application reste rapide et privée).
import { el } from "./ui.js";

const CLE = "onlyus.theme.discussion";
export const TAILLE_MIN = 80, TAILLE_MAX = 140, TAILLE_PAS = 5, TAILLE_DEFAUT = 100;   // en % de la taille normale

export const POLICES = [
  { id: "defaut",     nom: "Par défaut",       pile: "" },
  { id: "arrondie",   nom: "Arrondie",         pile: 'ui-rounded, "SF Pro Rounded", "Hiragino Maru Gothic ProN", Quicksand, Nunito, system-ui, sans-serif' },
  { id: "classique",  nom: "Classique",        pile: 'Georgia, "Iowan Old Style", "Times New Roman", serif' },
  { id: "machine",    nom: "Machine à écrire", pile: 'ui-monospace, "SF Mono", "Courier New", monospace' },
  { id: "manuscrite", nom: "Manuscrite",       pile: '"Bradley Hand", "Segoe Print", "Segoe Script", "Chalkboard SE", "Comic Sans MS", cursive' },
];

const tailleValide = (t) => Number.isInteger(t) && t >= TAILLE_MIN && t <= TAILLE_MAX;
const policeValide = (id) => POLICES.some((p) => p.id === id);

/** Réglage enregistré (valeurs inconnues ou abîmées -> valeurs par défaut). */
export function lire() {
  let brut = null;
  try { brut = JSON.parse(localStorage.getItem(CLE)); } catch { brut = null; }
  const taille = Number(brut && brut.taille), police = brut && brut.police;
  return { taille: tailleValide(taille) ? taille : TAILLE_DEFAUT, police: policeValide(police) ? police : "defaut" };
}

function ecrire(valeurs) {
  try { localStorage.setItem(CLE, JSON.stringify(valeurs)); } catch { /* stockage plein ou interdit : le réglage vaut pour cette session */ }
}

/** Applique le réglage à toute l'application (variables CSS lues par les bulles et par l'aperçu). */
export function appliquer(valeurs = lire()) {
  if (typeof document === "undefined") return;
  const racine = document.documentElement.style;
  racine.setProperty("--msg-echelle", String(valeurs.taille / 100));
  const pile = (POLICES.find((p) => p.id === valeurs.police) || POLICES[0]).pile;
  if (pile) racine.setProperty("--msg-police", pile); else racine.removeProperty("--msg-police");
}

appliquer();   // dès le chargement : les messages s'affichent directement à la bonne taille, sans clignotement

// La politique de sécurité (style-src 'self') interdit l'attribut style : on passe par l'API CSS de l'élément.
function exemplePolice(p) {
  const n = el("span", { class: "choix-police-exemple", text: "Coucou, tu rentres à quelle heure ?" });
  if (p.pile) n.style.fontFamily = p.pile;
  return n;
}

/** Carte affichée dans Profil > Thème de discussion. */
export function creerCarteTheme() {
  let valeurs = lire();

  const sortie = el("output", { class: "volume-valeur", for: "theme-taille", text: "" });
  const curseur = el("input", { type: "range", id: "theme-taille", class: "volume-curseur", min: String(TAILLE_MIN), max: String(TAILLE_MAX),
    step: String(TAILLE_PAS), "aria-label": "Taille des messages", oninput: () => changer({ taille: Number(curseur.value) }) });
  const boutonReinit = el("button", { type: "button", class: "btn btn-secondaire", text: "Rétablir le thème d'origine", onclick: () => changer({ taille: TAILLE_DEFAUT, police: "defaut" }) });

  const boutons = POLICES.map((p) => el("button", { type: "button", class: "choix-police", "data-police": p.id,
    onclick: () => changer({ police: p.id }) },
    el("span", { class: "choix-police-nom", text: p.nom }),
    exemplePolice(p)));

  const bulle = (cls, texte, heure) => el("li", { class: `msg ${cls}` }, el("div", { class: "bulle" }, el("p", { text: texte }), el("small", { text: heure })));
  const apercu = el("ul", { class: "msgs apercu-theme", "aria-label": "Aperçu des messages" },
    bulle("autre", "Coucou ! Tu rentres à quelle heure ce soir ? 💙", "18:42"),
    bulle("moi", "Vers 19 h, je prends le pain en route.", "18:43"));

  function afficher() {
    const pct = ((valeurs.taille - TAILLE_MIN) / (TAILLE_MAX - TAILLE_MIN)) * 100;
    curseur.value = String(valeurs.taille);
    curseur.style.setProperty("--rempli", `${pct}%`);
    curseur.setAttribute("aria-valuetext", `${valeurs.taille} %`);
    sortie.textContent = valeurs.taille === TAILLE_DEFAUT ? "100 % (normal)" : `${valeurs.taille} %`;
    boutons.forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.police === valeurs.police)));
    boutonReinit.disabled = valeurs.taille === TAILLE_DEFAUT && valeurs.police === "defaut";
  }
  function changer(partie) {
    valeurs = { ...valeurs, ...partie };
    ecrire(valeurs); appliquer(valeurs); afficher();
  }
  afficher();

  return el("article", { class: "carte" },
    el("h2", { text: "Aperçu" }), apercu,
    el("h2", { class: "theme-titre", text: "Taille des messages" }),
    el("div", { class: "notif-volume" }, curseur, sortie),
    el("h2", { class: "theme-titre", text: "Police" }),
    el("div", { class: "choix-polices", role: "group", "aria-label": "Police des messages" }, ...boutons),
    el("p", { class: "discret", text: "Ces réglages ne changent que l'affichage sur cet appareil : votre moitié garde les siens." }),
    boutonReinit);
}
