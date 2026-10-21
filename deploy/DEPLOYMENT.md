# Mise en production

Cible : un serveur Linux (VPS, 2 vCPU / 4 Go minimum) avec Docker. Les images sont construites par la CI et publiées sur GitHub Container Registry. Le serveur ne fait que les tirer.

```
Internet ──443──▶ Caddy (HTTPS auto) ──▶ web (nginx : app Angular + /api, /media) ──▶ api (FastAPI ×N workers)
                                                                                 ├──▶ PostgreSQL 16 (+ sauvegardes quotidiennes)
                                                                                 └──▶ Redis (cache, limitation de débit)
```

## 1. Préparer

1. **Pointer le DNS** : enregistrement `A`/`AAAA` de `DOMAIN` (et de `www.DOMAIN`) vers l'IP du serveur. Les ports 80 et 443 doivent être ouverts.
2. **Publier les images** : pousser un tag `vX.Y.Z` sur les deux dépôts. Les workflows `release.yml` publient alors :
   - `ghcr.io/<organisation>/localmarket-web:X.Y.Z` ;
   - `ghcr.io/<organisation>/localmarket-api:X.Y.Z`.
3. **Copier les fichiers** sur le serveur, dans `/opt/localmarket/` : `docker-compose.prod.yml`, `Caddyfile`, et `.env.prod.example` renommé en `.env`.
4. **Remplir `.env`** : domaine, images, secrets (JWT, webhooks, base), identifiants des opérateurs de paiement et du stockage S3. L'API **refuse de démarrer** en production si un secret garde sa valeur de développement.

## 2. Lancer

```bash
cd /opt/localmarket
echo "$GHCR_TOKEN" | docker login ghcr.io -u <utilisateur> --password-stdin   # si les images sont privées
docker compose -f docker-compose.prod.yml up -d
docker compose -f docker-compose.prod.yml logs -f api      # migrations Alembic appliquées au démarrage
```

Créer le premier compte administrateur :

```bash
docker compose -f docker-compose.prod.yml exec api python - <<'PY'
import asyncio
from app.core.database import SessionLocal
from app.core.security import hash_password
from app.modules.registry import import_models
from app.modules.users.models import User
import_models()
async def main():
    async with SessionLocal() as s:
        s.add(User(email="admin@localmarket.bf", password_hash=hash_password("CHANGER-MOI-tout-de-suite"),
                   first_name="Admin", last_name="LocalMarket", phone="+226 00 00 00 00", role="admin"))
        await s.commit()
asyncio.run(main())
PY
```

## 3. Opérateurs de paiement

Pour chaque opérateur (Orange Money, Moov Money, Wave) :

1. **Renseigner les identifiants** dans `.env`. Un opérateur sans identifiants apparaît « indisponible » sur le site ; le paiement à la livraison reste toujours proposé.
2. **Déclarer l'URL de notification** auprès de l'opérateur : `https://DOMAIN/api/v1/payments/webhooks/<orange_money|moov_money|wave>`.
3. **Faire un paiement réel de faible montant** avant l'ouverture au public. Consulter les logs `payment.*` dans `docker compose logs api`.

## 4. Mettre à jour

```bash
# Modifier WEB_IMAGE / API_IMAGE dans .env (nouvelle version), puis :
docker compose -f docker-compose.prod.yml pull
docker compose -f docker-compose.prod.yml up -d            # migrations jouées automatiquement
```

**Retour arrière** : remettre l'ancienne version dans `.env`, puis relancer `up -d`. Les migrations Alembic sont conçues pour avancer ; en cas de migration incompatible, restaurer une sauvegarde (voir § 5).

## 5. Sauvegardes et restauration

- **Planification** : le service `backup` fait une sauvegarde quotidienne dans `./backups`. Il conserve 7 sauvegardes quotidiennes, 4 hebdomadaires et 6 mensuelles.
- **Hors serveur** : copier ce dossier ailleurs, par exemple avec `rclone` vers un stockage objet, via une tâche cron.
- **Restauration** :

```bash
gunzip -c backups/daily/localmarket-AAAAMMJJ.sql.gz | \
  docker compose -f docker-compose.prod.yml exec -T db psql -U localmarket -d localmarket
```

**Images** : en production, utiliser `MEDIA_STORAGE=s3` (Cloudflare R2, AWS S3…). Les fichiers sont alors durables et servis par CDN, et le serveur reste remplaçable.

## 6. Surveiller

| Quoi | Comment |
|---|---|
| Disponibilité | Sonde externe (UptimeRobot, Better Stack) sur `https://DOMAIN/health` |
| Logs | JSON sur la sortie standard : `docker compose logs`, ou un agent (Vector, Promtail) vers Loki ou Grafana Cloud |
| Métriques | Prometheus scrape `api:8000/metrics` depuis le réseau Docker (la route n'est pas exposée publiquement) |
| Paiements bloqués | Réconciliation automatique toutes les 2 min (`PAYMENT_RECONCILE_INTERVAL_SECONDS`) ; alerte sur `payment.reconcile_failed` |

## 7. Monter en charge

- **API** : augmenter `WEB_CONCURRENCY` (workers par conteneur), puis ajouter des répliques derrière Caddy. L'application est sans état : sessions JWT, cache et limitation de débit dans Redis.
- **Base** : PostgreSQL managé (pool de connexions PgBouncer, réplica en lecture pour les statistiques).
- **Images** : CDN devant le bucket S3 (`S3_PUBLIC_BASE_URL`).
- **Découpage** : extraire un module en service est documenté dans le README du backend (façades `api.py`, événements de domaine).
