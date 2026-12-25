// Écran de chargement animé : fond vivant, logo, couple, cœurs et barre de progression.
const COEUR = "M12 21C5 15 2 12 2 8a5 5 0 0 1 10-1 5 5 0 0 1 10 1c0 4-3 7-10 13z";
const vague = (classe, chemin, couleur) => `<svg class="ch-vague ${classe}" viewBox="0 0 800 120" preserveAspectRatio="none" aria-hidden="true"><path d="${chemin}" fill="${couleur}"/></svg>`;

export function animerChargement(zone) {
  if (!zone) return;
  zone.innerHTML = `<div class="ch" role="status" aria-label="Chargement de onlyUs">
    <div class="ch-lueur ch-l1"></div><div class="ch-lueur ch-l2"></div>
    <div class="ch-coeurs" aria-hidden="true"></div>
    <img class="ch-logo" src="img/accueil-logo.webp" alt="onlyUs. Ensemble, c’est mieux" width="640" height="305">
    <div class="ch-centre">
      <svg class="ch-neon" viewBox="0 0 24 24" aria-hidden="true"><path d="${COEUR}"/></svg>
      <img class="ch-couple" src="img/accueil-couple.webp" alt="" width="700" height="790">
    </div>
    <div class="ch-bas">
      <div class="ch-rond" aria-hidden="true"><i></i><b>♥</b></div>
      <p>Chargement de onlyUs…</p>
      <div class="ch-barre" aria-hidden="true"><i></i></div>
      <p class="ch-devise">— Une application, deux cœurs —</p>
    </div>
    ${vague("ch-v1", "M0 60C100 10 300 110 400 60S700 10 800 60V120H0z", "rgba(37,99,235,.55)")}
    ${vague("ch-v2", "M0 80C100 120 300 30 400 80S700 120 800 80V120H0z", "rgba(217,70,239,.5)")}
  </div>`;
  const ciel = zone.querySelector(".ch-coeurs");
  for (let i = 0; i < 12; i++) {
    ciel.insertAdjacentHTML("beforeend", `<svg viewBox="0 0 24 24" class="${i % 2 ? "bleu" : "rose"}"><path d="${COEUR}"/></svg>`);
    Object.assign(ciel.lastElementChild.style, { left: `${(i * 31 + 4) % 92}%`, width: `${16 + (i % 4) * 8}px`, animationDuration: `${7 + (i % 5) * 1.5}s`, animationDelay: `-${(i * 1.9) % 9}s` });
  }
}
