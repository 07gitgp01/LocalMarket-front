import { TestBed } from '@angular/core/testing';
import { HttpClient, HttpContext, HttpErrorResponse, HttpHeaders, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Router, provideRouter } from '@angular/router';

import { apiErrorMessage, httpInterceptor } from './http.interceptor';
import { SKIP_AUTH_REFRESH, SKIP_ERROR_TOAST } from './http-context';
import { AuthService } from '../services/auth.service';
import { NotificationService } from '../services/notification.service';
import {
    ACCESS_KEY, REFRESH_KEY, USER_KEY, authResponse, clearStorage, flushMicrotasks, makeUser, seedSession
} from '../../../testing/auth-fixtures';

describe('httpInterceptor', () => {
    let http: HttpClient;
    let backend: HttpTestingController;
    let notification: jasmine.SpyObj<NotificationService>;
    let router: Router;
    let tokens: { access: string; refresh: string };

    beforeEach(async () => {
        clearStorage();
        tokens = seedSession();
        notification = jasmine.createSpyObj<NotificationService>('NotificationService', ['success', 'error', 'warning', 'info']);
        TestBed.configureTestingModule({
            providers: [
                provideRouter([]),
                provideHttpClient(withInterceptors([httpInterceptor])),
                provideHttpClientTesting(),
                { provide: NotificationService, useValue: notification }
            ]
        });
        http = TestBed.inject(HttpClient);
        backend = TestBed.inject(HttpTestingController);
        router = TestBed.inject(Router);
        spyOn(router, 'navigate').and.resolveTo(true);
        // Revalidation de la session restaurée (/auth/me, différée).
        TestBed.inject(AuthService);
        await flushMicrotasks();
        backend.expectOne('/api/v1/auth/me').flush(makeUser());
    });

    afterEach(() => {
        backend.verify();
        clearStorage();
    });

    describe('jeton d\'accès', () => {
        it('est ajouté aux appels vers l\'API', () => {
            http.get('/api/v1/orders').subscribe();
            const req = backend.expectOne('/api/v1/orders');
            expect(req.request.headers.get('Authorization')).toBe(`Bearer ${tokens.access}`);
            req.flush([]);
        });

        it('n\'est jamais envoyé à un domaine tiers, même avec un chemin /api/v1/', () => {
            http.get('https://tiles.example.com/1/2/3.png').subscribe();
            http.get('https://tiers.example.com/api/v1/collect').subscribe();
            const tile = backend.expectOne('https://tiles.example.com/1/2/3.png');
            const thirdParty = backend.expectOne('https://tiers.example.com/api/v1/collect');
            expect(tile.request.headers.has('Authorization')).toBeFalse();
            expect(thirdParty.request.headers.has('Authorization')).toBeFalse();
            tile.flush('');
            thirdParty.flush({});
        });

        it('n\'affiche pas de toast pour une erreur d\'un service tiers', () => {
            http.get('https://tiers.example.com/x').subscribe({ error: () => undefined });
            backend.expectOne('https://tiers.example.com/x').flush('ko', { status: 500, statusText: 'Server Error' });
            expect(notification.error).not.toHaveBeenCalled();
        });
    });

    describe('401 et rafraîchissement', () => {
        it('rafraîchit une seule fois puis rejoue la requête avec le nouveau jeton', () => {
            const renewed = authResponse(makeUser(), 'renewed');
            let result: unknown;
            http.get('/api/v1/orders').subscribe(body => (result = body));

            backend.expectOne('/api/v1/orders').flush({ code: 'unauthorized' }, { status: 401, statusText: 'Unauthorized' });
            const refresh = backend.expectOne('/api/v1/auth/refresh');
            expect(refresh.request.body).toEqual({ refreshToken: tokens.refresh });
            refresh.flush(renewed);

            const replay = backend.expectOne('/api/v1/orders');
            expect(replay.request.headers.get('Authorization')).toBe(`Bearer ${renewed.accessToken}`);
            replay.flush([{ id: 1 }]);

            expect(result).toEqual([{ id: 1 }]);
            expect(localStorage.getItem(ACCESS_KEY)).toBe(renewed.accessToken);
            expect(localStorage.getItem(REFRESH_KEY)).toBe(renewed.refreshToken);
            expect(notification.error).not.toHaveBeenCalled();
        });

        it('mutualise le refresh entre requêtes concurrentes', () => {
            const renewed = authResponse(makeUser(), 'renewed');
            http.get('/api/v1/orders').subscribe();
            http.get('/api/v1/cart').subscribe();
            backend.expectOne('/api/v1/orders').flush(null, { status: 401, statusText: 'Unauthorized' });
            backend.expectOne('/api/v1/cart').flush(null, { status: 401, statusText: 'Unauthorized' });

            const refreshes = backend.match('/api/v1/auth/refresh');
            expect(refreshes.length).toBe(1);
            refreshes[0].flush(renewed);

            const replays = [backend.expectOne('/api/v1/orders'), backend.expectOne('/api/v1/cart')];
            replays.forEach(r => {
                expect(r.request.headers.get('Authorization')).toBe(`Bearer ${renewed.accessToken}`);
                r.flush({});
            });
        });

        it('déconnecte (sans révoquer) et prévient si le refresh échoue', () => {
            let error: unknown;
            http.get('/api/v1/orders').subscribe({ error: e => (error = e) });
            backend.expectOne('/api/v1/orders').flush(null, { status: 401, statusText: 'Unauthorized' });
            backend.expectOne('/api/v1/auth/refresh').flush({ code: 'invalid_token', message: 'Jeton invalide' }, { status: 401, statusText: 'Unauthorized' });

            expect(error).toEqual(jasmine.any(HttpErrorResponse));
            expect(TestBed.inject(AuthService).isAuthenticated()).toBeFalse();
            [ACCESS_KEY, REFRESH_KEY, USER_KEY].forEach(key => expect(localStorage.getItem(key)).toBeNull());
            expect(router.navigate).toHaveBeenCalledWith(['/auth/login']);
            expect(notification.warning).toHaveBeenCalledWith('Votre session a expiré, veuillez vous reconnecter');
            expect(notification.error).not.toHaveBeenCalled();
            backend.expectNone('/api/v1/auth/logout');
        });

        it('annonce une session révoquée quand le refresh renvoie token_reused', () => {
            http.get('/api/v1/orders').subscribe({ error: () => undefined });
            backend.expectOne('/api/v1/orders').flush(null, { status: 401, statusText: 'Unauthorized' });
            backend.expectOne('/api/v1/auth/refresh').flush(
                { code: 'token_reused', message: 'Session révoquée, veuillez vous reconnecter' },
                { status: 401, statusText: 'Unauthorized' }
            );
            expect(TestBed.inject(AuthService).isAuthenticated()).toBeFalse();
            expect(notification.warning).toHaveBeenCalledWith('Session révoquée pour votre sécurité, reconnectez-vous');
            backend.expectNone('/api/v1/auth/logout');
        });

        it('ne tente pas de refresh quand SKIP_AUTH_REFRESH est demandé', () => {
            const context = new HttpContext().set(SKIP_AUTH_REFRESH, true).set(SKIP_ERROR_TOAST, true);
            http.post('/api/v1/auth/change-password', {}, { context }).subscribe({ error: () => undefined });
            backend.expectOne('/api/v1/auth/change-password').flush(null, { status: 401, statusText: 'Unauthorized' });
            backend.expectNone('/api/v1/auth/refresh');
            expect(TestBed.inject(AuthService).isAuthenticated()).toBeTrue();
        });
    });

    describe('toasts d\'erreur', () => {
        it('affiche le message de l\'API', () => {
            http.post('/api/v1/cart/items', {}).subscribe({ error: () => undefined });
            backend.expectOne('/api/v1/cart/items').flush(
                { code: 'business_rule', message: 'Stock insuffisant' },
                { status: 422, statusText: 'Unprocessable' }
            );
            expect(notification.error).toHaveBeenCalledOnceWith('Stock insuffisant');
        });

        it('n\'affiche rien avec SKIP_ERROR_TOAST, mais propage l\'erreur', () => {
            let status = 0;
            const context = new HttpContext().set(SKIP_ERROR_TOAST, true);
            http.get('/api/v1/orders', { context }).subscribe({ error: (e: HttpErrorResponse) => (status = e.status) });
            backend.expectOne('/api/v1/orders').flush(null, { status: 500, statusText: 'Server Error' });
            expect(status).toBe(500);
            expect(notification.error).not.toHaveBeenCalled();
        });
    });
});

describe('apiErrorMessage', () => {
    const error = (status: number, body: unknown = null, headers: Record<string, string> = {}) =>
        new HttpErrorResponse({ status, error: body, headers: new HttpHeaders(headers) });

    it('signale une coupure réseau (statut 0)', () => {
        expect(apiErrorMessage(error(0))).toBe('Connexion impossible. Vérifiez votre réseau.');
    });

    it('indique le délai Retry-After sur 429 (secondes puis minutes)', () => {
        expect(apiErrorMessage(error(429, null, { 'Retry-After': '1' }))).toBe('Trop de tentatives, réessayez dans 1 seconde.');
        expect(apiErrorMessage(error(429, null, { 'Retry-After': '30' }))).toBe('Trop de tentatives, réessayez dans 30 secondes.');
        expect(apiErrorMessage(error(429, null, { 'Retry-After': '120' }))).toBe('Trop de tentatives, réessayez dans 2 minutes.');
    });

    it('lit details.retryAfter à défaut d\'en-tête, sinon message générique', () => {
        expect(apiErrorMessage(error(429, { code: 'rate_limited', message: 'x', details: { retryAfter: 45 } })))
            .toBe('Trop de tentatives, réessayez dans 45 secondes.');
        expect(apiErrorMessage(error(429))).toBe('Trop de tentatives, réessayez dans quelques instants.');
    });

    it('préfère le message de l\'API, sinon un message générique pour 5xx', () => {
        expect(apiErrorMessage(error(400, { code: 'validation_error', message: 'E-mail invalide' }))).toBe('E-mail invalide');
        expect(apiErrorMessage(error(500))).toBe('Le service est momentanément indisponible. Réessayez dans un instant.');
        expect(apiErrorMessage(error(503, '<html>Bad gateway</html>'))).toBe('Le service est momentanément indisponible. Réessayez dans un instant.');
        expect(apiErrorMessage(error(404))).toBe('Erreur 404');
    });

    it('gère une erreur qui n\'est pas HTTP', () => {
        expect(apiErrorMessage(new Error('boom'))).toBe('Une erreur inattendue est survenue');
    });
});
