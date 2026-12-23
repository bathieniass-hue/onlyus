// OnlyUs : introduction, écran 6 « La lettre ». Indépendant du reste de l'application.
// jouerEcran6(parent) affiche l'écran et renvoie { fini, retirer } : « fini » se résout quand on touche « Commencer ».
import { LETTRE } from "./lettre.js";

function creer(classe, styles = {}, tag = "div") {
  const n = document.createElement(tag);
  n.className = classe;
  Object.assign(n.style, styles);   // autorisé par la politique de sécurité (pas d'attribut style)
  return n;
}

export function jouerEcran6(parent = document.body) {
  const calme = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const ecran = creer("intro-ecran");
  ecran.append(creer("intro-fond"));

  // L'enveloppe : dos, rabat qui s'ouvre, poche avant
  const enveloppe = creer("", { position: "absolute", left: "50%", top: "50%", width: "250px", height: "166px", margin: "-83px 0 0 -125px", perspective: "700px" });
  const couche = (styles) => {
    const n = creer("", { position: "absolute", inset: "0", ...styles });
    enveloppe.append(n);
    return n;
  };
  couche({ background: "#eebac7", borderRadius: "8px", boxShadow: "0 14px 34px rgba(36, 70, 107, .18)" });
  const rabat = couche({ background: "#f3c9d3", clipPath: "polygon(0 0, 100% 0, 50% 62%)", transformOrigin: "top" });
  couche({ background: "linear-gradient(180deg, #fbe6ea, #f6d3da)", clipPath: "polygon(0 0, 50% 55%, 100% 0, 100% 100%, 0 100%)", borderRadius: "8px" });
  ecran.append(enveloppe);
  enveloppe.animate([{ opacity: 0, transform: calme ? "none" : "translateY(24px) scale(.94)" }, { opacity: 1, transform: "none" }],
    { delay: 300, duration: 1100, easing: "ease-out", fill: "both" });
  if (!calme) rabat.animate([{ transform: "rotateX(0deg)" }, { transform: "rotateX(180deg)" }],
    { delay: 1600, duration: 1000, easing: "ease-in-out", fill: "both" });
  enveloppe.animate([{ opacity: 1 }, { opacity: 0, transform: calme ? "none" : "translateY(90px)" }],
    { delay: 2700, duration: 900, easing: "ease-in", fill: "forwards" });

  // La feuille : défile si la lettre est longue
  const feuille = creer("", {
    position: "relative", width: "min(88vw, 30rem)", maxHeight: "86%", overflowY: "auto", overscrollBehavior: "contain",
    touchAction: "pan-y", padding: "32px 26px", borderRadius: "14px", background: "#fffdfd",
    boxShadow: "0 18px 44px rgba(36, 70, 107, .2)", color: "var(--intro-encre)",
    fontFamily: '"Iowan Old Style", "Palatino Linotype", Palatino, "Noto Serif", Georgia, serif',
    fontSize: "1.1rem", lineHeight: "1.7", overflowWrap: "break-word",
  });
  ecran.append(feuille);
  feuille.animate([{ opacity: 0, visibility: "hidden", transform: calme ? "none" : "translateY(40px) scale(.9)" }, { opacity: 1, visibility: "visible", transform: "none" }],
    { delay: 3100, duration: 1100, easing: "cubic-bezier(.22, .61, .36, 1)", fill: "both" });

  // Titre, paragraphes et signature apparaissent l'un après l'autre, au rythme de leur longueur
  const apparitions = [];
  let depart = 4200;
  const reveler = (n, attente) => {
    feuille.append(n);
    apparitions.push(n.animate([{ opacity: 0, visibility: "hidden" }, { opacity: 1, visibility: "visible" }],
      { delay: depart, duration: 1200, easing: "ease-out", fill: "both" }));
    depart += attente;
  };
  const ecrire = (tag, texte, styles) => {
    const n = creer("", styles, tag);
    n.textContent = texte;
    reveler(n, Math.max(1400, texte.length * 45));
  };
  ecrire("h1", LETTRE.titre, { margin: "0 0 20px", fontSize: "1.7rem", fontWeight: "400", fontStyle: "italic", textAlign: "center" });
  for (const texte of LETTRE.paragraphes) ecrire("p", texte, { margin: "0 0 16px", whiteSpace: "pre-line" });
  ecrire("p", LETTRE.signature, { margin: "24px 0 0", textAlign: "right", fontStyle: "italic" });

  const entrer = creer("", {
    display: "block", margin: "28px auto 0", minHeight: "48px", padding: "0 34px", border: "0",
    borderRadius: "24px", background: "#24466b", color: "#fff", font: "inherit",
  }, "button");
  entrer.type = "button";
  entrer.textContent = "Commencer";
  reveler(entrer, 0);

  // Toucher la lettre affiche tout le texte d'un coup
  feuille.addEventListener("click", () => apparitions.forEach((a) => a.finish()));

  const fini = new Promise((resoudre) => entrer.addEventListener("click", () => {
    entrer.disabled = true;
    const voile = creer("intro-voile", { animationDelay: "0s" });
    voile.addEventListener("animationend", () => resoudre(), { once: true });
    ecran.append(voile);
  }, { once: true }));
  parent.append(ecran);
  return { fini, retirer: () => ecran.remove() };
}
