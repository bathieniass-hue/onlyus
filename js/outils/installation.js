// Premier écran sur téléphone, dans le navigateur : installer OnlyUs. Jamais affiché dans l'application installée.
const installee = matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
const mobile = ios || /Android/.test(navigator.userAgent);
const lienDeConnexion = /access_token|type=recovery|error_description|[?&](code|intro)=/.test(location.hash + location.search);
let ignore = false;
try { ignore = sessionStorage.getItem("onlyus-navigateur") === "1"; } catch { /* ignoré */ }

const creer = (tag, texte, classe = "") => { const n = document.createElement(tag); n.textContent = texte; n.className = classe; return n; };

if (mobile && !installee && !ignore && !lienDeConnexion) {
  document.documentElement.dataset.installation = "1";   // l'intro attendra l'application installée
  const aide = creer("p", ios ? "Dans Safari : touchez le bouton Partager, puis « Sur l’écran d’accueil ». Ouvrez ensuite OnlyUs depuis votre écran d’accueil." : "");
  const bouton = creer("button", "Installer l’application", "btn btn-principal");
  bouton.type = "button";
  bouton.hidden = ios;   // Apple : aucune installation par bouton
  let invite;
  addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); invite = e; });
  addEventListener("appinstalled", () => { bouton.hidden = true; aide.textContent = "Installation en cours ✓ Quand l’icône OnlyUs apparaît sur votre écran d’accueil, touchez-la."; });
  bouton.addEventListener("click", async () => {
    if (!invite) { aide.textContent = "Ouvrez le menu ⋮ du navigateur, puis « Installer l’application » ou « Ajouter à l’écran d’accueil »."; return; }
    invite.prompt();
    await invite.userChoice;
    invite = null;
  });
  const continuer = creer("button", "Continuer dans le navigateur", "lien");
  continuer.type = "button";
  continuer.addEventListener("click", () => { try { sessionStorage.setItem("onlyus-navigateur", "1"); } catch { /* ignoré */ } location.reload(); });
  const logo = document.createElement("img");
  logo.src = document.querySelector('link[rel="apple-touch-icon"], link[rel="icon"]')?.getAttribute("href") || "";
  logo.alt = "";
  const ecran = creer("div", "", "installation");
  ecran.append(logo, creer("h1", "OnlyUs"), bouton, aide, continuer);
  document.body.append(ecran);
}
