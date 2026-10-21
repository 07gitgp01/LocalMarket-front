import { Injectable, computed, inject, signal } from '@angular/core';
import { HttpContext } from '@angular/common/http';
import { Router } from '@angular/router';
import { Observable, catchError, finalize, map, of, shareReplay, tap, throwError } from 'rxjs';
import { ApiService } from './api.service';
import { NotificationService } from './notification.service';
import { SKIP_AUTH_REFRESH, SKIP_ERROR_TOAST } from '../interceptors/http-context';
import { AuthResponse, LoginRequest, RegisterRequest, UpdateProfileRequest, User, UserRole } from '@shared/models/user.model';
import { ApiMessage } from '@shared/models/common.model';

const ACCESS_KEY = 'lm.accessToken';
const REFRESH_KEY = 'lm.refreshToken';
const USER_KEY = 'lm.user';

interface JwtPayload {
    sub: string;
    exp: number;
    role?: UserRole;
}

function decodeJwt(token: string): JwtPayload | null {
    try {
        const base64 = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
        const bytes = Uint8Array.from(atob(base64), char => char.charCodeAt(0));
        return JSON.parse(new TextDecoder().decode(bytes));
    } catch {
        return null;
    }
}

function isExpired(token: string | null, skewSeconds = 30): boolean {
    const payload = token ? decodeJwt(token) : null;
    return !payload || payload.exp * 1000 <= Date.now() + skewSeconds * 1000;
}

/**
 * Session utilisateur.
 *
 * Le rôle affiché vient du profil renvoyé par l'API (`/auth/me`), jamais d'une
 * donnée modifiable localement : le localStorage ne sert que de cache de démarrage,
 * revalidé au lancement. L'API reste de toute façon seule juge des droits.
 */
@Injectable({ providedIn: 'root' })
export class AuthService {
    private readonly api = inject(ApiService);
    private readonly router = inject(Router);
    private readonly notification = inject(NotificationService);

    private readonly currentUserSignal = signal<User | null>(null);
    private refreshInFlight$: Observable<string> | null = null;
    private readonly logoutHandlers: (() => void)[] = [];
    private readonly loginHandlers: (() => void)[] = [];

    readonly currentUser = this.currentUserSignal.asReadonly();
    readonly isAuthenticated = computed(() => !!this.currentUserSignal());
    readonly isAdmin = computed(() => this.currentUserSignal()?.role === UserRole.ADMIN);
    readonly isVendor = computed(() => {
        const role = this.currentUserSignal()?.role;
        return role === UserRole.VENDOR || role === UserRole.ADMIN;
    });

    constructor() {
        this.restoreSession();
    }

    /** Permet aux services panier / favoris de réagir sans dépendance circulaire. */
    onLogin(handler: () => void): void {
        this.loginHandlers.push(handler);
    }

    onLogout(handler: () => void): void {
        this.logoutHandlers.push(handler);
    }

    login(credentials: LoginRequest, returnUrl?: string): Observable<AuthResponse> {
        return this.api.post<AuthResponse>('/auth/login', credentials, { context: silent() }).pipe(
            tap(response => {
                this.storeSession(response);
                this.notification.success(`Bienvenue, ${response.user.firstName} !`);
                this.redirectAfterLogin(response.user.role, returnUrl);
            })
        );
    }

    register(data: RegisterRequest): Observable<AuthResponse> {
        return this.api.post<AuthResponse>('/auth/register', data, { context: silent() }).pipe(
            tap(response => {
                this.storeSession(response);
                this.notification.success(
                    data.role === 'vendor'
                        ? 'Compte créé ! Votre boutique sera visible après validation.'
                        : 'Compte créé avec succès !'
                );
                this.redirectAfterLogin(response.user.role);
            })
        );
    }

    logout(options: { redirect?: boolean; silent?: boolean } = {}): void {
        this.clearSession();
        this.logoutHandlers.forEach(handler => handler());
        if (options.redirect !== false) {
            this.router.navigate(['/auth/login']);
        }
        if (!options.silent) {
            this.notification.info('Vous êtes déconnecté');
        }
    }

    forgotPassword(email: string): Observable<ApiMessage> {
        return this.api.post<ApiMessage>('/auth/forgot-password', { email });
    }

    changePassword(currentPassword: string, newPassword: string): Observable<ApiMessage> {
        // 401 = mot de passe actuel incorrect, pas une session expirée : pas de refresh/déconnexion.
        const context = silent().set(SKIP_AUTH_REFRESH, true);
        return this.api.post<ApiMessage>('/auth/change-password', { currentPassword, newPassword }, { context });
    }

    updateProfile(changes: UpdateProfileRequest): Observable<User> {
        return this.api.patch<User>('/users/me', changes).pipe(tap(user => this.setUser(user)));
    }

    /** Recharge le profil depuis l'API (rôle, statut à jour). */
    reloadProfile(): Observable<User | null> {
        return this.api.get<User>('/auth/me', {}, { context: silent() }).pipe(
            tap(user => this.setUser(user)),
            catchError(() => of(null))
        );
    }

    getAccessToken(): string | null {
        return storage()?.getItem(ACCESS_KEY) ?? null;
    }

    hasValidAccessToken(): boolean {
        return !isExpired(this.getAccessToken());
    }

    /**
     * Échange le refresh token contre une nouvelle paire de jetons.
     * Les appels concurrents partagent la même requête.
     */
    refreshAccessToken(): Observable<string> {
        const refreshToken = storage()?.getItem(REFRESH_KEY);
        if (!refreshToken || isExpired(refreshToken, 0)) {
            return throwError(() => new Error('no_refresh_token'));
        }
        if (!this.refreshInFlight$) {
            const context = new HttpContext().set(SKIP_AUTH_REFRESH, true).set(SKIP_ERROR_TOAST, true);
            this.refreshInFlight$ = this.api.post<AuthResponse>('/auth/refresh', { refreshToken }, { context }).pipe(
                tap(response => this.storeSession(response)),
                map(response => response.accessToken),
                finalize(() => (this.refreshInFlight$ = null)),
                shareReplay(1)
            );
        }
        return this.refreshInFlight$;
    }

    // --- Interne -------------------------------------------------------------
    private restoreSession(): void {
        const store = storage();
        if (!store) return;
        const cached = store.getItem(USER_KEY);
        const refreshToken = store.getItem(REFRESH_KEY);
        if (!cached || isExpired(refreshToken, 0)) {
            this.clearSession();
            return;
        }
        try {
            this.currentUserSignal.set(JSON.parse(cached));
        } catch {
            this.clearSession();
            return;
        }
        // Revalidation : le profil fait foi (rôle modifié…). Un jeton invalide déclenche
        // refresh puis déconnexion via l'intercepteur ; une coupure réseau garde la session.
        // Différée : l'intercepteur HTTP dépend de ce service, en cours de construction.
        queueMicrotask(() => this.reloadProfile().subscribe());
    }

    private storeSession(response: AuthResponse): void {
        const store = storage();
        store?.setItem(ACCESS_KEY, response.accessToken);
        store?.setItem(REFRESH_KEY, response.refreshToken);
        const wasLoggedIn = this.isAuthenticated();
        this.setUser(response.user);
        if (!wasLoggedIn) this.loginHandlers.forEach(handler => handler());
    }

    private setUser(user: User): void {
        storage()?.setItem(USER_KEY, JSON.stringify(user));
        this.currentUserSignal.set(user);
    }

    private clearSession(): void {
        const store = storage();
        [ACCESS_KEY, REFRESH_KEY, USER_KEY].forEach(key => store?.removeItem(key));
        this.currentUserSignal.set(null);
    }

    private redirectAfterLogin(role: UserRole, returnUrl?: string): void {
        if (returnUrl && returnUrl.startsWith('/') && !returnUrl.startsWith('/auth')) {
            this.router.navigateByUrl(returnUrl);
        } else if (role === UserRole.ADMIN) {
            this.router.navigate(['/admin']);
        } else if (role === UserRole.VENDOR) {
            this.router.navigate(['/vendor-dashboard']);
        } else {
            this.router.navigate(['/']);
        }
    }
}

function storage(): Storage | null {
    return typeof localStorage !== 'undefined' ? localStorage : null;
}

function silent(): HttpContext {
    return new HttpContext().set(SKIP_ERROR_TOAST, true);
}
