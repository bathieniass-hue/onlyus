// Fond diaporama : des photos qui se fondent l'une dans l'autre, réunies dans un seul SVG (animé sur l'appareil).
const L = 720, H = 1560, FONDU = 1.5;

/** Photo recadrée au format de l'écran, en JPEG léger (« data: »). */
export async function preparer(fichier) {
  const img = await createImageBitmap(fichier, { imageOrientation: "from-image" });
  const c = document.createElement("canvas"); c.width = L; c.height = H;
  const k = Math.max(L / img.width, H / img.height);
  c.getContext("2d").drawImage(img, (L - img.width * k) / 2, (H - img.height * k) / 2, img.width * k, img.height * k);
  img.close();
  return c.toDataURL("image/jpeg", 0.75);
}

export function composer(photos, duree) {
  const n = photos.length, total = n * duree, t = (s) => (s / total).toFixed(4);
  const calques = photos.map((src, i) => {
    const image = `<image href="${src}" width="${L}" height="${H}"`;
    if (!i) return `${image}/>`;
    const debut = i * duree - FONDU, plein = i * duree;
    // Le dernier calque s'efface pour revenir à la première photo ; les autres disparaissent une fois recouverts
    const [valeurs, temps] = i === n - 1
      ? ["0;0;1;1;0", [0, t(debut), t(plein), t(total - FONDU), 1]]
      : ["0;0;1;1;0;0", [0, t(debut), t(plein), t(plein + duree), t(plein + duree), 1]];
    return `${image} opacity="0"><animate attributeName="opacity" values="${valeurs}" keyTimes="${temps.join(";")}" dur="${total}s" repeatCount="indefinite"/></image>`;
  });
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${L}" height="${H}" viewBox="0 0 ${L} ${H}" preserveAspectRatio="xMidYMid slice">${calques.join("")}</svg>`;
  return new Blob([svg], { type: "image/svg+xml" });
}
