# OnlyUs V0.11 : clavier iPhone corrigé + photos dans la discussion (façon WhatsApp)

## 1. Supabase (une seule fois)
Ouvrir Supabase > SQL Editor > New query, coller le contenu de `supabase/chat_photos.sql`, cliquer Run.
Il ajoute 3 colonnes à `messages`, crée le bucket privé `chat-photos` et ses droits.
Tant que ce n'est pas fait, la discussion reste en texte seul et l'envoi d'une photo affiche « Les photos ne sont pas encore activées ».

## 2. Site : copier ces fichiers (mêmes chemins), puis publier
- sw.js
- css/style.css
- js/main.js, js/chat.js, js/pieces.js, js/emoji.js, js/local-db.js, js/ui.js
- js/photos.js (nouveau), js/viewport.js (nouveau)
- supabase/chat_photos.sql (nouveau, à garder pour mémoire)

Les téléphones se mettent à jour seuls (cache : onlyus-v0.11.0).

## Ce qui change
**Clavier iPhone**
- La page occupe exactement la zone visible (js/viewport.js) : plus d'en-tête coupé, de bande vide ni de saut à l'ouverture du clavier.
- Passage clavier <-> emojis / pièces jointes : le panneau reste jusqu'à l'arrivée du clavier, la barre de saisie ne « tombe » plus puis remonte.
- Champ de saisie à 16 px : iOS ne zoome plus au toucher.

**Photos**
- Barre de saisie, à droite du champ : trombone (Photo / Fichier), icône Photos (galerie, plusieurs photos possibles), icône appareil photo (masquée pendant que l'on écrit, comme WhatsApp).
- Aperçu plein écran avant l'envoi : légende par photo, vignettes, retirer une photo.
- La photo est réduite (1600 px) et envoyée en JPEG (~300 Ko). Elle s'affiche DANS la discussion, avec heure et coches (envoyé / distribué / lu), sans légende l'heure se pose sur la photo.
- Toucher une photo : plein écran, enregistrer / partager (iPhone : « Enregistrer l'image »), corbeille.
- Appui long (ou corbeille de la visionneuse) : sélection comme un message. Répondre, épingler et supprimer fonctionnent. « Supprimer pour tout le monde » retire aussi le fichier du serveur ; « pour moi » la masque sur ce téléphone.
- Les photos reçues sont gardées sur l'appareil (visibles hors connexion). Dans l'accueil et les notifications, une photo sans légende apparaît comme « 📷 Photo ».
- Documents (PDF, DOCX, XLSX, PPTX, TXT) : transfert temporaire inchangé.

## À tester sur téléphone (non testé sur vrai appareil)
- iPhone (Safari et application installée) : ouverture / fermeture du clavier, passage clavier <-> emojis <-> pièces jointes, légende dans l'aperçu.
- Envoi d'une photo en mode avion : elle reste en attente tant que l'application est ouverte et part au retour du réseau ; si l'application est fermée avant, elle est perdue et il faut la renvoyer.
- Android : appareil photo, plusieurs photos, enregistrement.
