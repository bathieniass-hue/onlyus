// OnlyUs V0.19.24 : découpe d'une vidéo SANS réencodage (rapide, sans perte) + barre de découpe.
import { el } from "./ui.js";
import * as MB from "./vendor/mediabunny.min.mjs";

export const MAX_VIDEO = 16 * 1024 * 1024;
const BUDGET = MAX_VIDEO * 0.98;   // marge pour l'en-tête du fichier
// Compression : côté long 1280 px, image à 1,5 Mbit/s (son d'origine conservé).
const COTE = 1280, IMAGE_BPS = 1_500_000, DEBIT = (IMAGE_BPS + 160_000) / 8;
const COMPRESSE = typeof VideoEncoder !== "undefined";
export const temps = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

/** Lit seulement l'index du fichier : durée, images clés, poids seconde par seconde. */
export async function analyser(blob) {
  const entree = new MB.Input({ source: new MB.BlobSource(blob), formats: MB.ALL_FORMATS });
  const image = await entree.getPrimaryVideoTrack(), son = await entree.getPrimaryAudioTrack();
  const paquets = [], cles = [];
  for (const piste of [image, son]) {
    if (!piste) continue;
    for await (const p of new MB.EncodedPacketSink(piste).packets(undefined, undefined, { metadataOnly: true })) {
      paquets.push([p.timestamp, p.byteLength]);
      if (piste === image && p.type === "key") cles.push(Math.max(0, p.timestamp));
    }
  }
  paquets.sort((a, b) => a[0] - b[0]);
  cles.sort((a, b) => a - b);
  const duree = await entree.computeDuration();
  const brut = (d, f) => paquets.reduce((n, [t, o]) => (t >= d && t < f ? n + o : n), 0);
  const poids = (d, f) => COMPRESSE && brut(d, f) > BUDGET ? Math.min(brut(d, f), DEBIT * (f - d)) : brut(d, f);   // poids prévu à l'envoi
  const cleAvant = (t) => cles.filter((c) => c <= t + 0.01).pop() ?? 0;
  /** Fin la plus lointaine qui tient dans la limite en partant de « d ». */
  const finMax = (d) => {
    let n = 0;
    for (const [t, o] of paquets) { if (t < d) continue; n += o; if (n > BUDGET) return COMPRESSE ? Math.min(duree, Math.max(t, d + BUDGET * 0.92 / DEBIT)) : t; }
    return duree;
  };
  /** Début le plus proche (image clé) qui tient dans la limite en finissant à « f ». */
  const debutMin = (f) => cles.find((c) => c < f && poids(c, f) <= BUDGET) ?? cleAvant(f);
  return { entree, image, son, duree, brut, poids, cleAvant, finMax, debutMin };
}

/** Fichier à envoyer : réencodé si cela l'allège, sinon (ou si le téléphone ne sait pas) découpé sans perte. */
export async function exporter(p, suivi) {
  const { info, debut, fin, rot, mov, muet } = p;
  const brut = info.brut(debut, fin);
  let raison = COMPRESSE ? "" : "ce téléphone ne sait pas compresser";
  if (COMPRESSE && brut > BUDGET) {
    try {
      // Débit ajusté à la durée ; si l'encodeur dépasse quand même la limite, un second essai plus bas.
      let bps = Math.min(IMAGE_BPS, Math.max(200_000, BUDGET * 0.9 * 8 / (fin - debut) - 160_000));
      for (let essai = 0; essai < 2; essai++) {
        const cible = new MB.BufferTarget();
        const format = { fastStart: "in-memory" };
        const sortie = new MB.Output({ format: mov ? new MB.MovOutputFormat(format) : new MB.Mp4OutputFormat(format), target: cible });
        const large = (p.w >= p.h) !== (rot % 180 !== 0);   // côté long après rotation
        const taille = Math.max(p.w, p.h) > COTE ? { [large ? "width" : "height"]: COTE } : {};
        const conv = await MB.Conversion.init({ input: info.entree, output: sortie, trim: { start: debut, end: fin },
          video: { ...taille, codec: "avc", bitrate: Math.round(bps), rotate: rot, forceTranscode: true },
          audio: muet ? { discard: true } : {} });
        const perdu = conv.discardedTracks.find((d) => d.reason !== "discarded_by_user");
        if (!conv.isValid || perdu) { raison = perdu?.reason || "format non pris en charge"; break; }
        conv.onProgress = suivi;
        await conv.execute();
        const poids = cible.buffer.byteLength;
        if (poids <= MAX_VIDEO) return new Blob([cible.buffer], { type: mov ? "video/quicktime" : "video/mp4" });
        raison = "résultat encore trop lourd";
        bps *= (BUDGET * 0.85) / poids;
      }
    } catch (e) { console.warn("Compression impossible.", e); raison = e.message || e.name; }
  }
  const intacte = !rot && !muet && debut === 0 && fin >= info.duree;
  const res = intacte ? p.blob : await couper(info, debut, fin, rot, mov, muet);
  if (res.size > MAX_VIDEO) throw new Error(`Vidéo trop lourde, raccourcissez-la (${raison || "limite 16 Mo"}).`);
  return res;
}

async function couper(info, debut, fin, rotation, mov, muet) {
  const cible = new MB.BufferTarget();
  const sortie = new MB.Output({ format: mov ? new MB.MovOutputFormat({ fastStart: "in-memory" }) : new MB.Mp4OutputFormat({ fastStart: "in-memory" }), target: cible });
  const pistes = [];
  for (const piste of [info.image, muet ? null : info.son]) {
    if (!piste) continue;
    const video = piste === info.image, codec = await piste.getCodec();
    const source = video ? new MB.EncodedVideoPacketSource(codec) : new MB.EncodedAudioPacketSource(codec);
    if (video) sortie.addVideoTrack(source, { rotation: (await piste.getRotation() + rotation) % 360 });
    else sortie.addAudioTrack(source);
    pistes.push({ piste, source, video, config: await piste.getDecoderConfig() });
  }
  await sortie.start();
  for (const { piste, source, video, config } of pistes) {
    const lecteur = new MB.EncodedPacketSink(piste);
    const premier = video ? await lecteur.getKeyPacket(debut + 0.01) : await lecteur.getPacket(debut);
    let meta = { decoderConfig: config };
    for await (const p of lecteur.packets(premier || undefined)) {
      if (p.timestamp >= fin) break;
      if (p.timestamp < debut - 0.005) continue;
      await source.add(p.clone({ timestamp: p.timestamp - debut < 0 ? 0 : p.timestamp - debut }), meta);
      meta = undefined;
    }
    source.close();
  }
  await sortie.finalize();
  return new Blob([cible.buffer], { type: mov ? "video/quicktime" : "video/mp4" });
}

// ---------- Images extraites d'une vidéo ----------
export async function images(blob, n = 1, cote = 320) {
  const url = URL.createObjectURL(blob), v = document.createElement("video");
  v.muted = true; v.playsInline = true; v.preload = "auto"; v.src = url;
  const attendre = (ev) => new Promise((ok) => { v.addEventListener(ev, ok, { once: true }); setTimeout(ok, 1500); });
  const res = [];
  try {
    await attendre("loadeddata");
    const k = cote / Math.max(v.videoWidth, v.videoHeight, 1);
    const c = el("canvas", { width: Math.round(v.videoWidth * k) || cote, height: Math.round(v.videoHeight * k) || cote });
    for (let i = 0; i < n; i++) {
      const vu = attendre("seeked"); v.currentTime = Math.min((v.duration || 1) - 0.05, ((v.duration || 1) * i) / n + 0.1); await vu;
      c.getContext("2d").drawImage(v, 0, 0, c.width, c.height);
      res.push(c.toDataURL("image/jpeg", 0.7));
    }
  } finally { v.removeAttribute("src"); v.load(); URL.revokeObjectURL(url); }
  return res;
}

/** Barre sur la vidéo : pellicule, deux poignées, son, durée et poids prévu. */
export function barre(p, auChange, auSon) {
  const { info } = p;
  const ombre = el("div", { class: "cp-ombre" });
  const film = el("div", { class: "cp-film" }), fen = el("div", { class: "cp-fen" }, el("i", { "data-c": "d" }), el("i", { "data-c": "f" }));
  const texte = el("span", { class: "cp-pastille" });
  const son = el("button", { type: "button", class: "cp-pastille", onclick: () => { p.muet = !p.muet; dessiner(); auSon(); } });
  const piste = el("div", { class: "cp-piste" }, film, fen);
  const racine = el("div", { class: "cp" }, piste, el("div", { class: "cp-infos" }, son, texte));
  const dessiner = () => {
    for (const x of [fen, ombre]) {
      x.style.left = `${(p.debut / info.duree) * 100}%`;
      x.style.width = `${((p.fin - p.debut) / info.duree) * 100}%`;
    }
    son.textContent = p.muet ? "🔇" : "🔊";
    son.setAttribute("aria-label", p.muet ? "Remettre le son" : "Envoyer sans le son");
    const mo = (info.poids(p.debut, p.fin) / 1048576).toFixed(1).replace(".", ",");
    texte.textContent = `${temps(p.fin - p.debut)} • ${mo} Mo`;
  };
  film.append(...p.film.map((src) => el("img", { src, alt: "" })), ombre);
  // Les gestes sur la barre ne doivent ni changer de média ni lancer la lecture.
  for (const ev of ["touchstart", "click"]) racine.addEventListener(ev, (e) => e.stopPropagation(), { passive: true });
  let g = null;
  piste.addEventListener("pointerdown", (e) => {
    const c = e.target.dataset.c || "tout";
    g = { c, x: e.clientX, d: p.debut, f: p.fin }; piste.setPointerCapture(e.pointerId);
  });
  piste.addEventListener("pointermove", (e) => {
    if (!g) return;
    const dt = ((e.clientX - g.x) / piste.clientWidth) * info.duree;
    if (g.c === "f") p.fin = Math.max(p.debut + 1, Math.min(info.duree, info.finMax(p.debut), g.f + dt));
    else if (g.c === "d") p.debut = Math.max(info.debutMin(p.fin), info.cleAvant(Math.max(0, Math.min(p.fin - 1, g.d + dt))));
    else {
      p.debut = info.cleAvant(Math.max(0, Math.min(info.duree - (g.f - g.d), g.d + dt)));
      p.fin = Math.min(p.debut + (g.f - g.d), info.finMax(p.debut), info.duree);
    }
    dessiner(); auChange(g.c === "f" ? p.fin : p.debut);
  });
  for (const ev of ["pointerup", "pointercancel"]) piste.addEventListener(ev, () => { g = null; });
  dessiner();
  return racine;
}
