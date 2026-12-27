// Fond de discussion (V0.19.5) : une photo de l'appareil, cadrée (zoom, rotation, assombrissement) puis gardée
// dans la base locale du compte. Rien n'est envoyé au serveur ; fonctionne hors ligne.
import { el, toast, boutonRetour } from "../outils/ui.js";
import { state } from "../outils/state.js";
import { couche } from "../outils/navigation.js";
import { elementMessage } from "./chat.js";
import { EXEMPLES } from "./theme-discussion.js";
import * as local from "../outils/local-db.js";
import { preparer, composer } from "./diaporama.js";
import { DEGRADES_ANIMES, MOTIFS, ANIMES, FORMES, degradePerso, animePerso } from "./fonds-motifs.js";

const CLE = "fond-discussion";
let adresse = null;

function poser(blob, noir = 0) {
  if (adresse) URL.revokeObjectURL(adresse);
  adresse = blob ? URL.createObjectURL(blob) : null;
  const racine = document.documentElement.style;
  if (adresse) racine.setProperty("--fond-chat", `${noir ? `linear-gradient(rgba(0,0,0,${noir}), rgba(0,0,0,${noir})), ` : ""}url("${adresse}")`); else racine.removeProperty("--fond-chat");
}

export const aUnFond = () => Boolean(adresse);
export async function appliquerFond() { poser(await local.lireMeta(CLE), (await local.lireMeta("fond-noir")) || 0); }   // à chaque ouverture du compte
const change = () => window.dispatchEvent(new CustomEvent("onlyus:theme", { detail: { fond: true } }));
export async function retirerFond() { await local.ecrireMeta(CLE, null); await local.ecrireMeta("fond-choix", null); poser(null); change(); }

const champ = typeof document === "undefined" ? null : el("input", { type: "file", accept: "image/*", hidden: true });
const HISTORIQUE = "fonds", CHOIX = "fond-choix", MAX_FONDS = 10;
const COULEURS = ["#0b141a", "#111b3d", "#14432f", "#5b1a2e", "#3b1d5e", "#0e5a6b", "#1d4ed8", "#7c2d12"];
const PASTELS = ["#ffd6e0", "#ffe5c2", "#fff3b8", "#d8f5d0", "#cdeffd", "#d9dcff", "#efd9ff", "#f4ece1"];
// Dégradés : deux couleurs, puis une seule couleur qui s'éclaircit.
const DEGRADES = [["#ff7e5f", "#feb47b"], ["#6a11cb", "#2575fc"], ["#ec4899", "#8b5cf6"], ["#0f766e", "#84cc16"], ["#0f2027", "#2c5364"],
  ["#1d4ed8", "#dbeafe"], ["#be123c", "#ffe4e6"], ["#15803d", "#dcfce7"], ["#6d28d9", "#ede9fe"],
  ["#a1c4fd", "#c2e9fb"], ["#fbc2eb", "#a6c1ee"], ["#ffecd2", "#fcb69f"], ["#d4fc79", "#96e6a1"], ["#30cfd0", "#330867"], ["#f093fb", "#f5576c"], ["#232526", "#414345"], ["#f6d365", "#fda085"]];
const enJpeg = (c) => new Promise((r) => c.toBlob(r, "image/jpeg", 0.85));

/** Ouvre la galerie puis l'écran de cadrage. apres() est appelé quand le fond a été enregistré. */
export function choisirFond(apres) {
  document.body.append(champ);
  champ.value = "";
  champ.onchange = async () => {
    const fichier = champ.files[0];
    if (!fichier) return;
    if (await estAnimee(fichier)) {
      if (fichier.size > 8 * 1024 * 1024) return toast("Photo animée trop lourde (8 Mo au maximum).", "erreur");
      return apercu(fichier, { id: String(Date.now()), anime: true, source: fichier, apercu: fichier }, apres);
    }
    try { const image = await reduire(fichier); editer(image, apres, { source: await enJpeg(image) }); }
    catch { toast("Cette image ne peut pas être lue.", "erreur"); }
  };
  champ.click();
}

async function estAnimee(f) {
  if (f.type === "image/gif") return true;
  return f.type === "image/webp" && (await f.slice(0, 64).text()).includes("ANIM");
}

const bulles = () => {
  const base = { statut: "ok", supprime: false, media: null, reply_to: null, created_at: new Date().toISOString(), lu: true, distribue: true };
  return el("ul", { class: "msgs", "aria-hidden": "true" }, ...EXEMPLES.map((body, i) => elementMessage({ ...base, id: `fond-${i}`, body, sender_id: i % 2 ? state.me.id : "apercu-autre" })));
};

// ouvert depuis la discussion, chaque écran du fond s'affiche DANS la fenêtre Thème.
const zone = () => document.querySelector(".fenetre-theme.visible .fenetre-panneau") || document.body;

// Aperçu avant validation. blob null = « Par défaut ».
function apercu(blob, fiche, apres) {
  let noir = fiche.noir || 0;
  let u = blob && URL.createObjectURL(blob);
  const ombre = el("div", { class: "fond-ombre" });
  const teinter = () => { ombre.style.opacity = noir; };
  const fermer = () => { ecran.remove(); if (u) URL.revokeObjectURL(u); removeEventListener("hashchange", fermer); };
  const curseur = el("input", { type: "range", min: "0", max: "100", value: String(Math.round(noir * 100)), "aria-label": "Assombrir le fond",
    oninput: () => { noir = curseur.value / 100; teinter(); } });
  // Diaporama : réglage de la durée de chaque photo
  let duree = fiche.diapo?.duree, reglage = null;
  if (fiche.diapo) {
    const texte = el("span", { text: `${duree} s par photo` });
    const choix = el("input", { type: "range", min: "3", max: "30", value: String(duree), "aria-label": "Durée de chaque photo",
      oninput: () => { duree = Number(choix.value); texte.textContent = `${duree} s par photo`; },
      onchange: () => {
        blob = composer(fiche.diapo.photos, duree);
        URL.revokeObjectURL(u); u = URL.createObjectURL(blob);
        ecran.querySelector(".fond-image").src = u;
      } });
    reglage = el("div", { class: "fond-duree" }, texte, choix);
  }
  const valider = el("button", { type: "button", class: "btn btn-principal", text: "✓ Valider", onclick: async () => {
    valider.disabled = true;
    if (!blob) await retirerFond();
    else if (!(await enregistrer(blob, { ...fiche, noir, ...(fiche.diapo ? { source: blob, apercu: blob, diapo: { photos: fiche.diapo.photos, duree } } : {}) }))) { valider.disabled = false; return toast("Le fond n'a pas pu être enregistré sur cet appareil.", "erreur"); }
    fermer(); apres();
  } });
  const scene = el("div", { class: blob ? "fond-scene" : "fond-scene fond-blanc" }, u ? el("img", { class: "fond-image", src: u, alt: "" }) : null, ombre, bulles(), blob ? el("div", { class: "fond-noir" }, el("span", { text: "Assombrir" }), curseur) : null);
  const ecran = el("div", { class: "fond-editeur", role: "dialog", "aria-modal": "true", "aria-label": "Aperçu du fond" },
    el("header", { class: "fond-tete" }, boutonRetour("Quitter sans enregistrer", () => fermer()), el("div", { class: "fond-boutons" }, valider)), reglage, scene);
  teinter();
  zone().append(ecran);
  couche(fermer, () => ecran.isConnected);
  addEventListener("hashchange", fermer);
}

// Teintes douces proposées, et conversions pour les curseurs (teinte, intensité, clarté).
const TEINTES = ["#8ec5fc", "#a8d8ea", "#b5e8d5", "#cdeac0", "#fff1a8", "#ffd6a5", "#f6b8c8", "#e7c6ff", "#bdb2ff", "#f3ece2", "#34495e", "#1f2a44"];
function versHex(t, i, c) {
  const s = i / 100, l = c / 100, a = s * Math.min(l, 1 - l);
  const canal = (n) => { const k = (n + t / 30) % 12; return Math.round(255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)))).toString(16).padStart(2, "0"); };
  return `#${canal(0)}${canal(8)}${canal(4)}`;
}
function versTsl(hex) {
  const [r, v, b] = [1, 3, 5].map((n) => parseInt(hex.slice(n, n + 2), 16) / 255);
  const max = Math.max(r, v, b), min = Math.min(r, v, b), d = max - min, l = (max + min) / 2;
  const t = !d ? 0 : max === r ? ((v - b) / d + 6) % 6 : max === v ? (b - r) / d + 2 : (r - v) / d + 4;
  return [Math.round(t * 60), Math.round(d ? (d / (1 - Math.abs(2 * l - 1))) * 100 : 0), Math.round(l * 100)];
}

// Palette : une ou deux couleurs, avec aperçu. dessin(a, b, forme) pour les fonds animés personnalisés.
function palette(nombre, suite, dessin, formes = []) {
  const couleurs = ["#8ec5fc", "#f6b8c8"].slice(0, nombre);
  let actif = 0;
  const choixForme = formes.length ? el("select", { class: "fond-forme", "aria-label": "Forme" }, ...formes.map((f) => el("option", { value: f, text: f }))) : null;
  const vue = el("div", { class: "fond-apercu" });
  const valeurs = () => [couleurs[0], couleurs[1] ?? couleurs[0], choixForme?.value];
  let u = null;
  const peindre = () => {
    const [a, b, f] = valeurs();
    if (u) URL.revokeObjectURL(u);
    u = dessin ? URL.createObjectURL(new Blob([dessin(a, b, f)], { type: "image/svg+xml" })) : null;
    vue.style.background = u ? `url("${u}") center / cover` : `linear-gradient(170deg, ${a}, ${b})`;
  };
  choixForme?.addEventListener("change", peindre);

  const onglets = couleurs.map((_, n) => el("button", { type: "button", class: "coul-onglet", onclick: () => { actif = n; refleter(); } },
    el("i"), el("span", { text: nombre > 1 ? `Couleur ${n + 1}` : "Couleur" })));
  const teintes = TEINTES.map((c) => {
    const b = el("button", { type: "button", class: "coul-pastille", "aria-label": `Teinte ${c}`, onclick: () => { couleurs[actif] = c; refleter(); } });
    b.style.background = c;
    return b;
  });
  const curseurs = [["Teinte", 360], ["Intensité", 100], ["Clarté", 100]].map(([nom, max]) =>
    el("input", { type: "range", class: "coul-curseur", min: "0", max: String(max), "aria-label": nom,
      oninput: () => { couleurs[actif] = versHex(...curseurs.map((c) => Number(c.value))); refleter(false); } }));
  const fins = el("div", { class: "coul-fins", hidden: true }, ...curseurs.map((c) => el("label", {}, el("span", { text: c.getAttribute("aria-label") }), c)));
  function refleter(replacer = true) {
    onglets.forEach((o, n) => { o.setAttribute("aria-pressed", String(n === actif)); o.firstChild.style.background = couleurs[n]; });
    teintes.forEach((b, n) => b.setAttribute("aria-pressed", String(TEINTES[n] === couleurs[actif])));
    if (replacer) versTsl(couleurs[actif]).forEach((v, n) => { curseurs[n].value = String(v); });
    const [t, i, c] = curseurs.map((x) => Number(x.value));
    curseurs[0].style.background = `linear-gradient(90deg, ${[0, 60, 120, 180, 240, 300, 360].map((h) => versHex(h, 70, 70)).join(",")})`;
    curseurs[1].style.background = `linear-gradient(90deg, ${versHex(t, 0, c)}, ${versHex(t, 100, c)})`;
    curseurs[2].style.background = `linear-gradient(90deg, #000, ${versHex(t, i, 50)}, #fff)`;
    peindre();
  }
  const fermer = () => { boite.remove(); if (u) URL.revokeObjectURL(u); removeEventListener("hashchange", fermer); };
  const boite = el("div", { class: "fond-palette", role: "dialog", "aria-modal": "true", "aria-label": "Choisir des couleurs" },
    el("div", {}, vue, el("div", { class: "coul-onglets" }, ...onglets), el("div", { class: "coul-grille" }, ...teintes),
      el("button", { type: "button", class: "lien", text: "Personnalisé", onclick: () => { fins.hidden = !fins.hidden; } }), fins, choixForme,
      el("button", { type: "button", class: "btn btn-principal", text: "Suivant", onclick: () => { const v = valeurs(); fermer(); suite(...v); } }),
      el("button", { type: "button", class: "btn btn-secondaire", text: "Annuler", onclick: fermer })));
  refleter();
  zone().append(boite);
  couche(fermer, () => boite.isConnected);
  addEventListener("hashchange", fermer);
}

function choisirDiaporama(apres) {
  const entree = el("input", { type: "file", accept: "image/*", multiple: true });
  entree.addEventListener("change", async () => {
    const fichiers = [...entree.files];
    if (fichiers.length < 2 || fichiers.length > 8) return toast("Choisissez de 2 à 8 photos.", "erreur");
    try {
      const photos = [];
      for (const f of fichiers) photos.push(await preparer(f));
      const blob = composer(photos, 8);
      apercu(blob, { id: String(Date.now()), anime: true, source: blob, apercu: blob, diapo: { photos, duree: 8 } }, apres);
    } catch { toast("Une de ces images ne peut pas être lue.", "erreur"); }
  });
  entree.click();
}

/** Garde le fond (actif + liste des récents avec son cadrage, pour pouvoir le réajuster). */
async function enregistrer(blob, fiche) {
  if (!blob || (await local.ecrireMeta(CLE, blob)) === null) return false;
  const voile = fiche.anime || fiche.voile ? fiche.noir || 0 : 0;
  await local.ecrireMeta("fond-noir", voile);
  if (fiche.teinte) { await local.ecrireMeta(CHOIX, fiche.id); poser(blob, voile); change(); return true; }   // les couleurs ne vont pas dans les récents
  const liste = (await local.lireMeta(HISTORIQUE)) || [];
  const rang = liste.findIndex((f) => f.id === fiche.id);
  if (rang >= 0) liste[rang] = fiche; else liste.push(fiche);
  await local.ecrireMeta(HISTORIQUE, liste.slice(-MAX_FONDS));
  await local.ecrireMeta(CHOIX, fiche.id);
  poser(blob, voile);
  change();
  return true;
}

// Une couleur ou un dégradé devient une image, réglée dans le même écran qu'une photo avant d'être validée.
function choisirTeinte([haut, bas = haut], cle, apres) {
  const c = el("canvas", { width: 1080, height: 2340 }), g = c.getContext("2d");
  const d = g.createLinearGradient(0, 0, c.width * 0.35, c.height);
  d.addColorStop(0, haut); d.addColorStop(1, bas);
  g.fillStyle = d; g.fillRect(0, 0, c.width, c.height);
  editer(c, apres, { id: cle, teinte: true });
}

/** Écran « Fond » : récents + galerie, couleurs, dragées. */
export async function ouvrirFonds(apres, dans) {   // dans(galerie, nettoyer) : affichage dans la fenêtre de la discussion
  const corps = el("div", { class: "fonds-corps" });
  let adresses = [];   // récents (renouvelées à chaque affichage)
  const fixes = [];    // dessins (gardées tant que l'écran est ouvert)
  const marquer = (b, id) => { b.dataset.choix = id; return b; };
  const liberer = () => { adresses.forEach(URL.revokeObjectURL); adresses = []; };
  const fermer = () => { ecran.remove(); liberer(); fixes.forEach(URL.revokeObjectURL); removeEventListener("hashchange", fermer); apres(); };   // le menu Thème se met à jour à la fermeture
  // Mini écran avec des bulles vides.
  const vignette = (nom, choisi, clic, fond) => {
    const b = el("button", { type: "button", class: "fonds-ecran", "aria-label": nom, "aria-pressed": String(choisi), onclick: clic },
      ...[1, 2, 3, 4].map((n) => el("span", { class: n % 2 ? "bulle-vide" : "bulle-vide moi-vide", "aria-hidden": "true" })));
    if (fond) b.style.background = fond;
    return b;
  };
  const rangee = (titre, ...tuiles) => el("section", {}, el("h3", { text: titre }), el("div", { class: "fonds-rangee" }, ...tuiles));
  async function afficher() {
    const actif = await local.lireMeta(CLE);
    let liste = (await local.lireMeta(HISTORIQUE)) || [];
    let choix = await local.lireMeta(CHOIX);
    if (actif && !choix && !liste.length) {   // fond choisi avant cette version : on le garde dans les récents
      liste = [{ id: "ancien", source: actif, apercu: actif }]; choix = "ancien";
      await local.ecrireMeta(HISTORIQUE, liste); await local.ecrireMeta(CHOIX, choix);
    }
    liberer();
    const recents = liste.map((f, i) => {
      const u = URL.createObjectURL(f.apercu); adresses.push(u);
      return marquer(vignette(`Ma photo ${i + 1} : ajuster`, false, async () => {
        if (f.anime) return apercu(f.source, f, rafraichir);
        try { editer(await reduire(f.source), rafraichir, f); } catch { toast("Cette image ne peut pas être lue.", "erreur"); }
      }, `url("${u}") center / cover`), f.id);
    });
    const plus = el("button", { type: "button", class: "fonds-ecran fonds-plus", "aria-label": "Choisir une photo dans la galerie", onclick: () => choisirFond(rafraichir) });
    plus.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5h16v14H4zM4 16l5-5 4 4 3-3 4 4M15 9h.01"/></svg><b>+</b>';
    const teinte = (t) => {
      const cle = t.join(">");
      return marquer(vignette(t.length > 1 ? `Dégradé ${cle}` : `Couleur ${cle}`, false, () => choisirTeinte(t, cle, rafraichir),
        t.length > 1 ? `linear-gradient(170deg, ${t[0]}, ${t[1]})` : t[0]), cle);
    };
    const perso = (nombre, clic) => el("button", { type: "button", class: "fonds-ecran fonds-plus", onclick: clic }, el("b", { text: nombre }));
    // Fonds dessinés : aperçu puis validation
    const dessin = ([id, code]) => {
      const blob = new Blob([code], { type: "image/svg+xml" }), u = URL.createObjectURL(blob); fixes.push(u);
      return marquer(vignette(`Fond ${id}`, false, () => apercu(blob, { id, teinte: true, voile: true }, rafraichir), `url("${u}") center / cover`), id);
    };
    const teinteUnie = (a, b) => choisirTeinte(a === b ? [a] : [a, b], a === b ? a : `${a}>${b}`, rafraichir);
    const animePar = (code, id) => apercu(new Blob([code], { type: "image/svg+xml" }), { id, teinte: true, voile: true }, rafraichir);
    const rangeeRecents = rangee("Récents", ...recents, plus, el("button", { type: "button", class: "fonds-ecran fonds-plus", onclick: () => choisirDiaporama(rafraichir) }, el("b", { text: "Diaporama" })));
    if (corps.firstChild) {
      const ancienne = corps.firstChild.querySelector(".fonds-rangee"), x = ancienne.scrollLeft;
      corps.firstChild.replaceWith(rangeeRecents);
      rangeeRecents.querySelector(".fonds-rangee").scrollLeft = x;
    } else {
      const parDefaut = marquer(vignette("Par défaut", false, () => apercu(null, {}, rafraichir), "#fff"), "defaut");
      corps.append(rangeeRecents,
        rangee("Couleurs", parDefaut, ...[...COULEURS, ...PASTELS].map((c) => teinte([c])), perso("Plus", () => palette(1, teinteUnie))),
        rangee("Dégradés", ...DEGRADES.map(teinte), perso("Personnalisé", () => palette(2, teinteUnie))),
        rangee("Dégradés animés", ...DEGRADES_ANIMES.map(dessin), perso("Personnalisé", () => palette(2, (a, b) => animePar(degradePerso(a, b), `pd:${a}:${b}`), degradePerso))),
        rangee("Motifs", ...MOTIFS.map(dessin)),
        rangee("Animés", ...ANIMES.map(dessin), perso("Personnalisé", () => palette(2, (a, b, f) => animePar(animePerso(a, b, f), `pa:${a}:${b}:${f}`), animePerso, Object.keys(FORMES)))));
    }
    const coche = actif ? choix : "defaut";
    for (const v of corps.querySelectorAll("[data-choix]")) v.setAttribute("aria-pressed", String(v.dataset.choix === coche));
  }
  const rafraichir = () => afficher();
  const ecran = el("div", { class: "fonds-ecran-page", role: "dialog", "aria-modal": "true", "aria-label": "Fond de discussion" },
    el("header", { class: "fond-tete" }, boutonRetour("Retour", () => fermer()), el("strong", { text: "Fond" }), el("span")), corps);
  if (dans) dans(corps, () => { liberer(); fixes.forEach(URL.revokeObjectURL); });
  else {
    document.body.append(ecran);
    couche(fermer, () => ecran.isConnected);
    addEventListener("hashchange", fermer);
  }
  await afficher();
}

// Les très grandes photos rendraient le zoom saccadé : 2400 px au plus.
async function reduire(fichier) {
  const img = await createImageBitmap(fichier, { imageOrientation: "from-image" });
  const k = Math.min(1, 2400 / Math.max(img.width, img.height));
  const c = document.createElement("canvas");
  c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
  c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
  img.close();
  return c;
}

function editer(image, apres, fiche) {
  let { quarts = 0, zoom = 1, x = 0, y = 0, noir = 0 } = fiche;
  const toile = el("canvas", { "aria-label": "Photo : glisser pour déplacer, pincer pour zoomer" });

  // La toile EST le résultat : ce qu'on voit est exactement ce qui est enregistré.
  const dessiner = () => {
    const L = toile.clientWidth, H = toile.clientHeight, d = Math.min(devicePixelRatio || 1, 3);
    if (!L || !H) return;
    if (toile.width !== Math.round(L * d)) toile.width = Math.round(L * d);
    if (toile.height !== Math.round(H * d)) toile.height = Math.round(H * d);
    const [l, h] = quarts % 2 ? [image.height, image.width] : [image.width, image.height];
    const e = Math.max(L / l, H / h) * zoom;
    const mx = (l * e - L) / 2, my = (h * e - H) / 2;   // la photo couvre toujours tout l'écran
    x = Math.max(-mx, Math.min(mx, x)); y = Math.max(-my, Math.min(my, y));
    const g = toile.getContext("2d");
    g.setTransform(d, 0, 0, d, 0, 0);
    g.translate(L / 2 + x, H / 2 + y); g.rotate(quarts * Math.PI / 2); g.scale(e, e);
    g.drawImage(image, -image.width / 2, -image.height / 2);
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.fillStyle = `rgba(0,0,0,${noir})`; g.fillRect(0, 0, toile.width, toile.height);
  };

  // Un doigt : déplacer. Deux doigts : zoomer autour du point pincé.
  const doigts = new Map();
  const centre = () => {
    const p = [...doigts.values()], r = toile.getBoundingClientRect();
    const [a, b = a] = p;
    return { x: (a.x + b.x) / 2 - r.left - r.width / 2, y: (a.y + b.y) / 2 - r.top - r.height / 2, ecart: Math.hypot(a.x - b.x, a.y - b.y) };
  };
  toile.addEventListener("pointerdown", (ev) => {
    if (doigts.size >= 2) return;
    toile.setPointerCapture(ev.pointerId); doigts.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
  });
  toile.addEventListener("pointermove", (ev) => {
    if (!doigts.has(ev.pointerId)) return;
    const avant = centre();
    doigts.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
    const apresC = centre();
    const voulu = avant.ecart ? Math.max(1, Math.min(5, zoom * apresC.ecart / avant.ecart)) : zoom;
    const k = voulu / zoom;
    x = apresC.x + (x - avant.x) * k; y = apresC.y + (y - avant.y) * k; zoom = voulu;
    dessiner();
  });
  for (const n of ["pointerup", "pointercancel"]) toile.addEventListener(n, (ev) => doigts.delete(ev.pointerId));

  const base = { statut: "ok", supprime: false, media: null, reply_to: null, created_at: new Date().toISOString(), lu: true, distribue: true };
  const exemples = EXEMPLES.map((body, i) => elementMessage({ ...base, id: `fond-${i}`, body, sender_id: i % 2 ? state.me.id : "apercu-autre" }));

  const fermer = () => { ecran.remove(); removeEventListener("resize", dessiner); removeEventListener("hashchange", fermer); };
  const valider = el("button", { type: "button", class: "btn btn-principal", text: "✓ Valider", onclick: () => {
    valider.disabled = true;
    toile.toBlob(async (blob) => {
      const garde = blob && await enregistrer(blob, { id: fiche.id || String(Date.now()), teinte: fiche.teinte, source: fiche.source, apercu: blob, quarts, zoom, x, y, noir });
      if (!garde) {
        valider.disabled = false;
        return toast("Le fond n'a pas pu être enregistré sur cet appareil.", "erreur");
      }
      fermer(); apres();
    }, "image/jpeg", 0.85);
  } });
  const curseur = el("input", { type: "range", min: "0", max: "100", value: String(Math.round(noir * 100)), "aria-label": "Assombrir le fond",
    oninput: () => { noir = curseur.value / 100; dessiner(); } });
  // « Pivoter » et « Valider » en haut à droite ; en bas, seulement le curseur posé sur la photo.
  const pivoter = el("button", { type: "button", class: "btn btn-secondaire", text: "⟳ Pivoter", onclick: () => { quarts = (quarts + 1) % 4; x = y = 0; dessiner(); } });
  const ecran = el("div", { class: "fond-editeur", role: "dialog", "aria-modal": "true", "aria-label": "Fond de discussion" },
    el("header", { class: "fond-tete" }, boutonRetour("Quitter sans enregistrer", () => fermer()), el("div", { class: "fond-boutons" }, pivoter, valider)),
    el("div", { class: "fond-scene" }, toile, el("ul", { class: "msgs", "aria-hidden": "true" }, ...exemples), el("div", { class: "fond-noir" }, el("span", { text: "Assombrir" }), curseur)));
  zone().append(ecran);
  couche(fermer, () => ecran.isConnected);
  addEventListener("resize", dessiner);
  addEventListener("hashchange", fermer);
  dessiner();
}
