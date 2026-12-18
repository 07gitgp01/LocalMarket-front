# LocalMarket — la marketplace des producteurs du Burkina Faso 🇧🇫

LocalMarket connecte les producteurs, coopératives et artisans locaux avec les consommateurs. Une boutique en ligne par vendeur, un paiement par mobile money (Orange Money, Moov Money, Wave) ou à la livraison, et un suivi de commande de bout en bout.

| Dépôt | Rôle |
|---|---|
| `LocalMarket-front` (ce dépôt) | Application Angular 20 (PWA). Contient aussi l'orchestration Docker de toute la stack. |
| `LocalMarket-back` | API FastAPI + PostgreSQL en monolithe modulaire. Voir son README. |

Les deux dépôts doivent être **côte à côte** dans le même dossier parent :

```
LocalMarket/
├── LocalMarket-front/
└── LocalMarket-back/
```

## Lancer toute la stack avec Docker

Prérequis : Docker Desktop (ou Docker Engine + Compose v2).

```bash
cd LocalMarket-front
cp .env.example .env          # facultatif en local : les valeurs par défaut fonctionnent
docker compose up --build
```

| Service | URL |
|---|---|
| Application | http://localhost:8080 |
| API (via le front) | http://localhost:8080/api/v1 |
| Documentation API | http://localhost:8080/api/v1/docs |
| API en direct | http://localhost:8000 |

La stack comprend 4 conteneurs :

- `web` : nginx qui sert l'application Angular et relaie `/api` vers l'API ;
- `api` : FastAPI ;
- `db` : PostgreSQL 16 ;
- `redis` : le cache.

Au premier démarrage, l'API applique les migrations Alembic puis charge les **données de démonstration** (`SEED_DEMO_DATA=true`).

### Comptes de démonstration

Tous les comptes ont le mot de passe `Password123!`.

| Rôle | E-mail |
|---|---|
| Administrateur | `admin@localmarket.bf` |
| Vendeur | `user5@localmarket.bf` (Coopérative Wend Panga) |
| Client | `user2@localmarket.bf` |

**Paiement en mode sandbox :**

- **Orange Money / Moov Money :** saisissez n'importe quel numéro, puis le code OTP `123456`.
- **Échec simulé :** un numéro qui se termine par `0000` simule un solde insuffisant.

### Commandes utiles

```bash
docker compose logs -f api                                      # logs JSON de l'API
docker compose exec api python -m scripts.seed --reset          # recharger les données de démo
docker compose exec db psql -U localmarket                      # console SQL
docker compose down -v                                          # tout arrêter et effacer les données
```

## Développer le front

Prérequis : Node.js 20 et une API qui tourne sur `http://localhost:8000`. Pour la lancer :

- avec Docker : `docker compose up api` ;
- sans Docker : suivre le README du backend.

```bash
npm ci
npm start              # http://localhost:4200
```

En développement, `ng serve` relaie `/api` vers `http://localhost:8000` (voir `proxy.conf.json`). En production, c'est nginx qui le fait (voir `nginx.conf`). Le front appelle donc toujours l'API en relatif (`/api/v1`), et il n'y a ni CORS ni URL d'API à configurer au build.

| Commande | Effet |
|---|---|
| `npm start` | Serveur de développement |
| `npm run build` | Build de production (`dist/local-market/browser`) |
| `npm test` | Tests unitaires (Karma, mode watch) |
| `npm run e2e` | Tests de bout en bout (Playwright) |
| `docker compose up --build` | Stack complète |

## Tests

### Tests unitaires (Karma + Jasmine)

Prérequis : Google Chrome. Si Karma ne le trouve pas, indiquez son chemin dans `CHROME_BIN`
(Windows : `C:\Program Files\Google\Chrome\Application\chrome.exe`).

```bash
npx ng test --no-watch --browsers=ChromeHeadless   # une passe, sans interface
npm run test:ci                                     # idem avec ChromeHeadlessCI (--no-sandbox, pour la CI / Docker)
npm test                                            # mode watch, navigateur visible
```

Les specs (`src/**/*.spec.ts`) couvrent le cœur applicatif, sans serveur (`HttpTestingController`) :

| Spec | Ce qui est vérifié |
|---|---|
| `core/services/api.service.spec.ts` | `toHttpParams` (valeurs vides ignorées, tableaux joints), `isApiUrl` (jamais de domaine tiers) |
| `core/interceptors/http.interceptor.spec.ts` | jeton envoyé seulement à l'API, 401 → refresh unique puis rejeu, échec du refresh (dont `token_reused`) → déconnexion, toasts et `SKIP_ERROR_TOAST`, `apiErrorMessage` (0, 429 + `Retry-After`, 5xx, message API) |
| `core/services/auth.service.spec.ts` | stockage / restauration de session, session expirée nettoyée, refresh concurrent mutualisé, `/auth/logout`, `changePassword`, rôle jamais repris d'un cache falsifié |
| `core/services/cart.service.spec.ts` | panier invité (localStorage), mises à jour optimistes + rollback, fusion à la connexion (`/cart/merge`), bornes de stock / `maxOrder` |
| `shared/components/image-uploader` | type / taille / maximum, progression, `valueChange`, réordonnancement, suppression serveur des envois non enregistrés |
| `shared/components/payment-flow` | OTP, échec et réessai, opérateur sans OTP, sondage Wave (arrêt sur succès, délai de 3 min, destruction) |

Données de test partagées : `src/testing/auth-fixtures.ts`.

### Tests de bout en bout (Playwright)

Prérequis :

- la **stack Docker lancée** avec la limitation de débit désactivée (les tests créent des comptes et se connectent souvent) :

  ```bash
  RATE_LIMIT_ENABLED=false docker compose up -d --build          # bash
  $env:RATE_LIMIT_ENABLED='false'; docker compose up -d --build  # PowerShell
  ```

- Google Chrome installé (`channel: 'chrome'` : aucun navigateur Playwright à télécharger) ;
- les données de démonstration (comptes ci-dessus, paiements en sandbox).

```bash
npm run e2e                                   # tous les scénarios, projets desktop (1366×900) et mobile (390×844)
npx playwright test --project=mobile          # un seul projet
npx playwright test e2e/checkout.spec.ts      # un seul fichier
E2E_BASE_URL=https://recette.example npm run e2e   # autre environnement
npm run e2e:report                            # rapport HTML (e2e/.report, ignoré par git)
```

Les sessions sont ouvertes par l'API (`/auth/login`, une fois par worker et par rôle) puis injectées dans le
localStorage (`lm.accessToken`, `lm.refreshToken`, `lm.user`) : voir `e2e/support/fixtures.ts`. Chaque scénario crée
ses propres données (client, boutique ou produit horodatés) et peut être rejoué indépendamment des autres.

| Fichier | Scénario |
|---|---|
| `visitor.spec.ts` | recherche « mil » → fiche produit → panier invité, compteur du panier |
| `checkout.spec.ts` | commande en 4 étapes avec paiement à la livraison → « Mes commandes » ; Orange Money avec OTP faux puis `123456` → commande payée |
| `vendor-onboarding.spec.ts` | inscription vendeur → boutique en attente → approbation admin → boutique publique |
| `vendor.spec.ts` | création d'un produit avec photo téléversée ; progression d'une commande jusqu'à « Livrée » |
| `mobile.spec.ts` | barre de navigation basse, absence de débordement horizontal sur les pages clés (390 px et 360 px) |
| `pilot-payments.spec.ts` | pilote : Wave (solde insuffisant avec un numéro finissant par `0000`, réessai, paiement repris depuis le détail) ; espèces (livraison = encaissement, annulation client qui rend le stock) |
| `roles.spec.ts` | visiteur renvoyé à la connexion puis au tunnel ; accès refusés client/vendeur ; cloisonnement des commandes par l'API |
| `network.spec.ts` | API lente (pas de double commande), coupure réseau puis « Réessayer », 3G < 5 s et budget de 250 Ko (build de production seulement), aucune ressource tierce |

Les scénarios marqués `test.fail` décrivent un défaut connu : ils passent tant que le défaut existe et signalent
« expected to fail but passed » quand il est corrigé, il faut alors retirer la marque. Les mesures 3G et de poids
sont ignorées sur `ng serve` : lancez-les contre le build de production (stack Docker).
| `a11y.spec.ts` | audit axe (WCAG 2 A/AA) : aucune violation « serious » ou « critical » sur accueil, catalogue, fiche produit, connexion, panier |

Effets de bord sur la base de démo : chaque passage crée des comptes `e2e.*@example.com`, une boutique
« Boutique E2E … » et quelques commandes (le stock des produits du vendeur de démo baisse d'une unité par commande).
`docker compose exec api python -m scripts.seed --reset` remet les données à zéro.

## Architecture du front

```
src/app/
├── core/
│   ├── guards/         auth, rôle, vendeur
│   ├── interceptors/   JWT + refresh automatique, gestion uniforme des erreurs
│   └── services/       un service par domaine de l'API (auth, products, vendors, orders,
│                       payments, cart, wishlist, regions, users, inbox, statistics)
├── layouts/            main-layout (header, footer), auth-layout
├── modules/            home, products, cart, checkout, orders, profile, auth,
│                       regions, vendors (annuaire, boutique, espace vendeur), admin
└── shared/             composants réutilisables et modèles (contrats de l'API)
```

**Principes :**

- **Le serveur fait autorité** : prix, totaux, stock et droits sont calculés et vérifiés par l'API. Le front n'envoie que des intentions, par exemple les quantités et l'adresse pour une commande.
- **État :** les signaux Angular portent l'état ; les mises à jour du panier et des favoris sont optimistes puis réconciliées avec la réponse de l'API.
- **Session :** le JWT est rafraîchi automatiquement. Le profil est revalidé par `/auth/me` au démarrage, et le rôle n'est jamais lu depuis le stockage local.
- **Pagination côté serveur** partout (`Page<T>`).

## Design system

- **Tokens** : `src/styles/_tokens.scss` est la seule source des couleurs, de la typographie, des espacements, des rayons, des ombres et des durées d'animation.
  - Le vert vient du drapeau, la terre cuite du Faso Dan Fani et l'or de l'étoile.
  - Tous les textes respectent un contraste WCAG AA.
- **Composants globaux** : `src/styles.scss`. On y trouve notamment `.btn-*`, `.card`, `.badge-*`, `.status-pill`, `.chip`, `.price`, `.skeleton` et les animations `.animate-in`, `.stagger`, `.pop`.
- **Angular Material** est thémé sur les tokens.
- **Tailwind** sert pour la mise en page (preflight désactivé). Ses couleurs `primary`, `accent`, `ink`… sont reliées aux tokens.
- **Back-offices vendeur et admin** : ils partagent la même coque, `shared/components/back-office`.
- **Mobile d'abord** :
  - barre de navigation basse sous 768 px ;
  - cibles tactiles d'au moins 44 px ;
  - aucun débordement horizontal, de 360 px à 1366 px.
- **Accessibilité** : focus clavier visible, lien d'évitement, `aria-*` sur les boutons-icônes et les zones dynamiques. Les animations sont désactivées si le système le demande (`prefers-reduced-motion`).
- **Règle** : pas de couleur codée en dur dans les composants, tout passe par `var(--…)`.

## Déploiement

L'image `web` (nginx) et l'image `api` sont autonomes et configurées par variables d'environnement (voir `.env.example` dans chaque dépôt). En production :

- définir `ENVIRONMENT=production`. L'API refuse alors de démarrer avec des secrets de développement.
- définir des valeurs fortes pour `JWT_SECRET`, `PAYMENT_WEBHOOK_SECRET` et `POSTGRES_PASSWORD`.
- définir `SEED_DEMO_DATA=false`.
- placer un reverse proxy TLS (Traefik, Caddy, load balancer cloud) devant `web`.

L'audit initial et la feuille de route sont dans [AUDIT.md](AUDIT.md).
