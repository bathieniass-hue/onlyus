// OnlyUs V0.12 : écran de sélection de photos, propre à l'application.
// Un navigateur n'a pas le droit de lire la galerie du téléphone : la « Galerie » passe donc par le sélecteur du système
// (l'unique porte d'entrée autorisée), mais TOUT le reste est à nous :
// - une sélection qui s'accumule (galerie + appareil photo + photos de la discussion), avec retrait d'une miniature ;
// - un appareil photo intégré (aperçu en direct, bouton de déclenchement, changement de caméra) ;
// - les photos déjà échangées dans la discussion, à renvoyer d'un toucher.
// Résout avec la liste de File choisis (vers l'aperçu avec légende de photos.js), ou null si annulé.
import { el, toast } from "./ui.js";
import * as photos from "./photos.js";

const SVG = "http://www.w3.org/2000/svg";
const TRACES = {
  fermer: "M6 6l12 12M18 6 6 18",
  galerie: "M5 4h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2zM8.5 10a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3zM21 16l-5-5-8 8",
  camera: "M4 8h3l1.5-2h7L17 8h3a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1zM12 17a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7z",
  retourner: "M20 7H8a4 4 0 0 0-4 4v1M20 7l-3-3M20 7l-3 3M4 17h12a4 4 0 0 0 4-4v-1M4 17l3 3M4 17l3-3",
  coche: "M5 12.5l4.500 4.500L19 7.500",
};
function icone(nom, taille = 24) {
  const s = document.createElementNS(SVG, "svg");
  s.setAttribute("viewBox", "0 0 24 24"); s.setAttribute("width", taille); s.setAttribute("height", taille);
  s.setAttribute("aria-hidden", "true"); s.setAttribute("class", "ico-trait");
  const p = document.createElementNS(SVG, "path"); p.setAttribute("d", TRACES[nom]); s.append(p);
  return s;
}

/**
 * @param {{ recentes?: () => string[] }} options  recentes : chemins des photos déjà dans la discussion (les plus récentes d'abord).
 */
export function ouvrirSelecteur({ recentes = () => [] } = {}) {
  return new Promise((fin) => {
    const choix = [];   // { cle, fichier, url, chemin? }  (url : miniature locale, révoquée à la fermeture)
    let ferme = false, camera = null;

    // ---------- Entrées du système ----------
    const entree = (capture) => {
      const i = el("input", { type: "file", accept: "image/*", capture, multiple: !capture, hidden: true });
      i.addEventListener("change", () => { const fs = [...i.files]; i.value = ""; ajouter(fs.map((f) => ({ fichier: f }))); });
      return i;
    };
    const entreeGalerie = entree(undefined);
    const entreeCamera = entree("environment");

    // ---------- Structure ----------
    const btnFermer = el("button", { type: "button", class: "sp-bouton", "aria-label": "Annuler" }, icone("fermer", 24));
    const titre = el("strong", { class: "sp-titre", text: "Photos" });
    const btnEnvoyer = el("button", { type: "button", class: "sp-envoyer", disabled: true, text: "Suivant" });
    const tuileGalerie = el("button", { type: "button", class: "sp-tuile" }, el("span", { class: "sp-pastille" }, icone("galerie", 28)), el("span", { text: "Galerie" }));
    const tuileCamera = el("button", { type: "button", class: "sp-tuile" }, el("span", { class: "sp-pastille" }, icone("camera", 28)), el("span", { text: "Appareil photo" }));
    const plateau = el("div", { class: "sp-plateau", hidden: true });
    const sectionRecentes = el("section", { class: "sp-section", hidden: true },
      el("h2", { text: "Dans la discussion" }), el("div", { class: "sp-grille" }));
    const grille = sectionRecentes.querySelector(".sp-grille");
    const corps = el("div", { class: "sp-corps" },
      el("div", { class: "sp-tuiles" }, tuileGalerie, tuileCamera),
      el("p", { class: "sp-aide", text: "Sur téléphone, l'accès à la galerie passe par le sélecteur de votre appareil. Vous pouvez en ajouter plusieurs fois." }),
      sectionRecentes);
    const racine = el("div", { class: "selecteur-photos", role: "dialog", "aria-modal": "true", "aria-label": "Choisir des photos" },
      el("div", { class: "sp-barre" }, btnFermer, titre, btnEnvoyer), plateau, corps, entreeGalerie, entreeCamera);

    // ---------- Sélection ----------
    function maj() {
      const n = choix.length;
      titre.textContent = n ? `${n} sélectionnée${n > 1 ? "s" : ""}` : "Photos";
      btnEnvoyer.disabled = !n;
      btnEnvoyer.textContent = n ? `Suivant (${n})` : "Suivant";
      plateau.hidden = !n;
      plateau.replaceChildren(...choix.map((c) => {
        const b = el("button", { type: "button", class: "sp-mini", "aria-label": "Retirer cette photo", onclick: () => retirer(c.cle) },
          el("img", { alt: "", src: c.url }), el("span", { class: "sp-x" }, icone("fermer", 14)));
        return b;
      }));
      for (const t of grille.children) t.classList.toggle("choisi", choix.some((c) => c.chemin === t.dataset.chemin));
    }
    function retirer(cle) {
      const i = choix.findIndex((c) => c.cle === cle);
      if (i < 0) return;
      URL.revokeObjectURL(choix[i].url);
      choix.splice(i, 1);
      maj();
    }
    function ajouter(liste) {
      for (const { fichier, chemin } of liste) {
        if (choix.length >= photos.MAX_PHOTOS) { toast(`${photos.MAX_PHOTOS} photos maximum à la fois.`, "info"); break; }
        choix.push({ cle: crypto.randomUUID(), fichier, chemin, url: URL.createObjectURL(fichier) });
      }
      maj();
    }

    // ---------- Photos de la discussion ----------
    const observateur = new IntersectionObserver((entrees) => {
      for (const e of entrees) {
        if (!e.isIntersecting) continue;
        observateur.unobserve(e.target);
        const t = e.target;
        photos.urlPhoto(t.dataset.chemin).then((u) => { if (u && t.isConnected) t.querySelector("img").src = u; });
      }
    }, { root: corps, rootMargin: "200px" });
    const chemins = recentes().slice(0, 60);
    if (chemins.length) {
      sectionRecentes.hidden = false;
      for (const chemin of chemins) {
        const t = el("button", { type: "button", class: "sp-photo", "data-chemin": chemin, "aria-label": "Photo de la discussion" },
          el("img", { alt: "" }), el("span", { class: "sp-coche" }, icone("coche", 16)));
        t.addEventListener("click", async () => {
          const deja = choix.find((c) => c.chemin === chemin);
          if (deja) return retirer(deja.cle);
          const blob = await photos.blobPhoto(chemin);
          if (!blob) return toast("Photo indisponible pour le moment.", "info");
          if (!racine.isConnected) return;
          ajouter([{ fichier: new File([blob], "photo.jpg", { type: "image/jpeg" }), chemin }]);
        });
        grille.append(t);
        observateur.observe(t);
      }
    }

    // ---------- Appareil photo intégré ----------
    async function ouvrirCamera() {
      if (!navigator.mediaDevices?.getUserMedia) return entreeCamera.click();   // pas de caméra intégrée : appareil photo du système
      let flux = null, face = "environment";
      const video = el("video", { class: "cam-video", playsinline: true, muted: true, autoplay: true });
      video.muted = true;
      const btnQuitter = el("button", { type: "button", class: "sp-bouton cam", "aria-label": "Fermer l'appareil photo" }, icone("fermer", 24));
      const btnTourner = el("button", { type: "button", class: "sp-bouton cam", "aria-label": "Changer de caméra" }, icone("retourner", 24));
      const declencheur = el("button", { type: "button", class: "cam-declencheur", "aria-label": "Prendre la photo" }, el("span"));
      const vue = el("div", { class: "camera-photo", role: "dialog", "aria-modal": "true", "aria-label": "Appareil photo" },
        el("div", { class: "cam-haut" }, btnQuitter, btnTourner), video, el("div", { class: "cam-bas" }, declencheur));
      const arreter = () => { flux?.getTracks().forEach((t) => t.stop()); flux = null; };
      const quitter = () => { arreter(); vue.remove(); camera = null; };
      camera = quitter;
      async function demarrer() {
        arreter();
        flux = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: face }, width: { ideal: 1920 } }, audio: false });
        video.srcObject = flux;
        await video.play().catch(() => {});
      }
      btnQuitter.addEventListener("click", quitter);
      btnTourner.addEventListener("click", () => { face = face === "environment" ? "user" : "environment"; demarrer().catch(() => toast("Caméra indisponible.", "erreur")); });
      declencheur.addEventListener("click", () => {
        if (!video.videoWidth) return;
        const c = document.createElement("canvas");
        c.width = video.videoWidth; c.height = video.videoHeight;
        const g = c.getContext("2d");
        if (face === "user") { g.translate(c.width, 0); g.scale(-1, 1); }   // selfie : image non inversée, comme l'aperçu
        g.drawImage(video, 0, 0);
        c.toBlob((b) => {
          c.width = c.height = 0;
          if (b) ajouter([{ fichier: new File([b], `camera-${Date.now()}.jpg`, { type: "image/jpeg" }) }]);
          else toast("Photo impossible.", "erreur");
        }, "image/jpeg", 0.92);
        vue.classList.add("flash"); setTimeout(() => vue.classList.remove("flash"), 120);
      });
      racine.append(vue);
      try { await demarrer(); }
      catch { quitter(); entreeCamera.click(); }   // autorisation refusée ou caméra occupée : appareil photo du système
    }

    // ---------- Fermeture ----------
    const nettoyer = () => { for (const c of choix) URL.revokeObjectURL(c.url); observateur.disconnect(); };
    const terminer = (res) => {
      if (ferme) return;
      ferme = true;
      camera?.();
      document.removeEventListener("keydown", touche, true);
      window.removeEventListener("hashchange", annuler);
      racine.remove();
      nettoyer();
      fin(res);
    };
    const annuler = () => terminer(null);
    const touche = (e) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      camera ? camera() : annuler();
    };

    tuileGalerie.addEventListener("click", () => entreeGalerie.click());
    tuileCamera.addEventListener("click", ouvrirCamera);
    btnFermer.addEventListener("click", annuler);
    btnEnvoyer.addEventListener("click", () => { if (choix.length) terminer(choix.map((c) => c.fichier)); });
    document.addEventListener("keydown", touche, true);
    window.addEventListener("hashchange", annuler);
    document.body.append(racine);
    maj();
  });
}
