// Fichiers envoyés comme des messages : le nom et la taille sont dans le chemin (aucune colonne ajoutée).
import { el, toast } from "../outils/ui.js";
import * as photos from "./photos.js";

export const AUDIO = { mp3: "audio/mpeg", m4a: "audio/mp4", aac: "audio/aac", ogg: "audio/ogg", opus: "audio/ogg", wav: "audio/wav" };
export const TYPES = { ...AUDIO, pdf: "application/pdf", txt: "text/plain",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation" };
// Types MIME : le sélecteur du téléphone ne propose que ces documents.
export const DOCUMENTS = Object.entries(TYPES).filter(([e]) => !(e in AUDIO)).flatMap(([e, t]) => [t, `.${e}`]).join(",");
// Uniquement les formats de musique que l'application sait envoyer.
export const MUSIQUES = Object.entries(AUDIO).flatMap(([e, t]) => [t, `.${e}`]).join(",");
export const extensionDe = (nom) => { const e = nom.split(".").pop().toLowerCase(); return TYPES[e] ? e : null; };
export const poids = (n) => (n < 1048576 ? `${Math.ceil(n / 1024)} Ko` : `${(n / 1048576).toFixed(2).replace(".", ",")} Mo`);

// Raison du refus d'un fichier, ou null s'il peut partir.
export function refus(f) {
  const ext = extensionDe(f.name);
  if (!ext) return "Type de fichier non accepté (PDF, Word, Excel, PowerPoint, texte, MP3, M4A, AAC, OGG, WAV).";
  const max = ext in AUDIO ? 16 : 10;
  return !f.size || f.size > max * 1048576 ? `Fichier vide ou trop lourd (${max} Mo maximum).` : null;
}
export function cheminFichier(moi, id, f) {
  const court = f.name.replace(/\.[^.]+$/, "").slice(0, 60);
  const code = btoa(String.fromCharCode(...new TextEncoder().encode(court))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  return `${moi}/${id}_d${f.size}_${code}.${extensionDe(f.name)}`;
}
export function documentDe(chemin) {
  const r = /\/[0-9a-f-]{36}_d(\d+)_([A-Za-z0-9_-]*)\.(pdf|txt|docx|xlsx|pptx|mp3|m4a|aac|ogg|opus|wav)$/.exec(chemin || "");
  if (!r) return null;
  let nom = "Fichier";
  try { nom = new TextDecoder().decode(Uint8Array.from(atob(r[2].replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0))); } catch { /* nom illisible */ }
  return { taille: Number(r[1]), nom: `${nom}.${r[3]}`, ext: r[3], audio: r[3] in AUDIO };
}
export async function ouvrirDocument(chemin) {
  const blob = await photos.blobPhoto(chemin);
  if (!blob) return toast("Fichier indisponible. Vérifiez la connexion.", "erreur");
  const a = el("a", { href: URL.createObjectURL(blob), download: documentDe(chemin).nom });
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}
// Un seul lecteur pour toute l'application : toucher un autre morceau remplace le précédent.
const lecteur = new Audio();
let enCours = null, blobCourant = null, adresse = null, suite = null, suiteDiscussion = null, ouvrirMusique = null;
export const definirOuverture = (f) => { ouvrirMusique = f; };   // toucher une bulle musique : fenêtre de lecture
export const definirSuite = (f) => { suiteDiscussion = f; };
const duree = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
function peindre() {
  for (const b of document.querySelectorAll("[data-audio]")) {
    const actif = b.dataset.audio === enCours;
    const kase = b.querySelector(".doc-case, .fi-case");
    if (kase) {   // note au repos, traits qui bougent pendant la lecture
      kase.classList.toggle("anneau", actif && !lecteur.ended);
      kase.style.setProperty("--p", actif && lecteur.duration ? lecteur.currentTime / lecteur.duration : 0);
      if (!kase.querySelector(".eq")) kase.append(el("span", { class: "eq", "aria-hidden": "true" }, el("i"), el("i"), el("i"), el("i")));
      kase.classList.toggle("joue", actif && !lecteur.paused);
      kase.classList.toggle("en-pause", actif && lecteur.paused && !lecteur.ended);   // triangle ; un autre morceau rend la note
    }
    const petit = b.querySelector("small");
    petit.dataset.base ??= petit.textContent;
    petit.textContent = actif && lecteur.currentTime ? `${petit.dataset.base} · ${duree(lecteur.currentTime)}${isFinite(lecteur.duration) ? ` / ${duree(lecteur.duration)}` : ""}` : petit.dataset.base;
  }
}
for (const n of ["play", "pause", "ended", "timeupdate"]) lecteur.addEventListener(n, peindre);
lecteur.addEventListener("ended", () => { const c = suite?.(enCours); if (c) jouer(c, suite); });
export { lecteur, duree };
export const enLecture = () => enCours;
export const definirEnsuite = (f) => { suite = f; };
export function arreter(cles) {
  if (!cles.includes(enCours)) return;
  lecteur.pause(); enCours = null; suite = null; peindre();
}
export async function jouer(chemin, ensuite = suiteDiscussion, fourni = null) {
  if (enCours === chemin) { if (lecteur.paused) lecteur.play().catch(() => {}); else lecteur.pause(); return; }
  const blob = fourni || await photos.blobPhoto(chemin);
  if (!blob) return toast("Musique indisponible. Vérifiez la connexion.", "erreur");
  suite = ensuite;
  lecteur.pause();
  if (adresse) URL.revokeObjectURL(adresse);
  enCours = chemin;
  try { localStorage.setItem("onlyus-derniere-musique", chemin); } catch { /* non mémorisé */ }
  lecteur.src = adresse = URL.createObjectURL(blobCourant = blob);
  lecteur.play().catch(() => toast("Touchez à nouveau pour lancer la lecture.", "info"));
}
export const rafraichirLecture = peindre;

// Morceau prêt, en pause (fin de liste).
export async function preparer(chemin, ensuite) {
  const blob = await photos.blobPhoto(chemin);
  if (!blob) return;
  suite = ensuite;
  lecteur.pause();
  if (adresse) URL.revokeObjectURL(adresse);
  enCours = chemin;
  lecteur.src = adresse = URL.createObjectURL(blobCourant = blob);
}
// Écoute d'essai : renvoie de quoi remettre la musique d'avant à la fermeture.
export function essai() {
  const avant = { chemin: enCours, blob: blobCourant, temps: lecteur.currentTime, joue: !lecteur.paused, suite };
  let derniere = null;
  try { derniere = localStorage.getItem("onlyus-derniere-musique"); } catch { /* aucune */ }
  lecteur.pause(); enCours = null; suite = null;
  return () => {
    lecteur.pause();
    if (adresse) URL.revokeObjectURL(adresse);
    adresse = null; enCours = avant.chemin; blobCourant = avant.blob; suite = avant.suite;
    try { if (derniere) localStorage.setItem("onlyus-derniere-musique", derniere); else localStorage.removeItem("onlyus-derniere-musique"); } catch { /* non mémorisé */ }
    if (enCours && blobCourant) {
      lecteur.src = adresse = URL.createObjectURL(blobCourant);
      lecteur.addEventListener("loadedmetadata", () => { lecteur.currentTime = avant.temps; }, { once: true });
      if (avant.joue) lecteur.play().catch(() => {});
    } else { enCours = null; lecteur.removeAttribute("src"); lecteur.load(); }
    peindre();
  };
}

/** Bloc de la bulle : case (grise tant que la copie n'est pas sur l'appareil), nom, taille. */
export function bloc(m, bloque = () => false) {
  const d = documentDe(m.media.path);
  const kase = el("span", { class: "doc-case vg-attente", text: d.audio ? "" : d.ext.toUpperCase() });
  if (d.audio) kase.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 18V5l11-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="17" cy="16" r="3"/></svg>';
  photos.urlPhoto(m.media.path).then((u) => { if (u) kase.classList.remove("vg-attente"); });
  queueMicrotask(peindre);
  const b = el("div", { class: "doc-bloc", role: "button", tabindex: "0", onclick: () => { if (m.statut !== "ok" || bloque()) return; if (d.audio) { if (ouvrirMusique) ouvrirMusique(m, b); else jouer(m.media.path); } else window.dispatchEvent(new CustomEvent("onlyus:fichier", { detail: m })); } },
    kase, el("span", { class: "doc-infos" }, el("strong", { text: d.nom }), el("small", { text: poids(d.taille) })));
  if (d.audio) b.dataset.audio = m.media.path;
  return b;
}
