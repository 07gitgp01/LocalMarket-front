import { Component, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatCardModule } from '@angular/material/card';

import { Product } from '@shared/models/product.model';
import { WishlistService } from '@core/services/wishlist.service';
import { CartService } from '@core/services/cart.service';
import { EmptyStateComponent } from '@shared/components/empty-state/empty-state.component';

@Component({
    selector: 'app-wishlist',
    standalone: true,
    imports: [
        CommonModule,
        RouterLink,
        MatButtonModule,
        MatIconModule,
        MatCardModule,
        EmptyStateComponent
    ],
    template: `
    <div class="flex justify-between items-center mb-6">
      <h2 class="text-2xl font-bold text-gray-800">Ma Liste de Souhaits</h2>
      <span class="text-sm text-gray-500">{{ wishlistService.itemCount() }} article(s)</span>
    </div>

    @if (wishlistService.itemCount() === 0) {
      <app-empty-state
        icon="favorite_border"
        title="Votre liste de souhaits est vide"
        description="Ajoutez des produits à vos favoris pour les retrouver ici."
        actionLabel="Explorer les produits"
        actionRoute="/products">
      </app-empty-state>
    } @else {
      <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        @for (item of wishlistService.wishlistItems(); track item.productId) {
          <mat-card class="flex flex-col h-full hover:shadow-lg transition-shadow">
            @if (item.product; as product) {
              <div class="relative aspect-video overflow-hidden bg-gray-100">
                @if (product.images.length) {
                  <img [src]="product.images[0]" [alt]="product.name" class="w-full h-full object-cover" loading="lazy">
                }
                <button mat-icon-button color="warn" class="absolute top-2 right-2 bg-white"
                        (click)="removeFromWishlist(item.productId)"
                        [attr.aria-label]="'Retirer ' + product.name + ' de la liste de souhaits'">
                  <mat-icon>close</mat-icon>
                </button>
              </div>

              <div class="p-4 flex-grow flex flex-col">
                <a [routerLink]="['/products', product.id]" class="font-bold text-lg mb-1 truncate text-gray-800 hover:text-green-700 no-underline">
                  {{ product.name }}
                </a>
                <p class="text-xs text-gray-400 mb-2">Ajouté le {{ item.addedAt | date:'dd/MM/yyyy' }}</p>
                <div class="text-green-700 font-bold text-xl mb-4">{{ product.price | number:'1.0-0' }} FCFA</div>

                <div class="mt-auto flex gap-2">
                  <button mat-flat-button color="primary" class="flex-grow" (click)="addToCart(product)">
                    <mat-icon>shopping_cart</mat-icon> Ajouter au panier
                  </button>
                </div>
              </div>
            } @else {
              <div class="p-4 flex-grow flex flex-col gap-3">
                <p class="text-gray-500">Ce produit n'est plus disponible.</p>
                <p class="text-xs text-gray-400">Ajouté le {{ item.addedAt | date:'dd/MM/yyyy' }}</p>
                <button mat-stroked-button color="warn" class="mt-auto" (click)="removeFromWishlist(item.productId)">
                  <mat-icon>delete</mat-icon> Retirer
                </button>
              </div>
            }
          </mat-card>
        }
      </div>
    }
  `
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
