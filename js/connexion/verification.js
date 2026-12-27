// Écrans de double vérification : code e-mail, attente d'approbation, appareil révoqué.
// Le code est généré, envoyé et vérifié par l'Edge Function "login-code" (serveur).
// Ce module n'accorde jamais d'accès : il relance simplement l'entrée (main.js), et c'est
// la base de données qui décide si la session est autorisée.
import { attendre } from "../outils/attente.js";
import { sb } from "../outils/supabase.js";
import { state } from "../outils/state.js";
import { $, afficherEcran, toast, bloquer } from "../outils/ui.js";
import { statutSession } from "../profil/devices.js";

let relancer = () => {};
let minuteur = null;
let reactiver = null;
let parCode = false;     // « Continuer avec un code e-mail » choisi depuis l'écran d'attente
export const choisiParCode = () => parCode;
export const oublierChoix = () => { parCode = false; };

const MSG_ENVOI = {
  ok: "Code envoyé à l'adresse e-mail de votre compte (valable 10 minutes).",
  cooldown: "Un code vient d'être envoyé. Patientez une minute avant d'en demander un autre.",
  rate_limited: "Trop de codes demandés. Réessayez dans une heure.",
  mail_error: "L'envoi de l'e-mail a échoué. Réessayez dans un instant.",
};
const MSG_VERIF = {
  wrong_code: "Code incorrect.",
  locked: "Trop d'essais. Demandez un nouveau code.",
  expired: "Code expiré. Demandez-en un nouveau.",
  no_challenge: "Demandez d'abord un code.",
};

export function init({ relancerEntree, deconnecter }) {
  relancer = relancerEntree;
  $("#btn-code-envoyer").addEventListener("click", () => attendre("envoi-code", envoyerCode));
  $("#form-code").addEventListener("submit", (e) => { e.preventDefault(); attendre("valider-code", () => validerCode(e)); });
  $("#btn-code-quitter").addEventListener("click", () => { parCode = false; deconnecter(); });
  $("#btn-appareil-code").addEventListener("click", () => {
    parCode = true;
    afficherCode({ status: "pending" });
    envoyerCode();
  });
  $("#btn-appareil-verifier").addEventListener("click", () => relancer());
  $("#btn-appareil-quitter").addEventListener("click", deconnecter);
}

export function arreter() {
  if (minuteur) { clearInterval(minuteur); minuteur = null; }
}

// Lit le statut renvoyé par la fonction, y compris dans une réponse HTTP d'erreur (ex. 502 mail_error)
async function appelerFonction(corps) {
  const { data, error } = await sb.functions.invoke("login-code", { body: corps });
  if (!error) return data && data.status;
  try {
    const r = error.context;
    if (r && typeof r.json === "function") { const j = await r.json(); if (j && j.status) return j.status; }
  } catch { /* ignore */ }
  return "indisponible";
}

async function envoyerCode() {
  const b = $("#btn-code-envoyer");
  b.disabled = true;
  const statut = await appelerFonction({ action: "send" });
  if (statut === "already_verified" || statut === "no_session") return relancer();
  if (statut === "indisponible") {
    toast("Le service d'envoi du code est indisponible. Réessayez plus tard.", "erreur");
    b.disabled = false;
    return;
  }
  toast(MSG_ENVOI[statut] || "Réponse inattendue du serveur.", statut === "ok" ? "succes" : "erreur");
  b.textContent = "Renvoyer le code";
  clearTimeout(reactiver);
  reactiver = setTimeout(() => (b.disabled = false), 60000); // la base impose aussi ce délai
  if (statut !== "ok") b.disabled = false;
  if (statut === "ok") $("#form-code").code.focus();
}

async function validerCode(e) {
  e.preventDefault();
  const f = e.target;
  const code = f.code.value.replace(/\s/g, "");
  if (!/^\d{6}$/.test(code)) return toast("Le code comporte 6 chiffres.", "erreur");
  bloquer(f, true);
  const statut = await appelerFonction({ action: "verify", code });
  bloquer(f, false);
  if (statut === "ok" || statut === "ok_enrolled" || statut === "already_verified") {
    f.reset();
    return relancer();
  }
  if (statut === "no_session") return relancer();
  if (statut === "indisponible") return toast("Vérification indisponible. Réessayez plus tard.", "erreur");
  toast(MSG_VERIF[statut] || "Réponse inattendue du serveur.", "erreur");
  f.code.select();
}

export function afficherCode(reg) {
  arreter();
  if (document.body.dataset.ecran === "code") return;   // déjà affiché : ne pas réinitialiser la saisie
  $("#code-email").textContent = state.user.email;
  $("#code-contexte").textContent = reg.first_device
    ? "Première connexion de ce compte : cet appareil sera enregistré une fois le code validé."
    : reg.status === "pending"
      ? "Après le code, vous serez connecté. Votre autre appareil pourra confirmer, ou vous déconnecter, à sa prochaine ouverture."
      : "Appareil reconnu : un code est demandé à chaque nouvelle connexion.";
  $("#btn-code-envoyer").disabled = false;
  $("#btn-code-envoyer").textContent = "Envoyer le code";
  afficherEcran("code");
}

export function afficherAttente(reg) {
  $("#appareil-titre").textContent = "En attente de validation";
  $("#appareil-texte").textContent =
    "Une demande a été envoyée à votre autre appareil. Dès qu'elle sera validée, vous entrerez directement, même si vous fermez l'application.";
  $("#appareil-code").hidden = true;
  $("#btn-appareil-code").hidden = Boolean(reg.email_verified);
  $("#appareil-expire").textContent = "Demande valable 24 heures.";
  afficherEcran("appareil");
  arreter();
  minuteur = setInterval(async () => {
    if (document.visibilityState !== "visible") return;
    if (document.body.dataset.ecran !== "appareil") return arreter();
    try {
      const s = await statutSession();
      if (s.status !== "pending") { arreter(); relancer(); }
    } catch { /* hors ligne : on réessaie */ }
  }, 4000);
}

export function afficherRevoque() {
  arreter();
  $("#appareil-titre").textContent = "Appareil non autorisé";
  $("#appareil-texte").textContent =
    "Cet appareil n'a plus accès à OnlyUs. Pour le réautoriser, déconnectez-vous puis reconnectez-vous : " +
    "une nouvelle demande sera créée (mot de passe, puis validation ou code e-mail).";
  $("#appareil-code").hidden = true;
  $("#btn-appareil-code").hidden = true;
  $("#appareil-expire").textContent = "";
  afficherEcran("appareil");
}
