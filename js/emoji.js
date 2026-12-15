// OnlyUs : sélecteur d'emojis de la barre de saisie (V0.10.6). Aucun réseau ; les récents restent sur l'appareil.
import { el } from "./ui.js";

const CLE = "onlyus-emojis-recents";
const liste = (s) => s.split(" ");
const CATEGORIES = [
  ["recents", "🕘", "Récents", []],
  ["visages", "😀", "Visages", liste("😀 😃 😄 😁 😆 😅 😂 🤣 🥲 😊 😇 🙂 🙃 😉 😌 😍 🥰 😘 😗 😚 😋 😛 😜 🤪 😝 🤗 🤭 🤫 🤔 😐 😑 😶 😏 😒 🙄 😬 😔 😪 😴 😷 🤒 🥵 🥶 🥴 😵 🤯 🥳 😎 🤓 😕 🙁 😮 😯 😲 😳 🥺 😢 😭 😱 😖 😞 😓 😩 😫 🥱 😤 😡 😠 😈 💩 👻 🙈 🙉 🙊")],
  ["gestes", "👍", "Gestes", liste("👍 👎 👌 🤌 🤏 ✌️ 🤞 🤟 🤘 🤙 👈 👉 👆 👇 ☝️ ✋ 🤚 🖐️ 🖖 👋 💪 🙏 👏 🙌 👐 🤲 🤝 ✊ 👊 🤛 🤜 ✍️ 💅 🤳 🫶 🤷 🤦 🙋 💃 🕺")],
  ["objets", "🎁", "Objets", liste("🎁 🎈 🎉 🎂 🍰 🍫 🍕 🍔 🍟 🍣 🍎 🍓 ☕ 🍵 🥂 🍷 🌹 🌷 🌸 🌻 🏠 🚗 ✈️ 🏖️ 📱 💻 📷 🎧 🎵 🎬 📚 ✏️ 💼 💡 🔑 ⏰ 💍 👗 👟 🛏️ ⚽ 🎮")],
  ["symboles", "❤️", "Symboles", liste("❤️ 🧡 💛 💚 💙 💜 🖤 🤍 🤎 💔 💕 💞 💓 💗 💖 💘 💝 💋 ✨ ⭐ 🌟 🔥 💯 ✅ ❌ ❓ ❗ ⚠️ 💤 💬 ☀️ 🌙 🌈 ☔ ❄️ ⚡ ➕ ➖ 🔔 🔒")],
];

const lireRecents = () => {
  try { const r = JSON.parse(localStorage.getItem(CLE)); return Array.isArray(r) ? r.filter((x) => typeof x === "string").slice(0, 32) : []; }
  catch { return []; }
};
const noterRecent = (e) => {
  try { localStorage.setItem(CLE, JSON.stringify([e, ...lireRecents().filter((x) => x !== e)].slice(0, 32))); } catch { /* stockage indisponible */ }
};

/** Insère à la position du curseur (ou remplace la sélection) sans dépasser maxlength. */
export function inserer(champ, emoji) {
  const debut = champ.selectionStart ?? champ.value.length;
  const fin = champ.selectionEnd ?? debut;
  if (champ.maxLength > 0 && champ.value.length - (fin - debut) + emoji.length > champ.maxLength) return false;
  champ.setRangeText(emoji, debut, fin, "end");
  champ.dispatchEvent(new Event("input", { bubbles: true }));   // réajuste la hauteur
  return true;
}

export function creerSelecteur(champ) {
  const garderFocus = (e) => e.preventDefault();   // le clavier ne s'ouvre ni ne se ferme : pas de saut de mise en page
  const bouton = el("button", { type: "button", class: "btn-emoji", "aria-label": "Emojis", "aria-expanded": "false" });
  bouton.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M8 14c1 1.5 2.4 2.2 4 2.2s3-.7 4-2.2M9 9.500v.01M15 9.500v.01"/></svg>';
  const grille = el("div", { class: "emoji-grille" });
  const onglets = el("div", { class: "emoji-onglets", role: "group", "aria-label": "Catégories" });
  const panneau = el("div", { class: "emoji-panneau", hidden: true }, grille, onglets);

  const fermer = () => { panneau.hidden = true; bouton.setAttribute("aria-expanded", "false"); };
  const afficher = (id) => {
    const [, , nom, fixes] = CATEGORIES.find((c) => c[0] === id);
    const emojis = id === "recents" ? lireRecents() : fixes;
    grille.replaceChildren(...emojis.map((e) => el("button", { type: "button", text: e, onclick: () => {
      if (inserer(champ, e)) noterRecent(e);
      fermer();
    } })));
    if (!emojis.length) grille.append(el("p", { text: "Vos emojis récents apparaîtront ici." }));
    grille.setAttribute("aria-label", nom);
    grille.scrollTop = 0;
    for (const o of onglets.children) o.setAttribute("aria-pressed", String(o.dataset.id === id));
  };
  onglets.append(...CATEGORIES.map(([id, icone, nom]) =>
    el("button", { type: "button", text: icone, "data-id": id, "aria-label": nom, title: nom, onclick: () => afficher(id) })));

  bouton.addEventListener("click", () => {
    if (!panneau.hidden) return fermer();
    afficher(lireRecents().length ? "recents" : "visages");
    panneau.hidden = false;
    bouton.setAttribute("aria-expanded", "true");
  });
  bouton.addEventListener("pointerdown", garderFocus);
  panneau.addEventListener("pointerdown", garderFocus);
  document.addEventListener("pointerdown", (e) => { if (!panneau.hidden && !panneau.contains(e.target) && !bouton.contains(e.target)) fermer(); }, true);
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !panneau.hidden) { fermer(); bouton.focus(); } });
  window.addEventListener("hashchange", fermer);
  return { bouton, panneau, fermer };
}
