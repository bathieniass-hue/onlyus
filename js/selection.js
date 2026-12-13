// OnlyUs V0.10 : barre de sélection multiple et glissement « Répondre ». Aucune donnée ici : chat.js décide.
import { el } from "./ui.js";
import { icone } from "./message-menu.js";

export function creerBarre(sur) {
  const bouton = (id, nom, libelle) => el("button", { type: "button", class: "sel-btn", "data-sel": id, "aria-label": libelle, title: libelle, onclick: sur[id] }, icone(nom, 22));
  const nb = el("strong", { class: "sel-nb", "aria-live": "polite" });
  const plus = bouton("plus", "plus", "Autres actions (bientôt)");
  plus.setAttribute("aria-disabled", "true");
  const epingler = bouton("epingler", "epingler", "Épingler");
  const barre = el("div", { class: "chat-entete sel-barre", role: "toolbar", "aria-label": "Messages sélectionnés", hidden: true },
    bouton("retour", "retour", "Annuler la sélection"), nb, plus, bouton("supprimer", "supprimer", "Supprimer"),
    bouton("copier", "copier", "Copier"), epingler, bouton("repondre", "repondre", "Répondre"));
  return {
    element: barre,
    maj(n, desepingler) {
      barre.hidden = !n;
      nb.textContent = String(n);
      const l = desepingler ? "Désépingler" : "Épingler";
      epingler.setAttribute("aria-label", l); epingler.title = l;
      epingler.replaceChildren(icone(desepingler ? "desepingler" : "epingler", 22));
    },
  };
}

// Glissement vers la gauche. Le défilement vertical reste au navigateur (CSS touch-action: pan-y).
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
      if (dx >= 0 || Math.abs(dx) < Math.abs(dy) * 1.5) { g = null; return; }   // défilement ou autre geste
      g.horizontal = true;
      g.li.classList.add("glisse");
      try { g.li.setPointerCapture(e.pointerId); } catch { /* ignoré */ }
    }
    g.dx = Math.max(-max, Math.min(0, dx));
    g.li.style.setProperty("--dx", `${g.dx}px`);
    const pret = g.dx <= -seuil;
    if (pret && !g.li.classList.contains("pret") && navigator.vibrate) { try { navigator.vibrate(8); } catch { /* ignoré */ } }
    g.li.classList.toggle("pret", pret);
  }, { passive: true });
  window.addEventListener("pointerup", (e) => {
    if (!g || e.pointerId !== g.id) return;
    const { li, dx, horizontal } = g;
    remettre();
    if (horizontal) avalerClic = true;
    if (horizontal && dx <= -seuil) repondre(li);
  });
  window.addEventListener("pointercancel", remettre);
  zone.addEventListener("click", (e) => { if (avalerClic) { avalerClic = false; e.preventDefault(); e.stopPropagation(); } }, true);
}
