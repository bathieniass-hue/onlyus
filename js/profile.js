// Profil, appareils autorisés, informations de sécurité, déconnexion.
import { sb } from "./supabase.js";
import { state } from "./state.js";
import { chargerProfils } from "./profiles.js";
import { listerAppareils, approuver, revoquer, estCetAppareil } from "./devices.js";
import { el, toast, bloquer, traduireErreur, dateCourte, initiale, VERSION } from "./ui.js";

let racine;
let zoneAppareils;

export function init(r) {
  racine = r;
  rendre();
}

export async function show() {
  try { await chargerProfils(); } catch { /* garde l'état courant */ }
  rendre();
  chargerAppareils();
}

const LIBELLES = { approved: "Autorisé", pending: "En attente", revoked: "Révoqué" };

function rendre() {
  if (!racine || !state.me) return;
  const me = state.me;

  const form = el("form", { class: "formulaire", onsubmit: enregistrer },
    el("label", {}, "Prénom ou pseudo",
      el("input", { name: "display_name", type: "text", required: true, maxlength: "40", value: me.display_name })),
    el("label", {}, "Statut (visible par votre moitié)",
      el("input", { name: "status_text", type: "text", maxlength: "80", value: me.status_text || "", placeholder: "Ex. : en route pour le travail" })),
    el("button", { class: "btn btn-principal", type: "submit", text: "Enregistrer" }));

  zoneAppareils = el("ul", { class: "liste" }, el("li", { class: "discret", text: "Chargement…" }));

  racine.replaceChildren(
    el("div", { class: "page" },
      el("article", { class: "carte" },
        el("div", { class: "ligne" },
          el("div", { class: "avatar", text: initiale(me.display_name) }),
          el("div", {}, el("strong", { text: me.display_name }),
            el("span", { class: "discret", text: state.user.email + (me.role === "owner" ? " · propriétaire" : "") }))),
        form),
      el("article", { class: "carte" },
        el("h2", { text: "Appareils" }),
        el("p", { class: "discret", text:
          "2 appareils maximum par compte (4 au total). Un nouvel appareil doit être confirmé depuis un appareil déjà autorisé de votre compte." }),
        zoneAppareils),
      el("article", { class: "carte" },
        el("h2", { text: "Sécurité" }),
        el("ul", { class: "liste-securite" },
          el("li", { text: "Connexion : mot de passe, puis code à 6 chiffres reçu par e-mail." }),
          el("li", { text: "Nouvel appareil : confirmation depuis un appareil déjà autorisé." }),
          el("li", { text: "Les accès sont contrôlés par la base de données : une session non autorisée ne reçoit aucune donnée." })),
        el("div", { class: "note-securite", text:
          "Chiffrement de bout en bout : NON activé. Les messages sont protégés pendant le transport (HTTPS) et réservés aux deux comptes, " +
          "mais le service d'hébergement technique peut techniquement les lire." })),
      el("article", { class: "carte" },
        el("button", { class: "btn btn-secondaire", type: "button", text: "Se déconnecter", onclick: () => sb.auth.signOut({ scope: "local" }) }),
        el("p", { class: "discret", text: `OnlyUs v${VERSION}` }))));
}

async function enregistrer(e) {
  e.preventDefault();
  const f = e.target;
  const nom = f.display_name.value.trim();
  if (!nom) return toast("Le nom ne peut pas être vide.", "erreur");
  bloquer(f, true);
  const { error } = await sb.from("profiles")
    .update({ display_name: nom, status_text: f.status_text.value.trim() || null })
    .eq("id", state.user.id);
  bloquer(f, false);
  if (error) return toast(traduireErreur(error), "erreur");
  try { await chargerProfils(); } catch { /* ignore */ }
  rendre();
  chargerAppareils();
  toast("Profil mis à jour.", "succes");
}

async function chargerAppareils() {
  if (!zoneAppareils) return;
  try {
    const liste = await listerAppareils();
    zoneAppareils.replaceChildren(...liste.map(ligneAppareil));
  } catch (e) {
    zoneAppareils.replaceChildren(el("li", { class: "discret", text: traduireErreur(e) }));
  }
}

function ligneAppareil(a) {
  const moi = estCetAppareil(a.id);
  const entete = el("div", { class: "haut" }, el("strong", { text: a.label + (moi ? " (cet appareil)" : "") }),
    el("span", { class: `badge ${a.status}`, text: LIBELLES[a.status] || a.status }));

  if (a.status === "pending") {
    const champ = el("input", { class: "champ-code", name: "code", type: "text", inputmode: "numeric", pattern: "[0-9]{4}",
      maxlength: "4", required: true, autocomplete: "off", "aria-label": "Code à 4 chiffres affiché sur le nouvel appareil", placeholder: "0000" });
    const form = el("form", { class: "demande", onsubmit: (e) => { e.preventDefault(); valider(a, champ.value, form); } },
      el("span", { class: "discret", text: "Saisissez le code affiché sur le nouvel appareil pour l'autoriser." }),
      champ,
      el("div", { class: "actions" },
        el("button", { class: "btn btn-principal btn-petit", type: "submit", text: "Autoriser" }),
        el("button", { class: "btn btn-danger btn-petit", type: "button", text: "Refuser", onclick: () => retirer(a, true) })));
    return el("li", { class: "appareil" }, entete, form);
  }
  return el("li", { class: "appareil" }, entete,
    el("span", { class: "discret", text: `vu ${dateCourte(a.last_seen_at)}` }),
    el("div", { class: "actions" },
      el("button", { class: "btn btn-danger btn-petit", type: "button", text: "Révoquer", onclick: () => retirer(a, false) })));
}

const MSG_APPROB = {
  wrong_code: "Code incorrect.",
  locked: "Trop d'essais : la demande est annulée.",
  not_found: "Demande introuvable ou expirée.",
  not_pending: "Cette demande n'est plus en attente.",
  email_not_verified: "Le code e-mail du nouvel appareil n'est pas encore validé.",
};

async function valider(a, code, form) {
  bloquer(form, true);
  try {
    const r = await approuver(a.id, code.trim());
    if (r === "approved") toast("Appareil autorisé.", "succes");
    else toast(MSG_APPROB[r] || "Réponse inattendue.", "erreur");
  } catch (e) {
    toast(traduireErreur(e), "erreur");
  }
  chargerAppareils();
}

async function retirer(a, refus) {
  const moi = estCetAppareil(a.id);
  const question = refus ? "Refuser cette demande ?"
    : moi ? "Révoquer CET appareil ? Vous serez déconnecté·e." : "Révoquer cet appareil ?";
  if (!confirm(question)) return;
  try {
    const r = await revoquer(a.id);
    if (r === "last_device") return toast("Impossible : c'est le dernier appareil autorisé de ce compte.", "erreur");
    if (r === "revoked" && moi) return sb.auth.signOut({ scope: "local" });
    toast(r === "revoked" ? (refus ? "Demande refusée." : "Appareil révoqué.") : "Appareil introuvable.", r === "revoked" ? "succes" : "erreur");
  } catch (e) {
    toast(traduireErreur(e), "erreur");
  }
  chargerAppareils();
}
