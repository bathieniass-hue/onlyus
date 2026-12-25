// Sticker vidéo, écran 1 : choisir 5 secondes au plus. L'écran 2 est l'éditeur des stickers photo.
import { el, toast } from "../outils/ui.js";
import { couche } from "../outils/navigation.js";
import * as coupe from "./coupe.js";

const DUREE = 5, PAR_SECONDE = 12.5, COTE_MAX = 400;

export async function ouvrirCoupeSticker(fichier, suite) {
  const url = URL.createObjectURL(fichier);
  const video = el("video", { class: "stk-coupe-video", playsinline: true, preload: "auto" });
  video.muted = true; video.src = url;
  const zone = el("div", { class: "ap-coupe" }), note = el("p", { text: "Préparation…" });
  const suivant = el("button", { type: "button", class: "btn btn-principal", text: "Suivant", disabled: true });
  const ecran = el("div", { class: "stk-editeur stk-coupe", role: "dialog", "aria-modal": "true", "aria-label": "Couper la vidéo" });
  let boucle = 0;
  const fermer = () => { clearInterval(boucle); removeEventListener("hashchange", fermer); video.removeAttribute("src"); URL.revokeObjectURL(url); ecran.remove(); };
  ecran.append(el("button", { type: "button", class: "stk-coupe-fermer", text: "✕", "aria-label": "Annuler", onclick: fermer }), zone, video, note, suivant);
  document.body.append(ecran);
  couche(fermer, () => ecran.isConnected);
  addEventListener("hashchange", fermer);
  try {
    await new Promise((ok, non) => { video.onloadeddata = ok; video.onerror = non; video.load(); });
    const duree = video.duration;
    const p = { debut: 0, fin: Math.min(DUREE, duree), muet: true,
      film: await coupe.images(fichier, 8),
      info: { duree, poids: () => 0, cleAvant: (t) => t, finMax: (d) => d + DUREE, debutMin: (f) => Math.max(0, f - DUREE) } };
    if (!ecran.isConnected) return;
    const dire = () => { note.textContent = `${(p.fin - p.debut).toFixed(1).replace(".", ",")} s (5 s au maximum)`; };
    zone.append(coupe.barre(p, (t) => { video.currentTime = t; dire(); }, () => {}));
    dire();
    video.play().catch(() => {});
    boucle = setInterval(() => { if (video.currentTime >= p.fin || video.currentTime < p.debut - 0.3 || video.ended) { video.currentTime = p.debut; video.play().catch(() => {}); } }, 100);
    suivant.disabled = false;
    suivant.onclick = async () => {
      suivant.disabled = true; note.textContent = "Préparation…";
      clearInterval(boucle); video.pause();
      const k = Math.min(1, COTE_MAX / Math.max(video.videoWidth, video.videoHeight));
      const images = [], nombre = Math.max(2, Math.floor((p.fin - p.debut) * PAR_SECONDE));
      for (let i = 0; i < nombre && ecran.isConnected; i++) {
        await new Promise((ok) => {
          const peinte = () => { if (video.requestVideoFrameCallback) { video.requestVideoFrameCallback(() => ok()); setTimeout(ok, 250); } else requestAnimationFrame(() => requestAnimationFrame(ok)); };
          video.addEventListener("seeked", peinte, { once: true });
          setTimeout(ok, 4000);   // vidéo très lente à se positionner
          video.currentTime = Math.min(duree - 0.05, p.debut + i / PAR_SECONDE + 0.01);
        });
        note.textContent = `Préparation… ${Math.round(((i + 1) / nombre) * 100)} %`;
        const c = el("canvas", { width: Math.round(video.videoWidth * k), height: Math.round(video.videoHeight * k) });
        c.getContext("2d").drawImage(video, 0, 0, c.width, c.height);
        images.push(c);
      }
      if (!ecran.isConnected) return;
      fermer(); suite(images);
    };
  } catch { fermer(); toast("Cette vidéo ne peut pas être lue.", "erreur"); }
}
