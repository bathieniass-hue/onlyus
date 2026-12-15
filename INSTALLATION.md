# OnlyUs V0.10.8 : sélecteur d'emojis façon WhatsApp

Aucun changement Supabase. Copier ces fichiers dans le site (mêmes chemins), puis publier :

- sw.js
- css/style.css
- js/chat.js
- js/emoji.js
- js/ui.js

Les téléphones se mettent à jour seuls (nouvelle version du cache : onlyus-v0.10.8).

## Ce qui change
- Icône « autocollant » (visage + coin décollé) à la place du smiley ; elle devient une icône « clavier » quand le panneau est ouvert.
- Toucher l'icône : le clavier se masque, le panneau d'emojis prend sa place sous la barre de saisie (qui ne bouge pas).
- Emojis en liste verticale continue, par sections : Récents, Émoticônes et personnes, Animaux et nature, Nourriture et boissons, Activités, Voyages et lieux, Objets, Symboles, Drapeaux.
- Barre d'icônes en trait vectoriel en bas (touche = aller à la section) + touche « effacer ».
- Le panneau reste ouvert après un emoji ou un envoi. Toucher le champ ou l'icône clavier = retour au clavier.
- Hauteur du panneau = hauteur du clavier de l'appareil (mesurée à la première ouverture du clavier, 300 px par défaut).

## À tester sur téléphone (non testé sur vrai appareil)
iPhone et Android : masquage du clavier sans saut de la barre de saisie, retour au clavier, hauteur du panneau.
