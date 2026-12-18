# OnlyUs V0.16.9 (cumulatif depuis la 0.16.3)

Fichiers à envoyer sur GitHub (mêmes chemins) :
`sw.js`, `css/style.css`, `js/navigation.js`, `js/ui.js`, `js/profile.js`, `js/main.js`, `js/chat.js`, `js/photos.js`,
`js/pieces.js`, `js/selecteur-photos.js`.
Puis « Commit changes », attendre la publication, et toucher « Actualiser » dans l'application (deux fois si besoin).
Aucun changement Supabase.

## Nouveautés de cette version
- Une SEULE visionneuse de photos (js/photos.js) pour toute l'application : discussion (envoyées et reçues), bloc « +N »,
  galerie « Photos » du haut, écran « Photos » du champ de saisie.
- Balayer vers la gauche / la droite : photo suivante / précédente (toutes les photos de la discussion, de la plus ancienne
  à la plus récente). Balayer vers le haut ou le bas : ferme la photo.
- Nouveau bouton « Renvoyer » (flèche) dans la barre du haut : la photo repart comme un nouveau message, avec l'aperçu
  pour ajouter une légende.
- Le numéro de la photo (ex. 3 / 25) s'affiche sous le nom.

## Tests
Visionneuse testée en simulation (balayages, répondre, renvoyer, supprimer). Aucun test sur vrai téléphone.
