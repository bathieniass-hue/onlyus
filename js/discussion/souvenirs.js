// Accueil « Souvenirs » et « Musique » : même page, avec deux vues (tout / Collection) et un bouton d’envoi.
import { el, toast, heure, lireFavoris, basculerFavoris, boutonRetour, telechargerFichiers } from "../outils/ui.js";
import { couche, naviguer } from "../outils/navigation.js";
import * as fichiers from "./fichiers.js";
import * as stickers from "./stickers.js";
import * as photos from "./photos.js";
import * as ajouts from "./ajouts.js";
import { fenetreAjout, ecranSelection, appareilPhoto } from "./ajout-medias.js";
import { lireHistorique } from "./historique.js";
import * as bibliotheque from "./bibliotheque.js";
import { enBibliotheque } from "./bibliotheque.js";
import { ouvrirPhoto, cheminDe, rendre } from "./chat-bulles.js";
import { selectionner, supprimerSelection, quitterSelection, epinglerSelection } from "./chat-actions.js";
import { fusionnerLocal } from "./chat-donnees.js";
import { msgs } from "./chat-partage.js";
import * as menus from "./message-menu.js";
import { ouvrirVolet } from "./volet.js";
import { surcouche, boutonIcone, svg } from "./surcouche.js";
import { creerAvatar } from "../profil/avatar.js";
import { state } from "../outils/state.js";
import { ouvrirLecteur } from "./lecteur.js";
import { envoyerPhotos, envoyerFichiers } from "./chat-envoi.js";
import { ouvrirAlbum } from "./album.js";
import { activerRebonds } from "../outils/rebond.js";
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
const MOIS = ["Janvier", "Février", "Mars", "Avril", "Mai", "Juin", "Juillet", "Août", "Septembre", "Octobre", "Novembre", "Décembre"];
const COURTS = ["Janv.", "Févr.", "Mars", "Avr.", "Mai", "Juin", "Juil.", "Août", "Sept.", "Oct.", "Nov.", "Déc."];
// Albums automatiques : par mois jusqu'en mai ; à partir de juin, l'année en cours par deux mois ; année terminée : un seul album.
function periode(m) {
  const d = quand(m), a = d.getFullYear(), mois = d.getMonth(), maintenant = new Date();
  if (a < maintenant.getFullYear()) return `Année ${a}`;
  if (maintenant.getMonth() < 5) return `${MOIS[mois]} ${a}`;
  const p = mois - (mois % 2);
  return `${COURTS[p]}–${COURTS[p + 1]} ${a}`;
}
// Position de défilement gardée par page et par vue, même après fermeture de la fenêtre.
const memoires = { Souvenirs: { vue: "tout", places: new Map() }, Musique: { vue: "tout", places: new Map() } };


// Uniquement MA bibliothèque (copies gardées sur ce téléphone). La discussion reste l'historique des envois.
const trier = (liste, musique) => liste
  .sort((a, b) => quand(b) - quand(a)).filter((m) => {
    const c = cheminDe(m);
    if (!c) return false;
    return musique ? Boolean(fichiers.documentDe(c)?.audio) : !fichiers.documentDe(c) && !stickers.formeDe(c);
  });
const lireMedias = async (musique) => trier(await ajouts.lire().catch(() => []), musique);
// Ce qui a été échangé dans la discussion : seulement pour le voir, jamais ajouté à la bibliothèque.
const lireEchanges = async (musique) => trier(await lireHistorique().catch(() => []), musique);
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
  let y0 = null, dy = 0;   // glisser vers le bas ferme le diaporama
  scene.addEventListener("touchstart", (e) => { y0 = e.touches[0].clientY; dy = 0; scene.style.transition = "none"; }, { passive: true });
  scene.addEventListener("touchmove", (e) => {
    if (y0 === null) return;
    dy = Math.max(0, e.touches[0].clientY - y0);
    if (e.cancelable) e.preventDefault();
    scene.style.transform = `translateY(${dy}px)`;
  }, { passive: false });
  const lacher = () => {
    y0 = null; scene.style.transition = "transform .2s ease-out";
    if (dy > 90) { scene.style.transform = "translateY(100%)"; setTimeout(fermer, 200); } else scene.style.transform = "";
  };
  scene.addEventListener("touchend", lacher);
  scene.addEventListener("touchcancel", lacher);
  document.body.append(scene);
  addEventListener("hashchange", fermer);
  couche(fermer, () => ouvert);
  suivante();
}

// Les actions sur les messages passent par la discussion. Un message ancien, pas encore affiché, est chargé le temps de l'opération.
async function parLaDiscussion(liste, action) {
  const ajoutes = liste.filter((m) => fusionnerLocal(m)).map((m) => m.id);
  for (const m of liste) selectionner(m.id);
  await action();
  quitterSelection();
  if (!ajoutes.length) return;
  for (const id of ajoutes) msgs.delete(id);
  rendre({ conserverPosition: true });
}
async function supprimerElements(liste) {
  const messages = liste.filter((m) => !m.local), perso = liste.filter((m) => m.local);
  if (messages.length) await parLaDiscussion(messages, supprimerSelection);
  if (!perso.length) return;
  const oui = await menus.confirmer({ titre: `Supprimer ${perso.length} ajout${perso.length > 1 ? "s" : ""} ?`, texte: "Ajouté sur ce téléphone : la suppression est définitive.", bouton: "Supprimer" });
  if (!oui) return;
  const chemins = perso.map(cheminDe);
  fichiers.arreter(chemins);
  await ajouts.retirer(chemins);
  chemins.forEach(photos.oublier);
}
// Tout est déjà épinglé : on désépingle. Sinon on épingle ceux qui ne le sont pas.
async function epinglerElements(liste, epinglees) {
  const valeur = !liste.every((m) => epinglees.has(m.id));
  const messages = liste.filter((m) => !m.local && epinglees.has(m.id) !== valeur), perso = liste.filter((m) => m.local);
  if (perso.length) await ajouts.epingler(perso.map(cheminDe), valeur);
  if (messages.length) await parLaDiscussion(messages, epinglerSelection);
  else toast(valeur ? "Épinglé" : "Épingle retirée", "info");
}

const NOTE = '<path d="M9 18V5l11-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="17" cy="16" r="3"/>';
const IMAGE = '<rect x="3" y="4" width="18" height="16" rx="3"/><circle cx="9" cy="9.5" r="1.6"/><path d="m4 18 5-5 4 4 3-3 4 4"/>';
const COEUR = '<path d="M12 20S4 15 4 9.5A4.5 4.5 0 0 1 12 7a4.5 4.5 0 0 1 8 2.5C20 15 12 20 12 20z"/>';
// Emblèmes des cartes « Favoris » et « Épinglés ».
const embleme = (id, clair, fonce, dessin) => `<svg viewBox="0 0 120 80" aria-hidden="true"><defs><linearGradient id="${id}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${clair}"/><stop offset="1" stop-color="${fonce}"/></linearGradient></defs>
<circle cx="60" cy="40" r="37" fill="url(#${id})" opacity=".14"/><circle cx="60" cy="40" r="28" fill="url(#${id})"/><circle cx="60" cy="40" r="24" fill="none" stroke="#fff" stroke-opacity=".45"/>${dessin}
<path fill="${fonce}" d="M18 14l2.500 6.500L27 23l-6.500 2.500L18 32l-2.500-6.500L9 23l6.500-2.500zM101 50l2 5 5 2-5 2-2 5-2-5-5-2 5-2z"/><circle cx="100" cy="18" r="3" fill="${clair}"/><circle cx="21" cy="62" r="2.500" fill="${clair}"/></svg>`;
const EMBLEME_FAVORIS = embleme("am-gf", "#ff8fb1", "#e11d65", '<path fill="#fff" d="M60 54S45 45.500 45 35.500C45 30 49 26.500 53 26.500c3 0 5.500 1.700 7 4.300 1.500-2.600 4-4.300 7-4.300 4 0 8 3.500 8 9C75 45.500 60 54 60 54z"/><path fill="none" stroke="#e11d65" stroke-width="2" stroke-linecap="round" d="M50.500 35c.3-2.200 1.800-3.600 3.800-3.800"/>');
const EMBLEME_EPINGLES = embleme("am-ge", "#5cc8ff", "#0a4cab", '<g transform="rotate(35 60 40)" fill="#fff"><rect x="51" y="23" width="18" height="6" rx="3"/><path d="M54 29h12l1.500 11c4 1.500 6 4 6 7h-27c0-3 2-5.500 6-7z"/><path d="M58.500 47h3L60 61z"/></g>');

const notesMasquees = new Set();   // masquées jusqu’à la prochaine ouverture de l’application
function ouvrirPage(musique) {
  const { corps, tete, fermer } = ouvrirVolet(musique ? "Ma musique" : "Mes souvenirs", { plein: true });
  const feuille = tete.parentElement, voile = feuille.parentElement;
  const zone = el("div", { class: "am" });
  const mot = musique ? "musique" : "photo";
  const nb = (l) => `${l.length} ${mot}${l.length > 1 ? "s" : ""}`;
  const memoire = memoires[musique ? "Musique" : "Souvenirs"];
  let echanges = [];
  let tous = null, albums = [], personnes = [], epinglees = new Set(), vue = memoire.vue, ancien = false, groupe = null, selection = false, rendu = null;
  const noter = () => {
    if (rendu) memoire.places.set(rendu, { haut: corps.scrollTop, bandes: [...zone.querySelectorAll(".am-defile")].map((b) => b.scrollLeft) });
  };
  const choisis = new Set();
  const nomPage = musique ? "Musique" : "Souvenirs", nomAlbums = musique ? "Compilations" : "Albums";
  const ordre = (l) => (ancien ? [...l].reverse() : l);
  const cleFavori = (m) => (musique ? m.id : cheminDe(m));
  const favoris = () => tous.filter((m) => lireFavoris().has(cleFavori(m)));
  const nom = (m) => fichiers.documentDe(cheminDe(m)).nom;
  const date = (m) => quand(m).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" });

  const chargees = new Map();   // chemin -> adresse de la vignette : un nouveau dessin ne « rallume » pas les photos
  const observer = new IntersectionObserver((entrees) => {
    for (const e of entrees) {
      if (!e.isIntersecting) continue;
      observer.unobserve(e.target);
      const c = e.target.dataset.chemin;
      vignette(c).then((u) => { if (u) { chargees.set(c, u); e.target.src = u; } }).catch(() => {});
    }
  });
  const visuel = (m) => {
    if (musique) { const n = el("span", { class: "am-note" }); n.innerHTML = svg(NOTE); return n; }
    const i = el("img", { alt: "", draggable: "false" }); i.dataset.chemin = cheminDe(m);
    if (chargees.has(cheminDe(m))) i.src = chargees.get(cheminDe(m)); else observer.observe(i);
    return i;
  };
  const marqueVideo = (m) => {
    if (musique || !photos.estVideo(cheminDe(m))) return [];
    const n = el("span", { class: "am-video", "aria-label": "Vidéo" }); n.innerHTML = svg('<path d="M8.500 6.500v11l9-5.500z"/>');
    return [n];
  };
  const jouer = (liste, m) => ouvrirLecteur(liste.map((x) => ({ chemin: cheminDe(x), nom: nom(x) })), cheminDe(m));
  const basculer = (id) => {
    selection = true;
    if (!choisis.delete(id)) choisis.add(id);
    majChoix();
  };
  // Sélection : seules les cases changent d'état, rien n'est redessiné.
  function majChoix() {
    if (!choisis.size) selection = false;
    for (const n of zone.querySelectorAll("[data-id]")) {
      const oui = choisis.has(n.dataset.id);
      n.classList.toggle("choisi", oui);
      (n.matches("button") ? n : n.firstChild).setAttribute("aria-pressed", String(oui));
    }
    barre.hidden = selection || Boolean(groupe);
    majBarre();
  }
  const details = (m) => el("span", {}, el("strong", { text: nom(m) }),
    el("small", { text: `${m.sender_id === state.user.id ? "Vous" : state.partner?.display_name || "Ma moitié"} · ${date(m)} ${heure(m.created_at)}` }));
  const coeur = (m, apres) => {
    const aime = lireFavoris().has(m.id);
    return boutonIcone(`am-icone${aime ? " actif" : ""}`, aime ? "Retirer des favoris" : "Ajouter aux favoris", svg(COEUR), () => { basculerFavoris([m.id]); apres(); });
  };
  const element = (m, liste) => {
    const b = el("button", { type: "button", "data-id": musique ? null : m.id, class: `${musique ? "am-titre" : "am-tuile"}${choisis.has(m.id) ? " choisi" : ""}`, "aria-pressed": String(choisis.has(m.id)), "aria-label": musique ? nom(m) : "Voir la photo" },
      visuel(m), ...marqueVideo(m), ...(musique ? [] : [el("span", { class: "vg-coche", "aria-hidden": "true", text: "✓" })]), ...(musique ? [details(m)] : []));
    touchable(b, () => (musique ? jouer(liste, m) : ouvrirPhoto(m, fermer, [...liste].reverse(), null, (d, x) => ({ ...d, legende: "", onRepondre: null,
      onSupprimer: async () => { await supprimerElements([x]); charger(); } }))), () => basculer(m.id), () => selection);
    if (!musique) return b;
    return el("div", { class: `am-ligne${choisis.has(m.id) ? " choisi" : ""}`, "data-id": m.id }, b, coeur(m, dessiner));
  };
  const grille = (liste) => el("div", { class: musique ? "am-liste" : "am-grille" }, ...ordre(liste).map((m) => element(m, ordre(liste))));
  const vide = (texte) => el("p", { class: "volet-vide", text: texte });
  const ouvrirGroupe = (titre, filtre) => {   // filtre : relu à chaque dessin (favoris retirés, nouvel envoi)
    let ouvert = true;
    const avant = groupe;
    memoire.places.delete(titre);
    const retour = () => { if (!ouvert) return; ouvert = false; groupe = avant; choisis.clear(); selection = false; dessiner(); };
    groupe = { titre, filtre, retour };
    couche(retour, () => ouvert && zone.isConnected);
    dessiner();
  };
  const dessinDe = (trace) => { const n = el("span", { class: "am-embleme" }); n.innerHTML = trace; return n; };
  const carte = (titre, liste, dessin) => el("button", { type: "button", class: "am-carte", onclick: () => ouvrirGroupe(titre, () => liste) },
    dessin ? dessinDe(dessin) : visuel(liste[0]), ...(dessin ? [] : marqueVideo(liste[0])), el("strong", { text: titre }), el("small", { text: nb(liste) }));
  const titre = (texte, voirPlus) => el("div", { class: "am-titre-rang" }, el("h4", { text: texte }),
    ...(voirPlus ? [el("button", { type: "button", text: "Voir plus", onclick: voirPlus })] : []));
  const defile = (...cartes) => el("div", { class: "am-defile" }, ...cartes);

  const PLUS = '<path d="M12 5v14M5 12h14"/>';
  const caseAjout = (classe, texte, detail, faire) => {
    const b = el("button", { type: "button", class: classe, "aria-label": texte, onclick: faire });
    b.innerHTML = svg(PLUS);
    b.append(el("strong", { text: texte }), ...(detail ? [el("small", { text: detail })] : []));
    return b;
  };
  // Première case de la liste : les nouveaux arrivent juste après et poussent les autres.
  const premiereCase = () => caseAjout(musique ? "am-ligne am-case-musique" : "am-tuile am-case", "Ajouter", "", () => choisirFichiers());
  const suivant = (faire) => {   // fin d'une bande : même effet que « Voir plus »
    const b = el("button", { type: "button", class: "am-suivant", "aria-label": "Voir plus", onclick: faire });
    b.innerHTML = svg('<path d="m9 5 7 7-7 7"/>');
    return b;
  };

  const avecCase = (g) => { g.prepend(premiereCase()); return g; };

  // Albums : ceux créés à la main, puis les périodes automatiques.
  const parPeriode = () => grouper(tous, periode);
  const contenuDe = (a) => a.chemins.map((c) => tous.find((m) => cheminDe(m) === enBibliotheque(c))).filter(Boolean);
  const haute = (texte, detail, image, faire, marques = []) => el("button", { type: "button", class: "am-haute", onclick: faire },
    image, ...marques, el("span", { class: "am-bas" }, el("strong", { text: texte }), ...(detail ? [el("small", { text: detail })] : [])));
  const fondDe = (trace) => { const n = el("span", { class: "am-note" }); n.innerHTML = svg(trace); return n; };
  const carteAlbum = (a) => {
    const l = contenuDe(a);
    return haute(a.nom, nb(l), l.length ? visuel(l[0]) : fondDe(musique ? NOTE : IMAGE), () => montrerAlbum(a), l.length ? marqueVideo(l[0]) : []);
  };
  const cartesAlbums = () => [...albums.map(carteAlbum), ...parPeriode().map(([t, l]) =>
    haute(t, nb(l), visuel(l[0]), () => ouvrirGroupe(t, () => tous.filter((m) => periode(m) === t)), marqueVideo(l[0])))];
  const ajoutAlbum = () => caseAjout("am-haute am-nouvel-album", musique ? "Ajouter une compilation" : "Ajouter un album", "",
    () => montrerAlbum({ id: crypto.randomUUID(), nom: "", musique, created_at: new Date().toISOString(), chemins: [] }));
  function montrerAlbum(a) {
    const elements = async () => contenuDe(a);
    const profil = { moi: state.me, moitie: state.partner }[a.personne];
    const ecran = ouvrirAlbum(a, musique, {
      portrait: profil !== undefined ? creerAvatar(profil, "al-portrait") : null,
      elements,
      couverture: async (m) => {
        if (musique) { const n = el("span", { class: "al-note" }); n.innerHTML = svg(NOTE); return n; }
        const url = photos.estVideo(cheminDe(m)) ? await vignette(cheminDe(m)) : await photos.urlPhoto(cheminDe(m));
        return el("img", { src: url || "", alt: "" });
      },
      grille: (liste, redessiner) => grilleAlbum(a, liste, redessiner, ecran),
      ajouter: () => choisirFichiers(async (chemins) => {
        a.chemins = [...new Set([...a.chemins, ...chemins])];
        await ajouts.sauverAlbum(a);
        await charger();
        ecran.dessiner();
      }),
      partager: async () => {
        const l = contenuDe(a);
        const blobs = await Promise.all(l.map((m) => photos.blobPhoto(cheminDe(m))));
        const f = blobs.map((b, k) => b && (musique ? new File([b], nom(l[k]), { type: b.type }) : photos.enFichier(b, `onlyus-${k + 1}`))).filter(Boolean);
        if (!f.length) return toast("Fichiers indisponibles pour le moment.", "info");
        try {
          if (navigator.canShare?.({ files: f })) await navigator.share({ files: f });
          else telechargerFichiers(f);
        } catch (e) { if (e.name === "NotAllowedError") telechargerFichiers(f); else if (e.name !== "AbortError") toast("Partage impossible sur cet appareil.", "erreur"); }
      },
      sauver: () => ajouts.sauverAlbum(a),
      supprimer: async () => {
        const oui = await menus.confirmer({ titre: `Supprimer « ${a.nom} » ?`, texte: `Les ${mot}s restent dans la page.`, bouton: "Supprimer" });
        if (oui) await ajouts.retirerAlbum(a.id);
        return oui;
      },
      ferme: () => { if (zone.isConnected) charger(); },
    });
  }

  // Dans un album : « de l'album » ou « définitivement » (de tout Souvenirs, jamais de la discussion).
  async function retirerDeLAlbum(a, liste) {
    const choix = await menus.choisir({
      titre: `Supprimer ${nb(liste)} ?`,
      texte: "« Définitivement » les enlève de votre bibliothèque. Ce qui a été envoyé dans la discussion y reste.",
      choix: [{ id: "album", libelle: "Supprimer de l'album" }, { id: "tout", libelle: "Supprimer définitivement" }],
    });
    if (!choix) return false;
    const chemins = new Set(liste.map(cheminDe));
    const enlever = async (x) => { x.chemins = x.chemins.filter((c) => !chemins.has(enBibliotheque(c))); await ajouts.sauverAlbum(x); };
    try {
      if (choix === "album") await enlever(a);
      else {
        for (const x of await ajouts.lireAlbums(musique)) if (x.id !== a.id && x.chemins.some((c) => chemins.has(enBibliotheque(c)))) await enlever(x);
        await enlever(a);
        const perso = liste.filter((m) => m.local).map(cheminDe);
        if (perso.length) { fichiers.arreter(perso); await ajouts.retirer(perso); perso.forEach(photos.oublier); }
      }
    } catch { toast("Suppression impossible.", "erreur"); return false; }
    await charger();
    return true;
  }

  // Éléments d'un album, avec sélection par appui long. La barre du haut n'apparaît qu'une fois un élément choisi.
  function grilleAlbum(a, liste, redessiner, ecran) {
    const coches = new Set(), prets = new Map();
    let posee = false;
    const pris = () => liste.filter((m) => coches.has(m.id));
    const enFichier = (b, m, k) => (musique ? new File([b], nom(m), { type: b.type }) : photos.enFichier(b, `onlyus-${k + 1}-${Date.now()}`));
    const prepares = () => {
      const l = pris().map((m) => prets.get(m.id));
      if (l.every(Boolean)) return l;
      toast("Chargement en cours…", "info");
      return null;
    };
    const finir = () => { coches.clear(); maj(); };
    const basculer = (id) => { if (!coches.delete(id)) coches.add(id); maj(); };
    const compte = el("span", { class: "vg-nb" });
    const action = (libelle, icone, faire) => {
      const b = boutonIcone("vg-btn", libelle, ICONES[libelle] ? svg(ICONES[libelle]) : "", faire);
      if (!b.firstChild) b.append(menus.icone(icone, 22));
      return b;
    };
    const favori = action("Favori", "favori", () => { basculerFavoris(pris().map(cleFavori)); finir(); charger(); });
    const barreAlbum = el("div", { class: "vg-barre al-barre", hidden: true },
      boutonRetour("Annuler la sélection", finir), compte, favori,
      musique ? action("Épingler", "epingler", async () => { await epinglerElements(pris(), epinglees); finir(); charger(); }) : "",
      action("Télécharger", "telecharger", () => { const l = prepares(); if (l) { telechargerFichiers(l); finir(); } }),
      action("Partager", "partager", async () => {
        const l = prepares();
        if (!l) return;
        try {
          if (navigator.canShare?.({ files: l })) await navigator.share({ files: l });
          else telechargerFichiers(l);
        } catch (e) { if (e.name !== "AbortError") toast("Partage impossible sur cet appareil.", "erreur"); }
      }),
      action("Supprimer", "supprimer", async () => { if (await retirerDeLAlbum(a, pris())) redessiner(); }),
      troisPoints(() => ecran.noeud, async () => {
        const l = prepares();
        if (!l) return;
        ecran.fermer();
        fermer();
        if (musique) envoyerFichiers(l); else envoyerPhotos(l);
      }));
    const tuiles = liste.map((m) => {
      const b = el("button", { type: "button", "data-id": m.id, class: musique ? "am-titre" : "am-tuile", "aria-pressed": "false", "aria-label": musique ? nom(m) : "Voir la photo" },
        visuel(m), ...marqueVideo(m), musique ? details(m) : el("span", { class: "vg-coche", "aria-hidden": "true", text: "✓" }));
      touchable(b, () => (musique ? jouer(liste, m) : ouvrirPhoto(m, fermer, [...liste].reverse(), null, (d, x) => ({ ...d, legende: "", onRepondre: null,
        onSupprimer: async () => { if (await retirerDeLAlbum(a, [x])) redessiner(); } }))), () => basculer(m.id), () => coches.size > 0);
      if (!musique) return b;
      delete b.dataset.id;
      return el("div", { class: "am-ligne", "data-id": m.id }, b, coeur(m, redessiner));
    });
    function maj() {
      for (const b of tuiles) {
        const oui = coches.has(b.dataset.id);
        b.classList.toggle("choisi", oui);
        (b.matches("button") ? b : b.firstChild).setAttribute("aria-pressed", String(oui));
      }
      barreAlbum.hidden = !coches.size;
      if (!coches.size) { posee = false; return; }
      compte.textContent = String(coches.size);
      favori.setAttribute("aria-pressed", String(pris().every((m) => lireFavoris().has(cleFavori(m)))));
      if (!posee) { posee = true; couche(finir, () => coches.size > 0 && barreAlbum.isConnected); }   // Retour du téléphone
      pris().forEach((m, k) => {
        if (!prets.has(m.id)) photos.blobPhoto(cheminDe(m)).then((b) => { if (b) prets.set(m.id, enFichier(b, m, k)); }).catch(() => {});
      });
    }
    ecran.noeud.append(barreAlbum);
    return el("div", { class: `am ${musique ? "am-liste" : "am-grille"}` }, ...tuiles);
  }

  function premiere() {
    const liste0 = titre(musique ? "Toutes les musiques" : "Toutes les photos");
    const recevoir = [el("button", { type: "button", class: "am-recevoir", text: `Ajouter les ${mot}s reçues`, onclick: ajouterRecues })];
    if (!tous.length) return [...recevoir, liste0, avecCase(grille(tous))];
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
    const bande = defile(grande, ...moments.map(([t, l]) => carte(t, l)));
    bande.classList.add("am-une");
    return [bande, ...recevoir, liste0, avecCase(grille(tous))];
  }

  const PERSONNES = [["moi", "Moi"], ["moitie", "Ma moitié"], ["deux", "Nous deux"]];
  const cartePersonne = ([cle, texte]) => {
    if (musique) return haute(texte, "", "", () => toast("Bientôt disponible", "info"));
    const id = `personne-${cle}`;
    const a = personnes.find((x) => x.id === id) || { id, personne: cle, nom: texte, musique, created_at: new Date().toISOString(), chemins: [] };
    const l = contenuDe(a);   // « Nous deux » : la première photo ajoutée, comme un album
    const image = l.length ? visuel(l[0]) : "";
    const portrait = cle === "deux" ? null : creerAvatar(cle === "moi" ? state.me : state.partner, "am-portrait");
    if (portrait && image) image.classList.add("am-arriere");
    const b = haute(texte, nb(l), image, () => montrerAlbum(a), portrait ? [portrait] : l.length ? marqueVideo(l[0]) : []);
    b.classList.add("am-personne");
    return b;
  };

  function collection() {
    const dansLaDiscussion = () => ouvrirGroupe("Dans la discussion", () => echanges);   // plein écran ; « Retour » revient ici
    const bloc = (m) => {
      const n = element(m, echanges);
      n.classList.add("am-haute");
      if (!musique) n.append(el("span", { class: "am-bas" }, el("strong", { text: quand(m).toLocaleDateString("fr-FR", { day: "numeric", month: "short" }) })));
      return n;
    };
    return [
      titre("Vos trésors"),
      el("div", { class: "am-deux" }, carte("Favoris", favoris(), EMBLEME_FAVORIS), carte("Épinglés", tous.filter((m) => epinglees.has(m.id)), EMBLEME_EPINGLES)),
      titre("Dans la discussion", echanges.length ? dansLaDiscussion : null),
      echanges.length ? defile(...echanges.slice(0, 10).map(bloc), suivant(dansLaDiscussion)) : vide(`Aucune ${mot} partagée dans la discussion.`),
      titre(nomAlbums, () => ouvrirGroupe(nomAlbums, null)),
      defile(...cartesAlbums().slice(0, 10), ajoutAlbum(), suivant(() => ouvrirGroupe(nomAlbums, null))),
      titre("Personnes"),
      musique ? el("div", { class: "am-trois" }, ...PERSONNES.map(cartePersonne)) : defile(...PERSONNES.map(cartePersonne)),
    ];
  }

  function dessiner() {
    if (!tous) return;
    const cle = groupe?.titre || vue;
    // Même vue redessinée : on retient où était chaque élément pour le faire glisser vers sa nouvelle place.
    const anciennes = cle === rendu ? new Map([...zone.querySelectorAll("[data-id]")].map((n) => [n.dataset.id, n.getBoundingClientRect()])) : null;
    noter();
    rendu = null;
    observer.disconnect();
    if (!choisis.size) selection = false;
    majBarre();
    barre.hidden = selection || Boolean(groupe);
    tete.querySelector("h3").textContent = groupe?.titre || nomPage;   // le sous-écran prend la place du titre
    feuille.retour = groupe?.retour || null;
    feuille.fixer(Boolean(groupe));
    if (groupe) {
      zone.replaceChildren(
        !groupe.filtre ? el("div", { class: "am-cartes am-hautes" }, ajoutAlbum(), ...ordre(cartesAlbums()))
          : groupe.filtre().length ? grille(groupe.filtre()) : vide(`Aucune ${mot} ici pour le moment.`));
      const note = noteReglage(groupe);
      if (note) { if (note.classList.contains("am-plein")) zone.replaceChildren(note); else zone.prepend(note); }
    } else zone.replaceChildren(...(vue === "tout" ? premiere() : collection()));
    const place = memoire.places.get(cle);
    zone.querySelectorAll(".am-defile").forEach((b, k) => { b.scrollLeft = place?.bandes[k] || 0; });
    corps.scrollTop = place?.haut || 0;
    rendu = cle;
    if (!anciennes) return;
    for (const n of zone.querySelectorAll("[data-id]")) {
      const a = anciennes.get(n.dataset.id), b = n.getBoundingClientRect();
      if (!a) n.animate([{ opacity: 0, scale: ".5" }, { opacity: 1, scale: "1" }], { duration: 380, easing: "ease-out" });
      else if (a.x !== b.x || a.y !== b.y) n.animate([{ translate: `${a.x - b.x}px ${a.y - b.y}px` }, { translate: "0 0" }], { duration: 380, easing: "cubic-bezier(.2, .8, .3, 1)" });
    }
  }
  // Réglage désactivé : Favoris et Épinglés proposent de l'activer.
  function noteReglage(g) {
    const nom = g.titre === "Favoris" ? "favoris" : g.titre === "Épinglés" ? "epingles" : null;
    if (!nom || bibliotheque.reglages()[nom + (musique ? "" : "Photos")]) return null;
    if (notesMasquees.has(nom + mot)) return null;
    const plein = nom === "epingles" && !g.filtre().length;
    const n = el("div", { class: plein ? "am-avis am-plein" : "am-avis" },
      ...(plein ? [] : [el("button", { type: "button", class: "am-avis-x", "aria-label": "Masquer", text: "×", onclick: () => { notesMasquees.add(nom + mot); n.remove(); } })]),
      el("span", { text: `Les ${nom === "favoris" ? "favoris" : "épinglés"} de la discussion ne sont pas ajoutés automatiquement.` }),
      el("button", { type: "button", class: "am-avis-ouvrir", text: "Ouvrir les réglages", onclick: () => versReglage(nom, g.titre) }));
    return n;
  }
  // Réglage dans le Profil : il clignote deux fois ; « Retour » rouvre cet écran.
  function versReglage(nom, titreGroupe) {
    const cible = `#/profil/${musique ? "musique" : "souvenirs"}`;
    const revenir = () => {
      if (location.hash === cible) return;
      removeEventListener("hashchange", revenir);
      if (location.hash !== "#/profil") return;   // parti ailleurs : on n'y ramène pas
      setTimeout(() => { naviguer("#/"); setTimeout(() => { memoire.vue = "collection"; memoire.aOuvrir = titreGroupe; ouvrirPage(musique); }, 60); });
    };
    naviguer(cible);
    setTimeout(() => {
      addEventListener("hashchange", revenir);
      document.querySelector(`[id^="reglage-${nom}${musique ? "" : "Photos"}-"]`)?.closest("label")
        ?.animate([{ backgroundColor: "transparent" }, { backgroundColor: "#bfe0ff" }, { backgroundColor: "transparent" }], { duration: 450, iterations: 2, delay: 150 });
    }, 250);
  }
  let ouvertureFaite = false;
  const charger = () => Promise.all([lireMedias(musique), lireEchanges(musique), ajouts.lireAlbums(musique).catch(() => [])])
    .then(([l, d, al]) => { echanges = d; albums = al.filter((a) => !a.personne); personnes = al.filter((a) => a.personne); tous = l; epinglees = new Set([...l.filter((m) => m.epingle).map((m) => m.id)]); dessiner();
      if (!ouvertureFaite) { ouvertureFaite = true; bibliotheque.balayer().then(charger); const t = memoire.aOuvrir; memoire.aOuvrir = null; if (t) ouvrirGroupe(t, () => (t === "Favoris" ? favoris() : tous.filter((m) => epinglees.has(m.id)))); if (corps.scrollTop > 0) { feuille.fixer(true); feuille.fixer(false); } } }, () => zone.replaceChildren(vide("Chargement impossible.")));

  // Bande du bas : la pastille bleue glisse entre les deux choix ; le « + » est à part.
  const glisseur = el("div", { class: "am-glisseur" }, el("i", { "aria-hidden": "true" }));
  const choix = [["tout", musique ? "Musique" : "Photos"], ["collection", "Collection"]].map(([cle, texte]) =>
    el("button", { type: "button", role: "tab", "aria-selected": String(cle === vue), text: texte, onclick: (e) => {
      vue = memoire.vue = cle;
      for (const x of choix) x.setAttribute("aria-selected", String(x === e.currentTarget));
      glisseur.classList.toggle("droite", cle === "collection");
      dessiner();
    } }));
  if (vue === "collection") glisseur.classList.add("droite");
  glisseur.append(...choix);
  let apres = null;   // ajout depuis un album : reçoit les chemins créés
  // Fenêtre « Ajouter » : suite est fourni quand on ajoute depuis un album, une compilation ou une personne.
  const choisirFichiers = (suite = null) => {
    const duTelephone = (camera) => {
      apres = suite;
      selecteur.toggleAttribute("capture", camera);
      selecteur.multiple = !camera;
      selecteur.click();
    };
    const prendre = async (source) => {
      const lus = await (source === "discussion" ? lireEchanges(musique) : lireMedias(musique));
      ecranSelection({
        titre: source === "discussion" ? "Dans la discussion" : musique ? "Ma musique" : "Mes souvenirs",
        chemins: lus.map(cheminDe), musique, vignette,
        valider: async (choisis) => {
          if (source === "discussion") await bibliotheque.ajouterChemins(choisis);
          await suite?.(choisis.map(enBibliotheque));
          await charger();
        },
      });
    };
    fenetreAjout([
      ...(musique ? [] : [["camera", "Caméra", () => { apres = suite; appareilPhoto((f) => {
        const t = new DataTransfer();   // la photo prise suit le même chemin qu'une photo importée
        t.items.add(f);
        selecteur.files = t.files;
        selecteur.dispatchEvent(new Event("change"));
      }, () => duTelephone(true)); }]]),
      ["discussion", "Dans la discussion", () => prendre("discussion")],
      ["telephone", "Importer du téléphone", () => duTelephone(false)],
      ...(suite ? [["bibliotheque", musique ? "Dans ma musique" : "Dans mes souvenirs", () => prendre("bibliotheque")]] : []),
    ]);
  };
  const selecteur = el("input", { type: "file", multiple: true, hidden: true, accept: musique ? fichiers.MUSIQUES : "image/*,video/*", onchange: async () => {
    const liste = [...selecteur.files], suite = apres;
    selecteur.value = "";
    apres = null;
    if (!liste.length) return;
    const ajouterPuis = async (l) => { const c = await ajouter(l); if (c.length) await suite?.(c); };
    if (musique) return ecranEnvoi(liste, ajouterPuis, "Ajouter");
    const prets = await photos.ouvrirApercu(liste, { ajout: true });   // validation : retirer, recadrer, puis « Ajouter »
    if (prets?.length) ajouterPuis(prets);
  } });
  async function ajouter(liste) {
    const debut = Date.now(), crees = [];
    let n = 0;
    try {
      for (const f of liste) {
        const id = crypto.randomUUID();
        const chemin = musique ? fichiers.cheminFichier("local", id, f) : `local/${id}.${f.ext || "jpg"}`;
        const blob = musique ? new Blob([f], { type: fichiers.TYPES[fichiers.extensionDe(f.name)] }) : f.blob;
        await ajouts.enregistrer({ chemin, id, sender_id: state.user.id, created_at: new Date(debut + n).toISOString(), blob });
        crees.push(chemin);
        n++;
      }
    } catch { toast("Enregistrement impossible : vérifiez la place sur le téléphone.", "erreur"); }
    if (n) toast(`${n} ${mot}${n > 1 ? "s" : ""} ajoutée${n > 1 ? "s" : ""}`, "info");
    await charger();
    return crees;
  }
  // Copie dans la bibliothèque ce qui a été reçu et n'y est pas encore (cela reste aussi dans la discussion).
  let reception = false;
  async function ajouterRecues() {
    if (reception) return;
    reception = true;
    try {
      const { ajoutees: n, echecs } = await bibliotheque.ajouterRecues(mot);
      toast(echecs ? `${n} ajoutée(s), ${echecs} indisponible(s)` : n ? `${n} ${mot}(s) ajoutée(s)` : `Aucune nouvelle ${mot} reçue.`, "info");
    } catch { toast("Enregistrement impossible : vérifiez la place sur le téléphone.", "erreur"); }
    reception = false;
    await charger();
  }
  const barre = el("div", { class: "am-barre" }, glisseur,
    boutonIcone("am-ajouter", musique ? "Ajouter des musiques" : "Ajouter des photos", svg(PLUS), () => choisirFichiers()), selecteur);

  const finSelection = () => { choisis.clear(); selection = false; majChoix(); };

  // La même barre de sélection que dans la discussion, à la place du titre.
  const prets = new Map();   // chemin -> File, préparé d'avance : le partage exige un geste direct
  let couchePosee = false;
  const choisies = () => tous.filter((m) => choisis.has(m.id)).reverse();   // du plus ancien au plus récent
  const enFichiers = () => choisies().map((m) => prets.get(cheminDe(m)));
  const bouton = (libelle, icone, faire) => boutonIcone("vg-btn", libelle, ICONES[libelle] ? svg(ICONES[libelle]) : "", faire);
  const avecIcone = (b, icone) => { if (!b.firstChild) b.append(menus.icone(icone, 22)); return b; };
  const pretsOuAttendre = () => {
    const l = enFichiers();
    if (l.every(Boolean)) return l;
    toast("Chargement en cours…", "info");
    return null;
  };
  const nbChoisies = el("span", { class: "vg-nb" });
  const btnFavori = avecIcone(bouton("Favori", "favori", () => { basculerFavoris(choisies().map(cleFavori)); finSelection(); dessiner(); }), "favori");
  const btnEpingle = !musique ? null : avecIcone(bouton("Épingler", "epingler", async () => {
    await epinglerElements(choisies(), epinglees);
    finSelection();
    charger();
  }), "epingler");
  const barreHaut = el("div", { class: "vg-barre", hidden: true },
    boutonRetour("Annuler la sélection", () => finSelection()), nbChoisies, btnFavori, btnEpingle || "",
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
      await supprimerElements(choisies());
      finSelection();
      charger();
    }), "supprimer"),
    troisPoints(() => feuille, async () => {
      const blobs = await Promise.all(choisies().map((m) => photos.blobPhoto(cheminDe(m))));
      const l = blobs.map((b, k) => b && (musique ? new File([b], nom(choisies()[k]), { type: b.type }) : photos.enFichier(b, `onlyus-${k + 1}`))).filter(Boolean);
      if (!l.length) return toast("Fichiers indisponibles pour le moment.", "info");
      fermer();
      if (musique) envoyerFichiers(l); else envoyerPhotos(l);
    }));
  tete.append(barreHaut);
  function majBarre() {
    barreHaut.hidden = !selection;
    if (!selection) { couchePosee = false; return; }
    nbChoisies.textContent = String(choisis.size);
    btnFavori.setAttribute("aria-pressed", String(choisies().every((m) => lireFavoris().has(cleFavori(m)))));
    if (btnEpingle) {
      const retirer = choisies().every((m) => epinglees.has(m.id));
      btnEpingle.setAttribute("aria-label", retirer ? "Désépingler" : "Épingler");
      btnEpingle.replaceChildren(menus.icone(retirer ? "desepingler" : "epingler", 22));
    }
    if (!couchePosee) { couchePosee = true; couche(finSelection, () => selection && zone.isConnected); }   // Retour du téléphone
    for (const m of choisies()) {
      const c = cheminDe(m);
      if (!prets.has(c)) photos.blobPhoto(c).then((b) => { if (b) prets.set(c, musique ? new File([b], nom(m), { type: b.type }) : photos.enFichier(b, `onlyus-${prets.size + 1}-${Date.now()}`)); }).catch(() => {});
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
  activerRebonds(corps);
  corps.addEventListener("scroll", noter, { capture: true, passive: true });
  voile.append(barre);
  charger();
}

export const ouvrirSouvenirs = () => ouvrirPage(false);
export const ouvrirPageMusique = () => ouvrirPage(true);
