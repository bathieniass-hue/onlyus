// V0.19.67 : « votre moitié écrit ». Signaux temps réel éphémères : rien n'est enregistré, aucun texte n'est envoyé.
// Canal privé (supabase/ecrit.sql). S'il est refusé ou hors ligne, la bulle reste simplement absente.
import { sb } from "./supabase.js";
import { creerBulle } from "./bulle-ecrit.js";

const RENVOI = 2000, EXPIRE = 4500;   // ms
let uid = null, canal = null, pret = false, dernier = 0, minuteur, pause, bulle = null, fil = null;

function montrer(oui) {
  clearTimeout(minuteur);
  if (!bulle) return;
  const enBas = fil.scrollHeight - fil.scrollTop - fil.clientHeight < 80;
  bulle.hidden = !oui;
  if (!oui) return;
  if (enBas) fil.scrollTop = fil.scrollHeight;   // on ne déplace pas quelqu'un qui relit plus haut
  minuteur = setTimeout(montrer, EXPIRE, false);
}

function annoncer(ecrit) {
  clearTimeout(pause);
  if (!pret) return;
  if (ecrit) {
    pause = setTimeout(annoncer, 3000, false);   // arrêt de la frappe
    if (Date.now() - dernier < RENVOI) return;
    dernier = Date.now();
  } else {
    if (!dernier) return;
    dernier = 0;
  }
  canal.send({ type: "broadcast", event: "ecrit", payload: { de: uid, ecrit } });
}

export function brancher({ zone, saisie, formulaire }) {
  fil = zone;
  bulle = creerBulle();
  fil.append(bulle);
  saisie.addEventListener("input", () => annoncer(saisie.value.trim() !== ""));
  saisie.addEventListener("blur", () => annoncer(false));
  formulaire.addEventListener("submit", () => annoncer(false));
}

export async function demarrer(id) {
  arreter();
  uid = id;
  try { await sb.realtime.setAuth(); } catch { /* hors ligne */ }
  if (uid !== id) return;
  canal = sb.channel("onlyus-ecrit", { config: { private: true } })
    .on("broadcast", { event: "ecrit" }, ({ payload }) => { if (payload.de !== uid) montrer(payload.ecrit === true); })
    .subscribe((etat) => { pret = etat === "SUBSCRIBED"; if (!pret) montrer(false); });
}

export function arreter() {
  clearTimeout(pause);
  montrer(false);
  uid = null; pret = false; dernier = 0;
  if (canal) sb.removeChannel(canal);
  canal = null;
}
