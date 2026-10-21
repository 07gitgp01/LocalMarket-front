/**
 * Données de test partagées par les specs (aucune dépendance à Jasmine : ce fichier est
 * aussi vu par tsconfig.app.json, mais n'est importé que par les tests).
 */
import { AuthResponse, User, UserRole, UserStatus } from '@shared/models/user.model';

export const ACCESS_KEY = 'lm.accessToken';
export const REFRESH_KEY = 'lm.refreshToken';
export const USER_KEY = 'lm.user';

function base64Url(value: string): string {
    return btoa(value).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/** Faux JWT (non signé) : seul le contenu est lu côté front. */
export function fakeJwt(claims: { sub?: string; role?: UserRole; exp?: number; typ?: string } = {}): string {
    const payload = { sub: '1', exp: Math.floor(Date.now() / 1000) + 3600, ...claims };
    return `${base64Url('{"alg":"HS256","typ":"JWT"}')}.${base64Url(JSON.stringify(payload))}.signature`;
}

export function expiredJwt(role?: UserRole): string {
    return fakeJwt({ role, exp: Math.floor(Date.now() / 1000) - 60 });
}

export function makeUser(overrides: Partial<User> = {}): User {
    return {
        id: 1,
        email: 'client@test.bf',
        firstName: 'Awa',
        lastName: 'Ouédraogo',
        role: UserRole.CUSTOMER,
        phone: '+22670000000',
        status: UserStatus.ACTIVE,
        avatar: null,
        address: null,
        createdAt: '2026-01-01T00:00:00Z',
        updatedAt: null,
        lastLogin: null,
        ...overrides
    };
}

export function authResponse(user: User = makeUser(), suffix = 'new'): AuthResponse {
    return {
        accessToken: fakeJwt({ sub: String(user.id), role: user.role, typ: `access-${suffix}` }),
        refreshToken: fakeJwt({ sub: String(user.id), typ: `refresh-${suffix}` }),
        tokenType: 'bearer',
        expiresIn: 3600,
        user
    };
}

/** Simule une session déjà ouverte (avant la création d'AuthService). */
export function seedSession(user: User = makeUser(), tokens: { access?: string; refresh?: string } = {}): { access: string; refresh: string } {
    const access = tokens.access ?? fakeJwt({ sub: String(user.id), role: user.role, typ: 'access-old' });
    const refresh = tokens.refresh ?? fakeJwt({ sub: String(user.id), typ: 'refresh-old' });
    localStorage.setItem(ACCESS_KEY, access);
    localStorage.setItem(REFRESH_KEY, refresh);
    localStorage.setItem(USER_KEY, JSON.stringify(user));
    return { access, refresh };
}

export function clearStorage(): void {
    localStorage.clear();
}

/** Laisse s'exécuter les micro-tâches différées (revalidation de session, chargement du panier). */
export function flushMicrotasks(): Promise<void> {
    return new Promise(resolve => setTimeout(resolve));
}
