// OnlyUs : service worker (V0.6.0)
// Rôle : permettre l'installation et ouvrir l'INTERFACE hors ligne.
// Les données (messages, profils) ne sont JAMAIS mises en cache ici.
// Changez VERSION à chaque mise à jour du site pour forcer le rafraîchissement.
const VERSION = "onlyus-v0.6.0";
const DELAI_RESEAU_MS = 4000;   // V0.6 : réseau trop lent -> copie locale tout de suite (elle sera mise à jour en arrière-plan)
const CACHE_PHOTO = "onlyus-notif-prive";   // miniature de la photo pour les notifications (voir js/notif-photo.js)
const SUPABASE_ESM = "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.111.0/+esm";
const COQUILLE = [
  "./",
  "index.html",
  "manifest.json",
  "config.js",
  "css/style.css",
  "js/main.js",
  "js/supabase.js",
  "js/ui.js",
  "js/state.js",
  "js/profiles.js",
  "js/auth.js",
  "js/devices.js",
  "js/verification.js",
  "js/chat.js",
  "js/home.js",
  "js/profile.js",
  "js/pwa.js",
  "js/receipts.js",
  "js/avatar.js",
  "js/avatar-api.js",
  "js/avatar-image.js",
  "js/notifications.js",
  "js/notifications-ui.js",
  "js/sounds.js",
  "js/presence.js",
  "js/notif-photo.js",
  "js/local-db.js",
  "icons/icon-192.png",
  "icons/icon-512.png",
  SUPABASE_ESM,
];

self.addEventListener("install", (e) => {
  e.waitUntil(
    caches.open(VERSION).then((cache) =>
      // allSettled : un fichier manquant ne bloque pas l'installation
      Promise.allSettled(COQUILLE.map((u) => cache.add(u)))
    )
  );
  self.skipWaiting();
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys().then((cles) => Promise.all(cles.filter((k) => k !== VERSION && k !== CACHE_PHOTO).map((k) => caches.delete(k))))
  );
  self.clients.claim();
});

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.protocol !== "https:" && url.hostname !== "localhost") return;

  // Jamais d'interception des appels Supabase (authentification, données)
  if (url.hostname.endsWith(".supabase.co") || url.hostname.endsWith(".supabase.in")) return;

  const memeOrigine = url.origin === self.location.origin;
  const cdn = url.hostname === "cdn.jsdelivr.net";
  if (!memeOrigine && !cdn) return;

  // Réseau d'abord (toujours à jour), cache en secours (hors ligne). V0.6 : si le réseau ne répond pas en 4 s
  // (réseau très faible), la copie locale est servie ; la réponse du réseau, si elle arrive, met le cache à jour.
  const requete = memeOrigine ? new Request(req, { cache: "no-cache" }) : req;
  const reseau = fetch(requete).then((rep) => {
    if (rep.ok) {
      const copie = rep.clone();
      e.waitUntil(caches.open(VERSION).then((c) => c.put(req, copie)).catch(() => {}));
    }
    return rep;
  });
  reseau.catch(() => {});
  const secours = () => caches.match(req, { ignoreSearch: req.mode === "navigate" }).then(
    (r) => r || (req.mode === "navigate" ? caches.match("index.html") : null)
  );
  e.respondWith((async () => {
    try {
      const rapide = await Promise.race([reseau, new Promise((ok) => setTimeout(ok, DELAI_RESEAU_MS, null))]);
      if (rapide) return rapide;
      return (await secours()) || (await reseau);
    } catch {
      return (await secours()) || Response.error();
    }
  })());
});

// ---------- Notifications Web Push (V0.4) ----------
// Le contenu (complet ou discret) est décidé et chiffré par le SERVEUR : ici on affiche seulement ce qui est reçu.
// Aucune donnée n'est mise en cache et rien n'est journalisé.
const ICONE = "icons/icon-192.png";

// Safari (iPhone, iPad, Mac) : chaque Push reçu DOIT afficher une notification, sinon le système peut retirer
// l'abonnement. Depuis la V0.4.1, le SERVEUR n'envoie plus de Push à un appareil où OnlyUs est visible (présence
// temporaire, voir supabase/07_notifications_v041.sql) : ce qui arrive ici doit donc être affiché, jamais avalé.
const UA = (self.navigator && self.navigator.userAgent) || "";
const SAFARI = /AppleWebKit/.test(UA) && !/Chrome|Chromium|CriOS|Edg|OPR|SamsungBrowser|Android/.test(UA);

// Miniature locale de la photo de l'expéditeur -> data: URL (aucune adresse réseau, aucun lien privé).
async function photoExpediteur() {
  try {
    const cache = await caches.open(CACHE_PHOTO);
    const rep = await cache.match(new URL("__onlyus/photo-expediteur", self.registration.scope).href);
    if (!rep || rep.headers.get("Content-Type") !== "image/jpeg") return null;
    const octets = new Uint8Array(await rep.arrayBuffer());
    if (!octets.length || octets.length > 48 * 1024) return null;
    let bin = "";
    for (let i = 0; i < octets.length; i += 8192) bin += String.fromCharCode.apply(null, octets.subarray(i, i + 8192));
    return "data:image/jpeg;base64," + btoa(bin);
  } catch { return null; }
}

self.addEventListener("push", (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch { d = {}; }
  const titre = typeof d.t === "string" && d.t ? d.t.slice(0, 60) : "OnlyUs";
  const corps = typeof d.b === "string" && d.b ? d.b.slice(0, 160) : "Nouveau message";
  const tag = typeof d.tag === "string" && d.tag ? d.tag.slice(0, 80) : "onlyus";

  e.waitUntil((async () => {
    // Hors Safari (Android/Chrome...) : filet de sécurité si la présence serveur a expiré alors que l'app est visible
    // (le temps réel affiche déjà le message). Sur Safari : toujours afficher (voir plus haut).
    if (!SAFARI && d.test !== true) {
      const fenetres = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      if (fenetres.some((c) => c.visibilityState === "visible")) return;
    }
    // Photo : seulement pour une notification « complète » (le serveur n'envoie un vrai nom qu'en mode complet),
    // et pas sur Safari qui affiche de toute façon l'icône de l'application.
    const complete = d.test !== true && titre !== "OnlyUs";
    const photo = complete && !SAFARI ? await photoExpediteur() : null;
    await self.registration.showNotification(titre, {
      body: corps, tag, icon: photo || ICONE, badge: ICONE, lang: "fr",
      data: { url: "#/discussion" },
    });
  })());
});

// Toucher la notification : ouvrir (ou ramener au premier plan) OnlyUs sur la discussion.
self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  e.waitUntil((async () => {
    const fenetres = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    for (const c of fenetres) {
      if (c.url.startsWith(self.registration.scope)) {
        try { await c.focus(); } catch { /* ignoré */ }
        c.postMessage({ type: "open-chat" });
        return;
      }
    }
    await self.clients.openWindow(self.registration.scope + "#/discussion");
  })());
});
