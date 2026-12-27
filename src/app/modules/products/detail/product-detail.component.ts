import { Component, DestroyRef, OnDestroy, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatDialogModule, MatDialog, MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';

@Component({
  selector: 'app-image-zoom-dialog',
  standalone: true,
  imports: [CommonModule, MatIconModule, MatDialogModule],
  template: `
    <div class="zd" (keydown.arrowLeft)="prev()" (keydown.arrowRight)="next()">
      <button type="button" class="zd-btn zd-close" (click)="dialogRef.close()" aria-label="Fermer">
        <mat-icon aria-hidden="true">close</mat-icon>
      </button>
      <img [src]="images[currentIndex]" [alt]="'Image ' + (currentIndex + 1) + ' sur ' + images.length" class="zd-img">
      <div class="zd-ctrl" *ngIf="images.length > 1">
        <button type="button" class="zd-btn" (click)="prev()" [disabled]="currentIndex === 0" aria-label="Image précédente">
          <mat-icon aria-hidden="true">chevron_left</mat-icon>
        </button>
        <span aria-live="polite">{{ currentIndex + 1 }} / {{ images.length }}</span>
        <button type="button" class="zd-btn" (click)="next()" [disabled]="currentIndex === images.length - 1" aria-label="Image suivante">
          <mat-icon aria-hidden="true">chevron_right</mat-icon>
        </button>
      </div>
    </div>
  `,
  styles: [`
    .zd { position: relative; display: flex; flex-direction: column; align-items: center; gap: var(--space-3);
      padding: var(--space-12) var(--space-4) var(--space-4); background: rgb(0 0 0 / 0.92); color: var(--text-inverse); }
    .zd-img { max-width: 100%; max-height: 72vh; object-fit: contain; border-radius: var(--radius-md); }
    .zd-ctrl { display: flex; align-items: center; gap: var(--space-4); font-variant-numeric: tabular-nums; }
    .zd-btn { display: grid; place-items: center; width: var(--tap-target); height: var(--tap-target); border: 0;
      border-radius: var(--radius-full); background: rgb(255 255 255 / 0.16); color: inherit; cursor: pointer; }
    .zd-btn:disabled { opacity: .4; cursor: default; }
    .zd-close { position: absolute; top: var(--space-2); right: var(--space-2); }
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
import { catchError, distinctUntilChanged, filter, map, of, switchMap, tap } from 'rxjs';

import { ProductService } from '@core/services/product.service';
import { VendorService } from '@core/services/vendor.service';
import { CartService } from '@core/services/cart.service';
import { WishlistService } from '@core/services/wishlist.service';
import { RegionService } from '@core/services/region.service';
import { AuthService } from '@core/services/auth.service';
import { NotificationService } from '@core/services/notification.service';
import { SeoService } from '@core/services/seo.service';
import { apiErrorCode } from '@core/interceptors/http.interceptor';
import { Product, Vendor } from '@shared/models/product.model';
import { Region } from '@shared/models/region.model';
import { Category } from '@shared/models/category.model';
import { Review, ReviewSort } from '@shared/models/review.model';
import { Page } from '@shared/models/common.model';
import { EmptyStateComponent } from '@shared/components/empty-state/empty-state.component';
import { ErrorStateComponent } from '@shared/components/error-state/error-state.component';
import { RatingStarsComponent } from '@shared/components/rating-stars/rating-stars.component';
import {
  PRODUCT_IMAGE_FALLBACK,
  ProductCardComponent
} from '@shared/components/product-card/product-card.component';
import { ThumbDirective } from '@shared/utils/thumb.directive';
import { onThumbError, thumbUrl } from '@shared/utils/image';
import { NetworkService } from '@core/services/network.service';

const REVIEWS_PAGE_SIZE = 5;

@Component({
  selector: 'app-product-detail',
  standalone: true,
  imports: [
    CommonModule, RouterLink, FormsModule, ReactiveFormsModule,
    MatButtonModule, MatIconModule, MatTabsModule,
    MatSelectModule, MatFormFieldModule, MatInputModule, MatDialogModule,
    EmptyStateComponent, ErrorStateComponent, RatingStarsComponent, ProductCardComponent, ThumbDirective
  ],
  template: `
<!-- Chargement : squelette de la page -->
<div *ngIf="loading()" class="container page-content pd-grid" aria-busy="true" aria-label="Chargement du produit">
  <div class="skeleton sk-gallery"></div>
  <div class="pd-info flex flex-col gap-4 min-w-0">
    <div class="skeleton h-4 w-1/3"></div>
    <div class="skeleton h-9"></div>
    <div class="skeleton h-4 w-1/2"></div>
    <div class="skeleton h-60 rounded-card"></div>
  </div>
</div>

<div *ngIf="!loading() && loadError()" class="container page-content">
  <app-error-state
    [title]="notFound() ? 'Produit introuvable' : 'Une erreur est survenue'"
    [message]="notFound() ? 'Ce produit n\\'existe pas ou n\\'est plus disponible.' : 'Impossible de charger ce produit.'"
    [showRetry]="!notFound()" [showHome]="true" (retry)="retry()" (goHome)="goHome()">
  </app-error-state>
</div>

<ng-container *ngIf="!loading() && product() as product">
<div class="container page-content pd animate-in">
  <nav class="crumbs" aria-label="Fil d'Ariane">
    <ol>
      <li><a routerLink="/">Accueil</a></li>
      <li><a routerLink="/products">Produits</a></li>
      <li *ngIf="categorySlug() as slug"><a [routerLink]="['/products']" [queryParams]="{ category: slug }">{{ product.category }}</a></li>
      <li><span aria-current="page">{{ product.name }}</span></li>
    </ol>
  </nav>

  <div class="pd-grid">
    <!-- Galerie -->
    <section class="gallery" aria-label="Photos du produit">
      <div class="g-main">
        <button type="button" class="g-zoom" (click)="openImageZoom()" [disabled]="!product.images.length"
                [attr.aria-label]="'Agrandir la photo de ' + product.name">
          <img [src]="displayImage(product)" [alt]="product.name" decoding="async" (error)="onImageError($event)">
        </button>
        <div class="g-badges">
          <span class="badge badge-accent" *ngIf="hasDiscount(product)">-{{ getDiscountPct(product) }} %</span>
          <span class="badge g-heart" *ngIf="product.featured"><mat-icon aria-hidden="true">favorite</mat-icon>Coup de cœur</span>
          <span class="badge badge-info" *ngIf="product.attributes?.['certification']">{{ product.attributes['certification'] }}</span>
        </div>
        <ng-container *ngIf="product.images.length > 1">
          <button type="button" class="g-nav g-prev" (click)="stepImage(product, -1)" aria-label="Photo précédente">
            <mat-icon aria-hidden="true">chevron_left</mat-icon>
          </button>
          <button type="button" class="g-nav g-next" (click)="stepImage(product, 1)" aria-label="Photo suivante">
            <mat-icon aria-hidden="true">chevron_right</mat-icon>
          </button>
        </ng-container>
      </div>
      <ul class="g-thumbs" *ngIf="product.images.length > 1">
        <li *ngFor="let img of product.images; let i = index">
          <button type="button" class="g-thumb" (click)="selectedImage.set(img)"
                  [attr.aria-label]="'Afficher la photo ' + (i + 1) + ' sur ' + product.images.length"
                  [attr.aria-current]="currentImage(product) === img ? 'true' : null">
            <img [appThumb]="img" [thumbFallback]="fallbackImage" alt="" loading="lazy">
          </button>
        </li>
      </ul>
    </section>

    <!-- Informations et achat -->
    <div class="pd-info flex flex-col gap-4 min-w-0">
      <div class="card buy flex flex-col gap-3" id="achat">
        <header class="pd-head">
          <p class="m-0 flex flex-wrap gap-2">
            <span class="badge badge-primary" *ngIf="product.vendor?.location as loc">
              <mat-icon aria-hidden="true">place</mat-icon><ng-container *ngIf="loc.region">{{ loc.region }} · </ng-container>{{ loc.city }}
            </span>
            <span class="badge" [ngClass]="outOfStock() ? 'badge-danger' : (product.stock <= 20 ? 'badge-warning' : '')">
              <mat-icon aria-hidden="true">{{ outOfStock() ? 'block' : 'inventory_2' }}</mat-icon>
              {{ outOfStock() ? 'Rupture de stock' : (product.stock <= 20 ? 'Plus que ' + product.stock + ' en stock' : 'En stock') }}
            </span>
          </p>
          <h1>{{ product.name }}</h1>
          <a class="pd-rating" href="#avis" (click)="$event.preventDefault(); goToReviews()">
            <app-rating-stars [rating]="product.rating" [showCount]="false" [size]="18"></app-rating-stars>
            <strong>{{ product.rating | number:'1.1-1' }}</strong>
            <span class="pd-count">{{ product.reviewCount }} avis</span>
          </a>
        </header>

        <div class="buy-price">
          <p class="m-0">
            <span class="price">{{ product.price | number:'1.0-0' }}<span class="currency">FCFA</span></span>
            <span class="muted">/ {{ product.unit }}</span>
          </p>
          <p class="m-0 flex flex-wrap items-center gap-2" *ngIf="hasDiscount(product)">
            <s class="price-compare"><span class="sr-only">Prix initial : </span>{{ product.compareAtPrice | number:'1.0-0' }} FCFA</s>
            <span class="badge badge-accent">Économisez {{ (product.compareAtPrice ?? 0) - product.price | number:'1.0-0' }} FCFA</span>
          </p>
        </div>
        <p class="muted small" *ngIf="product.minOrder > 1 || product.maxOrder">
          <ng-container *ngIf="product.minOrder > 1">Minimum {{ product.minOrder }} {{ product.unit }}. </ng-container>
          <ng-container *ngIf="product.maxOrder">Maximum {{ product.maxOrder }} {{ product.unit }}.</ng-container>
        </p>

        <div class="flex gap-2">
          <div class="qty" role="group" aria-label="Quantité">
            <button type="button" (click)="decrementQuantity()" [disabled]="quantity <= minQuantity()" aria-label="Diminuer la quantité">
              <mat-icon aria-hidden="true">remove</mat-icon>
            </button>
            <input type="number" inputmode="numeric" [(ngModel)]="quantity" (change)="validateQuantity()" aria-label="Quantité"
                   [min]="minQuantity()" [max]="maxQuantity()" [disabled]="outOfStock()">
            <button type="button" (click)="incrementQuantity()" [disabled]="quantity >= maxQuantity()" aria-label="Augmenter la quantité">
              <mat-icon aria-hidden="true">add</mat-icon>
            </button>
          </div>
          <button type="button" class="btn btn-outline btn-icon wish" (click)="toggleWishlist()"
                  [attr.aria-label]="isInWishlist() ? 'Retirer des favoris' : 'Ajouter aux favoris'" [attr.aria-pressed]="isInWishlist()">
            <mat-icon aria-hidden="true" [class.pop]="isInWishlist()">{{ isInWishlist() ? 'favorite' : 'favorite_border' }}</mat-icon>
          </button>
        </div>
        <button type="button" class="btn btn-accent btn-lg btn-block" (click)="addToCart()" [disabled]="outOfStock()">
          <mat-icon aria-hidden="true" [class.pop]="justAdded()">{{ justAdded() ? 'check' : 'add_shopping_cart' }}</mat-icon>
          {{ outOfStock() ? 'Indisponible' : (justAdded() ? 'Ajouté au panier' : 'Ajouter au panier') }}
        </button>
        <p class="buy-total" *ngIf="!outOfStock() && quantity > 1" aria-live="polite">
          Total pour {{ quantity }} : <strong>{{ product.price * quantity | number:'1.0-0' }} FCFA</strong>
        </p>

        <div class="ship" *ngIf="regions().length">
          <mat-icon aria-hidden="true">local_shipping</mat-icon>
          <div class="ship-text">
            <label for="ship-region">Frais de livraison</label>
            <p class="muted small" aria-live="polite">
              <ng-container *ngIf="shipRegion() as r; else pickRegion"><strong>{{ r.deliveryFee | number:'1.0-0' }} FCFA</strong>, à confirmer à la commande</ng-container>
              <ng-template #pickRegion>Selon votre région</ng-template>
            </p>
          </div>
          <select id="ship-region" (change)="setShipRegion($event)">
            <option value="">Votre région</option>
            <option *ngFor="let r of regions()" [value]="r.id" [selected]="r.id === shipRegion()?.id">{{ r.name }} ({{ r.capital }})</option>
          </select>
        </div>

        <ul class="trust grid gap-2">
          <li class="flex items-center gap-2"><mat-icon aria-hidden="true">phone_android</mat-icon>Mobile Money ou paiement à la livraison</li>
          <li class="flex items-center gap-2"><mat-icon aria-hidden="true">agriculture</mat-icon>Producteur local</li>
        </ul>
      </div>

      <!-- Vendeur -->
      <section class="card seller" *ngIf="product.vendor as summary" aria-labelledby="seller-title">
        <img class="seller-logo" [src]="vendor()?.logo || summary.logo || fallbackImage" alt="" (error)="onImageError($event)">
        <div class="seller-body">
          <p class="muted small">Vendu par</p>
          <h2 id="seller-title" class="seller-name">
            {{ summary.shopName }}
            <mat-icon *ngIf="summary.verified" class="verified" aria-label="Boutique vérifiée">verified</mat-icon>
          </h2>
          <p class="muted small seller-meta flex flex-wrap gap-x-3 gap-y-1">
            <span class="inline-flex items-center gap-0.5"><mat-icon aria-hidden="true">place</mat-icon>{{ summary.location.city }}<ng-container *ngIf="summary.location.region">, {{ summary.location.region }}</ng-container></span>
            <span *ngIf="vendor() as v" class="inline-flex items-center gap-0.5"><mat-icon aria-hidden="true">star</mat-icon>{{ v.rating | number:'1.1-1' }} · {{ v.productCount }} produits</span>
          </p>
        </div>
        <a class="btn btn-secondary btn-sm seller-link" [routerLink]="['/vendors', summary.id]">Voir la boutique</a>
      </section>
    </div>

    <!-- Onglets -->
    <section class="pd-tabs card" id="avis" aria-label="Détails du produit">
      <mat-tab-group animationDuration="0ms" [(selectedIndex)]="tabIndex" mat-stretch-tabs="false" mat-align-tabs="start">
        <mat-tab label="Description">
          <div class="tab-body">
            <p class="desc">{{ product.description }}</p>
            <h3 class="h-sm">Caractéristiques</h3>
            <dl class="attrs">
              <div *ngIf="product.attributes['origin'] || product.vendor?.location?.region">
                <dt>Origine</dt><dd>{{ product.attributes['origin'] || product.vendor?.location?.region }}</dd>
              </div>
              <div><dt>Catégorie</dt><dd>{{ product.category }}<ng-container *ngIf="product.subCategory"> · {{ product.subCategory }}</ng-container></dd></div>
              <div *ngFor="let attribute of extraAttributes()"><dt>{{ attribute.key }}</dt><dd>{{ attribute.value }}</dd></div>
              <div><dt>Unité</dt><dd>{{ product.unit }}</dd></div>
            </dl>
            <ul class="tags flex flex-wrap gap-2" *ngIf="product.tags.length" aria-label="Mots-clés">
              <li *ngFor="let t of product.tags" class="badge">#{{ t }}</li>
            </ul>
          </div>
        </mat-tab>

        <mat-tab [label]="'Avis (' + product.reviewCount + ')'">
          <div class="tab-body">
            <div class="flex flex-wrap items-center justify-between gap-4 mb-5">
              <div class="rv-score flex items-center gap-3">
                <strong>{{ product.rating | number:'1.1-1' }}</strong>
                <div>
                  <app-rating-stars [rating]="product.rating" [showCount]="false" [size]="18"></app-rating-stars>
                  <p class="muted small">{{ product.reviewCount }} avis · « Achat vérifié » = client ayant reçu le produit</p>
                </div>
              </div>
              <button type="button" class="btn btn-secondary" (click)="startReview()" *ngIf="!alreadyReviewed() && !showReviewForm()">
                <mat-icon aria-hidden="true">rate_review</mat-icon> Écrire un avis
              </button>
            </div>

            <form *ngIf="showReviewForm()" class="card flex flex-col gap-2 mb-5" [formGroup]="reviewForm" (ngSubmit)="submitReview()" aria-labelledby="rv-form-title">
              <h3 id="rv-form-title" class="text-lg m-0">Votre avis</h3>
              <app-rating-stars [rating]="reviewForm.controls.rating.value" [readonly]="false" [showCount]="false" [size]="28"
                                (ratingChange)="reviewForm.controls.rating.setValue($event)"></app-rating-stars>
              <mat-form-field appearance="outline">
                <mat-label>Titre (facultatif)</mat-label>
                <input matInput formControlName="title" maxlength="150">
              </mat-form-field>
              <mat-form-field appearance="outline">
                <mat-label>Commentaire</mat-label>
                <textarea matInput formControlName="comment" rows="4" maxlength="2000" required></textarea>
                <mat-error *ngIf="reviewForm.controls.comment.invalid">Au moins 3 caractères.</mat-error>
              </mat-form-field>
              <div class="flex justify-end gap-2">
                <button type="button" class="btn btn-ghost" (click)="showReviewForm.set(false)">Annuler</button>
                <button type="submit" class="btn btn-primary" [disabled]="reviewForm.invalid || submittingReview()">
                  {{ submittingReview() ? 'Envoi…' : 'Publier mon avis' }}
                </button>
              </div>
            </form>

            <div class="rv-filters flex flex-wrap gap-3 mb-4">
              <mat-form-field appearance="outline" subscriptSizing="dynamic">
                <mat-label>Note</mat-label>
                <mat-select [value]="reviewRating()" (selectionChange)="setReviewRating($event.value)">
                  <mat-option [value]="null">Toutes</mat-option>
                  <mat-option *ngFor="let r of [5,4,3,2,1]" [value]="r">{{ r }} ★</mat-option>
                </mat-select>
              </mat-form-field>
              <mat-form-field appearance="outline" subscriptSizing="dynamic">
                <mat-label>Trier</mat-label>
                <mat-select [value]="reviewSort()" (selectionChange)="setReviewSort($event.value)">
                  <mat-option value="date_desc">Plus récents</mat-option>
                  <mat-option value="helpful_desc">Plus utiles</mat-option>
                  <mat-option value="rating_desc">Meilleures notes</mat-option>
                  <mat-option value="rating_asc">Notes les plus basses</mat-option>
                </mat-select>
              </mat-form-field>
            </div>

            <div *ngIf="reviewsLoading()" class="rv-list grid gap-3" aria-hidden="true">
              <div *ngFor="let i of [1,2]" class="rv"><div class="skeleton h-4 w-2/5 mb-2"></div><div class="skeleton h-4"></div></div>
            </div>

            <ng-container *ngIf="!reviewsLoading()">
              <app-error-state *ngIf="reviewsError()" message="Impossible de charger les avis." (retry)="loadReviews()"></app-error-state>
              <app-empty-state *ngIf="!reviewsError() && reviews().length === 0" icon="rate_review"
                [title]="reviewRating() ? 'Aucun avis avec cette note' : 'Aucun avis'"
                [description]="reviewRating() ? undefined : 'Soyez le premier à donner votre avis !'" [compact]="true">
              </app-empty-state>

              <ul class="rv-list grid gap-3 stagger" aria-live="polite">
                <li *ngFor="let review of reviews(); trackBy: trackById" class="rv">
                  <div class="rv-top">
                    <span class="rv-av" aria-hidden="true">{{ initials(review) }}</span>
                    <div>
                      <p class="rv-user flex flex-wrap items-center gap-2">{{ authorName(review) }}
                        <span class="badge badge-success" *ngIf="review.verified"><mat-icon aria-hidden="true">verified</mat-icon>Achat vérifié</span>
                      </p>
                      <p class="muted small"><time [attr.datetime]="review.createdAt">{{ getTimeAgo(review.createdAt) }}</time></p>
                    </div>
                    <app-rating-stars class="rv-stars" [rating]="review.rating" [showCount]="false" [size]="16"></app-rating-stars>
                  </div>
                  <h4 class="rv-title" *ngIf="review.title">{{ review.title }}</h4>
                  <p class="rv-text">{{ review.comment }}</p>
                  <button type="button" class="btn btn-ghost btn-sm" (click)="markHelpful(review)" [disabled]="helpfulVoted().has(review.id)"
                          [attr.aria-pressed]="helpfulVoted().has(review.id)"
                          [attr.aria-label]="'Marquer cet avis comme utile (' + review.helpful + ')'">
                    <mat-icon aria-hidden="true">thumb_up</mat-icon> Utile ({{ review.helpful }})
                  </button>
                </li>
              </ul>

              <nav class="flex flex-wrap justify-center items-center gap-3 mt-5 text-sm" *ngIf="reviewPages() > 1" aria-label="Pagination des avis">
                <button type="button" class="btn btn-outline btn-sm" (click)="setReviewPage(reviewPage() - 1)" [disabled]="reviewPage() <= 1">
                  <mat-icon aria-hidden="true">chevron_left</mat-icon> Précédents
                </button>
                <span aria-live="polite">Page {{ reviewPage() }} sur {{ reviewPages() }}</span>
                <button type="button" class="btn btn-outline btn-sm" (click)="setReviewPage(reviewPage() + 1)" [disabled]="reviewPage() >= reviewPages()">
                  Suivants <mat-icon aria-hidden="true">chevron_right</mat-icon>
                </button>
              </nav>
            </ng-container>
          </div>
        </mat-tab>
      </mat-tab-group>
    </section>
  </div>

  <!-- Produits similaires -->
  <section class="section sim" *ngIf="similarLoading() || similarProducts().length > 0" aria-labelledby="sim-title">
    <div class="section-header">
      <div><span class="eyebrow">Dans la même catégorie</span><h2 id="sim-title">Produits similaires</h2></div>
      <a *ngIf="categorySlug() as slug" routerLink="/products" [queryParams]="{ category: slug }" class="btn btn-ghost">
        Voir tout <mat-icon aria-hidden="true">arrow_forward</mat-icon>
      </a>
    </div>
    <div class="sim-grid" [class.stagger]="!similarLoading()">
      <ng-container *ngIf="similarLoading()">
        <div *ngFor="let i of [1,2,3,4]" class="skeleton sk-card" aria-hidden="true"></div>
      </ng-container>
      <app-product-card *ngFor="let sim of similarProducts(); trackBy: trackById" [product]="sim"></app-product-card>
    </div>
  </section>

</div>

  <!-- Barre d'achat mobile (hors du conteneur animé : un transform casserait position: fixed) -->
  <div class="buybar" aria-label="Achat rapide" role="region">
    <span class="price">{{ product.price | number:'1.0-0' }}<span class="currency">FCFA</span></span>
    <button type="button" class="btn btn-outline btn-icon" (click)="toggleWishlist()"
            [attr.aria-label]="isInWishlist() ? 'Retirer des favoris' : 'Ajouter aux favoris'" [attr.aria-pressed]="isInWishlist()">
      <mat-icon aria-hidden="true" [class.pop]="isInWishlist()">{{ isInWishlist() ? 'favorite' : 'favorite_border' }}</mat-icon>
    </button>
    <button type="button" class="btn btn-accent" (click)="addToCart()" [disabled]="outOfStock()">
      <mat-icon aria-hidden="true" [class.pop]="justAdded()">{{ justAdded() ? 'check' : 'add_shopping_cart' }}</mat-icon>
      {{ outOfStock() ? 'Indisponible' : (justAdded() ? 'Ajouté' : 'Ajouter') }}<span class="sr-only"> au panier ({{ quantity }})</span>
    </button>
  </div>
</ng-container>
  `,
  styles: [`
.muted { color: var(--text-muted); }
.small { font-size: var(--text-sm); margin: 0; }
.h-sm { font-size: var(--text-lg); margin: var(--space-6) 0 var(--space-3); }
mat-icon { flex: none; }
.sk-gallery { aspect-ratio: 1; border-radius: var(--radius-lg); }
.sk-card { aspect-ratio: 3 / 4; border-radius: var(--radius-lg); }

.crumbs ol { display: flex; flex-wrap: wrap; gap: var(--space-1); list-style: none; padding: 0; margin: 0 0 var(--space-4); font-size: var(--text-sm); color: var(--text-muted); }
.crumbs li:not(:last-child)::after { content: '›'; margin-left: var(--space-1); }

.pd-grid { display: grid; gap: var(--space-6); grid-template-columns: minmax(0, 1fr); }

.g-main { position: relative; border-radius: var(--radius-lg); overflow: hidden; background: var(--surface-muted); }
.g-zoom { display: block; width: 100%; aspect-ratio: 1; padding: 0; border: 0; background: none; cursor: zoom-in; }
.g-zoom img { width: 100%; height: 100%; object-fit: cover; }
.g-badges { position: absolute; top: var(--space-3); left: var(--space-3); display: flex; flex-wrap: wrap; gap: var(--space-1); pointer-events: none; }
.g-heart { background: var(--gold-soft); color: var(--status-pending); }
.badge mat-icon { font-size: 14px; width: 14px; height: 14px; }
.g-nav { position: absolute; top: 50%; translate: 0 -50%; display: grid; place-items: center; width: var(--tap-target); height: var(--tap-target);
  border: 0; border-radius: var(--radius-full); background: var(--surface); color: var(--text); box-shadow: var(--shadow-md); cursor: pointer; }
.g-prev { left: var(--space-2); } .g-next { right: var(--space-2); }
.g-thumbs { display: flex; gap: var(--space-2); overflow-x: auto; list-style: none; margin: var(--space-3) 0 0; padding: 2px; scroll-snap-type: x mandatory; }
.g-thumb { display: block; width: 88px; aspect-ratio: 1; padding: 0; border: 2px solid transparent; border-radius: var(--radius-md); overflow: hidden; background: none; cursor: pointer; scroll-snap-align: start; opacity: .75; }
.g-thumb img { width: 100%; height: 100%; object-fit: cover; }
.g-thumb:hover, .g-thumb[aria-current='true'] { opacity: 1; }
.g-thumb[aria-current='true'] { border-color: var(--primary); }

.pd-head h1 { font-size: var(--text-3xl); margin: var(--space-3) 0 var(--space-1); }
.pd-count { text-decoration: underline; text-underline-offset: 3px; }
.pd-rating { display: inline-flex; align-items: center; gap: var(--space-2); min-height: var(--tap-target); color: var(--text-secondary); font-size: var(--text-sm); }

.buy-price { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: var(--space-2); padding-block: var(--space-3); border-block: 1px solid var(--border); }
.buy-price .price { font-size: var(--text-3xl); color: var(--primary); margin-right: var(--space-1); }
.buy-price .currency { color: inherit; }
.buy-total { margin: 0; text-align: center; font-size: var(--text-sm); color: var(--text-secondary); }
.ship { display: grid; grid-template-columns: auto 1fr; align-items: center; gap: var(--space-2) var(--space-3); padding: var(--space-3) var(--space-4); border-radius: var(--radius-md); background: var(--surface-muted); }
.ship mat-icon { color: var(--primary); }
.ship label { font-size: var(--text-sm); font-weight: 600; }
.ship .muted { color: var(--text-secondary); }
.ship select { grid-column: 1 / -1; min-width: 0; height: var(--tap-target); padding-inline: var(--space-4); border: 1px solid var(--border-strong); border-radius: var(--radius-full); background: var(--surface); color: var(--text); font: inherit; font-size: var(--text-sm); }
.qty { display: flex; flex: 1; border: 1px solid var(--border-strong); border-radius: var(--radius-full); overflow: hidden; }
.qty button { width: var(--tap-target); border: 0; background: var(--surface-muted); color: var(--text); cursor: pointer; }
.qty button:disabled { color: var(--text-muted); }
.qty input { flex: 1; width: 3rem; min-height: var(--tap-target); border: 0; text-align: center; font-size: var(--text-base); font-weight: 600; background: var(--surface); color: var(--text); -moz-appearance: textfield; }
.qty input::-webkit-inner-spin-button { -webkit-appearance: none; }
.wish[aria-pressed='true'] { color: var(--accent); border-color: var(--accent); }
.trust { list-style: none; margin: var(--space-1) 0 0; padding: var(--space-3) 0 0; border-top: 1px solid var(--border); font-size: var(--text-sm); color: var(--text-secondary); }
.trust mat-icon { color: var(--primary); font-size: 20px; width: 20px; height: 20px; }

.seller { display: grid; grid-template-columns: auto 1fr; align-items: center; gap: var(--space-3) var(--space-4); }
.seller-logo { width: 56px; height: 56px; border-radius: var(--radius-full); object-fit: cover; border: 1px solid var(--border); }
.seller-name { display: flex; align-items: center; gap: var(--space-1); font-size: var(--text-lg); margin: 0; }
.verified { color: var(--primary); font-size: 20px; width: 20px; height: 20px; }
.seller-meta mat-icon { font-size: 16px; width: 16px; height: 16px; }
.seller-link { grid-column: 1 / -1; }

.pd-tabs { min-width: 0; scroll-margin-top: calc(var(--header-height) + var(--space-4)); }
.tab-body { padding: var(--space-5) 0 0; }
.desc { white-space: pre-line; color: var(--text-secondary); max-width: 70ch; }
.attrs { display: grid; margin: 0; border: 1px solid var(--border); border-radius: var(--radius-md); overflow: hidden; }
.attrs div { display: grid; grid-template-columns: minmax(110px, 35%) 1fr; gap: var(--space-3); padding: var(--space-3) var(--space-4); }
.attrs div:nth-child(odd) { background: var(--surface-muted); }
.attrs dt { color: var(--text-muted); font-size: var(--text-sm); }
.attrs dd { margin: 0; }
.tags, .rv-list { list-style: none; padding: 0; margin: 0; }
.tags { margin-top: var(--space-4); }

.rv-score > strong { font-family: var(--font-heading); font-size: var(--text-4xl); line-height: 1; }
.rv-filters mat-form-field { flex: 1 1 160px; }
.rv { padding: var(--space-4); border: 1px solid var(--border); border-radius: var(--radius-lg); background: var(--surface); }
.rv-top { display: grid; grid-template-columns: auto 1fr; gap: var(--space-1) var(--space-3); align-items: center; }
.rv-top p { margin: 0; }
.rv-stars { grid-column: 1 / -1; }
.rv-av { display: grid; place-items: center; width: 40px; height: 40px; border-radius: var(--radius-full); background: var(--primary-soft); color: var(--primary-strong); font-weight: 700; font-size: var(--text-sm); }
.rv-user { font-weight: 600; }
.rv-title { font-size: var(--text-base); margin: var(--space-3) 0 var(--space-1); }
.rv-text { color: var(--text-secondary); margin: var(--space-2) 0; white-space: pre-line; }

.sim-grid { display: grid; gap: var(--space-3); grid-template-columns: repeat(auto-fill, minmax(148px, 1fr)); }

.buybar { position: fixed; z-index: var(--z-sticky); left: 0; right: 0; bottom: calc(var(--bottom-nav-height) + env(safe-area-inset-bottom));
  display: flex; align-items: center; gap: var(--space-2); padding: var(--space-2) var(--gutter);
  background: var(--surface); border-top: 1px solid var(--border); box-shadow: var(--shadow-lg); }
.buybar .price { flex: 1; font-size: var(--text-xl); color: var(--primary-strong); white-space: nowrap; }
.pd { padding-bottom: calc(var(--space-16) + 48px); }

@media (min-width: 640px) {
  .sim-grid { gap: var(--space-5); grid-template-columns: repeat(auto-fill, minmax(220px, 1fr)); }
  .rv-top { grid-template-columns: auto 1fr auto; }
  .rv-stars { grid-column: auto; }
}
@media (min-width: 768px) {
  .buybar { bottom: 0; padding-bottom: calc(var(--space-2) + env(safe-area-inset-bottom)); }
  .g-zoom { aspect-ratio: 4 / 3; }
}
@media (min-width: 1024px) {
  .pd { padding-bottom: var(--space-16); }
  .buybar { display: none; }
  .pd-grid { grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: var(--space-8); }
  .gallery { grid-column: 1; }
  .pd-info { grid-column: 2; }
  .pd-tabs { grid-column: 1 / -1; padding: var(--space-6) var(--space-8); }
}
  `]
})
export class ProductDetailComponent implements OnDestroy {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly productService = inject(ProductService);
  private readonly vendorService = inject(VendorService);
  private readonly regionService = inject(RegionService);
  private readonly cartService = inject(CartService);
  private readonly wishlistService = inject(WishlistService);
  private readonly authService = inject(AuthService);
  private readonly notification = inject(NotificationService);
  private readonly network = inject(NetworkService);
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

  // --- État d'affichage ----------------------------------------------------------
  /** Onglet actif (0 = description, 1 = avis). */
  tabIndex = 0;
  /** Retour visuel bref après un ajout au panier. */
  readonly justAdded = signal(false);
  private justAddedTimer?: ReturnType<typeof setTimeout>;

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

  // --- Livraison -----------------------------------------------------------------
  readonly regions = toSignal(
    this.regionService.getRegions().pipe(
      map(regions => regions.filter(r => r.isActive)),
      catchError(() => of([] as Region[]))
    ),
    { initialValue: [] as Region[] }
  );
  /** Région choisie pour estimer les frais de livraison. */
  readonly shipRegion = signal<Region | null>(null);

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
  setShipRegion(event: Event): void {
    const id = Number((event.target as HTMLSelectElement).value);
    this.shipRegion.set(this.regions().find(r => r.id === id) ?? null);
  }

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
    if (!product) return;
    this.cartService.addToCart(product, this.quantity);
    this.justAdded.set(true);
    clearTimeout(this.justAddedTimer);
    this.justAddedTimer = setTimeout(() => this.justAdded.set(false), 1500);
  }

  // --- Galerie / navigation ------------------------------------------------------
  currentImage(product: Product): string {
    return this.selectedImage() || product.images[0] || this.fallbackImage;
  }

  /** Photo précédente / suivante (boucle). */
  stepImage(product: Product, delta: number): void {
    const count = product.images.length;
    if (count < 2) return;
    const index = Math.max(0, product.images.indexOf(this.currentImage(product)));
    this.selectedImage.set(product.images[(index + delta + count) % count]);
  }

  /** Ouvre l'onglet des avis et y fait défiler la page. */
  goToReviews(): void {
    this.tabIndex = 1;
    document.getElementById('avis')?.scrollIntoView({ block: 'start' });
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
    onThumbError(event, PRODUCT_IMAGE_FALLBACK);
  }

  /**
   * Photo principale : miniature 400 px quand l'économiseur de données est actif ou
   * le réseau en 2G ; l'image pleine taille reste accessible via le zoom.
   */
  displayImage(product: Product): string {
    const src = this.currentImage(product);
    return this.network.constrained() ? thumbUrl(src) : src;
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
