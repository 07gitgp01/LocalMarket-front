import { Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { CommonModule, ViewportScroller } from '@angular/common';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { catchError, distinctUntilChanged, filter, map, of, switchMap, tap } from 'rxjs';

import { VendorService } from '@core/services/vendor.service';
import { ProductService } from '@core/services/product.service';
import { SeoService } from '@core/services/seo.service';
import { apiErrorCode } from '@core/interceptors/http.interceptor';
import { Product, ProductSort, Vendor } from '@shared/models/product.model';
import { Page } from '@shared/models/common.model';
import { ProductCardComponent, PRODUCT_IMAGE_FALLBACK, useImageFallback } from '@shared/components/product-card/product-card.component';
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
        ProductCardComponent,
        EmptyStateComponent,
        ErrorStateComponent,
        RatingStarsComponent
    ],
    template: `
    <div *ngIf="loading()" class="container page-content" aria-busy="true" aria-label="Chargement de la boutique">
      <div class="skeleton banner"></div>
      <div class="skeleton sk-l"></div>
      <div class="skeleton sk-l short"></div>
    </div>

    <div *ngIf="!loading() && loadError()" class="container page-content">
      <app-error-state
        [title]="notFound() ? 'Boutique introuvable' : 'Une erreur est survenue'"
        [message]="notFound() ? 'Cette boutique n’existe pas ou n’est plus active.' : 'Impossible de charger cette boutique.'"
        [showRetry]="!notFound()" [showHome]="true" (retry)="retry()" (goHome)="goToDirectory()">
      </app-error-state>
    </div>

    <div class="container page-content animate-in" *ngIf="!loading() && vendor() as vendor">
      <nav class="crumbs" aria-label="Fil d'Ariane">
        <ol>
          <li><a routerLink="/">Accueil</a></li>
          <li><a routerLink="/vendors">Boutiques</a></li>
          <li><span aria-current="page">{{ vendor.shopName }}</span></li>
        </ol>
      </nav>

      <header class="shop-head">
        <div class="banner">
          <img *ngIf="vendor.banner" [src]="vendor.banner" alt="" (error)="onImageError($event)">
        </div>
        <div class="head-body">
          <div class="logo">
            <img *ngIf="vendor.logo; else initialTpl" [src]="vendor.logo" alt="" (error)="onImageError($event)">
            <ng-template #initialTpl><span aria-hidden="true">{{ vendor.shopName.charAt(0) }}</span></ng-template>
          </div>
          <div class="identity">
            <h1>{{ vendor.shopName }}
              <span class="badge badge-primary" *ngIf="vendor.verified"><mat-icon aria-hidden="true">verified</mat-icon>Vérifiée</span>
            </h1>
            <p class="meta">
              <span *ngIf="vendor.category" class="cat">{{ vendor.category }}</span>
              <span *ngIf="vendor.location.city"><mat-icon aria-hidden="true">place</mat-icon>{{ vendor.location.city }}<ng-container *ngIf="vendor.location.region">, {{ vendor.location.region }}</ng-container></span>
            </p>
            <div class="stats">
              <app-rating-stars [rating]="vendor.rating" [showCount]="false" [size]="18"></app-rating-stars>
              <span><strong>{{ vendor.rating | number:'1.1-1' }}</strong> · {{ vendor.reviewCount }} avis · {{ vendor.productCount }} produit{{ vendor.productCount > 1 ? 's' : '' }}</span>
            </div>
          </div>
          <div class="actions">
            <a *ngIf="vendor.contact.phone" class="btn btn-accent" [href]="'tel:' + vendor.contact.phone"
               [attr.aria-label]="'Appeler ' + vendor.shopName + ' au ' + vendor.contact.phone">
              <mat-icon aria-hidden="true">call</mat-icon> Appeler
            </a>
            <a *ngIf="whatsappUrl() as url" class="btn btn-secondary" [href]="url" target="_blank" rel="noopener"
               [attr.aria-label]="'Écrire à ' + vendor.shopName + ' sur WhatsApp (nouvel onglet)'">
              <mat-icon aria-hidden="true">chat</mat-icon> WhatsApp
            </a>
            <a *ngIf="directionsUrl() as url" class="btn btn-outline" [href]="url" target="_blank" rel="noopener"
               aria-label="Itinéraire vers la boutique (nouvel onglet)">
              <mat-icon aria-hidden="true">directions</mat-icon> Itinéraire
            </a>
          </div>
        </div>
      </header>

      <div class="layout">
        <section class="products" aria-labelledby="shop-products-title">
          <div class="products-head">
            <div><span class="eyebrow">Catalogue de la boutique</span><h2 id="shop-products-title">Produits <span class="count" *ngIf="!productsLoading() && !productsError()">({{ total() }})</span></h2></div>
            <div class="search-field sort">
              <label for="shop-products-sort" class="sr-only">Trier par</label>
              <mat-icon aria-hidden="true">sort</mat-icon>
              <select id="shop-products-sort" (change)="setSort($event)">
                <option *ngFor="let o of sortOptions" [value]="o.value" [selected]="o.value === sort()">{{ o.label }}</option>
              </select>
              <mat-icon aria-hidden="true">expand_more</mat-icon>
            </div>
          </div>

          <div class="grid" *ngIf="productsLoading()" aria-hidden="true">
            <div *ngFor="let s of [1,2,3,4,5,6]" class="skeleton sk-card"></div>
          </div>

          <app-error-state *ngIf="productsError() && !productsLoading()" message="Impossible de charger les produits."
                           (retry)="reloadProducts()"></app-error-state>

          <app-empty-state
            *ngIf="!productsLoading() && !productsError() && products().length === 0"
            icon="inventory_2" title="Aucun produit pour le moment"
            description="Cette boutique n’a pas encore publié de produits."
            actionLabel="Parcourir le catalogue" actionRoute="/products" [compact]="true">
          </app-empty-state>

          <div class="grid stagger" *ngIf="!productsLoading() && !productsError() && products().length">
            <app-product-card *ngFor="let product of products(); trackBy: trackById" [product]="product"></app-product-card>
          </div>

          <nav class="pager" *ngIf="!productsLoading() && pages() > 1" aria-label="Pagination des produits">
            <button type="button" class="btn btn-outline" (click)="goToPage(page() - 1)" [disabled]="page() <= 1">
              <mat-icon aria-hidden="true">chevron_left</mat-icon> Précédent
            </button>
            <span aria-live="polite">Page {{ page() }} sur {{ pages() }}</span>
            <button type="button" class="btn btn-outline" (click)="goToPage(page() + 1)" [disabled]="page() >= pages()">
              Suivant <mat-icon aria-hidden="true">chevron_right</mat-icon>
            </button>
          </nav>
        </section>

        <aside class="info" aria-label="Informations sur la boutique">
          <section class="card" *ngIf="vendor.description">
            <span class="eyebrow">À propos</span>
            <h2>La boutique</h2>
            <p class="desc">{{ vendor.description }}</p>
          </section>

          <section class="card">
            <span class="eyebrow">Contact</span>
            <h2>Joindre la boutique</h2>
            <ul class="info-list">
              <li *ngIf="address() as address">
                <mat-icon aria-hidden="true">place</mat-icon>
                <span>{{ address }}<a *ngIf="mapUrl() as url" [href]="url" target="_blank" rel="noopener" class="block-link">Voir sur la carte</a></span>
              </li>
              <li *ngIf="vendor.contact.phone"><mat-icon aria-hidden="true">call</mat-icon><a [href]="'tel:' + vendor.contact.phone">{{ vendor.contact.phone }}</a></li>
              <li *ngIf="whatsappUrl() as url"><mat-icon aria-hidden="true">chat</mat-icon><a [href]="url" target="_blank" rel="noopener">WhatsApp {{ vendor.contact.whatsapp }}</a></li>
              <li *ngIf="vendor.contact.email"><mat-icon aria-hidden="true">email</mat-icon><a [href]="'mailto:' + vendor.contact.email">{{ vendor.contact.email }}</a></li>
            </ul>
          </section>

          <section class="card" *ngIf="hours().length">
            <span class="eyebrow">Horaires</span>
            <h2>Heures d'ouverture</h2>
            <dl class="hours">
              <div *ngFor="let entry of hours()"><dt>{{ entry.day }}</dt><dd [class.closed]="entry.value === 'Fermé'">{{ entry.value }}</dd></div>
            </dl>
          </section>
        </aside>
      </div>
    </div>
    `,
    styles: [`
    .crumbs ol { display: flex; flex-wrap: wrap; gap: var(--space-1); list-style: none; padding: 0; margin: 0 0 var(--space-3); font-size: var(--text-sm); color: var(--text-muted); }
    .crumbs li:not(:last-child)::after { content: '›'; margin-left: var(--space-1); }

    .shop-head { margin-bottom: var(--space-8); }
    .banner { aspect-ratio: 3 / 1; max-height: 280px; width: 100%; border-radius: var(--radius-lg); overflow: hidden;
      background: linear-gradient(135deg, var(--primary-strong), var(--primary)); }
    .banner img { display: block; width: 100%; height: 100%; object-fit: cover; }
    .head-body { position: relative; display: grid; gap: var(--space-3) var(--space-5); margin: -40px var(--space-3) 0; padding: var(--space-4);
      border: 1px solid var(--border); border-radius: var(--radius-lg); background: var(--surface); box-shadow: var(--shadow-md); }
    .logo { display: grid; place-items: center; width: 80px; height: 80px;
      border: 1px solid var(--border); border-radius: var(--radius-full); overflow: hidden;
      background: var(--primary-soft); color: var(--primary-strong); font-family: var(--font-heading); font-size: var(--text-3xl); font-weight: 700; }
    .logo img { width: 100%; height: 100%; object-fit: cover; }
    .identity h1 { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-2); font-size: var(--text-3xl); margin: 0 0 var(--space-1); }
    .identity .badge { font-family: var(--font-body); }
    .badge mat-icon { font-size: 14px; width: 14px; height: 14px; }
    .meta { display: flex; flex-wrap: wrap; gap: var(--space-1) var(--space-4); margin: 0 0 var(--space-2); color: var(--text-secondary); font-size: var(--text-sm); }
    .meta span { display: inline-flex; align-items: center; gap: 2px; }
    .meta mat-icon { font-size: 18px; width: 18px; height: 18px; }
    .cat { color: var(--accent); font-weight: 600; }
    .stats { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-2); font-size: var(--text-sm); color: var(--text-secondary); }
    .stats strong { color: var(--text); }
    .actions { display: grid; grid-template-columns: repeat(auto-fit, minmax(120px, 1fr)); gap: var(--space-2); }

    .layout { display: grid; gap: var(--space-8); grid-template-columns: minmax(0, 1fr); }
    .products-head { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: var(--space-3); margin-bottom: var(--space-4); }
    .products-head h2 { margin: 0; font-size: var(--text-2xl); }
    .count { color: var(--text-muted); font-weight: 500; }
    .sort { width: 100%; }
    .grid { display: grid; gap: var(--space-3); grid-template-columns: repeat(auto-fill, minmax(148px, 1fr)); }
    .sk-card { aspect-ratio: 3 / 4; border-radius: var(--radius-lg); }
    .skeleton.banner { margin-bottom: var(--space-4); }
    .sk-l { height: 18px; margin-bottom: var(--space-2); width: 40%; } .sk-l.short { width: 25%; }
    .pager { display: flex; flex-wrap: wrap; justify-content: center; align-items: center; gap: var(--space-3); margin-top: var(--space-8); font-size: var(--text-sm); color: var(--text-secondary); }

    .info { display: flex; flex-direction: column; gap: var(--space-4); }
    .info h2 { font-size: var(--text-lg); margin: var(--space-1) 0 var(--space-3); }
    .desc { white-space: pre-line; color: var(--text-secondary); margin: 0; }
    .info-list { list-style: none; margin: 0; padding: 0; display: grid; gap: var(--space-3); font-size: var(--text-sm); }
    .info-list li { display: flex; gap: var(--space-2); align-items: flex-start; overflow-wrap: anywhere; }
    .info-list mat-icon { color: var(--primary); font-size: 20px; width: 20px; height: 20px; flex: none; }
    .block-link { display: block; margin-top: 2px; font-weight: 600; }
    .hours { margin: 0; font-size: var(--text-sm); }
    .hours div { display: flex; justify-content: space-between; gap: var(--space-3); padding: var(--space-2) 0; border-bottom: 1px solid var(--border); }
    .hours div:last-child { border-bottom: 0; }
    .hours dt { color: var(--text-secondary); }
    .hours dd { margin: 0; font-weight: 600; font-variant-numeric: tabular-nums; }
    .hours .closed { color: var(--text-muted); font-weight: 500; }

    @media (min-width: 640px) {
      .grid { gap: var(--space-5); grid-template-columns: repeat(auto-fill, minmax(210px, 1fr)); }
      .sort { width: 200px; }
    }
    @media (min-width: 768px) {
      .head-body { grid-template-columns: auto 1fr; align-items: center; margin: -56px var(--space-6) 0; padding: var(--space-5) var(--space-6); }
      .logo { width: 96px; height: 96px; }
      .actions { grid-column: 1 / -1; display: flex; flex-wrap: wrap; }
    }
    @media (min-width: 1024px) {
      .head-body { grid-template-columns: auto 1fr auto; }
      .actions { grid-column: auto; }
      .layout { grid-template-columns: minmax(0, 1fr) 300px; }
      .info { position: sticky; top: calc(var(--header-height) + var(--space-4)); align-self: start; }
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

    /** Lien d'itinéraire (coordonnées GPS, sinon adresse). */
    readonly directionsUrl = computed(() => {
        const coords = this.vendor()?.location.coordinates;
        const base = 'https://www.google.com/maps/dir/?api=1&destination=';
        if (coords) return `${base}${coords.lat},${coords.lng}`;
        const address = this.address();
        return address ? base + encodeURIComponent(`${address}, Burkina Faso`) : null;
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
    readonly sortOptions: { value: ProductSort; label: string }[] = [
        { value: 'popularity', label: 'Populaires' },
        { value: 'newest', label: 'Plus récents' },
        { value: 'price_asc', label: 'Prix croissant' },
        { value: 'price_desc', label: 'Prix décroissant' },
        { value: 'rating', label: 'Meilleures notes' }
    ];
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

    setSort(event: Event): void {
        this.sort.set((event.target as HTMLSelectElement).value as ProductSort);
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
