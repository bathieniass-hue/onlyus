// Mascottes officielles d'OnlyUs : Bathie (garçon) et Kiné (fille). Illustrations 2.5D en WebP (dossier img/), animées en CSS pur.
// Pour changer un personnage : remplacer ses fichiers img/<role>-*.webp (idle = de face, blink = yeux fermés, salut = salue), même taille pour les trois.
import { el } from "./ui.js";

const img = (nom, classe = "") => el("img", { src: `img/${nom}.webp`, alt: "", draggable: "false", class: classe });

/** Une mascotte. role : "garcon" | "fille". Trois images superposées : de face, yeux fermés (clignement), salut. */
const mascotte = (role) => el("span", { class: `mascotte ${role}` },
  el("span", { class: "corps" }, img(`${role}-idle`, "m-idle"), img(`${role}-blink`, "m-blink"), img(`${role}-salut`, "m-salut")));

/** Le duo officiel. entree : ouverture (ils courent l'un vers l'autre, puis câlin). petit : écrans vides. Un toucher = câlin. */
export function duo({ entree = false, petit = false } = {}) {
  const d = el("div", { class: `duo${entree ? " entree" : ""}${petit ? " petit" : ""}` },
    el("span", { class: "scene" }, mascotte("garcon"), mascotte("fille"), img("calin", "calin")),
    entree && img("garcon-course", "run g"), entree && img("fille-course", "run f"),
    [1, 2, 3, 4, 5].map((i) => el("span", { class: `pouf p${i}`, "aria-hidden": "true", text: "♥" })),
    el("span", { class: "coeur", "aria-hidden": "true", text: "♥" }));
  let fin;
  d.addEventListener("click", () => {
    if (entree) return;
    d.classList.remove("fait-calin"); void d.offsetWidth; d.classList.add("fait-calin");   // relance l'animation même si on retouche vite
    clearTimeout(fin); fin = setTimeout(() => d.classList.remove("fait-calin"), 2600);
  });
  return d;
}
