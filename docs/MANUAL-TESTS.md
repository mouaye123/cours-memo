# Tests manuels — CoursMemo v0.1.0

Le micro, un vrai téléphone Android et l'installation PWA ne sont pas
automatisables depuis un agent : ce guide décrit les manipulations à faire à la
main, **dans l'ordre**, et le résultat attendu à chaque étape. Tout ce qui précède
(écran, bibliothèque, édition, PDF, purge, PWA en production) est déjà vérifié
automatiquement — la liste figure en fin de document.

## Aide-mémoire de lancement

```bash
npm install            # déjà fait
npm run dev            # http://localhost:5173
npm run build          # dossier dist/ (PWA + service worker)
npm run preview        # sert dist/ — test hors-ligne en production
```

## 1. Permission micro (positif et négatif)

| Action | Résultat attendu |
|---|---|
| « Enregistrer » → « Lancer l'enregistrement » | Réponse native du navigateur demandant le micro. |
| Autoriser | Écran de session : chronomètre, « REC », voyants d'état. |
| Refuser | Message français clair + astuce (icône cadenas de la barre d'adresse). **Aucun enregistrement caché** : rien ne tourne sans accord. |

## 2. Premier téléchargement du modèle

| Action | Résultat attendu |
|---|---|
| Réglages → « Télécharger / vérifier le modèle » (hors connexion, le bouton affiche l'avertissement) | Bouton passe en « Préparation… », barre de progression nommant chaque fichier (tokenizer, encoder, decoder… ~45 Mo pour Whisper Tiny). |
| Fin | Notification « Modèle prêt — la transcription locale est opérationnelle, même hors ligne. » La barre disparaît, le bouton redevient actif. |

## 3. Enregistrement réel (le test central)

Parler 1 à 2 minutes (ex. lecture d'un article à voix haute, avec des pauses).

| Action | Résultat attendu |
|---|---|
| Pendant la session | Le chronomètre avance ; un segment « apparaît » à l'écran dès chaque fenêtre de parole terminée (segmentation par silence automatique). |
| Pause puis reprise | Le temps de pause n'est pas compté ; l'audio et la transcription reprennent sans trou. |
| Arrêter | Fiche de cours finale : titre auto « Cours du … », durée correcte, tous les segments listés. |
| Annuler la session | Retour à l'accueil ; **aucun** fichier audio ni cours résiduel. |

## 4. Résistance à l'interruption (crash safety)

| Action | Résultat attendu |
|---|---|
| Pendant un enregistrement : recharger la page (ou tuer la PWA) puis revenir | Bannière « Enregistrement interrompu » sur le tableau de bord ; les segments audio déjà consignés sont sauvés, l'app propose de reconstituer le cours. |
| Couper le Wi-Fi avant/pendant la transcription locale | Transcription quand même opérationnelle (moteur 100 % local) ; l'interface passe « Hors ligne » sans bloquer. |

## 5. Bibliothèque et fiche de cours

| Action | Résultat attendu |
|---|---|
| Recherche (titre, matière, contenu des transcriptions) | Filtrage instantané ; état vide honnête si aucun résultat. |
| Renommer un cours | Bouton grisé jusqu'à modification ; après enregistrement, titre mis à jour partout. |
| Corriger un segment | Le texte édité est réellement persisté (IndexedDB) — pas d'illusion locale. |
| Supprimer → confirmer | Modale : « supprimé avec son audio et sa transcription. Action irréversible ». Le cours disparaît, **audio inclus**. |

## 6. Export PDF

| Action | Résultat attendu |
|---|---|
| Fiche de cours → « Exporter en PDF » | Téléchargement d'un A4 : titre, matière, date, durée, transcription horodatée. Les caractères spéciaux (« é », « ≈ », tirets) sont corrects. |

## 7. PWA réelle

| Action | Résultat attendu |
|---|---|
| Chrome Android / Chrome desktop → menus → « Installer l'application » | Icône CoursMemo posée ; lancement plein écran (sans barre d'URL). |
| Serve d'abord `npm run preview` (production), installer, couper le réseau, relancer | L'app démarre sans connexion (précaché Workbox) ; lecture/édition de cours OK. La transcription exige uniquement que le modèle soit déjà téléchargé. |

## 8. Facultatif — moteur distant (consentement explicite)

| Action | Résultat attendu |
|---|---|
| Réglages → « Transcription distante » : URL (OpenAI/Groq/auto-hébergé), modèle, clé limitée | La clé reste dans l'IndexedDB de CE navigateur. Rien n'est envoyé tant que le consentement n'est pas activé. |
| Ré-transcrire un audio via le distant | L'interface affiche l'adresse de service utilisée, avant l'envoi. |

## 8 bis. Facultatif — correction IA de la transcription

| Action | Résultat attendu |
|---|---|
| Réglages → « Correction IA » : choisir Groq (ou OpenRouter/Gemini/Cerebras), coller une clé gratuite, « Tester la connexion » | Badge « Connexion OK » et notification de succès ; la clé reste dans l'IndexedDB de ce navigateur. |
| Activer le consentement, ouvrir un cours transcrit → « Corriger avec l’IA » → confirmer | L'hôte et le modèle destinataires sont affichés ; la progression avance lot par lot ; orthographe, homophones et bavardages hors sujet sont nettoyés ; les corrections sont persistées. |
| Clé invalide / quota atteint / hors ligne | Message français explicite (401/403, 429, réseau/CORS) ; le texte d'origine reste intact et les lots déjà corrigés sont conservés. |

## Déjà vérifié automatiquement (navigateur piloté)

- Écran du shell, les 8 pages, 404 « Page inconnue », aucune erreur de console.
- Bibliothèque : liste, recherche multi-champ, état vide, tri.
- Fiche : rendu, métadonnées, renommage persisté, correction de segment persistée,
  changement de matière persisté.
- Export PDF : fichier réel téléchargé et vérifié.
- Suppression en cascade : audio + transcription + cours → 0 lignes.
- Purge totale (« Effacer toutes les données locales ») : 4 stores à zéro.
- Préparation du modèle : états « Chargement/Préparation » + par-fichier + warm-up + notification finale.
- PWA production : manifest, service worker actif, 16 entrées précachées.
- Démarrage sain / message d'erreur honnête si IndexedDB est inaccessible.
