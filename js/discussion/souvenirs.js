// Accueil « Souvenirs » et « Musique » : même page, avec deux vues (tout / Collection) et un bouton d’envoi.
import { el, toast, heure, lireFavoris, basculerFavoris, boutonRetour, telechargerFichiers } from "../outils/ui.js";
import { couche } from "../outils/navigation.js";
import { lireHistorique, versMessage } from "./historique.js";
import * as fichiers from "./fichiers.js";
import * as stickers from "./stickers.js";
import * as photos from "./photos.js";
import { ouvrirPhoto, cheminDe, rendre } from "./chat-bulles.js";
import { selectionner, supprimerSelection, quitterSelection } from "./chat-actions.js";
import { fusionnerLocal } from "./chat-donnees.js";
import { msgs } from "./chat-partage.js";
import * as menus from "./message-menu.js";
import { ouvrirVolet } from "./volet.js";
import { surcouche, boutonIcone, svg } from "./surcouche.js";
import * as local from "../outils/local-db.js";
import { state } from "../outils/state.js";
import { ouvrirLecteur } from "./lecteur.js";
import { envoyerPhotos, envoyerFichiers } from "./chat-envoi.js";
import { ecranEnvoi } from "./envoi-fichiers.js";
import { vignette, touchable, troisPoints, ICONES } from "./chat-galeries.js";

const quand = (m) => new Date(m.created_at);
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

const lireMedias = async (musique) => (await lireHistorique()).filter((m) => {
  const c = cheminDe(m);
  if (!c) return false;
  return musique ? Boolean(fichiers.documentDe(c)?.audio) : !fichiers.documentDe(c) && !stickers.formeDe(c);
});
// Épingles communes, relues sur l'appareil (la discussion n'est pas forcément ouverte).
async function lireEpinglees() {
  const [epingles, actions] = await Promise.all([local.lireEpingles(), local.lireActions()]);
  const ids = new Set(epingles.filter((e) => e.pinned).map((e) => e.message_id));
  for (const a of actions) if (a.type === "pin") { if (a.valeur) ids.add(a.message_id); else ids.delete(a.message_id); }
  return ids;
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

// Suppression comme dans la discussion. Un message ancien, pas encore affiché, est chargé le temps de l'opération.
async function supprimerMessages(liste) {
  const ajoutes = liste.filter((m) => fusionnerLocal(m)).map((m) => m.id);
  for (const m of liste) selectionner(m.id);
  await supprimerSelection();
  quitterSelection();
  if (!ajoutes.length) return;
  for (const id of ajoutes) msgs.delete(id);
  rendre({ conserverPosition: true });
}

const NOTE = '<path d="M9 18V5l11-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="17" cy="16" r="3"/>';
const COEUR = '<path d="M12 20S4 15 4 9.5A4.5 4.5 0 0 1 12 7a4.5 4.5 0 0 1 8 2.5C20 15 12 20 12 20z"/>';
// Emblèmes des cartes « Favoris » et « Épinglés ».
const embleme = (id, clair, fonce, dessin) => `<svg viewBox="0 0 120 80" aria-hidden="true"><defs><linearGradient id="${id}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${clair}"/><stop offset="1" stop-color="${fonce}"/></linearGradient></defs>
<circle cx="60" cy="40" r="37" fill="url(#${id})" opacity=".14"/><circle cx="60" cy="40" r="28" fill="url(#${id})"/><circle cx="60" cy="40" r="24" fill="none" stroke="#fff" stroke-opacity=".45"/>${dessin}
<path fill="${fonce}" d="M18 14l2.500 6.500L27 23l-6.500 2.500L18 32l-2.500-6.500L9 23l6.500-2.500zM101 50l2 5 5 2-5 2-2 5-2-5-5-2 5-2z"/><circle cx="100" cy="18" r="3" fill="${clair}"/><circle cx="21" cy="62" r="2.500" fill="${clair}"/></svg>`;
const EMBLEME_FAVORIS = embleme("am-gf", "#ff8fb1", "#e11d65", '<path fill="#fff" d="M60 54S45 45.500 45 35.500C45 30 49 26.500 53 26.500c3 0 5.500 1.700 7 4.300 1.500-2.600 4-4.300 7-4.300 4 0 8 3.500 8 9C75 45.500 60 54 60 54z"/><path fill="none" stroke="#e11d65" stroke-width="2" stroke-linecap="round" d="M50.500 35c.3-2.200 1.800-3.600 3.800-3.800"/>');
const EMBLEME_EPINGLES = embleme("am-ge", "#5cc8ff", "#0a4cab", '<g transform="rotate(35 60 40)" fill="#fff"><rect x="51" y="23" width="18" height="6" rx="3"/><path d="M54 29h12l1.500 11c4 1.500 6 4 6 7h-27c0-3 2-5.500 6-7z"/><path d="M58.500 47h3L60 61z"/></g>');

function ouvrirPage(musique) {
  const { corps, tete, fermer } = ouvrirVolet(musique ? "Musique" : "Souvenirs", { plein: true });
  const feuille = tete.parentElement, voile = feuille.parentElement;
  const zone = el("div", { class: "am" });
  const mot = musique ? "musique" : "photo";
  const nb = (l) => `${l.length} ${mot}${l.length > 1 ? "s" : ""}`;
  let tous = null, epinglees = new Set(), vue = "tout", ancien = false, groupe = null, selection = false;
  const choisis = new Set();
  const nomPage = musique ? "Musique" : "Souvenirs", nomAlbums = musique ? "Compilations" : "Albums";
  const ordre = (l) => (ancien ? [...l].reverse() : l);
  const cleFavori = (m) => (musique ? m.id : cheminDe(m));
  const favoris = () => tous.filter((m) => lireFavoris().has(cleFavori(m)));
  const nom = (m) => fichiers.documentDe(cheminDe(m)).nom;
  const date = (m) => quand(m).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" });

  const observer = new IntersectionObserver((entrees) => {
    for (const e of entrees) {
      if (!e.isIntersecting) continue;
      observer.unobserve(e.target);
      vignette(e.target.dataset.chemin).then((u) => { if (u) e.target.src = u; }).catch(() => {});
    }
  });
  const visuel = (m) => {
    if (musique) { const n = el("span", { class: "am-note" }); n.innerHTML = svg(NOTE); return n; }
    const i = el("img", { alt: "", draggable: "false" }); i.dataset.chemin = cheminDe(m); observer.observe(i); return i;
  };
  const jouer = (liste, m) => ouvrirLecteur(liste.map((x) => ({ chemin: cheminDe(x), nom: nom(x) })), cheminDe(m));
  const basculer = (id) => {
    selection = true;
    if (!choisis.delete(id)) choisis.add(id);
    dessiner();
  };
  const element = (m, liste) => {
    const b = el("button", { type: "button", class: `${musique ? "am-titre" : "am-tuile"}${choisis.has(m.id) ? " choisi" : ""}`, "aria-pressed": String(choisis.has(m.id)), "aria-label": musique ? nom(m) : "Voir la photo" },
      visuel(m), ...(musique ? [] : [el("span", { class: "vg-coche", "aria-hidden": "true", text: "✓" })]), ...(musique ? [el("span", {}, el("strong", { text: nom(m) }),
        el("small", { text: `${m.sender_id === state.user.id ? "Vous" : state.partner?.display_name || "Ma moitié"} · ${date(m)} ${heure(m.created_at)}` }))] : []));
    touchable(b, () => (musique ? jouer(liste, m) : ouvrirPhoto(m, fermer, [...liste].reverse(), null, (d, x) => ({ ...d, legende: "", onRepondre: null,
      onSupprimer: async () => { await supprimerMessages([x]); charger(); } }))), () => basculer(m.id), () => selection);
    if (!musique) return b;
    const aime = lireFavoris().has(m.id);
    const action = (classe, libelle, trace, faire) => boutonIcone(classe, libelle, svg(trace), faire);
    return el("div", { class: "am-ligne" }, b,
      action(`am-icone${aime ? " actif" : ""}`, aime ? "Retirer des favoris" : "Ajouter aux favoris", COEUR, () => { basculerFavoris([m.id]); dessiner(); }));
  };
  const grille = (liste) => el("div", { class: musique ? "am-liste" : "am-grille" }, ...ordre(liste).map((m) => element(m, ordre(liste))));
  const vide = (texte) => el("p", { class: "volet-vide", text: texte });
  const ouvrirGroupe = (titre, filtre) => {   // filtre : relu à chaque dessin (favoris retirés, nouvel envoi)
    let ouvert = true;
    const avant = groupe, position = corps.scrollTop;
    const retour = () => { if (!ouvert) return; ouvert = false; groupe = avant; choisis.clear(); selection = false; dessiner(); corps.scrollTop = position; };
    groupe = { titre, filtre, retour };
    couche(retour, () => ouvert && zone.isConnected);
    dessiner();
    corps.scrollTop = 0;
  };
  const dessinDe = (trace) => { const n = el("span", { class: "am-embleme" }); n.innerHTML = trace; return n; };
  const carte = (titre, liste, dessin) => el("button", { type: "button", class: "am-carte", onclick: () => ouvrirGroupe(titre, () => liste) },
    dessin ? dessinDe(dessin) : visuel(liste[0]), el("strong", { text: titre }), el("small", { text: nb(liste) }));
  const titre = (texte, voirPlus) => el("div", { class: "am-titre-rang" }, el("h4", { text: texte }),
    ...(voirPlus ? [el("button", { type: "button", text: "Voir plus", onclick: voirPlus })] : []));
  const defile = (...cartes) => el("div", { class: "am-defile" }, ...cartes);

  function premiere() {
    const jour = musique ? [] : ceJourLa(tous);
    const dernier = tous.filter((m) => quand(m).toDateString() === quand(tous[0]).toDateString());
    const [badge, liste] = jour.length ? jour[0] : [quand(tous[0]).toLocaleDateString("fr-FR", { day: "numeric", month: "long" }), dernier];
    const nomVedette = jour.length ? "Ce jour-là" : musique ? "Dernières musiques" : "Dernier souvenir";
    const grande = el("div", { class: "am-vedette" },
      el("button", { type: "button", class: "am-carte", onclick: () => ouvrirGroupe(nomVedette, () => liste) },
        visuel(liste[0]), el("span", { class: "am-badge", text: badge }), el("strong", { text: nomVedette }), el("small", { text: nb(liste) })),
      el("button", { type: "button", class: "am-lecture", "aria-label": musique ? "Écouter" : "Lancer le diaporama", text: "▶", onclick: () => (musique ? jouer(liste, liste[0]) : diaporama(liste)) }));
    const moments = ordre(grouper(tous, saison));
    const fins = tous.filter((m) => [0, 6].includes(quand(m).getDay()));
    if (fins.length) moments.push(["Week-ends", fins]);
    return [defile(grande, ...moments.map(([t, l]) => carte(t, l))), titre(musique ? "Toutes les musiques" : "Toutes les photos"), grille(tous)];
  }

  function collection() {
    const anciens = [...tous].reverse();
    const albums = envois(tous);
    const dateAlbum = (l) => date(l[0]);
    const personne = (texte) => el("button", { type: "button", class: "am-carte", onclick: () => toast("Bientôt disponible", "info") }, el("strong", { text: texte }));
    return [
      titre("Vos trésors"),
      el("div", { class: "am-deux" }, carte("Favoris", favoris(), EMBLEME_FAVORIS), carte("Épinglés", tous.filter((m) => epinglees.has(m.id)), EMBLEME_EPINGLES)),
      titre("Dans la discussion", () => ouvrirGroupe("Dans la discussion", () => [...tous])),
      defile(...anciens.slice(0, 10).map((m) => element(m, anciens))),
      titre(nomAlbums, albums.length ? () => ouvrirGroupe(nomAlbums, null) : null),
      albums.length ? defile(...albums.slice(0, 10).map((l) => carte(dateAlbum(l), l))) : vide(`Les envois groupés forment ${musique ? "une compilation" : "un album"}.`),
      titre("Personnes"),
      el("div", { class: "am-trois" }, personne("Moi"), personne("Ma moitié"), personne("Nous deux")),
    ];
  }

  function dessiner() {
    if (!tous) return;
    observer.disconnect();
    barreChoix.hidden = !(selection && musique);
    if (selection && !choisis.size && !musique) selection = false;
    majBarre();
    barre.hidden = selection || Boolean(groupe);
    compte.textContent = `${choisis.size} sélectionné${choisis.size > 1 ? "s" : ""}`;
    tete.querySelector("h3").textContent = groupe?.titre || nomPage;   // le sous-écran prend la place du titre
    feuille.retour = groupe?.retour || null;
    feuille.fixer(Boolean(groupe));
    if (groupe) {
      zone.replaceChildren(
        !groupe.filtre ? el("div", { class: "am-cartes" }, ...ordre(envois(tous)).map((l) => carte(date(l[0]), l)))
          : groupe.filtre().length ? grille(groupe.filtre()) : vide(`Aucune ${mot} ici pour le moment.`));
    } else if (!tous.length) zone.replaceChildren(vide(musique ? "Aucune musique pour le moment." : "Vos photos partagées apparaîtront ici."));
    else zone.replaceChildren(...(vue === "tout" ? premiere() : collection()));
  }
  const charger = () => Promise.all([lireMedias(musique), lireEpinglees().catch(() => new Set())])
    .then(([l, e]) => { tous = l; epinglees = e; dessiner(); }, () => zone.replaceChildren(vide("Chargement impossible.")));

  // Bande du bas : la pastille bleue glisse entre les deux choix ; le « + » est à part.
  const glisseur = el("div", { class: "am-glisseur" }, el("i", { "aria-hidden": "true" }));
  const choix = [["tout", musique ? "Musique" : "Photos"], ["collection", "Collection"]].map(([cle, texte]) =>
    el("button", { type: "button", role: "tab", "aria-selected": String(cle === vue), text: texte, onclick: (e) => {
      vue = cle;
      for (const x of choix) x.setAttribute("aria-selected", String(x === e.currentTarget));
      glisseur.classList.toggle("droite", cle === "collection");
      corps.scrollTop = 0;
      dessiner();
    } }));
  glisseur.append(...choix);
  const selecteur = el("input", { type: "file", multiple: true, hidden: true, accept: musique ? fichiers.MUSIQUES : "image/*,video/*", onchange: async () => {
    const liste = [...selecteur.files];
    selecteur.value = "";
    if (!liste.length) return;
    if (musique) return ecranEnvoi(liste, async (f) => { await envoyerFichiers(f); charger(); });
    if (await envoyerPhotos(liste) !== false) charger();
  } });
  const barre = el("div", { class: "am-barre" }, glisseur,
    boutonIcone("am-ajouter", musique ? "Ajouter des musiques" : "Ajouter des photos", svg('<path d="M12 5v14M5 12h14"/>'), () => selecteur.click()), selecteur);

  const finSelection = () => { choisis.clear(); selection = false; dessiner(); };
  const compte = el("span");
  const barreChoix = el("div", { class: "am-choix", hidden: true },
    el("button", { type: "button", text: "Annuler", onclick: finSelection }), compte,
    el("button", { type: "button", text: "Favoris", onclick: () => {
      const cles = tous.filter((m) => choisis.has(m.id)).map(cleFavori);
      if (cles.length) basculerFavoris(cles);
      finSelection();
    } }));

  // Photos : la même barre de sélection que dans la discussion, à la place du titre.
  const prets = new Map();   // chemin -> File, préparé d'avance : le partage exige un geste direct
  let couchePosee = false;
  const choisies = () => tous.filter((m) => choisis.has(m.id)).reverse();   // du plus ancien au plus récent
  const enFichiers = () => choisies().map((m) => prets.get(cheminDe(m)));
  const bouton = (libelle, icone, faire) => boutonIcone("vg-btn", libelle, ICONES[libelle] ? svg(ICONES[libelle]) : "", faire);
  const avecIcone = (b, icone) => { if (!b.firstChild) b.append(menus.icone(icone, 22)); return b; };
  const pretsOuAttendre = () => {
    const l = enFichiers();
    if (l.every(Boolean)) return l;
    toast("Photos en cours de chargement…", "info");
    return null;
  };
  const nbChoisies = el("span", { class: "vg-nb" });
  const btnFavori = avecIcone(bouton("Favori", "favori", () => { basculerFavoris(choisies().map(cheminDe)); finSelection(); }), "favori");
  const barreHaut = musique ? null : el("div", { class: "vg-barre", hidden: true },
    boutonRetour("Annuler la sélection", () => finSelection()), nbChoisies, btnFavori,
    avecIcone(bouton("Télécharger", "telecharger", () => { const l = pretsOuAttendre(); if (l) { telechargerFichiers(l); finSelection(); } }), "telecharger"),
    avecIcone(bouton("Partager", "partager", async () => {
      const l = pretsOuAttendre();
      if (!l) return;
      try {
        if (navigator.canShare?.({ files: l })) await navigator.share({ files: l });
        else telechargerFichiers(l);
      } catch (e) { if (e.name !== "AbortError") toast("Partage impossible sur cet appareil.", "erreur"); }
    }), "partager"),
    avecIcone(bouton("Supprimer", "supprimer", async () => {
      await supprimerMessages(choisies());
      finSelection();
      charger();
    }), "supprimer"),
    troisPoints(() => feuille, async () => {
      const blobs = await Promise.all(choisies().map((m) => photos.blobPhoto(cheminDe(m))));
      const l = blobs.map((b, k) => b && photos.enFichier(b, `onlyus-${k + 1}`)).filter(Boolean);
      if (!l.length) return toast("Photos indisponibles pour le moment.", "info");
      fermer();
      envoyerPhotos(l);
    }));
  if (barreHaut) tete.append(barreHaut);
  function majBarre() {
    if (!barreHaut) return;
    barreHaut.hidden = !selection;
    if (!selection) { couchePosee = false; return; }
    nbChoisies.textContent = String(choisis.size);
    btnFavori.setAttribute("aria-pressed", String(choisies().every((m) => lireFavoris().has(cheminDe(m)))));
    if (!couchePosee) { couchePosee = true; couche(finSelection, () => selection && zone.isConnected); }   // Retour du téléphone
    for (const m of choisies()) {
      const c = cheminDe(m);
      if (!prets.has(c)) photos.blobPhoto(c).then((b) => { if (b) prets.set(c, photos.enFichier(b, `onlyus-${prets.size + 1}-${Date.now()}`)); }).catch(() => {});
    }
  }

  const menu = (classe, contenu) => surcouche(feuille, classe, contenu);
  const trier = () => {
    const fermerTri = menu("vg-tri", [el("h4", { text: "Trier par" }), ...[[false, "Plus récents"], [true, "Moins récents"]].map(([v, texte]) =>
      el("button", { type: "button", "aria-pressed": String(v === ancien), onclick: () => { ancien = v; fermerTri(); dessiner(); } },
        el("span", { text: texte }), el("b", { "aria-hidden": "true", text: v === ancien ? "✓" : "" })))]);
  };
  tete.append(boutonIcone("vg-outil vg-plus", "Plus d'options", svg('<path d="M12 5h.01M12 12h.01M12 19h.01"/>'), () => {
    const option = (texte, faire) => el("button", { type: "button", text: texte, onclick: () => { fermerMenu(); faire(); } });
    const fermerMenu = menu("vg-menu", [
      option("Tout sélectionner", () => {
        const visibles = groupe ? groupe.filtre?.() || [] : tous || [];
        if (!visibles.length) return toast("Rien à sélectionner.", "info");
        selection = true;
        for (const m of visibles) choisis.add(m.id);
        dessiner();
      }),
      option("Trier par", trier)]);
  }));

  zone.append(vide("Chargement…"));
  corps.append(zone);
  voile.append(barre, barreChoix);
  charger();
}

export const ouvrirSouvenirs = () => ouvrirPage(false);
export const ouvrirPageMusique = () => ouvrirPage(true);
