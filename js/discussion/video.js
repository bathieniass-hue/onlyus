// OnlyUs V0.19.23 : vidéos dans la discussion (16 Mo, MP4 ou MOV). Gardées 7 jours sur le serveur, puis retirées
// par le téléphone de l'expéditeur ; chaque appareil qui les a ouvertes conserve sa copie.
import { el, toast } from "../outils/ui.js";
import { sb } from "../outils/supabase.js";
import { state } from "../outils/state.js";
import * as local from "../outils/local-db.js";
import * as photos from "./photos.js";

export const videoDe = (chemin) => { const r = /_v(\d+)\.(?:mp4|mov)$/.exec(chemin || ""); return r ? { duree: Number(r[1]) } : null; };
const duree = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

/** Cadre de la vidéo dans la bulle : téléchargée quand le cadre devient visible (gris en attendant). */
export function element(m, selection, ouvrir) {
  const { path, w, h } = m.media;
  const cadre = el("div", { class: "photo-cadre video-cadre", role: "button", tabindex: "0", "aria-label": "Lire la vidéo" });
  cadre.style.aspectRatio = String(w && h ? Math.min(1.6, Math.max(0.7, w / h)) : 1);
  const bouton = el("span", { class: "video-jouer", text: "▶" });
  cadre.append(bouton, el("span", { class: "video-duree", text: duree(videoDe(path).duree) }));
  const miniature = () => photos.affiche(path).then((src) => { if (src && !cadre.querySelector("img")) cadre.prepend(el("img", { src, alt: "" })); });
  const enEnvoi = m.statut === "envoi" || m.statut === "echec";
  if (enEnvoi) local.lirePhoto(path).then((blob) => { if (blob) miniature(); });
  if (m.statut === "envoi") cadre.append(el("div", { class: "photo-etat" }, el("div", { class: "spinner", "aria-hidden": "true" })));
  else if (m.statut === "echec") cadre.append(el("div", { class: "photo-etat echec" }, el("span", { text: "↻ Réessayer" })));
  else {
    const rate = () => {
      cadre.classList.add("img-ratee");
      if (!cadre.querySelector(".img-telecharger")) cadre.append(el("button", { type: "button", class: "img-telecharger", text: "Télécharger", onclick: (e) => { e.stopPropagation(); charger(true); } }));
    };
    const charger = async (demande = false) => {
      cadre.classList.remove("img-ratee");
      cadre.querySelector(".img-telecharger")?.remove();
      const adresse = await photos.urlPhoto(path).catch(() => null);
      if (!adresse) {
        if (demande) toast(navigator.onLine ? "Cette vidéo n'est plus disponible (conservée 7 jours)." : "Hors ligne : vidéo pas encore téléchargée.", "erreur");
        return rate();
      }
      await miniature();
      cadre.classList.remove("img-attente");
    };
    cadre.classList.add("img-attente");
    const vue = new IntersectionObserver(([e]) => { if (e.isIntersecting) { vue.disconnect(); charger(); } });
    vue.observe(cadre);
    cadre.addEventListener("click", () => { if (!selection() && !cadre.classList.contains("img-attente")) ouvrir(); });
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
