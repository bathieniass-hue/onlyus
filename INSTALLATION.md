# Installer OnlyUs V0.15.0 sur GitHub

Ce ZIP est cumulatif : il contient tout ce qui a changé depuis le ZIP onlyus-main envoyé au début (V0.13 à V0.15).

1. Décompresser le ZIP sur l'ordinateur ou le téléphone.
2. Sur GitHub, ouvrir le dépôt OnlyUs, à la racine : « Add file » > « Upload files ».
3. Glisser ensemble le dossier `js`, le dossier `css`, `index.html` et `sw.js` (les chemins doivent rester identiques).
   Depuis un téléphone, sans glisser de dossier : ouvrir chaque dossier (`js`, puis `css`) et y envoyer ses fichiers.
4. Ne pas envoyer INSTALLATION.md ni RAPPORT.md (facultatifs).
5. « Commit changes » en une seule fois, attendre la publication, puis toucher « Actualiser » dans l'application.

Fichiers nouveaux : js/navigation.js, js/stickers.js. Aucun fichier à supprimer. Aucun changement Supabase.
En cas de problème : annuler ce commit (« Revert ») rétablit l'ancienne version ; augmenter alors VERSION dans sw.js.
