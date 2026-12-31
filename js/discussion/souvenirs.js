// Souvenirs : les photos de la discussion, regroupées par date, moments et envois.
import { el, toast, lireFavoris } from "../outils/ui.js";
import { couche } from "../outils/navigation.js";
import * as local from "../outils/local-db.js";
import * as fichiers from "./fichiers.js";
import * as stickers from "./stickers.js";
import * as photos from "./photos.js";
import { msgs, masques } from "./chat-partage.js";
import { ouvrirPhoto, cheminDe } from "./chat-bulles.js";
import { ouvrirVolet } from "./volet.js";
import { vignette } from "./chat-galeries.js";
import { allerAuMessage } from "./chat-actions.js";
import { CONVERSATION, naviguer } from "../outils/navigation.js";

const quand = (m) => new Date(m.created_at);
const nb = (l) => `${l.length} photo${l.length > 1 ? "s" : ""}`;
function grouper(liste, cle) {
  const g = new Map();
  for (const m of liste) { const c = cle(m); if (c) (g.get(c) || g.set(c, []).get(c)).push(m); }
  return [...g];
}
function saison(m) {
  const d = quand(m), i = Math.floor(((d.getMonth() + 1) % 12) / 3);
  const an = d.getFullYear() + (d.getMonth() === 11 ? 1 : 0);
  return `${["Hiver", "Printemps", "Été", "Automne"][i]} ${an}`;
}
// Même jour, les mois ou années précédents ; liste : [badge, photos], du plus ancien au plus récent écart.
function ceJourLa(tous) {
  const j = new Date();
  const ecart = (m) => (j.getFullYear() - quand(m).getFullYear()) * 12 + j.getMonth() - quand(m).getMonth();
  return grouper(tous.filter((m) => quand(m).getDate() === j.getDate() && ecart(m) > 0), ecart)
    .sort((a, b) => b[0] - a[0])
    .map(([n, l]) => [n % 12 ? `Il y a ${n} mois` : `Il y a ${n / 12} an${n > 12 ? "s" : ""}`, l]);
}
function envois(tous) {   // photos envoyées ensemble par la même personne (moins d'une minute d'écart)
  const g = [];
  for (const m of [...tous].sort((a, b) => quand(a) - quand(b))) {
    const d = g[g.length - 1], p = d?.[d.length - 1];
    if (p && p.sender_id === m.sender_id && quand(m) - quand(p) < 60000) d.push(m); else g.push([m]);
  }
  return g.filter((x) => x.length > 1).reverse();
}

async function lirePhotos() {
  const tous = new Map((await local.lireMessages({ limite: 100000 }).catch(() => [])).map((m) => [m.id, m]));
  for (const m of msgs.values()) tous.set(m.id, m);
  return [...tous.values()].filter((m) => {
    const c = cheminDe(m);
    return c && !m.supprime && !masques.has(m.id) && (!m.statut || m.statut === "ok") && !fichiers.documentDe(c) && !stickers.formeDe(c);
  }).sort((a, b) => quand(b) - quand(a));
}

function diaporama(liste) {
  const images = liste.filter((m) => !photos.estVideo(cheminDe(m))).reverse();
  if (!images.length) return toast("Aucune photo à faire défiler.", "info");
  let i = 0, minuteur = 0, ouvert = true;
  const scene = el("div", { class: "sv-diapo", role: "dialog", "aria-modal": "true", "aria-label": "Diaporama" });
  const fermer = () => { if (!ouvert) return; ouvert = false; clearTimeout(minuteur); removeEventListener("hashchange", fermer); scene.remove(); };
  async function suivante() {
    const url = await photos.urlPhoto(cheminDe(images[i++ % images.length]));
    if (!ouvert) return;
    if (url) {
      const img = el("img", { src: url, alt: "" });
      scene.append(img);
      img.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 700 });
      setTimeout(() => { while (scene.querySelectorAll("img").length > 1) scene.querySelector("img").remove(); }, 750);
    }
    minuteur = setTimeout(suivante, url ? 3500 : 300);
  }
  scene.append(el("button", { type: "button", class: "sv-fermer", "aria-label": "Fermer", text: "✕", onclick: fermer }));
  document.body.append(scene);
  addEventListener("hashchange", fermer);
  couche(fermer, () => ouvert);
  suivante();
}

export function ouvrirSouvenirs() {
  const { corps, tete, fermer } = ouvrirVolet("Souvenirs", { plein: true });
  const zone = el("div", { class: "sv" });
  let tous = null, onglet = "tout", ancien = false, groupe = null;
  const voir = (id) => { addEventListener("hashchange", () => setTimeout(() => allerAuMessage(id)), { once: true }); naviguer(CONVERSATION); };
  const ordre = (l) => (ancien ? [...l].reverse() : l);

  const observer = new IntersectionObserver((entrees) => {
    for (const e of entrees) {
      if (!e.isIntersecting) continue;
      observer.unobserve(e.target);
      vignette(e.target.dataset.chemin).then((u) => { if (u) e.target.src = u; }).catch(() => {});
    }
  });
  const image = (m) => { const i = el("img", { alt: "", draggable: "false" }); i.dataset.chemin = cheminDe(m); observer.observe(i); return i; };
  const ouvrirGroupe = (titre, liste) => {
    let ouvert = true;
    const retour = () => { if (!ouvert) return; ouvert = false; groupe = null; dessiner(); };
    groupe = { titre, liste, retour };
    couche(retour, () => ouvert && zone.isConnected);
    dessiner();
  };
  const carte = (titre, liste) => el("button", { type: "button", class: "sv-carte", onclick: () => ouvrirGroupe(titre, liste) },
    image(liste[0]), el("strong", { text: titre }), el("small", { text: nb(liste) }));
  const vedette = (badge, titre, liste) => el("div", { class: "sv-vedette" },
    el("button", { type: "button", class: "sv-image", "aria-label": `Voir : ${titre}`, onclick: () => ouvrirGroupe(titre, liste) }, image(liste[0]), el("span", { class: "sv-badge", text: badge })),
    el("button", { type: "button", class: "sv-lecture", "aria-label": "Lancer le diaporama", text: "▶", onclick: () => diaporama(liste) }),
    el("strong", { text: titre }), el("small", { text: `${nb(liste)} • Diaporama` }));
  const grille = (liste) => el("div", { class: "sv-grille" }, ...ordre(liste).map((m) =>
    el("button", { type: "button", class: "sv-tuile", "aria-label": "Voir la photo", onclick: () => ouvrirPhoto(m, fermer, [...liste].reverse(), voir) }, image(m))));
  const rangee = (titre, classe, contenu) => (contenu.length ? [el("h4", { text: titre }), el("div", { class: classe }, ...contenu)] : []);
  const vide = (texte) => el("p", { class: "volet-vide", text: texte });

  function dessiner() {
    observer.disconnect();
    onglets.hidden = Boolean(groupe);
    if (!tous) return;
    if (groupe) return zone.replaceChildren(
      el("div", { class: "sv-titre" }, el("button", { type: "button", text: "‹ Retour", onclick: groupe.retour }), el("h4", { text: groupe.titre })),
      grille(groupe.liste));
    if (!tous.length) return zone.replaceChildren(vide("Vos photos partagées apparaîtront ici."));
    const jour = ceJourLa(tous);
    const annees = ordre(grouper(tous, (m) => String(quand(m).getFullYear())));
    if (onglet === "jour") return zone.replaceChildren(...(jour.length ? jour.map(([b, l]) => vedette(b, "Ce jour-là", l)) : [vide("Aucune photo à cette date les mois ou années précédents.")]));
    if (onglet === "annees") return zone.replaceChildren(el("div", { class: "sv-cartes" }, ...annees.map(([a, l]) => carte(a, l))));
    if (onglet === "albums") {
      const l = ordre(envois(tous));
      return zone.replaceChildren(l.length ? el("div", { class: "sv-cartes" }, ...l.map((x) => carte(quand(x[0]).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" }), x))) : vide("Les photos envoyées ensemble forment un album."));
    }
    const moments = ordre(grouper(tous, saison));
    const fins = tous.filter((m) => [0, 6].includes(quand(m).getDay()));
    const favoris = tous.filter((m) => lireFavoris().has(cheminDe(m)));
    if (fins.length) moments.push(["Week-ends", fins]);
    if (favoris.length) moments.push(["Favoris", favoris]);
    // Sans « ce jour-là » : la dernière journée qui a des photos.
    const dernier = tous.filter((m) => quand(m).toDateString() === quand(tous[0]).toDateString());
    zone.replaceChildren(
      jour.length ? vedette(jour[0][0], "Ce jour-là", jour[0][1]) : vedette(quand(tous[0]).toLocaleDateString("fr-FR", { day: "numeric", month: "long" }), "Dernier souvenir", dernier),
      ...rangee("Moments forts", "sv-defile", moments.map(([t, l]) => carte(t, l))),
      ...rangee("Par année", "sv-pastilles", annees.map(([a, l]) => el("button", { type: "button", text: a, onclick: () => ouvrirGroupe(a, l) }))),
      el("h4", { text: "Souvenirs récents" }), grille(tous.slice(0, 30)));
  }

  const boutons = [["tout", "Tout"], ["jour", "Ce jour-là"], ["annees", "Années"], ["albums", "Albums"]].map(([cle, nom], i) =>
    el("button", { type: "button", role: "tab", "aria-selected": String(!i), text: nom, onclick: (e) => {
      for (const x of boutons) x.setAttribute("aria-selected", String(x === e.currentTarget));
      onglet = cle; dessiner();
    } }));
  const onglets = el("div", { class: "vg-onglets", role: "tablist" }, ...boutons);
  const outil = (classe, libelle, trace, faire) => {
    const b = el("button", { type: "button", class: `vg-outil ${classe}`, "aria-label": libelle, onclick: faire });
    b.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">${trace}</svg>`;
    return b;
  };
  tete.append(
    outil("vg-loupe", "Rechercher", '<circle cx="11" cy="11" r="6.500"/><path d="m16 16 4.500 4.500"/>', () => toast("Recherche : bientôt disponible", "info")),
    outil("vg-plus", "Inverser l’ordre", '<path d="M7 4v16m0 0-3-3m3 3 3-3M17 20V4m0 0-3 3m3-3 3 3"/>', () => { ancien = !ancien; toast(ancien ? "Plus anciens d’abord" : "Plus récents d’abord", "info"); dessiner(); }));
  zone.append(vide("Chargement…"));
  corps.append(onglets, zone);
  lirePhotos().then((l) => { tous = l; dessiner(); }, () => zone.replaceChildren(vide("Souvenirs indisponibles.")));
}
