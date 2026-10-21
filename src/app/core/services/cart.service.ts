import { Injectable, computed, inject, signal } from '@angular/core';
import { HttpContext } from '@angular/common/http';
import { Observable, tap } from 'rxjs';
import { ApiService } from './api.service';
import { AuthService } from './auth.service';
import { NotificationService } from './notification.service';
import { SKIP_ERROR_TOAST } from '../interceptors/http-context';
import { apiErrorMessage } from '../interceptors/http.interceptor';
import { Cart, CartItem } from '@shared/models/cart.model';
import { Product } from '@shared/models/product.model';

const GUEST_KEY = 'lm.guestCart';

/**
 * Panier : persistant côté serveur pour un client connecté, en localStorage pour
 * un invité. Le panier invité est fusionné dans le panier serveur à la connexion.
 * Les mises à jour sont optimistes puis réconciliées avec la réponse de l'API.
 */
@Injectable({ providedIn: 'root' })
export class CartService {
    private readonly api = inject(ApiService);
    private readonly auth = inject(AuthService);
    private readonly notification = inject(NotificationService);

    private readonly itemsSignal = signal<CartItem[]>([]);
    private readonly loadingSignal = signal(false);

    readonly cartItems = this.itemsSignal.asReadonly();
    readonly loading = this.loadingSignal.asReadonly();
    readonly itemCount = computed(() => this.itemsSignal().reduce((sum, item) => sum + item.quantity, 0));
    readonly totalAmount = computed(() =>
        this.itemsSignal().reduce((sum, item) => sum + (item.product?.price ?? 0) * item.quantity, 0)
    );
    readonly isEmpty = computed(() => this.itemsSignal().length === 0);

    constructor() {
        this.auth.onLogin(() => this.mergeGuestCart());
        this.auth.onLogout(() => this.itemsSignal.set(this.readGuestCart()));
        // Différé : AuthService finit d'initialiser la session.
        queueMicrotask(() => this.loadCart());
    }

    loadCart(): void {
        if (!this.auth.isAuthenticated()) {
            this.itemsSignal.set(this.readGuestCart());
            return;
        }
        this.loadingSignal.set(true);
        this.api.get<Cart>('/cart', {}, { context: silent() }).subscribe({
            next: cart => this.apply(cart),
            error: () => this.loadingSignal.set(false)
        });
    }

    quantityOf(productId: number): number {
        return this.itemsSignal().find(item => item.productId === productId)?.quantity ?? 0;
    }

    addToCart(product: Product, quantity = 1): void {
        if (!product.inStock && product.stock <= 0) {
            this.notification.warning('Ce produit est en rupture de stock');
            return;
        }
        const existing = this.itemsSignal().find(item => item.productId === product.id);
        const max = maxQuantity(product);
        if ((existing?.quantity ?? 0) + quantity > max) {
            this.notification.warning(`Maximum ${max} disponible(s) pour ce produit`);
            return;
        }
        if (existing) {
            this.updateQuantity(existing.id, existing.quantity + quantity);
            this.notification.success(`${product.name} : quantité mise à jour`);
            return;
        }
        const optimistic: CartItem = {
            id: -Date.now(),
            productId: product.id,
            quantity,
            addedAt: new Date().toISOString(),
            product
        };
        const snapshot = this.itemsSignal();
        this.itemsSignal.set([...snapshot, optimistic]);
        this.notification.success(`${product.name} ajouté au panier`);

        if (this.auth.isAuthenticated()) {
            this.sync(this.api.post<Cart>('/cart/items', { productId: product.id, quantity }, { context: silent() }), snapshot);
        } else {
            this.writeGuestCart();
        }
    }

    updateQuantity(itemId: number, quantity: number): void {
        if (quantity <= 0) {
            this.removeFromCart(itemId);
            return;
        }
        const snapshot = this.itemsSignal();
        const item = snapshot.find(i => i.id === itemId);
        if (!item) return;
        const max = item.product ? maxQuantity(item.product) : Infinity;
        if (quantity > max) {
            this.notification.warning(`Maximum ${max} disponible(s) pour ce produit`);
            return;
        }
        this.itemsSignal.set(snapshot.map(i => (i.id === itemId ? { ...i, quantity } : i)));
        if (this.auth.isAuthenticated() && itemId > 0) {
            this.sync(this.api.patch<Cart>(`/cart/items/${itemId}`, { quantity }, { context: silent() }), snapshot);
        } else {
            this.writeGuestCart();
        }
    }

    updateQuantityByProductId(productId: number, quantity: number): void {
        const item = this.itemsSignal().find(i => i.productId === productId);
        if (item) this.updateQuantity(item.id, quantity);
    }

    removeFromCart(itemId: number): void {
        const snapshot = this.itemsSignal();
        const item = snapshot.find(i => i.id === itemId);
        this.itemsSignal.set(snapshot.filter(i => i.id !== itemId));
        if (item) this.notification.info(`${item.product?.name ?? 'Article'} retiré du panier`);
        if (this.auth.isAuthenticated() && itemId > 0) {
            this.sync(this.api.delete<Cart>(`/cart/items/${itemId}`, { context: silent() }), snapshot);
        } else {
            this.writeGuestCart();
        }
    }

    clearCart(): void {
        this.itemsSignal.set([]);
        if (this.auth.isAuthenticated()) {
            this.api.delete('/cart', { context: silent() }).subscribe();
        }
        this.writeGuestCart();
    }

    /** Retire localement des articles qui viennent d'être commandés (le serveur l'a déjà fait). */
    removeOrderedProducts(productIds: number[]): void {
        this.itemsSignal.update(items => items.filter(i => !productIds.includes(i.productId)));
        if (!this.auth.isAuthenticated()) this.writeGuestCart();
    }

    // --- Interne -------------------------------------------------------------
    private sync(request: Observable<Cart>, rollback: CartItem[]): void {
        request.subscribe({
            next: cart => this.apply(cart),
            error: error => {
                this.itemsSignal.set(rollback);
                this.notification.error(apiErrorMessage(error));
            }
        });
    }

    private apply(cart: Cart): void {
        this.itemsSignal.set(cart.items);
        this.loadingSignal.set(false);
    }

    private mergeGuestCart(): void {
        const guest = this.readGuestCart();
        storage()?.removeItem(GUEST_KEY);
        const merge$ = guest.length
            ? this.api.post<Cart>('/cart/merge', {
                  items: guest.map(i => ({ productId: i.productId, quantity: i.quantity }))
              }, { context: silent() })
            : this.api.get<Cart>('/cart', {}, { context: silent() });
        merge$.pipe(tap(cart => this.apply(cart))).subscribe({ error: () => this.loadingSignal.set(false) });
    }

    private readGuestCart(): CartItem[] {
        try {
            return JSON.parse(storage()?.getItem(GUEST_KEY) ?? '[]') as CartItem[];
        } catch {
            return [];
        }
    }

    private writeGuestCart(): void {
        if (this.auth.isAuthenticated()) return;
        storage()?.setItem(GUEST_KEY, JSON.stringify(this.itemsSignal()));
    }
}

/** Quantité maximale commandable : stock disponible, borné par `maxOrder` s'il est défini. */
function maxQuantity(product: Product): number {
    return Math.min(product.stock, product.maxOrder ?? Infinity);
}

function storage(): Storage | null {
    return typeof localStorage !== 'undefined' ? localStorage : null;
}

function silent(): HttpContext {
    return new HttpContext().set(SKIP_ERROR_TOAST, true);
}
