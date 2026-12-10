// Sons des alertes INTERNES d'OnlyUs (application ouverte). V0.4
// Les sons sont synthétisés ici par le navigateur (Web Audio) : originaux, aucun fichier audio, aucun droit d'auteur.
// ATTENTION : ils ne servent QUE quand OnlyUs est ouvert. Les notifications reçues en arrière-plan ou application
// fermée utilisent le son SYSTÈME du téléphone, que le navigateur ne permet pas de choisir.

export const SONS = [
  { id: "doux", nom: "Doux" },
  { id: "discret", nom: "Discret" },
  { id: "classique", nom: "Classique" },
  { id: "aucun", nom: "Aucun son" },
];
export const SON_DEFAUT = "doux";

// Notes : [fréquence Hz, début s, durée s, volume, forme d'onde]
const PARTITIONS = {
  doux: [[659.25, 0, 0.45, 0.16, "sine"], [880, 0.14, 0.6, 0.14, "sine"]],
  discret: [[587.33, 0, 0.16, 0.08, "sine"]],
  classique: [[880, 0, 0.32, 0.14, "triangle"], [1174.66, 0.3, 0.5, 0.12, "triangle"]],
};

let contexte = null;

// Joue un son ; ne lève JAMAIS d'erreur (les navigateurs peuvent refuser l'audio sans geste préalable).
// Retourne true si le son a pu être lancé.
export async function jouer(id) {
  const notes = PARTITIONS[id];
  if (!notes) return false;
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    contexte = contexte || new AC();
    if (contexte.state === "suspended") await contexte.resume();
    if (contexte.state !== "running") return false;
    const t0 = contexte.currentTime + 0.02;
    for (const [freq, debut, duree, volume, forme] of notes) {
      const osc = contexte.createOscillator();
      const gain = contexte.createGain();
      osc.type = forme;
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.0001, t0 + debut);
      gain.gain.exponentialRampToValueAtTime(volume, t0 + debut + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + debut + duree);
      osc.connect(gain).connect(contexte.destination);
      osc.start(t0 + debut);
      osc.stop(t0 + debut + duree + 0.05);
    }
    return true;
  } catch {
    return false;
  }
}
