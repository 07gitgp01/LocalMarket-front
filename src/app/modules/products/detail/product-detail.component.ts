import { Component, DestroyRef, OnDestroy, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatDialogModule, MatDialog, MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';

@Component({
  selector: 'app-image-zoom-dialog',
  standalone: true,
  imports: [CommonModule, MatButtonModule, MatIconModule, MatDialogModule],
  template: `
    <div class="zoom-dialog">
      <button mat-icon-button class="close-btn" (click)="dialogRef.close()" aria-label="Fermer">
        <mat-icon>close</mat-icon>
      </button>
      <div class="zoom-image-wrapper">
        <img [src]="images[currentIndex]" [alt]="'Image ' + (currentIndex + 1)" class="zoom-image">
      </div>
      <div class="zoom-controls" *ngIf="images.length > 1">
        <button mat-icon-button (click)="prev()" [disabled]="currentIndex === 0" aria-label="Image précédente">
          <mat-icon>chevron_left</mat-icon>
        </button>
        <span class="zoom-counter">{{ currentIndex + 1 }} / {{ images.length }}</span>
        <button mat-icon-button (click)="next()" [disabled]="currentIndex === images.length - 1" aria-label="Image suivante">
          <mat-icon>chevron_right</mat-icon>
        </button>
      </div>
      <div class="zoom-thumbnails" *ngIf="images.length > 1">
        <button type="button" *ngFor="let img of images; let i = index" class="thumb-btn"
                [attr.aria-label]="'Afficher l’image ' + (i + 1)" (click)="currentIndex = i">
          <img [src]="img" [alt]="'Miniature ' + (i + 1)" class="thumb" [class.active]="i === currentIndex">
        </button>
      </div>
    </div>
  `,
  styles: [`
    .zoom-dialog { display: flex; flex-direction: column; align-items: center; background: #000; position: relative; min-height: 60vh; }
    .close-btn { position: absolute; top: 8px; right: 8px; color: white; z-index: 10; background: rgba(255,255,255,0.15); }
    .zoom-image-wrapper { flex: 1; display: flex; align-items: center; justify-content: center; padding: 2rem; }
    .zoom-image { max-width: 100%; max-height: 70vh; object-fit: contain; border-radius: 4px; }
    .zoom-controls { display: flex; align-items: center; gap: 1rem; color: white; padding: 0.5rem; }
    .zoom-controls button { color: white; }
    .zoom-counter { font-size: 0.9rem; min-width: 60px; text-align: center; }
    .zoom-thumbnails { display: flex; gap: 0.5rem; padding: 0.75rem; overflow-x: auto; }
    .thumb { width: 60px; height: 60px; object-fit: cover; border-radius: 4px; cursor: pointer; opacity: 0.6; border: 2px solid transparent; transition: all 0.2s; }
    .thumb.active { opacity: 1; border-color: #10b981; }
    .thumb:hover { opacity: 0.9; }
    .thumb-btn { padding: 0; border: none; background: none; cursor: pointer; }
  `]
})
export class ImageZoomDialogComponent {
  dialogRef = inject(MatDialogRef<ImageZoomDialogComponent>);
  data = inject<{ images: string[]; startIndex: number }>(MAT_DIALOG_DATA);
  images = this.data.images;
  currentIndex = this.data.startIndex;
  prev() { if (this.currentIndex > 0) this.currentIndex--; }
  next() { if (this.currentIndex < this.images.length - 1) this.currentIndex++; }
}

import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormsModule, FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatTabsModule } from '@angular/material/tabs';
import { MatSelectModule } from '@angular/material/select';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatTooltipModule } from '@angular/material/tooltip';
import { catchError, distinctUntilChanged, filter, map, of, switchMap, tap } from 'rxjs';

import { ProductService } from '@core/services/product.service';
import { VendorService } from '@core/services/vendor.service';
import { CartService } from '@core/services/cart.service';
import { WishlistService } from '@core/services/wishlist.service';
import { AuthService } from '@core/services/auth.service';
import { NotificationService } from '@core/services/notification.service';
import { SeoService } from '@core/services/seo.service';
import { apiErrorCode } from '@core/interceptors/http.interceptor';
import { Product, Vendor } from '@shared/models/product.model';
import { Category } from '@shared/models/category.model';
import { Review, ReviewSort } from '@shared/models/review.model';
import { Page } from '@shared/models/common.model';
import { LoadingSpinnerComponent } from '@shared/components/loading-spinner/loading-spinner.component';
import { EmptyStateComponent } from '@shared/components/empty-state/empty-state.component';
import { ErrorStateComponent } from '@shared/components/error-state/error-state.component';
import { RatingStarsComponent } from '@shared/components/rating-stars/rating-stars.component';
import { PRODUCT_IMAGE_FALLBACK, useImageFallback } from '@shared/components/product-card/product-card.component';

const REVIEWS_PAGE_SIZE = 5;

@Component({
  selector: 'app-product-detail',
  standalone: true,
  imports: [
    CommonModule, RouterLink, FormsModule, ReactiveFormsModule,
    MatButtonModule, MatIconModule, MatTabsModule,
    MatSelectModule, MatFormFieldModule, MatInputModule,
    MatDialogModule, MatTooltipModule,
    LoadingSpinnerComponent, EmptyStateComponent, ErrorStateComponent, RatingStarsComponent
  ],
  template: `
<app-loading-spinner *ngIf="loading()" message="Chargement du produit..."></app-loading-spinner>

<app-error-state
  *ngIf="!loading() && loadError()"
  [title]="notFound() ? 'Produit introuvable' : 'Une erreur est survenue'"
  [message]="notFound() ? 'Ce produit n\\'existe pas ou n\\'est plus disponible.' : 'Impossible de charger ce produit.'"
  [showRetry]="!notFound()"
  [showHome]="true"
  (retry)="retry()"
  (goHome)="goHome()">
</app-error-state>

<div *ngIf="!loading() && product() as product" class="pd-page">

  <!-- ── BREADCRUMB ── -->
  <div class="bc-bar">
    <nav class="bc-nav" aria-label="Fil d'Ariane">
      <a routerLink="/">Accueil</a>
      <mat-icon aria-hidden="true">chevron_right</mat-icon>
      <a routerLink="/products">Produits</a>
      <ng-container *ngIf="categorySlug() as slug">
        <mat-icon aria-hidden="true">chevron_right</mat-icon>
        <a [routerLink]="['/products']" [queryParams]="{ category: slug }">{{ product.category }}</a>
      </ng-container>
      <mat-icon aria-hidden="true">chevron_right</mat-icon>
      <span aria-current="page">{{ product.name }}</span>
    </nav>
    <div class="bc-acts">
      <button type="button" class="bc-btn" (click)="toggleWishlist()"
              [matTooltip]="isInWishlist() ? 'Retirer des favoris' : 'Ajouter aux favoris'"
              [attr.aria-label]="isInWishlist() ? 'Retirer des favoris' : 'Ajouter aux favoris'"
              [attr.aria-pressed]="isInWishlist()">
        <mat-icon [class.wl-on]="isInWishlist()">{{ isInWishlist() ? 'favorite' : 'favorite_border' }}</mat-icon>
      </button>
    </div>
  </div>

  <!-- ── MAIN ── -->
  <div class="pd-main">

    <!-- Gallery -->
    <div class="gallery-col">
      <button type="button" class="main-img-wrap" (click)="openImageZoom()" [disabled]="!product.images.length"
              aria-label="Agrandir l’image">
        <img [src]="selectedImage() || product.images[0] || fallbackImage" [alt]="product.name" class="main-img"
             (error)="onImageError($event)">

        <div class="img-badges">
          <span class="ibadge ibadge-g" *ngIf="product.attributes?.['origin']">
            <mat-icon aria-hidden="true">place</mat-icon>{{ product.attributes['origin'] }}
          </span>
          <span class="ibadge ibadge-b" *ngIf="product.attributes?.['certification']">
            {{ product.attributes['certification'] }}
          </span>
          <span class="ibadge ibadge-gold" *ngIf="product.featured">⭐ Coup de cœur</span>
        </div>

        <div class="img-disc" *ngIf="hasDiscount(product)">
          -{{ getDiscountPct(product) }}%
        </div>

        <div class="img-zoom" aria-hidden="true">
          <mat-icon>zoom_in</mat-icon>
        </div>
      </button>

      <div class="thumbs" *ngIf="product.images.length > 1">
        <button type="button" *ngFor="let img of product.images; let i = index"
                class="thumb" [class.thumb-on]="selectedImage() === img"
                [attr.aria-label]="'Afficher l\\'image ' + (i + 1)"
                (click)="selectedImage.set(img)">
          <img [src]="img" [alt]="product.name + ' - image ' + (i + 1)" (error)="onImageError($event)">
        </button>
      </div>
    </div>

    <!-- Info -->
    <div class="info-col">

      <div class="info-top">
        <span class="cat-pill">{{ product.category }}</span>
        <span class="pid">#{{ product.id }}</span>
      </div>

      <h1 class="pname">{{ product.name }}</h1>

      <a class="vendor-row" [routerLink]="['/vendors', product.vendorId]">
        <div class="va" aria-hidden="true">{{ (product.vendor?.shopName || 'B').charAt(0) }}</div>
        <div class="vi">
          <span class="vi-by">Vendu par</span>
          <span class="vi-name">{{ product.vendor?.shopName || 'Voir la boutique' }}</span>
        </div>
        <span class="v-verified" *ngIf="product.vendor?.verified">
          <mat-icon aria-hidden="true">verified</mat-icon> Vérifié
        </span>
        <mat-icon class="v-arr" aria-hidden="true">chevron_right</mat-icon>
      </a>

      <div class="rating-row">
        <app-rating-stars [rating]="product.rating" [showCount]="false" [size]="18"></app-rating-stars>
        <span class="rv">{{ product.rating | number:'1.1-1' }}</span>
        <span class="rc">({{ product.reviewCount }} avis)</span>
        <span class="dot" aria-hidden="true">•</span>
        <div class="stock-pill"
             [class.sp-ok]="product.stock > 20"
             [class.sp-low]="product.stock > 0 && product.stock <= 20"
             [class.sp-out]="product.stock <= 0">
          <span class="sp-dot" aria-hidden="true"></span>
          {{ product.stock > 20 ? 'En stock (' + product.stock + ')' :
             product.stock > 0  ? 'Stock limité (' + product.stock + ')' : 'Rupture' }}
        </div>
      </div>

      <div class="price-block">
        <span class="price-main">{{ product.price | number:'1.0-0' }} FCFA</span>
        <div class="price-row" *ngIf="hasDiscount(product)">
          <span class="price-old">{{ product.compareAtPrice | number:'1.0-0' }} FCFA</span>
          <span class="price-save">Économisez {{ (product.compareAtPrice ?? 0) - product.price | number:'1.0-0' }} FCFA</span>
        </div>
        <span class="price-unit">/ {{ product.unit }}</span>
      </div>

      <p class="pdesc">{{ product.description }}</p>

      <div class="tags-row" *ngIf="product.tags.length">
        <span *ngFor="let t of product.tags" class="tag">#{{ t }}</span>
      </div>

      <div class="limits" *ngIf="product.minOrder > 1 || product.maxOrder">
        <div *ngIf="product.minOrder > 1"><mat-icon aria-hidden="true">info_outline</mat-icon>Min : {{ product.minOrder }} {{ product.unit }}</div>
        <div *ngIf="product.maxOrder"><mat-icon aria-hidden="true">info_outline</mat-icon>Max : {{ product.maxOrder }} {{ product.unit }}</div>
      </div>

      <div class="cta-row">
        <div class="qty">
          <button type="button" (click)="decrementQuantity()" [disabled]="quantity <= minQuantity()" aria-label="Diminuer la quantité">
            <mat-icon>remove</mat-icon>
          </button>
          <input type="number" [(ngModel)]="quantity" (change)="validateQuantity()" aria-label="Quantité"
                 [min]="minQuantity()" [max]="maxQuantity()">
          <button type="button" (click)="incrementQuantity()" [disabled]="quantity >= maxQuantity()" aria-label="Augmenter la quantité">
            <mat-icon>add</mat-icon>
          </button>
        </div>
        <button type="button" class="btn-cart" (click)="addToCart()" [disabled]="outOfStock()">
          <mat-icon>shopping_cart</mat-icon>
          {{ outOfStock() ? 'Rupture de stock' : 'Ajouter au panier' }}
        </button>
        <button type="button" class="btn-wl" (click)="toggleWishlist()" [class.btn-wl-on]="isInWishlist()"
                [attr.aria-label]="isInWishlist() ? 'Retirer des favoris' : 'Ajouter aux favoris'"
                [attr.aria-pressed]="isInWishlist()">
          <mat-icon>{{ isInWishlist() ? 'favorite' : 'favorite_border' }}</mat-icon>
        </button>
      </div>

      <div class="trust-grid">
        <div class="trust-item">
          <div class="ti-icon ti-g" aria-hidden="true"><mat-icon>phone_android</mat-icon></div>
          <span>Mobile Money ou paiement à la livraison</span>
        </div>
        <div class="trust-item">
          <div class="ti-icon ti-b" aria-hidden="true"><mat-icon>local_shipping</mat-icon></div>
          <span>Livraison dans votre région</span>
        </div>
        <div class="trust-item">
          <div class="ti-icon ti-a" aria-hidden="true"><mat-icon>agriculture</mat-icon></div>
          <span>Producteur local</span>
        </div>
        <div class="trust-item" *ngIf="product.vendor?.verified">
          <div class="ti-icon ti-p" aria-hidden="true"><mat-icon>verified_user</mat-icon></div>
          <span>Boutique vérifiée</span>
        </div>
      </div>
    </div>
  </div>

  <!-- ── TABS ── -->
  <div class="tabs-wrap">
    <mat-tab-group animationDuration="0ms">

      <mat-tab label="Description">
        <div class="tab-body">
          <h3>À propos de ce produit</h3>
          <p>{{ product.description }}</p>
          <h4>Caractéristiques</h4>
          <div class="attrs">
            <div class="attr" *ngIf="product.attributes['origin'] || product.vendor?.location?.region">
              <span class="ak">Origine</span>
              <span class="av">{{ product.attributes['origin'] || product.vendor?.location?.region }}</span>
            </div>
            <div class="attr">
              <span class="ak">Catégorie</span>
              <span class="av">{{ product.category }}<ng-container *ngIf="product.subCategory"> · {{ product.subCategory }}</ng-container></span>
            </div>
            <div class="attr" *ngFor="let attribute of extraAttributes()">
              <span class="ak">{{ attribute.key }}</span>
              <span class="av">{{ attribute.value }}</span>
            </div>
            <div class="attr">
              <span class="ak">Unité</span>
              <span class="av">{{ product.unit }}</span>
            </div>
          </div>
        </div>
      </mat-tab>

      <mat-tab>
        <ng-template mat-tab-label>
          Avis clients
          <span class="tab-cnt">{{ product.reviewCount }}</span>
        </ng-template>
        <div class="tab-body">

          <div class="rv-summary">
            <div class="rsum-score">
              <div class="rsum-big">{{ product.rating | number:'1.1-1' }}</div>
              <app-rating-stars class="rsum-stars" [rating]="product.rating" [showCount]="false" [size]="18"></app-rating-stars>
              <div class="rsum-lbl">{{ product.reviewCount }} avis</div>
            </div>
            <div class="rsum-bars">
              <p class="rv-hint">
                Les avis marqués « Achat vérifié » proviennent de clients ayant reçu ce produit.
              </p>
            </div>
            <button type="button" class="btn-write" (click)="startReview()" *ngIf="!alreadyReviewed()">
              <mat-icon>rate_review</mat-icon> Écrire un avis
            </button>
          </div>

          <!-- Formulaire d'avis -->
          <form *ngIf="showReviewForm()" class="rv-form" [formGroup]="reviewForm" (ngSubmit)="submitReview()">
            <h4>Votre avis</h4>
            <div class="rv-form-rating">
              <span id="rv-rating-label">Votre note :</span>
              <app-rating-stars [rating]="reviewForm.controls.rating.value" [readonly]="false" [showCount]="false" [size]="28"
                                (ratingChange)="reviewForm.controls.rating.setValue($event)"></app-rating-stars>
            </div>
            <mat-form-field appearance="outline" class="rv-field">
              <mat-label>Titre (facultatif)</mat-label>
              <input matInput formControlName="title" maxlength="150">
            </mat-form-field>
            <mat-form-field appearance="outline" class="rv-field">
              <mat-label>Commentaire</mat-label>
              <textarea matInput formControlName="comment" rows="4" maxlength="2000" required></textarea>
              <mat-error *ngIf="reviewForm.controls.comment.invalid">Au moins 3 caractères.</mat-error>
            </mat-form-field>
            <div class="rv-form-actions">
              <button mat-button type="button" (click)="showReviewForm.set(false)">Annuler</button>
              <button mat-flat-button color="primary" type="submit" [disabled]="reviewForm.invalid || submittingReview()">
                {{ submittingReview() ? 'Envoi...' : 'Publier mon avis' }}
              </button>
            </div>
          </form>

          <div class="rv-filters">
            <mat-form-field class="rf">
              <mat-label>Note</mat-label>
              <mat-select [value]="reviewRating()" (selectionChange)="setReviewRating($event.value)">
                <mat-option [value]="null">Toutes</mat-option>
                <mat-option *ngFor="let r of [5,4,3,2,1]" [value]="r">{{ r }} ★</mat-option>
              </mat-select>
            </mat-form-field>
            <mat-form-field class="rf">
              <mat-label>Trier</mat-label>
              <mat-select [value]="reviewSort()" (selectionChange)="setReviewSort($event.value)">
                <mat-option value="date_desc">Plus récents</mat-option>
                <mat-option value="helpful_desc">Plus utiles</mat-option>
                <mat-option value="rating_desc">Note ↓</mat-option>
                <mat-option value="rating_asc">Note ↑</mat-option>
              </mat-select>
            </mat-form-field>
          </div>

          <!-- Skeleton while loading -->
          <div class="rv-skeleton" *ngIf="reviewsLoading()" aria-label="Chargement des avis">
            <div class="sk sk-w50"></div>
            <div class="sk sk-w80 sk-gap"></div>
            <div class="sk sk-w60 sk-gap"></div>
          </div>

          <ng-container *ngIf="!reviewsLoading()">
            <app-error-state *ngIf="reviewsError()" message="Impossible de charger les avis." (retry)="loadReviews()"></app-error-state>

            <app-empty-state
              *ngIf="!reviewsError() && reviews().length === 0"
              icon="rate_review"
              [title]="reviewRating() ? 'Aucun avis avec cette note' : 'Aucun avis'"
              [description]="reviewRating() ? undefined : 'Soyez le premier à donner votre avis !'"
              [compact]="true">
            </app-empty-state>

            <div class="rv-list">
              <article *ngFor="let review of reviews(); trackBy: trackById" class="rv-card"
                   [class.rv5]="review.rating === 5"
                   [class.rv4]="review.rating === 4"
                   [class.rv3]="review.rating === 3"
                   [class.rv-low]="review.rating <= 2">
                <div class="rv-top">
                  <div class="rv-av" aria-hidden="true">{{ initials(review) }}</div>
                  <div class="rv-meta">
                    <div class="rv-user">{{ authorName(review) }}</div>
                    <div class="rv-date">{{ getTimeAgo(review.createdAt) }}</div>
                  </div>
                  <app-rating-stars class="rv-stars" [rating]="review.rating" [showCount]="false" [size]="16"></app-rating-stars>
                </div>
                <h4 class="rv-title" *ngIf="review.title">{{ review.title }}</h4>
                <p class="rv-comment">{{ review.comment }}</p>
                <div class="rv-foot">
                  <button type="button" class="rv-helpful" (click)="markHelpful(review)"
                          [disabled]="helpfulVoted().has(review.id)"
                          [attr.aria-label]="'Marquer cet avis comme utile (' + review.helpful + ')'">
                    <mat-icon>thumb_up</mat-icon> Utile ({{ review.helpful }})
                  </button>
                  <span class="rv-verified" *ngIf="review.verified">
                    <mat-icon aria-hidden="true">verified</mat-icon> Achat vérifié
                  </span>
                </div>
              </article>
            </div>

            <nav class="rv-pager" *ngIf="reviewPages() > 1" aria-label="Pagination des avis">
              <button mat-stroked-button type="button" (click)="setReviewPage(reviewPage() - 1)" [disabled]="reviewPage() <= 1">
                <mat-icon>chevron_left</mat-icon> Précédents
              </button>
              <span aria-live="polite">Page {{ reviewPage() }} sur {{ reviewPages() }}</span>
              <button mat-stroked-button type="button" (click)="setReviewPage(reviewPage() + 1)" [disabled]="reviewPage() >= reviewPages()">
                Suivants <mat-icon iconPositionEnd>chevron_right</mat-icon>
              </button>
            </nav>
          </ng-container>
        </div>
      </mat-tab>

      <mat-tab label="Vendeur">
        <div class="tab-body" *ngIf="vendor() as vendor; else vendorSummary">
          <div class="vc">
            <img [src]="vendor.logo || fallbackImage" [alt]="'Logo ' + vendor.shopName" class="vc-logo" (error)="onImageError($event)">
            <div class="vc-info">
              <h3>{{ vendor.shopName }}</h3>
              <p>{{ vendor.description }}</p>
              <div class="vc-meta">
                <span><mat-icon aria-hidden="true">place</mat-icon>{{ vendor.location.city }}<ng-container *ngIf="vendor.location.region">, {{ vendor.location.region }}</ng-container></span>
                <span><mat-icon aria-hidden="true">inventory_2</mat-icon>{{ vendor.productCount }} produits</span>
                <span><mat-icon aria-hidden="true">star</mat-icon>{{ vendor.rating | number:'1.1-1' }} ({{ vendor.reviewCount }})</span>
              </div>
              <a class="btn-visit" [routerLink]="['/vendors', vendor.id]">
                <mat-icon>store</mat-icon> Visiter la boutique
              </a>
            </div>
          </div>
        </div>
        <ng-template #vendorSummary>
          <div class="tab-body" *ngIf="product.vendor as summary">
            <div class="vc">
              <img [src]="summary.logo || fallbackImage" [alt]="'Logo ' + summary.shopName" class="vc-logo" (error)="onImageError($event)">
              <div class="vc-info">
                <h3>{{ summary.shopName }}</h3>
                <div class="vc-meta">
                  <span><mat-icon aria-hidden="true">place</mat-icon>{{ summary.location.city }}</span>
                </div>
                <a class="btn-visit" [routerLink]="['/vendors', summary.id]">
                  <mat-icon>store</mat-icon> Visiter la boutique
                </a>
              </div>
            </div>
          </div>
        </ng-template>
      </mat-tab>
    </mat-tab-group>
  </div>

  <!-- ── SIMILAR PRODUCTS ── -->
  <section class="sim-section" *ngIf="!similarLoading() && similarProducts().length > 0">
    <div class="sim-head">
      <h2>Produits similaires</h2>
      <a *ngIf="categorySlug() as slug" routerLink="/products" [queryParams]="{ category: slug }" class="see-all">
        Voir tout <mat-icon aria-hidden="true">arrow_forward</mat-icon>
      </a>
    </div>
    <div class="sim-grid">
      <a *ngFor="let sim of similarProducts(); trackBy: trackById" class="sim-card" [routerLink]="['/products', sim.id]">
        <div class="sim-img">
          <img [src]="sim.images[0] || fallbackImage" [alt]="sim.name" loading="lazy" (error)="onImageError($event)">
          <div class="sim-disc" *ngIf="hasDiscount(sim)">-{{ getDiscountPct(sim) }}%</div>
        </div>
        <div class="sim-body">
          <div class="sim-stars">
            <app-rating-stars [rating]="sim.rating" [count]="sim.reviewCount" [size]="14"></app-rating-stars>
          </div>
          <h3 class="sim-name">{{ sim.name }}</h3>
          <div class="sim-price">
            <span class="sp-main">{{ sim.price | number:'1.0-0' }} FCFA</span>
            <span class="sp-old" *ngIf="hasDiscount(sim)">{{ sim.compareAtPrice | number:'1.0-0' }}</span>
          </div>
        </div>
      </a>
    </div>
  </section>

  <!-- Similar skeleton -->
  <div class="sim-section" *ngIf="similarLoading()" aria-hidden="true">
    <div class="sk sk-title"></div>
    <div class="sim-grid">
      <div *ngFor="let i of [1,2,3,4]" class="sim-card-sk">
        <div class="sk-sq"></div>
        <div class="sk-pad">
          <div class="sk sk-w60"></div>
          <div class="sk sk-w80 sk-gap"></div>
          <div class="sk sk-w40 sk-gap"></div>
        </div>
      </div>
    </div>
  </div>

</div>
  `,
  styles: [`
:host { display: block; background: #f8fafc; }

.pd-page {
  max-width: 1280px; margin: 0 auto; padding: 0 2rem 5rem;
  animation: fade-up .45s ease-out both;
}
@keyframes fade-up { from { opacity:0; transform:translateY(16px); } to { opacity:1; transform:none; } }

/* ── BREADCRUMB ── */
.bc-bar {
  display: flex; align-items: center; justify-content: space-between;
  padding: 1.25rem 0; border-bottom: 1px solid #f1f5f9; margin-bottom: 2.5rem;
}
.bc-nav {
  display: flex; align-items: center; gap: .3rem;
  font-size: .83rem; flex-wrap: wrap;
}
.bc-nav a { color: #64748b; text-decoration: none; transition: color .15s; }
.bc-nav a:hover { color: #10b981; }
.bc-nav mat-icon { font-size: 14px; width: 14px; height: 14px; color: #cbd5e1; }
.bc-nav span { color: #1e293b; font-weight: 600; max-width: 180px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.bc-acts { display: flex; gap: .5rem; }
.bc-btn {
  width: 36px; height: 36px; border-radius: 10px;
  border: 1.5px solid #e2e8f0; background: white; cursor: pointer;
  color: #64748b; display: flex; align-items: center; justify-content: center; transition: all .2s;
}
.bc-btn:hover { border-color: #ef4444; color: #ef4444; }
.bc-btn mat-icon { font-size: 18px; }
.wl-on { color: #ef4444 !important; }

/* ── MAIN ── */
.pd-main {
  display: grid; grid-template-columns: 1fr 1fr;
  gap: 4rem; margin-bottom: 4rem; align-items: start;
}

/* Gallery */
.gallery-col { position: sticky; top: 80px; }
.main-img-wrap {
  position: relative; border-radius: 22px; overflow: hidden;
  cursor: zoom-in; background: #f1f5f9; aspect-ratio: 1;
}
.main-img { width: 100%; height: 100%; object-fit: cover; transition: transform .5s ease; }
.main-img-wrap:hover .main-img { transform: scale(1.07); }

.img-badges { position: absolute; top: 1rem; left: 1rem; display: flex; flex-direction: column; gap: .4rem; }
.ibadge {
  display: inline-flex; align-items: center; gap: .3rem;
  font-size: .72rem; font-weight: 700; padding: .3rem .75rem; border-radius: 999px;
  backdrop-filter: blur(8px);
}
.ibadge mat-icon { font-size: 12px; width: 12px; height: 12px; }
.ibadge-g  { background: rgba(5,150,105,.9);   color: white; }
.ibadge-b  { background: rgba(37,99,235,.9);   color: white; }
.ibadge-gold { background: rgba(217,119,6,.9); color: white; }

.img-disc {
  position: absolute; top: 1rem; right: 1rem;
  background: #ef4444; color: white;
  font-size: .77rem; font-weight: 800;
  padding: .3rem .65rem; border-radius: 10px;
}
.img-zoom {
  position: absolute; bottom: 1rem; right: 1rem;
  background: rgba(0,0,0,.45); color: white;
  width: 40px; height: 40px; border-radius: 50%;
  display: flex; align-items: center; justify-content: center;
  opacity: 0; transition: opacity .2s;
}
.main-img-wrap:hover .img-zoom { opacity: 1; }
.img-zoom mat-icon { font-size: 1.2rem; }

.thumbs { display: flex; gap: .625rem; margin-top: .875rem; overflow-x: auto; padding-bottom: .25rem; }
.thumb {
  width: 78px; height: 78px; flex-shrink: 0; border-radius: 14px; overflow: hidden;
  border: 2.5px solid transparent; background: none; padding: 0; cursor: pointer; transition: all .2s;
}
.thumb:hover { transform: translateY(-2px); }
.thumb-on { border-color: #10b981; box-shadow: 0 4px 12px rgba(16,185,129,.3); }
.thumb img { width: 100%; height: 100%; object-fit: cover; }

/* Info col */
.info-col { display: flex; flex-direction: column; gap: 0; }

.info-top { display: flex; align-items: center; gap: .75rem; margin-bottom: 1rem; }
.cat-pill {
  background: #f0fdf4; color: #059669;
  font-size: .77rem; font-weight: 700; padding: .3rem .9rem; border-radius: 999px;
  border: 1px solid #bbf7d0;
}
.pid { font-size: .73rem; color: #cbd5e1; }

.pname {
  font-size: clamp(1.7rem, 3vw, 2.5rem); font-weight: 900; color: #0f172a;
  line-height: 1.15; letter-spacing: -.025em; margin: 0 0 1.25rem;
}

.vendor-row {
  display: flex; align-items: center; gap: .875rem;
  padding: .875rem 1.125rem; border-radius: 16px;
  background: #f8fafc; border: 1px solid #f1f5f9;
  text-decoration: none; margin-bottom: 1.375rem; transition: all .2s;
}
.vendor-row:hover { background: #f0fdf4; border-color: #bbf7d0; }
.va {
  width: 38px; height: 38px; border-radius: 10px; flex-shrink: 0;
  background: linear-gradient(135deg, #10b981, #059669);
  color: white; font-size: .9rem; font-weight: 800;
  display: flex; align-items: center; justify-content: center;
}
.vi { flex: 1; }
.vi-by { display: block; font-size: .7rem; color: #94a3b8; }
.vi-name { display: block; font-size: .9rem; font-weight: 700; color: #1e293b; }
.v-verified {
  display: flex; align-items: center; gap: .2rem;
  font-size: .72rem; font-weight: 700; color: #2563eb;
  background: #eff6ff; padding: .2rem .55rem; border-radius: 999px;
}
.v-verified mat-icon { font-size: 13px; width: 13px; height: 13px; }
.v-arr { color: #cbd5e1; font-size: 18px; }

.rating-row {
  display: flex; align-items: center; gap: .6rem; margin-bottom: 1.5rem; flex-wrap: wrap;
}
.stars { display: flex; color: #f59e0b; }
.stars mat-icon { font-size: 17px; width: 17px; height: 17px; }
.rv { font-size: .9rem; font-weight: 700; color: #1e293b; }
.rc { font-size: .82rem; color: #94a3b8; }
.dot { color: #e2e8f0; }
.stock-pill {
  display: flex; align-items: center; gap: .4rem;
  font-size: .77rem; font-weight: 700; padding: .3rem .8rem; border-radius: 999px;
}
.sp-ok  { background: #f0fdf4; color: #059669; }
.sp-low { background: #fff7ed; color: #d97706; }
.sp-out { background: #fef2f2; color: #dc2626; }
.sp-dot { width: 6px; height: 6px; border-radius: 50%; flex-shrink: 0; }
.sp-ok  .sp-dot { background: #10b981; }
.sp-low .sp-dot { background: #f97316; animation: pulse-dot 1.5s ease-in-out infinite; }
.sp-out .sp-dot { background: #ef4444; }
@keyframes pulse-dot { 0%,100%{opacity:1;transform:scale(1)} 50%{opacity:.4;transform:scale(.6)} }

.price-block {
  padding: 1.5rem; border-radius: 18px; margin-bottom: 1.5rem;
  background: linear-gradient(135deg, #f0fdf4, #ecfdf5);
  border: 1.5px solid #bbf7d0;
}
.price-main {
  display: block; font-size: clamp(2rem, 4vw, 2.75rem);
  font-weight: 900; color: #059669; line-height: 1; letter-spacing: -.03em;
}
.price-row { display: flex; align-items: center; gap: .75rem; margin-top: .4rem; }
.price-old { font-size: 1rem; color: #94a3b8; text-decoration: line-through; }
.price-save {
  background: #fef2f2; color: #dc2626;
  font-size: .74rem; font-weight: 700; padding: .2rem .55rem; border-radius: 999px;
}
.price-unit { display: block; font-size: .77rem; color: #94a3b8; margin-top: .3rem; }

.pdesc { font-size: .92rem; color: #475569; line-height: 1.7; margin-bottom: 1.25rem; }

.tags-row { display: flex; flex-wrap: wrap; gap: .4rem; margin-bottom: 1.25rem; }
.tag { background: #f1f5f9; color: #64748b; font-size: .73rem; font-weight: 600; padding: .25rem .65rem; border-radius: 999px; }

.limits {
  background: #fffbeb; border: 1px solid #fde68a; border-radius: 12px;
  padding: .75rem 1rem; margin-bottom: 1.25rem;
  font-size: .8rem; color: #92400e;
  display: flex; flex-direction: column; gap: .25rem;
}
.limits > div { display: flex; align-items: center; gap: .4rem; }
.limits mat-icon { font-size: 15px; width: 15px; height: 15px; }

.cta-row { display: flex; gap: .75rem; margin-bottom: 1.5rem; align-items: stretch; }
.qty {
  display: flex; align-items: center; flex-shrink: 0;
  border: 2px solid #e2e8f0; border-radius: 14px; overflow: hidden; transition: border-color .2s;
}
.qty:focus-within { border-color: #10b981; }
.qty button {
  width: 44px; height: 52px; border: none; background: transparent;
  cursor: pointer; color: #64748b; display: flex; align-items: center; justify-content: center;
  transition: all .2s;
}
.qty button:hover:not([disabled]) { background: #f0fdf4; color: #10b981; }
.qty button[disabled] { opacity: .4; cursor: not-allowed; }
.qty button mat-icon { font-size: 18px; }
.qty input {
  width: 50px; text-align: center; border: none; outline: none;
  font-size: 1rem; font-weight: 700; color: #0f172a; background: transparent;
}
.btn-cart {
  flex: 1; display: flex; align-items: center; justify-content: center; gap: .5rem;
  background: linear-gradient(135deg, #10b981, #059669); color: white;
  border: none; border-radius: 14px; font-size: 1rem; font-weight: 700;
  cursor: pointer; min-height: 52px; padding: 0 1.25rem;
  box-shadow: 0 6px 20px rgba(16,185,129,.35); transition: all .2s;
}
.btn-cart:hover:not([disabled]) { transform: translateY(-1px); box-shadow: 0 10px 28px rgba(16,185,129,.45); }
.btn-cart[disabled] { opacity: .6; cursor: not-allowed; background: #94a3b8; box-shadow: none; transform: none; }
.btn-cart mat-icon { font-size: 1.15rem; }
.btn-wl {
  width: 52px; height: 52px; flex-shrink: 0;
  border: 2px solid #e2e8f0; border-radius: 14px;
  background: white; cursor: pointer; color: #94a3b8;
  display: flex; align-items: center; justify-content: center; transition: all .2s;
}
.btn-wl:hover { border-color: #ef4444; color: #ef4444; background: #fef2f2; }
.btn-wl-on { border-color: #ef4444 !important; color: #ef4444 !important; background: #fef2f2 !important; }

.trust-grid { display: grid; grid-template-columns: 1fr 1fr; gap: .625rem; }
.trust-item {
  display: flex; align-items: center; gap: .75rem;
  padding: .875rem 1rem; background: white;
  border: 1px solid #f1f5f9; border-radius: 14px;
  font-size: .79rem; color: #475569; font-weight: 500;
}
.ti-icon {
  width: 34px; height: 34px; border-radius: 10px; flex-shrink: 0;
  display: flex; align-items: center; justify-content: center;
}
.ti-icon mat-icon { font-size: 1.1rem; width: 1.1rem; height: 1.1rem; }
.ti-g { background: #d1fae5; } .ti-g mat-icon { color: #059669; }
.ti-b { background: #dbeafe; } .ti-b mat-icon { color: #2563eb; }
.ti-a { background: #fef9c3; } .ti-a mat-icon { color: #d97706; }
.ti-p { background: #ede9fe; } .ti-p mat-icon { color: #7c3aed; }

/* ── TABS ── */
.tabs-wrap {
  background: white; border-radius: 22px; overflow: hidden;
  border: 1px solid #f1f5f9; box-shadow: 0 4px 24px rgba(0,0,0,.06);
  margin-bottom: 3.5rem;
}
.tab-body { padding: 2.5rem; }
.tab-cnt {
  background: #f1f5f9; color: #64748b;
  font-size: .7rem; font-weight: 700; padding: .1rem .45rem; border-radius: 999px; margin-left: .4rem;
}
.tab-body h3 { font-size: 1.25rem; font-weight: 800; color: #0f172a; margin: 0 0 1rem; }
.tab-body h4 { font-size: 1rem; font-weight: 700; color: #1e293b; margin: 1.5rem 0 .875rem; }
.tab-body p  { color: #475569; line-height: 1.7; margin: 0; }
.attrs { display: grid; grid-template-columns: repeat(auto-fill, minmax(190px,1fr)); gap: .75rem; }
.attr { padding: .875rem 1rem; background: #f8fafc; border: 1px solid #f1f5f9; border-radius: 14px; }
.ak { display: block; font-size: .7rem; color: #94a3b8; text-transform: uppercase; letter-spacing: .05em; margin-bottom: .2rem; }
.av { display: block; font-size: .9rem; font-weight: 700; color: #1e293b; }

/* Skeleton */
.sk {
  height: 14px; background: linear-gradient(90deg, #f1f5f9 25%, #e2e8f0 50%, #f1f5f9 75%);
  background-size: 200% 100%; border-radius: 7px;
  animation: shimmer 1.5s infinite;
}
@keyframes shimmer { 0%{background-position:200% 0} 100%{background-position:-200% 0} }
.sk-w40 { width: 40%; } .sk-w50 { width: 50%; } .sk-w60 { width: 60%; } .sk-w80 { width: 80%; }
.sk-title { height: 28px; width: 220px; border-radius: 8px; margin-bottom: 1.5rem;
  background: linear-gradient(90deg, #f1f5f9 25%, #e2e8f0 50%, #f1f5f9 75%);
  background-size: 200% 100%; animation: shimmer 1.5s infinite; }
.sk-sq { height: 200px; background: linear-gradient(90deg, #f1f5f9 25%, #e2e8f0 50%, #f1f5f9 75%);
  background-size: 200% 100%; animation: shimmer 1.5s infinite; }
.rv-skeleton { padding: .5rem 0; }

/* Reviews */
.rv-summary {
  display: grid; grid-template-columns: auto 1fr auto;
  gap: 2rem; padding: 1.5rem; background: #f8fafc; border-radius: 18px;
  margin-bottom: 1.5rem; align-items: center;
}
.rsum-big { font-size: 3.5rem; font-weight: 900; color: #0f172a; line-height: 1; }
.rsum-stars { display: flex; color: #f59e0b; margin: .35rem 0; }
.rsum-stars mat-icon { font-size: 1.1rem; }
.rsum-lbl { font-size: .77rem; color: #94a3b8; }
.rsb { display: flex; align-items: center; gap: .75rem; margin-bottom: .4rem; }
.rsb-l { font-size: .77rem; color: #64748b; width: 26px; text-align: right; flex-shrink: 0; }
.rsb-track { flex: 1; height: 8px; background: #e2e8f0; border-radius: 4px; overflow: hidden; }
.rsb-fill { height: 100%; background: #f59e0b; border-radius: 4px; transition: width .5s; }
.rsb-c { font-size: .73rem; color: #94a3b8; width: 18px; flex-shrink: 0; }
.btn-write {
  display: flex; align-items: center; gap: .5rem;
  background: #059669; color: white; border: none; border-radius: 12px;
  padding: .75rem 1.25rem; font-size: .875rem; font-weight: 700; cursor: pointer; transition: all .2s;
}
.btn-write:hover { background: #047857; transform: translateY(-1px); }
.btn-write mat-icon { font-size: 1rem; }

.rv-filters { display: flex; gap: 1rem; margin-bottom: 1.5rem; }
.rf { width: 150px; }

.rv-no-match { text-align: center; padding: 2rem; color: #94a3b8; font-size: .9rem; }

.rv-list { display: flex; flex-direction: column; gap: 1rem; }
.rv-card {
  padding: 1.25rem; border-radius: 16px;
  border: 1.5px solid #f1f5f9; border-left-width: 4px;
  background: white;
}
.rv5 { border-left-color: #10b981; } .rv4 { border-left-color: #3b82f6; }
.rv3 { border-left-color: #f59e0b; } .rv-low { border-left-color: #ef4444; }
.rv-top { display: flex; align-items: center; gap: .75rem; margin-bottom: .75rem; }
.rv-av {
  width: 38px; height: 38px; border-radius: 12px; flex-shrink: 0;
  background: linear-gradient(135deg,#10b981,#059669);
  color: white; font-size: .82rem; font-weight: 800;
  display: flex; align-items: center; justify-content: center;
}
.rv-meta { flex: 1; }
.rv-user { font-size: .85rem; font-weight: 700; color: #1e293b; }
.rv-date { font-size: .72rem; color: #94a3b8; }
.rv-stars { display: flex; color: #f59e0b; }
.rv-stars mat-icon { font-size: 15px; width: 15px; height: 15px; }
.rv-title { font-size: .9rem; font-weight: 700; color: #1e293b; margin: 0 0 .4rem; }
.rv-comment { font-size: .83rem; color: #475569; line-height: 1.6; margin: 0 0 .875rem; }
.rv-foot { display: flex; align-items: center; gap: 1rem; }
.rv-helpful {
  display: flex; align-items: center; gap: .35rem;
  font-size: .77rem; color: #94a3b8;
  background: none; border: none; cursor: pointer; padding: 0; transition: color .2s;
}
.rv-helpful:hover { color: #10b981; }
.rv-helpful mat-icon { font-size: 15px; }
.rv-verified { display: flex; align-items: center; gap: .25rem; font-size: .75rem; font-weight: 700; color: #2563eb; }
.rv-verified mat-icon { font-size: 14px; }

/* Vendor tab */
.vc { display: flex; gap: 1.5rem; align-items: flex-start; }
.vc-logo { width: 90px; height: 90px; object-fit: cover; border-radius: 16px; flex-shrink: 0; border: 2px solid #e2e8f0; }
.vc-info h3 { font-size: 1.2rem; font-weight: 800; color: #0f172a; margin: 0 0 .4rem; }
.vc-info p { font-size: .875rem; color: #64748b; line-height: 1.6; margin: 0 0 .875rem; }
.vc-meta { display: flex; gap: 1rem; font-size: .82rem; color: #64748b; margin-bottom: 1rem; }
.vc-meta span { display: flex; align-items: center; gap: .3rem; }
.vc-meta mat-icon { font-size: 15px; }
.btn-visit {
  display: inline-flex; align-items: center; gap: .5rem;
  background: white; color: #059669; border: 1.5px solid #bbf7d0; border-radius: 12px;
  padding: .7rem 1.25rem; font-size: .875rem; font-weight: 700; cursor: pointer; transition: all .2s;
}
.btn-visit:hover { background: #f0fdf4; border-color: #10b981; }
.btn-visit mat-icon { font-size: 1rem; }

/* ── SIMILAR ── */
.sim-section { padding-bottom: 2rem; }
.sim-head { display: flex; align-items: center; justify-content: space-between; margin-bottom: 1.5rem; }
.sim-head h2 { font-size: 1.625rem; font-weight: 900; color: #0f172a; margin: 0; }
.see-all { display: flex; align-items: center; gap: .3rem; font-size: .85rem; font-weight: 700; color: #10b981; text-decoration: none; }
.see-all mat-icon { font-size: 16px; }
.sim-grid { display: grid; grid-template-columns: repeat(4,1fr); gap: 1.25rem; }
.sim-card {
  border-radius: 18px; overflow: hidden; cursor: pointer;
  background: white; border: 1px solid #f1f5f9; box-shadow: 0 2px 12px rgba(0,0,0,.06);
  transition: transform .3s cubic-bezier(.34,1.56,.64,1), box-shadow .3s;
}
.sim-card:hover { transform: translateY(-6px); box-shadow: 0 16px 40px rgba(0,0,0,.12); }
.sim-img { position: relative; aspect-ratio: 1; overflow: hidden; background: #f8fafc; }
.sim-img img { width: 100%; height: 100%; object-fit: cover; transition: transform .3s; }
.sim-card:hover .sim-img img { transform: scale(1.07); }
.sim-wl-btn {
  position: absolute; top: .75rem; right: .75rem;
  background: rgba(255,255,255,.9); border-radius: 50%; width: 32px; height: 32px;
  display: flex; align-items: center; justify-content: center; opacity: 0; transition: opacity .2s; color: #94a3b8;
}
.sim-card:hover .sim-wl-btn { opacity: 1; }
.sim-wl-btn mat-icon { font-size: 16px; }
.sim-disc {
  position: absolute; top: .75rem; left: .75rem;
  background: #ef4444; color: white; font-size: .7rem; font-weight: 800; padding: .2rem .5rem; border-radius: 8px;
}
.sim-body { padding: .875rem 1rem; }
.sim-stars { display: flex; align-items: center; gap: .25rem; margin-bottom: .35rem; }
.sim-stars mat-icon { font-size: 12px; width: 12px; height: 12px; color: #f59e0b; }
.sim-stars span { font-size: .72rem; color: #94a3b8; }
.sim-name {
  font-size: .875rem; font-weight: 700; color: #1e293b; margin: 0 0 .5rem;
  overflow: hidden; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical;
}
.sim-card:hover .sim-name { color: #059669; }
.sim-price { display: flex; align-items: baseline; gap: .5rem; }
.sp-main { font-size: 1.05rem; font-weight: 800; color: #059669; }
.sp-old { font-size: .77rem; color: #94a3b8; text-decoration: line-through; }
.sim-card-sk { border-radius: 18px; overflow: hidden; background: white; border: 1px solid #f1f5f9; }

/* ── RESPONSIVE ── */
@media (max-width: 1024px) {
  .sim-grid { grid-template-columns: repeat(2,1fr); }
  .rv-summary { grid-template-columns: auto 1fr; }
  .rv-summary > .btn-write { grid-column: span 2; }
}
@media (max-width: 768px) {
  .pd-main { grid-template-columns: 1fr; gap: 2rem; }
  .gallery-col { position: static; }
  .trust-grid { grid-template-columns: 1fr; }
}
@media (max-width: 640px) {
  .pd-page { padding: 0 1rem 3rem; }
  .pname { font-size: 1.7rem; }
  .cta-row { flex-wrap: wrap; }
  .btn-cart { order: 1; width: 100%; }
  .qty { order: 0; }
  .btn-wl { order: 2; }
  .sim-grid { grid-template-columns: 1fr 1fr; }
  .tab-body { padding: 1.5rem 1rem; }
  .vc { flex-direction: column; }
}
/* ── Câblage API ── */
button.main-img-wrap {
  display: block; width: 100%; padding: 0; border: none; font: inherit;
}
button.main-img-wrap:disabled { cursor: default; }
.thumbs .thumb { padding: 0; background: none; cursor: pointer; }
a.btn-visit { text-decoration: none; display: inline-flex; }
a.sim-card { display: block; text-decoration: none; color: inherit; }
.sk-gap { margin-top: .5rem; }
.sk-pad { padding: 1rem; }
.rv-hint { font-size: .85rem; color: var(--text-muted); margin: 0; line-height: 1.6; }
.rv-helpful[disabled] { cursor: default; color: var(--primary); }
.rv-form {
  background: var(--surface-muted); border: 1px solid var(--border); border-radius: 16px;
  padding: 1.25rem; margin-bottom: 1.5rem; display: flex; flex-direction: column; gap: .5rem;
}
.rv-form h4 { margin: 0 0 .25rem; }
.rv-form-rating { display: flex; align-items: center; gap: .75rem; margin-bottom: .5rem; }
.rv-field { width: 100%; }
.rv-form-actions { display: flex; justify-content: flex-end; gap: .5rem; }
.rv-pager {
  display: flex; align-items: center; justify-content: center; gap: 1rem; flex-wrap: wrap;
  margin-top: 1.5rem; color: var(--text-muted); font-size: .9rem;
}
  `]
})
export class ProductDetailComponent implements OnDestroy {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly productService = inject(ProductService);
  private readonly vendorService = inject(VendorService);
  private readonly cartService = inject(CartService);
  private readonly wishlistService = inject(WishlistService);
  private readonly authService = inject(AuthService);
  private readonly notification = inject(NotificationService);
  private readonly seoService = inject(SeoService);
  private readonly dialog = inject(MatDialog);
  private readonly destroyRef = inject(DestroyRef);

  readonly fallbackImage = PRODUCT_IMAGE_FALLBACK;

  // --- Produit -----------------------------------------------------------------
  readonly product = signal<Product | null>(null);
  readonly vendor = signal<Vendor | null>(null);
  readonly loading = signal(true);
  readonly loadError = signal(false);
  readonly notFound = signal(false);
  readonly selectedImage = signal<string | null>(null);
  quantity = 1;

  private readonly categories = toSignal(
    this.productService.getCategories().pipe(catchError(() => of([] as Category[]))),
    { initialValue: [] as Category[] }
  );

  /** Slug de la catégorie du produit (liens vers le catalogue filtré). */
  readonly categorySlug = computed(() => {
    const product = this.product();
    if (!product) return null;
    const category = this.categories().find(c =>
      product.categoryId ? c.id === product.categoryId : c.name === product.category
    );
    return category?.slug ?? null;
  });

  readonly minQuantity = computed(() => Math.max(1, this.product()?.minOrder ?? 1));
  readonly maxQuantity = computed(() => {
    const product = this.product();
    if (!product) return 1;
    return Math.max(this.minQuantity(), Math.min(product.stock, product.maxOrder ?? Number.MAX_SAFE_INTEGER));
  });
  readonly outOfStock = computed(() => {
    const product = this.product();
    return !product || !product.inStock || product.stock <= 0;
  });

  /** Attributs libres autres que ceux déjà mis en avant. */
  readonly extraAttributes = computed(() =>
    Object.entries(this.product()?.attributes ?? {})
      .filter(([key]) => key !== 'origin' && key !== 'certification')
      .map(([key, value]) => ({ key: key.charAt(0).toUpperCase() + key.slice(1), value }))
  );

  // --- Avis --------------------------------------------------------------------
  readonly reviews = signal<Review[]>([]);
  readonly reviewsLoading = signal(true);
  readonly reviewsError = signal(false);
  readonly reviewPage = signal(1);
  readonly reviewPages = signal(0);
  readonly reviewSort = signal<ReviewSort>('date_desc');
  readonly reviewRating = signal<number | null>(null);
  readonly helpfulVoted = signal<ReadonlySet<number>>(new Set());
  readonly showReviewForm = signal(false);
  readonly submittingReview = signal(false);
  readonly alreadyReviewed = signal(false);

  readonly reviewForm = new FormGroup({
    rating: new FormControl(5, { nonNullable: true, validators: [Validators.required, Validators.min(1), Validators.max(5)] }),
    title: new FormControl('', { nonNullable: true, validators: [Validators.maxLength(150)] }),
    comment: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.minLength(3), Validators.maxLength(2000)]
    })
  });

  // --- Produits similaires -------------------------------------------------------
  readonly similarProducts = signal<Product[]>([]);
  readonly similarLoading = signal(true);

  readonly isInWishlist = computed(() => {
    const product = this.product();
    return !!product && this.wishlistService.productIds().has(product.id);
  });

  constructor() {
    this.route.paramMap
      .pipe(
        map(params => params.get('id')),
        filter((id): id is string => !!id),
        distinctUntilChanged(),
        tap(() => this.resetState()),
        switchMap(id =>
          this.productService.getProduct(id).pipe(
            catchError((error: unknown) => {
              this.notFound.set(apiErrorCode(error) === 'not_found' || (error as { status?: number })?.status === 404);
              this.loadError.set(true);
              return of(null);
            })
          )
        ),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe(product => {
        this.loading.set(false);
        if (product) this.onProductLoaded(product);
      });
  }

  ngOnDestroy(): void {
    this.seoService.clearStructuredData();
  }

  retry(): void {
    const id = this.route.snapshot.paramMap.get('id');
    if (!id) return;
    this.resetState();
    this.productService.getProduct(id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: product => {
          this.loading.set(false);
          this.onProductLoaded(product);
        },
        error: () => {
          this.loading.set(false);
          this.loadError.set(true);
        }
      });
  }

  goHome(): void {
    this.router.navigate(['/']);
  }

  // --- Chargements -------------------------------------------------------------
  private resetState(): void {
    this.loading.set(true);
    this.loadError.set(false);
    this.notFound.set(false);
    this.product.set(null);
    this.vendor.set(null);
    this.reviews.set([]);
    this.similarProducts.set([]);
    this.reviewPage.set(1);
    this.reviewRating.set(null);
    this.reviewSort.set('date_desc');
    this.showReviewForm.set(false);
    this.alreadyReviewed.set(false);
  }

  private onProductLoaded(product: Product): void {
    this.product.set(product);
    this.selectedImage.set(product.images[0] ?? null);
    this.quantity = this.minQuantity();

    this.seoService.updateTags({
      title: product.name,
      description: (product.description || product.name).substring(0, 160),
      image: product.images[0],
      type: 'product'
    });
    this.seoService.setProductStructuredData(product);

    this.loadReviews();
    this.loadSimilarProducts(product);
    this.vendorService.getVendor(product.vendorId)
      .pipe(catchError(() => of(null)), takeUntilDestroyed(this.destroyRef))
      .subscribe(vendor => this.vendor.set(vendor));
  }

  loadReviews(): void {
    const product = this.product();
    if (!product) return;
    this.reviewsLoading.set(true);
    this.reviewsError.set(false);
    const rating = this.reviewRating();
    this.productService
      .getProductReviews(product.id, {
        page: this.reviewPage(),
        size: REVIEWS_PAGE_SIZE,
        sort: this.reviewSort(),
        ...(rating ? { rating } : {})
      })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (page: Page<Review>) => {
          this.reviews.set(page.items);
          this.reviewPages.set(page.pages);
          this.reviewsLoading.set(false);
        },
        error: () => {
          this.reviewsError.set(true);
          this.reviewsLoading.set(false);
        }
      });
  }

  private loadSimilarProducts(product: Product): void {
    this.similarLoading.set(true);
    const filters = product.categoryId
      ? { categoryId: product.categoryId }
      : { category: product.category };
    this.productService.getProducts({ ...filters, size: 5, sort: 'popularity' })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: page => {
          this.similarProducts.set(page.items.filter(p => p.id !== product.id).slice(0, 4));
          this.similarLoading.set(false);
        },
        error: () => this.similarLoading.set(false)
      });
  }

  setReviewPage(page: number): void {
    if (page < 1 || page > this.reviewPages()) return;
    this.reviewPage.set(page);
    this.loadReviews();
  }

  setReviewSort(sort: ReviewSort): void {
    this.reviewSort.set(sort);
    this.reviewPage.set(1);
    this.loadReviews();
  }

  setReviewRating(rating: number | null): void {
    this.reviewRating.set(rating);
    this.reviewPage.set(1);
    this.loadReviews();
  }

  // --- Avis : actions ------------------------------------------------------------
  startReview(): void {
    if (!this.authService.isAuthenticated()) {
      this.redirectToLogin();
      return;
    }
    this.showReviewForm.set(true);
  }

  submitReview(): void {
    const product = this.product();
    if (!product || this.reviewForm.invalid || this.submittingReview()) return;
    const { rating, title, comment } = this.reviewForm.getRawValue();
    this.submittingReview.set(true);
    this.productService.addProductReview(product.id, { rating, title: title.trim(), comment: comment.trim() })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.submittingReview.set(false);
          this.showReviewForm.set(false);
          this.alreadyReviewed.set(true);
          this.reviewForm.reset();
          this.notification.success('Merci ! Votre avis a été publié.');
          // Note et nombre d'avis recalculés par l'API.
          this.productService.getProduct(product.id)
            .pipe(catchError(() => of(null)), takeUntilDestroyed(this.destroyRef))
            .subscribe(updated => updated && this.product.set(updated));
          this.reviewPage.set(1);
          this.reviewSort.set('date_desc');
          this.reviewRating.set(null);
          this.loadReviews();
        },
        error: (error: unknown) => {
          // Message déjà affiché par l'intercepteur.
          this.submittingReview.set(false);
          if (apiErrorCode(error) === 'conflict' || (error as { status?: number })?.status === 409) {
            this.alreadyReviewed.set(true);
            this.showReviewForm.set(false);
          }
        }
      });
  }

  markHelpful(review: Review): void {
    if (!this.authService.isAuthenticated()) {
      this.redirectToLogin();
      return;
    }
    if (this.helpfulVoted().has(review.id)) return;
    this.helpfulVoted.update(ids => new Set(ids).add(review.id));
    this.productService.markReviewHelpful(review.id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: updated => this.reviews.update(list => list.map(r => (r.id === updated.id ? updated : r))),
        error: () =>
          this.helpfulVoted.update(ids => {
            const next = new Set(ids);
            next.delete(review.id);
            return next;
          })
      });
  }

  private redirectToLogin(): void {
    this.notification.info('Connectez-vous pour participer aux avis');
    this.router.navigate(['/auth/login'], { queryParams: { returnUrl: this.router.url } });
  }

  // --- Panier / favoris ----------------------------------------------------------
  incrementQuantity(): void {
    if (this.quantity < this.maxQuantity()) this.quantity++;
  }

  decrementQuantity(): void {
    if (this.quantity > this.minQuantity()) this.quantity--;
  }

  validateQuantity(): void {
    const value = Math.floor(Number(this.quantity) || 0);
    this.quantity = Math.min(this.maxQuantity(), Math.max(this.minQuantity(), value));
  }

  addToCart(): void {
    const product = this.product();
    if (product) this.cartService.addToCart(product, this.quantity);
  }

  toggleWishlist(): void {
    const product = this.product();
    if (product) this.wishlistService.toggleWishlist(product);
  }

  // --- Affichage -------------------------------------------------------------------
  hasDiscount(product: Product): boolean {
    return !!product.compareAtPrice && product.compareAtPrice > product.price;
  }

  getDiscountPct(product: Product): number {
    if (!product.compareAtPrice) return 0;
    return Math.round(((product.compareAtPrice - product.price) / product.compareAtPrice) * 100);
  }

  authorName(review: Review): string {
    if (!review.user) return 'Client LocalMarket';
    return `${review.user.firstName} ${review.user.lastName}`.trim() || 'Client LocalMarket';
  }

  initials(review: Review): string {
    if (!review.user) return 'C';
    return `${review.user.firstName.charAt(0)}${review.user.lastName.charAt(0)}`.toUpperCase() || 'C';
  }

  getTimeAgo(dateString: string): string {
    const diffDays = Math.floor((Date.now() - new Date(dateString).getTime()) / 86400000);
    if (diffDays <= 0) return "Aujourd'hui";
    if (diffDays === 1) return 'Hier';
    if (diffDays < 7) return `Il y a ${diffDays} jours`;
    if (diffDays < 30) return `Il y a ${Math.floor(diffDays / 7)} semaine(s)`;
    if (diffDays < 365) return `Il y a ${Math.floor(diffDays / 30)} mois`;
    return `Il y a ${Math.floor(diffDays / 365)} an(s)`;
  }

  trackById(_: number, item: { id: number }): number {
    return item.id;
  }

  onImageError(event: Event): void {
    useImageFallback(event);
  }

  openImageZoom(): void {
    const product = this.product();
    if (!product?.images.length) return;
    const startIndex = product.images.indexOf(this.selectedImage() || product.images[0]);
    this.dialog.open(ImageZoomDialogComponent, {
      data: { images: product.images, startIndex: Math.max(startIndex, 0) },
      maxWidth: '90vw', maxHeight: '95vh', panelClass: 'zoom-dialog-panel'
    });
  }
}
