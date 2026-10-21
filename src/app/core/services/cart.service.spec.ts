import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Router, provideRouter } from '@angular/router';

import { CartService } from './cart.service';
import { AuthService } from './auth.service';
import { NotificationService } from './notification.service';
import { Cart, CartItem } from '@shared/models/cart.model';
import { Product } from '@shared/models/product.model';
import { authResponse, clearStorage, flushMicrotasks, makeUser, seedSession } from '../../../testing/auth-fixtures';

const GUEST_KEY = 'lm.guestCart';

function product(overrides: Partial<Product> = {}): Product {
    return {
        id: 10, vendorId: 1, regionId: null, name: 'Mil local', slug: 'mil-local', description: '', category: 'Céréales',
        categoryId: 1, subCategory: null, price: 500, compareAtPrice: null, unit: 'kg', images: [], stock: 5, inStock: true,
        minOrder: 1, maxOrder: null, rating: 0, reviewCount: 0, soldCount: 0, featured: false, tags: [], attributes: {},
        isActive: true, createdAt: '2026-01-01T00:00:00Z', updatedAt: null, vendor: null,
        ...overrides
    };
}

function serverCart(items: CartItem[]): Cart {
    return { items, totalItems: items.reduce((s, i) => s + i.quantity, 0), totalAmount: 0 };
}

function item(id: number, p: Product, quantity: number): CartItem {
    return { id, productId: p.id, quantity, addedAt: '2026-01-01T00:00:00Z', product: p };
}

function guestCart(): CartItem[] {
    return JSON.parse(localStorage.getItem(GUEST_KEY) ?? '[]');
}

describe('CartService', () => {
    let backend: HttpTestingController;
    let notification: jasmine.SpyObj<NotificationService>;

    async function setup(options: { loggedIn: boolean; guest?: CartItem[] }): Promise<{ cart: CartService; auth: AuthService }> {
        if (options.loggedIn) seedSession();
        if (options.guest) localStorage.setItem(GUEST_KEY, JSON.stringify(options.guest));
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
        spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);
        const auth = TestBed.inject(AuthService);
        const cart = TestBed.inject(CartService);
        await flushMicrotasks();
        backend.match('/api/v1/auth/me').forEach(r => r.flush(makeUser()));
        return { cart, auth };
    }

    beforeEach(() => clearStorage());
    afterEach(() => {
        backend.verify();
        clearStorage();
    });

    describe('panier invité', () => {
        it('restaure le panier depuis le localStorage sans appeler l\'API', async () => {
            const p = product();
            const { cart } = await setup({ loggedIn: false, guest: [item(-1, p, 2)] });
            expect(cart.itemCount()).toBe(2);
            expect(cart.totalAmount()).toBe(1000);
            backend.expectNone('/api/v1/cart');
        });

        it('ajoute et persiste localement, puis incrémente un article existant', async () => {
            const { cart } = await setup({ loggedIn: false });
            const p = product();
            cart.addToCart(p, 2);
            expect(cart.quantityOf(p.id)).toBe(2);
            expect(guestCart().length).toBe(1);
            expect(guestCart()[0].quantity).toBe(2);

            cart.addToCart(p, 1);
            expect(cart.quantityOf(p.id)).toBe(3);
            expect(guestCart()[0].quantity).toBe(3);
            expect(cart.itemCount()).toBe(3);
        });

        it('retire l\'article quand la quantité tombe à 0', async () => {
            const p = product();
            const { cart } = await setup({ loggedIn: false, guest: [item(-1, p, 1)] });
            cart.updateQuantity(-1, 0);
            expect(cart.isEmpty()).toBeTrue();
            expect(guestCart()).toEqual([]);
        });
    });

    describe('bornes de quantité', () => {
        it('refuse un produit en rupture de stock', async () => {
            const { cart } = await setup({ loggedIn: false });
            cart.addToCart(product({ stock: 0, inStock: false }));
            expect(cart.isEmpty()).toBeTrue();
            expect(notification.warning).toHaveBeenCalledWith('Ce produit est en rupture de stock');
        });

        it('ne dépasse jamais le stock, à l\'ajout comme à la mise à jour', async () => {
            const { cart } = await setup({ loggedIn: false });
            const p = product({ stock: 3 });
            cart.addToCart(p, 5);
            expect(cart.quantityOf(p.id)).toBe(0);
            expect(notification.warning).toHaveBeenCalledWith('Maximum 3 disponible(s) pour ce produit');

            cart.addToCart(p, 3);
            cart.addToCart(p, 1);
            expect(cart.quantityOf(p.id)).toBe(3);
            expect(notification.success).not.toHaveBeenCalledWith('Mil local : quantité mise à jour');

            cart.updateQuantityByProductId(p.id, 4);
            expect(cart.quantityOf(p.id)).toBe(3);
        });

        it('respecte maxOrder quand il est inférieur au stock', async () => {
            const { cart } = await setup({ loggedIn: false });
            const p = product({ stock: 50, maxOrder: 2 });
            cart.addToCart(p, 2);
            cart.updateQuantityByProductId(p.id, 3);
            expect(cart.quantityOf(p.id)).toBe(2);
            expect(notification.warning).toHaveBeenCalledWith('Maximum 2 disponible(s) pour ce produit');
        });
    });

    describe('client connecté', () => {
        it('charge le panier serveur au démarrage', async () => {
            const p = product();
            const { cart } = await setup({ loggedIn: true });
            backend.expectOne('/api/v1/cart').flush(serverCart([item(7, p, 2)]));
            expect(cart.quantityOf(p.id)).toBe(2);
        });

        it('ajout optimiste puis réconciliation avec la réponse de l\'API', async () => {
            const p = product();
            const { cart } = await setup({ loggedIn: true });
            backend.expectOne('/api/v1/cart').flush(serverCart([]));

            cart.addToCart(p, 2);
            expect(cart.quantityOf(p.id)).toBe(2); // avant la réponse
            const req = backend.expectOne('/api/v1/cart/items');
            expect(req.request.body).toEqual({ productId: p.id, quantity: 2 });
            req.flush(serverCart([item(42, p, 2)]));
            expect(cart.cartItems()[0].id).toBe(42);
            expect(localStorage.getItem(GUEST_KEY)).toBeNull();
        });

        it('annule l\'ajout et affiche l\'erreur si l\'API refuse', async () => {
            const p = product();
            const { cart } = await setup({ loggedIn: true });
            backend.expectOne('/api/v1/cart').flush(serverCart([]));

            cart.addToCart(p, 1);
            backend.expectOne('/api/v1/cart/items').flush(
                { code: 'business_rule', message: 'Boutique fermée' },
                { status: 422, statusText: 'Unprocessable' }
            );
            expect(cart.isEmpty()).toBeTrue();
            expect(notification.error).toHaveBeenCalledWith('Boutique fermée');
        });

        it('rétablit la quantité précédente si la mise à jour échoue', async () => {
            const p = product();
            const { cart } = await setup({ loggedIn: true });
            backend.expectOne('/api/v1/cart').flush(serverCart([item(7, p, 2)]));

            cart.updateQuantity(7, 4);
            expect(cart.quantityOf(p.id)).toBe(4);
            const req = backend.expectOne('/api/v1/cart/items/7');
            expect(req.request.method).toBe('PATCH');
            req.flush(null, { status: 0, statusText: 'Unknown Error' });
            expect(cart.quantityOf(p.id)).toBe(2);
            expect(notification.error).toHaveBeenCalledWith('Connexion impossible. Vérifiez votre réseau.');
        });

        it('suppression optimiste rétablie en cas d\'échec', async () => {
            const p = product();
            const { cart } = await setup({ loggedIn: true });
            backend.expectOne('/api/v1/cart').flush(serverCart([item(7, p, 1)]));
            cart.removeFromCart(7);
            expect(cart.isEmpty()).toBeTrue();
            backend.expectOne(r => r.method === 'DELETE' && r.url === '/api/v1/cart/items/7')
                .flush(null, { status: 500, statusText: 'Server Error' });
            expect(cart.quantityOf(p.id)).toBe(1);
        });
    });

    describe('connexion / déconnexion', () => {
        it('fusionne le panier invité dans le panier serveur à la connexion', async () => {
            const p = product();
            const other = product({ id: 11, name: 'Karité' });
            const { cart, auth } = await setup({ loggedIn: false, guest: [item(-1, p, 2), item(-2, other, 1)] });

            auth.login({ email: 'c@test.bf', password: 'x' }).subscribe();
            backend.expectOne('/api/v1/auth/login').flush(authResponse());

            const merge = backend.expectOne('/api/v1/cart/merge');
            expect(merge.request.method).toBe('POST');
            expect(merge.request.body).toEqual({ items: [{ productId: 10, quantity: 2 }, { productId: 11, quantity: 1 }] });
            expect(localStorage.getItem(GUEST_KEY)).toBeNull();
            merge.flush(serverCart([item(1, p, 5), item(2, other, 1)]));
            expect(cart.quantityOf(p.id)).toBe(5);
            expect(cart.itemCount()).toBe(6);
        });

        it('recharge simplement le panier serveur si le panier invité est vide', async () => {
            const p = product();
            const { cart, auth } = await setup({ loggedIn: false });
            auth.login({ email: 'c@test.bf', password: 'x' }).subscribe();
            backend.expectOne('/api/v1/auth/login').flush(authResponse());
            backend.expectNone('/api/v1/cart/merge');
            backend.expectOne('/api/v1/cart').flush(serverCart([item(3, p, 1)]));
            expect(cart.quantityOf(p.id)).toBe(1);
        });

        it('vide le panier affiché à la déconnexion (retour au panier invité)', async () => {
            const p = product();
            const { cart, auth } = await setup({ loggedIn: true });
            backend.expectOne('/api/v1/cart').flush(serverCart([item(7, p, 2)]));
            auth.logout({ silent: true, revoke: false, redirect: false });
            expect(cart.isEmpty()).toBeTrue();
        });
    });
});
