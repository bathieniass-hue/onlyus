// Verrouillage de l'application sur CET appareil : code PIN à 4 chiffres, empreinte en option.
// C'est un verrou d'écran : il ne chiffre pas les messages.
import { el, toast, boutonRetour } from "../outils/ui.js";
import { sb } from "../outils/supabase.js";
import { retirerAvantDeconnexion } from "./notifications.js";

const CLE = "onlyus-verrou";
const DELAIS = [[0, "Immédiatement"], [60000, "1 minute"], [300000, "5 minutes"], [1800000, "30 minutes"]];
const delai = (c) => (DELAIS.some(([v]) => v === c?.delai) ? c.delai : 60000);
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
function clavier({ titre, saisie, retour, extras = [] }) {
  let code = "", occupe = false;
  const h = el("h1", { text: titre }), message = el("p", { role: "status" });
  const points = el("div", { class: "vr-points", "aria-hidden": "true" }, el("i"), el("i"), el("i"), el("i"));
  const peindre = () => [...points.children].forEach((p, n) => p.classList.toggle("plein", n < code.length));
  async function taper(t) {
    if (occupe) return;
    code = t === "⌫" ? code.slice(0, -1) : (code + t).slice(0, 4);
    message.textContent = "";
    peindre();
    if (code.length < 4) return;
    occupe = true;
    const erreur = await saisie(code);
    code = ""; occupe = false; peindre();
    message.textContent = erreur || "";
  }
  const touches = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "", "0", "⌫"].map((t) =>
    t ? el("button", { type: "button", text: t, "aria-label": t === "⌫" ? "Effacer" : t, onclick: () => taper(t) }) : el("span"));
  const vue = el("div", { class: "vr-ecran", role: "dialog", "aria-modal": "true", "aria-label": titre },
    retour ? el("div", { class: "vr-haut" }, boutonRetour("Retour", retour)) : null,
    h, points, message, el("div", { class: "vr-touches" }, ...touches), ...extras);
  document.body.append(vue);
  return { vue, titre: (t) => { h.textContent = t; }, dire: (t) => { message.textContent = t; } };
}

// ----- Écran verrouillé -----
let ecran = null, geles = [], parti = 0;

function deverrouiller() {
  ecran?.vue.remove(); ecran = null;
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
  ecran = clavier({ titre: "OnlyUs est verrouillé",
    saisie: async (code) => { const erreur = await verifier(code); if (!erreur) deverrouiller(); return erreur; },
    extras: [c.cred ? el("button", { type: "button", class: "lien", text: "Utiliser l'empreinte", onclick: avecDoigt }) : null,
      el("button", { type: "button", class: "lien", text: "Code oublié", onclick: oublie })].filter(Boolean) });
  if (c.cred) avecDoigt();
}

async function oublie() {
  if (!confirm("Se déconnecter ? Il faudra vous reconnecter avec votre mot de passe.")) return;
  try {
    await retirerAvantDeconnexion();
    const { error } = await sb.auth.signOut({ scope: "local" });
    if (error) throw error;
  } catch { return ecran?.dire("Déconnexion impossible. Vérifiez votre connexion."); }
  ecrire(null);
  location.reload();
}

export function demarrerVerrou() {
  verrouiller();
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
function choisirCode(fini) {
  let premier = "";
  const c = clavier({ titre: "Créez un code", retour: () => c.vue.remove(), saisie: async (code) => {
    if (!premier) { premier = code; c.titre("Confirmez le code"); return ""; }
    if (code !== premier) { premier = ""; c.titre("Créez un code"); return "Les codes sont différents."; }
    const sel = b64(hasard(16));
    const ok = ecrire({ ...(lire() || {}), sel, hash: await empreinteCode(code, sel), essais: 0, bloque: 0 });
    c.vue.remove();
    if (!ok) toast("Impossible d'enregistrer le code sur cet appareil.", "erreur");
    fini();
    return "";
  } });
}
function demanderCode(fini) {
  const c = clavier({ titre: "Entrez votre code", retour: () => c.vue.remove(), saisie: async (code) => {
    const erreur = await verifier(code);
    if (!erreur) { c.vue.remove(); fini(); }
    return erreur;
  } });
}

export function creerEcranVerrou() {
  const page = el("div", { class: "pr-liste" });
  const inter = (nom, coche, onchange) => el("input", { type: "checkbox", role: "switch", class: "interrupteur pr-inter", "aria-label": nom, checked: coche, onchange });
  const ligne = (titre, detail, controle) => el("div", { class: "pr-champ" }, el("span", {}, el("strong", { text: titre }), el("small", { text: detail })), controle);
  async function dessiner() {
    const c = lire(), doigt = c && await empreinteDisponible();
    page.replaceChildren(...[
      ligne("Verrouillage", c ? "Demandé à l'ouverture de l'application." : "L'application s'ouvre sans code.",
        inter("Verrouillage", Boolean(c), (e) => {
          e.target.checked = Boolean(c);
          if (c) demanderCode(() => { ecrire(null); dessiner(); }); else choisirCode(dessiner);
        })),
      c ? choixDelai(c) : null,
      doigt ? ligne("Empreinte", "Déverrouiller avec le doigt.", inter("Empreinte", Boolean(c.cred), async (e) => {
        try { ecrire({ ...lire(), cred: e.target.checked ? await creerEmpreinte() : null }); }
        catch { toast("Empreinte non activée.", "info"); }
        dessiner();
      })) : null,
      c ? el("button", { type: "button", class: "pr-champ pr-test", text: "Changer le code", onclick: () => demanderCode(() => choisirCode(dessiner)) }) : null,
    ].filter(Boolean));
  }
  function choixDelai(c) {
    const menu = el("div", { class: "pr-menu", role: "menu", hidden: true }, ...DELAIS.map(([v, nom]) =>
      el("button", { type: "button", class: "pr-champ", role: "menuitemradio", "aria-checked": String(v === delai(c)),
        onclick: () => { ecrire({ ...lire(), delai: v }); dessiner(); } }, el("span", {}, el("strong", { text: nom })), el("i", { text: v === delai(c) ? "✓" : "" }))));
    return el("div", { class: "pr-ancre" },
      el("button", { type: "button", class: "pr-champ", onclick: () => { menu.hidden = !menu.hidden; } },
        el("span", {}, el("strong", { text: "Délai" })), el("span", { class: "pr-choisi", text: `${DELAIS.find(([v]) => v === delai(c))[1]} ›` })),
      menu);
  }
  dessiner();
  return page;
}
