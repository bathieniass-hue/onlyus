// la bulle « … » (affichage seul).
export function creerBulle() {
  const bulle = document.createElement("ul");
  bulle.className = "msgs ecrit";
  bulle.hidden = true;
  bulle.innerHTML = '<li class="msg autre"><div class="bulle" role="status" aria-label="Votre moitié écrit"><i></i><i></i><i></i></div></li>';
  return bulle;
}
