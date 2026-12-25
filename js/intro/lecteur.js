// OnlyUs : lecteur de l'introduction. Posé par-dessus l'application, sans la modifier.
import { jouerEcran1 } from "./ecran-1.js";
import { jouerEcran2 } from "./ecran-2.js";
import { jouerEcran3 } from "./ecran-3.js";
import { jouerEcran4 } from "./ecran-4.js";
import { jouerEcran5 } from "./ecran-5.js";
import { jouerEcran6 } from "./ecran-6.js";

// RÉGLAGE : "test" = à chaque ouverture ; "production" = première ouverture seulement ; "off" = désactivée.
// Ouvrir l'adresse avec ?intro=1 la joue dans tous les cas (aperçu).
const MODE = "production";
const CLE = "onlyus-intro-finale";   // nouvelle clé : les anciens essais ne comptent pas
const ECRANS = [jouerEcran1, jouerEcran2, jouerEcran3, jouerEcran4, jouerEcran5, jouerEcran6];

function dejaVue() { try { return localStorage.getItem(CLE) === "1"; } catch { return false; } }
function memoriser() { try { localStorage.setItem(CLE, "1"); } catch { /* ignoré */ } }

function doitJouer() {
  if (document.documentElement.dataset.installation) return false;   // écran d'installation d'abord
  // Jamais par-dessus un lien de connexion (mot de passe oublié) ni une ouverture directe sur la discussion (notification)
  if (/access_token|type=recovery|error_description|[?&]code=/.test(location.hash + location.search)) return false;
  if (location.hash.startsWith("#/discussion")) return false;
  if (new URLSearchParams(location.search).has("intro")) return true;
  return MODE === "test" || (MODE === "production" && !dejaVue());
}

const calme = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

// Petit élément animé qui part du doigt, retiré à la fin
function eclat(x, y, styles, images, options) {
  const n = document.createElement("div");
  n.className = "intro-eclat";
  Object.assign(n.style, { left: x + "px", top: y + "px" }, styles);
  document.body.append(n);
  n.animate(images, { fill: "both", ...options }).onfinish = () => n.remove();
}

// Toucher : une onde rose, quelques pétales et une courte vibration (pas de vibration sur iPhone)
function toucher(x, y) {
  navigator.vibrate?.(25);
  eclat(x, y, { width: "70px", height: "70px", margin: "-35px", borderRadius: "50%", border: "2px solid #eaa9b8", boxShadow: "0 0 18px #fff" },
    [{ opacity: 1, transform: "scale(.2)" }, { opacity: 0, transform: "scale(1.6)" }], { duration: 650, easing: "ease-out" });
  if (!calme()) jaillir(x, y, 6, 70, 750);
}

function jaillir(x, y, nombre, portee, duree) {
  for (let i = 0; i < nombre; i++) {
    const angle = Math.random() * Math.PI * 2;
    const loin = portee * (.4 + Math.random() * .6);
    const taille = 8 + Math.random() * 10;
    eclat(x, y, { width: taille + "px", height: taille * 1.15 + "px", borderRadius: "90% 12% 80% 45%",
      background: i % 3 ? "linear-gradient(135deg, #fbe1e6, #e98fa6)" : "linear-gradient(135deg, #fff, #8fd0f5)" },
      [{ opacity: 1, transform: "translate(0, 0) scale(.4)" },
       { opacity: 0, transform: `translate(${Math.cos(angle) * loin}px, ${Math.sin(angle) * loin}px) rotate(${angle * 120}deg) scale(1.2)` }],
      { duration: duree * (.7 + Math.random() * .3), easing: "cubic-bezier(.15, .7, .3, 1)" });
  }
}

// Changement d'écran : des vagues partent du doigt et traversent tout l'écran, comme sur l'eau
function vagueDEau(x, y) {
  if (calme()) return;
  const rayon = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y)) * 1.2;
  [0, 180, 360, 540].forEach((delay, i) => {
    eclat(x, y, { width: rayon * 2 + "px", height: rayon * 2 + "px", margin: -rayon + "px", borderRadius: "50%",
      background: "radial-gradient(circle closest-side, rgba(255,255,255,0) 62%, rgba(125,200,240,.45) 76%, rgba(255,255,255,.95) 84%, rgba(125,200,240,.35) 91%, rgba(255,255,255,0) 100%)" },
      [{ opacity: 1 - i * .18, transform: "scale(.02)" }, { opacity: 0, transform: "scale(1)" }],
      { delay, duration: 1400, easing: "cubic-bezier(.25, .6, .4, 1)" });
  });
}

// Le grand final, à partir du bouton « Commencer »
function grandFinal(x, y) {
  navigator.vibrate?.([40, 60, 80]);
  if (calme()) return;
  const portee = Math.hypot(innerWidth, innerHeight) * .75;
  jaillir(x, y, 90, portee, 2400);
  for (let i = 0; i < 30; i++) {
    const angle = (i / 30) * Math.PI * 2, loin = portee * (.3 + (i % 5) * .12);
    const n = document.createElement("div");
    n.className = "intro-eclat"; n.textContent = ["❤️", "💕", "💞", "💗", "✨"][i % 5];
    Object.assign(n.style, { left: x + "px", top: y + "px", fontSize: 20 + (i % 3) * 10 + "px" });
    document.body.append(n);
    n.animate([{ opacity: 1, transform: "scale(.3)" }, { opacity: 0, transform: `translate(${Math.cos(angle) * loin}px, ${Math.sin(angle) * loin}px) scale(1.3)` }],
      { duration: 2200, fill: "both", easing: "cubic-bezier(.15, .7, .3, 1)" }).onfinish = () => n.remove();
  }
  for (const delay of [0, 220, 440]) {
    eclat(x, y, { width: "100px", height: "100px", margin: "-50px", borderRadius: "50%",
      background: "radial-gradient(circle, rgba(255,255,255,0) 45%, rgba(244,160,184,.8) 62%, rgba(255,255,255,0) 72%)" },
      [{ opacity: 1, transform: "scale(.2)" }, { opacity: 0, transform: "scale(14)" }], { delay, duration: 1500, easing: "ease-out" });
  }
}

// Une ambiance d'emojis différente par écran : [emojis, mouvement]
const AMBIANCES = [
  [["💞", "💕"], "monte"], [["💗", "✨"], "scintille"], [["🩷", "🌸"], "tombe"],
  [["💫", "✨", "👑"], "tourne"], [["💞", "💖"], "bat"], [["❤️", "💕", "✨"], "monte"],
];
function ambiance(ecran, [emojis, mouvement]) {
  if (calme()) return;
  const W = innerWidth, H = innerHeight;
  for (let i = 0; i < 14; i++) {
    const n = document.createElement("span");
    n.textContent = emojis[i % emojis.length];
    // Positions sur les bords et en haut/bas, pour laisser le texte lisible
    const x = (i * 29 + 7) % 92, y = i % 2 ? 4 + (i * 5) % 24 : 70 + (i * 3) % 22;
    Object.assign(n.style, { position: "absolute", left: x + "%", top: y + "%", fontSize: 14 + (i % 4) * 6 + "px", pointerEvents: "none", opacity: "0" });
    ecran.children[0].after(n);
    const images = {
      monte: [{ opacity: 0, transform: `translateY(${H * .2}px)` }, { opacity: .9 }, { opacity: 0, transform: `translateY(${-H * .3}px) rotate(20deg)` }],
      tombe: [{ opacity: 0, transform: `translateY(${-H * .2}px)` }, { opacity: .9 }, { opacity: 0, transform: `translate(${W * .1}px, ${H * .25}px) rotate(120deg)` }],
      scintille: [{ opacity: 0, transform: "scale(.3)" }, { opacity: 1, transform: "scale(1.2)" }, { opacity: 0, transform: "scale(.3)" }],
      tourne: [{ opacity: 0, transform: "rotate(0deg) translateX(30px) rotate(0deg)" }, { opacity: 1 }, { opacity: 0, transform: "rotate(360deg) translateX(30px) rotate(-360deg)" }],
      bat: [{ opacity: .2, transform: "scale(.8)" }, { opacity: .95, transform: "scale(1.35)", offset: .2 }, { opacity: .5, transform: "scale(.9)", offset: .4 }, { opacity: .95, transform: "scale(1.2)", offset: .6 }, { opacity: .2, transform: "scale(.8)" }],
    }[mouvement];
    n.animate(images, { duration: 2600 + (i % 5) * 600, delay: (i % 7) * 350, iterations: Infinity, easing: "ease-in-out" });
  }
}

// Écrans 1 à 5 : un toucher suffit à tout moment ; « toucher pour continuer » s'affiche après le texte
function attendreToucher(ecran) {
  // Le voile automatique de l'écran est retiré ; son délai indique la fin de la lecture du texte
  const voile = ecran.querySelector(".intro-voile");
  const delai = voile ? parseFloat(getComputedStyle(voile).animationDelay) * 1000 - 800 : 6000;
  voile?.remove();

  const indice = document.createElement("p");
  indice.className = "intro-indice";
  indice.textContent = "toucher pour continuer";
  ecran.append(indice);
  const debut = performance.now();
  indice.animate([{ opacity: 0 }, { opacity: 1 }], { delay: delai, duration: 700, fill: "both" });

  return new Promise((resoudre) => ecran.addEventListener("click", function suite(e) {
    if (performance.now() - debut < 400) return;   // évite de sauter un écran par un double toucher
    vagueDEau(e.clientX, e.clientY);
    ecran.removeEventListener("click", suite);
    indice.remove();
    const fondu = document.createElement("div");
    fondu.className = "intro-voile";
    fondu.style.animationDelay = "0s";
    fondu.addEventListener("animationend", () => resoudre(), { once: true });
    ecran.append(fondu);
  }));
}

async function lancer() {
  const dessous = [document.getElementById("contenu"), document.getElementById("nav")].filter(Boolean);
  dessous.forEach((n) => { n.inert = true; });

  const passer = document.createElement("button");
  passer.type = "button";
  passer.className = "intro-passer";
  passer.textContent = "Passer";
  const passe = new Promise((r) => passer.addEventListener("click", () => r(true), { once: true }));
  document.body.append(passer);

  let courant = null;
  try {
    for (const jouer of ECRANS) {
      const suivant = jouer();
      courant?.retirer();
      courant = suivant;
      const ecran = [...document.querySelectorAll(".intro-ecran")].pop();
      const dernier = jouer === jouerEcran6;
      ambiance(ecran, AMBIANCES[ECRANS.indexOf(jouer)]);
      passer.hidden = dernier || MODE !== "test";   // la lettre a son propre bouton « Commencer »
      ecran.addEventListener("click", (e) => {
        if (e.target.closest("button")) {
          const r = e.target.getBoundingClientRect();
          grandFinal(r.left + r.width / 2, r.top + r.height / 2);
        } else toucher(e.clientX, e.clientY);
      });
      const attente = dernier ? courant.fini : attendreToucher(ecran);
      if (await Promise.race([attente, passe])) break;
    }
    if (MODE === "production") memoriser();   // l'application, dessous, s'est ouverte comme d'habitude
  } catch (e) {
    console.error("Introduction interrompue", e);   // l'application reste accessible
  } finally {
    courant?.retirer();
    passer.remove();
    dessous.forEach((n) => { n.inert = false; });
  }
}

if (doitJouer()) lancer();
