// OnlyUs V0.10.1 : barre de sélection multiple et glissement « Répondre ». Aucune donnée ici : chat.js décide.
import { el } from "../outils/ui.js";
import { icone } from "./message-menu.js";

// Ordre d'affichage : [retour] [nombre] ··· [répondre] [épingler] [copier] [supprimer] [⋮]
// « Répondre » n'existe que pour un seul message : il est masqué dès que 2 messages ou plus sont sélectionnés.
export function creerBarre(sur) {
  const bouton = (id, nom, libelle) => el("button", { type: "button", class: "sel-btn", "data-sel": id, "aria-label": libelle, title: libelle, onclick: (e) => { if (e.currentTarget.getAttribute("aria-disabled") !== "true") sur[id](e); } }, icone(nom, 22));
  const nb = el("strong", { class: "sel-nb", "aria-live": "polite" });
  const repondre = bouton("repondre", "repondre", "Répondre");
  const epingler = bouton("epingler", "epingler", "Épingler");
  const copier = bouton("copier", "copier", "Copier");
  const plus = bouton("plus", "plus", "Plus d'actions");
  const favori = bouton("favori", "etoile", "Favori");
  const telecharger = bouton("telecharger", "telecharger", "Télécharger");
  const barre = el("div", { class: "chat-entete sel-barre", role: "toolbar", "aria-label": "Messages sélectionnés", hidden: true },
    bouton("retour", "retour", "Annuler la sélection"), nb,
    repondre, favori, epingler, copier, telecharger, bouton("supprimer", "supprimer", "Supprimer"), plus);
  return {
    element: barre,
    // seulementSupprimes (V0.10.4) : que des « Message supprimé » -> seule la suppression (pour moi) reste possible.
    maj(n, desepingler, seulementSupprimes = false, media = false, { sticker = false, fichiers = false, favori: dejaFavori = false } = {}) {
      favori.setAttribute("aria-pressed", String(dejaFavori));
      barre.hidden = !n;
      nb.textContent = String(n);
      // Avec un sticker, la barre reste comme avant. Sinon « Favori » prend la place de « Répondre », qui passe dans ⋮.
      repondre.hidden = !sticker || n > 1 || seulementSupprimes;
      favori.hidden = sticker || seulementSupprimes;
      telecharger.hidden = !fichiers;
      plus.setAttribute("aria-disabled", String(sticker || n > 1 || seulementSupprimes));
      epingler.hidden = seulementSupprimes;
      copier.hidden = seulementSupprimes || media;
      const l = desepingler ? "Désépingler" : "Épingler";
      epingler.setAttribute("aria-label", l); epingler.title = l;
      epingler.replaceChildren(icone(desepingler ? "desepingler" : "epingler", 22));
    },
  };
}

// Glissement vers la droite (de gauche à droite). Le défilement vertical reste au navigateur (CSS touch-action: pan-y).
export function activerGlissement(zone, { peut, repondre }, { seuil = 56, max = 80 } = {}) {
  let g = null, avalerClic = false;
  const remettre = () => {
    if (!g) return;
    g.li.classList.remove("glisse", "pret");
    g.li.style.removeProperty("--dx");
    g = null;
  };
  zone.addEventListener("pointerdown", (e) => {
    remettre(); avalerClic = false;
    const li = e.target.closest("li.msg");
    if (e.pointerType === "mouse" || !e.isPrimary || !li || !peut(li)) return;
    g = { li, id: e.pointerId, x: e.clientX, y: e.clientY, dx: 0, horizontal: false };
  }, true);
  zone.addEventListener("pointermove", (e) => {
    if (!g || e.pointerId !== g.id) return;
    const dx = e.clientX - g.x, dy = e.clientY - g.y;
    if (!g.horizontal) {
      if (Math.hypot(dx, dy) < 10) return;
      if (dx <= 0 || Math.abs(dx) < Math.abs(dy) * 1.5) { g = null; return; }   // défilement ou autre geste
      g.horizontal = true;
      g.li.classList.add("glisse");
      try { g.li.setPointerCapture(e.pointerId); } catch { /* ignoré */ }
    }
    g.dx = Math.min(max, Math.max(0, dx));
    g.li.style.setProperty("--dx", `${g.dx}px`);
    const pret = g.dx >= seuil;
    if (pret && !g.li.classList.contains("pret") && navigator.vibrate) { try { navigator.vibrate(8); } catch { /* ignoré */ } }
    g.li.classList.toggle("pret", pret);
  }, { passive: true });
  window.addEventListener("pointerup", (e) => {
    if (!g || e.pointerId !== g.id) return;
    const { li, dx, horizontal } = g;
    remettre();
    if (horizontal) avalerClic = true;
    if (horizontal && dx >= seuil) repondre(li);
  });
  window.addEventListener("pointercancel", remettre);
  zone.addEventListener("click", (e) => { if (avalerClic) { avalerClic = false; e.preventDefault(); e.stopPropagation(); } }, true);
}
