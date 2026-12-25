// OnlyUs V0.18.1 : SECOURS. Script classique (pas de module), sans aucune dépendance : il marche même si un fichier du site
// manque et que l'application ne démarre pas. Il n'efface que le service worker et les copies du site : messages,
// connexion, stickers et réglages restent sur l'appareil.
(function () {
  function reparer(etat) {
    var dire = function (t) { if (etat) etat.textContent = t; };
    dire("Réparation en cours…");
    var suite = Promise.resolve();
    if (navigator.serviceWorker) suite = navigator.serviceWorker.getRegistrations().then(function (l) { return Promise.all(l.map(function (r) { return r.unregister(); })); });
    suite = suite.then(function () { return window.caches ? caches.keys() : []; })
      .then(function (cles) { return Promise.all(cles.filter(function (k) { return k.indexOf("onlyus-v") === 0; }).map(function (k) { return caches.delete(k); })); })
      // Recharge d'abord les fichiers depuis le serveur (cache:"reload") : le navigateur ne ressert pas d'ancienne copie.
      .then(function () { return fetch("sw.js", { cache: "reload" }); }).then(function (r) { return r.text(); })
      .then(function (t) { return Promise.all((t.match(/"(?:js|css)\/[^"]+"|"index\.html"|"config\.js"/g) || []).map(function (u) { return fetch(u.slice(1, -1), { cache: "reload" }).catch(function () {}); })); })
      .then(function () { location.replace("./?r=" + Date.now()); })
      .catch(function () { dire("Impossible de réparer : vérifiez la connexion, puis réessayez."); });
  }

  var page = document.getElementById("btn-reparer");   // page reparer.html
  if (page) { page.addEventListener("click", function () { reparer(document.getElementById("etat-reparer")); }); return; }

  // Page principale : si l'application ne démarre pas, un bandeau propose de la réparer.
  function afficher() {
    if (window.__onlyusPret || document.getElementById("secours")) return;
    var boite = document.createElement("div"), texte = document.createElement("p"), bouton = document.createElement("button");
    boite.id = "secours";
    boite.style.cssText = "position:fixed;left:0;right:0;bottom:0;z-index:9999;padding:16px;background:#fef3c7;color:#78350f;text-align:center;font:16px system-ui,sans-serif";
    texte.textContent = "L'application ne démarre pas ? Une réparation garde vos messages et votre connexion.";
    texte.style.margin = "0 0 10px";
    bouton.type = "button"; bouton.textContent = "Réparer l'application";
    bouton.style.cssText = "min-height:48px;padding:0 20px;border:0;border-radius:12px;background:#0284c7;color:#fff;font:600 16px system-ui,sans-serif";
    bouton.addEventListener("click", function () { bouton.disabled = true; reparer(texte); });
    boite.append(texte, bouton); document.body.append(boite);
    var t = setInterval(function () { if (window.__onlyusPret) { boite.remove(); clearInterval(t); } }, 1000);
  }
  setTimeout(afficher, 10000);
  var main = document.querySelector('script[src$="main.js"]');
  if (main) main.addEventListener("error", afficher);   // un fichier du site est introuvable
})();
