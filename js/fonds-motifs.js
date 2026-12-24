// Fonds dessinés sur l'appareil (SVG). Animations « SMIL » : aucune ressource externe, compatible CSP.
const L = 360, H = 780;
const svg = (corps) => `<svg xmlns="http://www.w3.org/2000/svg" width="${L}" height="${H}" viewBox="0 0 ${L} ${H}" preserveAspectRatio="xMidYMid slice">${corps}</svg>`;
const boucle = (attr, valeurs, dur, debut = 0) => `<animate attributeName="${attr}" values="${valeurs}" dur="${dur}s" begin="-${debut}s" repeatCount="indefinite"/>`;

function degradeAnime(a, b, c) {
  const arret = (o, cs) => `<stop offset="${o}" stop-color="${cs[0]}">${boucle("stop-color", [...cs, cs[0]].join(";"), 12)}</stop>`;
  return svg(`<linearGradient id="g" x1="0" y1="0" x2=".4" y2="1">${arret(0, [a, b, c])}${arret(1, [b, c, a])}</linearGradient><rect width="${L}" height="${H}" fill="url(#g)"/>`);
}

function motif(fond, encre, forme, pas = 60) {
  return svg(`<pattern id="m" width="${pas}" height="${pas}" patternUnits="userSpaceOnUse"><path d="${forme}" fill="${encre}"/></pattern><rect width="${L}" height="${H}" fill="${fond}"/><rect width="${L}" height="${H}" fill="url(#m)"/>`);
}

// Formes qui montent ou tombent ; positions fixes pour que le fond soit identique à chaque fois
function pluie(haut, bas, couleur, forme, monte, nombre = 16) {
  let dessin = `<linearGradient id="f" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${haut}"/><stop offset="1" stop-color="${bas}"/></linearGradient><rect width="${L}" height="${H}" fill="url(#f)"/>`;
  for (let i = 0; i < nombre; i++) {
    const x = (i * 137) % L, taille = 0.6 + (i % 4) * 0.25, dur = 9 + (i % 5) * 2;
    const [de, a] = monte ? [H + 40, -40] : [-40, H + 40];
    dessin += `<path d="${forme}" fill="${couleur}" opacity=".75"><animateTransform attributeName="transform" type="translate" values="${x} ${de};${x + 30} ${(de + a) / 2};${x} ${a}" dur="${dur}s" begin="-${(i * 1.7) % dur}s" repeatCount="indefinite"/><animateTransform attributeName="transform" type="scale" additive="sum" values="${taille};${taille}" dur="${dur}s" repeatCount="indefinite"/></path>`;
  }
  return svg(dessin);
}

const COEUR = "M12 21C5 15 2 12 2 8a5 5 0 0 1 10-1 5 5 0 0 1 10 1c0 4-3 7-10 13z";
const ROND = "M0 8a8 8 0 1 0 16 0a8 8 0 1 0-16 0z";
const ETOILE = "M8 0l2 6 6 2-6 2-2 6-2-6-6-2 6-2z";
const PETALE = "M0 0C10-8 20 4 12 16C2 16-6 8 0 0z";

export const DEGRADES_ANIMES = [
  ["da1", degradeAnime("#bde3fb", "#f6d3da", "#e6d5ff")], ["da2", degradeAnime("#ff7e5f", "#ec4899", "#8b5cf6")],
  ["da3", degradeAnime("#0f2027", "#1d4ed8", "#6d28d9")], ["da4", degradeAnime("#0f766e", "#0e5a6b", "#84cc16")],
  ["da5", degradeAnime("#ffecd2", "#fcb69f", "#fbc2eb")], ["da6", degradeAnime("#a1c4fd", "#c2e9fb", "#d4fc79")],
  ["da7", degradeAnime("#5b1a2e", "#be123c", "#3b1d5e")], ["da8", degradeAnime("#232526", "#414345", "#0e5a6b")],
];
export const MOTIFS = [
  ["mo1", motif("#fde7ee", "#f4a8bf", COEUR)], ["mo2", motif("#dff1ff", "#9fd3f5", ROND, 40)],
  ["mo3", motif("#111b3d", "#5b6bb5", ETOILE, 48)], ["mo4", motif("#f4ece1", "#d9c3a3", PETALE, 52)],
  ["mo5", motif("#e8f7e4", "#a8d99a", PETALE, 44)], ["mo6", motif("#efe4ff", "#c4a6f0", COEUR, 44)],
  ["mo7", motif("#0b141a", "#2c4a5c", ROND, 34)], ["mo8", motif("#fff3d6", "#f6c35c", ETOILE, 46)],
];
export const ANIMES = [
  ["an1", pluie("#bde3fb", "#f6d3da", "#e98fa6", PETALE, false)], ["an2", pluie("#3b1d5e", "#111b3d", "#ff8fb1", COEUR, true)],
  ["an3", pluie("#0b141a", "#111b3d", "#fff6c8", ETOILE, false, 22)], ["an4", pluie("#0e5a6b", "#0b141a", "#bdeeff", ROND, true)],
  ["an5", pluie("#ffd6e0", "#efd9ff", "#ffffff", COEUR, true)], ["an6", pluie("#ffe5c2", "#fcb69f", "#ffffff", PETALE, false)],
  ["an7", pluie("#111b3d", "#3b1d5e", "#ffffff", ROND, true, 24)], ["an8", pluie("#1d4ed8", "#0b141a", "#ffe9a8", ETOILE, true, 20)],
];

// Personnalisés : deux couleurs choisies (et une forme pour les animés)
export const FORMES = { "cœurs": COEUR, "pétales": PETALE, "étoiles": ETOILE, "bulles": ROND };
export const degradePerso = (a, b) => degradeAnime(a, b, a);
export function animePerso(a, b, forme) {
  const clair = [1, 3, 5].reduce((n, i) => n + parseInt(a.slice(i, i + 2), 16), 0) > 510;   // formes visibles sur fond clair ou foncé
  return pluie(a, b, clair ? "#e98fa6" : "#ffffff", FORMES[forme], forme !== "pétales");
}
