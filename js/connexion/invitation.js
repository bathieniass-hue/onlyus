// Entrée sans mot de passe : code d'invitation à usage unique, puis validation par le propriétaire.
import { sb } from "../outils/supabase.js";
import { $, el, toast } from "../outils/ui.js";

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

// Écran de connexion : « J'ai une invitation » (la connexion classique reste en place)
const formulaire = $("#form-connexion");
if (formulaire) {
  const champ = el("input", { type: "text", inputmode: "numeric", maxlength: "4", placeholder: "0000", autocomplete: "off", "aria-label": "Code d'invitation" });
  const ok = el("button", { type: "button", class: "btn btn-principal", text: "Demander l'accès", onclick: () => entrerAvecCode(champ, ok) });
  const zone = el("div", { class: "formulaire", hidden: true }, champ, ok);
  champ.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); ok.click(); } });
  formulaire.append(el("button", { type: "button", class: "lien", text: "J'ai une invitation", onclick: () => { zone.hidden = !zone.hidden; } }), zone);
}

// Côté propriétaire : bouton dans le Profil, et carte de validation quand une demande arrive
let proprietaire = false, carte = null, compte = null;

// Rythme des vérifications : 6 s pendant les 10 min qui suivent la création d'un code, puis 60 s tant qu'il
// est valable (24 h), sinon 5 min. Le retour dans l'application vérifie toujours tout de suite.
const OUVERTE = "onlyus-invitation-ouverte";
const creeLe = () => { try { return Number(localStorage.getItem(OUVERTE)) || 0; } catch { return 0; } };
let dernier = 0;
function delai() {
  const age = Date.now() - creeLe();
  return age < 600000 ? 6000 : age < 86400000 ? 60000 : 300000;
}
const inviter = el("button", { type: "button", class: "btn btn-secondaire invitation-creer", text: "Créer un code d'invitation", onclick: async () => {
  const { data, error } = await sb.rpc("creer_invitation");
  if (error) return toast("Impossible de créer le code.", "erreur");
  localStorage.setItem(OUVERTE, String(Date.now()));
  montrer("Code d'invitation (24 h, une seule fois)", data, [["Fermer", () => {}]]);
} });

function montrer(titre, code, actions) {
  carte?.remove();
  carte = el("div", { class: "invitation-carte", role: "dialog", "aria-label": titre }, el("p", { text: titre }), el("strong", { text: code }),
    ...actions.map(([texte, faire]) => el("button", { type: "button", class: "btn btn-secondaire", text: texte, onclick: async () => { carte.remove(); carte = null; await faire(); } })));
  document.body.append(carte);
}

// Le bouton n'apparaît que sur la page principale du Profil, pas dans ses sous-pages
function placer() {
  const version = $("#vue-profil .page.pr .version");
  if (proprietaire && version && !inviter.isConnected) version.before(inviter);
}
const vueProfil = $("#vue-profil");
if (vueProfil) new MutationObserver(placer).observe(vueProfil, { childList: true });

async function veiller(tout_de_suite = false) {
  if (document.visibilityState !== "visible" || document.body.dataset.ecran === "appareil") return;
  const { data: s } = await sb.auth.getSession();
  if (!s.session) { proprietaire = false; compte = null; inviter.remove(); return; }
  if (compte !== s.session.user.id) {   // rôle demandé une seule fois par compte
    const { data } = await sb.from("profiles").select("role").eq("id", s.session.user.id).maybeSingle();
    proprietaire = data?.role === "owner";
    if (data) compte = s.session.user.id;
  }
  if (!proprietaire) return;
  placer();
  if (carte || (!tout_de_suite && Date.now() - dernier < delai())) return;
  dernier = Date.now();
  const { data: d } = await sb.rpc("invitation_demande");
  if (!d) return;
  const repondre = async (accepter) => {
    const { error } = await sb.rpc("invitation_repondre", { p_device_id: d.device_id, p_accepter: accepter });
    if (!error) localStorage.removeItem(OUVERTE);
    toast(error ? "La réponse n'a pas été enregistrée." : accepter ? "Accès validé." : "Accès refusé.", error ? "erreur" : "succes");
  };
  montrer(`Demande d'accès (${d.label}). Vérifiez qu'elle lit ce code :`, d.code, [["Valider", () => repondre(true)], ["Refuser", () => repondre(false)]]);
}
setInterval(() => { veiller().catch(() => {}); }, 6000);   // simple horloge : le serveur n'est appelé que selon delai()
document.addEventListener("visibilitychange", () => { veiller(true).catch(() => {}); });
