// Lecteur de musique : fenêtre de lecture, liste « à suivre » et modes.
import * as fichiers from "./fichiers.js";
import { el, toast } from "../outils/ui.js";
import { surcouche, svg, volet_vide } from "./surcouche.js";
import { messagesDocuments } from "./chat-galeries.js";

// Fenêtre de lecture : carte en bas. Glisser vers le haut = la liste « à suivre » ; vers le bas = replier, puis fermer.
export let fileMemorisee = null;   // ordre choisi par l'utilisateur, repris par la bulle musique
const MODES = { liste: ["Répéter la liste", '<path d="M17 3l3 3-3 3M20 6H8a4 4 0 0 0-4 4v1M7 21l-3-3 3-3M4 18h12a4 4 0 0 0 4-4v-1"/>'],
  ordre: ["S’arrêter à la fin", '<path d="M4 7h11M4 12h11M4 17h7M18 10v9M15.5 16.5 18 19l2.5-2.5"/>'],
  boucle: ["Répéter ce morceau", '<path d="M17 3l3 3-3 3M20 6H8a4 4 0 0 0-4 4v1M7 21l-3-3 3-3M4 18h12a4 4 0 0 0 4-4v-1M11 10.5l1.5-1v5"/>'],
  hasard: ["Lecture aléatoire", '<path d="M16 4h4v4M4 20 20 4M20 16v4h-4M14.5 14.5 20 20M4 4l5 5"/>'] };
let modeLecture = "ordre";
try { const m = localStorage.getItem("onlyus-mode-lecture"); if (MODES[m]) modeLecture = m; } catch { /* mode par défaut */ }

// seul : écoute d’essai (écran d’envoi), sans mode, précédent, suivant ni liste. sous : fenêtre du bas masquée jusqu'à la fermeture.
export function ouvrirLecteur(morceaux, chemin, { seul = false, sous = null, repos = false } = {}) {
  const lecteur = fichiers.lecteur;
  const remettre = seul ? fichiers.essai() : null;
  let courant = morceaux.some((m) => m.chemin === chemin) ? chemin : morceaux[0].chemin;
  let file = [];
  const ranger = () => {   // ordre de passage selon le mode
    file = [...morceaux];
    if (modeLecture !== "hasard") return;
    for (let k = file.length - 1; k > 0; k--) { const h = Math.floor(Math.random() * (k + 1)); [file[k], file[h]] = [file[h], file[k]]; }
    const c = file.findIndex((m) => m.chemin === courant);
    file.unshift(...file.splice(c, 1));
  };
  const rang = (c) => file.findIndex((m) => m.chemin === c);
  const voisin = (c, pas) => file[rang(c) + pas]?.chemin;
  const aLaFin = (c) => (seul ? null : modeLecture === "boucle" ? c : voisin(c, 1) ?? (modeLecture === "liste" ? file[0].chemin : null));   // boucle : le même morceau recommence
  const jouer = (c = courant) => { courant = c; fichiers.definirEnsuite(aLaFin); fichiers.jouer(c, aLaFin, morceaux.find((m) => m.chemin === c)?.fichier); peindre(); };
  const bouton = (classe, nom, faire) => el("button", { type: "button", class: classe, "aria-label": nom, onclick: faire });
  const icone = (contenu, classe = "") => `<svg class="${classe}" viewBox="0 0 24 24" aria-hidden="true">${contenu}</svg>`;
  const nom = el("strong");
  const barre = el("input", { type: "range", class: "lm-barre", min: "0", max: "1000", value: "0", "aria-label": "Position dans le morceau" });
  const passe = el("span"), total = el("span");
  const choisirMode = (m) => {
    modeLecture = m;
    try { localStorage.setItem("onlyus-mode-lecture", modeLecture); } catch { /* non mémorisé */ }
    ranger(); peindreMode(); dessinerListe(); peindre();
    toast(MODES[modeLecture][0], "info");
  };
  const mode = bouton("lm-btn lm-cote", "", () => {
    const noms = Object.keys(MODES);
    choisirMode(noms[(noms.indexOf(modeLecture) + 1) % noms.length]);
  });
  function peindreMode() {
    mode.innerHTML = icone(MODES[modeLecture][1], "lm-tourne");
    mode.setAttribute("aria-label", MODES[modeLecture][0]);
  }
  const avant = bouton("lm-btn", "Précédent", () => { const c = voisin(courant, -1); if (c) jouer(c); });
  const suivant = bouton("lm-btn", "Suivant", () => { const c = voisin(courant, 1); if (c) jouer(c); });
  avant.innerHTML = icone('<path d="M6 5v14M18.5 6v12L10 12z"/>', "lm-plein"); suivant.innerHTML = icone('<path d="M18 5v14M5.5 6v12L14 12z"/>', "lm-plein");
  const pause = bouton("lm-btn lm-pause", "Lecture ou pause", () => jouer());
  pause.innerHTML = icone('<path d="M8 5.5v13l11-6.5z"/>', "lm-plein lm-i-lire") + icone('<path d="M8.5 5v14M15.5 5v14"/>', "lm-plein lm-i-pause");
  const boutonListe = bouton("lm-btn lm-cote", "Musiques à suivre", () => deplier(!carte.classList.contains("depliee")));
  boutonListe.innerHTML = icone('<path d="M3 6h14M3 11h10M3 16h7M18 17V9.5l3 1.5"/><circle cx="16" cy="17.5" r="2"/>');
  const liste = el("div", { class: "lm-liste" });
  const points = bouton("lm-points", "Réglages de la liste", () => reglages());
  points.innerHTML = svg('<path d="M12 5h.01M12 12h.01M12 19h.01"/>');
  const suite = () => file.slice(rang(courant) + 1);
  const manquantes = () => {
    const la = new Set([courant, ...suite().map((m) => m.chemin)]);
    return messagesDocuments(true).filter((m) => !la.has(m.chemin)).map((m) => ({ chemin: m.chemin, nom: m.nom }));
  };
  function animer(anciennes) {   // les morceaux glissent à leur place ; les nouveaux montent l'un après l'autre
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let k = 0;
    for (const r of liste.querySelectorAll(".lm-ligne")) {
      const ancien = anciennes.get(r.dataset.chemin), options = { duration: 280, easing: "ease-out", fill: "backwards" };
      if (ancien === undefined) r.animate([{ opacity: 0, transform: "translateY(40px)" }, { opacity: 1, transform: "none" }], { ...options, delay: Math.min(k++, 10) * 45 });
      else {
        const ecart = ancien - r.getBoundingClientRect().top;
        if (ecart) r.animate([{ transform: `translateY(${ecart}px)` }, { transform: "none" }], options);
      }
    }
  }
  function changer(nouvelle) {   // nouvelle = morceaux « à suivre »
    const anciennes = new Map([...liste.querySelectorAll(".lm-ligne")].map((r) => [r.dataset.chemin, r.getBoundingClientRect().top]));
    file = [...file.filter((m) => m.chemin === courant || (rang(m.chemin) < rang(courant) && !nouvelle.some((n) => n.chemin === m.chemin)))];
    file.push(...nouvelle);
    if (modeLecture !== "hasard") morceaux = [...file];
    else morceaux = [...morceaux.filter((m) => file.some((f) => f.chemin === m.chemin)), ...file.filter((f) => !morceaux.some((m) => m.chemin === f.chemin))];
    dessinerListe(); animer(anciennes); peindre();
  }
  const ajouterTout = () => {
    const plus = manquantes(), ids = new Set(plus.map((m) => m.chemin));
    changer([...suite().filter((m) => !ids.has(m.chemin)), ...plus]);
  };
  function fenetre(titre, choix) {
    const fermerF = surcouche(fond, "vg-tri", [el("h4", { text: titre }), ...choix.map(([texte, faire, choisi, detail]) => {
      const b = el("button", { type: "button", onclick: () => { fermerF(); faire(); } },
        el("span", { class: "lm-choix" }, el("span", { text: texte }), ...(detail ? [el("small", { text: detail })] : [])), el("span", { text: choisi ? "✓" : "" }));
      if (choisi !== undefined) b.setAttribute("aria-pressed", String(choisi));
      return b;
    })]);
    fond.lastElementChild.firstElementChild.classList.add("lm-menu");
  }
  let triActif = null;
  const dates = () => new Map(messagesDocuments(true).map((m) => [m.chemin, new Date(m.created_at).getTime()]));
  const TRIS = { az: "Titre, de A à Z", za: "Titre, de Z à A", recent: "Les plus récentes d’abord", ancien: "Les plus anciennes d’abord" };
  function trier(t) {
    const d = dates(), alpha = (a, b) => a.nom.localeCompare(b.nom, "fr", { numeric: true }), age = (a, b) => (d.get(b.chemin) || 0) - (d.get(a.chemin) || 0);
    triActif = t;
    changer(suite().sort({ az: alpha, za: (a, b) => alpha(b, a), recent: age, ancien: (a, b) => age(b, a) }[t]));
  }
  function reglages() {
    fenetre("Réglages de la liste", [
      ["Trier par", () => fenetre("Trier par", Object.entries(TRIS).map(([k, v]) => [v, () => trier(k), triActif === k])), undefined, TRIS[triActif] || "Ordre personnalisé"],
      ["Mode de lecture", () => fenetre("Mode de lecture", ["liste", "ordre"].map((k) => [MODES[k][0], () => choisirMode(k), modeLecture === k])), undefined, MODES[modeLecture][0]],
      ...(manquantes().length ? [["Ajouter toutes les musiques", ajouterTout]] : []),
    ]);
  }
  function ligne(m) {
    const b = bouton("lm-piste", `Lire ${m.nom}`, () => { if (!glissee) jouer(m.chemin); });
    b.innerHTML = svg('<path d="M9 18V5l11-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="17" cy="16" r="3"/>');
    b.append(el("span", { text: m.nom }));
    const poignee = bouton("lm-poignee", `Déplacer ${m.nom}`, () => {});
    poignee.innerHTML = svg('<path d="M5 7h14M5 12h14M5 17h14"/>');
    const dedans = el("div", { class: "lm-glisse" }, b, poignee);
    const rangee = el("div", { class: "lm-ligne" }, el("span", { class: "lm-retirer", text: "Retirer" }), dedans);
    rangee.dataset.chemin = m.chemin;
    let g = null, glissee = false;
    dedans.addEventListener("pointerdown", (e) => {
      glissee = false;
      const rangees = [...liste.querySelectorAll(".lm-ligne")];
      g = { x: e.clientX, y: e.clientY, cy: e.clientY, dx: 0, sens: e.target.closest(".lm-poignee") ? "y" : null,
        rangees, i: rangees.indexOf(rangee), j: rangees.indexOf(rangee), h: rangee.offsetHeight, defil: liste.scrollTop,
        haut: rangee.getBoundingClientRect().top - liste.getBoundingClientRect().top };
      if (g.sens) { dedans.setPointerCapture(e.pointerId); rangee.classList.add("portee"); requestAnimationFrame(defiler); }
    });
    // Le morceau porté reste entre le haut et le bas visibles de la liste : jamais caché sous le titre.
    function placer() {
      const vue = Math.max(0, Math.min(liste.clientHeight - g.h, g.haut + g.cy - g.y));
      const d = Math.max(-g.i * g.h, Math.min((g.rangees.length - 1 - g.i) * g.h, vue - g.haut + liste.scrollTop - g.defil));
      g.j = g.i + Math.round(d / g.h);
      rangee.style.transform = `translateY(${d}px)`;
      g.rangees.forEach((r, k) => {
        if (r !== rangee) r.style.transform = k > g.i && k <= g.j ? `translateY(${-g.h}px)` : k < g.i && k >= g.j ? `translateY(${g.h}px)` : "";
      });
    }
    function defiler() {   // doigt maintenu près d'un bord : la liste continue de défiler
      if (!g || g.sens !== "y" || !rangee.isConnected) return;
      const vue = g.haut + g.cy - g.y, bas = liste.clientHeight - g.h;
      const dernier = g.rangees[g.rangees.length - 1];
      const resteBas = dernier.offsetTop - g.rangees[0].offsetTop + g.h - liste.scrollTop - liste.clientHeight;
      const pas = vue < 12 && liste.scrollTop > 0 ? -5 : vue > bas - 12 && resteBas > 0 ? 5 : 0;
      if (pas) { liste.scrollTop += pas; placer(); }
      requestAnimationFrame(defiler);
    }
    const seuil = () => Math.min(90, dedans.offsetWidth * 0.25);
    // Geste vers la gauche : la liste ne doit pas défiler en même temps.
    dedans.addEventListener("touchmove", (e) => {
      if (!g || !e.cancelable) return;
      const dx = e.touches[0].clientX - g.x, dy = e.touches[0].clientY - g.y;
      if (g.sens || (dx < 0 && -dx > Math.abs(dy) * 0.7)) e.preventDefault();
    }, { passive: false });
    dedans.addEventListener("pointermove", (e) => {
      if (!g) return;
      const dx = e.clientX - g.x, dy = e.clientY - g.y;
      if (!g.sens) {
        if (dx > -8 || -dx < Math.abs(dy) * 0.7) return;
        g.sens = "x"; dedans.setPointerCapture(e.pointerId);
      }
      glissee = true;
      g.cy = e.clientY;
      g.dx = Math.min(0, dx);
      // pendant un déplacement vertical, partir vers la gauche permet aussi de retirer
      const cote = g.sens === "x" ? g.dx : g.dx < -30 ? g.dx + 30 : 0;
      dedans.style.transition = "none";
      dedans.style.transform = cote ? `translateX(${cote}px)` : "";
      if (g.sens === "y") placer();
    });
    const fin = (e) => {
      if (!g) return;
      const { sens, dx, i, j, rangees, h } = g, annule = e.type === "pointercancel";
      const retrait = !annule && sens !== null && -dx >= seuil() + (sens === "y" ? 30 : 0);
      g = null;
      dedans.style.transition = "";
      rangee.classList.remove("portee");
      if (retrait) {
        for (const r of rangees) if (r !== rangee) r.style.transform = "";
        dedans.style.transform = "translateX(-110%)";
        setTimeout(() => changer(suite().filter((x) => x.chemin !== m.chemin)), 200);
        return;
      }
      dedans.style.transform = "";
      if (sens !== "y") return;
      rangee.style.transform = annule ? "" : `translateY(${(j - i) * h}px)`;
      if (annule || i === j) { for (const r of rangees) r.style.transform = ""; return; }
      const ordre = rangees.map((r) => r.dataset.chemin);
      ordre.splice(j, 0, ...ordre.splice(i, 1));
      setTimeout(() => {
        triActif = null;
        const par = new Map(suite().map((x) => [x.chemin, x]));
        changer(ordre.map((c) => par.get(c)).filter(Boolean));
      }, 200);
    };
    dedans.addEventListener("pointerup", fin);
    dedans.addEventListener("pointercancel", fin);
    return rangee;
  }
  const zone = el("div", { class: "lm-zone" }, el("div", { class: "lm-dedans" }, el("div", { class: "lm-titre" }, el("h4", { text: "À suivre" }), points), liste));
  let dessinePour = null;
  function dessinerListe() {
    dessinePour = courant;
    const defil = liste.scrollTop;
    liste.replaceChildren(...suite().map(ligne));
    if (!suite().length && !manquantes().length) liste.append(volet_vide("Aucune musique ensuite."));
    if (!seul && manquantes().length) liste.append(el("button", { type: "button", class: "lm-ajouter", text: "Ajouter toutes les musiques", onclick: ajouterTout }));
    liste.scrollTop = defil;
  }
  const deplier = (demande) => { const oui = demande && !seul; carte.classList.toggle("depliee", oui); boutonListe.setAttribute("aria-expanded", String(oui)); zone.inert = !oui; };
  let tire = false;
  const pret = () => fichiers.enLecture() === courant && isFinite(lecteur.duration) && lecteur.duration > 0;
  function peindre() {
    const joue = fichiers.enLecture();
    if (joue && rang(joue) >= 0 && joue !== courant && !lecteur.paused) courant = joue;   // enchaînement : le nom suit
    nom.textContent = file[rang(courant)].nom;
    const ici = pret();
    if (!tire) barre.value = String(ici ? Math.round((lecteur.currentTime / lecteur.duration) * 1000) : 0);
    barre.style.setProperty("--p", `${barre.value / 10}%`);
    barre.disabled = !ici;
    passe.textContent = fichiers.duree(ici ? lecteur.currentTime : 0);
    total.textContent = ici ? fichiers.duree(lecteur.duration) : "–:––";
    pause.classList.toggle("joue-son", joue === courant && !lecteur.paused);
    avant.disabled = !voisin(courant, -1); suivant.disabled = !voisin(courant, 1);
    mode.disabled = boutonListe.disabled = seul;
    if (dessinePour !== courant) dessinerListe();
  }
  barre.addEventListener("input", () => { tire = true; if (pret()) lecteur.currentTime = (barre.value / 1000) * lecteur.duration; peindre(); });
  barre.addEventListener("change", () => { tire = false; peindre(); });
  const evenements = ["play", "pause", "ended", "timeupdate", "loadedmetadata", "durationchange"];
  const kase = el("span", { class: "lm-pochette" });
  kase.innerHTML = svg('<path d="M9 18V5l11-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="17" cy="16" r="3"/>');
  const fermer = surcouche(document.body, "lm-carte", [el("i", { class: "vf-poignee", "aria-hidden": "true" }),
    el("div", { class: "lm-tete" }, kase, nom), barre, el("div", { class: "lm-temps" }, passe, total),
    el("div", { class: "lm-boutons" }, mode, avant, pause, suivant, boutonListe),
    ...(seul ? [el("p", { class: "lm-note", text: "Écoute d’essai : la musique s’arrête à la fermeture." })] : []), zone], () => {
    if (sous) sous.style.display = "";
    if (!seul) fileMemorisee = [...file];
    remettre?.();
    for (const n of evenements) lecteur.removeEventListener(n, peindre);
    window.removeEventListener("hashchange", fermer);
  });
  const fond = document.body.lastElementChild, carte = fond.firstElementChild;
  fond.classList.add("vg-fond-page", "lm-fond");
  if (seul) carte.classList.add("seul");
  if (sous) sous.style.display = "none";
  let y0 = null, dy = 0;
  carte.addEventListener("pointerdown", (e) => { y0 = e.target.closest("input, .lm-liste") ? null : e.clientY; dy = 0; });
  carte.addEventListener("pointermove", (e) => {
    if (y0 === null) return;
    dy = e.clientY - y0;
    if (Math.abs(dy) > 8 && !carte.hasPointerCapture(e.pointerId)) carte.setPointerCapture(e.pointerId);
    if (dy > 8 && !carte.classList.contains("depliee")) { carte.style.transition = "none"; carte.style.transform = `translateY(${dy}px)`; }
  });
  const lacher = () => {
    if (y0 === null) return;
    y0 = null; carte.style.transition = carte.style.transform = "";
    if (dy < -40) deplier(true);
    else if (dy > 60) { if (carte.classList.contains("depliee")) deplier(false); else fermer(); }
  };
  carte.addEventListener("pointerup", lacher);
  carte.addEventListener("pointercancel", lacher);
  for (const n of evenements) lecteur.addEventListener(n, peindre);
  window.addEventListener("hashchange", fermer);
  ranger(); peindreMode(); deplier(false);
  if (repos) { if (fichiers.enLecture() === courant) fichiers.definirEnsuite(aLaFin); deplier(true); peindre(); }   // bulle flottante : rien ne démarre tout seul
  else if (fichiers.enLecture() !== courant || lecteur.paused) jouer();
  else { fichiers.definirEnsuite(aLaFin); peindre(); }
}
