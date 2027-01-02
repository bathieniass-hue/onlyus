// OnlyUs : service worker (V0.10.5)
// Rôle : permettre l'installation et ouvrir l'INTERFACE tout de suite, avec ou sans connexion.
// Les données (messages, profils) ne sont JAMAIS mises en cache ici.
// « d'abord l'appareil ». L'interface est servie depuis la copie locale IMMÉDIATEMENT, même quand une connexion
// existe mais est très lente (avant : on attendait le réseau jusqu'à 4 s PAR fichier). La copie est rafraîchie en
// arrière-plan quand elle a plus de 30 minutes. Changez VERSION à chaque mise à jour du site : la nouvelle version
// s'installe en arrière-plan et l'application propose d'actualiser.
// « Distribué » confirmé par le téléphone lui-même : à chaque Push reçu, le service worker note la réception
// sur l'appareil puis la confirme au serveur (voir js/discussion/delivery-queue.js et supabase/09_push_delivery_confirm.sql).
// écran de sélection de photos propre à l'application (js/discussion/selecteur-photos.js).
// photos dans la discussion (js/discussion/photos.js) et mise en page suivant le clavier iPhone (js/outils/viewport.js).
// panneau d'emojis agrandi avec en-tête (recherche, GIF, autocollants, effacer), barre de saisie épurée.
// sélecteur d'emojis façon WhatsApp (panneau à la place du clavier, icônes en trait).
// « Message supprimé » reste visible dans la discussion (suppression ensuite possible pour moi seulement).
// Nouvelle VERSION = nouveau cache : tous les appareils (iPhone, Android, ordinateur) téléchargent les fichiers à jour
// (js/discussion/chat.js, js/discussion/selection.js, js/outils/home.js, css/style.css) puis l'ancien cache est supprimé à l'activation.
const VERSION = "onlyus-v0.69.0";
const CACHE_PHOTO = "onlyus-notif-prive";   // miniature de la photo pour les notifications (voir js/profil/notif-photo.js)
const SUPABASE_ESM = "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.111.0/+esm";
const CACHE_LIB = "onlyus-lib-2.111.0";   // bibliothèque Supabase : gardée d'une version à l'autre
const COQUILLE = [
  "./",
  "index.html",
  "manifest.json",
  "config.js",
  "css/couleurs.css", "css/base.css", "css/profil.css", "css/messages.css", "css/photos.css", "css/stickers.css", "css/theme.css", "css/accueil.css", "css/finitions.css",
  "css/intro.css", "css/intro-lecteur.css",
  "js/intro/lecteur.js", "js/intro/lettre.js", "js/intro/ecran-1.js", "js/intro/ecran-2.js", "js/intro/ecran-3.js", "js/intro/ecran-4.js", "js/intro/ecran-5.js", "js/intro/ecran-6.js",
  "js/main.js", "js/discussion/bibliotheque.js", "js/discussion/sauvegarde.js", "js/discussion/relais.js", "js/discussion/ajout-medias.js", "js/connexion/invitation.js", "js/outils/chargement.js", "js/outils/attente.js", "js/profil/verrou.js", "img/verrou.webp", "js/profil/editeurs.js", "img/accueil-logo.webp", "img/accueil-couple.webp", "js/outils/installation.js",
  "js/outils/supabase.js",
  "js/outils/ui.js",
  "js/outils/state.js",
  "js/profil/profiles.js",
  "js/connexion/auth.js",
  "js/profil/devices.js",
  "js/connexion/verification.js",
  "js/discussion/chat.js",
  "js/discussion/chat-partage.js", "js/discussion/chat-donnees.js", "js/discussion/chat-bulles.js", "js/discussion/chat-statuts.js", "js/discussion/chat-actions.js", "js/discussion/chat-galeries.js", "js/discussion/chat-envoi.js",
  "js/discussion/emoji.js",
  "js/discussion/pieces.js",
  "js/discussion/volet.js",
  "js/discussion/photos.js",
  "js/discussion/video.js", "js/discussion/fichiers.js", "js/discussion/envoi-fichiers.js",
  "js/discussion/coupe.js",
  "js/vendor/mediabunny.min.mjs",
  "js/discussion/selecteur-photos.js",
  "js/discussion/stickers.js",
  "js/outils/navigation.js",
  "js/outils/viewport.js",
  "js/outils/home.js",
  "js/outils/mascottes.js",
  "js/profil/profile.js",
  "js/outils/pwa.js",
  "js/profil/maj.js",
  "js/discussion/editeur-photo.js",
  "js/connexion/secours.js",
  "js/discussion/receipts.js",
  "js/profil/avatar.js",
  "js/profil/moitie.js",
  "js/outils/sourdine.js",
  "js/discussion/souvenirs.js",
  "js/discussion/ajouts.js",
  "js/discussion/album.js",
  "js/outils/rebond.js",
  "js/discussion/historique.js",
  "js/discussion/lecteur.js",
  "js/discussion/surcouche.js",
  "js/profil/avatar-api.js",
  "js/profil/avatar-image.js",
  "js/profil/notifications.js",
  "js/profil/notifications-ui.js",
  "js/discussion/theme-discussion.js", "js/discussion/theme-partage.js", "js/discussion/ecrit.js", "js/discussion/fenetre-theme.js", "fonts/nunito.woff2", "fonts/poppins.woff2", "fonts/comfortaa.woff2", "fonts/lora.woff2", "fonts/playfair-display.woff2", "fonts/dancing-script.woff2", "fonts/caveat.woff2", "fonts/pacifico.woff2", "js/discussion/bulle-ecrit.js", "js/discussion/bulle-musique.js",
  "js/discussion/fond-discussion.js", "js/discussion/fonds-motifs.js", "js/discussion/diaporama.js", "js/discussion/gif.js", "js/discussion/sticker-video.js",
  "js/profil/sounds.js",
  "js/discussion/presence.js",
  "js/profil/notif-photo.js",
  "js/outils/local-db.js",
  "js/discussion/message-menu.js",
  "js/discussion/selection.js",
  "js/profil/reglages.js",
  "js/discussion/delivery-queue.js",
  "icons/icon-192.png",
  "icons/icon-512.png",
  "img/ouverture.webp", "img/accueil-duo.webp", "img/calin.webp", "img/garcon-idle.webp", "img/garcon-blink.webp", "img/garcon-salut.webp", "img/garcon-course.webp",
  "img/fille-idle.webp", "img/fille-blink.webp", "img/fille-salut.webp", "img/fille-course.webp",
];

// file d'attente + envoi des confirmations de distribution. Jamais bloquant : sans ce fichier, les notifications
// s'affichent comme avant (seule la confirmation par le téléphone est absente).
try { importScripts("js/discussion/delivery-queue.js"); } catch { /* ignoré */ }
const LIVRAISON = () => self.OnlyUsLivraison || null;
const UUID_MSG = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Bibliothèque Supabase (jsDelivr) : le fichier principal importe d'autres fichiers jsDelivr. On les met TOUS en
// cache à l'installation, sinon la première ouverture sans connexion échouerait.
async function precacherEsm(cache, url, vus = new Set()) {
  if (vus.has(url)) return;
  vus.add(url);
  let rep = await cache.match(url);
  if (!rep) {
    rep = await fetch(url);
    if (!rep.ok) throw new Error("bibliothèque incomplète");
    await cache.put(url, rep.clone());
  }
  const liens = [];
  for (const m of (await rep.text()).matchAll(/(?:from|import)\s*\(?\s*["'](\/npm\/[^"']+)["']/g)) liens.push(new URL(m[1], url).href);
  await Promise.all(liens.map((l) => precacherEsm(cache, l, vus)));   // un fichier déjà en cache est quand même parcouru
}

// installation TOUT-OU-RIEN. Si un seul fichier du site manque (mise en ligne incomplète), l'installation échoue,
// le cache à moitié rempli est supprimé et l'ancienne version, qui marche, continue : une mise en ligne cassée n'arrive
// jamais sur le téléphone. cache:"reload" : toujours la version du serveur (jamais une copie du cache HTTP du navigateur).
self.addEventListener("install", (e) => {
  e.waitUntil((async () => {
    const cache = await caches.open(VERSION);
    try {
      await Promise.all(COQUILLE.map((u) => cache.add(new Request(u, { cache: "reload" }))));
      await precacherEsm(await caches.open(CACHE_LIB), SUPABASE_ESM);   // sans elle, pas d'ouverture hors ligne
    } catch (err) { await caches.delete(VERSION); throw err; }
  })());
  self.skipWaiting();
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys().then((cles) => Promise.all(cles.filter((k) => k !== VERSION && k !== CACHE_PHOTO && k !== CACHE_LIB && k !== "onlyus-sourdine").map((k) => caches.delete(k))))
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

  if (url.pathname.endsWith("/reparer.html")) return;   // page de secours : toujours depuis le réseau

  const memeOrigine = url.origin === self.location.origin;
  const cdn = url.hostname === "cdn.jsdelivr.net";
  if (!memeOrigine && !cdn) return;

  e.respondWith((async () => {
    const cache = await caches.open(cdn ? CACHE_LIB : VERSION);
    const navigation = req.mode === "navigate";
    const copie = (await cache.match(req, { ignoreSearch: navigation })) || (navigation ? await cache.match("index.html") : null);

    // Recherche sur le réseau, copie gardée pour la prochaine fois. Fichiers jsDelivr : versions figées (jamais revérifiées).
    const reseau = () => fetch(memeOrigine ? new Request(req, { cache: "no-cache", priority: "low" }) : req).then((rep) => {
      if (rep.ok) cache.put(req, rep.clone()).catch(() => {});
      return rep;
    });

    // l'interface vient TOUJOURS du cache de sa version (jamais de fichiers de deux versions mélangés) ;
    // elle ne change que par une nouvelle VERSION (installation complète, voir plus haut).
    if (copie) return copie;
    try { return await reseau(); } catch { return Response.error(); }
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

// Affiche la notification (ou, hors Safari, la laisse au temps réel si l'application est visible).
async function enSourdine() {
  try {
    const r = await (await caches.open("onlyus-sourdine")).match("etat");
    return Boolean(r) && Number(await r.text()) > Date.now();
  } catch { return false; }
}

async function afficher(d) {
  const titre = typeof d.t === "string" && d.t ? d.t.slice(0, 60) : "OnlyUs";
  const corps = typeof d.b === "string" && d.b ? d.b.slice(0, 160) : "Nouveau message";
  const tag = typeof d.tag === "string" && d.tag ? d.tag.slice(0, 80) : "onlyus";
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
    data: { url: "#/discussion/conversation" },
    silent: await enSourdine(),   // sourdine : la notification arrive sans son ni vibration
  });
}

self.addEventListener("push", (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch { d = {}; }
  // identifiant du message (absent d'un Push de test ou d'un serveur ancien -> aucune confirmation).
  const mid = d.test !== true && typeof d.mid === "string" && UUID_MSG.test(d.mid) ? d.mid.toLowerCase() : null;

  e.waitUntil((async () => {
    const livraison = LIVRAISON();
    // 1) Noter la réception SUR L'APPAREIL, sans attendre : jamais devant l'affichage (Safari exige une notification).
    const note = mid && livraison ? livraison.memoriser(mid).catch(() => {}) : null;
    // 2) Afficher d'abord. Une erreur d'affichage n'empêche pas de confirmer : l'événement Push a bien été traité ici.
    try { await afficher(d); } catch { /* ignoré */ }
    // 3) Confirmer au serveur (délai court). Hors réseau : la confirmation reste notée et repart au prochain événement.
    if (livraison && mid) {
      try {
        await note;
        const bilan = await livraison.vider();
        // Android/Chrome : nouvel essai automatique au retour du réseau (Background Sync). Absent sur iPhone : voir rapport.
        if (bilan && bilan.restantes > 0 && self.registration.sync) { try { await self.registration.sync.register("onlyus-livraison"); } catch { /* ignoré */ } }
      } catch { /* ignoré */ }
    }
  })());
});

// Android/Chrome : le réseau est revenu -> envoyer les confirmations restées en attente. (Non disponible sur iPhone.)
self.addEventListener("sync", (e) => {
  if (e.tag !== "onlyus-livraison") return;
  const livraison = LIVRAISON();
  if (!livraison) return;
  e.waitUntil(livraison.vider().then((b) => { if (b && b.restantes > 0 && b.raison === "reseau") throw new Error("réessayer"); }));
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
    await self.clients.openWindow(self.registration.scope + "#/discussion/conversation");
  })());
});
// révision 2 de la V0.19.21
