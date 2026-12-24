// Encodeur GIF animé minimal (aucune bibliothèque). Palette fixe 6×7×6 tramée ; l'indice 255 est transparent.
const TRAME = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((v) => v / 16 - 0.47);

function lzw(pixels, sortie) {
  const bloc = [];
  let tampon = 0, bits = 0, taille = 9, suivant = 258, table = new Map();
  const vider = () => { sortie.push(bloc.length, ...bloc); bloc.length = 0; };
  const ecrire = (code) => {
    tampon |= code << bits; bits += taille;
    while (bits >= 8) { bloc.push(tampon & 255); tampon >>= 8; bits -= 8; if (bloc.length === 255) vider(); }
  };
  sortie.push(8); ecrire(256);
  let prefixe = pixels[0];
  for (let i = 1; i < pixels.length; i++) {
    const p = pixels[i], cle = (prefixe << 8) | p, code = table.get(cle);
    if (code !== undefined) { prefixe = code; continue; }
    ecrire(prefixe);
    if (suivant < 4096) { table.set(cle, suivant); if (suivant++ === (1 << taille) && taille < 12) taille++; }
    else { ecrire(256); table = new Map(); suivant = 258; taille = 9; }
    prefixe = p;
  }
  ecrire(prefixe); ecrire(257);
  if (bits) bloc.push(tampon & 255);
  if (bloc.length) vider();
  sortie.push(0);
}

/** images : liste d'ImageData de même taille ; delai en centièmes de seconde. */
export function encoder(images, delai = 10) {
  const { width: L, height: H } = images[0], o = [];
  const u16 = (n) => o.push(n & 255, n >> 8);
  const texte = (t) => { for (const c of t) o.push(c.charCodeAt(0)); };
  texte("GIF89a"); u16(L); u16(H); o.push(0xf7, 0, 0);
  for (let i = 0; i < 256; i++) {
    if (i < 252) o.push(Math.round((Math.floor(i / 42) * 255) / 5), Math.round(((Math.floor(i / 6) % 7) * 255) / 6), Math.round(((i % 6) * 255) / 5));
    else o.push(0, 0, 0);
  }
  o.push(0x21, 0xff, 11); texte("NETSCAPE2.0"); o.push(3, 1, 0, 0, 0);   // en boucle
  for (const { data } of images) {
    const px = new Uint8Array(L * H);
    for (let y = 0, i = 0; y < H; y++) for (let x = 0; x < L; x++, i++) {
      const j = i * 4, t = TRAME[(y % 4) * 4 + (x % 4)];
      const n = (v, max) => Math.max(0, Math.min(max, Math.round((v / 255) * max + t)));
      px[i] = data[j + 3] < 128 ? 255 : n(data[j], 5) * 42 + n(data[j + 1], 6) * 6 + n(data[j + 2], 5);
    }
    o.push(0x21, 0xf9, 4, 0x09); u16(delai); o.push(255, 0);
    o.push(0x2c); u16(0); u16(0); u16(L); u16(H); o.push(0);
    lzw(px, o);
  }
  o.push(0x3b);
  return new Blob([new Uint8Array(o)], { type: "image/gif" });
}
