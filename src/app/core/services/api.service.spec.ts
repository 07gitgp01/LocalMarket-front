import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ApiService, toHttpParams } from './api.service';

describe('toHttpParams', () => {
    it('ignore undefined, null et chaînes vides mais garde 0 et false', () => {
        const params = toHttpParams({ a: undefined, b: null, c: '', d: 0, e: false, f: 'mil' });
        expect(params.keys().sort()).toEqual(['d', 'e', 'f']);
        expect(params.get('d')).toBe('0');
        expect(params.get('e')).toBe('false');
        expect(params.get('f')).toBe('mil');
    });

    it('joint les tableaux par des virgules', () => {
        const params = toHttpParams({ ids: [1, 2, 3], tags: ['bio', 'local'] });
        expect(params.get('ids')).toBe('1,2,3');
        expect(params.get('tags')).toBe('bio,local');
        expect(params.getAll('ids')?.length).toBe(1);
    });
});

describe('ApiService', () => {
    let api: ApiService;
    let http: HttpTestingController;

    beforeEach(() => {
        TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
        api = TestBed.inject(ApiService);
        http = TestBed.inject(HttpTestingController);
    });

    afterEach(() => http.verify());

    it('préfixe le chemin par baseUrl et sérialise les paramètres', () => {
        api.get('/products', { search: 'mil', page: 2, category: undefined }).subscribe();
        const req = http.expectOne(r => r.url === '/api/v1/products');
        expect(req.request.params.get('search')).toBe('mil');
        expect(req.request.params.get('page')).toBe('2');
        expect(req.request.params.has('category')).toBeFalse();
        req.flush([]);
    });

    describe('isApiUrl', () => {
        it('reconnaît les chemins relatifs et absolus de notre API', () => {
            expect(api.isApiUrl('/api/v1/products')).toBeTrue();
            expect(api.isApiUrl('/api/v1')).toBeTrue();
            expect(api.isApiUrl(`${location.origin}/api/v1/auth/me`)).toBeTrue();
        });

        it('refuse un domaine tiers même si son chemin contient /api/v1/', () => {
            expect(api.isApiUrl('https://tiers.example.com/api/v1/collect')).toBeFalse();
            expect(api.isApiUrl('//tiers.example.com/api/v1/collect')).toBeFalse();
            expect(api.isApiUrl('/api/v10/products')).toBeFalse();
            expect(api.isApiUrl('/assets/i18n/fr.json')).toBeFalse();
        });
    });
});
