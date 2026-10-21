/** Page de résultats renvoyée par l'API (`?page=1&size=20`). */
export interface Page<T> {
    items: T[];
    total: number;
    page: number;
    size: number;
    pages: number;
}

export interface PageQuery {
    page?: number;
    size?: number;
}

/** Format d'erreur unique de l'API. `code` est stable et exploitable par le front. */
export interface ApiError {
    code: string;
    message: string;
    details: unknown;
    requestId: string;
}

export interface ApiMessage {
    message: string;
}

export interface Coordinates {
    lat: number;
    lng: number;
}

// --- UI ---------------------------------------------------------------------
export interface MenuItem {
    label: string;
    icon?: string;
    route?: string;
    badge?: string | number;
}

export interface Breadcrumb {
    label: string;
    route?: string;
}
