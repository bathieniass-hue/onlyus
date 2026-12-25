// Préparation d'une photo de profil, ENTIÈREMENT sur le téléphone (rien n'est envoyé avant la validation).
//  1. taille de l'original <= 5 Mo ;
//  2. type RÉEL lu dans les premiers octets (JPEG, PNG, WebP) : l'extension et le type déclaré ne comptent pas ;
//  3. décodage par le navigateur (un fichier piégé ou corrompu échoue ici) ;
//  4. recadrage carré centré, SANS déformation ; réduction à 512 px max ; fond blanc sous la transparence ;
//  5. ré-encodage JPEG : les métadonnées (position GPS, appareil photo...) ne sont pas conservées.
export const MAX_OCTETS = 5 * 1024 * 1024;
export const COTE = 512;
const CIBLE_OCTETS = 300 * 1024;       // le fichier envoyé reste très en dessous de la limite de 1 Mo du bucket
const DIMENSION_MAX = 12000;           // protège contre les images « bombes » (pixels énormes)
const PIXELS_MAX = 64e6;

export class ErreurPhoto extends Error {
  constructor(code, message) { super(message); this.code = code; }
}

const ascii = (b, de, a) => String.fromCharCode(...b.slice(de, a));

// Type réel d'après les octets de signature, ou null.
export async function typeReel(fichier) {
  const b = new Uint8Array(await fichier.slice(0, 16).arrayBuffer());
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  if (b.length >= 8 && b[0] === 0x89 && ascii(b, 1, 4) === "PNG" && b[4] === 0x0d && b[5] === 0x0a && b[6] === 0x1a && b[7] === 0x0a) return "image/png";
  if (b.length >= 12 && ascii(b, 0, 4) === "RIFF" && ascii(b, 8, 12) === "WEBP") return "image/webp";
  return null;
}

async function decoder(fichier) {
  if (typeof createImageBitmap === "function") {
    try { return await createImageBitmap(fichier, { imageOrientation: "from-image" }); } catch { /* on essaie l'autre méthode */ }
  }
  const url = URL.createObjectURL(fichier);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    return img;
  } finally { URL.revokeObjectURL(url); }
}

const versBlob = (canvas, qualite) => new Promise((ok) => canvas.toBlob(ok, "image/jpeg", qualite));

// Renvoie { blob, url, type: "image/jpeg", taille, cote }. `url` est une URL locale (blob:) pour l'aperçu :
// l'appelant la libère avec URL.revokeObjectURL.
export async function preparerPhoto(fichier) {
  if (!fichier) throw new ErreurPhoto("vide", "Aucun fichier choisi.");
  if (fichier.size === 0) throw new ErreurPhoto("vide", "Ce fichier est vide.");
  if (fichier.size > MAX_OCTETS) throw new ErreurPhoto("trop_gros", "Photo trop volumineuse (5 Mo maximum).");
  if (!(await typeReel(fichier))) throw new ErreurPhoto("type", "Format non accepté : choisissez une photo JPEG, PNG ou WebP.");

  let source;
  try { source = await decoder(fichier); }
  catch { throw new ErreurPhoto("illisible", "Cette image est illisible ou corrompue."); }
  const w = source.width, h = source.height;
  if (!w || !h) throw new ErreurPhoto("illisible", "Cette image est illisible ou corrompue.");
  if (w > DIMENSION_MAX || h > DIMENSION_MAX || w * h > PIXELS_MAX) {
    if (source.close) source.close();
    throw new ErreurPhoto("dimensions", "Image trop grande (dimensions excessives). Choisissez une photo plus petite.");
  }

  const cote = Math.min(COTE, Math.min(w, h));
  const carre = Math.min(w, h);
  const canvas = document.createElement("canvas");
  canvas.width = cote; canvas.height = cote;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, cote, cote);
  ctx.imageSmoothingQuality = "high";
  // Carré centré de la source (pas d'étirement : même facteur horizontal et vertical).
  ctx.drawImage(source, (w - carre) / 2, (h - carre) / 2, carre, carre, 0, 0, cote, cote);
  if (source.close) source.close();

  let blob = null;
  for (const q of [0.85, 0.75, 0.65, 0.55]) {
    blob = await versBlob(canvas, q);
    if (blob && blob.size <= CIBLE_OCTETS) break;
  }
  if (!blob || blob.type !== "image/jpeg") throw new ErreurPhoto("encodage", "Impossible de préparer cette image.");
  return { blob, url: URL.createObjectURL(blob), type: blob.type, taille: blob.size, cote };
}
