// Verrouillage de l'application sur CET appareil : code PIN à 4 chiffres, empreinte en option.
// C'est un verrou d'écran : il ne chiffre pas les messages.
import { el, toast, boutonRetour } from "../outils/ui.js";
import { couche } from "../outils/navigation.js";
import { ecran as pleinEcran, icone } from "./editeurs.js";
import { sb } from "../outils/supabase.js";
import { retirerAvantDeconnexion } from "./notifications.js";

const CLE = "onlyus-verrou";
const DELAIS = [[0, "Immédiatement"], [15000, "15 secondes"], [30000, "30 secondes"], [60000, "1 minute"], [120000, "2 minutes"], [300000, "5 minutes"], [1800000, "30 minutes"]];
const delai = (c) => (DELAIS.some(([v]) => v === c?.delai) ? c.delai : 15000);
const INACTIFS = [[0, "Jamais"], [15000, "15 secondes"], [30000, "30 secondes"], [60000, "1 minute"], [120000, "2 minutes"], [300000, "5 minutes"], [1800000, "30 minutes"]];
const inactif = (c) => (INACTIFS.some(([v]) => v === c?.inactif) ? c.inactif : 120000);
let dernierToucher = Date.now();
let choixFichier = 0;   // sélecteur de photo ouvert : ce n'est pas une absence
const lire = () => { try { return JSON.parse(localStorage.getItem(CLE)); } catch { return null; } };
const ecrire = (v) => { try { v ? localStorage.setItem(CLE, JSON.stringify(v)) : localStorage.removeItem(CLE); return true; } catch { return false; } };
const b64 = (o) => btoa(String.fromCharCode(...new Uint8Array(o)));
const octets = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const hasard = (n) => crypto.getRandomValues(new Uint8Array(n));

async function empreinteCode(code, sel) {
  const cle = await crypto.subtle.importKey("raw", new TextEncoder().encode(code), "PBKDF2", false, ["deriveBits"]);
  return b64(await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: octets(sel), iterations: 150000 }, cle, 256));
}

// Vérifie le code ; après 5 erreurs, 30 secondes d'attente (conservées même si l'on relance l'app).
async function verifier(code) {
  const c = lire();
  if (!c) return "";
  if (Date.now() < (c.bloque || 0)) return "Patientez 30 secondes.";
  if ((await empreinteCode(code, c.sel)) === c.hash) { ecrire({ ...c, essais: 0, bloque: 0 }); return ""; }
  const essais = (c.essais || 0) + 1;
  ecrire({ ...c, essais: essais % 5, bloque: essais >= 5 ? Date.now() + 30000 : 0 });
  return essais >= 5 ? "Trop d'essais : patientez 30 secondes." : "Code incorrect.";
}

// Empreinte : le capteur du téléphone, via WebAuthn.
async function empreinteDisponible() {
  try { return await window.PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable(); } catch { return false; }
}
async function creerEmpreinte() {
  const c = await navigator.credentials.create({ publicKey: {
    challenge: hasard(32), rp: { name: "OnlyUs" }, user: { id: hasard(16), name: "OnlyUs", displayName: "OnlyUs" },
    pubKeyCredParams: [{ type: "public-key", alg: -7 }, { type: "public-key", alg: -257 }],
    authenticatorSelection: { authenticatorAttachment: "platform", userVerification: "required" }, timeout: 60000 } });
  return b64(c.rawId);
}
async function lireEmpreinte(id) {
  const r = await navigator.credentials.get({ publicKey: { challenge: hasard(32), userVerification: "required", timeout: 60000,
    allowCredentials: [{ type: "public-key", id: octets(id), transports: ["internal"] }] } });
  return Boolean(new Uint8Array(r.response.authenticatorData)[32] & 4);   // personne vérifiée
}

// Écran à clavier numérique. `saisie(code)` rend un message d'erreur, ou "" si c'est accepté.
const DOIGT = '<path d="M5 11a7 7 0 0 1 14 0v3M8 20c1-2 1-5 1-9a3 3 0 0 1 6 0c0 5 0 7-1 10M12 11c0 5 0 7-2 10M17 18v-4"/>';
const CADENAS = '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>';
const LETTRES = { 2: "ABC", 3: "DEF", 4: "GHI", 5: "JKL", 6: "MNO", 7: "PQRS", 8: "TUV", 9: "WXYZ" };
function clavier({ titre, saisie, retour, longueur = 4, beau = false, doigt, extras = [] }) {
  let code = "", occupe = false;
  const h = el("h1", { text: titre }), message = el("p", { role: "status" });
  const points = el("div", { class: "vr-points", "aria-hidden": "true" }, ...Array.from({ length: longueur }, () => el("i")));
  const peindre = () => [...points.children].forEach((p, n) => p.classList.toggle("plein", n < code.length));
  async function taper(t) {
    if (occupe) return;
    code = t === "⌫" ? code.slice(0, -1) : (code + t).slice(0, longueur);
    message.textContent = "";
    peindre();
    if (code.length < longueur) return;
    occupe = true;
    const erreur = await saisie(code);
    code = ""; occupe = false; peindre();
    message.textContent = erreur || "";
  }
  const touches = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "D", "0", "⌫"].map((t) => {
    if (t === "D") return doigt ? el("button", { type: "button", "aria-label": "Utiliser l'empreinte", onclick: doigt }, icone(DOIGT)) : el("span");
    return el("button", { type: "button", "aria-label": t === "⌫" ? "Effacer" : t, onclick: () => taper(t) },
      el("b", { text: t }), LETTRES[t] ? el("small", { text: LETTRES[t] }) : null);
  });
  const vue = el("div", { class: beau ? "vr-ecran vr-beau" : "vr-ecran", role: "dialog", "aria-modal": "true", "aria-label": titre },
    retour ? el("div", { class: "vr-haut" }, boutonRetour("Retour", retour)) : null,
    beau ? el("span", { class: "vr-cadenas" }, icone(CADENAS)) : null,
    h, points, message, el("div", { class: "vr-touches" }, ...touches), ...extras);
  document.body.append(vue);
  couche(retour ? () => vue.remove() : () => {}, () => vue.isConnected);
  return { vue, titre: (t) => { h.textContent = t; }, dire: (t) => { message.textContent = t; } };
}

// ----- Écran verrouillé -----
let ecran = null, geles = [], parti = 0;

function deverrouiller() {
  ecran?.vue.remove(); ecran = null;
  dernierToucher = Date.now();
  geles.forEach((n) => { n.inert = false; });
  document.body.classList.remove("verrouille");
  document.dispatchEvent(new Event("visibilitychange"));   // la discussion peut de nouveau marquer « lu »
}

function verrouiller() {
  const c = lire();
  if (!c || ecran) return;
  document.activeElement?.blur?.();
  document.body.classList.add("verrouille");
  geles = [...document.body.children].filter((n) => !n.inert);
  geles.forEach((n) => { n.inert = true; });
  const avecDoigt = async () => {
    try { if (await lireEmpreinte(c.cred)) deverrouiller(); } catch { ecran?.dire("Utilisez votre code."); }
  };
  ecran = clavier({ titre: "Entrez votre code", longueur: c.n || 4, beau: true, doigt: c.cred ? avecDoigt : null,
    saisie: async (code) => { const erreur = await verifier(code); if (!erreur) deverrouiller(); return erreur; },
    extras: [el("button", { type: "button", class: "vr-oubli", text: "Code oublié", onclick: oublie })] });
  if (c.cred) avecDoigt();
}

async function oublie() {
  if (!confirm("Se déconnecter ? Il faudra vous reconnecter avec votre mot de passe.")) return;
  try {
    await retirerAvantDeconnexion();
    await sb.rpc("quitter_appareil");
    const { error } = await sb.auth.signOut({ scope: "local" });
    if (error) throw error;
  } catch { return ecran?.dire("Déconnexion impossible. Vérifiez votre connexion."); }
  ecrire(null);
  location.reload();
}

export function demarrerVerrou() {
  verrouiller();
  const touche = () => { dernierToucher = Date.now(); };
  for (const ev of ["pointerdown", "touchmove", "keydown", "wheel", "input"]) document.addEventListener(ev, touche, { capture: true, passive: true });
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") touche(); });   // l'absence a son propre délai
  setInterval(() => {
    const limite = inactif(lire());
    if (limite && document.visibilityState === "visible" && Date.now() - dernierToucher >= limite) verrouiller();
  }, 5000);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") parti = Date.now() - choixFichier < 300000 ? 0 : Date.now();
    else if (parti) { const absent = Date.now() - parti; parti = 0; choixFichier = 0; if (absent >= delai(lire())) verrouiller(); }
  }, true);
  document.addEventListener("click", (e) => { if (e.target.matches?.('input[type="file"]')) choixFichier = Date.now(); }, true);
  // Le sélecteur refermé sans que l'application ait été cachée : on oublie.
  window.addEventListener("focus", () => setTimeout(() => { choixFichier = 0; }, 1000));
  // Un sélecteur détaché de la page ne remonte pas jusqu'au document.
  const clic = HTMLInputElement.prototype.click;
  HTMLInputElement.prototype.click = function () { if (this.type === "file") choixFichier = Date.now(); return clic.call(this); };
  // Déconnexion (quelle qu'en soit la raison) : le code de ce compte est effacé.
  sb?.auth.onAuthStateChange((evenement) => { if (evenement === "SIGNED_OUT") { ecrire(null); if (ecran) deverrouiller(); } });
}

// ----- Page Profil > Verrouillage -----
const ROUE = '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.900 4.900 7 7M17 17l2.100 2.100M19.100 4.900 17 7M7 17l-2.100 2.100"/>';
const HORLOGE = '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>';

function choisirCode(n, fini) {
  let premier = "";
  const c = clavier({ titre: `Créez un code à ${n} chiffres`, longueur: n, beau: true, retour: () => c.vue.remove(), saisie: async (code) => {
    if (!premier) { premier = code; c.titre("Confirmez le code"); return ""; }
    if (code !== premier) { premier = ""; c.titre(`Créez un code à ${n} chiffres`); return "Les codes sont différents."; }
    const sel = b64(hasard(16));
    const ok = ecrire({ ...(lire() || {}), n, sel, hash: await empreinteCode(code, sel), essais: 0, bloque: 0 });
    c.vue.remove();
    if (!ok) toast("Impossible d'enregistrer le code sur cet appareil.", "erreur");
    fini();
    return "";
  } });
}
function demanderCode(fini) {
  const c = clavier({ titre: "Code actuel", longueur: lire()?.n || 4, beau: true, retour: () => c.vue.remove(), saisie: async (code) => {
    const erreur = await verifier(code);
    if (!erreur) { c.vue.remove(); fini(); }
    return erreur;
  } });
}

const coche = (oui) => el("i", { text: oui ? "✓" : "" });
const rangee = (trace, titre, detail, fin, faire) => el(faire ? "button" : "div", { type: faire ? "button" : null, class: "pr-champ", onclick: faire },
  icone(trace), el("span", {}, el("strong", { text: titre }), el("small", { text: detail })), fin);

function typesDeCode(fini) {
  const { vue, haut, fermer } = pleinEcran("pr-texte", "Code", fini);
  haut.append(el("h1", { text: "Code" }));
  const actuel = lire() ? lire().n || 4 : 0;
  vue.append(el("div", { class: "pr-liste" }, ...[[0, "Aucun", "L'application s'ouvre sans code."], [4, "Code à 4 chiffres", "Rapide à saisir."], [6, "Code à 6 chiffres", "Plus difficile à deviner."]].map(([n, nom, detail]) =>
    rangee(CADENAS, nom, detail, coche(n === actuel), () => {
      if (!n) { ecrire(null); fermer(); } else choisirCode(n, fermer);
    }))));
}

function choixDelai(titre, cle, liste, actuel, fini) {
  const fermer = () => { window.removeEventListener("hashchange", fermer); fond.remove(); };
  const fond = el("div", { class: "vr-dlg", onclick: (e) => { if (e.target === fond) fermer(); } },
    el("div", { role: "dialog", "aria-modal": "true", "aria-label": titre }, el("h2", { text: titre }),
      ...liste.map(([v, nom]) => el("button", { type: "button", class: "pr-champ", onclick: () => { ecrire({ ...lire(), [cle]: v }); fermer(); fini(); } },
        el("span", {}, el("strong", { text: nom })), coche(v === actuel(lire()))))));
  window.addEventListener("hashchange", fermer);
  couche(fermer, () => fond.isConnected);
  document.body.append(fond);
}

export function creerEcranVerrou() {
  const page = el("div", { class: "pr-liste" });
  async function dessiner() {
    const c = lire(), doigt = c && await empreinteDisponible();
    const type = c ? `${c.n || 4} chiffres` : "Aucun";
    page.replaceChildren(...[
      rangee(CADENAS, "Code", "Protège l'ouverture de l'application.", el("span", { class: "pr-choisi vr-roue" }, el("small", { text: type }), icone(ROUE), el("b", { text: "›" })),
        () => (lire() ? demanderCode(() => typesDeCode(dessiner)) : typesDeCode(dessiner))),
      c ? rangee(HORLOGE, "Après avoir quitté", "Temps hors de l'application avant le code.", el("span", { class: "pr-choisi", text: `${DELAIS.find(([v]) => v === delai(c))[1]} ›` }),
        () => choixDelai("Après avoir quitté", "delai", DELAIS, delai, dessiner)) : null,
      c ? rangee(HORLOGE, "Sans toucher l'écran", "Temps d'inactivité avant le code.", el("span", { class: "pr-choisi", text: `${INACTIFS.find(([v]) => v === inactif(c))[1]} ›` }),
        () => choixDelai("Sans toucher l'écran", "inactif", INACTIFS, inactif, dessiner)) : null,
      doigt ? rangee(DOIGT, "Empreinte", "Déverrouiller avec le doigt.", el("input", { type: "checkbox", role: "switch", class: "interrupteur pr-inter", "aria-label": "Empreinte", checked: Boolean(c.cred), onchange: async (e) => {
        try { ecrire({ ...lire(), cred: e.target.checked ? await creerEmpreinte() : null }); }
        catch { toast("Empreinte non activée.", "info"); }
        dessiner();
      } })) : null,
    ].filter(Boolean));
  }
  dessiner();
  return page;
}
