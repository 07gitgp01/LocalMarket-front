import { Component, Input, Output, EventEmitter, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import { MatIconModule } from '@angular/material/icon';

import { Product } from '@shared/models/product.model';
import { CartService } from '@core/services/cart.service';
import { WishlistService } from '@core/services/wishlist.service';
import { onThumbError, thumbUrl } from '@shared/utils/image';

/**
 * Image neutre affichée quand un produit n'a pas d'image ou qu'elle ne se charge pas.
 * (Ressource SVG autonome : les variables CSS n'y sont pas disponibles, les teintes
 * reprennent --surface-muted et --border-strong.)
 */
export const PRODUCT_IMAGE_FALLBACK =
  'data:image/svg+xml;charset=UTF-8,' +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300" viewBox="0 0 400 300">' +
      '<rect width="400" height="300" fill="#f4efe9"/>' +
      '<path d="M170 120h60l10 15h20v55h-120v-55h20z" fill="none" stroke="#d3cbc0" stroke-width="6" stroke-linejoin="round"/>' +
      '<circle cx="200" cy="162" r="16" fill="none" stroke="#d3cbc0" stroke-width="6"/>' +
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
    imports: [CommonModule, RouterLink, MatIconModule],
    template: `
    <article class="pc card-interactive" [class.pc--list]="viewMode === 'list'" [class.is-out]="outOfStock">
      <div class="pc-media">
        <a [routerLink]="['/products', product.id]" tabindex="-1" aria-hidden="true" class="pc-img-link">
          <img [src]="mainImage" alt="" loading="lazy" decoding="async" width="400" height="400" (error)="onImageError($event)">
        </a>
        <div class="pc-badges">
          <span *ngIf="hasDiscount" class="badge badge-accent">-{{ discountPercentage }} %</span>
          <span *ngIf="product.featured" class="badge pc-heart">
            <mat-icon aria-hidden="true">favorite</mat-icon><span class="truncate">Coup de cœur</span>
          </span>
          <span *ngIf="outOfStock" class="badge badge-danger">Rupture</span>
        </div>
        <button type="button" class="pc-wish" (click)="toggleWishlist($event)"
                [attr.aria-label]="(inWishlist ? 'Retirer des favoris : ' : 'Ajouter aux favoris : ') + product.name"
                [attr.aria-pressed]="inWishlist">
          <mat-icon aria-hidden="true" [class.pop]="inWishlist">{{ inWishlist ? 'favorite' : 'favorite_border' }}</mat-icon>
        </button>
      </div>

      <div class="pc-body">
        <div class="pc-top">
          <span *ngIf="regionLabel" class="badge badge-primary"><span class="truncate">{{ regionLabel }}</span></span>
          <span *ngIf="product.reviewCount" class="pc-rating" role="img"
                [attr.aria-label]="'Note : ' + (product.rating | number:'1.0-1') + ' sur 5, ' + product.reviewCount + ' avis'">
            <mat-icon aria-hidden="true">star</mat-icon>{{ product.rating | number:'1.1-1' }}
          </span>
        </div>
        <h3 class="pc-title"><a [routerLink]="['/products', product.id]">{{ product.name }}</a></h3>

        <p *ngIf="product.vendor as v" class="pc-meta">
          <a [routerLink]="['/vendors', product.vendorId]" class="pc-shop">
            <span class="truncate">{{ v.shopName }}</span>
            <mat-icon *ngIf="v.verified" class="pc-verified" aria-label="Boutique vérifiée">verified</mat-icon>
          </a>
          <span *ngIf="locationLabel" class="pc-loc">
            <mat-icon aria-hidden="true">place</mat-icon><span class="truncate">{{ locationLabel }}</span>
          </span>
        </p>

        <p *ngIf="viewMode === 'list' && product.description" class="pc-desc">{{ product.description }}</p>

        <div class="pc-foot">
          <div class="pc-prices">
            <span class="price">{{ product.price | number:'1.0-0' }}<span class="currency">FCFA</span></span>
            <span class="pc-unit">/ {{ product.unit }}</span>
            <s *ngIf="hasDiscount" class="price-compare"><span class="sr-only">Prix initial : </span>{{ product.compareAtPrice | number:'1.0-0' }} FCFA</s>
          </div>
          <button type="button" class="btn btn-accent pc-add" (click)="addToCart($event)" [disabled]="outOfStock"
                  [attr.aria-label]="outOfStock ? product.name + ' : rupture de stock' : 'Ajouter ' + product.name + ' au panier'">
            <mat-icon aria-hidden="true" [class.pop]="added">{{ added ? 'check' : 'add_shopping_cart' }}</mat-icon>
            <span>{{ outOfStock ? 'Indisponible' : (added ? 'Ajouté' : 'Ajouter') }}</span>
          </button>
        </div>
      </div>
    </article>
  `,
    styles: [`
    :host { display: block; min-width: 0; }
    .pc {
      position: relative; display: flex; flex-direction: column; height: 100%;
      background: var(--surface); border: 1px solid var(--border);
      border-radius: var(--radius-lg); box-shadow: var(--shadow-xs); overflow: hidden;
    }
    .pc-media { position: relative; aspect-ratio: 4 / 3; background: var(--surface-muted); overflow: hidden; }
    .pc-img-link, .pc-media img { display: block; width: 100%; height: 100%; }
    .pc-media img { object-fit: cover; transition: transform var(--dur-slow) var(--ease); }
    .pc:hover .pc-media img { transform: scale(1.05); }
    .is-out .pc-media img { opacity: .6; }
    .pc-badges {
      position: absolute; top: var(--space-2); left: var(--space-2); right: 52px;
      display: flex; flex-wrap: wrap; gap: var(--space-1); pointer-events: none;
    }
    .pc-badges .badge { box-shadow: var(--shadow-xs); max-width: 100%; min-width: 0; }
    .pc-rating { display: inline-flex; align-items: center; gap: 2px; margin-left: auto; font-size: var(--text-xs); font-weight: 600; }
    .pc-rating mat-icon { font-size: 14px; width: 14px; height: 14px; color: var(--gold); }
    .pc-heart { background: var(--gold-soft); color: var(--status-pending); }
    .pc-heart mat-icon { font-size: 13px; width: 13px; height: 13px; }
    .pc-wish {
      position: absolute; z-index: 1; top: var(--space-1); right: var(--space-1);
      display: grid; place-items: center; width: var(--tap-target); height: var(--tap-target);
      border: 0; border-radius: var(--radius-full); background: transparent; cursor: pointer; color: var(--text-secondary);
    }
    .pc-wish mat-icon {
      box-sizing: content-box; padding: 6px; border-radius: var(--radius-full);
      background: var(--surface); box-shadow: var(--shadow-sm); font-size: 20px; width: 20px; height: 20px;
    }
    .pc-wish:hover, .pc-wish[aria-pressed='true'] { color: var(--accent); }
    .pc-body { display: flex; flex-direction: column; gap: var(--space-1); flex: 1; padding: var(--space-3); min-width: 0; }
    .pc-top { display: flex; align-items: center; justify-content: space-between; gap: var(--space-2); }
    .pc-top .badge { min-width: 0; }
    .pc-title { margin: 0; font-size: var(--text-sm); font-weight: 600; line-height: 1.35; }
    .pc-title a { color: var(--text); display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
    .pc-title a::after { content: ''; position: absolute; inset: 0; }
    .pc-title a:hover { color: var(--primary); }
    .pc-meta {
      display: flex; flex-wrap: wrap; align-items: center; gap: 0 var(--space-2);
      margin: 0; font-size: var(--text-xs); color: var(--text-muted); min-width: 0;
    }
    .pc-shop, .pc-loc { display: inline-flex; align-items: center; gap: 2px; min-width: 0; max-width: 100%; }
    .pc-shop { position: relative; z-index: 1; color: var(--text-secondary); font-weight: 500; }
    .pc-shop:hover { color: var(--primary); }
    .pc-meta mat-icon { font-size: 14px; width: 14px; height: 14px; flex: none; }
    .pc-verified { color: var(--primary); }
    .truncate { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .pc-desc {
      margin: var(--space-1) 0; font-size: var(--text-sm); color: var(--text-secondary);
      display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden;
    }
    .pc-foot { margin-top: auto; padding-top: var(--space-3); display: flex; flex-direction: column; gap: var(--space-2); }
    .pc-prices { display: flex; flex-wrap: wrap; align-items: baseline; gap: 0 var(--space-2); }
    .pc-prices .price { font-size: var(--text-lg); color: var(--primary); }
    .pc-unit { font-size: var(--text-xs); color: var(--text-muted); }
    .pc-prices .price-compare { font-size: var(--text-xs); }
    .pc-add { position: relative; z-index: 1; width: 100%; padding: 0 var(--space-3); }
    /* Cartes étroites : le cœur seul, le texte reste lu par les lecteurs d'écran. */
    @media (max-width: 639.98px) {
      .pc-heart .truncate { position: absolute; width: 1px; height: 1px; clip-path: inset(50%); }
    }
    @media (min-width: 640px) {
      .pc-body { padding: var(--space-4); gap: var(--space-2); }
      .pc-title { font-size: var(--text-base); }
      .pc-prices .price { font-size: var(--text-xl); }
    }
    .pc--list { flex-direction: row; }
    .pc--list .pc-media { width: 120px; flex: none; aspect-ratio: 1; }
    @media (min-width: 640px) {
      .pc--list .pc-media { width: 220px; aspect-ratio: 4 / 3; }
      .pc--list .pc-foot { flex-direction: row; align-items: center; justify-content: space-between; }
      .pc--list .pc-add { width: auto; }
    }
  `]
})
export class ProductCardComponent {
    private readonly cartService = inject(CartService);
    private readonly wishlistService = inject(WishlistService);

    @Input({ required: true }) product!: Product;
    @Input() viewMode: 'grid' | 'list' = 'grid';
    @Output() addCart = new EventEmitter<Product>();

    /** Retour visuel bref après un ajout au panier. */
    added = false;
    private addedTimer?: ReturnType<typeof setTimeout>;

    /** Miniature 400 px : une carte n'a pas besoin de l'image pleine taille (réseaux lents). */
    get mainImage(): string {
        return thumbUrl(this.product.images?.[0]) || PRODUCT_IMAGE_FALLBACK;
    }

    /** Origine affichée : attribut « origin » du produit, sinon région de la boutique. */
    get originLabel(): string {
        return this.product.attributes?.['origin'] || this.product.vendor?.location?.region || '';
    }

    /** Région de la boutique (pastille). */
    get regionLabel(): string {
        return this.product.vendor?.location?.region || '';
    }

    /** Localité affichée : ville de la boutique, sinon origine du produit. */
    get locationLabel(): string {
        return this.product.vendor?.location?.city || this.originLabel;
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
        onThumbError(event, PRODUCT_IMAGE_FALLBACK);
    }

    addToCart(event: Event): void {
        event.stopPropagation();
        event.preventDefault();
        this.cartService.addToCart(this.product);
        this.addCart.emit(this.product);
        this.added = true;
        clearTimeout(this.addedTimer);
        this.addedTimer = setTimeout(() => (this.added = false), 1500);
    }

    toggleWishlist(event: Event): void {
        event.stopPropagation();
        event.preventDefault();
        this.wishlistService.toggleWishlist(this.product);
    }
}
