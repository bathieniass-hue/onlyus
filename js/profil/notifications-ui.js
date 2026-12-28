// Page « Notifications » du Profil : lignes en pleine largeur, sans cartes.
import { el, toast, traduireErreur } from "../outils/ui.js";
import * as notif from "./notifications.js";
import { ecran, icone } from "./editeurs.js";

const TRACES = {
  "Notifications du téléphone": '<rect x="6" y="2" width="12" height="20" rx="2"/><path d="M11 18h2"/>',
  "Notifications dans l'application": '<path d="M6 16v-5a6 6 0 0 1 12 0v5l2 2H4zM10 21h4"/>',
  Contenu: '<path d="M4 5h16v11H9l-5 4z"/>',
  Son: '<path d="M9 18V5l10-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="16" cy="16" r="3"/>',
};

const MODES = [["full", "Complètes", "Nom et aperçu du message"], ["discreet", "Discrètes", "Sans nom ni texte"]];
const BLOQUE = {
  "non-supporte": "Non compatible avec ce navigateur.",
  "ios-installer": "Installez d'abord OnlyUs sur l'écran d'accueil.",
  bloque: "Autorisez OnlyUs dans les réglages du téléphone.",
};
const nomSon = () => notif.sons.SONS.find((s) => s.id === notif.lireSon())?.nom || "";

function ligne(titre, detail, faire) {
  const sous = el("small", { text: detail });
  const noeud = el(faire ? "button" : "div", { type: faire ? "button" : null, class: "pr-champ", onclick: faire },
    TRACES[titre] ? icone(TRACES[titre]) : null, el("span", {}, el("strong", { text: titre }), sous));
  return { noeud, sous };
}

export function creerCarteNotifications() {
  let etat = "chargement", occupe = false;

  // ----- Notifications du téléphone -----
  const tel = ligne("Notifications du téléphone", "");
  const btnTel = el("input", { type: "checkbox", role: "switch", class: "interrupteur pr-inter", "aria-label": "Notifications du téléphone", onchange: basculerTel });
  tel.noeud.append(btnTel);

  const menu = el("div", { class: "pr-menu", role: "menu", hidden: true });
  const fermerMenu = () => { menu.hidden = true; document.removeEventListener("pointerdown", dehors, true); };
  const dehors = (e) => { if (!zoneContenu.contains(e.target)) fermerMenu(); };
  const contenu = ligne("Contenu", "", () => {
    if (!menu.hidden) return fermerMenu();
    menu.replaceChildren(...MODES.map(([id, titre, detail]) => el("button", {
      type: "button", class: "pr-champ", role: "menuitemradio", "aria-checked": String(id === notif.modeCourant()),
      onclick: () => { fermerMenu(); changerMode(id); },
    }, el("span", {}, el("strong", { text: titre }), el("small", { text: detail })), el("i", { text: id === notif.modeCourant() ? "✓" : "" }))));
    menu.hidden = false;
    document.addEventListener("pointerdown", dehors, true);
  });
  const zoneContenu = el("div", { class: "pr-ancre" }, contenu.noeud, menu);
  const btnTest = el("button", { type: "button", class: "pr-champ pr-test", text: "Envoyer une notification de test", onclick: lancerTest });
  const corpsTel = el("div", { class: "pr-suite" }, zoneContenu, btnTest,
    el("p", { class: "pr-aide", text: "Vérifie que ce téléphone reçoit bien les alertes." }));

  // ----- Notifications dans l'application -----
  const app = ligne("Notifications dans l'application", "");
  const btnApp = el("input", { type: "checkbox", role: "switch", class: "interrupteur pr-inter", "aria-label": "Notifications dans l'application", onchange: () => { notif.ecrireAlertesApp(btnApp.checked); dessiner(); } });
  app.noeud.append(btnApp);
  const son = ligne("Son", "Son joué à chaque alerte.", () => ouvrirSons(() => { choisiSon.textContent = `${nomSon()} ›`; }));
  const choisiSon = el("span", { class: "pr-choisi", text: `${nomSon()} ›` });
  son.noeud.append(choisiSon);
  const valeur = el("output", { class: "volume-valeur", for: "notif-volume" });
  const curseur = el("input", { type: "range", id: "notif-volume", min: "0", max: "100", step: "5", class: "volume-curseur",
    "aria-label": "Volume des sons", oninput: () => afficherVolume(Number(curseur.value)), onchange: enregistrerVolume });
  const corpsApp = el("div", { class: "pr-suite" }, son.noeud,
    el("div", { class: "pr-volume" }, el("div", {}, el("strong", { text: "Volume" }), valeur), curseur, el("small", { class: "pr-aide", text: "Le son se joue quand vous relâchez." })));

  function afficherVolume(v) {
    curseur.value = String(v);
    valeur.textContent = `${v} %`;
    curseur.style.setProperty("--rempli", `${v}%`);
  }
  function enregistrerVolume() {
    try { afficherVolume(notif.ecrireVolume(Number(curseur.value))); }
    catch (err) { afficherVolume(notif.volumeCourant()); return toast(traduireErreur(err), "erreur"); }
    const s = notif.lireSon();
    notif.sons.jouer(s === "aucun" ? notif.sons.SON_DEFAUT : s, Number(curseur.value));   // on entend le nouveau volume
  }

  const synchro = el("p", { class: "discret pr-note", role: "status", text: "En attente de connexion.", hidden: true });

  function dessiner() {
    const actif = etat === "actif" && notif.modeCourant() !== "off";
    btnTel.checked = actif;
    btnTel.disabled = occupe || etat === "chargement" || Boolean(BLOQUE[etat]);
    tel.sous.textContent = BLOQUE[etat] || (etat === "chargement" ? "Vérification…" : actif ? "Vous êtes prévenu·e." : "Aucune alerte hors de l'application.");
    corpsTel.hidden = !actif;
    if (!actif) fermerMenu();
    contenu.sous.textContent = (MODES.find(([id]) => id === notif.modeCourant()) || []).slice(1).join(" : ");
    btnTest.disabled = occupe;
    const dedans = notif.alertesApp();
    btnApp.checked = dedans;
    app.sous.textContent = dedans ? "Alertes quand l'application est ouverte." : "Aucune alerte dans l'application.";
    corpsApp.hidden = !dedans;
    synchro.hidden = !notif.reglagesEnAttente();
  }

  // l'écran s'affiche tout de suite avec les réglages de l'appareil ; le serveur ne fait que confirmer ensuite.
  async function actualiser() {
    etat = notif.etatLocal();
    afficherVolume(notif.volumeCourant());
    dessiner();
    try { await notif.chargerMode(); } catch { /* réglages de l'appareil conservés */ }
    etat = await notif.etatAppareil();
    afficherVolume(notif.volumeCourant());
    dessiner();
  }

  async function basculerTel() {
    const actif = etat === "actif" && notif.modeCourant() !== "off";
    occupe = true; dessiner();
    try {
      if (actif) await notif.desactiverAppareil();
      else {
        if (etat !== "actif" && (await notif.activer()) !== "granted") toast("Autorisation refusée.", "erreur");
        else if (notif.modeCourant() === "off") notif.ecrireMode("discreet");
      }
    } catch (err) { toast(traduireErreur(err), "erreur"); }
    etat = await notif.etatAppareil();
    occupe = false; dessiner();
  }

  function changerMode(voulu) {
    try { notif.ecrireMode(voulu); } catch (err) { toast(traduireErreur(err), "erreur"); }
    dessiner();
  }

  async function lancerTest() {
    occupe = true; dessiner();
    try {
      const r = await notif.tester();
      toast(r === "sent" ? "Test envoyé." : r === "too_soon" ? "Patientez quelques secondes." : "Test impossible pour le moment.", r === "sent" ? "succes" : "info");
    } catch (err) { toast(traduireErreur(err), "erreur"); }
    occupe = false; dessiner();
  }

  const carte = el("div", { class: "pr-liste", id: "carte-notifications" },
    synchro, tel.noeud, corpsTel, el("hr", { class: "pr-groupe" }), app.noeud, corpsApp);

  afficherVolume(notif.volumeCourant());
  dessiner();
  // La page est recréée à chaque affichage : on se retire de la liste dès qu'elle n'est plus à l'écran.
  const quitter = notif.onChange(() => { if (!carte.isConnected) { quitter(); return; } synchro.hidden = !notif.reglagesEnAttente(); });
  return { carte, actualiser };
}

// Choix du son : chaque toucher le fait entendre ; le retour valide.
function ouvrirSons(fini) {
  let choisi = notif.lireSon();
  const { vue, haut } = ecran("pr-texte", "Son", () => { notif.ecrireSon(choisi); fini(); });
  haut.append(el("h1", { text: "Son" }));
  const lignes = notif.sons.SONS.map((s) => el("button", { type: "button", class: "pr-champ", role: "radio", onclick: () => {
    choisi = s.id;
    marquer();
    notif.sons.jouer(s.id, notif.volumeCourant());
  } }, el("span", {}, el("strong", { text: s.nom })), el("i")));
  const marquer = () => lignes.forEach((l, i) => {
    const oui = notif.sons.SONS[i].id === choisi;
    l.setAttribute("aria-checked", String(oui));
    l.lastChild.textContent = oui ? "✓" : "";
  });
  marquer();
  vue.append(el("div", { class: "pr-liste" }, ...lignes), el("p", { class: "discret pr-note", text: "Pour les alertes dans l'application." }));
}
