// Thème de discussion (V0.17) : taille et police des messages, réglées dans Profil > Thème de discussion.
// Chaque réglage a son écran (Police, Taille) avec un aperçu fixe. Réglage PERSONNEL, gardé sur cet appareil (localStorage) : rien n'est envoyé au serveur, et il s'applique tout de suite,
// même hors connexion. Les polices sont celles du téléphone (aucun téléchargement : l'application reste rapide et privée).
import { icone } from "../profil/editeurs.js";
import { el } from "../outils/ui.js";
import { state } from "../outils/state.js";
import { elementMessage } from "./chat.js";
import { aUnFond, ouvrirFonds, retirerFond } from "./fond-discussion.js";
import { creerPartage } from "./theme-partage.js";
import { confirmer } from "./message-menu.js";

const CLE = "onlyus.theme.discussion";
export const TAILLE_MIN = 60, TAILLE_MAX = 140, TAILLE_DEFAUT = 100;   // en % de la taille normale

export const POLICES = [
  { id: "defaut",     nom: "Par défaut",       pile: "" },
  { id: "arrondie",   nom: "Arrondie",         pile: 'ui-rounded, "SF Pro Rounded", "Hiragino Maru Gothic ProN", Quicksand, Nunito, system-ui, sans-serif' },
  { id: "classique",  nom: "Classique",        pile: 'Georgia, "Iowan Old Style", "Times New Roman", serif' },
  { id: "machine",    nom: "Machine à écrire", pile: 'ui-monospace, "SF Mono", "Courier New", monospace' },
  { id: "manuscrite", nom: "Manuscrite",       pile: '"Bradley Hand", "Segoe Print", "Segoe Script", "Chalkboard SE", "Comic Sans MS", cursive' },
  // polices embarquées dans l'application (dossier fonts/, licence OFL)
  { id: "nunito", nom: "Douce", pile: '"OU Nunito", sans-serif' },
  { id: "poppins", nom: "Moderne", pile: '"OU Poppins", sans-serif' },
  { id: "comfortaa", nom: "Bulle", pile: '"OU Comfortaa", sans-serif' },
  { id: "lora", nom: "Livre", pile: '"OU Lora", serif' },
  { id: "playfair-display", nom: "Élégante", pile: '"OU Playfair", serif' },
  { id: "dancing-script", nom: "Romantique", pile: '"OU Dancing", cursive' },
  { id: "caveat", nom: "Au stylo", pile: '"OU Caveat", cursive' },
  { id: "pacifico", nom: "Fantaisie", pile: '"OU Pacifico", cursive' },
];

// interligne et taille des emojis, en % du réglage normal.
const borne = (x, min, max) => (Number.isInteger(x) && x >= min && x <= max ? x : 100);
const INTERLIGNE = [70, 140], EMOJI = [80, 160];
const tailleValide = (t) => Number.isInteger(t) && t >= TAILLE_MIN && t <= TAILLE_MAX;
const policeValide = (id) => POLICES.some((p) => p.id === id);

/** Réglage enregistré (valeurs inconnues ou abîmées -> valeurs par défaut). */
export function lire() {
  let brut = null;
  try { brut = JSON.parse(localStorage.getItem(CLE)); } catch { brut = null; }
  const taille = Number(brut && brut.taille), police = brut && brut.police;
  return { taille: tailleValide(taille) ? taille : TAILLE_DEFAUT, police: policeValide(police) ? police : "defaut",
    interligne: borne(Number(brut && brut.interligne), ...INTERLIGNE), emoji: borne(Number(brut && brut.emoji), ...EMOJI) };
}

export function ecrire(valeurs, recu = false) {
  try { localStorage.setItem(CLE, JSON.stringify(valeurs)); } catch { /* stockage plein ou interdit : le réglage vaut pour cette session */ }
  if (!recu) window.dispatchEvent(new CustomEvent("onlyus:theme"));
}

/** Applique le réglage à toute l'application (variables CSS lues par les bulles et par l'aperçu). */
export function appliquer(valeurs = lire()) {
  if (typeof document === "undefined") return;
  const racine = document.documentElement.style;
  racine.setProperty("--msg-echelle", String(valeurs.taille / 100));
  racine.setProperty("--msg-interligne", String((valeurs.interligne || 100) / 100));
  racine.setProperty("--msg-emoji", String((valeurs.emoji || 100) / 100));
  const pile = (POLICES.find((p) => p.id === valeurs.police) || POLICES[0]).pile;
  if (pile) racine.setProperty("--msg-police", pile); else racine.removeProperty("--msg-police");
}

appliquer();   // dès le chargement : les messages s'affichent directement à la bonne taille, sans clignotement

// Aperçu : les VRAIS blocs de la discussion (elementMessage : heure, coches), avec 4 longs messages d'exemple.
const quand = (h, min) => { const d = new Date(); d.setHours(h, min, 0, 0); return d.toISOString(); };
export const EXEMPLES = [
  "Coucou ! Tu rentres à quelle heure ce soir ? J'aimerais qu'on mange ensemble 💙",
  "Je pense finir vers 19 h, je passe prendre le pain et quelque chose de sucré en chemin 😊",
  "Parfait, je prépare le repas pendant ce temps. N'oublie pas ton chargeur au bureau !",
  "Promis, je le range tout de suite dans mon sac. À tout à l'heure, j'ai hâte de te voir 🥰",
];

/** Aperçu fixe : carré aux coins arrondis, de taille constante (voir .apercu-bloc). */
export function creerApercu() {
  const base = { statut: "ok", supprime: false, media: null, reply_to: null, lu: true, distribue: true };
  const messages = EXEMPLES.map((body, i) => elementMessage({ ...base, id: `apercu-${i}`, body, sender_id: i % 2 ? state.me.id : "apercu-autre", created_at: quand(18, 42 + i) }));
  return el("div", { class: "apercu-bloc" }, el("ul", { class: "msgs apercu-theme", "aria-label": "Aperçu des messages" }, ...messages));
}

/** Menu Profil > Thème de discussion : une entrée par réglage, qui ouvre son propre écran. */
export function creerMenuTheme(options = {}) {
  const v = lire();
  const entree = (id, titre, detail) => el("a", { class: "entree", href: `#/profil/${id}` },
    el("span", {}, el("strong", { text: titre }), el("small", { text: detail })), el("i", { text: "›" }));
  const reinit = el("button", { type: "button", class: "lien th-retablir", text: "Rétablir le thème d'origine",
    disabled: v.taille === TAILLE_DEFAUT && v.police === "defaut" && v.interligne === 100 && v.emoji === 100 && !aUnFond(),
    onclick: async () => {
      const oui = await confirmer({ titre: "Rétablir le thème d'origine ?", bouton: "Rétablir",
        texte: "La police, les tailles, l'espacement et le fond reviennent à leur réglage d'origine. Si le thème est partagé, votre moitié aussi." });
      if (!oui) return;
      ecrire({ taille: TAILLE_DEFAUT, police: "defaut" }); await retirerFond(); appliquer(); rafraichir();   // sur place : la fenêtre reste ouverte
    } });
  const rafraichir = () => page.replaceWith(creerMenuTheme(options));
  const page = el("div", { class: "page-theme" },
    el("nav", { class: "carte entrees", "aria-label": "Réglages du thème" },
      entree("theme-police", "Police", POLICES.find((p) => p.id === v.police).nom),
      entree("theme-taille", "Taille des messages", `${v.taille} %`),
      el("button", { type: "button", class: "entree", onclick: options.fond || (() => ouvrirFonds(rafraichir)) },
        el("span", {}, el("strong", { text: "Fond" }), el("small", { text: aUnFond() ? "Personnalisé (toucher pour changer)" : "Photos et couleurs" })), el("i", { text: "›" })),
      creerPartage()),
    reinit, el("p", { class: "pr-aide", text: "Remet la police, les tailles et le fond d'origine." }));
  const traces = ['<path d="M5 20 12 4l7 16M8 14h8"/>', '<path d="M4 7V5h16v2M12 5v14M9 19h6"/>',
    '<rect x="3" y="4" width="18" height="16" rx="3"/><path d="m21 16-5-5-8 8"/>', '<path d="M12 20s-8-5-8-11a4 4 0 0 1 8-1 4 4 0 0 1 8 1c0 6-8 11-8 11z"/>'];
  [...page.querySelector("nav").children].forEach((ligne, n) => { if (traces[n]) ligne.prepend(icone(traces[n])); });
  return page;
}

/** Écran Police : chaque bouton porte seulement le nom, écrit dans la police qu'il désigne. */
export function creerEcranPolice() {
  let { police } = lire();
  const boutons = POLICES.map((p) => {
    const b = el("button", { type: "button", class: "choix-police", text: p.nom, onclick: () => {
      police = p.id; ecrire({ ...lire(), police }); appliquer(); marquer();
    } });
    if (p.pile) b.style.fontFamily = p.pile;   // la politique de sécurité interdit l'attribut style : API CSS
    return b;
  });
  const marquer = () => boutons.forEach((b, i) => b.setAttribute("aria-pressed", String(POLICES[i].id === police)));
  marquer();
  return el("div", { class: "choix-polices", role: "group", "aria-label": "Police des messages" }, ...boutons);
}

/** Écran Taille : curseur au pas de 1 %, appliqué pendant le glissement, enregistré au relâchement. */
export function creerEcranTaille() {
  const reglage = (cleReglage, titre, [min, max]) => {
    const id = `theme-${cleReglage}`;
    const sortie = el("output", { class: "volume-valeur", for: id });
    const maj = (x) => {
      curseur.style.setProperty("--rempli", `${((x - min) / (max - min)) * 100}%`);
      sortie.textContent = x === 100 ? "100 % (normal)" : `${x} %`;
    };
    const curseur = el("input", { type: "range", id, class: "volume-curseur", min: String(min), max: String(max), step: "1",
      value: String(lire()[cleReglage]),
      oninput: () => { const x = Number(curseur.value); appliquer({ ...lire(), [cleReglage]: x }); maj(x); },
      onchange: () => ecrire({ ...lire(), [cleReglage]: Number(curseur.value) }) });
    maj(Number(curseur.value));
    return el("div", { class: "theme-reglage" }, el("label", { for: id, text: titre }), el("div", { class: "notif-volume" }, curseur, sortie));
  };
  return el("div", { class: "carte" },
    reglage("taille", "Taille du texte", [TAILLE_MIN, TAILLE_MAX]),
    reglage("interligne", "Espacement des lignes", INTERLIGNE),
    reglage("emoji", "Taille des emojis", EMOJI),
    el("button", { type: "button", class: "btn btn-secondaire", text: "Réinitialiser", onclick: (e) => {
      for (const c of e.target.parentElement.querySelectorAll("input[type=range]")) {
        c.value = "100"; c.dispatchEvent(new Event("input")); c.dispatchEvent(new Event("change"));
      }
    } }));
}

// écrans des réglages, utilisés par Profil ET par la fenêtre ⋮ de la discussion. Ajouter ici tout nouvel écran.
export const ECRANS = { "theme-police": creerEcranPolice, "theme-taille": creerEcranTaille };
