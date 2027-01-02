// Stockage local persistant d'OnlyUs (V0.6), sans aucune interface.
// Supabase reste la SOURCE DE VÉRITÉ : cette base n'est qu'un cache (affichage immédiat, consultation hors connexion)
// et une file d'attente des messages pas encore envoyés.
// - Une base IndexedDB PAR COMPTE (« onlyus-local-<id> ») : les données de l'un ne se mélangent jamais à l'autre.
// - Jamais de mot de passe, de jeton ni de clé : seulement des messages, statuts, profils, réglages, photos de profil.
// - Effacement UNIQUEMENT via effacerCompte(), appelé pour une raison explicite (déconnexion volontaire, appareil
//   révoqué). Tout le reste (élagage de place) ne retire que des messages déjà confirmés par le serveur, jamais la
//   file d'attente.
// - Toute erreur est absorbée : sans IndexedDB (navigation privée, quota plein…), OnlyUs fonctionne comme avant.

const PREFIXE = "onlyus-local-";
export const CLE_REGLAGES = "onlyus.reglages.";          // réglages du compte (volume, contenu, lecture), copie sur l'appareil
const CLE_DERNIER = "onlyus.dernierCompte";               // compte à rouvrir tout de suite depuis l'appareil (sans attendre le réseau)
export const VERSION_BASE = 4;
const MAX_MESSAGES = 5000;          // cache des messages confirmés (les plus récents) ; le serveur garde tout
const MAX_MESSAGES_SERRE = 2000;    // si l'appareil manque de place
export const VALIDITE_HORS_LIGNE_MS = 30 * 24 * 3600 * 1000;   // ouverture hors connexion : 30 jours après la dernière vérification

// Migrations de la base locale : une entrée par version, appliquées dans l'ordre, sans jamais rien supprimer
// sans recopie. Pour une version suivante : ajouter N: (db, tx) => { ... } et passer VERSION_BASE à N.
const MIGRATIONS = {
  1: (db) => {
    const m = db.createObjectStore("messages", { keyPath: "id" });   // messages confirmés par le serveur
    m.createIndex("par_date", "created_at");
    db.createObjectStore("attente", { keyPath: "id" });              // messages écrits ici, pas encore confirmés
    db.createObjectStore("meta", { keyPath: "cle" });                // synchro, profils, réglages, autorisation
    db.createObjectStore("fichiers", { keyPath: "chemin" });         // photos de profil reçues (Blob)
  },
  // actions sur les messages. Ajouts seulement : les 4 magasins de la version 1 ne sont pas touchés.
  2: (db) => {
    db.createObjectStore("epingles", { keyPath: "message_id" });     // copie locale des épingles communes (état serveur)
    db.createObjectStore("masques", { keyPath: "message_id" });      // « supprimé pour moi » : LOCAL uniquement, jamais envoyé au serveur
    db.createObjectStore("actions", { keyPath: "cle" });             // actions faites sans réseau : épingler, masquer, supprimer pour tous
  },
  // photos de la discussion (copie sur l'appareil, comme dans WhatsApp). Ajout seulement.
  3: (db) => {
    db.createObjectStore("photos", { keyPath: "chemin" });           // Blob JPEG reçu ou envoyé ; le serveur reste la référence
  },
  // fichiers de la discussion gardés sur l'appareil (le serveur ne les garde que 7 jours). Ajout seulement.
  4: (db) => {
    db.createObjectStore("documents", { keyPath: "id" });
  },
};

let base = null;
let compte = null;
let ouverture = null;

const promesse = (r) => new Promise((ok, ko) => { r.onsuccess = () => ok(r.result); r.onerror = () => ko(r.error); });
const finie = (tx) => new Promise((ok, ko) => { tx.oncomplete = () => ok(); tx.onerror = () => ko(tx.error); tx.onabort = () => ko(tx.error); });
const disponible = () => typeof indexedDB !== "undefined";

export const compteOuvert = () => (base ? compte : null);

// Ouvre (et migre si besoin) la base du compte. Retourne false si le stockage local est indisponible.
export function ouvrir(idCompte) {
  versionMessages++;
  if (!idCompte || !disponible()) return Promise.resolve(false);
  if (compte === idCompte && (base || ouverture)) return ouverture || Promise.resolve(true);
  fermer();
  compte = idCompte;
  ouverture = new Promise((ok) => {
    const tenter = (version) => {
      let r;
      try { r = version ? indexedDB.open(PREFIXE + idCompte, version) : indexedDB.open(PREFIXE + idCompte); } catch { return ok(false); }
      r.onupgradeneeded = (e) => {
        for (let v = e.oldVersion + 1; v <= VERSION_BASE; v++) MIGRATIONS[v](r.result, r.transaction);
      };
      r.onsuccess = () => {
        if (compte !== idCompte) { r.result.close(); return ok(false); }   // compte changé entre-temps
        base = r.result;
        base.onversionchange = () => { base.close(); base = null; };   // une version plus récente (autre onglet) prend la main
        ok(true);
      };
      r.onerror = (e) => {
        // Retour arrière du site : la base est déjà dans une version plus récente que ce code. Les migrations ne font
        // qu'AJOUTER, donc on la rouvre telle quelle (sans la rétrograder, sans rien effacer) plutôt que de perdre le cache.
        if (r.error && r.error.name === "VersionError" && version) { e.preventDefault(); return tenter(0); }
        ok(false);
      };
      r.onblocked = () => ok(false);
    };
    tenter(VERSION_BASE);
  }).finally(() => { ouverture = null; });
  return ouverture;
}

export function fermer() {
  versionMessages++;
  if (base) base.close();
  base = null; compte = null;
}

// Exécute une opération ; en cas de quota dépassé : élague le cache puis réessaie une fois.
async function operation(magasins, mode, fn, essai = 0) {
  if (ouverture) await ouverture;
  if (!base) return null;
  try {
    const tx = base.transaction(magasins, mode);
    if (mode === "readwrite" && magasins.includes("messages")) versionMessages++;
    const res = await fn(tx);
    await finie(tx);
    return res;
  } catch (e) {
    if (essai === 0 && e && e.name === "QuotaExceededError") {
      await elaguer(MAX_MESSAGES_SERRE);
      return operation(magasins, mode, fn, 1);
    }
    return null;
  }
}

// ---------- Messages confirmés ----------
export let versionMessages = 0;   // augmente à chaque écriture : les listes gardées en mémoire se relisent
// reply_to (réponse) et supprime (supprimé pour tout le monde : le texte n'est JAMAIS conservé sur l'appareil).
const propre = (m) => ({ id: m.id, sender_id: m.sender_id, body: m.supprime ? "" : m.body, created_at: m.created_at,
  lu: Boolean(m.lu), distribue: Boolean(m.distribue), reply_to: m.reply_to || null, supprime: Boolean(m.supprime),
  // photo jointe (chemin + dimensions) ; jamais conservée pour un message supprimé pour tout le monde
  media_path: !m.supprime && m.media ? m.media.path : null, media_w: !m.supprime && m.media ? m.media.w || null : null, media_h: !m.supprime && m.media ? m.media.h || null : null });

// Écrit des messages confirmés. Les statuts ne font que progresser (jamais « Lu » -> « non lu ») ;
// le texte et la date viennent toujours du serveur (dernière version reçue).
export function enregistrerMessages(liste) {
  if (!liste.length) return Promise.resolve(null);
  // Sans « await » dans la transaction (certaines versions de Safari la fermeraient trop tôt) : rappels seulement.
  return operation(["messages", "attente"], "readwrite", (tx) => {
    const st = tx.objectStore("messages");
    for (const m of liste) {
      const n = propre(m);
      const r = st.get(m.id);
      r.onsuccess = () => {
        const prec = r.result;
        if (prec) {
          n.lu = n.lu || prec.lu; n.distribue = n.distribue || prec.distribue;
          if (prec.supprime) { n.supprime = true; n.body = ""; }   // un ancien message reçu ne ressuscite jamais un message supprimé
        }
        st.put(n);
      };
      tx.objectStore("attente").delete(m.id);   // confirmé : plus en attente
    }
  });
}

// Messages les plus récents (ou plus anciens que `avant`), du plus ancien au plus récent.
export function lireMessages({ avant = null, limite = 200 } = {}) {
  return operation(["messages"], "readonly", (tx) => new Promise((ok) => {
    const res = [];
    const plage = avant ? IDBKeyRange.upperBound(avant, true) : null;
    const r = tx.objectStore("messages").index("par_date").openCursor(plage, "prev");
    r.onsuccess = () => {
      const c = r.result;
      if (!c || res.length >= limite) return ok(res.reverse());
      res.push(c.value); c.continue();
    };
    r.onerror = () => ok(res.reverse());
  })).then((r) => r || []);
}

export function compterMessages() {
  return operation(["messages"], "readonly", (tx) => promesse(tx.objectStore("messages").count())).then((n) => n || 0);
}

// Libère de la place : retire les messages confirmés les plus anciens au-delà de `garder`.
// Ils restent sur Supabase (rechargés si on remonte la discussion). La file d'attente n'est JAMAIS touchée.
export function elaguer(garder = MAX_MESSAGES) {
  if (!base) return Promise.resolve(0);
  return new Promise((ok) => {
    try {
      const tx = base.transaction(["messages"], "readwrite");
      versionMessages++;
      const st = tx.objectStore("messages");
      let retires = 0;
      const rc = st.count();
      rc.onsuccess = () => {
        let trop = rc.result - garder;
        if (trop <= 0) return;
        const r = st.index("par_date").openCursor();
        r.onsuccess = () => { const c = r.result; if (!c || trop <= 0) return; c.delete(); trop--; retires++; c.continue(); };
      };
      tx.oncomplete = () => ok(retires);
      tx.onerror = tx.onabort = () => ok(0);
    } catch { ok(0); }
  });
}

// ---------- Messages en attente d'envoi ----------
export const mettreEnAttente = (m) => operation(["attente"], "readwrite", (tx) => {
  tx.objectStore("attente").put({ id: m.id, sender_id: m.sender_id, body: m.body, created_at: m.created_at, bloque: Boolean(m.bloque), reply_to: m.reply_to || null,
    ...(m.media ? { media: m.media, fichier: m.fichier || null } : {}) });
});
export const retirerAttente = (id) => operation(["attente"], "readwrite", (tx) => { tx.objectStore("attente").delete(id); });
export const lireAttente = () => operation(["attente"], "readonly", (tx) => promesse(tx.objectStore("attente").getAll())).then((r) => r || []);

// ---------- V0.9 : messages par identifiant, épingles, messages masqués, actions en attente ----------
export const lireMessagesParId = (ids) => operation(["messages"], "readonly", (tx) => Promise.all(
  ids.map((id) => promesse(tx.objectStore("messages").get(id))))).then((r) => (r || []).filter(Boolean));

// Marque des messages « supprimés pour tout le monde » : on garde la ligne (réponses, accusés) mais JAMAIS le texte.
export const marquerSupprimes = (ids) => ids.length ? operation(["messages"], "readwrite", (tx) => {
  const st = tx.objectStore("messages");
  for (const id of ids) {
    const r = st.get(id);
    r.onsuccess = () => { if (r.result) st.put({ ...r.result, body: "", supprime: true, media_path: null, media_w: null, media_h: null }); };
  }
}) : Promise.resolve(null);

// Épingles : copie de l'état serveur (remplacée en entier à chaque synchronisation complète).
export const lireEpingles = () => operation(["epingles"], "readonly", (tx) => promesse(tx.objectStore("epingles").getAll())).then((r) => r || []);
export const ecrireEpingles = (liste, remplacer = false) => operation(["epingles"], "readwrite", (tx) => {
  const st = tx.objectStore("epingles");
  if (remplacer) st.clear();
  for (const e of liste) st.put({ message_id: e.message_id, pinned: Boolean(e.pinned), changed_at: e.changed_at });
});

// Messages masqués « pour moi » : l'ajout est local et immédiat ; la liste ne fait que grandir (aucun « démasquer »).
export const lireMasques = () => operation(["masques"], "readonly", (tx) => promesse(tx.objectStore("masques").getAll())).then((r) => r || []);
export const ajouterMasques = (ids) => ids.length ? operation(["masques"], "readwrite", (tx) => {
  const st = tx.objectStore("masques");
  for (const id of ids) {
    const r = st.get(id);
    r.onsuccess = () => { if (!r.result) st.put({ message_id: id, ajoute: new Date().toISOString() }); };
  }
}) : Promise.resolve(null);

// Actions en attente : une seule par (type, message) -> un nouvel essai ne crée jamais de doublon.
export const lireActions = () => operation(["actions"], "readonly", (tx) => promesse(tx.objectStore("actions").getAll())).then((r) => r || []);
export const ecrireAction = (a) => operation(["actions"], "readwrite", (tx) => { tx.objectStore("actions").put(a); });
export const retirerAction = (cle) => operation(["actions"], "readwrite", (tx) => { tx.objectStore("actions").delete(cle); });

// ---------- Métadonnées (synchro, profils, réglages, autorisation) ----------
export const lireMeta = (cle) => operation(["meta"], "readonly", (tx) => promesse(tx.objectStore("meta").get(cle)))
  .then((r) => (r ? r.valeur : null));
export const ecrireMeta = (cle, valeur) => operation(["meta"], "readwrite", (tx) => { tx.objectStore("meta").put({ cle, valeur }); });

// ---------- Fichiers reçus (photos de profil) ----------
export const lireFichier = (chemin) => operation(["fichiers"], "readonly", (tx) => promesse(tx.objectStore("fichiers").get(chemin)))
  .then((r) => (r && r.blob instanceof Blob ? r.blob : null));
export const enregistrerFichier = (chemin, blob) => operation(["fichiers"], "readwrite", (tx) => {
  tx.objectStore("fichiers").put({ chemin, blob, enregistre_le: new Date().toISOString() });
});
// Retire les photos qui ne sont plus utilisées (photo remplacée ou retirée sur le serveur).
export const garderFichiers = (chemins) => operation(["fichiers"], "readwrite", (tx) => {
  const st = tx.objectStore("fichiers");
  const utiles = new Set(chemins.filter(Boolean));
  const r = st.getAllKeys();
  r.onsuccess = () => { for (const c of r.result) if (!utiles.has(c)) st.delete(c); };
});

// ---------- V0.11 : photos de la discussion ----------
export const lirePhoto = (chemin) => operation(["photos"], "readonly", (tx) => promesse(tx.objectStore("photos").get(chemin)))
  .then((r) => (r && r.blob instanceof Blob ? r.blob : null));
export const enregistrerPhoto = (chemin, blob) => operation(["photos"], "readwrite", (tx) => {
  tx.objectStore("photos").put({ chemin, blob, enregistre_le: new Date().toISOString() });
});
export const retirerPhoto = (chemin) => operation(["photos"], "readwrite", (tx) => { tx.objectStore("photos").delete(chemin); });
// Appareil presque plein : les photos locales sont retirées (elles se retéléchargent depuis le serveur à l'affichage).
export const viderPhotos = () => operation(["photos"], "readwrite", (tx) => { tx.objectStore("photos").clear(); });

// ---------- Fichiers de la discussion (jamais retirés par l'élagage de place) ----------
export const lireDocuments = () => operation(["documents"], "readonly", (tx) => promesse(tx.objectStore("documents").getAll())).then((r) => r || []);
export const lireDocument = (id) => operation(["documents"], "readonly", (tx) => promesse(tx.objectStore("documents").get(id)));
export const enregistrerDocument = (t, blob) => operation(["documents"], "readwrite", (tx) => {
  tx.objectStore("documents").put({ id: t.id, nom: t.nom, mime: t.mime, taille: t.taille, sender_id: t.sender_id, created_at: t.created_at, blob });
  return true;
});
export const retirerDocument = (id) => operation(["documents"], "readwrite", (tx) => { tx.objectStore("documents").delete(id); });

// ---------- V0.7 : dernier compte ouvert sur cet appareil (identifiant + e-mail, jamais de mot de passe ni de jeton) ----------
export function retenirCompte(user) {
  try { localStorage.setItem(CLE_DERNIER, JSON.stringify({ id: user.id, email: user.email || "" })); } catch { /* ignoré */ }
}
export function dernierCompte() {
  try {
    const v = JSON.parse(localStorage.getItem(CLE_DERNIER));
    return v && typeof v.id === "string" && v.id ? { id: v.id, email: typeof v.email === "string" ? v.email : "" } : null;
  } catch { return null; }
}
export function oublierCompte() { try { localStorage.removeItem(CLE_DERNIER); } catch { /* ignoré */ } }

// ---------- Effacement complet d'un compte (raison obligatoire) ----------
// Raisons admises : « déconnexion volontaire », « appareil révoqué ». Jamais automatique ni silencieux sur un échec.
export function effacerCompte(idCompte, raison) {
  if (!idCompte || !raison || !disponible()) return Promise.resolve(false);
  if (compte === idCompte) fermer();
  oublierCompte();
  try { localStorage.removeItem(CLE_REGLAGES + idCompte); localStorage.removeItem("onlyus.notif.volume." + idCompte); } catch { /* ignoré */ }
  return new Promise((ok) => {
    // Jamais bloquant : si un autre onglet garde la base ouverte, l'effacement se termine dès qu'il la ferme.
    setTimeout(() => ok(false), 3000);
    try {
      indexedDB.deleteDatabase(`onlyus-stickers-${idCompte}`);   // bibliothèque de stickers
      indexedDB.deleteDatabase(`onlyus-ajouts-${idCompte}`);   // ajouts de Souvenirs et Musique
      const r = indexedDB.deleteDatabase(PREFIXE + idCompte);
      r.onsuccess = () => ok(true);
      r.onerror = () => ok(false);
    } catch { ok(false); }
  });
}

// ---------- Place disponible ----------
// Stockage « persistant » : le navigateur s'engage à ne pas effacer les données d'OnlyUs pour faire de la place.
// Demandé seulement pour l'application installée (Chrome l'accorde sans fenêtre ; Firefox afficherait une question).
let persistanceDemandee = false;
export async function demanderPersistance() {
  try {
    if (persistanceDemandee || !navigator.storage || !navigator.storage.persist) return null;
    persistanceDemandee = true;
    if (await navigator.storage.persisted()) return true;
    const installee = matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
    return installee ? await navigator.storage.persist() : false;
  } catch { return null; }
}

// Si l'appareil est presque plein (> 80 % du quota accordé), réduit le cache des messages.
export async function surveillerPlace() {
  try {
    if (!navigator.storage || !navigator.storage.estimate) return null;
    const { usage = 0, quota = 0 } = await navigator.storage.estimate();
    if (quota && usage / quota > 0.8) await elaguer(MAX_MESSAGES_SERRE);   // les fichiers ne sont plus retirés : le serveur ne les garde pas
    else await elaguer(MAX_MESSAGES);
    return { usage, quota };
  } catch { return null; }
}
