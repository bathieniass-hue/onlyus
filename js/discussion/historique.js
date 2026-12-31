// Tous les messages visibles, du plus récent au plus ancien. La base du téléphone n'est relue que si elle a changé.
import * as local from "../outils/local-db.js";
import { msgs, masques } from "./chat-partage.js";
import { CONVERSATION, naviguer } from "../outils/navigation.js";
import { allerAuMessage } from "./chat-actions.js";

// Ouvre la discussion sur ce message.
export function versMessage(id) {
  addEventListener("hashchange", () => setTimeout(() => allerAuMessage(id)), { once: true });
  naviguer(CONVERSATION);
}

let memoire = null, version = -1;
export async function lireHistorique() {
  if (!memoire || version !== local.versionMessages) {
    version = local.versionMessages;
    memoire = local.lireMessages({ limite: 100000 }).catch(() => { memoire = null; return []; });
  }
  const tous = new Map((await memoire).map((m) => [m.id, m]));
  for (const m of msgs.values()) tous.set(m.id, m);
  return [...tous.values()]
    .filter((m) => !m.supprime && !masques.has(m.id) && (!m.statut || m.statut === "ok"))
    .sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
}
