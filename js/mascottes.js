// Mascottes officielles d'OnlyUs : Lui (garçon) et Elle (fille). Dessin SVG « jouet 3D » (dégradés + reflets), animé en CSS.
// Ressemblance : modifier UNIQUEMENT les couleurs ci-dessous (l = clair, c = teinte, d = ombre).
import { el } from "./ui.js";

const LOOK = {
  garcon: { peau: ["#ffe2c9", "#f4c7a1", "#d9966b"], cheveux: ["#7a5236", "#3a2418"], yeux: "#4b2e1c", haut: ["#38bdf8", "#0369a1"] },
  fille:  { peau: ["#ffe6d4", "#f6cdb0", "#e0a37c"], cheveux: ["#9a6038", "#4a2a18"], yeux: "#5a3a24", haut: ["#f9a8d4", "#db2777"], noeud: "#ec4899" },
};

let compteur = 0;   // ids de dégradés uniques : le duo existe à plusieurs endroits à la fois (chargement, accueil, discussion)
function dessin(role, salue) {
  const u = `${role}${++compteur}`;
  const k = LOOK[role], fille = role === "fille", [pl, pc, pd] = k.peau, [cl, cd] = k.cheveux;
  const P = `url(#${u}-p)`, C = `url(#${u}-c)`, H = `url(#${u}-h)`;
  const x = (v) => (fille ? v : 120 - v);   // le bras levé est toujours du côté extérieur du duo (Lui à gauche, Elle à droite)
  const oeil = (cx) => `<g class="oeil"><ellipse cx="${cx}" cy="68" rx="9" ry="10.5" fill="#fff"/><circle cx="${cx}" cy="69" r="7.2" fill="${k.yeux}"/>
    <circle cx="${cx}" cy="69" r="3.6" fill="#1a0f0a"/><circle cx="${cx - 2.6}" cy="65.5" r="2.6" fill="#fff"/><circle cx="${cx + 2.6}" cy="72" r="1.2" fill="#fff"/></g>`;
  const brasHaut = salue ? `<g class="bras"><path d="M${x(90)} 124 C${x(104)} 122 ${x(114)} 108 ${x(115)} 90" stroke="${pc}" stroke-width="11" stroke-linecap="round" fill="none"/>
    <circle cx="${x(115)}" cy="82" r="8.5" fill="${P}"/><path d="M${x(88)} 124 L${x(99)} 119" stroke="${k.haut[0]}" stroke-width="16" stroke-linecap="round"/></g>` : "";
  const cheveuxArriere = fille ? `<path d="M16 60 C10 20 36 8 60 8 C86 8 110 20 104 60 C108 90 104 112 96 120 L24 120 C16 112 12 90 16 60Z" fill="${C}"/>` : "";
  const cheveuxAvant = fille
    ? `<path d="M22 58 C18 26 40 13 60 13 C82 13 102 26 98 58 C88 47 78 35 62 32 C50 41 34 47 22 58Z" fill="${C}"/>
       <path d="M22 58 C19 72 20 86 25 96 C29 86 29 72 29 62Z M98 58 C101 72 100 86 95 96 C91 86 91 72 91 62Z" fill="${C}"/>
       <g fill="${k.noeud}"><ellipse cx="80" cy="20" rx="9" ry="6" transform="rotate(-25 80 20)"/><ellipse cx="94" cy="26" rx="9" ry="6" transform="rotate(25 94 26)"/><circle cx="87" cy="23" r="4" fill="#be185d"/></g>`
    : `<path d="M19 60 C15 28 37 13 60 13 C84 13 105 28 101 60 C95 47 85 40 73 37 C61 45 41 43 31 49 C26 52 22 56 19 60Z" fill="${C}"/>
       <path d="M50 19 C52 4 72 4 80 15 C72 12 62 14 50 19Z" fill="${C}"/>`;
  return `<svg viewBox="-8 0 136 150" aria-hidden="true" focusable="false">
  <defs>
    <radialGradient id="${u}-p" cx=".35" cy=".3" r=".85"><stop offset="0" stop-color="${pl}"/><stop offset=".55" stop-color="${pc}"/><stop offset="1" stop-color="${pd}"/></radialGradient>
    <linearGradient id="${u}-c" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${cl}"/><stop offset="1" stop-color="${cd}"/></linearGradient>
    <linearGradient id="${u}-h" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${k.haut[0]}"/><stop offset="1" stop-color="${k.haut[1]}"/></linearGradient>
  </defs>
  <ellipse class="ombre" cx="60" cy="145" rx="34" ry="5" fill="#0c4a6e" opacity=".18"/>
  <g class="corps">
    ${cheveuxArriere}
    <path d="M22 146 C22 116 38 104 60 104 C82 104 98 116 98 146Z" fill="${H}"/>
    <path d="M48 104 Q60 118 72 104" stroke="#fff" stroke-opacity=".5" stroke-width="3" fill="none" stroke-linecap="round"/>
    <rect x="52" y="90" width="16" height="18" rx="7" fill="${pd}"/>
    ${brasHaut}
    <circle cx="20" cy="68" r="7" fill="${P}"/><circle cx="100" cy="68" r="7" fill="${P}"/>
    <ellipse cx="60" cy="62" rx="40" ry="38" fill="${P}"/>
    <ellipse cx="31" cy="82" rx="7" ry="4.5" fill="#ff6f8a" opacity=".35"/><ellipse cx="89" cy="82" rx="7" ry="4.5" fill="#ff6f8a" opacity=".35"/>
    ${oeil(44)}${oeil(76)}
    <path d="M35 52 Q44 47 53 51 M67 51 Q76 47 85 52" stroke="${cd}" stroke-width="3" stroke-linecap="round" fill="none"/>
    <path d="M57 78 Q60 81 63 78" stroke="${pd}" stroke-width="2" stroke-linecap="round" fill="none"/>
    <path d="M49 84 Q60 100 71 84Z" fill="#8c2f39"/><path d="M54 91 Q60 87 66 91 Q60 96 54 91Z" fill="#ff8fa3"/>
    ${cheveuxAvant}
    <ellipse cx="47" cy="24" rx="13" ry="4" fill="#fff" opacity=".28" transform="rotate(-18 47 24)"/>
  </g></svg>`;
}

/** Une mascotte. role : "garcon" | "fille". salue : lève le bras. Un toucher la fait sauter. */
export function mascotte(role, { salue = false } = {}) {
  const n = el("span", { class: `mascotte ${role}` });
  n.innerHTML = dessin(role, salue);   // contenu 100 % maison : aucune donnée extérieure
  n.addEventListener("click", () => { n.classList.add("saute"); });
  n.addEventListener("animationend", (e) => { if (e.animationName === "masc-saute") n.classList.remove("saute"); });
  return n;
}

/** Le duo officiel. entree : arrivée animée (ouverture). petit : taille réduite (écrans vides). */
export function duo({ salue = false, entree = false, petit = false } = {}) {
  return el("div", { class: `duo${entree ? " entree" : ""}${petit ? " petit" : ""}` },
    mascotte("garcon", { salue }), mascotte("fille", { salue }),
    el("span", { class: "coeur", "aria-hidden": "true", text: "♥" }));
}
