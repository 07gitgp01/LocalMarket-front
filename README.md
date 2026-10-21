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
| `npm test` | Tests unitaires (Karma) |
| `docker compose up --build` | Stack complète |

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
