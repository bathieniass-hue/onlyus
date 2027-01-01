// Utilitaires d'interface : sélection, création d'éléments, messages, dates.
export const VERSION = "0.51.0";
export const $ = (sel) => document.querySelector(sel);
export const couleurBarre = (c) => $('meta[name="theme-color"]')?.setAttribute("content", c);
// Bouton de retour dessiné pour OnlyUs : chevron court aux bouts ronds (pas de flèche avec un long trait), dans une pastille douce.
export function boutonRetour(libelle, surClic, classe = "") {
  const b = el("button", { type: "button", class: ("btn-retour " + classe).trim(), "aria-label": libelle, onclick: surClic });
  b.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14.5 6.5 9 12l5.5 5.5"/></svg>';
  return b;
}

// Création d'éléments SANS innerHTML : tout texte passe par textContent (anti-XSS).
export function el(tag, attrs = {}, ...enfants) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k === "class") n.className = v;
    else if (k === "text") n.textContent = v;
    else if (k.startsWith("on")) n.addEventListener(k.slice(2), v);
    else n.setAttribute(k, v === true ? "" : v);
  }
  n.append(...enfants.flat().filter((c) => c != null && c !== false));
  return n;
}

const ECRANS = ["config", "chargement", "auth", "nouveau-mdp", "code", "appareil", "erreur", "app"];
// L'écran de chargement (les deux mascottes) reste visible au moins DUREE_ACCUEIL ms à l'ouverture, même si l'application est prête avant.
const DUREE_ACCUEIL = 3600;
let debutAccueil = 0, attenteAccueil;
export function afficherEcran(nom) {
  clearTimeout(attenteAccueil);
  if (nom === "chargement" && !debutAccueil) debutAccueil = Date.now();
  const reste = debutAccueil + DUREE_ACCUEIL - Date.now();
  if (debutAccueil && nom !== "chargement" && nom !== "config" && document.body.dataset.ecran === "chargement" && reste > 0) {
    attenteAccueil = setTimeout(() => afficherEcran(nom), reste);
    return;
  }
  for (const e of ECRANS) $(`#ecran-${e}`).hidden = e !== nom;
  $("#nav").hidden = nom !== "app";
  document.body.dataset.ecran = nom;
  if (nom !== "app") { delete document.body.dataset.vue; couleurBarre(nom === "chargement" ? "#06103f" : "#e0f2fe"); }
}

let minuteur;
export function toast(texte, type = "info", duree = type === "erreur" ? 4000 : 2000) {   // une erreur reste plus longtemps, le temps de la lire
  const t = $("#toast");
  t.style.translate = "";
  t.textContent = type === "erreur" && !navigator.onLine ? "Vérifiez votre connexion." : texte;
  t.className = `toast ${type}`;
  t.hidden = false;
  clearTimeout(minuteur);
  minuteur = setTimeout(() => (t.hidden = true), duree);
}

// toucher le bandeau le ferme ; on peut aussi le balayer dans n'importe quel sens.
(() => {
  const t = $("#toast");
  if (!t) return;
  let depart = null;
  t.addEventListener("pointerdown", (e) => {
    e.preventDefault();   // le clavier reste ouvert
    depart = { x: e.clientX, y: e.clientY };
    t.setPointerCapture(e.pointerId);
  });
  t.addEventListener("pointermove", (e) => {
    if (depart) t.style.translate = `${e.clientX - depart.x}px ${e.clientY - depart.y}px`;
  });
  t.addEventListener("pointerup", (e) => {
    if (!depart) return;
    const distance = Math.hypot(e.clientX - depart.x, e.clientY - depart.y);
    depart = null;
    if (distance < 10 || distance > 30) t.hidden = true;   // toucher ou vrai balayage
    else t.style.translate = "";
  });
  t.addEventListener("pointercancel", () => { depart = null; t.style.translate = ""; });
})();

export function bloquer(form, etat) {
  form.querySelectorAll("button, input, textarea").forEach((x) => (x.disabled = etat));
}

export function traduireErreur(err) {
  const m = (err && (err.message || err.error_description)) || String(err);
  if (/Invalid login credentials/i.test(m)) return "Email ou mot de passe incorrect.";
  if (/Email not confirmed/i.test(m)) return "Ce compte n'est pas confirmé. Contactez le propriétaire.";
  if (/rate limit|too many requests|over_.*_rate_limit/i.test(m)) return "Trop de tentatives. Patientez quelques minutes.";
  if (/Password should be|weak_password/i.test(m)) return "Mot de passe trop faible (12 caractères minimum).";
  if (/same password/i.test(m)) return "Le nouveau mot de passe doit être différent de l'ancien.";
  if (/row-level security|permission denied|42501/i.test(m)) return "Action non autorisée.";
  if (/limite de 2 comptes/i.test(m)) return "Limite de deux comptes atteinte.";
  if (/limite de 5 appareils/i.test(m)) return "Ce compte a déjà 5 appareils (maximum). Révoquez-en un depuis un appareil autorisé (Profil > Appareils), puis réessayez.";
  if (/limite de 10 appareils/i.test(m)) return "Limite de 10 appareils au total atteinte.";
  if (/trop de demandes d'appareil/i.test(m)) return "Trop de demandes d'appareil. Réessayez plus tard.";
  if (/réservée à un appareil autorisé/i.test(m)) return "Action réservée à un appareil déjà autorisé.";
  if (/compte non autorisé/i.test(m)) return "Ce compte n'est pas autorisé à utiliser OnlyUs.";
  if (/session invalide|déjà liée/i.test(m)) return "Session invalide. Déconnectez-vous puis reconnectez-vous.";
  if (/exceeded the maximum allowed size|payload too large|entity too large/i.test(m)) return "Photo trop volumineuse.";
  if (/mime type|not supported|invalid_mime_type/i.test(m)) return "Format non accepté : choisissez une photo JPEG, PNG ou WebP.";
  if (/bucket not found/i.test(m)) return "Le stockage des photos n'est pas encore activé.";
  if (/media_path|media_w|media_h|PGRST204/i.test(m)) return "Les photos ne sont pas encore activées sur le serveur (script SQL à exécuter).";
  if (/row-level security.*object|new row violates.*storage|Unauthorized/i.test(m)) return "Envoi de la photo refusé par le serveur.";
  if (/Failed to fetch|NetworkError|Load failed/i.test(m)) return "Connexion internet impossible.";
  return m;
}

const fmtHeure = new Intl.DateTimeFormat("fr-FR", { hour: "2-digit", minute: "2-digit" });
const fmtJour = new Intl.DateTimeFormat("fr-FR", { weekday: "long", day: "numeric", month: "long" });
const cleJour = (d) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;

export const heure = (iso) => fmtHeure.format(new Date(iso));

export function jour(iso) {
  const d = new Date(iso);
  const auj = new Date();
  const hier = new Date(); hier.setDate(auj.getDate() - 1);
  if (cleJour(d) === cleJour(auj)) return "Aujourd'hui";
  if (cleJour(d) === cleJour(hier)) return "Hier";
  return fmtJour.format(d);
}

export function dateCourte(iso) {
  const d = new Date(iso);
  return cleJour(d) === cleJour(new Date()) ? heure(iso) : jour(iso);
}

export const initiale = (nom) => (nom || "?").trim().charAt(0).toUpperCase() || "?";

// petite fenêtre réseau (glisse depuis le haut, se referme seule).
// - « hors ligne » : à la perte de connexion ou quand une action demande le réseau (envoi...). Jamais répétée en boucle (10 s mini).
// - « rétablie » : seulement APRÈS une coupure signalée (événement « online » ou premier envoi réussi).
const WIFI = "M2 8.5a15 15 0 0 1 20 0M5.5 12.5a10 10 0 0 1 13 0M9 16.2a5 5 0 0 1 6 0M12 20h.01";
let fenetre = null, minuteurReseau = null, coupure = false, dernierAvis = 0;
export function signalerReseau(enLigne = false) {
  const maintenant = Date.now();
  if (enLigne) { if (!coupure) return; coupure = false; }
  else { const deja = coupure; coupure = true; if (deja && maintenant - dernierAvis < 10000) return; }
  dernierAvis = maintenant;
  if (!fenetre) {
    fenetre = el("div", { class: "reseau", role: "status", "aria-live": "polite" });
    document.body.append(fenetre);
    fenetre.offsetHeight;
  }
  fenetre.innerHTML = `<i class="reseau-pastille"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${WIFI}${enLigne ? "" : "M4 4l16 16"}"/></svg></i><span></span>`;
  fenetre.lastChild.textContent = enLigne ? "Connexion rétablie" : "Vous êtes hors ligne";
  fenetre.classList.toggle("ok", enLigne);
  fenetre.classList.add("visible");
  clearTimeout(minuteurReseau);
  minuteurReseau = setTimeout(() => fenetre.classList.remove("visible"), enLigne ? 2400 : 3200);
}
// À appeler quand une requête réussit : si une coupure avait été signalée, annonce le retour (utile quand « online » ne se déclenche pas).
export const reseauRetabli = () => signalerReseau(true);

// chaque emoji est isolé dans un <span class="emo">, plus grand que le texte (voir style.css). Toujours en textContent.
const EMOJI = /\p{Emoji_Presentation}|\p{Emoji}\uFE0F|\p{Regional_Indicator}/u;   // « © » ou un chiffre seul ne comptent pas
const graphemes = typeof Intl !== "undefined" && Intl.Segmenter ? new Intl.Segmenter() : null;
export function morceauxEmojis(texte) {
  const l = [];
  if (!graphemes) return [{ t: texte, emoji: false }];   // ancien navigateur : texte normal
  for (const { segment } of graphemes.segment(texte)) {
    const emoji = EMOJI.test(segment), dernier = l[l.length - 1];
    if (dernier && dernier.emoji === emoji) dernier.t += segment; else l.push({ t: segment, emoji });
  }
  return l;
}
export const avecEmojis = (texte) => morceauxEmojis(texte).map((m) => (m.emoji ? el("span", { class: "emo", text: m.t }) : document.createTextNode(m.t)));

// Favoris (photos, fichiers, messages) : gardés sur ce téléphone.
const CLE_FAVORIS = "onlyus-favoris";
export const lireFavoris = () => { try { return new Set(JSON.parse(localStorage.getItem(CLE_FAVORIS)) || []); } catch { return new Set(); } };
const lireDates = () => { try { return JSON.parse(localStorage.getItem(`${CLE_FAVORIS}-dates`)) || {}; } catch { return {}; } };
// Moment de l'ajout ; anciens favoris sans date : leur rang dans la liste (le dernier ajouté est à la fin).
export const dateFavori = (cle) => lireDates()[cle] || [...lireFavoris()].indexOf(cle);
export function basculerFavoris(cles) {
  const f = lireFavoris(), ajouter = cles.some((c) => !f.has(c));
  const dates = lireDates();
  for (const c of cles) if (ajouter) { if (!f.has(c)) dates[c] = Date.now(); f.add(c); } else { f.delete(c); delete dates[c]; }
  try { localStorage.setItem(`${CLE_FAVORIS}-dates`, JSON.stringify(dates)); } catch { /* sans date : rang dans la liste */ }
  try { localStorage.setItem(CLE_FAVORIS, JSON.stringify([...f])); } catch { return toast("Favoris indisponibles.", "info"); }
  toast(ajouter ? "Ajouté aux favoris" : "Retiré des favoris", "info");
  window.dispatchEvent(new Event("onlyus:favoris"));
}
export function telechargerFichiers(liste) {
  for (const f of liste) {
    const a = el("a", { href: URL.createObjectURL(f), download: f.name });
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  }
}
