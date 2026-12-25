// V0.19.67 : la bulle « … » (affichage seul, partagée avec la page d'essai test-ecrit.html).
export function creerBulle() {
  const bulle = document.createElement("ul");
  bulle.className = "msgs ecrit";
  bulle.hidden = true;
  bulle.innerHTML = '<li class="msg autre"><div class="bulle" role="status" aria-label="Votre moitié écrit"><i></i><i></i><i></i></div></li>';
  return bulle;
}
