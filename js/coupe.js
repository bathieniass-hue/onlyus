// OnlyUs V0.19.24 : découpe d'une vidéo SANS réencodage (rapide, sans perte) + barre de découpe.
import { el } from "./ui.js";
import * as MB from "./vendor/mediabunny.min.mjs";

export const MAX_VIDEO = 16 * 1024 * 1024;
const BUDGET = MAX_VIDEO * 0.98;   // marge pour l'en-tête du fichier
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
  const poids = (d, f) => paquets.reduce((n, [t, o]) => (t >= d && t < f ? n + o : n), 0);
  const cleAvant = (t) => cles.filter((c) => c <= t + 0.01).pop() ?? 0;
  /** Fin la plus lointaine qui tient dans la limite en partant de « d ». */
  const finMax = (d) => {
    let n = 0;
    for (const [t, o] of paquets) { if (t < d) continue; n += o; if (n > BUDGET) return t; }
    return duree;
  };
  /** Début le plus proche (image clé) qui tient dans la limite en finissant à « f ». */
  const debutMin = (f) => cles.find((c) => c < f && poids(c, f) <= BUDGET) ?? cleAvant(f);
  return { entree, image, son, duree, poids, cleAvant, finMax, debutMin };
}

export async function couper(info, debut, fin, rotation, mov) {
  const cible = new MB.BufferTarget();
  const sortie = new MB.Output({ format: mov ? new MB.MovOutputFormat({ fastStart: "in-memory" }) : new MB.Mp4OutputFormat({ fastStart: "in-memory" }), target: cible });
  const pistes = [];
  for (const piste of [info.image, info.son]) {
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

/** Barre sous la vidéo : deux poignées + fenêtre déplaçable. Le curseur s'arrête à la limite en Mo. */
export function barre(p, auChange) {
  const { info } = p;
  const film = el("div", { class: "cp-film" }), fen = el("div", { class: "cp-fen" }, el("i", { "data-c": "d" }), el("i", { "data-c": "f" }));
  const texte = el("small", { class: "cp-texte" });
  const piste = el("div", { class: "cp-piste" }, film, fen);
  const racine = el("div", { class: "cp" }, piste, texte);
  const dessiner = () => {
    fen.style.left = `${(p.debut / info.duree) * 100}%`;
    fen.style.width = `${((p.fin - p.debut) / info.duree) * 100}%`;
    const mo = (info.poids(p.debut, p.fin) / 1048576).toFixed(1).replace(".", ",");
    texte.textContent = `${temps(p.debut)} – ${temps(p.fin)} · ${mo} Mo / 16 Mo`;
  };
  film.append(...p.film.map((src) => el("img", { src, alt: "" })));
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
