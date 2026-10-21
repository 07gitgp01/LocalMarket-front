/** Usage d'une image téléversée (`purpose` côté API). */
export type MediaPurpose = 'product' | 'logo' | 'banner' | 'avatar';

/** Image optimisée renvoyée par `POST /media/images` (WebP ≤ 1600 px + miniature 400 px). */
export interface MediaFile {
    id: number;
    /** Image optimisée (URL absolue ou relative, ex. `/media/…`). */
    url: string;
    /** Miniature 400 px. */
    thumbUrl: string;
    width: number;
    height: number;
    /** Poids en octets. */
    size: number;
    purpose: MediaPurpose;
    createdAt: string;
}

/** Formats acceptés par l'API. */
export const MEDIA_ACCEPTED_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;

/** Poids maximal accepté par l'API (`MEDIA_MAX_UPLOAD_MB`). */
export const MEDIA_MAX_BYTES = 8 * 1024 * 1024;
