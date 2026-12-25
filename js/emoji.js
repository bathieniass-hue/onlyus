// OnlyUs : sélecteur d'emojis façon WhatsApp (V0.10.10). Aucun réseau ; les récents restent sur l'appareil.
// Le panneau prend la place du clavier, sous la barre de saisie, qui ne bouge pas.
import { el } from "./ui.js";
import { apresFermetureClavier, apresOuvertureClavier, figerSaisie, libererSaisie, tactile } from "./viewport.js";
import { couche } from "./navigation.js";

const CLE_RECENTS = "onlyus-emojis-recents";
const CLE_HAUTEUR = "onlyus-clavier-hauteur";
const liste = (s) => s.split(" ");

// Icônes en trait (même style que les autres icônes de la barre de saisie).
const svg = (d) => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;
const ICONE_AUTOCOLLANT = svg("M7 3h10a4 4 0 0 1 4 4v6l-8 8H7a4 4 0 0 1-4-4V7a4 4 0 0 1 4-4zM21 13h-4a4 4 0 0 0-4 4v4M8.5 9h.01M15.5 9h.01M8 12.5c1 1.3 2.3 1.9 4 1.9");
const ICONE_CLAVIER = svg("M5 5h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2zM7 9.5h.01M11 9.5h.01M15 9.5h.01M7 13.5h.01M17 13.5h.01M10 14.5h4");
const ICONE_RECHERCHE = svg("M10.5 4a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13zM15.5 15.5 20 20");
const ICONE_VISAGE = svg("M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM8.5 14c1 1.5 2.2 2.2 3.5 2.2s2.5-.7 3.5-2.2M9 9.5h.01M15 9.5h.01");
const ICONE_STICKER = svg("M7 3h10a4 4 0 0 1 4 4v6l-8 8H7a4 4 0 0 1-4-4V7a4 4 0 0 1 4-4zM21 13h-4a4 4 0 0 0-4 4v4");
const ICONE_EFFACER = svg("M21 5H9l-6 7 6 7h12a1 1 0 0 0 1-1V6a1 1 0 0 0-1-1zM17 9.5l-5 5M12 9.5l5 5");

// [id, icône vectorielle, titre affiché, emojis]
const CATEGORIES = [
  ["recents", svg("M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 7v5l3 2"), "Récents", []],
  ["visages", svg("M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM8.5 14c1 1.5 2.2 2.2 3.5 2.2s2.5-.7 3.5-2.2M9 9.5h.01M15 9.5h.01"), "Émoticônes et personnes", liste(
    "😀 😃 😄 😁 😆 😅 🤣 😂 🙂 🙃 😉 😊 😇 🥰 😍 🤩 😘 😗 😚 😙 😋 😛 😜 🤪 😝 🤑 🤗 🤭 🤫 🤔 🤐 🤨 😐 😑 😶 😏 😒 🙄 😬 🤥 😌 😔 😪 🤤 😴 😷 🤒 🤕 🤢 🤮 🤧 🥵 🥶 🥴 😵 🤯 🤠 🥳 😎 🤓 🧐 😕 😟 🙁 ☹️ 😮 😯 😲 😳 🥺 😦 😧 😨 😰 😥 😢 😭 😱 😖 😣 😞 😓 😩 😫 🥱 😤 😡 😠 🤬 😈 👿 💀 ☠️ 💩 🤡 👹 👺 👻 👽 👾 🤖 😺 😸 😹 😻 😼 😽 🙀 😿 😾 🙈 🙉 🙊 " +
    "👋 🤚 🖐️ ✋ 🖖 👌 🤏 ✌️ 🤞 🤟 🤘 🤙 👈 👉 👆 🖕 👇 ☝️ 👍 👎 ✊ 👊 🤛 🤜 👏 🙌 👐 🤲 🤝 🙏 ✍️ 💅 🤳 💪 🦾 🦵 🦶 👂 👃 🧠 👀 👁️ 👅 👄 💋 " +
    "👶 🧒 👦 👧 🧑 👱 👨 🧔 👩 🧓 👴 👵 🙍 🙎 🙅 🙆 💁 🙋 🙇 🤦 🤷 👮 💂 👷 🤴 👸 👰 🤰 🤱 👼 🎅 🤶 🦸 🦹 🧙 🧚 🧛 🧜 🧝 💆 💇 🚶 🏃 💃 🕺 👯 🧘 👫 👭 👬 💏 💑 👪")],
  ["animaux", svg("M20 4C10 4 5 9 5 15a5 5 0 0 0 5 5c6 0 10-5 10-16zM5 20l8-8"), "Animaux et nature", liste(
    "🐶 🐱 🐭 🐹 🐰 🦊 🐻 🐼 🐨 🐯 🦁 🐮 🐷 🐸 🐵 🐔 🐧 🐦 🐤 🦆 🦅 🦉 🦇 🐺 🐗 🐴 🦄 🐝 🐛 🦋 🐌 🐞 🐜 🕷️ 🦂 🐢 🐍 🦎 🐙 🦑 🦐 🦀 🐡 🐠 🐟 🐬 🐳 🐋 🦈 🐊 🐅 🐆 🦓 🐘 🦛 🦏 🐪 🦒 🐃 🐂 🐄 🐎 🐑 🐐 🦌 🐕 🐩 🐈 🐓 🦃 🕊️ 🐇 🐁 🐀 🐿️ 🦔 🐾 " +
    "🌵 🎄 🌲 🌳 🌴 🌱 🌿 ☘️ 🍀 🎍 🍃 🍂 🍁 🍄 🌾 💐 🌷 🌹 🥀 🌺 🌸 🌼 🌻 🌞 🌝 🌛 🌜 🌚 🌕 🌙 ⭐ 🌟 ✨ ⚡ 🔥 🌈 ☀️ ⛅ ☁️ 🌧️ ⛈️ ❄️ ☃️ 💧 🌊")],
  ["nourriture", svg("M4 8h12v6a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5V8zM16 10h2a2.5 2.5 0 0 1 0 5h-2M8 3v2M12 3v2"), "Nourriture et boissons", liste(
    "🍏 🍎 🍐 🍊 🍋 🍌 🍉 🍇 🍓 🍈 🍒 🍑 🥭 🍍 🥥 🥝 🍅 🍆 🥑 🥦 🥬 🥒 🌶️ 🌽 🥕 🥔 🍠 🥐 🍞 🥖 🥨 🧀 🥚 🍳 🥞 🥓 🥩 🍗 🍖 🌭 🍔 🍟 🍕 🥪 🌮 🌯 🥗 🍝 🍜 🍲 🍛 🍣 🍱 🥟 🍤 🍙 🍚 🍘 🍥 🥠 🍢 🍡 🍧 🍨 🍦 🥧 🧁 🍰 🎂 🍮 🍭 🍬 🍫 🍿 🍩 🍪 🌰 🥜 🍯 🥛 🍼 ☕ 🍵 🥤 🍶 🍺 🍻 🥂 🍷 🥃 🍸 🍹 🍾 🧊 🥄 🍴 🍽️")],
  ["activites", svg("M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 3v18M3 12h18M5.6 5.6c3 3 3 9.8 0 12.8M18.4 5.6c-3 3-3 9.8 0 12.8"), "Activités", liste(
    "⚽ 🏀 🏈 ⚾ 🥎 🎾 🏐 🏉 🎱 🏓 🏸 🥅 🏒 🏑 🏏 ⛳ 🏹 🎣 🥊 🥋 ⛸️ 🎿 🛷 🏂 🏋️ 🤸 🤺 🤾 🏌️ 🏄 🏊 🚣 🧗 🚴 🏆 🥇 🥈 🥉 🏅 🎖️ 🎫 🎟️ 🎪 🎭 🎨 🎬 🎤 🎧 🎼 🎹 🥁 🎷 🎺 🎸 🎻 🎲 🎯 🎳 🎮 🎰 🧩")],
  ["voyages", svg("M4 12l2-5h12l2 5v5H4zM4 12h16M7 17v2M17 17v2M8 14.5h.01M16 14.5h.01"), "Voyages et lieux", liste(
    "🚗 🚕 🚙 🚌 🚎 🏎️ 🚓 🚑 🚒 🚐 🚚 🚛 🚜 🛵 🏍️ 🚲 🛴 🚨 🚔 🚆 🚇 🚊 🚉 ✈️ 🛫 🛬 🚀 🛸 🚁 🛶 ⛵ 🚤 🛳️ ⛴️ 🚢 ⚓ ⛽ 🚧 🚦 🗺️ 🗽 🗼 🏰 🏯 🏟️ 🎡 🎢 🎠 ⛲ ⛱️ 🏖️ 🏝️ 🏜️ 🌋 ⛰️ 🏔️ 🗻 🏕️ ⛺ 🏠 🏡 🏢 🏣 🏥 🏦 🏨 🏪 🏫 🏬 🏭 ⛪ 🕌 🕍 🌃 🌆 🌇 🌉 🌌 🌅 🌄")],
  ["objets", svg("M9 18h6M10 21h4M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2.1h5c0-.9.4-1.6 1-2.1A6 6 0 0 0 12 3z"), "Objets", liste(
    "⌚ 📱 📲 💻 ⌨️ 🖥️ 🖨️ 🖱️ 💽 💾 💿 📷 📸 📹 🎥 📞 ☎️ 📺 📻 ⏰ ⏳ 🔋 🔌 💡 🔦 🕯️ 💸 💵 💰 💳 💎 🔧 🔨 🛠️ ⚙️ 🔪 🛡️ 🔮 📿 💈 🔭 🔬 💊 💉 🌡️ 🧹 🧺 🧻 🚿 🛁 🔑 🗝️ 🚪 🛋️ 🛏️ 🧸 🎁 🎈 🎉 🎊 🎀 ✉️ 📩 📦 📮 📜 📄 📊 📅 📌 📍 📎 ✂️ 🗑️ 🔒 🔓 📚 📖 📝 ✏️ 🖊️ 🖌️ 🔍 🔎 👓 🕶️ 👔 👕 👖 🧣 🧤 🧥 👗 👙 👘 👠 👡 👢 👞 👟 🧦 🎩 🧢 👒 🎓 👑 💍 💄 👜 👛 👝 🎒")],
  ["symboles", svg("M12 20.5S4 15.8 4 9.8A4.3 4.3 0 0 1 12 7.6a4.3 4.3 0 0 1 8 2.2c0 6-8 10.7-8 10.7z"), "Symboles", liste(
    "❤️ 🧡 💛 💚 💙 💜 🖤 🤍 🤎 💔 ❣️ 💕 💞 💓 💗 💖 💘 💝 💟 💯 💢 💥 💫 💦 💨 🕳️ 💬 💭 💤 ✅ ❌ ❎ ➕ ➖ ➗ ✖️ ❓ ❔ ❕ ❗ ‼️ ⁉️ ⚠️ 🚫 ⛔ ♻️ 🔱 ⚜️ 🔰 ⭕ ✔️ ☑️ 🔔 🔕 🔈 🔊 🎵 🎶 ➡️ ⬅️ ⬆️ ⬇️ ↗️ ↘️ ↙️ ↖️ ↔️ ↕️ 🔄 🔁 🔙 🔚 🔛 🔜 🔝 ▶️ ⏸️ ⏹️ ⏺️ ⏭️ ⏮️ 🔀 🔼 🔽 ℹ️ 🆗 🆒 🆕 🆓 🔴 🟠 🟡 🟢 🔵 🟣 ⚫ ⚪ 🟤 ⬛ ⬜ 🔶 🔷 🔸 🔹")],
  ["drapeaux", svg("M5 21V4M5 4h12l-2 4 2 4H5"), "Drapeaux", liste(
    "🏁 🚩 🎌 🏴 🏳️ 🇫🇷 🇧🇪 🇨🇭 🇨🇦 🇺🇸 🇬🇧 🇪🇸 🇮🇹 🇩🇪 🇵🇹 🇸🇳 🇨🇮 🇲🇦 🇩🇿 🇹🇳 🇨🇲 🇨🇩 🇨🇬 🇬🇦 🇬🇳 🇲🇱 🇧🇫 🇲🇬 🇭🇹 🇧🇷 🇯🇵 🇰🇷 🇨🇳 🇮🇳")],
];

const lireRecents = () => {
  try { const r = JSON.parse(localStorage.getItem(CLE_RECENTS)); return Array.isArray(r) ? r.filter((x) => typeof x === "string").slice(0, 32) : []; }
  catch { return []; }
};
const noterRecent = (e) => {
  try { localStorage.setItem(CLE_RECENTS, JSON.stringify([e, ...lireRecents().filter((x) => x !== e)].slice(0, 32))); } catch { /* stockage indisponible */ }
};
const lireHauteur = () => {
  try { const h = Number(localStorage.getItem(CLE_HAUTEUR)); return h >= 220 && h <= 440 ? h : 300; } catch { return 300; }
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

/** Efface la sélection, ou le caractère (emoji complet compris) avant le curseur. */
export function effacer(champ) {
  const debut = champ.selectionStart ?? champ.value.length;
  const fin = champ.selectionEnd ?? debut;
  if (debut !== fin) champ.setRangeText("", debut, fin, "end");
  else if (debut > 0) {
    const avant = champ.value.slice(0, debut);
    const morceaux = typeof Intl !== "undefined" && Intl.Segmenter
      ? [...new Intl.Segmenter(undefined, { granularity: "grapheme" }).segment(avant)].map((s) => s.segment)
      : [...avant];
    const n = morceaux.length ? morceaux[morceaux.length - 1].length : 1;
    champ.setRangeText("", debut - n, debut, "end");
  } else return;
  champ.dispatchEvent(new Event("input", { bubbles: true }));
}

export function creerSelecteur(champ, { autocollants } = {}) {
  let ouvert = false, construit = false;
  const bouton = el("button", { type: "button", class: "btn-emoji", "aria-label": "Emojis", "aria-expanded": "false" });
  bouton.innerHTML = ICONE_AUTOCOLLANT;
  const defile = el("div", { class: "emoji-defile" });
  const onglets = el("div", { class: "emoji-onglets", role: "group", "aria-label": "Catégories" });

  // En-tête : recherche, onglets Emojis / Stickers, effacer (emojis) ou « Gérer » (stickers). V0.19.7 : plus de touche GIF (elle reviendra avec les GIF du clavier).
  const bientot = (nom, contenu, actif = false) => {
    const b = el("button", { type: "button", class: "emoji-seg", "aria-label": nom, title: actif ? nom : nom + " (bientôt)", "aria-pressed": String(actif) });
    if (contenu.startsWith("<")) b.innerHTML = contenu; else b.textContent = contenu;
    return b;
  };
  const rech = el("button", { type: "button", class: "emoji-outil", "aria-label": "Rechercher (bientôt)", title: "Rechercher (bientôt)" });
  rech.innerHTML = ICONE_RECHERCHE;
  const segments = el("div", { class: "emoji-segments", role: "group", "aria-label": "Type" },
    bientot("Emojis", ICONE_VISAGE, true), bientot("Stickers", ICONE_STICKER, Boolean(autocollants)));
  const [segEmojis, segStickers] = segments.children;
  segStickers.title = "Stickers";
  segStickers.setAttribute("aria-pressed", "false");
  const segGif = autocollants ? bientot("GIF", "GIF") : null;   // V0.19.9 : GIF importés depuis le téléphone
  if (segGif) { segGif.title = "GIF"; segments.append(segGif); }
  const eff = el("button", { type: "button", class: "emoji-outil emoji-effacer", "aria-label": "Effacer", title: "Effacer" });
  eff.innerHTML = ICONE_EFFACER;
  const gerer = el("button", { type: "button", class: "emoji-gerer", hidden: true, "aria-label": "Gérer les stickers", "aria-pressed": "false", text: "Gérer" });
  const entete = el("div", { class: "emoji-entete" }, rech, segments, eff, gerer);

  const panneau = el("div", { class: "emoji-clavier", hidden: true }, el("div", { class: "emoji-poignee", "aria-hidden": "true" }), entete, defile, onglets);
  const sections = new Map(), tabs = new Map();
  // V0.19.15 : le petit trait (et l'en-tête) se glissent : vers le haut = panneau agrandi, vers le bas = taille normale puis fermeture.
  const poignee = panneau.querySelector(".emoji-poignee");
  let glisse = null, minuteurGlisse = 0;
  const hauteurNormale = () => lireHauteur() + (parseFloat(getComputedStyle(panneau).paddingBottom) || 0);
  const hauteurGrande = () => Math.max(hauteurNormale(), Math.round(panneau.parentElement.clientHeight * 0.75));
  function fermerEnGlissant() {
    if (!ouvert) return;
    panneau.style.height = panneau.offsetHeight + "px";
    panneau.offsetHeight;   // fixe le point de départ de l'animation
    panneau.classList.add("ferme-glisse");
    panneau.style.height = "0px";
    clearTimeout(minuteurGlisse);
    minuteurGlisse = setTimeout(() => fermer(), 260);
  }
  function remettreTaille() {
    clearTimeout(minuteurGlisse);
    glisse = null;
    panneau.classList.remove("ferme-glisse", "en-glisse");
    panneau.style.height = "";
  }
  panneau.addEventListener("pointerdown", (e) => {
    if (!e.target.closest(".emoji-poignee, .emoji-entete")) return;
    glisse = { y: e.clientY, h: panneau.offsetHeight, actif: false };
  });
  panneau.addEventListener("pointermove", (e) => {
    if (!glisse) return;
    if (!glisse.actif) {   // un simple toucher reste un clic : on ne tire qu'après 8 px
      if (Math.abs(e.clientY - glisse.y) < 8) return;
      glisse.actif = true;
      panneau.setPointerCapture(e.pointerId);
    }
    panneau.classList.add("en-glisse");
    panneau.style.height = Math.max(0, Math.min(hauteurGrande(), glisse.h + glisse.y - e.clientY)) + "px";
  });
  const lacher = (e) => {
    if (!glisse) return;
    const { y, h, actif } = glisse, dy = y - e.clientY;   // positif = vers le haut
    glisse = null;
    if (!actif) return;
    const avaler = (c) => c.stopPropagation();   // le glissement ne doit pas activer le bouton sous le doigt
    panneau.addEventListener("click", avaler, true);
    setTimeout(() => panneau.removeEventListener("click", avaler, true), 50);
    panneau.classList.remove("en-glisse");
    if (Math.abs(dy) < 40) { panneau.style.height = h > hauteurNormale() + 20 ? hauteurGrande() + "px" : ""; return; }
    if (dy > 0) panneau.style.height = hauteurGrande() + "px";
    else if (h > hauteurNormale() + 20 && panneau.offsetHeight > hauteurNormale() * 0.6) panneau.style.height = hauteurNormale() + "px";
    else fermerEnGlissant();
  };
  panneau.addEventListener("pointerup", lacher);
  panneau.addEventListener("pointercancel", lacher);

  // « Gérer » : sélection de plusieurs stickers (supprimer, favoris, pack). On en sort en quittant l'onglet ou en fermant le panneau.
  function quitterGestion() {
    if (!autocollants) return;
    autocollants.quitter();
    entete.hidden = false;
  }
  function montrer(type) {   // "emojis", "stickers" ou "gif"
    const stk = type !== "emojis";
    if (!stk) quitterGestion();
    eff.hidden = stk; gerer.hidden = !stk;
    defile.hidden = onglets.hidden = stk;
    autocollants.element.hidden = !stk;
    segEmojis.setAttribute("aria-pressed", String(!stk));
    segStickers.setAttribute("aria-pressed", String(type === "stickers"));
    segGif.setAttribute("aria-pressed", String(type === "gif"));
    gerer.setAttribute("aria-label", type === "gif" ? "Gérer les GIF" : "Gérer les stickers");
    if (stk) {
      autocollants.choisirType(type === "gif");
      quitterGestion();
      autocollants.afficher();
    }
  }
  if (autocollants) {
    panneau.append(autocollants.element);
    segStickers.addEventListener("click", () => montrer("stickers"));
    segGif.addEventListener("click", () => montrer("gif"));
    segEmojis.addEventListener("click", () => montrer("emojis"));
    // V0.19.14 : en gestion, les actions PRENNENT la place de l'en-tête (Emojis / Stickers / GIF) ; « × » à gauche pour fermer.
    const croix = el("button", { type: "button", "aria-label": "Fermer la sélection", text: "✕", onclick: quitterGestion });
    autocollants.barre.prepend(croix);
    panneau.insertBefore(autocollants.barre, entete);
    gerer.addEventListener("click", () => { entete.hidden = autocollants.basculer(); });
  }

  // Effacer : un appui = un caractère ; appui prolongé = répétition (comme le clavier).
  let delai = 0, boucle = 0;
  const arreter = () => { clearTimeout(delai); clearInterval(boucle); delai = boucle = 0; };
  eff.addEventListener("pointerdown", (e) => {
    e.preventDefault();
    arreter();
    effacer(champ);
    delai = setTimeout(() => { boucle = setInterval(() => effacer(champ), 70); }, 380);
  });
  for (const ev of ["pointerup", "pointercancel", "pointerleave"]) eff.addEventListener(ev, arreter);
  eff.addEventListener("click", (e) => { if (e.detail === 0) effacer(champ); });   // clavier / lecteur d'écran

  const garderFocus = (e) => e.preventDefault();   // le champ garde le focus : le curseur reste, rien ne saute

  function majBouton() {
    bouton.innerHTML = ouvert ? ICONE_CLAVIER : ICONE_AUTOCOLLANT;
    bouton.setAttribute("aria-label", ouvert ? "Clavier" : "Emojis");
    bouton.setAttribute("aria-expanded", String(ouvert));
  }

  function construire() {
    if (construit) return;
    construit = true;
    for (const [id, icone, nom, emojis] of CATEGORIES) {
      const grille = el("div", { class: "emoji-grille" });
      grille.append(...emojis.map((e) => el("button", { type: "button", "data-e": e, text: e })));
      const s = el("section", { "data-id": id, "aria-label": nom }, el("h3", { text: nom }), grille);
      sections.set(id, s);
      defile.append(s);
      const t = el("button", { type: "button", "data-id": id, "aria-label": nom, title: nom, "aria-pressed": "false",
        onclick: () => aller(id) });
      t.innerHTML = icone;
      tabs.set(id, t);
      onglets.append(t);
    }
  }

  function majRecents() {
    const r = lireRecents();
    const s = sections.get("recents");
    s.querySelector(".emoji-grille").replaceChildren(...r.map((e) => el("button", { type: "button", "data-e": e, text: e })));
    s.hidden = !r.length;
    tabs.get("recents").hidden = !r.length;
  }

  let verrou = 0;   // pendant un défilement doux, l'onglet visé reste actif (pas de clignotement)
  function aller(id, doux = true) {
    const haut = sections.get(id).offsetTop;
    activer(id);
    if (doux && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
      verrou = performance.now() + 700;
      defile.scrollTo({ top: haut, behavior: "smooth" });
    } else { verrou = 0; defile.scrollTop = haut; }
  }
  function activer(id) {
    for (const [i, t] of tabs) t.setAttribute("aria-pressed", String(i === id));
  }
  let attente = 0;
  defile.addEventListener("scroll", () => {
    if (attente || performance.now() < verrou) return;
    attente = requestAnimationFrame(() => {
      attente = 0;
      let courant = null;
      for (const [id, s] of sections) if (!s.hidden && s.offsetTop <= defile.scrollTop + 12) courant = id;
      if (courant) activer(courant);
    });
  }, { passive: true });

  defile.addEventListener("click", (e) => {
    const b = e.target.closest("button[data-e]");
    if (!b) return;
    if (inserer(champ, b.dataset.e)) noterRecent(b.dataset.e);   // le panneau reste ouvert, comme dans WhatsApp
  });

  // Hauteur du panneau = hauteur du clavier de l'appareil (mesurée quand il s'ouvre, mémorisée ensuite).
  const appliquerHauteur = (h) => document.documentElement.style.setProperty("--h-clavier", h + "px");   // partagée avec le panneau des pièces jointes
  appliquerHauteur(lireHauteur());
  window.visualViewport?.addEventListener("resize", () => {
    if (ouvert || document.activeElement !== champ) return;
    const h = Math.round(window.innerHeight - window.visualViewport.height - window.visualViewport.offsetTop);   // V0.11 : sans le décalage de page d'iOS
    if (h < 220 || h > 440) return;
    try { localStorage.setItem(CLE_HAUTEUR, String(h)); } catch { /* ignoré */ }
    appliquerHauteur(h);
  });

  function ouvrir() {
    construire();
    majRecents();
    remettreTaille();
    ouvert = true;
    majBouton();
    // V0.16.1 : fermeture COMPLÈTE de la saisie : le clavier se masque et le curseur disparaît (plus de champ actif).
    // Les emojis s'insèrent quand même à la place du curseur : le champ retient sa position même sans focus.
    const afficher = () => {
      panneau.classList.remove("reserve");
      panneau.hidden = false;
      document.body.classList.add("emojis-ouverts");
      const r = lireRecents().length;
      aller(r ? "recents" : "visages", false);
    };
    // V0.16.2 / V0.16.3 : le panneau n'apparaît qu'une fois le clavier refermé (jamais les deux ensemble), et la barre
    // de saisie ne bouge pas : mise en page figée pendant le départ du clavier, puis panneau + déblocage dans la même image.
    if (document.activeElement === champ && tactile()) {
      figerSaisie();
      champ.blur();
      apresFermetureClavier(() => { if (ouvert) afficher(); libererSaisie(); });
    } else { champ.blur(); afficher(); }
  }
  // clavier : on redonne le clavier (bouton) ; attendre : le champ vient d'être touché, le clavier arrive.
  // V0.16.2 : dans tous les cas le panneau disparaît AU MÊME INSTANT (jamais affiché en même temps que le clavier).
  function fermer({ clavier = false, attendre = false } = {}) {
    if (!ouvert) return;
    ouvert = false;
    majBouton();
    const retirer = () => {
      quitterGestion();
      remettreTaille();
      panneau.classList.remove("reserve");
      panneau.hidden = true;
      document.body.classList.remove("emojis-ouverts");
    };
    if ((clavier || attendre) && tactile()) {
      // Le panneau se vide aussitôt (jamais affiché avec le clavier) mais GARDE sa place jusqu'à l'arrivée du clavier :
      // la barre de saisie reste où elle est, puis tout se libère dans la même image.
      figerSaisie();
      remettreTaille();
      panneau.classList.add("reserve");
      if (clavier) { champ.blur(); champ.focus(); }   // l'appui sur le bouton est un geste : le clavier s'ouvre
      apresOuvertureClavier(() => { if (!ouvert) retirer(); libererSaisie(); });
      return;
    }
    retirer();
    if (attendre) return;
    champ.blur();
    if (clavier) champ.focus();
  }

  (self.requestIdleCallback ?? ((f) => setTimeout(f, 400)))(() => construire());   // prêt avant le premier appui

  bouton.addEventListener("click", () => (ouvert ? fermer({ clavier: true }) : ouvrir()));
  bouton.addEventListener("pointerdown", garderFocus);
  panneau.addEventListener("pointerdown", garderFocus);
  champ.addEventListener("focus", () => fermer({ attendre: true }));   // toucher le champ = le clavier s'ouvre, le panneau se retire
  champ.addEventListener("click", () => { if (ouvert) fermer({ clavier: true }); });
  document.addEventListener("pointerdown", (e) => {
    if (ouvert && !panneau.contains(e.target) && !bouton.contains(e.target) && !e.target.closest(".composer, .stk-fiche, .stk-editeur, .msgs .bulle.sticker")) fermer();
  }, true);
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && ouvert) fermer(); });
  window.addEventListener("hashchange", () => fermer());
  couche(() => fermer(), () => ouvert, true);   // V0.16 : Retour referme le panneau (sans rouvrir le clavier)
  return { bouton, panneau, fermer };
}
