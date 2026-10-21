import { Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { CommonModule, ViewportScroller } from '@angular/common';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatSelectModule } from '@angular/material/select';
import { catchError, distinctUntilChanged, filter, map, of, switchMap, tap } from 'rxjs';

import { VendorService } from '@core/services/vendor.service';
import { ProductService } from '@core/services/product.service';
import { SeoService } from '@core/services/seo.service';
import { apiErrorCode } from '@core/interceptors/http.interceptor';
import { Product, ProductSort, Vendor } from '@shared/models/product.model';
import { Page } from '@shared/models/common.model';
import { ProductCardComponent, PRODUCT_IMAGE_FALLBACK, useImageFallback } from '@shared/components/product-card/product-card.component';
import { LoadingSpinnerComponent } from '@shared/components/loading-spinner/loading-spinner.component';
import { EmptyStateComponent } from '@shared/components/empty-state/empty-state.component';
import { ErrorStateComponent } from '@shared/components/error-state/error-state.component';
import { RatingStarsComponent } from '@shared/components/rating-stars/rating-stars.component';

const PAGE_SIZE = 12;

const DAY_LABELS: Record<string, string> = {
    monday: 'Lundi',
    tuesday: 'Mardi',
    wednesday: 'Mercredi',
    thursday: 'Jeudi',
    friday: 'Vendredi',
    saturday: 'Samedi',
    sunday: 'Dimanche'
};
const DAY_ORDER = Object.keys(DAY_LABELS);

/** Page boutique publique : présentation du vendeur et ses produits (paginés côté serveur). */
@Component({
    selector: 'app-vendor-shop',
    standalone: true,
    imports: [
        CommonModule,
        RouterLink,
        MatButtonModule,
        MatIconModule,
        MatFormFieldModule,
        MatSelectModule,
        ProductCardComponent,
        LoadingSpinnerComponent,
        EmptyStateComponent,
        ErrorStateComponent,
        RatingStarsComponent
    ],
    template: `
    <app-loading-spinner *ngIf="loading()" message="Chargement de la boutique..."></app-loading-spinner>

    <app-error-state
      *ngIf="!loading() && loadError()"
      [title]="notFound() ? 'Boutique introuvable' : 'Une erreur est survenue'"
      [message]="notFound() ? 'Cette boutique n’existe pas ou n’est plus active.' : 'Impossible de charger cette boutique.'"
      [showRetry]="!notFound()"
      [showHome]="true"
      (retry)="retry()"
      (goHome)="goToDirectory()">
    </app-error-state>

    <div class="shop-page" *ngIf="!loading() && vendor() as vendor">
      <!-- Bannière -->
      <section class="shop-banner">
        <img [src]="vendor.banner || fallbackImage" alt="" class="banner-img" (error)="onImageError($event)">
        <div class="banner-shade"></div>
      </section>

      <div class="container">
        <!-- En-tête de la boutique -->
        <section class="shop-header">
          <div class="shop-logo">
            <img *ngIf="vendor.logo; else initialTpl" [src]="vendor.logo" [alt]="'Logo ' + vendor.shopName" (error)="onImageError($event)">
            <ng-template #initialTpl><span class="logo-initial" aria-hidden="true">{{ vendor.shopName.charAt(0) }}</span></ng-template>
          </div>
          <div class="shop-identity">
            <nav class="breadcrumb" aria-label="Fil d'Ariane">
              <a routerLink="/vendors">Vendeurs</a>
              <mat-icon aria-hidden="true">chevron_right</mat-icon>
              <span aria-current="page">{{ vendor.shopName }}</span>
            </nav>
            <h1 class="shop-name">
              {{ vendor.shopName }}
              <mat-icon *ngIf="vendor.verified" class="verified" aria-label="Boutique vérifiée" title="Boutique vérifiée">verified</mat-icon>
            </h1>
            <p class="shop-category" *ngIf="vendor.category">{{ vendor.category }}</p>
            <div class="shop-rating">
              <app-rating-stars [rating]="vendor.rating" [showCount]="false" [size]="18"></app-rating-stars>
              <span>{{ vendor.rating | number:'1.1-1' }} · {{ vendor.reviewCount }} avis · {{ vendor.productCount }} produit{{ vendor.productCount > 1 ? 's' : '' }}</span>
            </div>
          </div>
          <div class="shop-actions">
            <a *ngIf="whatsappUrl() as url" mat-flat-button color="primary" [href]="url" target="_blank" rel="noopener">
              <mat-icon>chat</mat-icon> WhatsApp
            </a>
            <a *ngIf="vendor.contact.phone" mat-stroked-button color="primary" [href]="'tel:' + vendor.contact.phone">
              <mat-icon>call</mat-icon> Appeler
            </a>
          </div>
        </section>

        <div class="shop-layout">
          <!-- Informations -->
          <aside class="shop-info">
            <div class="info-card" *ngIf="vendor.description">
              <h2>À propos</h2>
              <p class="description">{{ vendor.description }}</p>
            </div>

            <div class="info-card">
              <h2>Localisation & contact</h2>
              <ul class="info-list">
                <li *ngIf="address() as address">
                  <mat-icon aria-hidden="true">place</mat-icon>
                  <span>
                    {{ address }}
                    <a *ngIf="mapUrl() as url" [href]="url" target="_blank" rel="noopener" class="map-link">Voir sur la carte</a>
                  </span>
                </li>
                <li *ngIf="vendor.contact.phone">
                  <mat-icon aria-hidden="true">call</mat-icon>
                  <a [href]="'tel:' + vendor.contact.phone">{{ vendor.contact.phone }}</a>
                </li>
                <li *ngIf="whatsappUrl() as url">
                  <mat-icon aria-hidden="true">chat</mat-icon>
                  <a [href]="url" target="_blank" rel="noopener">WhatsApp {{ vendor.contact.whatsapp }}</a>
                </li>
                <li *ngIf="vendor.contact.email">
                  <mat-icon aria-hidden="true">email</mat-icon>
                  <a [href]="'mailto:' + vendor.contact.email">{{ vendor.contact.email }}</a>
                </li>
              </ul>
            </div>

            <div class="info-card" *ngIf="hours().length">
              <h2>Horaires</h2>
              <dl class="hours">
                <ng-container *ngFor="let entry of hours()">
                  <dt>{{ entry.day }}</dt>
                  <dd>{{ entry.value }}</dd>
                </ng-container>
              </dl>
            </div>
          </aside>

          <!-- Produits -->
          <section class="shop-products" aria-labelledby="shop-products-title">
            <div class="products-header">
              <h2 id="shop-products-title">
                Produits de la boutique
                <span class="count" *ngIf="!productsLoading() && !productsError()">({{ total() }})</span>
              </h2>
              <mat-form-field appearance="outline" class="sort-select">
                <mat-label>Trier par</mat-label>
                <mat-select [value]="sort()" (selectionChange)="setSort($event.value)">
                  <mat-option value="popularity">Populaires</mat-option>
                  <mat-option value="newest">Plus récents</mat-option>
                  <mat-option value="price_asc">Prix croissant</mat-option>
                  <mat-option value="price_desc">Prix décroissant</mat-option>
                  <mat-option value="rating">Meilleures notes</mat-option>
                </mat-select>
              </mat-form-field>
            </div>

            <app-loading-spinner *ngIf="productsLoading()" message="Chargement des produits..."></app-loading-spinner>

            <app-error-state *ngIf="productsError() && !productsLoading()" message="Impossible de charger les produits."
                             (retry)="reloadProducts()"></app-error-state>

            <app-empty-state
              *ngIf="!productsLoading() && !productsError() && products().length === 0"
              icon="inventory_2"
              title="Aucun produit pour le moment"
              description="Cette boutique n’a pas encore publié de produits."
              actionLabel="Parcourir le catalogue"
              actionRoute="/products"
              [compact]="true">
            </app-empty-state>

            <div class="products-grid" *ngIf="!productsLoading() && !productsError() && products().length">
              <app-product-card *ngFor="let product of products(); trackBy: trackById" [product]="product"></app-product-card>
            </div>

            <nav class="pager" *ngIf="!productsLoading() && pages() > 1" aria-label="Pagination des produits">
              <button mat-stroked-button type="button" (click)="goToPage(page() - 1)" [disabled]="page() <= 1">
                <mat-icon>chevron_left</mat-icon> Précédent
              </button>
              <span class="pager-info" aria-live="polite">Page {{ page() }} sur {{ pages() }}</span>
              <button mat-stroked-button type="button" (click)="goToPage(page() + 1)" [disabled]="page() >= pages()">
                Suivant <mat-icon iconPositionEnd>chevron_right</mat-icon>
              </button>
            </nav>
          </section>
        </div>
      </div>
    </div>
    `,
    styles: [`
    :host { display: block; background: var(--bg); min-height: 100vh; }

    .container { max-width: 1400px; margin: 0 auto; padding: 0 2rem 4rem; }

    /* Bannière */
    .shop-banner { position: relative; height: 240px; overflow: hidden; background: var(--surface-sunken); }
    .banner-img { width: 100%; height: 100%; object-fit: cover; }
    .banner-shade { position: absolute; inset: 0; background: linear-gradient(to bottom, transparent 40%, rgba(0, 0, 0, 0.35)); }

    /* En-tête */
    .shop-header {
      display: flex; align-items: flex-end; gap: 1.5rem; flex-wrap: wrap;
      margin-top: -60px; position: relative; padding-bottom: 2rem;
      border-bottom: 1px solid var(--border); margin-bottom: 2rem;
    }
    .shop-logo {
      width: 120px; height: 120px; border-radius: 20px; overflow: hidden; flex-shrink: 0;
      border: 4px solid var(--surface); background: var(--surface);
      box-shadow: 0 8px 24px rgba(0, 0, 0, 0.12);
    }
    .shop-logo img { width: 100%; height: 100%; object-fit: cover; }
    .logo-initial {
      width: 100%; height: 100%; display: flex; align-items: center; justify-content: center;
      font-size: 3rem; font-weight: 800; color: var(--primary); background: var(--primary-soft);
    }
    .shop-identity { flex: 1; min-width: 240px; }
    .breadcrumb { display: flex; align-items: center; gap: 0.25rem; font-size: 0.85rem; color: var(--text-muted); margin-bottom: 0.25rem; }
    .breadcrumb a { color: var(--text-muted); text-decoration: none; }
    .breadcrumb a:hover { color: var(--primary); }
    .breadcrumb mat-icon { font-size: 16px; width: 16px; height: 16px; }
    .shop-name { display: flex; align-items: center; gap: 0.5rem; font-size: 2rem; font-weight: 800; color: var(--text); margin: 0; }
    .shop-name .verified { color: var(--primary); }
    .shop-category { color: var(--text-secondary); margin: 0.25rem 0 0.5rem; }
    .shop-rating { display: flex; align-items: center; gap: 0.5rem; flex-wrap: wrap; color: var(--text-muted); font-size: 0.9rem; }
    .shop-actions { display: flex; gap: 0.75rem; flex-wrap: wrap; }

    /* Mise en page */
    .shop-layout { display: grid; grid-template-columns: 320px 1fr; gap: 2rem; align-items: start; }

    .shop-info { display: flex; flex-direction: column; gap: 1.25rem; }
    .info-card {
      background: var(--surface); border: 1px solid var(--border); border-radius: 16px; padding: 1.25rem 1.5rem;
    }
    .info-card h2 { font-size: 1.05rem; font-weight: 700; color: var(--text); margin: 0 0 0.75rem; }
    .description { color: var(--text-secondary); line-height: 1.7; margin: 0; white-space: pre-line; }
    .info-list { list-style: none; padding: 0; margin: 0; display: flex; flex-direction: column; gap: 0.75rem; }
    .info-list li { display: flex; gap: 0.75rem; align-items: flex-start; color: var(--text-secondary); font-size: 0.92rem; }
    .info-list mat-icon { color: var(--primary); font-size: 20px; width: 20px; height: 20px; flex-shrink: 0; }
    .info-list a { color: var(--text-secondary); text-decoration: none; word-break: break-word; }
    .info-list a:hover { color: var(--primary); text-decoration: underline; }
    .map-link { display: block; margin-top: 0.25rem; color: var(--primary) !important; font-weight: 600; }
    .hours { display: grid; grid-template-columns: auto 1fr; gap: 0.4rem 1rem; margin: 0; font-size: 0.9rem; }
    .hours dt { font-weight: 600; color: var(--text); }
    .hours dd { margin: 0; color: var(--text-secondary); text-align: right; }

    .shop-products {
      background: var(--surface); border: 1px solid var(--border); border-radius: 16px; padding: 1.5rem;
    }
    .products-header { display: flex; justify-content: space-between; align-items: center; gap: 1rem; flex-wrap: wrap; margin-bottom: 1rem; }
    .products-header h2 { font-size: 1.4rem; font-weight: 700; color: var(--text); margin: 0; }
    .products-header .count { color: var(--text-muted); font-weight: 400; font-size: 1rem; }
    .sort-select { width: 200px; }
    .products-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(240px, 1fr)); gap: 1.5rem; }

    .pager { display: flex; align-items: center; justify-content: center; gap: 1rem; margin-top: 2rem; flex-wrap: wrap; }
    .pager-info { color: var(--text-muted); font-size: 0.9rem; }

    @media (max-width: 1024px) {
      .shop-layout { grid-template-columns: 1fr; }
    }

    @media (max-width: 600px) {
      .container { padding: 0 1rem 3rem; }
      .shop-banner { height: 160px; }
      .shop-header { margin-top: -40px; gap: 1rem; }
      .shop-logo { width: 88px; height: 88px; }
      .shop-name { font-size: 1.5rem; }
      .shop-products { padding: 1rem; }
      .sort-select { width: 100%; }
    }
  `]
})
export class VendorShopComponent {
    private readonly route = inject(ActivatedRoute);
    private readonly router = inject(Router);
    private readonly vendorService = inject(VendorService);
    private readonly productService = inject(ProductService);
    private readonly seoService = inject(SeoService);
    private readonly scroller = inject(ViewportScroller);
    private readonly destroyRef = inject(DestroyRef);

    readonly fallbackImage = PRODUCT_IMAGE_FALLBACK;

    // --- Boutique ------------------------------------------------------------------
    readonly vendor = signal<Vendor | null>(null);
    readonly loading = signal(true);
    readonly loadError = signal(false);
    readonly notFound = signal(false);
    private readonly reloadVendorTick = signal(0);

    readonly whatsappUrl = computed(() => {
        const number = this.vendor()?.contact.whatsapp?.replace(/\D/g, '');
        return number ? `https://wa.me/${number}` : null;
    });

    readonly address = computed(() => {
        const location = this.vendor()?.location;
        if (!location) return null;
        return [location.street, location.city, location.region].filter(Boolean).join(', ') || null;
    });

    readonly mapUrl = computed(() => {
        const coords = this.vendor()?.location.coordinates;
        return coords
            ? `https://www.openstreetmap.org/?mlat=${coords.lat}&mlon=${coords.lng}#map=15/${coords.lat}/${coords.lng}`
            : null;
    });

    readonly hours = computed(() => {
        const businessHours = this.vendor()?.businessHours ?? {};
        return Object.entries(businessHours)
            .filter(([, value]) => !!value)
            .sort(([a], [b]) => indexOfDay(a) - indexOfDay(b))
            .map(([day, value]) => ({
                day: DAY_LABELS[day] ?? day,
                value: /^ferm/i.test(value) ? 'Fermé' : value.replace('-', ' – ')
            }));
    });

    // --- Produits ------------------------------------------------------------------
    readonly products = signal<Product[]>([]);
    readonly total = signal(0);
    readonly pages = signal(0);
    readonly page = signal(1);
    readonly sort = signal<ProductSort>('popularity');
    readonly productsLoading = signal(true);
    readonly productsError = signal(false);
    private readonly reloadProductsTick = signal(0);

    constructor() {
        const vendorId$ = this.route.paramMap.pipe(
            map(params => Number(params.get('id'))),
            distinctUntilChanged()
        );

        // Boutique
        vendorId$
            .pipe(
                tap(() => {
                    this.loading.set(true);
                    this.loadError.set(false);
                    this.notFound.set(false);
                    this.vendor.set(null);
                    this.page.set(1);
                }),
                switchMap(id => {
                    if (!Number.isInteger(id) || id <= 0) {
                        this.notFound.set(true);
                        this.loadError.set(true);
                        return of(null);
                    }
                    return this.vendorService.getVendor(id).pipe(
                        catchError((error: unknown) => {
                            this.notFound.set(apiErrorCode(error) === 'not_found' || (error as { status?: number })?.status === 404);
                            this.loadError.set(true);
                            return of(null);
                        })
                    );
                }),
                takeUntilDestroyed(this.destroyRef)
            )
            .subscribe(vendor => {
                this.loading.set(false);
                if (!vendor) return;
                this.vendor.set(vendor);
                this.seoService.updateTags({
                    title: vendor.shopName,
                    description: (vendor.description || `Boutique ${vendor.shopName} sur LocalMarket`).substring(0, 160),
                    image: vendor.banner || vendor.logo || undefined
                });
            });

        // Produits de la boutique (pagination / tri serveur)
        toObservable(computed(() => ({
            vendor: this.vendor(),
            page: this.page(),
            sort: this.sort(),
            tick: this.reloadProductsTick()
        })))
            .pipe(
                filter(({ vendor }) => !!vendor),
                tap(() => {
                    this.productsLoading.set(true);
                    this.productsError.set(false);
                }),
                switchMap(({ vendor, page, sort }) =>
                    this.productService.getProducts({ vendorId: vendor!.id, page, size: PAGE_SIZE, sort }).pipe(
                        catchError(() => {
                            this.productsError.set(true);
                            return of(null as Page<Product> | null);
                        })
                    )
                ),
                takeUntilDestroyed(this.destroyRef)
            )
            .subscribe(result => {
                this.productsLoading.set(false);
                if (!result) return;
                this.products.set(result.items);
                this.total.set(result.total);
                this.pages.set(result.pages);
            });

        // « Réessayer » sur la boutique
        toObservable(this.reloadVendorTick)
            .pipe(
                filter(tick => tick > 0),
                switchMap(() => {
                    const id = Number(this.route.snapshot.paramMap.get('id'));
                    this.loading.set(true);
                    this.loadError.set(false);
                    return this.vendorService.getVendor(id).pipe(
                        catchError(() => {
                            this.loadError.set(true);
                            return of(null);
                        })
                    );
                }),
                takeUntilDestroyed(this.destroyRef)
            )
            .subscribe(vendor => {
                this.loading.set(false);
                if (vendor) this.vendor.set(vendor);
            });
    }

    retry(): void {
        this.reloadVendorTick.update(n => n + 1);
    }

    goToDirectory(): void {
        this.router.navigate(['/vendors']);
    }

    setSort(sort: ProductSort): void {
        this.sort.set(sort);
        this.page.set(1);
    }

    goToPage(page: number): void {
        if (page < 1 || page > this.pages()) return;
        this.page.set(page);
        this.scroller.scrollToAnchor('shop-products-title');
    }

    reloadProducts(): void {
        this.reloadProductsTick.update(n => n + 1);
    }

    trackById(_: number, product: Product): number {
        return product.id;
    }

    onImageError(event: Event): void {
        useImageFallback(event);
    }
}

function indexOfDay(day: string): number {
    const index = DAY_ORDER.indexOf(day.toLowerCase());
    return index === -1 ? DAY_ORDER.length : index;
}
