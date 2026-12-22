// OnlyUs V0.19.23 : vidéos dans la discussion (16 Mo, MP4 ou MOV). Gardées 7 jours sur le serveur, puis retirées
// par le téléphone de l'expéditeur ; chaque appareil qui les a ouvertes conserve sa copie.
import { el, toast } from "./ui.js";
import { sb } from "./supabase.js";
import { state } from "./state.js";
import { couche } from "./navigation.js";
import * as local from "./local-db.js";
import * as photos from "./photos.js";

export const MAX_VIDEO = 16 * 1024 * 1024;
export const videoDe = (chemin) => { const r = /_v(\d+)\.(?:mp4|mov)$/.exec(chemin || ""); return r ? { duree: Number(r[1]) } : null; };
const duree = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
const poids = (n) => (n / 1048576).toFixed(1).replace(".", ",") + " Mo";

// Fenêtre plein écran : aperçu avant envoi, et lecture.
function plein(adresse, boutons, fini = () => {}) {
  const film = el("video", { class: "video-lecture", controls: true, playsinline: true, src: adresse });
  const fermer = (res = null) => { if (!racine.isConnected) return; film.pause(); racine.remove(); removeEventListener("hashchange", annuler); fini(res); };
  const annuler = () => fermer();
  const racine = el("div", { class: "video-plein", role: "dialog", "aria-modal": "true", "aria-label": "Vidéo" },
    el("div", { class: "video-barre" }, el("button", { type: "button", "aria-label": "Fermer", text: "✕", onclick: annuler }), ...boutons(fermer)), film);
  document.body.append(racine);
  couche(annuler, () => racine.isConnected);
  addEventListener("hashchange", annuler);
  return film;
}

/** Vérifie la vidéo choisie et la montre avant l'envoi. Résout { blob, w, h, secondes, ext } ou null. */
export async function preparer(fichier) {
  const mov = fichier.type === "video/quicktime" || /\.mov$/i.test(fichier.name);
  if (!mov && fichier.type !== "video/mp4" && !/\.mp4$/i.test(fichier.name)) { toast("Format refusé : MP4 ou MOV uniquement.", "erreur"); return null; }
  if (fichier.size > MAX_VIDEO) { toast(`Vidéo trop lourde (${poids(fichier.size)}). Maximum : 16 Mo.`, "erreur"); return null; }
  const blob = new Blob([fichier], { type: mov ? "video/quicktime" : "video/mp4" });
  const adresse = URL.createObjectURL(blob);
  const infos = await new Promise((ok) => {
    const v = document.createElement("video"); v.preload = "metadata";
    v.onloadedmetadata = () => ok({ w: v.videoWidth || 720, h: v.videoHeight || 1280, secondes: Math.round(v.duration) || 0 });
    v.onerror = () => ok(null);
    v.src = adresse;
  });
  if (!infos) { URL.revokeObjectURL(adresse); toast("Cette vidéo ne peut pas être lue sur ce téléphone.", "erreur"); return null; }
  return new Promise((fin) => plein(adresse,
    (fermer) => [el("span", { text: `${duree(infos.secondes)} · ${poids(blob.size)}` }), el("button", { type: "button", text: "Envoyer", onclick: () => fermer({ blob, ext: mov ? "mov" : "mp4", ...infos }) })],
    (res) => { URL.revokeObjectURL(adresse); fin(res); }));
}

/** Cadre de la vidéo dans la bulle : rien n'est téléchargé avant le toucher. */
export function element(m, selection) {
  const { path, w, h } = m.media;
  const cadre = el("div", { class: "photo-cadre video-cadre", role: "button", tabindex: "0", "aria-label": "Lire la vidéo" });
  cadre.style.aspectRatio = String(w && h ? Math.min(1.6, Math.max(0.7, w / h)) : 1);
  const bouton = el("span", { class: "video-jouer", text: "▶" });
  cadre.append(bouton, el("span", { class: "video-duree", text: duree(videoDe(path).duree) }));
  const miniature = (adresse) => cadre.prepend(el("video", { src: `${adresse}#t=0.1`, muted: true, playsinline: true, preload: "metadata" }));
  const connue = photos.urlConnue(path);
  if (connue) miniature(connue);
  else local.lirePhoto(path).then(async (blob) => { if (blob) miniature(await photos.urlPhoto(path)); });
  if (m.statut === "envoi") cadre.append(el("div", { class: "photo-etat" }, el("div", { class: "spinner", "aria-hidden": "true" })));
  else if (m.statut === "echec") cadre.append(el("div", { class: "photo-etat echec" }, el("span", { text: "↻ Réessayer" })));
  else {
    let charge = false;
    cadre.addEventListener("click", async () => {
      if (selection() || charge) return;
      charge = true; bouton.textContent = "…";
      const adresse = await photos.urlPhoto(path);
      charge = false; bouton.textContent = "▶";
      if (!adresse) return toast(navigator.onLine ? "Cette vidéo n'est plus disponible (conservée 7 jours)." : "Hors ligne : vidéo pas encore téléchargée.", "erreur");
      if (!cadre.querySelector("video")) miniature(adresse);
      plein(adresse, () => [el("span"), el("a", { href: adresse, download: `onlyus-video.${path.split(".").pop()}`, text: "Enregistrer" })]).play().catch(() => {});
    });
  }
  return cadre;
}

/** Au démarrage : retire du serveur MES vidéos de plus de 7 jours (les copies sur les téléphones restent). */
export async function nettoyer() {
  if (!navigator.onLine || !state.me) return;
  const limite = new Date(Date.now() - 7 * 24 * 3600 * 1000).toISOString();
  try {
    const { data } = await sb.from("messages").select("media_path").eq("sender_id", state.me.id)
      .like("media_path", "%\\_v%").lt("created_at", limite).order("created_at", { ascending: false }).limit(100);
    const chemins = (data || []).map((r) => r.media_path).filter(videoDe);
    if (chemins.length) await sb.storage.from("chat-photos").remove(chemins);
  } catch { /* on réessaiera à la prochaine ouverture */ }
}
