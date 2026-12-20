# Démo en ligne gratuite : Netlify (site) + Render (API et base)

But : un lien à ouvrir dans un navigateur pour tester LocalMarket, sans serveur à payer.

```
Navigateur ──▶ Netlify (site Angular) ──/api, /media──▶ Render (API FastAPI) ──▶ Render PostgreSQL
```

Le site appelle l'API en relatif (`/api/v1`) comme en production : Netlify relaie ces chemins vers Render
(fichier `_redirects` généré au build par `deploy/netlify/write-redirects.mjs`).

## 1. Render : l'API et la base (≈ 10 min)

1. Sur [dashboard.render.com](https://dashboard.render.com) : **New** → **Blueprint**.
2. Choisir le dépôt **LocalMarket-back** (autoriser l'accès GitHub si Render le demande), branche `main`.
3. Render lit `render.yaml` et propose **localmarket-api** (web, Free) et **localmarket-db** (PostgreSQL, Free).
   Il demande deux valeurs : mettre pour l'instant `https://example.com` dans **FRONTEND_URL** et **CORS_ORIGINS** (on les corrige à l'étape 3).
4. **Apply**. Le premier déploiement prend 5 à 10 min (construction de l'image, migrations, données de démo).
5. Copier l'adresse du service **localmarket-api**, en haut de sa page (ex. `https://localmarket-api.onrender.com`).
   Vérifier `https://…onrender.com/health` : la page doit afficher `"status":"ok"`.

## 2. Netlify : le site (≈ 5 min)

1. Sur [app.netlify.com](https://app.netlify.com) : **Add new project** → **Import an existing project** → **GitHub** → **LocalMarket-front**.
2. Netlify lit `netlify.toml` : ne rien changer à la commande de build ni au dossier de publication.
3. Dans **Environment variables** (avant de lancer, ou ensuite dans *Project configuration → Environment variables*) :
   ajouter **API_URL** = l'adresse Render copiée à l'étape 1.5.
4. **Deploy**. Noter l'adresse du site (ex. `https://localmarket-demo.netlify.app`). Le nom peut se changer dans
   *Project configuration → Change project name*.

## 3. Relier les deux

Sur Render, service **localmarket-api** → **Environment** : remplacer `https://example.com` par l'adresse Netlify
dans **FRONTEND_URL** et **CORS_ORIGINS**, puis **Save, rebuild and deploy**.

## Tester

- Ouvrir l'adresse Netlify. Comptes de démo (mot de passe `Password123!` pour tous) :
  `admin@localmarket.bf` (administrateur), `user5@localmarket.bf` (vendeur), `user2@localmarket.bf` (client).
- Paiements simulés : code OTP `123456`.

## Limites de l'offre gratuite

- **Mise en veille** : l'API s'endort après 15 min sans visite. Le premier chargement après une pause peut afficher
  une erreur ou une liste vide : attendre une minute et recharger. Astuce avant une présentation : ouvrir
  `https://…onrender.com/health` une minute avant.
- **Images téléversées** : le disque de Render est effacé à chaque redémarrage. Les images de démo sont recréées
  automatiquement, mais une photo ajoutée par un testeur disparaît.
- **Base gratuite** : elle expire 30 jours après sa création. Pour continuer, la recréer (les données de démo se
  rechargent seules) ou passer à une offre payante.
- Pas de vrais paiements ni d'e-mails envoyés : `PAYMENT_MODE=sandbox`.
