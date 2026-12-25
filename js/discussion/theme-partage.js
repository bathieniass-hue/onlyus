// thème de discussion partagé (facultatif). La dernière modification l'emporte.
// Hors ligne, la modification reste sur l'appareil et part au retour de la connexion (voir supabase/theme_partage.sql).
import { sb } from "../outils/supabase.js";
import { el, toast } from "../outils/ui.js";
import * as local from "../outils/local-db.js";
import { lire, ecrire, appliquer } from "./theme-discussion.js";
import { appliquerFond } from "./fond-discussion.js";

const TABLE = "theme_partage", SEAU = "theme-discussion";
let uid = null, canal = null, minuteur, file = Promise.resolve(), disponible = true;

const cle = () => `onlyus.theme.partage.${uid}`;
const meta = () => { try { return JSON.parse(localStorage.getItem(cle())) || {}; } catch { return {}; } };
const noter = (x) => { if (uid) try { localStorage.setItem(cle(), JSON.stringify({ ...meta(), ...x })); } catch { /* stockage interdit */ } };
const signaler = () => window.dispatchEvent(new Event("onlyus:partage"));
const planifier = () => { clearTimeout(minuteur); minuteur = setTimeout(synchroniser, 600); };

export function synchroniser() {
  file = file.then(async () => {
    if (!uid || !navigator.onLine) return;
    if (meta().attente) await envoyer(meta());
    await recevoir();
  }).catch(() => { /* réseau absent : on réessaiera */ });
  return file;
}

async function envoyer(m) {
  const compte = uid, v = lire();
  const avant = await sb.from(TABLE).select("*").eq("id", true).maybeSingle();
  if (avant.error) return verifier(avant.error);
  const ligne = { taille: v.taille, police: v.police, modifie_le: new Date(m.attente).toISOString(), modifie_par: compte };
  if (m.bascule) ligne.actif = m.actif;
  // Colonnes ajoutées par supabase/theme_espacement.sql : envoyées seulement si le serveur les a.
  if (avant.data && "interligne" in avant.data) Object.assign(ligne, { interligne: v.interligne, emoji: v.emoji });
  if (m.actif && m.fond) {
    const blob = await local.lireMeta("fond-discussion");
    ligne.fond_noir = (await local.lireMeta("fond-noir")) || 0;
    ligne.fond_path = blob ? `fond/${m.attente}` : null;
    if (blob) {
      const { error } = await sb.storage.from(SEAU).upload(ligne.fond_path, blob, { contentType: blob.type || "image/jpeg" });
      if (error && !/exist|duplicate/i.test(error.message)) throw error;
    }
  }
  let q = sb.from(TABLE).update(ligne).eq("id", true).lt("modifie_le", ligne.modifie_le);
  if (!m.bascule) q = q.eq("actif", true);   // un simple réglage ne réactive jamais un partage coupé
  const { data, error } = await q.select("id");
  if (error) return verifier(error);
  if (uid !== compte) return;
  const ancien = avant.data && avant.data.fond_path;
  if (data.length && "fond_path" in ligne) {
    noter({ chemin: ligne.fond_path });
    if (ancien && ancien !== ligne.fond_path) await sb.storage.from(SEAU).remove([ancien]);
  } else if (!data.length) {   // plus récent sur le serveur : on le reprend
    if (ligne.fond_path) await sb.storage.from(SEAU).remove([ligne.fond_path]);
    noter({ chemin: undefined });
  }
  noter({ vu: null });
  if (meta().attente === m.attente) noter({ attente: 0, bascule: false, fond: false });
}

function verifier(error) {
  if (/PGRST205|42P01/.test(error.code || "")) { disponible = false; signaler(); return; }   // SQL pas encore appliqué
  throw error;
}

async function recevoir() {
  const compte = uid;
  const { data, error } = await sb.from(TABLE).select("*").eq("id", true).maybeSingle();
  if (error) return verifier(error);
  disponible = true;
  const m = meta();
  if (!data || uid !== compte || m.attente || m.vu === data.modifie_le) return;
  if (data.actif) {
    if (m.chemin !== data.fond_path) {
      let blob = null;
      if (data.fond_path) {
        const r = await sb.storage.from(SEAU).download(data.fond_path);
        if (r.error) throw r.error;
        blob = r.data;
      }
      if (uid !== compte || meta().attente) return;
      await local.ecrireMeta("fond-discussion", blob);
      await local.ecrireMeta("fond-choix", blob ? "partage" : null);
    }
    await local.ecrireMeta("fond-noir", Number(data.fond_noir) || 0);
    ecrire({ ...lire(), taille: data.taille, police: data.police, ...("interligne" in data ? { interligne: data.interligne, emoji: data.emoji } : {}) }, true);
    appliquer();
    await appliquerFond();
    noter({ chemin: data.fond_path });
  }
  noter({ actif: data.actif, vu: data.modifie_le });
  signaler();
}

window.addEventListener("onlyus:theme", (e) => {
  if (!uid || !meta().actif) return;
  noter({ attente: Date.now(), fond: meta().fond || Boolean(e.detail && e.detail.fond) });
  planifier();
});
window.addEventListener("online", synchroniser);
document.addEventListener("visibilitychange", () => { if (!document.hidden) synchroniser(); });

export function demarrer(id) {
  arreter();
  uid = id;
  canal = sb.channel("theme-partage").on("postgres_changes", { event: "UPDATE", schema: "public", table: TABLE }, synchroniser).subscribe();
  synchroniser();
}
export function arreter() {
  clearTimeout(minuteur);
  uid = null;
  if (canal) sb.removeChannel(canal);
  canal = null;
}

export function basculer(actif) {
  noter({ actif, attente: Date.now(), bascule: true, fond: actif });
  planifier();
}

/** Interrupteur affiché dans Profil > Thème de discussion. */
export function creerPartage() {
  const champ = el("input", { type: "checkbox", role: "switch", class: "interrupteur", "aria-label": "Même thème que ma moitié" });
  const aide = el("small", {});
  const maj = () => {
    champ.checked = Boolean(meta().actif);
    champ.disabled = !disponible;
    aide.textContent = !disponible ? "Pas encore disponible"
      : champ.checked ? "Activé pour vous deux" : "Désactivé";
  };
  champ.onchange = () => {
    basculer(champ.checked);
    maj();
    if (!navigator.onLine) toast("Envoyé à votre moitié au retour de la connexion", "info");
  };
  const bloc = el("label", { class: "entree partage-theme" }, el("span", {}, el("strong", { text: "Même thème que ma moitié" }), aide), champ);
  const suivre = () => { if (bloc.isConnected) maj(); else window.removeEventListener("onlyus:partage", suivre); };
  window.addEventListener("onlyus:partage", suivre);
  maj();
  return bloc;
}
