# OnlyUs V0.16.4 — bouton Retour du téléphone

Fichiers à envoyer sur GitHub (mêmes chemins) : `sw.js`, `js/navigation.js`, `js/ui.js`.
Puis « Commit changes », attendre la publication, et toucher « Actualiser » dans l'application (deux fois si besoin).

Aucun changement Supabase. Rien d'autre à modifier.

## Ce qui change
- La garde de l'historique est posée au premier toucher de l'écran (et non plus au lancement).
- Après un Retour, l'application revient sur son entrée existante au lieu d'en recréer une
  (Chrome/Android ignore au bouton Retour les entrées créées sans toucher : cause probable des retours irréguliers).
- L'écran affiché est mémorisé tout de suite, pas après coup (Retour rapide depuis un message).
- Règle inchangée : message → discussion → accueil ; sous-page du profil → profil → accueil ; panneaux et clavier d'abord.

## Tests
Logique testée en simulation (jsdom) : OK. Aucun test sur vrai téléphone : à faire (Android et iPhone).
