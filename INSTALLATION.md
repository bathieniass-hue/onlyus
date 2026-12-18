# OnlyUs V0.16.5

Fichiers à envoyer sur GitHub (mêmes chemins) : `sw.js`, `css/style.css`, `js/navigation.js`, `js/ui.js`, `js/profile.js`, `js/main.js`.
Puis « Commit changes », attendre la publication, et toucher « Actualiser » dans l'application (deux fois si besoin).
Aucun changement Supabase.

## Ce qui change
- Retour du téléphone sur l'Accueil : un premier appui affiche en bas « Touchez deux fois pour quitter » (environ 2 s) ; un second appui dans les 2 secondes ferme l'application.
- « Se déconnecter » (Profil et écrans de blocage) ouvre d'abord une fenêtre : Déconnecter / Annuler.
- Inclut la correction V0.16.4 du bouton Retour (garde posée au premier toucher, retour sans création d'entrée).

## Tests
Logique du Retour testée en simulation (jsdom). Aucun test sur vrai téléphone : à faire.
