# OnlyUs V0.16.21 (différentiel, remplace la 0.16.20)

Aucun changement Supabase. Remplace sur GitHub ces 4 fichiers (mêmes dossiers) :

- sw.js
- css/style.css
- js/volet.js
- js/chat.js

À installer par-dessus la 0.16.20. Puis recharge l'app.

## Ce qui change (volets Photos, Épinglés, Stickers de l'accueil de la discussion)
- Glissement : le volet ne change plus de hauteur, il se déplace seulement (transform) : plus de recalcul de la page à chaque mouvement du doigt.
- Ouverture : les petites copies des photos sont créées une à la fois (plus de pic de décodage), et réutilisées ensuite.
- Épinglés et citations : les photos utilisent aussi ces petites copies au lieu de la photo entière.
- Comportement inchangé : à moitié → glisser vers le haut agrandit ; agrandi et en haut du contenu → tirer vers le bas ferme.

## À tester sur téléphone
Ouvrir Photos et Épinglés, glisser le volet (haut, bas, fermeture), défiler la grille, rouvrir le volet (2e ouverture plus rapide).
Pas encore testé sur un vrai téléphone.
