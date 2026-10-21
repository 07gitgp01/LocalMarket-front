# Audit technique — LocalMarket

> Date : 21/10/2026 · Périmètre : dépôt `LocalMarket-front` (Angular + mock json-server)
> Objectif : passer d'un prototype de démonstration à une marketplace nationale (Burkina Faso), puis multi-pays.

---

## 1. Synthèse

LocalMarket a une **vitrine réussie** : l'accueil, le catalogue et le détail produit ont une identité claire, des maquettes soignées, et la PWA est amorcée. Derrière, c'est **un prototype** :

- **Pas de backend.** json-server sert un fichier JSON. La connexion ne vérifie pas le mot de passe, le « jeton » est du base64 non signé, et `GET /users` expose les hachages de mots de passe.
- **Toute la logique métier est côté client.** Prix, totaux, numéro de commande, `userId` (avec repli sur `|| 1`), statuts et droits sont calculés dans le navigateur. Un utilisateur peut donc fixer son prix, se donner le rôle admin (localStorage) ou lire la commande de n'importe qui.
- **Beaucoup d'écrans sont factices.** Profil, adresses, mot de passe oublié, vérification e-mail, support vendeur, statistiques admin (`Math.random()`, valeurs en dur) : l'enregistrement est simulé par `setTimeout`. Le paiement n'existe pas.
- **Le routage est cassé par endroits.** Toutes les sous-pages du profil et de l'admin aboutissent en 404, et il n'existe aucun formulaire de création ou d'édition de produit pour les vendeurs.
- **La base UI est fragile.** Angular Material, PrimeNG 16 (incompatible avec Angular 20), PrimeFlex et des classes « Tailwind » coexistent alors que Tailwind n'est pas installé. On compte 1 395 couleurs codées en dur et aucun design token utilisé dans les composants.

**Verdict.** Le front est récupérable : les modèles sont bien typés, les composants sont standalone, les signaux sont en place et le lazy loading est fait. En revanche, il faut **reconstruire le backend** et **réaligner le front** sur de vrais contrats d'API. Ce chantier est l'objet des étapes 2 à 5.

| Domaine | État | Note |
|---|---|---|
| Backend / API | Mock json-server, sans sécurité | 🔴 0/5 |
| Sécurité | Rôle lu dans le localStorage, pas de JWT, IDOR sur les commandes, XSS sur la carte | 🔴 1/5 |
| Logique métier | Totaux, stock et statuts calculés côté client | 🔴 1/5 |
| Architecture front | Standalone + lazy loading + signaux, mais services couplés aux particularités de json-server | 🟠 3/5 |
| Qualité de code | Gros templates inline, environ 80 `any`, abonnements jamais libérés, doublons | 🟠 2/5 |
| UI / design system | Joli mais incohérent : 4 palettes, 3 bibliothèques UI | 🟠 2/5 |
| Accessibilité | 4 `aria-label` pour 44 boutons-icônes, aucun `focus-visible`, contrastes insuffisants | 🔴 1/5 |
| Build / CI / déploiement | La prod embarque l'environnement de dev, `dist/` a un mauvais chemin, la CI échoue | 🔴 1/5 |

---

## 2. État des lieux

### 2.1 Structure

```
LocalMarket-front/
├── src/app/
│   ├── core/        guards (auth, role, vendor), interceptor, 15 services
│   ├── layouts/     main-layout (header, footer), auth-layout
│   ├── modules/     home, products, cart, checkout, orders, profile, auth,
│   │                regions, vendors (+ dashboard), admin
│   └── shared/      13 composants, 9 fichiers de modèles
├── mock-server/     server.js (json-server), db.json (10 780 lignes), scripts Python de génération
├── db.json          {} ← fichier orphelin
├── Dockerfile, nginx.conf, docker-compose.yml (front + mock)
└── 6 fichiers .md de suivi (PROGRESSION, SETUP_COMPLETE, PROMPT2_COMPLETE…)
```

- **Volume :** environ 26 000 lignes de TypeScript, avec tous les templates et styles **inline**. Les fichiers les plus lourds sont `regions` (1 294 lignes), `product-detail` (1 040), `product-list` (942) et `cart` (854).
- **Build :** compile en développement en 90 s. L'*initial bundle* fait 3,87 Mo en dev et `styles.css` 726 Ko, dont PrimeFlex 433 Ko et 3 thèmes globaux.

### 2.2 Le mock actuel (`mock-server/server.js`)

| Route | Comportement |
|---|---|
| `POST /api/auth/login` | Cherche l'e-mail **sans vérifier le mot de passe** et renvoie `base64(JSON)`. |
| `POST /api/auth/register` | Accepte n'importe quel `role`, y compris `admin`. |
| `GET /api/products/search` | Filtres q, category, prix, vendorId, featured ; jointure vendeur en mémoire. |
| `GET /api/stats` | Compteurs globaux. |
| `/api/<collection>` | CRUD json-server brut sur users, products, vendors, orders, regions, cart, reviews, wishlist et notifications. |

Un délai artificiel d'1 s est ajouté à chaque requête, et `DELETE /vendors/:id` supprime en cascade les produits du vendeur.

**Données de démo :** 30 utilisateurs, 13 régions, 10 catégories, 10 vendeurs, 120 produits, 64 commandes, 150 avis, 42 favoris et 30 notifications. Elles ont plusieurs incohérences :

- les vendeurs n'ont ni `status`, ni `email`, ni `phone` ;
- le `regionId` des vendeurs contredit `location.region` ;
- les lignes de commande n'ont pas de `productName` et les adresses n'ont pas de `fullName`.

### 2.3 Dépendances

| Paquet | Constat |
|---|---|
| `primeng@16` | Requiert Angular 16 et zone.js 0.13. **Conflit de peer dependency** : seule sa CSS est utilisée. |
| `ngx-toastr@20.0.5` | Requiert Angular 21. **Conflit.** Sa CSS n'est jamais importée, donc les toasts s'affichent sans style. |
| `primeflex`, `primeicons` | CSS seulement ; `primeicons` n'est jamais utilisé. |
| Tailwind | **Absent**, alors que 24 fichiers utilisent ses classes. Seules celles que PrimeFlex reproduit fonctionnent. |
| Non utilisés | `ngx-spinner`, `ng2-charts`, `chart.js`, `swiper`, `jwt-decode`, `lodash-es`, `ngx-image-zoom`, `ngx-pagination`, `@angular/localize`, `platform-browser-dynamic`. |
| `@angular/animations` | `provideAnimations()` est déprécié depuis la v20.2. |

Sans `.npmrc legacy-peer-deps`, `npm ci` risque l'erreur `ERESOLVE` en CI et dans Docker.

---

## 3. Problèmes identifiés

### 🔴 P0 — Bloquants (sécurité, intégrité, fonctionnement)

1. **Authentification fictive.** Le mot de passe n'est pas vérifié et le jeton n'est pas signé. Les guards lisent le rôle dans `localStorage.user` : il suffit de modifier le localStorage pour obtenir l'admin. Aucune vérification d'expiration, aucun refresh, `jwt-decode` n'est pas utilisé.
2. **Hachages de mots de passe exposés** par `GET /users`.
3. **IDOR.** `/orders/:id` est lisible par tout utilisateur connecté, et `GET /cart` renvoie le panier de **tous** les utilisateurs.
4. **Commande calculée côté client** (`checkout.component.ts:521-545`) : prix, total, `orderNumber`, `userId || 1`, statut. Le stock n'est pas décrémenté, ce qui permet la survente.
5. **Paiement inexistant.** `processPayment` n'est qu'un `setTimeout` jamais appelé. Moov Money et la carte sont affichés mais pas proposés.
6. **Vendeurs mélangés.** `vendorId = user.vendorId || 1` alors que le login ne renvoie pas `vendorId` : **tous les vendeurs voient les données du vendeur n°1**. Un vendeur peut aussi annuler une commande multi-vendeurs entière.
7. **Inscription vendeur perdue.** `shopName` et `taxId` sont saisis puis jetés, donc aucune boutique n'est jamais créée.
8. **XSS stockée** dans la carte des régions : les champs vendeur sont injectés en HTML dans `bindTooltip` (`regions.component.ts:1221-1240`). Combinée au jeton en localStorage, elle permet de voler une session.
9. **Build de production incorrect.**
   - Pas de `fileReplacements` : la prod embarque `environment.ts` (`apiUrl: localhost`).
   - `environment.prod.ts` utilise `process.env`, ce qui plante dans un navigateur.
   - Le Dockerfile, `vercel.json` et le script `pwa` pointent vers `dist/local-market` au lieu de `dist/LocalMarket`.
   - Le service worker n'est jamais généré.
10. **Bugs bloquants côté parcours :**
    - **Panier :** les boutons +/− et « supprimer » passent `productId` là où `id` est attendu, donc ils ne fonctionnent pas.
    - **Annuaire vendeurs :** la page publique est vide, car elle filtre `status=active` sur des données qui n'ont pas de statut.
    - **Profil :** toutes les sous-pages sont en 404 (`profile.routes.ts` n'est jamais branché), de même que les sous-pages admin (`admin-dashboard.routes.ts` n'est jamais branché).

### 🟠 P1 — Majeurs (fonctionnel, qualité, UX)

- **Écrans factices** (`setTimeout`, données en dur) :
  - profil (enregistrement, mot de passe), adresses, mot de passe oublié, vérification e-mail ;
  - profil et support vendeur, statistiques admin ;
  - pages admin utilisateurs et produits, compteurs des régions (`Math.random`, tables `VENDOR_COUNTS`) ;
  - avis et notifications du profil, chat.
- **Aucune pagination.** Le catalogue charge les 120 produits puis filtre et trie côté client, ce qui ne tiendra pas avec 100 000 produits. Les statistiques téléchargent **toutes** les commandes.
- **Pas de formulaire produit vendeur** (`new`, `edit/:id` inexistants). Les fonctions « dupliquer » et « activer » réécrivent un objet produit complet qui contient le vendeur embarqué.
- **Liens morts :** `/vendors/:id`, `/vendors/dashboard`, `/contact`, `/about`, les pages légales, `../products/new`.
- **Les catégories de l'accueil ne correspondent jamais** aux catégories réelles (`?category=Céréales` contre « Cereales & Graines »).
- **Promotions incohérentes.** Le code promo n'est pas transmis au checkout, et le calcul de remise n'est pas réactif.
- **Frais de livraison incohérents.** Ils sont codés en dur (2 000 au panier, 1 000/2 000/500 au checkout) et `deliveryFee` des régions est ignoré.
- **Gestion d'erreurs.** L'intercepteur toaste toutes les erreurs, les composants les toastent une deuxième fois, et le Bearer est ajouté aux appels tiers (Google Maps). Sur 401, le signal d'authentification n'est pas réinitialisé.
- **Panier et favoris.** Ils ne sont ni rechargés ni fusionnés à la connexion, et ne sont pas vidés à la déconnexion.
- **Des identifiants de démo** sont présents dans le template de connexion de production.
- **Fuites mémoire.** Aucun `takeUntilDestroyed`, 14 abonnements longs jamais libérés, un `setInterval` jamais nettoyé.
- **SEO.** Les balises `<script type="ld+json">` s'empilent à chaque navigation.

### 🟡 P2 — Dette et finitions

- Doublons :
  - deux `app-product-card` ;
  - deux classes `VendorListComponent` ;
  - quatre boîtes de confirmation ad hoc alors que `shared/confirm-dialog` existe ;
  - libellés de statuts copiés-collés dans cinq fichiers ;
  - deux `Region`, deux `ApiResponse`, deux `PaginatedResponse`.
- Environ 80 `any`, `toPromise()` déprécié, `confirm()`/`alert()` à six endroits, `console.*` dans dix fichiers.
- Neuf composants partagés ne sont pas utilisés, de même que les services `Statistics`, `Geolocation`, `Storage`, `Monitoring` et `FeatureHelper`.
- Hydratation SSR déclarée (`provideClientHydration`) sans SSR réel.
- Le CLI a laissé un `app.html` de 342 lignes, inutilisé.
- Six fichiers `.md` de suivi obsolètes à la racine, un `db.json` orphelin et des restes du Sénégal (`.sn`, `+221`, commentaire « Senegal Inspired »).
- Côté CI, `npm run lint` n'a pas de cible et `app.spec.ts` attend « Hello, LocalMarket » : **la CI échoue**.

### UI / UX et accessibilité

| Constat | Impact |
|---|---|
| 4 palettes concurrentes : Material M3 par défaut, PrimeNG bleu, tokens `#00853E`, émeraude Tailwind en dur | Pas d'identité forte, pas de mode sombre possible |
| 1 395 couleurs en dur, 76 `::ng-deep`, 209 `!important`, 0 `var(--…)` dans les composants | Coût de maintenance élevé |
| Police « Outfit » déclarée mais jamais chargée | Rendu de repli |
| Dashboards conçus *desktop-first* (`max-width`), breakpoints ad hoc | Mobile dégradé, alors que la cible est majoritairement mobile |
| 44 boutons-icônes sans `aria-label`, aucun `:focus-visible`, 13 `outline:none` | Navigation clavier et lecteur d'écran impossible |
| Petit texte en `#94a3b8` / `#9ca3af` sur blanc (environ 2,5:1) | Échec WCAG AA |
| Livraison : coût mis à jour uniquement au clic souris | Bug clavier |
| Images sans `alt`, `div` cliquables | Accessibilité |
| Aucun `prefers-reduced-motion` | Confort et accessibilité |

---

## 4. Architecture cible

### Backend : FastAPI + PostgreSQL, en monolithe modulaire

```
LocalMarket-back/app/
├── core/          config, base de données, sécurité JWT, auth (Principal),
│                  cache (Redis ou mémoire), logs structurés, bus d'événements,
│                  pagination, erreurs
└── modules/
    ├── users/          comptes, authentification, adresses
    ├── vendors/        boutiques, candidature, modération
    ├── catalog/        catégories, produits, stock
    ├── reviews/        avis, notes agrégées
    ├── cart/           panier et favoris persistants
    ├── orders/         commandes, machine à états, frais de port
    ├── payments/       Orange Money, Moov Money, Wave, paiement à la livraison
    │                   (adaptateurs ; sandbox en dev)
    ├── notifications/  in-app + canaux e-mail/SMS
    ├── geo/            régions et zones de livraison
    └── analytics/      tableaux de bord admin et vendeur (lecture seule)
```

**Règles de découplage**, vérifiées par un test d'architecture :

- Un module n'importe d'un autre que son `api.py` (façade renvoyant des DTO) ou son `events.py` (contrat d'événements).
- Il n'y a **pas de clé étrangère SQL entre modules**, seulement des identifiants. Extraire un module en microservice revient donc à remplacer sa façade par un client HTTP et le bus en mémoire par un broker.
- Les réactions entre modules passent par des événements de domaine. Par exemple, `payments.payment_succeeded` déclenche à la fois la confirmation de la commande et la notification du client, sans que `payments` ne connaisse les deux autres modules.

**Transverse :**

- API versionnée sous `/api/v1`, pagination `?page&size` → `{items,total,page,size,pages}` ;
- cache à invalidation par namespace versionné (Redis en production) ;
- logs JSON avec `X-Request-ID` et erreurs normalisées `{code,message,details,requestId}` ;
- Alembic, Argon2id, JWT access et refresh, tests pytest.

### Front

- Services réécrits sur les contrats `/api/v1` : pagination serveur, filtres serveur, plus aucun calcul métier.
- Authentification revalidée : décodage et expiration du JWT, `/auth/me`, refresh, reset du state sur 401.
- Un design system unique (tokens CSS) inspiré des projets frères Mam-buudu et GFive : *mobile-first*, accessible, animations sobres compatibles `prefers-reduced-motion`.

---

## 5. Priorités et plan d'action

| # | Lot | Contenu | Priorité |
|---|---|---|---|
| 1 | **Backend réel** | Modules ci-dessus, Alembic, validation, authentification, tests, seed à partir des données de démo | P0 |
| 2 | **Docker** | Postgres + Redis + API + front (nginx en reverse proxy `/api`), `.env.example`, README | P0 |
| 3 | **Câblage front** | Services, auth/guards/intercepteur, checkout et paiement mobile money, dashboards sur les vrais endpoints, routes réparées ; suppression de `mock-server/` | P0 |
| 4 | **Correctifs critiques front** | Panier, XSS de la carte, environnement de prod, chemin `dist`, identifiants de démo, CI | P0 |
| 5 | **Design system et UX** | Tokens, typographie, composants de base, *mobile-first*, accessibilité (focus, aria, contrastes), animations sobres | P1 |
| 6 | **Écrans factices restants** | Profil et adresses, formulaire produit, notifications, avis, stats admin | P1 |
| 7 | **Dette** | Suppression des dépendances inutiles (PrimeNG, PrimeFlex, ngx-spinner…), doublons, `any`, abonnements | P2 |
| 8 | **Passage à l'échelle** | Recherche plein texte (`pg_trgm` / OpenSearch), stockage d'images S3/Cloudinary, file de tâches pour les notifications, outbox d'événements, rate limiting, observabilité (OpenTelemetry), i18n et multi-devises pour l'international | P2 |

Les lots 1 à 5 sont traités dans ce chantier, dans cet ordre, avec un commit par étape. Les lots 6 à 8 sont traités en partie, et ce qui reste ouvert sera listé dans le README.
