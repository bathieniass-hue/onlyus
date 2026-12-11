// Section « Notifications » de la page Profil (V0.4 ; curseur « Volume des sons » en V0.4.1).
import { el, toast, traduireErreur } from "./ui.js";
import * as notif from "./notifications.js";

const TEXTES_MODES = {
  full: ["Complètes", "Le nom de votre moitié et un aperçu du message."],
  discreet: ["Discrètes", "Seulement « OnlyUs — Nouveau message ». Aucun nom, aucun texte du message."],
  off: ["Désactivées", "Plus aucune notification. Vos messages continuent d'arriver normalement."],
};

const ETATS = {
  chargement: { badge: "…", classe: "", texte: "Vérification de cet appareil…" },
  "non-supporte": { badge: "Non compatible", classe: "revoked",
    texte: "Ce navigateur ne peut pas recevoir de notifications en arrière-plan. OnlyUs vous prévient quand l'application est ouverte, et vos nouveaux messages apparaissent dès que vous y revenez. Pour les notifications en arrière-plan, utilisez Chrome sur Android, ou Safari avec OnlyUs installé sur l'écran d'accueil (iPhone)." },
  "ios-installer": { badge: "Installation requise", classe: "pending",
    texte: "Sur iPhone, les notifications ne fonctionnent que si OnlyUs est installé sur l'écran d'accueil (iOS 16.4 ou plus récent). Dans Safari, touchez le bouton Partager puis « Sur l'écran d'accueil », ouvrez OnlyUs depuis son icône, puis revenez ici. En attendant, vous êtes prévenu·e quand l'application est ouverte." },
  bloque: { badge: "Bloquées", classe: "revoked",
    texte: "Les notifications sont bloquées pour OnlyUs dans les réglages de votre navigateur ou de votre téléphone. OnlyUs ne peut pas lever ce blocage : autorisez-les dans ces réglages, puis revenez ici." },
  inactif: { badge: "Non activées", classe: "pending",
    texte: "Les notifications ne sont pas activées sur cet appareil. En touchant « Activer », votre navigateur vous demandera votre autorisation." },
  actif: { badge: "Activées", classe: "ok",
    texte: "Activées sur cet appareil : vous serez prévenu·e d'un nouveau message même si OnlyUs est en arrière-plan ou fermé (selon les limites de votre téléphone)." },
};

export function creerCarteNotifications() {
  let etat = "chargement";
  let occupe = false;

  const badge = el("span", { class: "badge", id: "notif-badge" });
  const texteEtat = el("p", { class: "discret", id: "notif-texte-etat" });
  const zoneAction = el("div", { class: "actions" });
  const listeModes = el("div", { class: "choix-liste", role: "radiogroup", "aria-label": "Contenu des notifications" });
  const selectSon = el("select", { id: "notif-son", "aria-label": "Son des alertes dans l'application", onchange: (e) => { notif.ecrireSon(e.target.value); } },
    ...notif.sons.SONS.map((s) => el("option", { value: s.id, text: s.nom })));
  const boutonEcouter = el("button", { type: "button", class: "btn btn-secondaire btn-petit", id: "btn-notif-ecouter", text: "Écouter", onclick: () => notif.sons.jouer(selectSon.value, Number(curseur.value)) });

  // ----- Volume des sons (V0.4.1) -----
  let volumeEnCours = false;
  const valeurVolume = el("output", { id: "notif-volume-valeur", class: "volume-valeur", for: "notif-volume", text: "" });
  const curseur = el("input", { type: "range", id: "notif-volume", min: "0", max: "100", step: "5", class: "volume-curseur",
    "aria-label": "Volume des sons", oninput: () => afficherVolume(Number(curseur.value)), onchange: enregistrerVolume });
  const boutonTesterSon = el("button", { type: "button", class: "btn btn-secondaire btn-petit", id: "btn-notif-tester-son", text: "Tester le son", onclick: testerSon });
  const retourVolume = el("p", { class: "discret", id: "notif-retour-volume", role: "status" });

  function afficherVolume(v) {
    curseur.value = String(v);
    valeurVolume.textContent = v === 0 ? "0 % (coupé)" : `${v} %`;
    curseur.style.setProperty("--rempli", `${v}%`);
    curseur.setAttribute("aria-valuetext", v === 0 ? "0 %, son coupé" : `${v} %`);
  }

  async function testerSon() {
    const v = Number(curseur.value);
    if (v === 0) { retourVolume.textContent = "Volume à 0 % : aucun son n'est joué."; return; }
    const son = selectSon.value === "aucun" ? notif.sons.SON_DEFAUT : selectSon.value;
    const joue = await notif.sons.jouer(son, v);
    retourVolume.textContent = joue ? (selectSon.value === "aucun" ? "Aperçu avec le son « Doux » (vous avez choisi « Aucun son »)." : "")
      : "Le son n'a pas pu être joué (téléphone en silencieux ou audio bloqué par le navigateur ?).";
  }

  async function enregistrerVolume() {
    const voulu = Number(curseur.value);
    if (volumeEnCours) return;
    volumeEnCours = true; curseur.disabled = true; retourVolume.textContent = "";
    try {
      afficherVolume(await notif.ecrireVolume(voulu));
      retourVolume.textContent = "Volume enregistré sur votre compte.";
    } catch (err) {
      afficherVolume(notif.volumeCourant());          // l'interface reflète ce que le serveur a vraiment retenu
      retourVolume.textContent = "Volume non enregistré : " + traduireErreur(err);
    }
    volumeEnCours = false; curseur.disabled = false;
  }
  const boutonTest = el("button", { type: "button", class: "btn btn-secondaire btn-petit", id: "btn-notif-test", text: "Envoyer une notification de test", onclick: lancerTest });
  const retourTest = el("p", { class: "discret", id: "notif-retour-test", role: "status" });

  function dessinerModes() {
    const courant = notif.modeCourant();
    listeModes.replaceChildren(...notif.MODES.map((m) => {
      const [titre, detail] = TEXTES_MODES[m];
      return el("label", { class: "choix" },
        el("input", { type: "radio", name: "notif-mode", value: m, checked: m === courant, disabled: occupe, onchange: () => changerMode(m) }),
        el("span", { class: "choix-texte" }, el("strong", { text: titre }), el("small", { class: "discret", text: detail })));
    }));
  }

  function dessiner() {
    const e = ETATS[etat] || ETATS.chargement;
    badge.textContent = e.badge;
    badge.className = `badge ${e.classe}`.trim();
    texteEtat.textContent = e.texte;
    const boutons = [];
    if (etat === "inactif") boutons.push(el("button", { type: "button", class: "btn btn-principal btn-petit", id: "btn-notif-activer", disabled: occupe, text: "Activer les notifications", onclick: activer }));
    if (etat === "actif") boutons.push(el("button", { type: "button", class: "btn btn-secondaire btn-petit", id: "btn-notif-desactiver", disabled: occupe, text: "Désactiver sur cet appareil", onclick: desactiver }));
    zoneAction.replaceChildren(...boutons);
    zoneAction.hidden = boutons.length === 0;
    boutonTest.disabled = occupe || etat !== "actif" || notif.modeCourant() === "off";
    dessinerModes();
  }

  async function actualiser() {
    etat = "chargement"; dessiner();
    try { await notif.chargerMode(); } catch { /* garde le dernier mode connu */ }
    etat = await notif.etatAppareil();
    selectSon.value = notif.lireSon();
    afficherVolume(notif.volumeCourant());
    dessiner();
  }

  async function activer() {
    occupe = true; dessiner();
    try {
      const r = await notif.activer();
      if (r === "granted") toast("Notifications activées sur cet appareil.", "succes");
      else if (r === "denied") toast("Autorisation refusée : les notifications restent désactivées.", "erreur");
      else toast("Autorisation non accordée.", "info");
    } catch (err) {
      toast(traduireErreur(err), "erreur");
    }
    occupe = false;
    etat = await notif.etatAppareil();
    dessiner();
  }

  async function desactiver() {
    occupe = true; dessiner();
    await notif.desactiverAppareil();
    occupe = false;
    etat = await notif.etatAppareil();
    dessiner();
    toast("Notifications désactivées sur cet appareil.", "succes");
  }

  async function changerMode(voulu) {
    occupe = true; dessiner();
    try {
      await notif.ecrireMode(voulu);
      toast(voulu === "off" ? "Notifications désactivées pour votre compte." : voulu === "full" ? "Notifications complètes." : "Notifications discrètes.", "succes");
    } catch (err) {
      toast(traduireErreur(err), "erreur");
    }
    occupe = false;
    dessiner();                       // l'interface reflète toujours ce que le serveur a retenu
  }

  async function lancerTest() {
    occupe = true; dessiner(); retourTest.textContent = "";
    try {
      const r = await notif.tester();
      retourTest.textContent =
        r === "sent" ? "Test envoyé : la notification devrait arriver dans quelques secondes."
        : r === "too_soon" ? "Patientez quelques secondes avant un nouveau test."
        : r === "off" ? "Les notifications sont désactivées : activez-les pour tester."
        : "Les notifications ne sont pas encore prêtes côté serveur.";
    } catch (err) {
      retourTest.textContent = traduireErreur(err);
    }
    occupe = false; dessiner();
  }

  const carte = el("article", { class: "carte", id: "carte-notifications" },
    el("h2", { text: "Notifications" }),
    el("div", { class: "notif-etat" }, el("strong", { text: "Cet appareil" }), badge),
    texteEtat,
    zoneAction,

    el("h3", { class: "notif-sous-titre", text: "Contenu" }),
    listeModes,
    el("p", { class: "discret", text: "Ce choix est enregistré sur votre compte et vaut pour tous vos appareils. Il est appliqué par le serveur avant l'envoi : en mode discret, le texte du message n'est jamais placé dans la notification." }),

    el("h3", { class: "notif-sous-titre", text: "Son" }),
    el("div", { class: "notif-son" }, selectSon, boutonEcouter),
    el("p", { class: "discret", text: "Ce son est joué quand OnlyUs est ouvert sur une autre page. Il est propre à cet appareil. Quand OnlyUs est en arrière-plan ou fermé, c'est le son de notification de votre téléphone qui est utilisé : OnlyUs ne peut pas le choisir (réglez-le dans les paramètres du téléphone)." }),

    el("h3", { class: "notif-sous-titre", text: "Volume des sons" }),
    el("div", { class: "notif-volume" }, curseur, valeurVolume),
    el("div", { class: "actions" }, boutonTesterSon),
    retourVolume,
    el("p", { class: "discret", text: "Agit uniquement sur les sons d'OnlyUs, quand l'application est ouverte. À 0 %, aucun son n'est joué. Ce réglage est enregistré sur votre compte et retrouvé après reconnexion. Il ne change ni le volume de votre téléphone, ni le son des notifications reçues quand OnlyUs est fermé." }),

    el("h3", { class: "notif-sous-titre", text: "Test" }),
    el("div", { class: "actions" }, boutonTest),
    retourTest);

  afficherVolume(notif.volumeCourant());
  dessiner();
  return { carte, actualiser };
}
