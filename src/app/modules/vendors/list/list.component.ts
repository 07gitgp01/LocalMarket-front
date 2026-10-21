import { Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { takeUntilDestroyed, toObservable, toSignal } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatSelectModule } from '@angular/material/select';
import { catchError, debounceTime, distinctUntilChanged, map, of, switchMap, tap } from 'rxjs';

import { VendorService } from '@core/services/vendor.service';
import { RegionService } from '@core/services/region.service';
import { ProductService } from '@core/services/product.service';
import { Vendor, VendorFilters } from '@shared/models/product.model';
import { Region } from '@shared/models/region.model';
import { Category } from '@shared/models/category.model';
import { Page } from '@shared/models/common.model';
import { LoadingSpinnerComponent } from '@shared/components/loading-spinner/loading-spinner.component';
import { EmptyStateComponent } from '@shared/components/empty-state/empty-state.component';
import { ErrorStateComponent } from '@shared/components/error-state/error-state.component';
import { RatingStarsComponent } from '@shared/components/rating-stars/rating-stars.component';
import { PRODUCT_IMAGE_FALLBACK, useImageFallback } from '@shared/components/product-card/product-card.component';

type VendorSort = NonNullable<VendorFilters['sort']>;

interface DirectoryQuery {
    q: string;
    regionId: number | null;
    category: string | null;
    sort: VendorSort;
    page: number;
}

const PAGE_SIZE = 12;

@Component({
    selector: 'app-vendor-list',
    standalone: true,
    imports: [
        CommonModule,
        ReactiveFormsModule,
        RouterLink,
        MatButtonModule,
        MatIconModule,
        MatFormFieldModule,
        MatSelectModule,
        LoadingSpinnerComponent,
        EmptyStateComponent,
        ErrorStateComponent,
        RatingStarsComponent
    ],
    template: `
    <div class="vendors-page">
      <!-- Hero Section -->
      <section class="hero">
        <div class="hero-content">
          <h1 class="hero-title">Découvrez nos vendeurs</h1>
          <p class="hero-subtitle">Producteurs, coopératives et artisans du Burkina Faso</p>

          <!-- Search Bar -->
          <div class="search-bar">
            <mat-icon class="search-icon" aria-hidden="true">search</mat-icon>
            <input
              type="search"
              placeholder="Rechercher un vendeur, une boutique..."
              aria-label="Rechercher une boutique"
              [formControl]="searchControl"
              class="search-input">
          </div>
        </div>
      </section>

      <!-- Filters -->
      <section class="filters-section">
        <div class="container">
          <div class="filters">
            <mat-form-field appearance="outline" class="filter-field">
              <mat-label>Région</mat-label>
              <mat-select [value]="query().regionId" (selectionChange)="patch({ regionId: $event.value })">
                <mat-option [value]="null">Toutes les régions</mat-option>
                <mat-option *ngFor="let region of regions()" [value]="region.id">{{ region.name }}</mat-option>
              </mat-select>
            </mat-form-field>

            <mat-form-field appearance="outline" class="filter-field">
              <mat-label>Catégorie</mat-label>
              <mat-select [value]="query().category" (selectionChange)="patch({ category: $event.value })">
                <mat-option [value]="null">Toutes</mat-option>
                <mat-option *ngFor="let category of categories()" [value]="category.name">{{ category.name }}</mat-option>
              </mat-select>
            </mat-form-field>

            <mat-form-field appearance="outline" class="filter-field">
              <mat-label>Trier par</mat-label>
              <mat-select [value]="query().sort" (selectionChange)="patch({ sort: $event.value })">
                <mat-option value="rating">Meilleures notes</mat-option>
                <mat-option value="products">Nombre de produits</mat-option>
                <mat-option value="name">Nom (A-Z)</mat-option>
                <mat-option value="date">Plus récentes</mat-option>
              </mat-select>
            </mat-form-field>

            <button mat-stroked-button type="button" class="filter-btn" (click)="resetFilters()" [disabled]="!hasFilters()">
              <mat-icon>refresh</mat-icon>
              Réinitialiser
            </button>
          </div>

          <div class="results-info">
            <span class="results-count" *ngIf="!loading() && !error()" aria-live="polite">
              {{ total() }} boutique{{ total() > 1 ? 's' : '' }} trouvée{{ total() > 1 ? 's' : '' }}
            </span>
          </div>
        </div>
      </section>

      <!-- Loading -->
      <app-loading-spinner *ngIf="loading()" message="Chargement des boutiques..."></app-loading-spinner>

      <!-- Error -->
      <app-error-state *ngIf="error() && !loading()" message="Impossible de charger l'annuaire des boutiques." (retry)="reload()"></app-error-state>

      <!-- Vendors Grid -->
      <section *ngIf="!loading() && !error()" class="vendors-section">
        <div class="container">
          <div class="vendors-grid">
            <a *ngFor="let vendor of vendors(); trackBy: trackById" class="vendor-card"
               [routerLink]="['/vendors', vendor.id]" [attr.aria-label]="'Boutique ' + vendor.shopName">
              <div class="vendor-banner">
                <img [src]="vendor.banner || fallbackImage" alt="" class="banner-img" loading="lazy" (error)="onImageError($event)">
                <div class="verified-badge" *ngIf="vendor.verified" title="Boutique vérifiée">
                  <mat-icon aria-label="Boutique vérifiée">verified</mat-icon>
                </div>
              </div>

              <div class="vendor-content">
                <div class="vendor-avatar">
                  <img *ngIf="vendor.logo; else initialsTpl" [src]="vendor.logo" [alt]="'Logo ' + vendor.shopName" (error)="onImageError($event)">
                  <ng-template #initialsTpl>
                    <span class="avatar-initial" aria-hidden="true">{{ vendor.shopName.charAt(0) }}</span>
                  </ng-template>
                </div>

                <h3 class="vendor-name">{{ vendor.shopName }}</h3>
                <p class="vendor-category">{{ vendor.category }}</p>

                <div class="vendor-rating">
                  <app-rating-stars [rating]="vendor.rating" [showCount]="false" [size]="18"></app-rating-stars>
                  <span class="rating-text">{{ vendor.rating | number:'1.1-1' }} ({{ vendor.reviewCount }})</span>
                </div>

                <p class="vendor-description" *ngIf="vendor.description">
                  {{ vendor.description.length > 100 ? (vendor.description | slice:0:100) + '…' : vendor.description }}
                </p>

                <div class="vendor-info">
                  <div class="info-item">
                    <mat-icon aria-hidden="true">place</mat-icon>
                    <span>{{ vendor.location.city }}<ng-container *ngIf="vendor.location.region">, {{ vendor.location.region }}</ng-container></span>
                  </div>
                  <div class="info-item">
                    <mat-icon aria-hidden="true">inventory_2</mat-icon>
                    <span>{{ vendor.productCount }} produit{{ vendor.productCount > 1 ? 's' : '' }}</span>
                  </div>
                </div>

                <div class="vendor-actions">
                  <span class="visit-btn mat-mdc-unelevated-button" aria-hidden="true">
                    <mat-icon>store</mat-icon>
                    Visiter la boutique
                  </span>
                </div>
              </div>
            </a>
          </div>

          <!-- Empty State -->
          <app-empty-state
            *ngIf="vendors().length === 0"
            icon="store_mall_directory"
            title="Aucune boutique trouvée"
            description="Essayez de modifier vos critères de recherche."
            actionLabel="Réinitialiser les filtres"
            [actionClick]="resetFiltersFn">
          </app-empty-state>

          <!-- Pagination -->
          <nav class="pager" *ngIf="pages() > 1" aria-label="Pagination des boutiques">
            <button mat-stroked-button type="button" (click)="goToPage(query().page - 1)" [disabled]="query().page <= 1">
              <mat-icon>chevron_left</mat-icon> Précédent
            </button>
            <span class="pager-info" aria-live="polite">Page {{ query().page }} sur {{ pages() }}</span>
            <button mat-stroked-button type="button" (click)="goToPage(query().page + 1)" [disabled]="query().page >= pages()">
              Suivant <mat-icon iconPositionEnd>chevron_right</mat-icon>
            </button>
          </nav>
        </div>
      </section>
    </div>
    `,
  styles: [`
    .vendors-page {
      min-height: 100vh;
      background: #f8f9fa;
    }

    /* Hero Section */
    .hero {
      background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
      padding: 4rem 2rem;
      text-align: center;
      position: relative;
      overflow: hidden;
    }

    .hero::before {
      content: '';
      position: absolute;
      top: 0;
      left: 0;
      right: 0;
      bottom: 0;
      background: url('data:image/svg+xml,<svg width="100" height="100" xmlns="http://www.w3.org/2000/svg"><circle cx="50" cy="50" r="2" fill="white" opacity="0.1"/></svg>');
      opacity: 0.3;
    }

    .hero-content {
      max-width: 800px;
      margin: 0 auto;
      position: relative;
      z-index: 1;
    }

    .hero-title {
      font-size: 3rem;
      font-weight: 800;
      color: white;
      margin: 0 0 1rem 0;
      letter-spacing: -0.02em;
    }

    .hero-subtitle {
      font-size: 1.25rem;
      color: rgba(255, 255, 255, 0.9);
      margin: 0 0 2rem 0;
    }

    .search-bar {
      display: flex;
      align-items: center;
      background: white;
      border-radius: 50px;
      padding: 0.75rem 1.5rem;
      box-shadow: 0 10px 40px rgba(0, 0, 0, 0.2);
      max-width: 600px;
      margin: 0 auto;
    }

    .search-icon {
      color: #9ca3af;
      margin-right: 1rem;
    }

    .search-input {
      flex: 1;
      border: none;
      outline: none;
      font-size: 1rem;
      color: #1f2937;
    }

    .search-input::placeholder {
      color: #9ca3af;
    }

    /* Filters Section */
    .filters-section {
      background: white;
      border-bottom: 1px solid #e5e7eb;
      padding: 1.5rem 0;
      position: sticky;
      top: 0;
      z-index: 10;
      box-shadow: 0 2px 8px rgba(0, 0, 0, 0.04);
    }

    .container {
      max-width: 1400px;
      margin: 0 auto;
      padding: 0 2rem;
    }

    .filters {
      display: flex;
      gap: 1rem;
      align-items: center;
      margin-bottom: 1rem;
    }

    .filter-field {
      min-width: 200px;
    }

    .filter-btn {
      height: 56px;
    }

    .results-info {
      display: flex;
      justify-content: space-between;
      align-items: center;
    }

    .results-count {
      font-size: 0.875rem;
      color: #6b7280;
      font-weight: 500;
    }

    /* Vendors Section */
    .vendors-section {
      padding: 3rem 0;
    }

    .vendors-grid {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(340px, 1fr));
      gap: 2rem;
    }

    .vendor-card {
      border-radius: 16px;
      overflow: hidden;
      transition: all 0.3s ease;
      cursor: pointer;
      border: 1px solid #e5e7eb;
    }

    .vendor-card:hover {
      transform: translateY(-8px);
      box-shadow: 0 20px 40px rgba(0, 0, 0, 0.12);
    }

    .vendor-banner {
      position: relative;
      height: 140px;
      overflow: hidden;
    }

    .banner-img {
      width: 100%;
      height: 100%;
      object-fit: cover;
      transition: transform 0.3s ease;
    }

    .vendor-card:hover .banner-img {
      transform: scale(1.1);
    }

    .verified-badge {
      position: absolute;
      top: 1rem;
      right: 1rem;
      background: white;
      border-radius: 50%;
      width: 36px;
      height: 36px;
      display: flex;
      align-items: center;
      justify-content: center;
      box-shadow: 0 4px 12px rgba(0, 0, 0, 0.15);
    }

    .verified-badge mat-icon {
      color: #10b981;
      font-size: 20px;
      width: 20px;
      height: 20px;
    }

    .vendor-content {
      padding: 1.5rem;
      position: relative;
    }

    .vendor-avatar {
      width: 80px;
      height: 80px;
      border-radius: 16px;
      overflow: hidden;
      border: 4px solid white;
      box-shadow: 0 4px 12px rgba(0, 0, 0, 0.1);
      margin: -50px auto 1rem;
      background: white;
    }

    .vendor-avatar img {
      width: 100%;
      height: 100%;
      object-fit: cover;
    }

    .vendor-name {
      font-size: 1.25rem;
      font-weight: 700;
      color: #1f2937;
      margin: 0 0 0.25rem 0;
      text-align: center;
    }

    .vendor-category {
      font-size: 0.875rem;
      color: #6b7280;
      text-align: center;
      margin: 0 0 1rem 0;
    }

    .vendor-rating {
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 0.5rem;
      margin-bottom: 1rem;
    }

    .stars {
      display: flex;
      gap: 0.125rem;
    }

    .stars mat-icon {
      font-size: 18px;
      width: 18px;
      height: 18px;
      color: #d1d5db;
    }

    .stars mat-icon.filled {
      color: #fbbf24;
    }

    .rating-text {
      font-size: 0.875rem;
      color: #6b7280;
      font-weight: 500;
    }

    .vendor-description {
      font-size: 0.875rem;
      color: #6b7280;
      line-height: 1.6;
      margin: 0 0 1rem 0;
      text-align: center;
    }

    .vendor-info {
      display: flex;
      flex-direction: column;
      gap: 0.5rem;
      margin-bottom: 1.5rem;
      padding: 1rem;
      background: #f9fafb;
      border-radius: 12px;
    }

    .info-item {
      display: flex;
      align-items: center;
      gap: 0.5rem;
      font-size: 0.875rem;
      color: #6b7280;
    }

    .info-item mat-icon {
      font-size: 18px;
      width: 18px;
      height: 18px;
      color: #9ca3af;
    }

    .vendor-actions {
      display: flex;
      gap: 0.75rem;
    }

    .visit-btn {
      flex: 1;
      border-radius: 12px;
      height: 44px;
      font-weight: 600;
    }

    .favorite-btn {
      width: 44px;
      height: 44px;
      border-radius: 12px;
      border: 1px solid #e5e7eb;
    }

    .favorite-btn:hover {
      background: #fef2f2;
      border-color: #fca5a5;
    }

    .favorite-btn:hover mat-icon {
      color: #ef4444;
    }

    /* Loading & Empty States */
    .loading-state,
    .empty-state {
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      padding: 4rem 2rem;
      text-align: center;
    }

    .loading-state p {
      margin-top: 1rem;
      color: #6b7280;
    }

    .empty-state mat-icon {
      font-size: 64px;
      width: 64px;
      height: 64px;
      color: #d1d5db;
      margin-bottom: 1rem;
    }

    .empty-state h3 {
      font-size: 1.5rem;
      font-weight: 700;
      color: #1f2937;
      margin: 0 0 0.5rem 0;
    }

    .empty-state p {
      color: #6b7280;
      margin: 0 0 1.5rem 0;
    }

    /* Responsive */
    @media (max-width: 768px) {
      .hero-title {
        font-size: 2rem;
      }

      .vendors-grid {
        grid-template-columns: 1fr;
      }

      .filters {
        flex-direction: column;
        align-items: stretch;
      }

      .filter-field {
        width: 100%;
      }
    }
    /* --- Câblage API --- */
    a.vendor-card {
      display: block;
      background: var(--surface);
      color: inherit;
      text-decoration: none;
    }

    a.vendor-card:focus-visible {
      outline: 3px solid var(--primary);
      outline-offset: 2px;
    }

    .avatar-initial {
      width: 100%;
      height: 100%;
      display: flex;
      align-items: center;
      justify-content: center;
      font-size: 2rem;
      font-weight: 800;
      color: var(--primary);
      background: var(--primary-soft);
    }

    .visit-btn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 0.5rem;
      background: var(--primary);
      color: var(--on-primary);
    }

    .pager {
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 1rem;
      margin-top: 2.5rem;
      flex-wrap: wrap;
    }

    .pager-info {
      color: var(--text-muted);
      font-size: 0.9rem;
    }
  `]
})
export class VendorDirectoryComponent {
    private readonly vendorService = inject(VendorService);
    private readonly regionService = inject(RegionService);
    private readonly productService = inject(ProductService);
    private readonly destroyRef = inject(DestroyRef);

    readonly fallbackImage = PRODUCT_IMAGE_FALLBACK;

    readonly query = signal<DirectoryQuery>({ q: '', regionId: null, category: null, sort: 'rating', page: 1 });
    readonly vendors = signal<Vendor[]>([]);
    readonly total = signal(0);
    readonly pages = signal(0);
    readonly loading = signal(true);
    readonly error = signal(false);
    private readonly reloadTick = signal(0);

    readonly regions = toSignal(
        this.regionService.getRegions().pipe(catchError(() => of([] as Region[]))),
        { initialValue: [] as Region[] }
    );

    readonly categories = toSignal(
        this.productService.getCategories().pipe(
            map(categories => categories.filter(c => c.isActive)),
            catchError(() => of([] as Category[]))
        ),
        { initialValue: [] as Category[] }
    );

    readonly hasFilters = computed(() => {
        const q = this.query();
        return !!(q.q || q.regionId || q.category || q.sort !== 'rating');
    });

    readonly searchControl = new FormControl('', { nonNullable: true });
    readonly resetFiltersFn = () => this.resetFilters();

    constructor() {
        this.searchControl.valueChanges
            .pipe(debounceTime(350), map(value => value.trim()), distinctUntilChanged(), takeUntilDestroyed(this.destroyRef))
            .subscribe(q => this.patch({ q }));

        toObservable(computed(() => ({ query: this.query(), tick: this.reloadTick() })))
            .pipe(
                tap(() => {
                    this.loading.set(true);
                    this.error.set(false);
                }),
                switchMap(({ query }) =>
                    this.vendorService.getVendors(this.toFilters(query)).pipe(
                        catchError(() => {
                            this.error.set(true);
                            return of(null as Page<Vendor> | null);
                        })
                    )
                ),
                takeUntilDestroyed(this.destroyRef)
            )
            .subscribe(page => {
                this.loading.set(false);
                if (!page) return;
                this.vendors.set(page.items);
                this.total.set(page.total);
                this.pages.set(page.pages);
            });
    }

    /** Modifie un ou plusieurs filtres et revient en première page. */
    patch(changes: Partial<Omit<DirectoryQuery, 'page'>>): void {
        this.query.update(q => ({ ...q, ...changes, page: 1 }));
    }

    goToPage(page: number): void {
        if (page < 1 || page > this.pages()) return;
        this.query.update(q => ({ ...q, page }));
    }

    resetFilters(): void {
        this.searchControl.setValue('', { emitEvent: false });
        this.query.set({ q: '', regionId: null, category: null, sort: 'rating', page: 1 });
    }

    reload(): void {
        this.reloadTick.update(n => n + 1);
    }

    trackById(_: number, vendor: Vendor): number {
        return vendor.id;
    }

    onImageError(event: Event): void {
        useImageFallback(event);
    }

    private toFilters(query: DirectoryQuery): VendorFilters {
        const filters: VendorFilters = { page: query.page, size: PAGE_SIZE, sort: query.sort };
        if (query.q) filters.q = query.q;
        if (query.regionId) filters.regionId = query.regionId;
        if (query.category) filters.category = query.category;
        return filters;
    }
}
