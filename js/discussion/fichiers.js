// Fichiers envoyés comme des messages : le nom et la taille sont dans le chemin (aucune colonne ajoutée).
import { el, toast } from "../outils/ui.js";
import * as photos from "./photos.js";

export const TYPES = { pdf: "application/pdf", txt: "text/plain",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation" };
export const extensionDe = (nom) => { const e = nom.split(".").pop().toLowerCase(); return TYPES[e] ? e : null; };
export const poids = (n) => (n < 1048576 ? `${Math.ceil(n / 1024)} Ko` : `${(n / 1048576).toFixed(2).replace(".", ",")} Mo`);

export function cheminFichier(moi, id, f) {
  const court = f.name.replace(/\.[^.]+$/, "").slice(0, 60);
  const code = btoa(String.fromCharCode(...new TextEncoder().encode(court))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  return `${moi}/${id}_d${f.size}_${code}.${extensionDe(f.name)}`;
}
export function documentDe(chemin) {
  const r = /\/[0-9a-f-]{36}_d(\d+)_([A-Za-z0-9_-]*)\.(pdf|txt|docx|xlsx|pptx)$/.exec(chemin || "");
  if (!r) return null;
  let nom = "Fichier";
  try { nom = new TextDecoder().decode(Uint8Array.from(atob(r[2].replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0))); } catch { /* nom illisible */ }
  return { taille: Number(r[1]), nom: `${nom}.${r[3]}`, ext: r[3] };
}
export async function ouvrirDocument(chemin) {
  const blob = await photos.blobPhoto(chemin);
  if (!blob) return toast("Fichier indisponible. Vérifiez la connexion.", "erreur");
  const a = el("a", { href: URL.createObjectURL(blob), download: documentDe(chemin).nom });
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}
/** Bloc de la bulle : case (grise tant que la copie n'est pas sur l'appareil), nom, taille. */
export function bloc(m, bloque = () => false) {
  const d = documentDe(m.media.path);
  const kase = el("span", { class: "doc-case vg-attente", text: d.ext.toUpperCase() });
  photos.urlPhoto(m.media.path).then((u) => { if (u) kase.classList.remove("vg-attente"); });
  return el("div", { class: "doc-bloc", role: "button", tabindex: "0", onclick: () => { if (m.statut === "ok" && !bloque()) ouvrirDocument(m.media.path); } },
    kase, el("span", { class: "doc-infos" }, el("strong", { text: d.nom }), el("small", { text: poids(d.taille) })));
}
