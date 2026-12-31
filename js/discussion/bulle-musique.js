// Bulle d'eau flottante : visible partout, déplaçable, se colle au bord le plus proche, ouvre la fenêtre de lecture.
import { el, toast } from "../outils/ui.js";
import * as fichiers from "./fichiers.js";
import { messagesDocuments } from "./chat-galeries.js";
import { ouvrirLecteur, fileMemorisee } from "./lecteur.js";

const CLE = "onlyus-bulle-musique", MARGE = 8;
const borner = (v, a, b) => Math.min(b, Math.max(a, v));
let bulle = null, place = { bord: "droite", t: 0.65 };   // t : position le long du bord, de 0 à 1
try { place = JSON.parse(localStorage.getItem(CLE)) || place; } catch { /* place par défaut */ }

function limites() {
  const s = getComputedStyle(bulle);   // scroll-margin porte les zones sûres du téléphone (encoche, barre du bas)
  const n = (v) => parseFloat(v) || 0;
  // zone réellement visible (clavier, barres du navigateur) ; taille connue même quand la bulle est masquée
  const v = window.visualViewport, gauche = v?.offsetLeft || 0, haut = v?.offsetTop || 0;
  const l = Math.min(v?.width || innerWidth, document.documentElement.clientWidth), h = Math.min(v?.height || innerHeight, innerHeight);
  const x0 = gauche + MARGE + n(s.scrollMarginLeft), y0 = haut + MARGE + n(s.scrollMarginTop);
  return { x0, y0,
    x1: Math.max(x0, gauche + l - (bulle.offsetWidth || 54) - MARGE - n(s.scrollMarginRight)),
    y1: Math.max(y0, haut + h - (bulle.offsetHeight || 54) - MARGE - n(s.scrollMarginBottom)) };
}
const poser = (x, y) => { bulle.style.transform = `translate3d(${x}px, ${y}px, 0)`; };
function ranger() {
  const { x0, y0, x1, y1 } = limites(), { bord } = place, t = borner(Number(place.t) || 0, 0, 1);
  if (bord === "gauche" || bord === "droite") poser(bord === "gauche" ? x0 : x1, y0 + t * (y1 - y0));
  else poser(x0 + t * (x1 - x0), bord === "haut" ? y0 : y1);
}
function coller(x, y) {
  const { x0, y0, x1, y1 } = limites();
  const [bord] = Object.entries({ gauche: x - x0, droite: x1 - x, haut: y - y0, bas: y1 - y }).sort((a, b) => a[1] - b[1])[0];
  const vertical = bord === "gauche" || bord === "droite";
  place = { bord, t: borner((vertical ? (y - y0) / (y1 - y0) : (x - x0) / (x1 - x0)) || 0, 0, 1) };
  try { localStorage.setItem(CLE, JSON.stringify(place)); } catch { /* non mémorisé */ }
  ranger();
}

function ouvrir() {
  const l = messagesDocuments(true).sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
  const joue = !fichiers.lecteur.paused && fichiers.enLecture();
  let derniere = null;
  try { derniere = localStorage.getItem("onlyus-derniere-musique"); } catch { /* aucune */ }
  const morceaux = l.map((m) => ({ chemin: m.chemin, nom: m.nom }));
  if (joue && !morceaux.some((m) => m.chemin === joue) && fichiers.documentDe(joue)) morceaux.unshift({ chemin: joue, nom: fichiers.documentDe(joue).nom });
  if (!morceaux.length) return toast("Aucune musique pour le moment.", "info");
  const i = Math.max(0, morceaux.findIndex((m) => m.chemin === (joue || derniere)));
  const file = [...morceaux.slice(i), ...morceaux.slice(0, i)];   // le morceau courant d'abord : tous les autres sont « à suivre »
  const cible = file[0].chemin;
  const gardee = fileMemorisee?.some((m) => m.chemin === cible) ? fileMemorisee.filter((m) => morceaux.some((x) => x.chemin === m.chemin)) : null;
  ouvrirLecteur(gardee || file, cible, { repos: !joue });
}

const peindre = () => bulle?.classList.toggle("joue", !fichiers.lecteur.paused);
for (const n of ["play", "pause", "ended"]) fichiers.lecteur.addEventListener(n, peindre);

const CLE_MASQUEE = "onlyus-bulle-masquee";
export const bulleMasquee = () => { try { return localStorage.getItem(CLE_MASQUEE) === "1"; } catch { return false; } };
export function masquerBulle(oui) {
  try { localStorage.setItem(CLE_MASQUEE, oui ? "1" : "0"); } catch { /* non mémorisé */ }
  if (oui) retirerBulleMusique(); else montrerBulleMusique();
}

export function montrerBulleMusique() {
  if (bulle || bulleMasquee()) return;
  bulle = el("button", { type: "button", class: "bulle-musique", "aria-label": "Musique" });
  bulle.innerHTML = '<span class="bm-forme"><span class="bm-eau"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 18V5l11-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="17" cy="16" r="3"/></svg></span></span>';
  const forme = bulle.firstChild;
  let doigt = null, glisse = false;
  bulle.addEventListener("pointerdown", (e) => {
    const r = bulle.getBoundingClientRect();
    doigt = { id: e.pointerId, dx: e.clientX - r.left, dy: e.clientY - r.top, x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY };
    glisse = false;
    bulle.setPointerCapture(e.pointerId);
  });
  bulle.addEventListener("pointermove", (e) => {
    if (!doigt || e.pointerId !== doigt.id) return;
    if (!glisse && Math.hypot(e.clientX - doigt.x0, e.clientY - doigt.y0) < 8) return;   // simple toucher
    glisse = true;
    bulle.classList.add("tiree");
    const vx = e.clientX - doigt.x, vy = e.clientY - doigt.y, k = Math.min(0.35, Math.hypot(vx, vy) / 60);
    const a = Math.atan2(vy, vx);   // la goutte s'étire dans le sens du mouvement
    forme.style.transform = `rotate(${a}rad) scale(${1 + k}, ${1 - k * 0.6}) rotate(${-a}rad)`;
    doigt.x = e.clientX; doigt.y = e.clientY;
    const z = limites();
    poser(borner(e.clientX - doigt.dx, z.x0, z.x1), borner(e.clientY - doigt.dy, z.y0, z.y1));
  });
  const lacher = (e) => {
    if (!doigt || e.pointerId !== doigt.id) return;
    doigt = null;
    bulle.classList.remove("tiree");
    forme.style.transform = "";
    if (glisse) { const r = bulle.getBoundingClientRect(); coller(r.left, r.top); }
  };
  bulle.addEventListener("pointerup", lacher);
  bulle.addEventListener("pointercancel", lacher);
  bulle.addEventListener("click", (e) => { e.stopPropagation(); if (!glisse || !e.detail) ouvrir(); glisse = false; });
  document.body.append(bulle);
  ranger(); peindre();
  addEventListener("resize", ranger);
  window.visualViewport?.addEventListener("resize", ranger);
  window.visualViewport?.addEventListener("scroll", ranger);
}

export function retirerBulleMusique() {
  removeEventListener("resize", ranger);
  window.visualViewport?.removeEventListener("resize", ranger);
  window.visualViewport?.removeEventListener("scroll", ranger);
  bulle?.remove();
  bulle = null;
}
