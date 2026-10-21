import { Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { CommonModule, ViewportScroller } from '@angular/common';
import { ActivatedRoute, ParamMap, Params, Router, RouterLink } from '@angular/router';
import { takeUntilDestroyed, toObservable, toSignal } from '@angular/core/rxjs-interop';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatSelectModule } from '@angular/material/select';
import { MatChipsModule } from '@angular/material/chips';
import { MatInputModule } from '@angular/material/input';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatTooltipModule } from '@angular/material/tooltip';
import { catchError, debounceTime, distinctUntilChanged, map, of, switchMap, tap } from 'rxjs';

import { environment } from '@environments/environment';
import { ProductService } from '@core/services/product.service';
import { RegionService } from '@core/services/region.service';
import { VendorService } from '@core/services/vendor.service';
import { Product, ProductFilters, ProductSort } from '@shared/models/product.model';
import { Category } from '@shared/models/category.model';
import { Region } from '@shared/models/region.model';
import { Page } from '@shared/models/common.model';
import { ProductCardComponent } from '@shared/components/product-card/product-card.component';
import { LoadingSpinnerComponent } from '@shared/components/loading-spinner/loading-spinner.component';
import { EmptyStateComponent } from '@shared/components/empty-state/empty-state.component';
import { ErrorStateComponent } from '@shared/components/error-state/error-state.component';

/** Filtres du catalogue, tels que portés par l'URL. */
interface CatalogQuery {
  q: string | null;
  category: string | null;
  vendorId: number | null;
  regionId: number | null;
  minPrice: number | null;
  maxPrice: number | null;
  inStock: boolean;
  minRating: number | null;
  sort: ProductSort | null;
  page: number;
}

const SORTS: ProductSort[] = ['popularity', 'newest', 'price_asc', 'price_desc', 'rating', 'name'];

function toInt(value: string | null): number | null {
  if (value === null || value.trim() === '') return null;
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 ? Math.floor(n) : null;
}

function parseQuery(params: ParamMap): CatalogQuery {
  const sort = params.get('sort') as ProductSort | null;
  const rating = toInt(params.get('minRating'));
  return {
    // `search` : ancien paramètre, toléré pour les liens existants.
    q: (params.get('q') ?? params.get('search'))?.trim() || null,
    category: params.get('category') || null,
    vendorId: toInt(params.get('vendorId')),
    regionId: toInt(params.get('regionId')),
    minPrice: toInt(params.get('minPrice')),
    maxPrice: toInt(params.get('maxPrice')),
    inStock: params.get('inStock') === 'true',
    minRating: rating && rating <= 5 ? rating : null,
    sort: sort && SORTS.includes(sort) ? sort : null,
    page: Math.max(1, toInt(params.get('page')) ?? 1)
  };
}

@Component({
  selector: 'app-product-list',
  standalone: true,
  imports: [
    CommonModule,
    RouterLink,
    ReactiveFormsModule,
    MatCheckboxModule,
    MatButtonModule,
    MatIconModule,
    MatSelectModule,
    MatChipsModule,
    MatInputModule,
    MatFormFieldModule,
    MatTooltipModule,
    ProductCardComponent,
    LoadingSpinnerComponent,
    EmptyStateComponent,
    ErrorStateComponent
  ],
  template: `
    <div class="products-page">

      <!-- Hero Banner -->
      <div class="hero-banner">
        <div class="hero-content">
          <div class="hero-text">
            <div class="promo-badge">🇧🇫 Produits locaux du Burkina Faso</div>
            <h1>{{ pageTitle() }}</h1>
            <p *ngIf="currentCategory()?.description as description">{{ description }}</p>
            <p *ngIf="!currentCategory()">Achetez directement auprès des producteurs, coopératives et artisans.</p>
          </div>
        </div>
      </div>

      <div class="container">

        <!-- Main Content -->
        <div class="main-content">

          <!-- Sidebar (desktop) -->
          <aside class="sidebar" aria-label="Filtres du catalogue">
            <ng-container *ngTemplateOutlet="filtersTpl"></ng-container>
          </aside>

          <!-- Products Section -->
          <div class="products-section">

            <!-- Mobile Filter Panel -->
            <div class="mobile-filter-overlay" *ngIf="mobileFiltersOpen()" (click)="mobileFiltersOpen.set(false)" aria-hidden="true"></div>
            <div class="mobile-filter-panel" [class.open]="mobileFiltersOpen()" role="dialog" aria-label="Filtres"
                 [attr.aria-hidden]="!mobileFiltersOpen()">
              <div class="mobile-filter-header">
                <h3>Filtres</h3>
                <button mat-icon-button type="button" (click)="mobileFiltersOpen.set(false)" aria-label="Fermer les filtres">
                  <mat-icon>close</mat-icon>
                </button>
              </div>
              <div class="mobile-filter-body">
                <ng-container *ngTemplateOutlet="filtersTpl"></ng-container>
              </div>
            </div>

            <!-- Section Header -->
            <div class="section-header">
              <div class="section-title">
                <h2>{{ currentCategory()?.name || 'Tous les produits' }}</h2>
                <p *ngIf="!loading() && !error()">
                  {{ total() | number:'1.0-0' }} produit{{ total() > 1 ? 's' : '' }} disponible{{ total() > 1 ? 's' : '' }}
                </p>
              </div>
              <div class="section-actions">
                <button mat-stroked-button type="button" class="mobile-filter-btn" (click)="mobileFiltersOpen.set(true)">
                  <mat-icon>tune</mat-icon> Filtres
                </button>
                <mat-form-field appearance="outline" class="sort-select">
                  <mat-label>Trier par</mat-label>
                  <mat-select [value]="query().sort ?? ''" (selectionChange)="setSort($event.value)">
                    <mat-option value="">Pertinence</mat-option>
                    <mat-option *ngFor="let option of sortOptions" [value]="option.value">{{ option.label }}</mat-option>
                  </mat-select>
                </mat-form-field>
                <div class="view-toggle" role="group" aria-label="Mode d'affichage">
                  <button mat-icon-button type="button" [class.active]="viewMode() === 'grid'" (click)="viewMode.set('grid')"
                          aria-label="Affichage en grille" [attr.aria-pressed]="viewMode() === 'grid'">
                    <mat-icon>grid_view</mat-icon>
                  </button>
                  <button mat-icon-button type="button" [class.active]="viewMode() === 'list'" (click)="viewMode.set('list')"
                          aria-label="Affichage en liste" [attr.aria-pressed]="viewMode() === 'list'">
                    <mat-icon>view_list</mat-icon>
                  </button>
                </div>
              </div>
            </div>

            <!-- Search Bar -->
            <mat-form-field appearance="outline" class="search-field">
              <mat-label>Rechercher un produit...</mat-label>
              <mat-icon matPrefix>search</mat-icon>
              <input matInput [formControl]="searchControl" placeholder="Nom, description...">
              <button *ngIf="searchControl.value" matSuffix mat-icon-button (click)="searchControl.setValue('')" type="button"
                      aria-label="Effacer la recherche">
                <mat-icon>close</mat-icon>
              </button>
            </mat-form-field>

            <!-- Active filters -->
            <mat-chip-set class="active-filters" *ngIf="hasActiveFilters()" aria-label="Filtres actifs">
              <mat-chip *ngIf="query().q" (removed)="updateQuery({ q: null })">
                « {{ query().q }} »
                <button matChipRemove aria-label="Retirer la recherche"><mat-icon>cancel</mat-icon></button>
              </mat-chip>
              <mat-chip *ngIf="currentCategory() as category" (removed)="updateQuery({ category: null })">
                {{ category.name }}
                <button matChipRemove [attr.aria-label]="'Retirer le filtre ' + category.name"><mat-icon>cancel</mat-icon></button>
              </mat-chip>
              <mat-chip *ngIf="query().vendorId" (removed)="updateQuery({ vendorId: null })">
                {{ vendorName() || 'Boutique #' + query().vendorId }}
                <button matChipRemove aria-label="Retirer le filtre boutique"><mat-icon>cancel</mat-icon></button>
              </mat-chip>
              <mat-chip *ngIf="currentRegion() as region" (removed)="updateQuery({ regionId: null })">
                {{ region.name }}
                <button matChipRemove [attr.aria-label]="'Retirer le filtre ' + region.name"><mat-icon>cancel</mat-icon></button>
              </mat-chip>
              <mat-chip *ngIf="query().minPrice !== null || query().maxPrice !== null" (removed)="updateQuery({ minPrice: null, maxPrice: null })">
                {{ query().minPrice ?? 0 | number:'1.0-0' }} – {{ query().maxPrice !== null ? (query().maxPrice | number:'1.0-0') : '∞' }} FCFA
                <button matChipRemove aria-label="Retirer le filtre de prix"><mat-icon>cancel</mat-icon></button>
              </mat-chip>
              <mat-chip *ngIf="query().inStock" (removed)="updateQuery({ inStock: null })">
                En stock
                <button matChipRemove aria-label="Retirer le filtre en stock"><mat-icon>cancel</mat-icon></button>
              </mat-chip>
              <mat-chip *ngIf="query().minRating" (removed)="updateQuery({ minRating: null })">
                {{ query().minRating }}★ et plus
                <button matChipRemove aria-label="Retirer le filtre de note"><mat-icon>cancel</mat-icon></button>
              </mat-chip>
              <button mat-button type="button" color="primary" (click)="resetFilters()">Tout effacer</button>
            </mat-chip-set>

            <!-- Loading -->
            <app-loading-spinner *ngIf="loading()" message="Chargement des produits..."></app-loading-spinner>

            <!-- Error -->
            <app-error-state *ngIf="error() && !loading()" (retry)="reload()"
                             message="Impossible de charger le catalogue."></app-error-state>

            <!-- Empty State -->
            <app-empty-state
              *ngIf="!loading() && !error() && products().length === 0"
              icon="search_off"
              title="Aucun produit trouvé"
              description="Essayez de modifier vos filtres ou votre recherche."
              actionLabel="Effacer les filtres"
              actionIcon="filter_alt_off"
              [actionClick]="resetFiltersFn">
            </app-empty-state>

            <!-- Products Grid/List -->
            <div *ngIf="!loading() && !error() && products().length > 0"
                 [ngClass]="viewMode() === 'grid' ? 'products-grid' : 'products-list'">
              <app-product-card *ngFor="let product of products(); trackBy: trackById"
                                [product]="product" [viewMode]="viewMode()"></app-product-card>
            </div>

            <!-- Pagination -->
            <nav class="pager" *ngIf="!loading() && !error() && pages() > 1" aria-label="Pagination des produits">
              <button mat-stroked-button type="button" (click)="goToPage(query().page - 1)" [disabled]="query().page <= 1">
                <mat-icon>chevron_left</mat-icon> Précédent
              </button>
              <span class="pager-info" aria-live="polite">Page {{ query().page }} sur {{ pages() }}</span>
              <button mat-stroked-button type="button" (click)="goToPage(query().page + 1)" [disabled]="query().page >= pages()">
                Suivant <mat-icon iconPositionEnd>chevron_right</mat-icon>
              </button>
            </nav>

          </div>
        </div>

      </div>
    </div>

    <!-- Filtres (partagés entre la barre latérale et le panneau mobile) -->
    <ng-template #filtersTpl>
      <div class="sidebar-section categories-section">
        <h3 class="categories-header">
          <mat-icon aria-hidden="true">menu</mat-icon>
          <span>Catégories</span>
        </h3>
        <div class="categories-list">
          <a [routerLink]="['/products']" [queryParams]="categoryParams(null)" class="category-item"
             [class.active]="!query().category" (click)="mobileFiltersOpen.set(false)">
            <span>Toutes les catégories</span>
            <mat-icon aria-hidden="true">chevron_right</mat-icon>
          </a>
          <a *ngFor="let cat of categories()"
             [routerLink]="['/products']"
             [queryParams]="categoryParams(cat.slug)"
             class="category-item"
             [class.active]="query().category === cat.slug"
             [attr.aria-current]="query().category === cat.slug ? 'true' : null"
             (click)="mobileFiltersOpen.set(false)">
            <span>{{ cat.name }} <small class="cat-count">({{ cat.productCount }})</small></span>
            <mat-icon aria-hidden="true">chevron_right</mat-icon>
          </a>
        </div>
      </div>

      <div class="services-section filters-box">
        <mat-form-field appearance="outline" class="full-width">
          <mat-label>Région</mat-label>
          <mat-select [value]="query().regionId" (selectionChange)="updateQuery({ regionId: $event.value })">
            <mat-option [value]="null">Toutes les régions</mat-option>
            <mat-option *ngFor="let region of regions()" [value]="region.id">{{ region.name }}</mat-option>
          </mat-select>
        </mat-form-field>

        <fieldset class="price-filter">
          <legend>Prix (FCFA)</legend>
          <div class="price-inputs">
            <mat-form-field appearance="outline">
              <mat-label>Min</mat-label>
              <input matInput type="number" min="0" step="100" [formControl]="minPriceControl" (keyup.enter)="applyPrice()">
            </mat-form-field>
            <mat-form-field appearance="outline">
              <mat-label>Max</mat-label>
              <input matInput type="number" min="0" step="100" [formControl]="maxPriceControl" (keyup.enter)="applyPrice()">
            </mat-form-field>
          </div>
          <button mat-stroked-button color="primary" type="button" class="full-width" (click)="applyPrice()">Appliquer</button>
        </fieldset>

        <mat-form-field appearance="outline" class="full-width">
          <mat-label>Note minimale</mat-label>
          <mat-select [value]="query().minRating" (selectionChange)="updateQuery({ minRating: $event.value })">
            <mat-option [value]="null">Toutes les notes</mat-option>
            <mat-option *ngFor="let rating of ratingOptions" [value]="rating">{{ rating }}★ et plus</mat-option>
          </mat-select>
        </mat-form-field>

        <mat-checkbox [checked]="query().inStock" (change)="updateQuery({ inStock: $event.checked ? true : null })">
          En stock uniquement
        </mat-checkbox>

        <button mat-button type="button" color="primary" *ngIf="hasActiveFilters()" (click)="resetFilters()">
          <mat-icon>filter_alt_off</mat-icon> Réinitialiser les filtres
        </button>
      </div>
    </ng-template>
  `,
  styles: [`
    .products-page {
      background: #f5f5f5;
      min-height: 100vh;
    }

    /* Hero Banner */
    .hero-banner {
      background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
      padding: 3rem 1rem;
      margin-bottom: 2rem;
    }

    .hero-content {
      max-width: 1400px;
      margin: 0 auto;
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 3rem;
      align-items: center;
    }

    @media (max-width: 768px) {
      .hero-content {
        grid-template-columns: 1fr;
        text-align: center;
      }
    }

    .hero-text {
      color: white;
    }

    .promo-badge {
      display: inline-block;
      padding: 0.5rem 1rem;
      background: rgba(255, 255, 255, 0.2);
      border-radius: 20px;
      font-size: 0.9rem;
      margin-bottom: 1rem;
    }

    .hero-text h1 {
      font-size: 3rem;
      font-weight: 800;
      margin: 0 0 1rem 0;
      line-height: 1.2;
    }

    @media (max-width: 768px) {
      .hero-text h1 { font-size: 1.75rem; }
      .hero-text p { font-size: 0.95rem; margin-bottom: 1.25rem; }
      .promo-badge { font-size: 0.8rem; }
    }

    .hero-text .highlight {
      color: #4fc3f7;
    }

    .hero-text p {
      font-size: 1.1rem;
      margin: 0 0 2rem 0;
      opacity: 0.9;
    }

    .hero-btn {
      height: 56px !important;
      padding: 0 2rem !important;
      font-size: 1.1rem !important;
      font-weight: 600 !important;
    }

    .hero-image {
      display: flex;
      justify-content: center;
    }

    .hero-image img {
      max-width: 500px;
      width: 100%;
      height: auto;
      border-radius: 16px;
      box-shadow: 0 20px 60px rgba(0, 0, 0, 0.3);
    }

    /* Container */
    .container {
      max-width: 1400px;
      margin: 0 auto;
      padding: 0 1rem 3rem;
    }

    /* Promo Cards */
    .promo-cards {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(280px, 1fr));
      gap: 1.5rem;
      margin-bottom: 3rem;
    }

    .promo-card {
      background: white;
      border-radius: 16px;
      padding: 2rem;
      display: flex;
      justify-content: space-between;
      align-items: center;
      box-shadow: 0 2px 8px rgba(0, 0, 0, 0.1);
      transition: all 0.3s ease;
    }

    .promo-card:hover {
      transform: translateY(-4px);
      box-shadow: 0 8px 24px rgba(0, 0, 0, 0.15);
    }

    .promo-card.blue { background: #e3f2fd; }
    .promo-card.beige { background: #fff8e1; }
    .promo-card.pink { background: #fce4ec; }
    .promo-card.cream { background: #f5f5f5; }

    .promo-content h3 {
      font-size: 1rem;
      font-weight: 600;
      color: #666;
      margin: 0 0 0.5rem 0;
    }

    .promo-discount {
      font-size: 1.5rem;
      font-weight: 800;
      color: #1f2937;
      margin: 0 0 1rem 0;
    }

    .promo-link {
      display: inline-flex;
      align-items: center;
      gap: 0.5rem;
      color: #ef4444;
      text-decoration: none;
      font-weight: 600;
      font-size: 0.9rem;
    }

    .promo-link mat-icon {
      font-size: 18px;
      width: 18px;
      height: 18px;
    }

    .promo-image {
      width: 100px;
      height: 100px;
      flex-shrink: 0;
    }

    .promo-image img {
      width: 100%;
      height: 100%;
      object-fit: cover;
      border-radius: 8px;
    }

    /* Main Content */
    .main-content {
      display: grid;
      grid-template-columns: 280px 1fr;
      gap: 2rem;
    }

    @media (max-width: 1024px) {
      .main-content {
        grid-template-columns: 1fr;
      }

      .sidebar {
        display: none;
      }
    }

    /* Sidebar */
    .sidebar {
      display: flex;
      flex-direction: column;
      gap: 1.5rem;
    }

    .sidebar-section {
      background: white;
      border-radius: 12px;
      overflow: hidden;
      box-shadow: 0 1px 3px rgba(0, 0, 0, 0.1);
    }

    .categories-header {
      width: 100%;
      padding: 1rem 1.5rem;
      background: #10b981;
      color: white;
      border: none;
      display: flex;
      align-items: center;
      gap: 0.75rem;
      font-size: 1rem;
      font-weight: 600;
      cursor: pointer;
    }

    .categories-list {
      padding: 0.5rem 0;
    }

    .category-item {
      display: flex;
      justify-content: space-between;
      align-items: center;
      padding: 0.875rem 1.5rem;
      color: #374151;
      text-decoration: none;
      transition: all 0.3s ease;
      font-size: 0.95rem;
    }

    .category-item:hover {
      background: #f3f4f6;
      color: #10b981;
      padding-left: 2rem;
    }

    .category-item.active {
      background: #f0fdf4;
      color: #10b981;
      font-weight: 600;
    }

    .category-item.view-all {
      color: #3b82f6;
      font-weight: 600;
    }

    .category-item mat-icon {
      font-size: 18px;
      width: 18px;
      height: 18px;
    }

    /* Services */
    .services-section {
      background: white;
      border-radius: 12px;
      padding: 1.5rem;
      box-shadow: 0 1px 3px rgba(0, 0, 0, 0.1);
      display: flex;
      flex-direction: column;
      gap: 1.5rem;
    }

    .service-item {
      display: flex;
      gap: 1rem;
      align-items: flex-start;
    }

    .service-icon {
      width: 48px;
      height: 48px;
      border-radius: 8px;
      display: flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
    }

    .service-icon.blue {
      background: #dbeafe;
      color: #3b82f6;
    }

    .service-icon mat-icon {
      font-size: 24px;
      width: 24px;
      height: 24px;
    }

    .service-info h4 {
      font-size: 0.95rem;
      font-weight: 600;
      color: #1f2937;
      margin: 0 0 0.25rem 0;
    }

    .service-info p {
      font-size: 0.85rem;
      color: #6b7280;
      margin: 0;
    }

    /* Products Section */
    .products-section {
      background: white;
      border-radius: 12px;
      padding: 2rem;
      box-shadow: 0 1px 3px rgba(0, 0, 0, 0.1);
    }

    .section-header {
      display: flex;
      justify-content: space-between;
      align-items: center;
      margin-bottom: 2rem;
      flex-wrap: wrap;
      gap: 1rem;
    }

    .section-title h2 {
      font-size: 1.75rem;
      font-weight: 700;
      color: #1f2937;
      margin: 0 0 0.25rem 0;
    }

    .section-title p {
      color: #6b7280;
      margin: 0;
    }

    .section-actions {
      display: flex;
      gap: 1rem;
      align-items: center;
    }

    .sort-select {
      width: 180px;
    }

    .view-toggle {
      display: flex;
      border: 1px solid #e5e7eb;
      border-radius: 8px;
      overflow: hidden;
    }

    .view-toggle button {
      color: #6b7280;
    }

    .view-toggle button.active {
      color: #10b981;
      background: #f0fdf4;
    }

    /* Products Grid */
    .products-grid {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(240px, 1fr));
      gap: 1.5rem;
    }

    /* Products List */
    .products-list {
      display: flex;
      flex-direction: column;
      gap: 1.5rem;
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

    /* Load More */
    .load-more {
      text-align: center;
      margin-top: 3rem;
    }

    .load-more button {
      min-width: 200px;
    }

    .load-more p {
      font-size: 0.85rem;
      color: #9ca3af;
      margin-top: 1rem;
    }

    /* Mobile Filter Button */
    .mobile-filter-btn {
      display: none;
    }

    @media (max-width: 1024px) {
      .mobile-filter-btn { display: inline-flex; }
      .sort-select { width: 150px; }
      .products-section { padding: 1rem; }
      .promo-cards { grid-template-columns: repeat(2, 1fr); }
    }

    @media (max-width: 600px) {
      .promo-cards { grid-template-columns: 1fr; }
      .section-actions { flex-wrap: wrap; }
      .sort-select { width: 100%; }
    }

    /* Mobile Filter Overlay */
    .mobile-filter-overlay {
      position: fixed;
      inset: 0;
      background: rgba(0, 0, 0, 0.45);
      z-index: 1000;
    }

    .mobile-filter-panel {
      position: fixed;
      top: 0;
      right: -300px;
      width: 280px;
      height: 100vh;
      background: white;
      z-index: 1001;
      transition: right 0.3s ease;
      overflow-y: auto;
      box-shadow: -4px 0 20px rgba(0, 0, 0, 0.15);
    }

    .mobile-filter-panel.open {
      right: 0;
    }

    .mobile-filter-header {
      display: flex;
      justify-content: space-between;
      align-items: center;
      padding: 1rem 1.25rem;
      border-bottom: 1px solid #e5e7eb;
      background: #10b981;
      color: white;
    }

    .mobile-filter-header h3 {
      font-size: 1.1rem;
      font-weight: 700;
      margin: 0;
    }

    .mobile-filter-header button {
      color: white;
    }

    .mobile-filter-body { padding: 0.5rem 0; }

    .mf-item {
      display: flex;
      justify-content: space-between;
      align-items: center;
      padding: 0.875rem 1.5rem;
      color: #374151;
      text-decoration: none;
      cursor: pointer;
      transition: all 0.2s;
      font-size: 0.95rem;
      border-bottom: 1px solid #f3f4f6;
    }

    .mf-item:hover,
    .mf-item.active {
      background: #f0fdf4;
      color: #10b981;
      font-weight: 600;
    }

    .mf-item mat-icon {
      font-size: 18px;
      width: 18px;
      height: 18px;
      color: #9ca3af;
    }
    /* --- Câblage API : filtres, puces actives, pagination --- */
    .hero-content.single,
    .hero-banner .hero-content {
      grid-template-columns: 1fr;
    }

    h3.categories-header {
      margin: 0;
      cursor: default;
    }

    .cat-count {
      color: var(--text-muted);
      font-weight: 400;
    }

    .filters-box {
      gap: 0.75rem;
    }

    .full-width {
      width: 100%;
    }

    .price-filter {
      border: none;
      padding: 0;
      margin: 0;
    }

    .price-filter legend {
      font-weight: 600;
      font-size: 0.95rem;
      color: var(--text);
      margin-bottom: 0.5rem;
    }

    .price-inputs {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 0.5rem;
    }

    .search-field {
      width: 100%;
      margin-bottom: 0.5rem;
    }

    .active-filters {
      display: block;
      margin-bottom: 1.5rem;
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

    .mobile-filter-body .sidebar-section,
    .mobile-filter-body .services-section {
      box-shadow: none;
      border-radius: 0;
    }
  `]
})
export class ProductListComponent {
  private readonly productService = inject(ProductService);
  private readonly regionService = inject(RegionService);
  private readonly vendorService = inject(VendorService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly scroller = inject(ViewportScroller);
  private readonly destroyRef = inject(DestroyRef);

  readonly pageSize = environment.pagination.defaultPageSize;
  readonly sortOptions: { value: ProductSort; label: string }[] = [
    { value: 'popularity', label: 'Populaires' },
    { value: 'newest', label: 'Plus récents' },
    { value: 'price_asc', label: 'Prix croissant' },
    { value: 'price_desc', label: 'Prix décroissant' },
    { value: 'rating', label: 'Meilleures notes' },
    { value: 'name', label: 'Nom (A-Z)' }
  ];
  readonly ratingOptions = [4, 3, 2, 1];

  // --- État ------------------------------------------------------------------
  readonly query = signal<CatalogQuery>(parseQuery(this.route.snapshot.queryParamMap));
  readonly products = signal<Product[]>([]);
  readonly total = signal(0);
  readonly pages = signal(0);
  readonly loading = signal(true);
  readonly error = signal(false);
  readonly viewMode = signal<'grid' | 'list'>('grid');
  readonly mobileFiltersOpen = signal(false);
  private readonly reloadTick = signal(0);

  readonly categories = toSignal(
    this.productService.getCategories().pipe(
      map(categories => categories.filter(c => c.isActive)),
      catchError(() => of([] as Category[]))
    ),
    { initialValue: [] as Category[] }
  );

  readonly regions = toSignal(
    this.regionService.getRegions().pipe(
      map(regions => regions.filter(r => r.isActive)),
      catchError(() => of([] as Region[]))
    ),
    { initialValue: [] as Region[] }
  );

  readonly currentCategory = computed(() => {
    const slug = this.query().category;
    return slug ? this.categories().find(c => c.slug === slug) ?? null : null;
  });

  readonly currentRegion = computed(() => {
    const id = this.query().regionId;
    return id ? this.regions().find(r => r.id === id) ?? null : null;
  });

  /** Nom de la boutique quand le catalogue est filtré par vendeur. */
  readonly vendorName = signal<string | null>(null);

  readonly hasActiveFilters = computed(() => {
    const q = this.query();
    return !!(q.q || q.category || q.vendorId || q.regionId || q.minPrice !== null || q.maxPrice !== null || q.inStock || q.minRating);
  });

  readonly pageTitle = computed(() => {
    const q = this.query();
    if (q.q) return `Résultats pour « ${q.q} »`;
    if (this.vendorName()) return this.vendorName() as string;
    return this.currentCategory()?.name ?? 'Notre catalogue';
  });

  // --- Formulaires -------------------------------------------------------------
  readonly searchControl = new FormControl(this.query().q ?? '', { nonNullable: true });
  readonly minPriceControl = new FormControl<number | null>(this.query().minPrice);
  readonly maxPriceControl = new FormControl<number | null>(this.query().maxPrice);

  readonly resetFiltersFn = () => this.resetFilters();

  constructor() {
    const query$ = this.route.queryParamMap.pipe(map(parseQuery));

    // L'URL est la source de vérité : on resynchronise l'état et les champs.
    query$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(query => {
      this.query.set(query);
      this.mobileFiltersOpen.set(false);
      if ((this.searchControl.value.trim() || null) !== query.q) {
        this.searchControl.setValue(query.q ?? '', { emitEvent: false });
      }
      this.minPriceControl.setValue(query.minPrice, { emitEvent: false });
      this.maxPriceControl.setValue(query.maxPrice, { emitEvent: false });
    });

    // Chargement serveur : toute modification de l'URL (ou « Réessayer ») relance la requête.
    toObservable(computed(() => ({ query: this.query(), tick: this.reloadTick() })))
      .pipe(
        tap(() => {
          this.loading.set(true);
          this.error.set(false);
        }),
        switchMap(({ query }) =>
          this.productService.getProducts(this.toApiFilters(query)).pipe(
            catchError(() => {
              this.error.set(true);
              return of(null as Page<Product> | null);
            })
          )
        ),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe(page => {
        this.loading.set(false);
        if (!page) return;
        this.products.set(page.items);
        this.total.set(page.total);
        this.pages.set(page.pages);
      });

    // Nom de la boutique filtrée (lien « voir tous les produits » depuis une boutique).
    query$
      .pipe(
        map(query => query.vendorId),
        distinctUntilChanged(),
        switchMap(vendorId =>
          vendorId
            ? this.vendorService.getVendor(vendorId).pipe(
                map(vendor => vendor.shopName),
                catchError(() => of(null))
              )
            : of(null)
        ),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe(name => this.vendorName.set(name));

    this.searchControl.valueChanges
      .pipe(
        debounceTime(400),
        map(value => value.trim()),
        distinctUntilChanged(),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe(q => {
        if ((q || null) !== this.query().q) this.updateQuery({ q: q || null });
      });
  }

  /** Fusionne des paramètres dans l'URL (null = suppression) et revient en page 1. */
  updateQuery(changes: Params, resetPage = true): void {
    this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { ...changes, ...(resetPage ? { page: null } : {}), search: null },
      queryParamsHandling: 'merge'
    });
  }

  categoryParams(slug: string | null): Params {
    const { q, vendorId, regionId, minPrice, maxPrice, inStock, minRating, sort } = this.query();
    return {
      ...(q ? { q } : {}),
      ...(slug ? { category: slug } : {}),
      ...(vendorId ? { vendorId } : {}),
      ...(regionId ? { regionId } : {}),
      ...(minPrice !== null ? { minPrice } : {}),
      ...(maxPrice !== null ? { maxPrice } : {}),
      ...(inStock ? { inStock: true } : {}),
      ...(minRating ? { minRating } : {}),
      ...(sort ? { sort } : {})
    };
  }

  setSort(sort: ProductSort | ''): void {
    this.updateQuery({ sort: sort || null });
  }

  applyPrice(): void {
    const min = this.normalizePrice(this.minPriceControl.value);
    let max = this.normalizePrice(this.maxPriceControl.value);
    if (min !== null && max !== null && max < min) max = min;
    this.updateQuery({ minPrice: min, maxPrice: max });
  }

  goToPage(page: number): void {
    if (page < 1 || page > this.pages()) return;
    this.updateQuery({ page: page > 1 ? page : null }, false);
    this.scroller.scrollToPosition([0, 0]);
  }

  resetFilters(): void {
    this.mobileFiltersOpen.set(false);
    this.router.navigate([], { relativeTo: this.route, queryParams: {} });
  }

  reload(): void {
    this.reloadTick.update(n => n + 1);
  }

  trackById(_: number, product: Product): number {
    return product.id;
  }

  private normalizePrice(value: number | null): number | null {
    return value === null || value === undefined || Number.isNaN(Number(value)) || Number(value) < 0
      ? null
      : Math.floor(Number(value));
  }

  private toApiFilters(query: CatalogQuery): ProductFilters {
    const filters: ProductFilters = { page: query.page, size: this.pageSize };
    if (query.q) filters.q = query.q;
    if (query.category) filters.category = query.category;
    if (query.vendorId) filters.vendorId = query.vendorId;
    if (query.regionId) filters.regionId = query.regionId;
    if (query.minPrice !== null) filters.minPrice = query.minPrice;
    if (query.maxPrice !== null) filters.maxPrice = query.maxPrice;
    if (query.inStock) filters.inStock = true;
    if (query.minRating) filters.minRating = query.minRating;
    if (query.sort) filters.sort = query.sort;
    return filters;
  }
}
