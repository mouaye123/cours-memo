# Déployer la passerelle de correction IA sur Vercel

La correction IA de CoursMemo passe par une petite fonction serverless
(`api/chat.js`) qui garde la clé du fournisseur **côté serveur**. Les utilisateurs
n'ont donc **aucune clé à saisir** : ils activent simplement le consentement dans
Réglages → Correction IA.

> Vercel sert toute l'application : une fois déployée, elle est accessible sur
> `https://cours-memo.vercel.app` et la correction IA y fonctionne automatiquement
> via `/api/chat` (même origine, zéro configuration côté utilisateur).
> `vercel.json` ajoute aussi les en-têtes COOP/COEP pour la transcription
> multi-thread.

## 1. Créer la clé fournisseur (une seule fois, côté propriétaire)

1. Compte gratuit sur <https://console.groq.com> → **API Keys** → créer une clé.
2. Copiez-la (`gsk_…`) : elle ne sera saisie que dans Vercel, jamais dans l'application.

## 2. Importer le dépôt dans Vercel

1. <https://vercel.com/new> → importer `mouaye123/cours-memo`.
2. Framework détecté : **Vite** (grâce à `vercel.json`). Laisser les réglages de build
   par défaut (`npm run build`, dossier `dist`).
3. Ne pas ajouter de variable `VITE_AI_GATEWAY_URL` : sur Vercel, l'application détecte
   le domaine `*.vercel.app` et appelle `/api/chat` en relatif. (Pour un domaine
   personnalisé branché sur Vercel, définir `VITE_AI_GATEWAY_URL=/api/chat` au build
   ou renseigner l'adresse une fois dans Réglages → Correction IA → « Configuration
   avancée ».)

## 3. Variables d'environnement Vercel

Dans **Project Settings → Environment Variables** (Production, et Preview si souhaité) :

| Variable | Obligatoire | Rôle |
|---|---|---|
| `GROQ_API_KEY` | oui | clé Groq (ou `AI_API_KEY` pour un autre fournisseur) |
| `AI_MODEL` | non | défaut : `openai/gpt-oss-120b` |
| `AI_UPSTREAM_URL` | non | défaut : `https://api.groq.com/openai/v1/chat/completions` |
| `ALLOWED_ORIGINS` | non | origines navigateur autorisées, séparées par des virgules (défaut `*`) |

Exemple pour restreindre à l'application en ligne et au développement local :

```
ALLOWED_ORIGINS=https://cours-memo.vercel.app,http://localhost:5173,http://localhost:4173
```

Puis **Redeploy** pour appliquer les variables.

## 4. Vérifier la passerelle

```bash
curl -X POST https://<projet>.vercel.app/api/chat \
  -H "Content-Type: application/json" \
  -d '{"messages":[{"role":"user","content":"Réponds uniquement par le mot OK."}]}'
```

Attendu : HTTP 200 avec une réponse JSON `choices[0].message.content` non vide (le
prompt de correction étant imposé, le modèle répond typiquement `{"segments":[]}` pour
ce message de test — c'est normal ; dans l'application, le bouton « Tester le service »
se contente de vérifier que le service répond).
Si vous obtenez `503` avec « Passerelle non configurée » : la variable `GROQ_API_KEY`
manque ou le projet n'a pas été redéployé. Si vous obtenez `503` avec « Modèle …
indisponible » : le modèle par défaut de Groq a changé ou n'est pas accessible à votre
compte — choisissez un modèle texte de l'onglet *Models* de la console Groq
(aujourd'hui `openai/gpt-oss-120b` ou `openai/gpt-oss-20b`) et mettez-le dans `AI_MODEL`,
puis redéployez. Le modèle par défaut du dépôt est déjà `openai/gpt-oss-120b`.

## 5. Rien à faire pour les utilisateurs

L'application `https://cours-memo.vercel.app` et la passerelle `/api/chat` sont servies
par le même projet : l'adresse est détectée automatiquement. Chaque utilisateur active
seulement le consentement dans **Réglages → Correction IA**.

Si l'application est un jour servie depuis un autre domaine que `*.vercel.app` :
renseigner `https://cours-memo.vercel.app/api/chat` dans Réglages → Correction IA →
« Configuration avancée », ou définir `VITE_AI_GATEWAY_URL` au build.

## Bon à savoir

- **Quotas** : l'offre gratuite Groq est mutualisée entre tous les utilisateurs de la
  passerelle. En cas de dépassement, l'application affiche un message clair (`429`) et
  les corrections déjà appliquées restent enregistrées.
- **Abus** : la passerelle impose le prompt de correction, le modèle et une limite de
  30 requêtes/minute par IP. Pour une exposition publique importante, ajoutez une
  limitation distribuée (Upstash Redis, Cloudflare) ou un code d'accès.
- **Modèle économique futur** : la passerelle est le point unique à faire évoluer
  (quotas par utilisateur, comptes premium, autre fournisseur) sans rien changer à la
  clé côté client — puisqu'il n'y en a pas.
- **Autres fournisseurs** : `AI_UPSTREAM_URL` + `AI_API_KEY` + `AI_MODEL` acceptent tout
  service exposant `POST /chat/completions` (OpenAI, Cerebras, OpenRouter, Ollama…).
