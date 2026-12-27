import { Component, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import { MatIconModule } from '@angular/material/icon';

import { Product } from '@shared/models/product.model';
import { WishlistService } from '@core/services/wishlist.service';
import { CartService } from '@core/services/cart.service';
import { EmptyStateComponent } from '@shared/components/empty-state/empty-state.component';
import { ThumbDirective } from '@shared/utils/thumb.directive';

@Component({
    selector: 'app-wishlist',
    standalone: true,
    imports: [
        ThumbDirective,
        CommonModule,
        RouterLink,
        MatIconModule,
        EmptyStateComponent
    ],
    template: `
    <header class="page-header">
      <div>
        <span class="eyebrow">Espace client</span>
        <h1>Mes favoris</h1>
        <p class="page-subtitle" aria-live="polite">{{ wishlistService.itemCount() }} produit{{ wishlistService.itemCount() > 1 ? 's' : '' }}</p>
      </div>
    </header>

    @if (wishlistService.itemCount() === 0) {
      <app-empty-state
        icon="favorite_border"
        title="Aucun favori pour l'instant"
        description="Touchez le cœur d'un produit pour le retrouver ici."
        actionLabel="Explorer les produits"
        actionRoute="/products">
      </app-empty-state>
    } @else {
      <ul class="wl-grid stagger" role="list">
        @for (item of wishlistService.wishlistItems(); track item.productId) {
          <li class="card card-interactive wl-card">
            @if (item.product; as product) {
              <div class="wl-media">
                @if (product.images.length) {
                  <img [appThumb]="product.images[0]" alt="" loading="lazy">
                } @else {
                  <mat-icon aria-hidden="true">image_not_supported</mat-icon>
                }
                <button type="button" class="btn btn-icon wl-remove" (click)="removeFromWishlist(item.productId)"
                        [attr.aria-label]="'Retirer ' + product.name + ' des favoris'">
                  <mat-icon aria-hidden="true">favorite</mat-icon>
                </button>
              </div>
              <div class="wl-body">
                <a [routerLink]="['/products', product.id]" class="wl-name">{{ product.name }}</a>
                <p class="wl-date">Ajouté le {{ item.addedAt | date:'dd/MM/yyyy' }}</p>
                <p class="price wl-price">{{ product.price | number:'1.0-0' }}<span class="currency">FCFA</span></p>
                <button type="button" class="btn btn-accent btn-block" (click)="addToCart(product)">
                  <mat-icon aria-hidden="true">add_shopping_cart</mat-icon> Ajouter au panier
                </button>
              </div>
            } @else {
              <div class="wl-body">
                <p class="wl-gone">Ce produit n'est plus disponible.</p>
                <p class="wl-date">Ajouté le {{ item.addedAt | date:'dd/MM/yyyy' }}</p>
                <button type="button" class="btn btn-outline btn-block" (click)="removeFromWishlist(item.productId)">
                  <mat-icon aria-hidden="true">delete_outline</mat-icon> Retirer
                </button>
              </div>
            }
          </li>
        }
      </ul>
    }
  `,
    styles: [`
    .wl-grid { list-style: none; margin: 0; padding: 0; display: grid; gap: var(--space-4); grid-template-columns: repeat(auto-fill, minmax(min(100%, 150px), 1fr)); }
    .wl-card { display: flex; flex-direction: column; padding: 0; overflow: hidden; }
    .wl-media { position: relative; aspect-ratio: 4 / 3; display: grid; place-items: center; background: var(--surface-muted); color: var(--text-muted); }
    .wl-media img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; }
    .wl-remove { position: absolute; top: var(--space-2); right: var(--space-2); background: rgb(255 255 255 / 0.92); color: var(--accent); box-shadow: var(--shadow-sm); }
    .wl-remove:hover { background: var(--surface); color: var(--accent-hover); }
    .wl-body { flex: 1; display: flex; flex-direction: column; gap: var(--space-1); padding: var(--space-4); }
    .wl-name { color: var(--text); font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .wl-name:hover { color: var(--primary); }
    .wl-date { margin: 0; font-size: var(--text-xs); color: var(--text-muted); }
    .wl-price { color: var(--primary); margin: var(--space-1) 0 var(--space-3); font-size: var(--text-xl); }
    .wl-body .btn { margin-top: auto; }
    @media (min-width: 640px) { .wl-grid { grid-template-columns: repeat(auto-fill, minmax(220px, 1fr)); } }
    @media (max-width: 639px) { .wl-body { padding: var(--space-3); } .wl-body .btn { padding-inline: var(--space-2); font-size: var(--text-sm); } .wl-body .btn .mat-icon { display: none; } }
    .wl-gone { margin: 0; color: var(--text-secondary); }
  `]
})
export class WishlistComponent {
    readonly wishlistService = inject(WishlistService);
    private readonly cartService = inject(CartService);

    removeFromWishlist(productId: number): void {
        this.wishlistService.removeFromWishlist(productId);
    }

    /** CartService affiche déjà la confirmation. */
    addToCart(product: Product): void {
        this.cartService.addToCart(product);
    }
}
