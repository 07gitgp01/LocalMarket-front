import { Component, Input, Output, EventEmitter, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import { MatCardModule } from '@angular/material/card';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatChipsModule } from '@angular/material/chips';
import { MatTooltipModule } from '@angular/material/tooltip';

import { Product } from '@shared/models/product.model';
import { CartService } from '@core/services/cart.service';
import { WishlistService } from '@core/services/wishlist.service';
import { RatingStarsComponent } from '../rating-stars/rating-stars.component';

/** Image neutre affichée quand un produit n'a pas d'image ou qu'elle ne se charge pas. */
export const PRODUCT_IMAGE_FALLBACK =
  'data:image/svg+xml;charset=UTF-8,' +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300" viewBox="0 0 400 300">' +
      '<rect width="400" height="300" fill="#f4f4f0"/>' +
      '<path d="M170 120h60l10 15h20v55h-120v-55h20z" fill="none" stroke="#cfcfc6" stroke-width="6" stroke-linejoin="round"/>' +
      '<circle cx="200" cy="162" r="16" fill="none" stroke="#cfcfc6" stroke-width="6"/>' +
    '</svg>'
  );

/** Remplace une image cassée par l'image de repli (une seule fois, pour éviter les boucles). */
export function useImageFallback(event: Event, fallback = PRODUCT_IMAGE_FALLBACK): void {
  const img = event.target as HTMLImageElement | null;
  if (img && img.src !== fallback) img.src = fallback;
}

@Component({
    selector: 'app-product-card',
    standalone: true,
    imports: [
        CommonModule,
        RouterLink,
        MatCardModule,
        MatButtonModule,
        MatIconModule,
        MatChipsModule,
        MatTooltipModule,
        RatingStarsComponent
    ],
    template: `
    <!-- Grid View -->
    <mat-card *ngIf="viewMode === 'grid'" class="h-full flex flex-col product-card transition-all duration-300 hover:shadow-lg group">
      <!-- Image Container -->
      <div class="relative overflow-hidden bg-gray-100 image-container-grid">
        <!-- Badge Local -->
        <div class="absolute top-2 left-2 z-10" *ngIf="originLabel">
          <span class="bg-green-600 text-white text-xs font-bold px-2 py-1 rounded-full shadow-sm flex items-center gap-1">
            <mat-icon class="text-xs h-3 w-3" aria-hidden="true">place</mat-icon>
            {{ originLabel }}
          </span>
        </div>

        <!-- Badge Promo -->
        <div *ngIf="hasDiscount" class="absolute top-2 right-2 z-10">
          <span class="bg-red-500 text-white text-xs font-bold px-2 py-1 rounded shadow-sm">
            -{{ discountPercentage }}%
          </span>
        </div>

        <!-- Product Image -->
        <a [routerLink]="['/products', product.id]" class="block w-full h-full" [attr.aria-label]="'Voir ' + product.name">
          <img
            [src]="mainImage"
            [alt]="product.name"
            class="product-image-grid"
            loading="lazy"
            (error)="onImageError($event)"
          >
        </a>

        <!-- Quick Actions (Hover) -->
        <div class="absolute -bottom-10 left-0 right-0 p-2 flex justify-center gap-2 transition-all duration-300 group-hover:bottom-0 bg-gradient-to-t from-black/50 to-transparent">
          <button mat-mini-fab color="accent" type="button" (click)="addToCart($event)" [disabled]="outOfStock"
                  matTooltip="Ajouter au panier" [attr.aria-label]="'Ajouter ' + product.name + ' au panier'">
            <mat-icon>add_shopping_cart</mat-icon>
          </button>
          <button mat-mini-fab type="button" class="!bg-white !text-gray-800" (click)="toggleWishlist($event)"
                  [matTooltip]="inWishlist ? 'Retirer des favoris' : 'Ajouter aux favoris'"
                  [attr.aria-label]="(inWishlist ? 'Retirer des favoris : ' : 'Ajouter aux favoris : ') + product.name"
                  [attr.aria-pressed]="inWishlist">
            <mat-icon>{{ inWishlist ? 'favorite' : 'favorite_border' }}</mat-icon>
          </button>
        </div>
      </div>

      <!-- Content -->
      <div class="p-4 flex-grow flex flex-col">
        <!-- Vendeur -->
        <a *ngIf="product.vendor; else noVendorGrid" [routerLink]="['/vendors', product.vendorId]"
           class="text-xs text-gray-500 mb-1 flex items-center gap-1 no-underline hover:text-green-700">
          <mat-icon class="text-xs h-3 w-3" aria-hidden="true">store</mat-icon>
          <span class="truncate">{{ product.vendor.shopName }}</span>
          <mat-icon *ngIf="product.vendor.verified" class="text-xs h-3 w-3 text-green-700" aria-label="Boutique vérifiée">verified</mat-icon>
        </a>
        <ng-template #noVendorGrid><div class="mb-1"></div></ng-template>

        <!-- Titre -->
        <a [routerLink]="['/products', product.id]" class="font-bold text-gray-800 mb-1 hover:text-green-700 line-clamp-2 no-underline">
          {{ product.name }}
        </a>

        <!-- Rating -->
        <div class="mb-2">
            <app-rating-stars [rating]="product.rating || 0" [count]="product.reviewCount || 0" [size]="14"></app-rating-stars>
        </div>

        <div class="flex-grow"></div>

        <!-- Prix et Actions -->
        <div class="mt-2">
          <div class="mb-3">
            <div *ngIf="hasDiscount" class="text-xs text-gray-400 line-through">
              {{ product.compareAtPrice | number:'1.0-0' }} FCFA
            </div>
            <div class="text-lg font-bold text-green-700">
              {{ product.price | number:'1.0-0' }} FCFA
              <span class="text-xs font-normal text-gray-500">/ {{ product.unit }}</span>
            </div>
          </div>

          <!-- Bouton Ajouter au panier -->
          <button
            mat-raised-button
            color="primary"
            type="button"
            class="w-full !py-2"
            (click)="addToCart($event)"
            [disabled]="outOfStock"
          >
            <mat-icon class="mr-1">add_shopping_cart</mat-icon>
            {{ outOfStock ? 'Rupture de stock' : 'Ajouter au panier' }}
          </button>
        </div>
      </div>
    </mat-card>

    <!-- List View -->
    <mat-card *ngIf="viewMode === 'list'" class="product-card-list transition-all duration-300 hover:shadow-lg">
      <div class="flex gap-4 p-4">
        <!-- Image Container -->
        <div class="relative overflow-hidden rounded-lg flex-shrink-0 list-image">
          <!-- Badge Local -->
          <div class="absolute top-2 left-2 z-10" *ngIf="originLabel">
            <span class="bg-green-600 text-white text-xs font-bold px-2 py-1 rounded-full shadow-sm flex items-center gap-1">
              <mat-icon class="text-xs h-3 w-3" aria-hidden="true">place</mat-icon>
              {{ originLabel }}
            </span>
          </div>

          <!-- Badge Promo -->
          <div *ngIf="hasDiscount" class="absolute top-2 right-2 z-10">
            <span class="bg-red-500 text-white text-xs font-bold px-2 py-1 rounded shadow-sm">
              -{{ discountPercentage }}%
            </span>
          </div>

          <!-- Product Image -->
          <a [routerLink]="['/products', product.id]" class="block h-full w-full" [attr.aria-label]="'Voir ' + product.name">
            <img
              [src]="mainImage"
              [alt]="product.name"
              class="w-full h-full object-cover object-center transition-transform duration-300 hover:scale-105"
              loading="lazy"
              (error)="onImageError($event)"
            >
          </a>
        </div>

        <!-- Content -->
        <div class="flex-grow flex flex-col justify-between">
          <div>
            <!-- Vendeur -->
            <a *ngIf="product.vendor" [routerLink]="['/vendors', product.vendorId]"
               class="text-sm text-gray-500 mb-2 flex items-center gap-1 no-underline hover:text-green-700">
              <mat-icon class="text-sm h-4 w-4" aria-hidden="true">store</mat-icon>
              <span>{{ product.vendor.shopName }}</span>
              <span *ngIf="product.vendor.location.city" class="text-gray-400">· {{ product.vendor.location.city }}</span>
            </a>

            <!-- Titre -->
            <a [routerLink]="['/products', product.id]" class="text-xl font-bold text-gray-800 mb-2 hover:text-green-700 line-clamp-2 no-underline block">
              {{ product.name }}
            </a>

            <!-- Description -->
            <p class="text-sm text-gray-600 mb-3 line-clamp-2">
              {{ product.description }}
            </p>

            <!-- Rating -->
            <div class="mb-2">
              <app-rating-stars [rating]="product.rating || 0" [count]="product.reviewCount || 0" [size]="16"></app-rating-stars>
            </div>

            <!-- Stock Status -->
            <div class="flex items-center gap-2 mb-2">
              <mat-chip *ngIf="!outOfStock" class="!bg-green-100 !text-green-800 !text-xs !h-6">
                <mat-icon class="text-xs" aria-hidden="true">check_circle</mat-icon>
                En stock ({{ product.stock }})
              </mat-chip>
              <mat-chip *ngIf="outOfStock" class="!bg-red-100 !text-red-800 !text-xs !h-6">
                <mat-icon class="text-xs" aria-hidden="true">cancel</mat-icon>
                Rupture de stock
              </mat-chip>
            </div>
          </div>

          <!-- Prix et Actions -->
          <div class="flex items-center justify-between mt-4">
            <div>
              <div *ngIf="hasDiscount" class="text-sm text-gray-400 line-through">
                {{ product.compareAtPrice | number:'1.0-0' }} FCFA
              </div>
              <div class="text-2xl font-bold text-green-700">
                {{ product.price | number:'1.0-0' }} FCFA
                <span class="text-sm font-normal text-gray-500">/ {{ product.unit }}</span>
              </div>
            </div>

            <!-- Actions -->
            <div class="flex gap-2">
              <button mat-icon-button type="button" (click)="toggleWishlist($event)"
                      [matTooltip]="inWishlist ? 'Retirer des favoris' : 'Ajouter aux favoris'"
                      [attr.aria-label]="(inWishlist ? 'Retirer des favoris : ' : 'Ajouter aux favoris : ') + product.name"
                      [attr.aria-pressed]="inWishlist">
                <mat-icon>{{ inWishlist ? 'favorite' : 'favorite_border' }}</mat-icon>
              </button>
              <button mat-raised-button color="primary" type="button" (click)="addToCart($event)" [disabled]="outOfStock">
                <mat-icon>add_shopping_cart</mat-icon>
                Ajouter au panier
              </button>
            </div>
          </div>
        </div>
      </div>
    </mat-card>
  `,
  styles: [`
    .product-card {
      border: 1px solid #f0f0f0;
    }

    .product-card-list {
      border: 1px solid #f0f0f0;
    }

    .product-card-list:hover {
      border-color: #10b981;
    }

    /* Grid Image Container - Fixed uniform height */
    .image-container-grid {
      width: 100%;
      height: 240px;
      position: relative;
    }

    /* Grid Image - Uniform sizing */
    .product-image-grid {
      width: 100%;
      height: 100%;
      object-fit: cover;
      object-position: center;
      transition: transform 0.5s ease;
    }

    .group:hover .product-image-grid {
      transform: scale(1.1);
    }

    /* Fix image overflow */
    img {
      max-width: 100%;
      height: 100%;
      object-fit: cover;
    }

    /* Line clamp utilities */
    .line-clamp-2 {
      display: -webkit-box;
      -webkit-line-clamp: 2;
      -webkit-box-orient: vertical;
      overflow: hidden;
    }
    .list-image {
      width: 200px;
      height: 200px;
    }

    @media (max-width: 600px) {
      .list-image {
        width: 120px;
        height: 120px;
      }
    }
  `]
})
export class ProductCardComponent {
    private readonly cartService = inject(CartService);
    private readonly wishlistService = inject(WishlistService);

    @Input({ required: true }) product!: Product;
    @Input() viewMode: 'grid' | 'list' = 'grid';
    @Output() addCart = new EventEmitter<Product>();

    get mainImage(): string {
        return this.product.images?.[0] || PRODUCT_IMAGE_FALLBACK;
    }

    /** Origine affichée : attribut « origin » du produit, sinon région de la boutique. */
    get originLabel(): string {
        return this.product.attributes?.['origin'] || this.product.vendor?.location?.region || '';
    }

    get outOfStock(): boolean {
        return !this.product.inStock || this.product.stock <= 0;
    }

    get inWishlist(): boolean {
        return this.wishlistService.productIds().has(this.product.id);
    }

    get hasDiscount(): boolean {
        return !!this.product.compareAtPrice && this.product.compareAtPrice > this.product.price;
    }

    get discountPercentage(): number {
        if (!this.hasDiscount || !this.product.compareAtPrice) return 0;
        return Math.round(((this.product.compareAtPrice - this.product.price) / this.product.compareAtPrice) * 100);
    }

    onImageError(event: Event): void {
        useImageFallback(event);
    }

    addToCart(event: Event): void {
        event.stopPropagation();
        event.preventDefault();
        this.cartService.addToCart(this.product);
        this.addCart.emit(this.product);
    }

    toggleWishlist(event: Event): void {
        event.stopPropagation();
        event.preventDefault();
        this.wishlistService.toggleWishlist(this.product);
    }
}
