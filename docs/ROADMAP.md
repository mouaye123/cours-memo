# Feuille de route

## v0.1 — Fondations locales (fait)

- Enregistrement complet (start/pause/reprise/stop, segments persistés, reprise après crash).
- Transcription locale **réelle** : Whisper (transformers.js/ONNX WASM) dans un Web Worker,
  fenêtrage par détection de silence, horodatages, sauvegarde progressive segment par segment.
- Transcription différée locale d'un audio existant (tranches de 60 s).
- Transcription distante OpenAI-compatible (consentement + affichage de l'hôte).
- Bibliothèque : recherche plein texte, matières, tri, édition de segments, suppression
  en cascade, PDF A4 paginé.
- PWA : manifest + service worker (autoUpdate), icônes générées, off-line shell,
  prompt d'installation réel.
- Réglages : modèle local (téléchargement/vérification avec progression), langue,
  thème, statistiques de stockage, purge totale, persistance renforcée.
- Traduction via instance LibreTranslate-compatible configurée explicitement.

## v0.2 — Export / import local

- Export/import local (JSON ou archive téléchargée manuellement), sans compte ni cloud.
- Restauration d'une sauvegarde sur un autre appareil.

## v0.3 — Traduction locale

- Argos Translate (WASM) ou NLLB-mini via transformers.js, modèles téléchargeables
  et retenus en cache, même principe de statut honnête que Whisper.
- Traduction segment par segment dans la fiche du cours (bilingue côte à côte).

## v0.4 — Résumé intelligent

- ✅ Déjà livré : **correction IA de la transcription** via une passerelle serverless
  (Vercel, `api/chat.js`, clé fournisseur côté serveur : aucune clé pour l'utilisateur),
  qui corrige orthographe, homophones et termes techniques et retire les bavardages
  hors sujet. Point d'entrée naturel pour un futur modèle économique (quotas, premium).
- Extraction locale : mots-clés fréquences+TP-IDF, listes de définitions
  (« signifie », « est défini comme »…).
- Résumé par LLM **local** léger (extractions) ou service distant configuré
  (même politique de consentement).
- Bulletin de cours exportable : résumé, idées clés, définitions, questions d'auto-évaluation.

## Limites connues (honnêteté technique)

- Transcription **live** pendant l'enregistrement : le téléphone doit rester écran allumé
  ( restrictions WebAudio sur Android quand l'écran s'éteint) ; l'audio continue d'être
  enregistré une fois le modèle prêt, les segments perdus sont signalés.
- Whisper-tiny : qualité moyenne en français pour les cours techniques — base/small
  recommandés si l'appareil le permet.
- MédiaRecorder indisponible sur très vieux Safari : transcription live sans fichier audio.
- Multi-thread WASM nécessite les en-têtes COOP/COEP chez l'hébergeur.
