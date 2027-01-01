# CoursMemo — Plateforme intelligente de transcription de cours

Enregistrez vos cours, obtenez une transcription utilisable, classez, corrigez et exportez
en PDF — **même avec une connexion limitée**. Application PWA React, pensée d'abord pour
les téléphones Android, compatible ordinateur.

> ⚠️ Confidentialité : vos cours ne quittent jamais votre appareil par défaut.
> Les seules transmissions (modèle Whisper au premier lancement, services distants
> facultatifs) sont affichées en clair dans l'interface.

---

## Installation rapide

Prérequis : **Node.js ≥ 20.19** (LTS 22 conseillé).

```bash
npm install
npm run icons      # (re)génère les icônes PWA depuis public/appicon.svg (fournies)
npm run dev        # http://localhost:5173
npm run build      # build de production (dist/)
npm run preview    # sert dist/ avec les en-têtes d'isolation requises
npm run lint       # ESLint
```

Le développement de ce dépôt a utilisé un **Node.js portable v22.23.4** (dossier
`Temp\opencode\tools`), faute d'installation système. Pour un poste de travail pérenne,
installez Node.js depuis [nodejs.org](https://nodejs.org).

### Le micro exige le https (ou localhost)

Les navigateurs n'autorisent `getUserMedia` qu'en contexte sécurisé. En production,
servez l'application en HTTPS (hébergeur statique : Netlify, Pages, VPS + Caddy…).

### En-têtes d'isolation (WebAssembly multi-thread)

`vite.config.mjs` ajoute `COOP: same-origin` + `COEP: credentialless` en dev/preview.
**Chez votre hébergeur**, reproduisez ces en-têtes pour la transcription multi-thread.
Sans eux, l'app fonctionne en mono-thread (plus lent).

---

## Architecture

```
src/
  audio/          capture micro (MediaRecorder + PCM 16 kHz), segmentation,
                  décodage pour retranscription
  transcription/  worker WASM Whisper (transformers.js), client Recognizer,
                  moteur distant OpenAI-compatible
  translation/    adaptateur LibreTranslate-compatible (désactivé si non configuré)
  database/       IndexedDB (idb) : cours, segments audio, audio finalisé, réglages
  services/       PDF (jsPDF), quota de stockage, correction IA du texte
  hooks/          Session d'enregistrement transversale, réglages, toasts, en ligne,
                  installation PWA, retranscription différée, correction IA
  components/     Shell (nav mobile/desktop), modales, transcription éditable, lecteur…
  pages/          Accueil, Enregistrement, Transcription en direct, Mes cours,
                  Détail cours, Traduction, Paramètres
  utils/          formatage (fr), constantes, nettoyage texte
```

Principes :
- **Local-first** : lisez, modifiez, exportez sans réseau. La PWA (Workbox) précache
  l'app ; le modèle Whisper téléchargé une fois reste utilisable hors ligne.
- **Statuts honnêtes** : l'app n'affiche jamais « fonctionne hors ligne » tant que le
  modèle n'est pas réellement prêt (`non téléchargé → téléchargement X % → prêt`).
- **Moteurs interchangeables** : `RecognizerClient` expose `init/transcribe`; un
  adaptateur local (aujourd'hui ONNX/WASM) peut être remplacé par un build
  whisper.cpp/WASM sans toucher à l'UI.

### Pourquoi pas whisper.cpp immédiat ?

whisper.cpp n'a pas de distribution WASM npm maintenue (il faut chaîne Emscripten
personnelle). L'application utilise la voie testée par les démos officielles
(Whisper sur ONNX Runtime = même usage WebAssembly). L'abstraction moteur permettra de
changer d'adaptateur quand un build whisper.cpp-WASM devra être intégré.

### Formats audio et interruptions

- MediaRecorder : webm/opus (Chrome/Android), mp4 (Safari) — segments ~2 s écrits
  **immédiatement** dans IndexedDB.
- Pause/reprise : `MediaRecorder.pause/resume` + purge du tampon de transcription.
- Crash / fermeture forcée : à la réouverture, l'accueil propose de **reconstituer**
  l'enregistrement à partir des segments déjà sauvés.

## En ligne

L'app est publiée automatiquement sur **https://mouaye123.github.io/cours-memo/**
à chaque push sur `main` (GitHub Actions, `.github/workflows/deploy.yml`).

Installable comme PWA (Chrome/Edge → « Installer CoursMemo ») et utilisable hors
ligne une fois le modèle Whisper téléchargé. Note honnête : GitHub Pages ne sert
pas les en-têtes COOP/COEP, la transcription y tourne donc en **mono-thread WASM**
(Whisper Tiny et Base restent réactifs ; Small est plus lent). En local
(`npm run dev`), l'isolation multi-thread est active.

## Configuration (facultative)

Voir `docs/CONFIGURATION.md` : transcription distante (OpenAI/Groq/perso), **correction
IA de la transcription** via une passerelle Vercel gratuite (`api/chat.js`, clé
fournisseur côté serveur — **aucune clé à saisir pour les utilisateurs**) et traduction
LibreTranslate. Guide de déploiement : `docs/VERCEL.md`. Aucun compte n'est requis pour
utiliser l'application : elle est 100 % locale par défaut, et rien n'est envoyé sans
consentement explicite.

## Tests manuels

`docs/MANUAL-TESTS.md` — checklist pas à pas pour le micro, l'Android réel, la PWA
installée et le mode hors ligne (ce qu'un agent ne peut pas automatiser).

## Feuille de route

`docs/ROADMAP.md` — v0.2 export/import local, v0.3 traduction locale,
v0.4 résumés IA.

## Enregistrement responsable

L'application n'enregistre personne à son insu : la session démarre **après**
l'autorisation explicite du micro, avec un état visible en permanence.
Le rappel légal figure sur l'écran d'enregistrement.
