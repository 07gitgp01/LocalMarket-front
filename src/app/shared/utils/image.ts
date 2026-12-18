/**
 * Images allégées pour les réseaux mobiles lents.
 *
 * L'API média enregistre chaque photo en deux versions WebP : `<nom>.webp`
 * (≤ 1600 px) et `<nom>_thumb.webp` (400 × 400). Les listes (catalogue, panier,
 * commandes…) n'affichent que des vignettes : charger la miniature divise le
 * poids d'une grille de produits par 5 à 10.
 */

const THUMB_SUFFIX = '_thumb.webp';

/** URL de la miniature 400 px d'une image téléversée ; l'URL d'origine sinon (images externes, data:). */
export function thumbUrl(src: string | null | undefined): string {
    if (!src) return '';
    const [path, query] = splitQuery(src);
    if (!path.endsWith('.webp') || path.endsWith(THUMB_SUFFIX) || src.startsWith('data:')) return src;
    return path.slice(0, -'.webp'.length) + THUMB_SUFFIX + query;
}

/** Image d'origine correspondant à une miniature (inverse de `thumbUrl`). */
export function originalFromThumb(src: string): string {
    const [path, query] = splitQuery(src);
    return path.endsWith(THUMB_SUFFIX) ? path.slice(0, -THUMB_SUFFIX.length) + '.webp' + query : src;
}

/**
 * Gestionnaire `(error)` d'une vignette : si la miniature n'existe pas (image
 * antérieure au module média), on retombe sur l'original, puis sur `fallback`.
 */
export function onThumbError(event: Event, fallback?: string): void {
    const img = event.target as HTMLImageElement | null;
    if (!img) return;
    const current = img.getAttribute('src') ?? '';
    const original = originalFromThumb(current);
    if (original !== current) {
        img.src = original;
    } else if (fallback && current !== fallback) {
        img.src = fallback;
    }
}

function splitQuery(src: string): [string, string] {
    const index = src.search(/[?#]/);
    return index === -1 ? [src, ''] : [src.slice(0, index), src.slice(index)];
}
