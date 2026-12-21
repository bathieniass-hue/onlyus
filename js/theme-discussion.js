// Thème de discussion (V0.17) : taille et police des messages, réglées dans Profil > Thème de discussion.
// Chaque réglage a son écran (Police, Taille) avec un aperçu fixe. Réglage PERSONNEL, gardé sur cet appareil (localStorage) : rien n'est envoyé au serveur, et il s'applique tout de suite,
// même hors connexion. Les polices sont celles du téléphone (aucun téléchargement : l'application reste rapide et privée).
import { el, avecEmojis } from "./ui.js";
import { state } from "./state.js";
import { elementMessage } from "./chat.js";
import { aUnFond, choisirFond, retirerFond } from "./fond-discussion.js";

const CLE = "onlyus.theme.discussion";
export const TAILLE_MIN = 80, TAILLE_MAX = 140, TAILLE_DEFAUT = 100;   // en % de la taille normale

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

// Aperçu : les VRAIS blocs de la discussion (elementMessage : heure, coches), avec un message d'exemple que l'on peut écrire.
const DEFAUT = "Vers 19 h, je prends le pain.";
let exemple = "";   // gardé pendant la session, d'un écran du thème à l'autre ; vide = texte par défaut
const quand = (h, min) => { const d = new Date(); d.setHours(h, min, 0, 0); return d.toISOString(); };

/** Aperçu fixe : carré aux coins arrondis, de taille constante (voir .apercu-bloc). */
export function creerApercu() {
  const base = { statut: "ok", supprime: false, media: null, reply_to: null };
  const autre = elementMessage({ ...base, id: "apercu-1", sender_id: "apercu-autre", body: "Coucou ! Tu rentres à quelle heure ? 💙", created_at: quand(18, 42) });
  const moi = elementMessage({ ...base, id: "apercu-2", sender_id: state.me.id, body: exemple || DEFAUT, lu: true, distribue: true, created_at: quand(18, 43) });
  const texte = moi.querySelector(".bulle > p");
  const champ = el("input", { type: "text", class: "apercu-champ", maxlength: "120", value: exemple, placeholder: "Écrire un message d'exemple",
    "aria-label": "Message d'exemple", oninput: () => { exemple = champ.value; texte.replaceChildren(...avecEmojis(exemple || DEFAUT)); } });
  return el("div", { class: "apercu-bloc" },
    el("ul", { class: "msgs apercu-theme", "aria-label": "Aperçu des messages" }, autre, moi), champ);
}

/** Menu Profil > Thème de discussion : une entrée par réglage, qui ouvre son propre écran. */
export function creerMenuTheme() {
  const v = lire();
  const entree = (id, titre, detail) => el("a", { class: "entree", href: `#/profil/${id}` },
    el("span", {}, el("strong", { text: titre }), el("small", { text: detail })), el("i", { text: "›" }));
  const reinit = el("button", { type: "button", class: "btn btn-secondaire", text: "Rétablir le thème d'origine",
    disabled: v.taille === TAILLE_DEFAUT && v.police === "defaut" && !aUnFond(),
    onclick: async () => { ecrire({ taille: TAILLE_DEFAUT, police: "defaut" }); await retirerFond(); location.reload(); } });
  const rafraichir = () => page.replaceWith(creerMenuTheme());
  const page = el("div", { class: "page-theme" },
    el("nav", { class: "carte entrees", "aria-label": "Réglages du thème" },
      entree("theme-police", "Police", POLICES.find((p) => p.id === v.police).nom),
      entree("theme-taille", "Taille des messages", `${v.taille} %`),
      el("button", { type: "button", class: "entree", onclick: () => choisirFond(rafraichir) },
        el("span", {}, el("strong", { text: "Fond" }), el("small", { text: aUnFond() ? "Ma photo (toucher pour changer)" : "Ajouter une photo" })), el("i", { text: "›" }))),
    aUnFond() && el("button", { type: "button", class: "btn btn-secondaire", text: "Retirer le fond", onclick: async () => { await retirerFond(); rafraichir(); } }),
    el("p", { class: "discret", text: "Ces réglages ne changent que l'affichage sur cet appareil : votre moitié garde les siens." }),
    reinit);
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
  const sortie = el("output", { class: "volume-valeur", for: "theme-taille" });
  const maj = (t) => {
    curseur.style.setProperty("--rempli", `${((t - TAILLE_MIN) / (TAILLE_MAX - TAILLE_MIN)) * 100}%`);
    sortie.textContent = t === TAILLE_DEFAUT ? "100 % (normal)" : `${t} %`;
  };
  const curseur = el("input", { type: "range", id: "theme-taille", class: "volume-curseur", min: String(TAILLE_MIN), max: String(TAILLE_MAX),
    step: "1", value: String(lire().taille), "aria-label": "Taille des messages",
    oninput: () => { const t = Number(curseur.value); appliquer({ ...lire(), taille: t }); maj(t); },
    onchange: () => ecrire({ ...lire(), taille: Number(curseur.value) }) });
  maj(Number(curseur.value));
  return el("div", { class: "carte" }, el("div", { class: "notif-volume" }, curseur, sortie));
}
