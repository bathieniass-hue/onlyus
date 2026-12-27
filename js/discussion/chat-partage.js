// Discussion : état en mémoire et petites fonctions communes.


const choisis = new Set();   // ids des messages sélectionnés (mémoire seulement)
const imgs = new Map();   // id du message -> <img> déjà chargée (la liste est reconstruite souvent : la photo ne clignote pas)
const msgs = new Map(); // id -> { id, sender_id, body, created_at, statut: 'envoi'|'ok'|'echec', lu: boolean, distribue: boolean }

const ecouteurs = { change: new Set(), entrant: new Set() };
let ui = {};

let connecte = false;      // temps réel réellement abonné (V0.4.1 : condition de la présence côté serveur)
const ecouteursConnexion = new Set();

// cache local persistant (voir local-db.js). Supabase reste la référence ; le cache n'est qu'une copie.
const aSauver = new Set();
// actions sur les messages
const masques = new Set();        // « supprimé pour moi » : ids masqués sur CE téléphone uniquement (IndexedDB). Jamais envoyé ni relu depuis le serveur.
const epingles = new Map();       // id -> { pinned, changed_at } : épingles COMMUNES, dernier état confirmé par le serveur
const actions = new Map();        // cle -> action en attente de confirmation du serveur (une seule par type et message : jamais de doublon)
const parentsExt = new Map();     // id -> message d'origine d'une réponse, quand il est plus ancien que ce qui est affiché
const parentsEssayes = new Set();

const MAX_ESSAIS_ACTION = 6;       // erreurs serveur répétées (hors réseau) avant d'abandonner proprement

const envoisEnVol = new Set();

const PAGES_RATTRAPAGE = 25;   // au plus 25 x 200 messages rattrapés d'un coup après une longue absence

export const onChange = (fn) => ecouteurs.change.add(fn);
export const onIncoming = (fn) => ecouteurs.entrant.add(fn);
export const tempsReelConnecte = () => connecte;
export const onConnexion = (fn) => ecouteursConnexion.add(fn);
function majConnexion(etat) { if (etat === connecte) return; connecte = etat; ecouteursConnexion.forEach((f) => f(etat)); }
const notifier = () => ecouteurs.change.forEach((f) => f());

const ms = (m) => Date.parse(m.created_at);
const rangs = new Map(); // id -> heure d'écriture : la place d'un message envoyé d'ici ne bouge plus à la confirmation
const rang = (m) => rangs.get(m.id) ?? ms(m);

const triees = () => {
  for (const m of msgs.values()) if (m.statut !== "ok" && !rangs.has(m.id)) rangs.set(m.id, ms(m));
  return [...msgs.values()].sort((a, b) => rang(a) - rang(b) || (a.id < b.id ? -1 : 1));
};
export function dernierMessage() {
  const l = triees().filter((m) => !masques.has(m.id));   // un message supprimé pour tous reste visible (« Message supprimé »)
  return l.length ? l[l.length - 1] : null;
}

// Variables réécrites par plusieurs fichiers de la discussion.
export const partage = {
  avalerClic: false,   // le « clic » qui suit un appui long ne doit pas désélectionner
  reglageActif: true,   // MES confirmations de lecture (la base applique le réglage ; ici : affichage seulement)
  dernierMarque: null,   // dernier message de l'autre déjà signalé comme vu
  marquageEnCours: false,
  marquageRelance: false,
  minuteurLectures: null,
  dernierDistribue: null,   // dernier message de l'autre déjà signalé comme arrivé sur cet appareil
  distribEnCours: false,
  distribRelance: false,
  canal: null,
  demarre: false,
  plusAnciens: false,
  initDone: false,
  reponseA: null,   // id du message auquel on est en train de répondre
  actionsEnCours: false,
  actionsRelance: false,
  derniereOuverture: 0,   // évite qu'un appui long soit pris pour un toucher
  minuteurSauvegarde: null,
  ecouteReseau: false,
  etatsEnCours: false,
};

export { msgs, actions, aSauver, masques, epingles, notifier, ecouteurs, ui, ms, parentsExt, imgs, choisis, triees, PAGES_RATTRAPAGE, connecte, majConnexion, envoisEnVol, parentsEssayes, MAX_ESSAIS_ACTION };
