// OnlyUs : pièces jointes. Documents = transfert temporaire (V0.10.7, panneau V0.10.10), indépendant de la file des messages.
// les PHOTOS (galerie ou appareil photo) ne passent plus par ce transfert : elles sont remises à chat.js
// (surPhotos) qui les envoie DANS la discussion, comme WhatsApp (voir js/photos.js).
import { envoyerFichiers } from "./chat-envoi.js";
import { ecranEnvoi } from "./envoi-fichiers.js";
import { sb } from "../outils/supabase.js";
import * as local from "../outils/local-db.js";
import { state } from "../outils/state.js";
import { el, toast } from "../outils/ui.js";
import { apresFermetureClavier, apresOuvertureClavier, figerSaisie, libererSaisie, tactile } from "../outils/viewport.js";
import { couche } from "../outils/navigation.js";
import { ouvrirSelecteur } from "./selecteur-photos.js";

const MAX = 10 * 1024 * 1024;
const OOXML = "application/vnd.openxmlformats-officedocument.";
const TYPES = {
  jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp", gif: "image/gif",
  pdf: "application/pdf", txt: "text/plain", docx: OOXML + "wordprocessingml.document",
  xlsx: OOXML + "spreadsheetml.sheet", pptx: OOXML + "presentationml.presentation",
};
const SIGNES = { "image/jpeg": [255, 216, 255], "image/png": [137, 80, 78, 71], "image/webp": [82, 73, 70, 70],
  "image/gif": [71, 73, 70, 56], "application/pdf": [37, 80, 68, 70] };
const poids = (n) => n < 1048576 ? Math.ceil(n / 1024) + " Ko" : (n / 1048576).toFixed(1).replace(".", ",") + " Mo";

/** Renvoie le type MIME vérifié, ou lève une erreur lisible. */
export async function verifier(f) {
  if (!f.size) throw new Error("Ce fichier est vide.");
  if (f.size > MAX) throw new Error("Fichier trop volumineux (10 Mo maximum).");
  const type = TYPES[f.name.split(".").pop().toLowerCase()];
  if (!type) throw new Error("Format refusé. Images, PDF, DOCX, XLSX, PPTX ou TXT uniquement.");
  const o = new Uint8Array(await f.slice(0, 4096).arrayBuffer());
  const signe = SIGNES[type] || (type.startsWith(OOXML) ? [80, 75] : null);
  if (signe ? !signe.every((v, i) => o[i] === v) : o.includes(0)) throw new Error("Le contenu du fichier ne correspond pas à son format.");
  return type;
}

async function televerser(id, fichier, type, progres, suivre) {
  const { data } = await sb.auth.getSession();
  const { SUPABASE_URL, SUPABASE_KEY } = window.APP_CONFIG;
  await new Promise((ok, ko) => {
    const x = new XMLHttpRequest();
    x.open("POST", `${SUPABASE_URL.replace(/\/$/, "")}/storage/v1/object/transferts/${id}`);
    x.setRequestHeader("authorization", "Bearer " + data.session?.access_token);
    x.setRequestHeader("apikey", SUPABASE_KEY);
    x.setRequestHeader("content-type", type);
    x.upload.onprogress = (e) => e.lengthComputable && progres(Math.round((e.loaded / e.total) * 100));
    // « Duplicate » : un essai précédent était arrivé au serveur, on continue.
    x.onload = () => x.status < 300 || /Duplicate|already exists/i.test(x.responseText) ? ok() : ko(new Error("Envoi refusé par le serveur."));
    x.onerror = () => ko(new Error("Connexion interrompue."));
    x.onabort = () => ko(new Error("Envoi annulé."));
    suivre(x);
    x.send(fichier);
  });
}

// Copie sur l'appareil, comme les photos : faite dès qu'un fichier est vu, avant sa disparition du serveur.
const copies = new Map();
export const oublies = new Set();   // supprimés par l'utilisateur pendant un téléchargement : ne pas les réécrire
export function garderCopie(t) {
  if (!copies.has(t.id)) copies.set(t.id, (async () => {
    if (await local.lireDocument(t.id)) return true;
    const { data, error } = await sb.storage.from("transferts").download(t.id);
    if (error || data.size !== t.taille || oublies.has(t.id)) return false;
    return Boolean(await local.enregistrerDocument(t, data));
  })().catch(() => false).finally(() => copies.delete(t.id)));
  return copies.get(t.id);
}

export const retirer = async (id) => {
  const { error } = await sb.storage.from("transferts").remove([id]);
  if (error) throw error;
  const r = await sb.from("transfers").delete().eq("id", id);
  if (r.error) throw r.error;
};

const svg = (d) => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;
const ICONE_PHOTO = svg("M5 4h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2zM8.5 10a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3zM21 16l-5-5-8 8");
import { DOCUMENTS, MUSIQUES } from "./fichiers.js";
const ICONE_FICHIER = svg("M7 3h7l5 5v11a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zM14 3v5h5M9 13h6M9 17h6");

export function creerPieces(champ, { surPhotos = () => {}, recentes = () => [], galerie = null } = {}) {
  const bouton = el("button", { type: "button", class: "btn-emoji", "aria-label": "Joindre un fichier", "aria-expanded": "false" });
  bouton.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 11.500 12.3 19a5 5 0 0 1-7-7l8.200-8a3.300 3.300 0 0 1 4.700 4.700L10 16.600a1.700 1.700 0 0 1-2.400-2.400L15 7"/></svg>';
  const envoi = el("div", { class: "piece-envoi", hidden: true });
  const recus = el("div", {});
  const zone = el("div", { class: "pieces" }, recus, envoi);
  // Panneau à la place du clavier : grille de 4 colonnes (Photo, Caméra, Fichier, une case libre), autant de lignes que nécessaire.
  const grille = el("div", { class: "pj-grille" });
  const panneau = el("div", { class: "emoji-clavier pj-clavier", hidden: true }, el("div", { class: "emoji-poignee", "aria-hidden": "true" }), grille);
  let ouvert = false;
  const ouvrir = () => {
    ouvert = true;
    bouton.setAttribute("aria-expanded", "true");
    const afficher = () => {
      panneau.classList.remove("reserve");
      panneau.hidden = false;
      document.body.classList.add("pieces-ouvertes");
    };
    // V0.16.2 / V0.16.3 : jamais avec le clavier, et la barre de saisie ne bouge pas (voir emoji.js).
    if (document.activeElement === champ && tactile()) {
      figerSaisie();
      champ.blur();   // la saisie se ferme complètement (clavier et curseur)
      apresFermetureClavier(() => { if (ouvert) afficher(); libererSaisie(); });
    } else { champ.blur(); afficher(); }
  };
  // clavier : on redonne le clavier ; attendre : le champ vient d'être touché, le clavier arrive.
  // dans tous les cas le panneau disparaît AU MÊME INSTANT (jamais affiché en même temps que le clavier).
  const fermer = ({ clavier = false, attendre = false } = {}) => {
    if (!ouvert) return;
    ouvert = false;
    bouton.setAttribute("aria-expanded", "false");
    const retirer = () => {
      panneau.classList.remove("reserve");
      panneau.hidden = true;
      document.body.classList.remove("pieces-ouvertes");
    };
    if ((clavier || attendre) && tactile()) {
      figerSaisie();
      panneau.classList.add("reserve");
      if (clavier) champ.focus();
      apresOuvertureClavier(() => { if (!ouvert) retirer(); libererSaisie(); });
      return;
    }
    retirer();
    if (clavier) champ.focus();
  };
  // Glisser le panneau vers le bas le ferme (poignée ou n'importe où) ; un simple toucher reste un clic.
  let tire = null;
  panneau.addEventListener("pointerdown", (e) => { tire = { y: e.clientY, dy: 0 }; });
  panneau.addEventListener("pointermove", (e) => {
    if (!tire) return;
    tire.dy = Math.max(0, e.clientY - tire.y);
    if (tire.dy < 8) return;
    panneau.setPointerCapture(e.pointerId);
    panneau.style.transform = `translateY(${tire.dy}px)`;
  });
  const relacher = () => {
    const t = tire; tire = null; panneau.style.transform = "";
    if (t && t.dy > 60) fermer();
  };
  panneau.addEventListener("pointerup", relacher);
  panneau.addEventListener("pointercancel", relacher);

  let courant = null;   // un seul fichier à la fois

  const annuler = () => {
    const c = courant; courant = null;
    envoi.hidden = true; envoi.replaceChildren();
    if (!c) return;
    c.xhr?.abort();
    if (c.url) URL.revokeObjectURL(c.url);
    if (c.tente && !c.fini) retirer(c.id).catch(() => {});
  };

  async function choisir(f) {
    if (f) return ecranEnvoi([].concat(f), envoyerFichiers);   // écran d'envoi, puis message(s) dans la discussion
    annuler();
    let type;
    try { type = await verifier(f); } catch (e) { return toast(e.message); }
    const c = courant = { id: crypto.randomUUID(), url: type.startsWith("image/") ? URL.createObjectURL(f) : null };
    const etat = el("small", { role: "status", text: poids(f.size) });
    const ok = el("button", { type: "button", class: "lien", text: "Envoyer" });
    envoi.replaceChildren(c.url ? el("img", { src: c.url, alt: "" }) : "📄",
      el("div", {}, el("strong", { text: f.name }), etat), ok,
      el("button", { type: "button", class: "lien", text: "Annuler", onclick: annuler }));
    envoi.hidden = false;
    ok.onclick = async () => {
      if (!navigator.onLine || !state.partner) { etat.textContent = "Hors ligne. Réessayez une fois connecté."; return; }
      ok.disabled = true; c.tente = true;
      try {
        await televerser(c.id, f, type, (p) => { etat.textContent = `Envoi ${p} %`; }, (x) => { c.xhr = x; });
        if (courant !== c) return void retirer(c.id).catch(() => {});
        const { error } = await sb.from("transfers").insert({ id: c.id, recipient_id: state.partner.id, nom: f.name.slice(-200), mime: type, taille: f.size });
        if (error && error.code !== "23505") throw new Error("Enregistrement impossible.");
        c.fini = true;
        await local.enregistrerDocument({ id: c.id, nom: f.name.slice(-200), mime: type, taille: f.size, sender_id: state.me.id, created_at: new Date().toISOString() }, f);
        toast("Fichier déposé. En attente de réception.");
        annuler(); rafraichir();
      } catch (e) {
        if (courant !== c) return;
        etat.textContent = e.message; ok.textContent = "Réessayer"; ok.disabled = false;
      }
    };
  }

  const option = (icone, nom, accept) => {
    const entree = el("input", { type: "file", accept, multiple: true, hidden: true });
    entree.addEventListener("change", () => { const l = [...entree.files]; entree.value = ""; if (l.length) choisir(l); });
    const pastille = el("span", { class: "pj-icone" });
    pastille.innerHTML = icone;
    panneau.append(entree);
    grille.append(el("button", { type: "button", class: "pj-item", "aria-label": nom, onclick: () => { fermer(); entree.click(); } },
      pastille, el("span", { class: "pj-nom", text: nom })));
  };

  const boutonBarre = (icone, nom, entree, classe) => {
    const b = el("button", { type: "button", class: `btn-emoji btn-photo ${classe}`, "aria-label": nom, title: nom });
    b.innerHTML = icone;
    b.addEventListener("pointerdown", (e) => e.preventDefault());
    b.addEventListener("click", () => { champ.blur(); fermer(); entree.click(); });   // la saisie se ferme complètement
    return b;
  };
  // « Photos » ouvre l'écran de sélection de l'application (selecteur-photos.js), puis l'aperçu avec légende.
  const choisirPhotos = async () => { const fs = await ouvrirSelecteur({ recentes, galerie }); if (fs?.length) surPhotos(fs); };
  const boutonGalerie = boutonBarre(ICONE_PHOTO, "Photos", { click: choisirPhotos }, "btn-galerie");

  // Panneau : Photo (galerie, vers la discussion) et Fichier (transfert temporaire).
  {
    const pastille = el("span", { class: "pj-icone" });
    pastille.innerHTML = ICONE_PHOTO;
    grille.append(el("button", { type: "button", class: "pj-item", "aria-label": "Photo", onclick: () => { fermer(); choisirPhotos(); } },
      pastille, el("span", { class: "pj-nom", text: "Photo" })));
  }
  {   // vidéo, envoyée dans la discussion
    const entree = el("input", { type: "file", accept: "video/mp4,video/quicktime", multiple: true, hidden: true });
    entree.addEventListener("change", () => { const fs = [...entree.files]; entree.value = ""; if (fs.length) surPhotos(fs); });
    const pastille = el("span", { class: "pj-icone" });
    pastille.innerHTML = '<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h12v12H3zM15 10l6-3v10l-6-3"/></svg>';
    panneau.append(entree);
    grille.append(el("button", { type: "button", class: "pj-item", "aria-label": "Vidéo", onclick: () => { fermer(); entree.click(); } },
      pastille, el("span", { class: "pj-nom", text: "Vidéo" })));
  }
  option(ICONE_FICHIER, "Fichier", `${DOCUMENTS},${MUSIQUES}`);
  option(svg("M9 18V5l11-2v13M9 18a3 3 0 1 1-6 0 3 3 0 0 1 6 0zM20 16a3 3 0 1 1-6 0 3 3 0 0 1 6 0z"), "Musique", MUSIQUES);

  const cartes = new Map();
  function carte(t) {
    const aMoi = t.sender_id === state.me.id;
    const action = el("button", { type: "button", class: "lien", text: aMoi ? "Retirer" : "Télécharger" });
    const boite = el("div", { class: "piece-envoi" }, "📎",
      el("div", {}, el("strong", { text: t.nom }), el("small", { text: `${poids(t.taille)}, ${aMoi ? "en attente de réception" : "reçu pour vous"}` })), action);
    let fichier = null;
    action.onclick = async () => {
      action.disabled = true;
      try {
        if (aMoi) { await retirer(t.id); boite.remove(); return; }
        if (!fichier) {
          const { data, error } = await sb.storage.from("transferts").download(t.id);
          if (error || data.size !== t.taille) throw new Error("incomplet");
          fichier = new File([data], t.nom, { type: t.mime });
          action.textContent = "Enregistrer";
          return;
        }
        // Deuxième toucher : le partage (iPhone, Android) exige un geste direct.
        if (navigator.canShare?.({ files: [fichier] })) await navigator.share({ files: [fichier] });
        else { const a = el("a", { href: URL.createObjectURL(fichier), download: t.nom }); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); }
        if (!boite.querySelector(".confirmer")) boite.append(el("button", { type: "button", class: "lien confirmer", text: "C’est enregistré",
          onclick: () => retirer(t.id).then(() => boite.remove(), () => toast("Suppression impossible, réessayez.")) }));
      } catch (e) {
        if (e.name !== "AbortError") toast("Action impossible. Vérifiez la connexion et réessayez.");
      } finally { action.disabled = false; }
    };
    return boite;
  }

  async function rafraichir() {
    if (!sb || !state.me) { cartes.clear(); recus.replaceChildren(); return annuler(); }
    if (!navigator.onLine || document.visibilityState !== "visible") return;
    const { data, error } = await sb.from("transfers").select("*").order("created_at");
    if (error) return;   // migration absente ou réseau : la discussion continue normalement
    const vivants = new Set();
    for (const t of data) {
      if (new Date(t.expires_at) <= new Date()) { if (t.sender_id === state.me.id) retirer(t.id).catch(() => {}); continue; }
      vivants.add(t.id);
      garderCopie(t);   // en arrière-plan
      if (!cartes.has(t.id)) { cartes.set(t.id, carte(t)); recus.append(cartes.get(t.id)); }
    }
    for (const [id, n] of cartes) if (!vivants.has(id)) { n.remove(); cartes.delete(id); }
  }

  bouton.addEventListener("pointerdown", (e) => e.preventDefault());
  bouton.addEventListener("click", () => (ouvert ? fermer({ clavier: true }) : ouvrir()));
  champ.addEventListener("focus", () => fermer({ attendre: true }));   // toucher le champ = retour au clavier
  document.addEventListener("pointerdown", (e) => {
    if (ouvert && !panneau.contains(e.target) && !bouton.contains(e.target) && !e.target.closest(".composer, .stk-fiche, .stk-editeur, .msgs .bulle.sticker")) fermer();
  }, true);
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") fermer(); });
  window.addEventListener("hashchange", () => { fermer(); rafraichir(); });
  couche(() => fermer(), () => ouvert, true);   // Retour referme le panneau
  window.addEventListener("online", rafraichir);
  document.addEventListener("visibilitychange", rafraichir);
  setInterval(rafraichir, 20000);
  return { bouton, boutonGalerie, panneau, zone, fermer, choisirFichier: choisir };
}
