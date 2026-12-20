// OnlyUs V0.8 : confirmation de distribution « Push réellement reçu » (file d'attente locale + envoi).
// Fichier CLASSIQUE partagé : chargé par le service worker (importScripts) ET par la page (import "./delivery-queue.js").
// Il publie un seul objet global : self.OnlyUsLivraison.
//
// Règles :
// - Une confirmation est D'ABORD écrite sur l'appareil (IndexedDB), PUIS envoyée. Jamais l'inverse.
// - Une seule ligne par message (clé = identifiant du message) : pas de confirmation en double.
// - L'envoi n'utilise JAMAIS le jeton de connexion : seulement un jeton technique, limité à « confirmer une
//   distribution », propre à cet appareil, renouvelable et révoqué côté serveur (voir supabase/09_push_delivery_confirm.sql).
// - Toute erreur est absorbée : ce code ne doit jamais empêcher l'affichage d'une notification.
(function (g) {
  "use strict";
  const BASE = "onlyus-livraison";
  const CONFIG = "config", ATTENTE = "attente";
  const MAX_ATTENTE = 200;                       // au-delà : les plus anciennes sont retirées (l'ouverture de l'app les couvre)
  const VALIDITE_MS = 7 * 24 * 3600 * 1000;      // une confirmation non transmise après 7 jours est abandonnée
  const DELAI_MS = 8000;                         // délai maximal d'un envoi (un Push a peu de temps pour s'exécuter)
  const LOT = 20;                                // confirmations envoyées par passage
  const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

  let basePromise = null;
  function ouvrir() {
    if (basePromise) return basePromise;
    basePromise = new Promise((ok) => {
      if (typeof indexedDB === "undefined") return ok(null);
      let r;
      try { r = indexedDB.open(BASE, 1); } catch { return ok(null); }
      r.onupgradeneeded = () => {
        r.result.createObjectStore(CONFIG, { keyPath: "cle" });
        r.result.createObjectStore(ATTENTE, { keyPath: "id" });
      };
      r.onsuccess = () => {
        const db = r.result;
        db.onversionchange = () => { db.close(); basePromise = null; };
        ok(db);
      };
      r.onerror = r.onblocked = () => ok(null);
    }).then((db) => { if (!db) basePromise = null; return db; });
    return basePromise;
  }

  // Exécute fn(transaction) ; résout avec son résultat une fois la transaction terminée. null si IndexedDB est indisponible.
  async function tx(magasins, mode, fn) {
    const db = await ouvrir();
    if (!db) return null;
    return new Promise((ok) => {
      let res = null, t;
      try { t = db.transaction(magasins, mode); res = fn(t); } catch { return ok(null); }
      t.oncomplete = () => ok(res && typeof res === "object" && "__valeur" in res ? res.__valeur : res);
      t.onerror = t.onabort = () => ok(null);
    });
  }
  const req = (r) => { const o = { __valeur: undefined }; r.onsuccess = () => { o.__valeur = r.result; }; return o; };

  // ---------- Configuration technique de cet appareil ----------
  async function configurer({ url, apikey, token, endpoint }) {
    if (!url || !apikey || typeof token !== "string" || token.length !== 64) return false;
    const r = await tx([CONFIG], "readwrite", (t) => {
      t.objectStore(CONFIG).put({ cle: "cfg", url, apikey, token, endpoint: endpoint || "", cree_le: Date.now(), invalide: false });
      return true;
    });
    return r === true;
  }
  const lireConfig = async () => (await tx([CONFIG], "readonly", (t) => req(t.objectStore(CONFIG).get("cfg")))) || null;
  async function marquerInvalide() {
    const c = await lireConfig();
    if (c && !c.invalide) await tx([CONFIG], "readwrite", (t) => { t.objectStore(CONFIG).put({ ...c, invalide: true }); return true; });
  }
  // Désactivation des notifications ou déconnexion : plus de jeton, plus de confirmation en attente.
  async function effacer() {
    await tx([CONFIG, ATTENTE], "readwrite", (t) => { t.objectStore(CONFIG).clear(); t.objectStore(ATTENTE).clear(); return true; });
  }

  // ---------- File d'attente (une ligne par message) ----------
  // Retourne true si le message vient d'être ajouté, false s'il y était déjà (pas de doublon).
  async function memoriser(id) {
    if (typeof id !== "string" || !UUID.test(id)) return false;
    return (await tx([ATTENTE], "readwrite", (t) => {
      const st = t.objectStore(ATTENTE), o = { __valeur: false };
      const a = st.add({ id, recu_le: Date.now(), essais: 0 });
      a.onsuccess = () => { o.__valeur = true; };
      a.onerror = (ev) => { ev.preventDefault(); ev.stopPropagation(); };   // clé déjà présente : on ne fait rien
      const c = st.count();
      c.onsuccess = () => {
        let trop = c.result - MAX_ATTENTE;
        if (trop <= 0) return;
        const cur = st.openCursor();
        cur.onsuccess = () => { const x = cur.result; if (!x || trop <= 0) return; x.delete(); trop--; x.continue(); };
      };
      return o;
    })) === true;
  }
  const lireAttente = async () => (await tx([ATTENTE], "readonly", (t) => req(t.objectStore(ATTENTE).getAll()))) || [];
  const compter = async () => (await lireAttente()).length;
  async function retirer(ids) {
    const liste = (ids || []).filter((x) => typeof x === "string");
    if (!liste.length) return;
    await tx([ATTENTE], "readwrite", (t) => { for (const id of liste) t.objectStore(ATTENTE).delete(id); return true; });
  }
  async function noter(id, essais) {
    await tx([ATTENTE], "readwrite", (t) => {
      const st = t.objectStore(ATTENTE), r = st.get(id);
      r.onsuccess = () => { if (r.result) st.put({ ...r.result, essais, dernier: Date.now() }); };
      return true;
    });
  }

  // ---------- Envoi d'UNE confirmation ----------
  // → "ok" | "duplicate" | "unknown_message" | "invalid_token" | "reseau" (réseau coupé/lent, serveur indisponible,
  //    migration absente : la confirmation reste en attente)
  async function envoyerUne(cfg, id) {
    const ctrl = typeof AbortController !== "undefined" ? new AbortController() : null;
    const arret = ctrl ? setTimeout(() => ctrl.abort(), DELAI_MS) : null;
    try {
      const rep = await fetch(cfg.url.replace(/\/+$/, "") + "/rest/v1/rpc/confirm_push_delivery", {
        method: "POST",
        headers: { "Content-Type": "application/json", apikey: cfg.apikey },   // clé PUBLIQUE ; aucun jeton de connexion
        body: JSON.stringify({ p_token: cfg.token, p_message_id: id }),
        cache: "no-store", credentials: "omit",
        signal: ctrl ? ctrl.signal : undefined,
      });
      if (!rep.ok) return "reseau";
      const v = await rep.json();
      return v === "ok" || v === "duplicate" || v === "unknown_message" || v === "invalid_token" ? v : "reseau";
    } catch { return "reseau"; }
    finally { if (arret) clearTimeout(arret); }
  }

  // ---------- Envoi de tout ce qui attend ----------
  // Un seul passage à la fois : par appareil quand les Web Locks existent (page et service worker se partagent le verrou),
  // sinon par contexte. (Pas de double chaînage : le verrou suffit, sinon les deux s'attendent mutuellement.)
  let chaine = Promise.resolve();
  function vider() {
    const verrou = g.navigator && g.navigator.locks && g.navigator.locks.request;
    if (verrou) {
      return new Promise((ok) => g.navigator.locks.request("onlyus-livraison", () =>
        viderSeul().then(ok, () => ok({ envoyees: 0, restantes: -1, raison: "erreur" }))));
    }
    const p = chaine.then(() => viderSeul(), () => viderSeul());
    chaine = p.catch(() => {});
    return p;
  }

  async function viderSeul() {
    const bilan = { envoyees: 0, restantes: 0, raison: null };
    try {
      let liste = await lireAttente();
      const limite = Date.now() - VALIDITE_MS;
      const perimees = liste.filter((x) => x.recu_le < limite).map((x) => x.id);
      if (perimees.length) { await retirer(perimees); liste = liste.filter((x) => x.recu_le >= limite); }
      liste.sort((a, b) => a.recu_le - b.recu_le);
      bilan.restantes = liste.length;
      if (!liste.length) return bilan;
      const cfg = await lireConfig();
      if (!cfg) { bilan.raison = "pas_de_jeton"; return bilan; }
      for (const x of liste.slice(0, LOT)) {
        const r = await envoyerUne(cfg, x.id);
        if (r === "ok" || r === "duplicate" || r === "unknown_message") {   // définitif : plus rien à faire pour ce message
          await retirer([x.id]); bilan.restantes--; if (r === "ok") bilan.envoyees++;
        } else if (r === "invalid_token") {                                // jeton révoqué/renouvelé : l'application en demandera un nouveau
          await marquerInvalide(); bilan.raison = "jeton_invalide"; break;
        } else {                                                           // réseau : on garde, on réessaiera
          await noter(x.id, (x.essais || 0) + 1); bilan.raison = "reseau"; break;
        }
      }
    } catch { bilan.raison = bilan.raison || "erreur"; }
    return bilan;
  }

  // Appelé par le service worker à la réception d'un Push : mémoriser D'ABORD (local), envoyer ENSUITE.
  async function confirmer(id) {
    await memoriser(id);
    return vider();
  }

  g.OnlyUsLivraison = { configurer, lireConfig, effacer, memoriser, retirer, compter, vider, confirmer, envoyerUne };
})(self);
