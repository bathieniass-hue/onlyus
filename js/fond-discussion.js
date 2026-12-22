// Fond de discussion (V0.19.5) : une photo de l'appareil, cadrée (zoom, rotation, assombrissement) puis gardée
// dans la base locale du compte. Rien n'est envoyé au serveur ; fonctionne hors ligne.
import { el, toast, boutonRetour } from "./ui.js";
import { state } from "./state.js";
import { couche } from "./navigation.js";
import { elementMessage } from "./chat.js";
import { EXEMPLES } from "./theme-discussion.js";
import * as local from "./local-db.js";

const CLE = "fond-discussion";
let adresse = null;

function poser(blob) {
  if (adresse) URL.revokeObjectURL(adresse);
  adresse = blob ? URL.createObjectURL(blob) : null;
  const racine = document.documentElement.style;
  if (adresse) racine.setProperty("--fond-chat", `url("${adresse}")`); else racine.removeProperty("--fond-chat");
}

export const aUnFond = () => Boolean(adresse);
export async function appliquerFond() { poser(await local.lireMeta(CLE)); }   // à chaque ouverture du compte
export async function retirerFond() { await local.ecrireMeta(CLE, null); poser(null); }

const champ = typeof document === "undefined" ? null : el("input", { type: "file", accept: "image/*", hidden: true });

/** Ouvre la galerie puis l'écran de cadrage. apres() est appelé quand le fond a été enregistré. */
export function choisirFond(apres) {
  document.body.append(champ);
  champ.value = "";
  champ.onchange = async () => {
    const fichier = champ.files[0];
    if (!fichier) return;
    try { editer(await reduire(fichier), apres); }
    catch { toast("Cette image ne peut pas être lue.", "erreur"); }
  };
  champ.click();
}

// Les très grandes photos rendraient le zoom saccadé : 2400 px au plus.
async function reduire(fichier) {
  const img = await createImageBitmap(fichier, { imageOrientation: "from-image" });
  const k = Math.min(1, 2400 / Math.max(img.width, img.height));
  const c = document.createElement("canvas");
  c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
  c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
  img.close();
  return c;
}

function editer(image, apres) {
  let quarts = 0, zoom = 1, x = 0, y = 0, noir = 0;
  const toile = el("canvas", { "aria-label": "Photo : glisser pour déplacer, pincer pour zoomer" });

  // La toile EST le résultat : ce qu'on voit est exactement ce qui est enregistré.
  const dessiner = () => {
    const L = toile.clientWidth, H = toile.clientHeight, d = Math.min(devicePixelRatio || 1, 3);
    if (!L || !H) return;
    if (toile.width !== Math.round(L * d)) toile.width = Math.round(L * d);
    if (toile.height !== Math.round(H * d)) toile.height = Math.round(H * d);
    const [l, h] = quarts % 2 ? [image.height, image.width] : [image.width, image.height];
    const e = Math.max(L / l, H / h) * zoom;
    const mx = (l * e - L) / 2, my = (h * e - H) / 2;   // la photo couvre toujours tout l'écran
    x = Math.max(-mx, Math.min(mx, x)); y = Math.max(-my, Math.min(my, y));
    const g = toile.getContext("2d");
    g.setTransform(d, 0, 0, d, 0, 0);
    g.translate(L / 2 + x, H / 2 + y); g.rotate(quarts * Math.PI / 2); g.scale(e, e);
    g.drawImage(image, -image.width / 2, -image.height / 2);
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.fillStyle = `rgba(0,0,0,${noir})`; g.fillRect(0, 0, toile.width, toile.height);
  };

  // Un doigt : déplacer. Deux doigts : zoomer autour du point pincé.
  const doigts = new Map();
  const centre = () => {
    const p = [...doigts.values()], r = toile.getBoundingClientRect();
    const [a, b = a] = p;
    return { x: (a.x + b.x) / 2 - r.left - r.width / 2, y: (a.y + b.y) / 2 - r.top - r.height / 2, ecart: Math.hypot(a.x - b.x, a.y - b.y) };
  };
  toile.addEventListener("pointerdown", (ev) => {
    if (doigts.size >= 2) return;
    toile.setPointerCapture(ev.pointerId); doigts.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
  });
  toile.addEventListener("pointermove", (ev) => {
    if (!doigts.has(ev.pointerId)) return;
    const avant = centre();
    doigts.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
    const apresC = centre();
    const voulu = avant.ecart ? Math.max(1, Math.min(5, zoom * apresC.ecart / avant.ecart)) : zoom;
    const k = voulu / zoom;
    x = apresC.x + (x - avant.x) * k; y = apresC.y + (y - avant.y) * k; zoom = voulu;
    dessiner();
  });
  for (const n of ["pointerup", "pointercancel"]) toile.addEventListener(n, (ev) => doigts.delete(ev.pointerId));

  const base = { statut: "ok", supprime: false, media: null, reply_to: null, created_at: new Date().toISOString(), lu: true, distribue: true };
  const exemples = EXEMPLES.map((body, i) => elementMessage({ ...base, id: `fond-${i}`, body, sender_id: i % 2 ? state.me.id : "apercu-autre" }));

  const fermer = () => { ecran.remove(); removeEventListener("resize", dessiner); removeEventListener("hashchange", fermer); };
  const valider = el("button", { type: "button", class: "btn btn-principal", text: "✓ Valider", onclick: () => {
    valider.disabled = true;
    toile.toBlob(async (blob) => {
      if (!blob || (await local.ecrireMeta(CLE, blob)) === null) {
        valider.disabled = false;
        return toast("Le fond n'a pas pu être enregistré sur cet appareil.", "erreur");
      }
      poser(blob); fermer(); apres();
    }, "image/jpeg", 0.85);
  } });
  const curseur = el("input", { type: "range", min: "0", max: "100", value: "0", "aria-label": "Assombrir le fond",
    oninput: () => { noir = curseur.value / 100; dessiner(); } });
  // V0.19.16 : « Pivoter » et « Valider » en haut à droite ; en bas, seulement le curseur posé sur la photo.
  const pivoter = el("button", { type: "button", class: "btn btn-secondaire", text: "⟳", "aria-label": "Pivoter", onclick: () => { quarts = (quarts + 1) % 4; x = y = 0; dessiner(); } });
  const ecran = el("div", { class: "fond-editeur", role: "dialog", "aria-modal": "true", "aria-label": "Fond de discussion" },
    el("header", { class: "fond-tete" }, boutonRetour("Quitter sans enregistrer", () => fermer()), el("div", { class: "fond-boutons" }, pivoter, valider)),
    el("div", { class: "fond-scene" }, toile, el("ul", { class: "msgs", "aria-hidden": "true" }, ...exemples), el("div", { class: "fond-noir" }, curseur)));
  document.body.append(ecran);
  couche(fermer, () => ecran.isConnected);
  addEventListener("resize", dessiner);
  addEventListener("hashchange", fermer);
  dessiner();
}
