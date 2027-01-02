// Entrée sans mot de passe : code d'invitation à usage unique, puis « Valider » par le propriétaire (24 h).
import { attendre } from "../outils/attente.js";
import { sb } from "../outils/supabase.js";
import { $, el, toast } from "../outils/ui.js";
import { repondreAcces } from "../profil/devices.js";

const CODE = "onlyus-invitation";
const lire = () => { try { return localStorage.getItem(CODE); } catch { return null; } };

// Appelée après l'enregistrement de l'appareil : le code d'invitation remplace le code e-mail
export async function rattacher() {
  const code = lire();
  if (!code) return false;
  const { data, error } = await sb.rpc("rattacher_invitation", { p_code: code });
  if (error) throw error;
  localStorage.removeItem(CODE);
  if (data === true) localStorage.setItem("onlyus-invitee", "1");
  return data === true;
}

async function entrerAvecCode(champ, bouton) {
  const code = champ.value.trim();
  if (!/^\d{4}$/.test(code)) return toast("Saisissez le code à 4 chiffres.", "erreur");
  bouton.disabled = true;
  try {
    const { data, error } = await sb.functions.invoke("invitation", { body: { code } });
    if (error || !data?.token_hash) {
      const refuse = [400, 403].includes(error?.context?.status);
      return toast(refuse ? "Code refusé : il est faux, déjà utilisé, expiré ou bloqué." : "Le serveur ne répond pas. Réessayez.", "erreur");
    }
    localStorage.setItem(CODE, code);   // avant la connexion : lu dès l'ouverture de session
    const { error: e2 } = await sb.auth.verifyOtp({ token_hash: data.token_hash, type: "email" });
    if (e2) { localStorage.removeItem(CODE); toast("La connexion a échoué. Demandez un nouveau code.", "erreur"); }
  } finally { bouton.disabled = false; }
}

// Lien d'invitation : …#inv=<jeton>. Rien n'est consommé avant l'appui sur « Se connecter » (les aperçus de messagerie sont sans effet).
const jeton = location.hash.match(/^#inv=([0-9a-f]{64})$/i)?.[1];
if (location.hash.startsWith("#inv=")) history.replaceState(null, "", location.pathname + location.search);

async function entrerAvecLien(bouton) {
  bouton.disabled = true;
  const { data, error } = await sb.functions.invoke("invitation", { body: { lien: jeton } });
  if (error || !data?.token_hash) {
    bouton.disabled = false;
    const refuse = [400, 403].includes(error?.context?.status);
    return toast(refuse ? "Ce lien a déjà été utilisé ou a expiré. Demandez-en un nouveau." : "Le serveur ne répond pas. Réessayez.", "erreur");
  }
  localStorage.setItem(CODE, jeton);
  const { error: e2 } = await sb.auth.verifyOtp({ token_hash: data.token_hash, type: "email" });
  if (e2) { localStorage.removeItem(CODE); return toast("La connexion a échoué. Demandez un nouveau lien.", "erreur"); }
  bouton.remove();
}
if (jeton) {
  const b = el("button", { type: "button", class: "btn btn-principal", text: "Se connecter", onclick: () => attendre("code", () => entrerAvecLien(b)) });
  $("#form-connexion")?.prepend(b);
}

// Écran de connexion : « J'ai une invitation » (la connexion classique reste en place)
const formulaire = $("#form-connexion");
if (formulaire) {
  const champ = el("input", { type: "text", inputmode: "numeric", maxlength: "4", placeholder: "0000", autocomplete: "off", "aria-label": "Code d'invitation" });
  const ok = el("button", { type: "button", class: "btn btn-principal", text: "Demander l'accès", onclick: () => attendre("code", () => entrerAvecCode(champ, ok)) });
  const zone = el("div", { class: "formulaire", hidden: true }, champ, ok);
  champ.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); ok.click(); } });
  formulaire.append(el("button", { type: "button", class: "lien", text: "J'ai une invitation", onclick: () => { zone.hidden = !zone.hidden; } }), zone);
}

// Fenêtre « Valider / Refuser » par-dessus n'importe quel écran (tout compte), et bouton d'invitation du propriétaire.
let proprietaire = false, carte = null, fenetre = null, compte = null;

// Vérification des demandes : 8 s pendant les 24 h d'un code, sinon 20 s ; tout de suite au retour dans l'application.
const OUVERTE = "onlyus-invitation-ouverte";
const creeLe = () => { try { return Number(localStorage.getItem(OUVERTE)) || 0; } catch { return 0; } };
let dernier = 0;
const delai = () => (Date.now() - creeLe() < 86400000 ? 8000 : 20000);

const parCode = el("button", { type: "button", class: "btn btn-invitation", text: "Créer une invitation", onclick: () => attendre("invitation", async () => {
  const { data, error } = await sb.rpc("creer_invitation");
  if (error) return toast(/fetch|load failed|network/i.test(error.message) ? "Vérifiez votre connexion." : "Impossible de créer le code.", "erreur");
  montrer("Code d'invitation (24 h, une seule fois)", data, "Copier le code");
}) });

const parLien = el("button", { type: "button", class: "btn btn-invitation", text: "Inviter par un lien", onclick: () => attendre("invitation", async () => {
  const { data, error } = await sb.rpc("creer_invitation_lien");
  if (error) return toast(/fetch|load failed|network/i.test(error.message) ? "Vérifiez votre connexion." : "Impossible de créer le lien.", "erreur");
  const url = `${location.origin}${location.pathname}#inv=${data}`;
  montrer("Lien d'invitation (24 h, une seule fois)", url, "Copier le lien", navigator.share && el("button", { type: "button", class: "btn btn-principal", text: "Envoyer le lien",
    onclick: () => navigator.share({ title: "OnlyUs", url }).catch((e) => { if (e.name !== "AbortError") toast("Envoi impossible.", "erreur"); }) }));
}) });

// La carte reste sous les boutons, dans Profil > Appareils connectés.
function montrer(titre, valeur, copie, envoi) {
  localStorage.setItem(OUVERTE, String(Date.now()));
  carte?.remove();
  carte = el("div", { class: "invitation-carte", role: "group", "aria-label": titre },
    el("p", { text: titre }), el("strong", { class: valeur.length > 4 ? "long" : "", text: valeur }),
    el("button", { type: "button", class: "btn btn-secondaire", text: copie,
      onclick: () => navigator.clipboard.writeText(valeur).then(() => toast("Copié.", "succes"), () => toast("Copie impossible : appuyez longuement sur le texte.", "erreur")) }),
    ...(envoi ? [envoi] : []),
    el("button", { type: "button", class: "btn btn-secondaire", text: "Fermer", onclick: () => carte.remove() }));
  inviter.append(carte);
}
const inviter = el("div", {}, parLien, parCode);

function fermerFenetre() { fenetre?.remove(); fenetre = null; }

function demander(d) {
  if (fenetre?.dataset.appareil === d.device_id) return;
  fermerFenetre();
  carte?.remove();
  const repondre = async (accepter) => {
    boutons.forEach((b) => { b.disabled = true; });
    try {
      const fait = await repondreAcces(d.device_id, accepter);
      fermerFenetre();
      toast(!fait ? "Cette demande n'est plus valable." : accepter ? "Appareil validé." : "Appareil refusé.", fait ? "succes" : "erreur");
    } catch { boutons.forEach((b) => { b.disabled = false; }); toast("La réponse n'a pas été enregistrée. Réessayez.", "erreur"); }
  };
  const boutons = [
    el("button", { type: "button", class: "btn btn-principal", text: "Valider", onclick: () => attendre("acces", () => repondre(true)) }),
    el("button", { type: "button", class: "btn btn-secondaire", text: "Refuser", onclick: () => attendre("acces", () => repondre(false)) })];
  fenetre = el("div", { class: "invitation-fenetre", role: "alertdialog", "aria-modal": "true", "aria-label": "Demande d'accès" },
    el("div", {}, el("h2", { text: "Demande d'accès" }), el("p", { text: d.connecte
      ? `Un appareil (${d.label}) s'est connecté avec un code e-mail. Si vous refusez, il sera déconnecté.`
      : `Un appareil (${d.label}) veut se connecter.` }), ...boutons));
  fenetre.dataset.appareil = d.device_id;
  document.body.append(fenetre);
}

// Le bouton est placé dans Profil > Appareils connectés
function placer() {
  const place = $("#place-invitation");
  if (proprietaire && place && !inviter.isConnected) place.append(inviter);
}
const vueProfil = $("#vue-profil");
if (vueProfil) new MutationObserver(placer).observe(vueProfil, { childList: true, subtree: true });

async function veiller(tout_de_suite = false) {
  if (document.visibilityState !== "visible") return;
  const { data: s } = await sb.auth.getSession();
  if (!s.session) { proprietaire = false; compte = null; inviter.remove(); carte?.remove(); fermerFenetre(); return; }
  if (document.body.dataset.ecran !== "app") return;
  if (compte !== s.session.user.id) {   // rôle demandé une seule fois par compte
    const { data } = await sb.from("profiles").select("role").eq("id", s.session.user.id).maybeSingle();
    proprietaire = data?.role === "owner";
    if (data) compte = s.session.user.id;
  }
  placer();
  if (!tout_de_suite && Date.now() - dernier < delai()) return;
  dernier = Date.now();
  const { data: d, error } = await sb.rpc("demande_acces");
  if (error) return;
  if (d) demander(d); else fermerFenetre();
}
const verifierDemande = (tout_de_suite) => { veiller(tout_de_suite).catch(() => {}); };
setInterval(verifierDemande, 2000);   // simple horloge : le serveur n'est appelé que selon delai()
document.addEventListener("visibilitychange", () => verifierDemande(true));
