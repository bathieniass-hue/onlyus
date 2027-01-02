// Fenêtre « Ajouter » et écran de sélection réutilisable (photos ou musiques déjà dans la discussion ou la bibliothèque).
import * as photos from "./photos.js";
import * as fichiers from "./fichiers.js";
import { couche } from "../outils/navigation.js";
import { el, toast } from "../outils/ui.js";

const ICONES = {
  camera: '<path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/>',
  discussion: '<path d="M4 5h16v11H9l-5 4z"/>',
  telephone: '<rect x="7" y="3" width="10" height="18" rx="2"/><path d="M11 18h2"/>',
  bibliotheque: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m21 16-5-5-8 8"/>',
};
const dessin = (t) => { const s = el("span"); s.innerHTML = `<svg viewBox="0 0 24 24">${t}</svg>`; return s; };
const estVideo = (c) => /\.(mp4|mov|webm)$/i.test(c);

function calque(classe, ...contenu) {
  const n = el("div", { class: classe }, ...contenu);
  let auRetrait = null;
  const fermer = () => { if (!n.isConnected) return; removeEventListener("hashchange", fermer); n.remove(); auRetrait?.(); };
  document.body.append(n);
  addEventListener("hashchange", fermer);
  couche(fermer, () => n.isConnected);
  return { n, fermer, quandFerme: (f) => { auRetrait = f; } };
}

/** choix : [[cle, texte, faire]] — fenêtre venant du bas ; toucher la partie assombrie la ferme. */
export function fenetreAjout(choix) {
  const feuille = el("div", { class: `sa-feuille n${choix.length}`, role: "dialog", "aria-label": "Ajouter" });
  const { n, fermer } = calque("sa-voile", feuille);
  n.addEventListener("click", (e) => { if (e.target === n) fermer(); });
  // Tirer la fenêtre vers le bas la ferme.
  let depart = null, dy = 0, quand = 0;
  feuille.addEventListener("touchstart", (e) => { if (e.touches.length === 1) { depart = e.touches[0].clientY; dy = 0; quand = performance.now(); } }, { passive: true });
  feuille.addEventListener("touchmove", (e) => {
    if (depart === null) return;
    dy = Math.max(0, e.touches[0].clientY - depart);
    if (dy > 6 && e.cancelable) e.preventDefault();
    feuille.style.transition = "none";
    feuille.style.transform = `translateY(${dy}px)`;
  }, { passive: false });
  const lacher = () => {
    if (depart === null) return;
    depart = null;
    feuille.style.transition = "transform .2s";
    const vite = dy > 30 && dy / (performance.now() - quand) > 0.5;
    if (dy > feuille.offsetHeight / 4 || vite) { feuille.style.transform = "translateY(100%)"; setTimeout(fermer, 200); }
    else feuille.style.transform = "";
  };
  feuille.addEventListener("touchend", lacher);
  feuille.addEventListener("touchcancel", lacher);
  feuille.append(el("div", { class: "sa-poignee", "aria-hidden": "true" }));
  feuille.append(...choix.map(([cle, texte, faire]) => el("button", { type: "button", class: `sp-tuile sa-${cle}`, onclick: () => { fermer(); faire(); } },
    el("span", { class: "sp-pastille" }, dessin(ICONES[cle])), el("span", { text: texte }))));
}

// Vérifier un élément avant de le choisir. Une musique s'écoute à l'essai : la lecture d'avant reprend à la fermeture.
async function apercu(chemin, musique) {
  const blob = await photos.blobPhoto(chemin).catch(() => null);
  if (!blob) return toast("Fichier indisponible.", "erreur");
  const retour = el("button", { type: "button", class: "sa-retour", "aria-label": "Retour", text: "‹" });
  let media, url = null, remettre = null;
  if (musique) {
    remettre = fichiers.essai();
    fichiers.jouer(chemin, null, blob);
    media = el("div", { class: "sa-son" }, el("strong", { text: fichiers.documentDe(chemin)?.nom || "Musique" }),
      el("button", { type: "button", text: "Lecture / Pause", onclick: () => fichiers.jouer(chemin, null) }));
  } else {
    url = URL.createObjectURL(blob);
    media = estVideo(chemin) ? el("video", { src: url, controls: "", autoplay: "", playsinline: "" }) : el("img", { src: url, alt: "" });
  }
  const c = calque("sa-apercu", retour, media);
  c.quandFerme(() => { remettre?.(); if (url) URL.revokeObjectURL(url); });
  retour.onclick = c.fermer;
}

/** chemins : à proposer ; valider(choisis) reçoit les chemins cochés. */
export function ecranSelection({ titre, chemins, musique = false, vignette, valider }) {
  const choisis = new Set();
  const ok = el("button", { type: "button", class: "sa-valider", text: "Valider", disabled: "" });
  const tout = el("button", { type: "button", class: "sa-tout", text: "Tout sélectionner" });
  const retour = el("button", { type: "button", class: "sa-retour", "aria-label": "Retour", text: "‹" });
  const zone = el("div", { class: musique ? "sa-liste" : "sa-grille" });
  const c = calque("sa-ecran", el("header", {}, retour, el("h3", { text: titre }), ok), tout, zone);
  retour.onclick = c.fermer;
  const ronds = new Map();
  const maj = () => {
    for (const [chemin, r] of ronds) { const oui = choisis.has(chemin); r.textContent = oui ? "✓" : ""; r.setAttribute("aria-pressed", String(oui)); }
    ok.disabled = !choisis.size;
    ok.textContent = choisis.size ? `Valider (${choisis.size})` : "Valider";
    tout.textContent = choisis.size === chemins.length ? "Tout désélectionner" : "Tout sélectionner";
  };
  tout.onclick = () => { const plein = choisis.size === chemins.length; choisis.clear(); if (!plein) chemins.forEach((x) => choisis.add(x)); maj(); };
  ok.onclick = () => { c.fermer(); valider(chemins.filter((x) => choisis.has(x))); };
  for (const chemin of chemins) {
    const rond = el("button", { type: "button", class: "sa-rond", "aria-label": "Sélectionner", onclick: () => { if (!choisis.delete(chemin)) choisis.add(chemin); maj(); } });
    ronds.set(chemin, rond);
    let corps;
    if (musique) corps = el("span", { text: `♪ ${fichiers.documentDe(chemin)?.nom || "Musique"}` });
    else {
      corps = el("img", { alt: "", loading: "lazy" });
      (estVideo(chemin) ? vignette(chemin) : photos.urlPhoto(chemin)).then((u) => { if (u) corps.src = u; }).catch(() => {});
    }
    const voir = el("button", { type: "button", class: "sa-voir", "aria-label": "Vérifier", onclick: () => apercu(chemin, musique) }, corps, ...(estVideo(chemin) ? [el("i", { text: "▶" })] : []));
    zone.append(el("div", { class: "sa-case" }, voir, rond));
  }
  if (!chemins.length) { tout.hidden = true; zone.replaceChildren(el("p", { text: "Rien à proposer pour le moment." })); }
  maj();
}

/** Appareil photo intégré (le même que dans la discussion). secours : appareil du téléphone si la caméra est refusée. */
export async function appareilPhoto(prise, secours) {
  if (!navigator.mediaDevices?.getUserMedia) return secours();
  let flux = null, face = "environment";
  const video = el("video", { class: "cam-video", playsinline: "", autoplay: "" });
  video.muted = true;
  const quitter = el("button", { type: "button", class: "sp-bouton cam", "aria-label": "Fermer l'appareil photo", text: "✕" });
  const tourner = el("button", { type: "button", class: "sp-bouton cam", "aria-label": "Changer de caméra", text: "⟲" });
  const declencheur = el("button", { type: "button", class: "cam-declencheur", "aria-label": "Prendre la photo" }, el("span"));
  const c = calque("camera-photo sa-appareil", el("div", { class: "cam-haut" }, quitter, tourner), video, el("div", { class: "cam-bas" }, declencheur));
  const arreter = () => { flux?.getTracks().forEach((t) => t.stop()); flux = null; };
  c.quandFerme(arreter);
  quitter.onclick = c.fermer;
  async function demarrer() {
    arreter();
    const f = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: face }, width: { ideal: 1920 } }, audio: false });
    if (!c.n.isConnected) return f.getTracks().forEach((t) => t.stop());   // fermé pendant la demande d'autorisation
    video.srcObject = flux = f;
    await video.play().catch(() => {});
  }
  tourner.onclick = () => { face = face === "environment" ? "user" : "environment"; demarrer().catch(() => toast("Caméra indisponible.", "erreur")); };
  declencheur.onclick = () => {
    if (!video.videoWidth) return;
    const t = document.createElement("canvas");
    t.width = video.videoWidth; t.height = video.videoHeight;
    const g = t.getContext("2d");
    if (face === "user") { g.translate(t.width, 0); g.scale(-1, 1); }
    g.drawImage(video, 0, 0);
    t.toBlob((b) => {
      if (!b) return toast("Photo impossible.", "erreur");
      c.fermer();
      prise(new File([b], `camera-${Date.now()}.jpg`, { type: "image/jpeg" }));
    }, "image/jpeg", 0.92);
  };
  try { await demarrer(); } catch { c.fermer(); secours(); }
}
