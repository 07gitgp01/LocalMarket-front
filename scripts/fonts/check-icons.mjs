// Vérifie que chaque icône Material citée dans src/app est dans la police allégée.
// Sinon, l'icône s'afficherait en toutes lettres (« check_circle ») : relancez alors
// `python3 scripts/fonts/build_fonts.py` (voir src/styles/fonts/LICENSES.md).
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

const root = new URL('../..', import.meta.url).pathname;
const catalog = new Set(
    [...readFileSync(join(root, 'node_modules/material-icons/css/_codepoints.scss'), 'utf8').matchAll(/^\s*"([a-z0-9_]+)":/gm)].map(m => m[1])
);
const subsetLines = readFileSync(join(root, 'src/styles/fonts/material-icons-subset.txt'), 'utf8').split('\n');
const ignored = new Set((subsetLines[0].split(':')[1] ?? '').trim().split(/\s+/).filter(Boolean));
const kept = new Set(subsetLines.slice(1).filter(Boolean));

function* sourceFiles(dir) {
    for (const name of readdirSync(dir)) {
        const path = join(dir, name);
        if (statSync(path).isDirectory()) yield* sourceFiles(path);
        else if (/\.(ts|html)$/.test(name) && !name.endsWith('.spec.ts')) yield path;
    }
}

const missing = new Set();
for (const file of sourceFiles(join(root, 'src/app'))) {
    for (const [token] of readFileSync(file, 'utf8').matchAll(/\b[a-z0-9][a-z0-9_]*\b/g)) {
        if (catalog.has(token) && !kept.has(token) && !ignored.has(token)) missing.add(token);
    }
}

if (missing.size) {
    console.error(`Icônes absentes de la police allégée : ${[...missing].sort().join(', ')}`);
    console.error('Relancez : pip install fonttools brotli && python3 scripts/fonts/build_fonts.py');
    process.exit(1);
}
console.log(`Police d'icônes à jour (${kept.size} icônes).`);
