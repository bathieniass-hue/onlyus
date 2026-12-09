// OnlyUs : service worker (V0.3.0)
// Rôle : permettre l'installation et ouvrir l'INTERFACE hors ligne.
// Les données (messages, profils) ne sont JAMAIS mises en cache ici.
// Changez VERSION à chaque mise à jour du site pour forcer le rafraîchissement.
const VERSION = "onlyus-v0.3.0";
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
    caches.keys().then((cles) => Promise.all(cles.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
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

  // Réseau d'abord (toujours à jour), cache en secours (hors ligne)
  const requete = memeOrigine ? new Request(req, { cache: "no-cache" }) : req;
  e.respondWith(
    fetch(requete)
      .then((rep) => {
        if (rep.ok) {
          const copie = rep.clone();
          caches.open(VERSION).then((c) => c.put(req, copie));
        }
        return rep;
      })
      .catch(() =>
        caches.match(req).then(
          (r) => r || (req.mode === "navigate" ? caches.match("index.html") : Response.error())
        )
      )
  );
});
