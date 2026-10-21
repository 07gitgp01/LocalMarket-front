# syntax=docker/dockerfile:1

# --- Étape 1 : build Angular -------------------------------------------------
FROM node:20-alpine AS build
WORKDIR /app
COPY package.json package-lock.json .npmrc ./
RUN npm ci --no-audit --no-fund
COPY . .
RUN npx ng build --configuration production

# --- Étape 2 : nginx ---------------------------------------------------------
FROM nginx:1.27-alpine
ENV API_UPSTREAM=http://api:8000 \
    NGINX_RESOLVER=127.0.0.11
# Les fichiers de /etc/nginx/templates passent par envsubst au démarrage.
COPY nginx.conf /etc/nginx/templates/default.conf.template
COPY --from=build /app/dist/local-market/browser /usr/share/nginx/html
EXPOSE 80
HEALTHCHECK --interval=30s --timeout=3s CMD wget -qO- http://127.0.0.1/ >/dev/null || exit 1
