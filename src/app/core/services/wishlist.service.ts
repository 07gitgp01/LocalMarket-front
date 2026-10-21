import { Injectable, computed, inject, signal } from '@angular/core';
import { HttpContext } from '@angular/common/http';
import { ApiService } from './api.service';
import { AuthService } from './auth.service';
import { NotificationService } from './notification.service';
import { SKIP_ERROR_TOAST } from '../interceptors/http-context';
import { apiErrorMessage } from '../interceptors/http.interceptor';
import { WishlistItem } from '@shared/models/cart.model';
import { Product } from '@shared/models/product.model';

const GUEST_KEY = 'lm.guestWishlist';

/** Favoris : serveur si connecté, localStorage sinon ; fusion à la connexion. */
@Injectable({ providedIn: 'root' })
export class WishlistService {
    private readonly api = inject(ApiService);
    private readonly auth = inject(AuthService);
    private readonly notification = inject(NotificationService);

    private readonly itemsSignal = signal<WishlistItem[]>([]);

    readonly wishlistItems = this.itemsSignal.asReadonly();
    readonly itemCount = computed(() => this.itemsSignal().length);
    readonly productIds = computed(() => new Set(this.itemsSignal().map(item => item.productId)));

    constructor() {
        this.auth.onLogin(() => this.mergeGuestWishlist());
        this.auth.onLogout(() => this.itemsSignal.set(this.readGuest()));
        queueMicrotask(() => this.loadWishlist());
    }

    loadWishlist(): void {
        if (!this.auth.isAuthenticated()) {
            this.itemsSignal.set(this.readGuest());
            return;
        }
        this.api.get<WishlistItem[]>('/wishlist', {}, { context: silent() }).subscribe({
            next: items => this.itemsSignal.set(items)
        });
    }

    isInWishlist(productId: number): boolean {
        return this.productIds().has(productId);
    }

    toggleWishlist(product: Product): void {
        if (this.isInWishlist(product.id)) {
            this.removeFromWishlist(product.id);
        } else {
            this.addToWishlist(product);
        }
    }

    addToWishlist(product: Product): void {
        if (this.isInWishlist(product.id)) return;
        const snapshot = this.itemsSignal();
        this.itemsSignal.set([
            { id: -Date.now(), productId: product.id, addedAt: new Date().toISOString(), product },
            ...snapshot
        ]);
        this.notification.success('Ajouté à vos favoris');
        if (this.auth.isAuthenticated()) {
            this.api.post<WishlistItem>('/wishlist', { productId: product.id }, { context: silent() }).subscribe({
                next: saved => this.itemsSignal.update(items => items.map(i => (i.productId === product.id ? saved : i))),
                error: error => {
                    this.itemsSignal.set(snapshot);
                    this.notification.error(apiErrorMessage(error));
                }
            });
        } else {
            this.writeGuest();
        }
    }

    removeFromWishlist(productId: number): void {
        const snapshot = this.itemsSignal();
        this.itemsSignal.set(snapshot.filter(i => i.productId !== productId));
        this.notification.info('Retiré de vos favoris');
        if (this.auth.isAuthenticated()) {
            this.api.delete(`/wishlist/${productId}`, { context: silent() }).subscribe({
                error: error => {
                    this.itemsSignal.set(snapshot);
                    this.notification.error(apiErrorMessage(error));
                }
            });
        } else {
            this.writeGuest();
        }
    }

    clearWishlist(): void {
        this.itemsSignal.set([]);
        if (this.auth.isAuthenticated()) {
            this.api.delete('/wishlist', { context: silent() }).subscribe();
        }
        this.writeGuest();
    }

    private mergeGuestWishlist(): void {
        const guest = this.readGuest();
        storage()?.removeItem(GUEST_KEY);
        const request = guest.length
            ? this.api.post<WishlistItem[]>('/wishlist/merge', { productIds: guest.map(i => i.productId) }, { context: silent() })
            : this.api.get<WishlistItem[]>('/wishlist', {}, { context: silent() });
        request.subscribe({ next: items => this.itemsSignal.set(items) });
    }

    private readGuest(): WishlistItem[] {
        try {
            return JSON.parse(storage()?.getItem(GUEST_KEY) ?? '[]') as WishlistItem[];
        } catch {
            return [];
        }
    }

    private writeGuest(): void {
        if (this.auth.isAuthenticated()) return;
        storage()?.setItem(GUEST_KEY, JSON.stringify(this.itemsSignal()));
    }
}

function storage(): Storage | null {
    return typeof localStorage !== 'undefined' ? localStorage : null;
}

function silent(): HttpContext {
    return new HttpContext().set(SKIP_ERROR_TOAST, true);
}
