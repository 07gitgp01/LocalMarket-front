import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Router, provideRouter } from '@angular/router';

import { AuthService } from './auth.service';
import { NotificationService } from './notification.service';
import { SKIP_AUTH_REFRESH, SKIP_ERROR_TOAST } from '../interceptors/http-context';
import { UserRole } from '@shared/models/user.model';
import {
    ACCESS_KEY, REFRESH_KEY, USER_KEY, authResponse, clearStorage, expiredJwt, fakeJwt, flushMicrotasks, makeUser, seedSession
} from '../../../testing/auth-fixtures';

describe('AuthService', () => {
    let backend: HttpTestingController;
    let notification: jasmine.SpyObj<NotificationService>;
    let router: Router;

    function setup(): AuthService {
        notification = jasmine.createSpyObj<NotificationService>('NotificationService', ['success', 'error', 'warning', 'info']);
        TestBed.configureTestingModule({
            providers: [
                provideRouter([]),
                provideHttpClient(),
                provideHttpClientTesting(),
                { provide: NotificationService, useValue: notification }
            ]
        });
        backend = TestBed.inject(HttpTestingController);
        router = TestBed.inject(Router);
        spyOn(router, 'navigate').and.resolveTo(true);
        spyOn(router, 'navigateByUrl').and.resolveTo(true);
        return TestBed.inject(AuthService);
    }

    beforeEach(() => clearStorage());
    afterEach(async () => {
        // Revalidations /auth/me non traitées par le test : ignorées.
        await flushMicrotasks();
        backend.match('/api/v1/auth/me');
        backend.verify();
        clearStorage();
    });

    describe('connexion', () => {
        it('stocke la session, prévient les abonnés et redirige selon le rôle', () => {
            const auth = setup();
            const onLogin = jasmine.createSpy('onLogin');
            auth.onLogin(onLogin);
            const response = authResponse(makeUser({ role: UserRole.VENDOR }));

            auth.login({ email: 'v@test.bf', password: 'x' }).subscribe();
            const req = backend.expectOne('/api/v1/auth/login');
            expect(req.request.context.get(SKIP_ERROR_TOAST)).toBeTrue();
            req.flush(response);

            expect(localStorage.getItem(ACCESS_KEY)).toBe(response.accessToken);
            expect(localStorage.getItem(REFRESH_KEY)).toBe(response.refreshToken);
            expect(JSON.parse(localStorage.getItem(USER_KEY)!)).toEqual(response.user);
            expect(auth.isAuthenticated()).toBeTrue();
            expect(auth.isVendor()).toBeTrue();
            expect(auth.isAdmin()).toBeFalse();
            expect(onLogin).toHaveBeenCalledTimes(1);
            expect(router.navigate).toHaveBeenCalledWith(['/vendor-dashboard']);
        });

        it('respecte un returnUrl interne mais ignore /auth/… et les URL externes', () => {
            const auth = setup();
            auth.login({ email: 'a', password: 'b' }, '/checkout').subscribe();
            backend.expectOne('/api/v1/auth/login').flush(authResponse());
            expect(router.navigateByUrl).toHaveBeenCalledWith('/checkout');

            auth.logout({ silent: true, revoke: false });
            (router.navigate as jasmine.Spy).calls.reset();
            auth.login({ email: 'a', password: 'b' }, '/auth/login').subscribe();
            backend.expectOne('/api/v1/auth/login').flush(authResponse());
            expect(router.navigate).toHaveBeenCalledWith(['/']);

            auth.logout({ silent: true, revoke: false });
            (router.navigateByUrl as jasmine.Spy).calls.reset();
            auth.login({ email: 'a', password: 'b' }, 'https://phishing.example.com').subscribe();
            backend.expectOne('/api/v1/auth/login').flush(authResponse());
            expect(router.navigateByUrl).not.toHaveBeenCalled();
        });
    });

    describe('restauration de session', () => {
        it('restaure le cache puis revalide le profil via /auth/me', async () => {
            seedSession(makeUser({ firstName: 'Ancien' }));
            const auth = setup();
            expect(auth.currentUser()?.firstName).toBe('Ancien');

            await flushMicrotasks();
            const me = backend.expectOne('/api/v1/auth/me');
            me.flush(makeUser({ firstName: 'Actuel' }));
            expect(auth.currentUser()?.firstName).toBe('Actuel');
            expect(JSON.parse(localStorage.getItem(USER_KEY)!).firstName).toBe('Actuel');
        });

        it('nettoie une session dont le refresh token a expiré, sans appeler l\'API', async () => {
            seedSession(makeUser(), { refresh: expiredJwt() });
            const auth = setup();
            await flushMicrotasks();
            expect(auth.isAuthenticated()).toBeFalse();
            [ACCESS_KEY, REFRESH_KEY, USER_KEY].forEach(key => expect(localStorage.getItem(key)).toBeNull());
            backend.expectNone('/api/v1/auth/me');
        });

        it('nettoie un cache utilisateur illisible', async () => {
            seedSession();
            localStorage.setItem(USER_KEY, '{pas du json');
            const auth = setup();
            await flushMicrotasks();
            expect(auth.isAuthenticated()).toBeFalse();
            expect(localStorage.getItem(ACCESS_KEY)).toBeNull();
        });

        it('ne s\'octroie jamais le rôle d\'un cache falsifié : jeton puis /auth/me font foi', async () => {
            const customer = makeUser({ role: UserRole.CUSTOMER });
            seedSession(customer);
            localStorage.setItem(USER_KEY, JSON.stringify({ ...customer, role: UserRole.ADMIN }));

            const auth = setup();
            expect(auth.isAdmin()).toBeFalse();
            expect(auth.currentUser()?.role).toBe(UserRole.CUSTOMER);

            await flushMicrotasks();
            backend.expectOne('/api/v1/auth/me').flush(customer);
            expect(auth.isAdmin()).toBeFalse();
            expect(JSON.parse(localStorage.getItem(USER_KEY)!).role).toBe(UserRole.CUSTOMER);
        });

        it('ne ressuscite pas la session si /auth/me répond après une déconnexion', async () => {
            seedSession();
            const auth = setup();
            await flushMicrotasks();
            const me = backend.expectOne('/api/v1/auth/me');
            auth.logout({ silent: true, revoke: false, redirect: false });
            me.flush(makeUser());
            expect(auth.isAuthenticated()).toBeFalse();
            expect(localStorage.getItem(USER_KEY)).toBeNull();
        });

        it('applique un changement de rôle renvoyé par /auth/me', async () => {
            seedSession(makeUser({ role: UserRole.VENDOR }));
            const auth = setup();
            expect(auth.isVendor()).toBeTrue();
            await flushMicrotasks();
            backend.expectOne('/api/v1/auth/me').flush(makeUser({ role: UserRole.CUSTOMER }));
            expect(auth.isVendor()).toBeFalse();
        });
    });

    describe('refreshAccessToken', () => {
        it('mutualise les appels concurrents en une seule requête', async () => {
            const { refresh } = seedSession();
            const auth = setup();
            await flushMicrotasks();
            backend.expectOne('/api/v1/auth/me').flush(makeUser());

            const received: string[] = [];
            auth.refreshAccessToken().subscribe(token => received.push(token));
            auth.refreshAccessToken().subscribe(token => received.push(token));
            const req = backend.expectOne('/api/v1/auth/refresh');
            expect(req.request.body).toEqual({ refreshToken: refresh });
            expect(req.request.context.get(SKIP_AUTH_REFRESH)).toBeTrue();
            const renewed = authResponse(makeUser(), 'renewed');
            req.flush(renewed);

            expect(received).toEqual([renewed.accessToken, renewed.accessToken]);
            expect(localStorage.getItem(REFRESH_KEY)).toBe(renewed.refreshToken);

            // Une fois terminé, un nouveau refresh repart avec le nouveau jeton.
            auth.refreshAccessToken().subscribe();
            expect(backend.expectOne('/api/v1/auth/refresh').request.body).toEqual({ refreshToken: renewed.refreshToken });
        });

        it('échoue sans requête si le refresh token est absent ou expiré', () => {
            const auth = setup();
            const errors: string[] = [];
            auth.refreshAccessToken().subscribe({ error: (e: Error) => errors.push(e.message) });
            localStorage.setItem(REFRESH_KEY, expiredJwt());
            auth.refreshAccessToken().subscribe({ error: (e: Error) => errors.push(e.message) });
            expect(errors).toEqual(['no_refresh_token', 'no_refresh_token']);
            backend.expectNone('/api/v1/auth/refresh');
        });
    });

    describe('déconnexion', () => {
        it('révoque la session côté serveur puis nettoie et redirige', async () => {
            const { refresh } = seedSession();
            const auth = setup();
            await flushMicrotasks();
            backend.expectOne('/api/v1/auth/me').flush(makeUser());
            const onLogout = jasmine.createSpy('onLogout');
            auth.onLogout(onLogout);

            auth.logout();
            const req = backend.expectOne('/api/v1/auth/logout');
            expect(req.request.method).toBe('POST');
            expect(req.request.body).toEqual({ refreshToken: refresh });
            expect(req.request.context.get(SKIP_AUTH_REFRESH)).toBeTrue();
            expect(req.request.context.get(SKIP_ERROR_TOAST)).toBeTrue();

            // La déconnexion locale n'attend pas la réponse et survit à son échec.
            expect(auth.isAuthenticated()).toBeFalse();
            expect(localStorage.getItem(REFRESH_KEY)).toBeNull();
            req.flush(null, { status: 500, statusText: 'Server Error' });
            expect(onLogout).toHaveBeenCalledTimes(1);
            expect(router.navigate).toHaveBeenCalledWith(['/auth/login']);
            expect(notification.info).toHaveBeenCalledWith('Vous êtes déconnecté');
        });

        it('ne révoque pas quand revoke: false', () => {
            seedSession();
            const auth = setup();
            auth.logout({ revoke: false, redirect: false, message: 'Session expirée' });
            backend.expectNone('/api/v1/auth/logout');
            expect(router.navigate).not.toHaveBeenCalled();
            expect(notification.warning).toHaveBeenCalledWith('Session expirée');
            expect(notification.info).not.toHaveBeenCalled();
        });
    });

    it('changePassword remplace les jetons sans refresh ni redirection', async () => {
        seedSession();
        const auth = setup();
        await flushMicrotasks();
        backend.expectOne('/api/v1/auth/me').flush(makeUser());

        auth.changePassword('ancien', 'NouveauMdp123!').subscribe();
        const req = backend.expectOne('/api/v1/auth/change-password');
        expect(req.request.body).toEqual({ currentPassword: 'ancien', newPassword: 'NouveauMdp123!' });
        expect(req.request.context.get(SKIP_AUTH_REFRESH)).toBeTrue();
        const renewed = authResponse(makeUser(), 'pwd');
        req.flush(renewed);

        expect(localStorage.getItem(ACCESS_KEY)).toBe(renewed.accessToken);
        expect(localStorage.getItem(REFRESH_KEY)).toBe(renewed.refreshToken);
        expect(auth.getAccessToken()).toBe(renewed.accessToken);
        expect(auth.isAuthenticated()).toBeTrue();
        expect(router.navigate).not.toHaveBeenCalled();
        expect(router.navigateByUrl).not.toHaveBeenCalled();
    });

    it('hasValidAccessToken tient compte de l\'expiration', () => {
        const auth = setup();
        expect(auth.hasValidAccessToken()).toBeFalse();
        localStorage.setItem(ACCESS_KEY, fakeJwt());
        expect(auth.hasValidAccessToken()).toBeTrue();
        localStorage.setItem(ACCESS_KEY, expiredJwt());
        expect(auth.hasValidAccessToken()).toBeFalse();
    });
});
