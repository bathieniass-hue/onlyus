// Écran d'un album (ou compilation) créé à la main : un grand nom sur une seule ligne, la première photo en couverture.
import { el, toast } from "../outils/ui.js";
import { couche } from "../outils/navigation.js";
import { svg, boutonIcone } from "./surcouche.js";

const FLECHE = '<path d="M19 12H5M11 6l-6 6 6 6"/>', POINTS = '<path d="M12 5h.01M12 12h.01M12 19h.01"/>';
const PARTAGE = '<circle cx="6" cy="12" r="2.5"/><circle cx="17" cy="6" r="2.5"/><circle cx="17" cy="18" r="2.5"/><path d="m8.5 11 6-3.5M8.5 13l6 3.500"/>';
const AJOUT = '<path d="M13 5H5v14h14v-8M5 16l4-4 5 5M18 2v6M15 5h6"/>';
const CRAYON = '<path d="M4 20l4-1L19 8l-3-3L5 16z"/>';

/** album : {id, nom, chemins…} ; nom vide = création. personne = album fixe (pas de nom à saisir). actions : {portrait, elements, grille, couverture, ajouter, partager, sauver, supprimer, ferme} */
export function ouvrirAlbum(album, musique, actions) {
  const fixe = Boolean(album.personne);
  let ouvert = true, cree = Boolean(album.nom);
  const h = innerHeight;   // mesuré avant le clavier : le nom ne bouge plus ensuite
  const nom = el("input", { type: "text", class: "al-nom", maxlength: "40", value: album.nom, placeholder: "Nom", autocomplete: "off", enterkeyhint: "done", "aria-label": "Nom de l'album" });
  const date = el("p", { class: "al-date", text: new Date(album.created_at).toLocaleDateString("fr-FR", { day: "numeric", month: "short", year: "numeric" }) });
  const valider = el("button", { type: "button", class: "al-valider", text: "Valider" });
  const fond = el("div", { class: "al-fond" });
  const couv = el("div", { class: "al-couv" }, fond, nom, date, valider);
  const contenu = el("div", { class: "al-contenu" });
  const ajout = el("button", { type: "button", class: "al-grand", onclick: () => actions.ajouter() });
  ajout.innerHTML = svg('<path d="M12 5v14M5 12h14"/>');
  ajout.append(el("span", { text: musique ? "Ajouter des musiques" : "Ajouter des photos" }));
  const grand = el("div", { class: "al-vide" }, el("p", { text: musique ? "Cette compilation est vide." : "Cet album est vide." }), ajout);
  const pilule = el("div", { class: "al-pilule" });
  const menu = el("div", { class: "al-menu", hidden: true }, el("button", { type: "button", text: "Supprimer l'album", onclick: async () => {
    menu.hidden = true;
    if (await actions.supprimer()) fermer();
  } }));
  const points = boutonIcone("al-rond al-points", "Plus d'options", svg(POINTS), () => { menu.hidden = !menu.hidden; });
  const ecran = el("div", { class: "al-ecran", role: "dialog", "aria-modal": "true", "aria-label": "Album" },
    boutonIcone("al-rond al-retour", "Retour", svg(FLECHE), () => fermer()), points, menu, couv, contenu, grand, pilule);
  ecran.classList.toggle("al-musique", musique);
  couv.classList.toggle("portrait", Boolean(actions.portrait));
  ecran.style.setProperty("--al-h", `${h}px`);

  // La police diminue tant que le nom dépasse : il reste toujours sur une ligne.
  const ajuster = () => {
    let taille = 72;
    nom.style.fontSize = `${taille}px`;
    while (taille > 16 && nom.scrollWidth > nom.clientWidth) nom.style.fontSize = `${taille -= 2}px`;
    nom.scrollLeft = 0;
  };
  async function dessiner() {
    const liste = await actions.elements();
    if (!ouvert) return;
    valider.hidden = !nom.readOnly ? false : true;
    points.hidden = !cree || fixe;
    grand.hidden = !cree || !nom.readOnly || liste.length > 0;
    pilule.hidden = !cree || !nom.readOnly || !liste.length;
    couv.classList.toggle("vide", !liste.length);
    ecran.querySelector(".al-barre")?.remove();
    if (fixe) date.textContent = `${liste.length} photo${liste.length > 1 ? "s" : ""}`;
    const couverture = liste.length ? await actions.couverture(liste[0]) : null;
    // Moi / Ma moitié : la première photo ajoutée, assombrie, derrière le portrait.
    if (actions.portrait) couverture?.classList.add("al-arriere");
    fond.replaceChildren(...[couverture, actions.portrait].filter(Boolean));
    contenu.replaceChildren(...(liste.length ? [actions.grille(liste, dessiner)] : []));
  }
  let enCours = false;
  const confirmer = async () => {
    if (enCours || !ouvert || nom.readOnly) return;
    const texte = nom.value.trim();
    if (!texte) { toast("Donnez un nom à l'album.", "info"); return nom.focus(); }
    enCours = true;
    album.nom = nom.value = texte;
    try { await actions.sauver(); cree = true; nom.readOnly = true; nom.blur(); ajuster(); dessiner(); }
    catch { toast("Enregistrement impossible.", "erreur"); }
    enCours = false;
  };
  // Clavier refermé = nom validé. Android ne retire pas toujours le focus : on surveille aussi la hauteur visible.
  const auto = () => { if (nom.value.trim()) confirmer(); };
  let clavier = false;
  const hauteur = () => {
    const v = visualViewport.height;
    if (v < h - 150) clavier = true;
    else if (clavier && v > h - 80) { clavier = false; auto(); }
  };
  visualViewport?.addEventListener("resize", hauteur);
  nom.addEventListener("blur", () => setTimeout(auto, 250));   // délai : « Retour » ferme l'écran avant
  valider.addEventListener("click", confirmer);
  nom.addEventListener("input", ajuster);
  nom.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); confirmer(); } });
  pilule.append(
    boutonIcone("al-outil", "Partager", svg(PARTAGE), () => actions.partager()),
    boutonIcone("al-outil", musique ? "Ajouter des musiques" : "Ajouter des photos", svg(AJOUT), () => actions.ajouter()));
  if (!fixe) pilule.append(boutonIcone("al-outil", "Renommer", svg(CRAYON), () => { nom.readOnly = false; nom.focus(); dessiner(); }));

  function fermer() {
    if (!ouvert) return;
    ouvert = false; removeEventListener("hashchange", fermer); visualViewport?.removeEventListener("resize", hauteur); ecran.remove(); actions.ferme();
  }
  nom.readOnly = cree;
  document.body.append(ecran);
  addEventListener("hashchange", fermer);
  couche(fermer, () => ouvert);
  ajuster();
  if (!cree) nom.focus();   // dans le même geste que le toucher : le clavier s'ouvre
  dessiner();
  return { dessiner, fermer, noeud: ecran };
}
