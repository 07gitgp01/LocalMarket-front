// Netlify : écrit le fichier _redirects de la démo à partir de la variable API_URL.
// Le site appelle l'API en relatif (/api/v1, /media) comme derrière nginx : Netlify relaie
// ces chemins vers l'API (Render), sans CORS ni URL d'API figée dans le bundle Angular.
//
// Usage (commande de build de netlify.toml) :
//   API_URL=https://localmarket-api.onrender.com node deploy/netlify/write-redirects.mjs
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';

const publishDir = process.argv[2] ?? 'dist/local-market/browser';
const raw = (process.env.API_URL ?? '').trim();

let api;
try {
    api = new URL(raw);
} catch {
    console.error(
        "API_URL manquante ou invalide. Netlify → Site configuration → Environment variables : " +
            'ajouter API_URL = adresse du service Render (ex. https://localmarket-api.onrender.com).'
    );
    process.exit(1);
}
if (api.protocol !== 'https:') {
    console.error(`API_URL doit commencer par https:// (reçu : ${raw}).`);
    process.exit(1);
}
const origin = api.origin;

const rules = [
    // API et images servies par le backend (statut 200 = relais, l'adresse reste celle du site)
    `/api/*     ${origin}/api/:splat     200`,
    `/media/*   ${origin}/media/:splat   200`,
    `/health    ${origin}/health         200`,
    // Application monopage : toute autre route renvoie index.html (si aucun fichier ne correspond)
    `/*         /index.html              200`
];

writeFileSync(join(publishDir, '_redirects'), rules.join('\n') + '\n');
console.log(`_redirects écrit dans ${publishDir} (API : ${origin}).`);
