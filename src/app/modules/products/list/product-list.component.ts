import { Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { CommonModule, ViewportScroller } from '@angular/common';
import { ActivatedRoute, ParamMap, Params, Router, RouterLink } from '@angular/router';
import { takeUntilDestroyed, toObservable, toSignal } from '@angular/core/rxjs-interop';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatSelectModule } from '@angular/material/select';
import { MatInputModule } from '@angular/material/input';
import { MatFormFieldModule } from '@angular/material/form-field';
import { A11yModule } from '@angular/cdk/a11y';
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
    A11yModule,
    MatCheckboxModule,
    MatButtonModule,
    MatIconModule,
    MatSelectModule,
    MatInputModule,
    MatFormFieldModule,
    ProductCardComponent,
    EmptyStateComponent,
    ErrorStateComponent
  ],
  template: `
    <div class="head">
      <div class="container">
        <header class="head-top animate-in">
          <div class="head-text">
            <span class="eyebrow">Catalogue local</span>
            <h1>{{ pageTitle() }}</h1>
            <p class="page-subtitle">{{ currentCategory()?.description || 'Des récoltes et créations achetées directement auprès des producteurs, coopératives et artisans.' }}</p>
          </div>
          <ul class="head-trust" aria-label="Nos garanties">
            <li class="badge badge-primary"><mat-icon aria-hidden="true">verified</mat-icon>Boutiques contrôlées</li>
            <li class="badge"><mat-icon aria-hidden="true">local_shipping</mat-icon>Livraison suivie</li>
          </ul>
        </header>

        <form class="finder" role="search" (submit)="onSearch($event)">
          <div class="field">
            <label for="catalog-search" class="sr-only">Rechercher un produit</label>
            <mat-icon aria-hidden="true">search</mat-icon>
            <input id="catalog-search" type="search" [formControl]="searchControl" autocomplete="off" enterkeyhint="search"
                   placeholder="Riz parfumé, karité, fonio…">
          </div>
          <div class="field">
            <label for="catalog-region" class="sr-only">Région</label>
            <mat-icon aria-hidden="true">place</mat-icon>
            <select id="catalog-region" (change)="setRegion($event)">
              <option value="" [selected]="!query().regionId">Tout le Burkina Faso</option>
              <option *ngFor="let r of regions()" [value]="r.id" [selected]="r.id === query().regionId">{{ r.capital }} ({{ r.name }})</option>
            </select>
            <mat-icon class="field-arrow" aria-hidden="true">expand_more</mat-icon>
          </div>
          <button type="submit" class="btn btn-accent finder-btn"><mat-icon aria-hidden="true">search</mat-icon>Rechercher</button>
        </form>

        <nav class="cats" aria-label="Catégories">
          <a [routerLink]="['/products']" [queryParams]="categoryParams(null)" class="chip"
             [class.is-active]="!query().category" [attr.aria-current]="!query().category ? 'true' : null">Tout voir</a>
          <a *ngFor="let cat of categories()" [routerLink]="['/products']" [queryParams]="categoryParams(cat.slug)" class="chip"
             [class.is-active]="query().category === cat.slug"
             [attr.aria-current]="query().category === cat.slug ? 'true' : null">{{ cat.name }}</a>
        </nav>
      </div>
    </div>

    <div class="container page-content">
      <div class="catalog">
        <aside class="sidebar card" aria-labelledby="filters-title">
          <h2 id="filters-title" class="filters-title"><mat-icon aria-hidden="true">tune</mat-icon>Filtres</h2>
          <ng-container *ngTemplateOutlet="filtersTpl"></ng-container>
        </aside>

        <section class="results" aria-labelledby="results-title">
          <h2 id="results-title" class="sr-only">Résultats</h2>
          <div class="results-bar card">
            <p class="results-count" aria-live="polite" aria-atomic="true">
              <ng-container *ngIf="loading()">Recherche en cours…</ng-container>
              <ng-container *ngIf="!loading() && !error()">
                <strong>{{ total() | number:'1.0-0' }}</strong> produit{{ total() > 1 ? 's' : '' }}
                trouvé{{ total() > 1 ? 's' : '' }}
              </ng-container>
            </p>
            <button type="button" class="btn btn-outline btn-sm filters-btn" (click)="mobileFiltersOpen.set(true)"
                    aria-haspopup="dialog" [attr.aria-expanded]="mobileFiltersOpen()">
              <mat-icon aria-hidden="true">tune</mat-icon>
              Filtres<span *ngIf="activeFilterCount()" class="count-dot">{{ activeFilterCount() }}</span>
            </button>
            <div class="sort">
              <label for="catalog-sort">Trier par</label>
              <div class="field">
                <select id="catalog-sort" aria-label="Trier par" (change)="setSort($event)">
                  <option value="" [selected]="!query().sort">Pertinence</option>
                  <option *ngFor="let option of sortOptions" [value]="option.value" [selected]="option.value === query().sort">{{ option.label }}</option>
                </select>
                <mat-icon class="field-arrow" aria-hidden="true">expand_more</mat-icon>
              </div>
            </div>
            <div class="view-toggle" role="group" aria-label="Mode d'affichage">
              <button type="button" (click)="viewMode.set('grid')" aria-label="Affichage en grille" [attr.aria-pressed]="viewMode() === 'grid'">
                <mat-icon aria-hidden="true">grid_view</mat-icon>
              </button>
              <button type="button" (click)="viewMode.set('list')" aria-label="Affichage en liste" [attr.aria-pressed]="viewMode() === 'list'">
                <mat-icon aria-hidden="true">view_list</mat-icon>
              </button>
            </div>
          </div>

          <ul class="active-filters" *ngIf="hasActiveFilters()" aria-label="Filtres actifs">
            <li *ngIf="query().q">
              <button type="button" class="chip" (click)="updateQuery({ q: null })" aria-label="Retirer la recherche">
                « {{ query().q }} » <mat-icon aria-hidden="true">close</mat-icon></button>
            </li>
            <li *ngIf="currentCategory() as category">
              <button type="button" class="chip" (click)="updateQuery({ category: null })" [attr.aria-label]="'Retirer le filtre ' + category.name">
                {{ category.name }} <mat-icon aria-hidden="true">close</mat-icon></button>
            </li>
            <li *ngIf="query().vendorId">
              <button type="button" class="chip" (click)="updateQuery({ vendorId: null })" aria-label="Retirer le filtre boutique">
                {{ vendorName() || 'Boutique #' + query().vendorId }} <mat-icon aria-hidden="true">close</mat-icon></button>
            </li>
            <li *ngIf="currentRegion() as region">
              <button type="button" class="chip" (click)="updateQuery({ regionId: null })" [attr.aria-label]="'Retirer le filtre ' + region.name">
                {{ region.name }} <mat-icon aria-hidden="true">close</mat-icon></button>
            </li>
            <li *ngIf="query().minPrice !== null || query().maxPrice !== null">
              <button type="button" class="chip" (click)="updateQuery({ minPrice: null, maxPrice: null })" aria-label="Retirer le filtre de prix">
                {{ query().minPrice ?? 0 | number:'1.0-0' }} – {{ query().maxPrice !== null ? (query().maxPrice | number:'1.0-0') : '∞' }} FCFA
                <mat-icon aria-hidden="true">close</mat-icon></button>
            </li>
            <li *ngIf="query().inStock">
              <button type="button" class="chip" (click)="updateQuery({ inStock: null })" aria-label="Retirer le filtre en stock">
                En stock <mat-icon aria-hidden="true">close</mat-icon></button>
            </li>
            <li *ngIf="query().minRating">
              <button type="button" class="chip" (click)="updateQuery({ minRating: null })" aria-label="Retirer le filtre de note">
                {{ query().minRating }}★ et plus <mat-icon aria-hidden="true">close</mat-icon></button>
            </li>
            <li><button type="button" class="btn btn-ghost btn-sm" (click)="resetFilters()">Tout effacer</button></li>
          </ul>

          <!-- Chargement : squelettes -->
          <div *ngIf="loading()" class="grid" aria-hidden="true">
            <div *ngFor="let s of skeletons" class="sk-card">
              <div class="skeleton sk-img"></div>
              <div class="skeleton sk-line"></div>
              <div class="skeleton sk-line short"></div>
              <div class="skeleton sk-btn"></div>
            </div>
          </div>

          <app-error-state *ngIf="error() && !loading()" (retry)="reload()"
                           message="Impossible de charger le catalogue."></app-error-state>

          <app-empty-state
            *ngIf="!loading() && !error() && products().length === 0"
            icon="search_off"
            title="Aucun produit trouvé"
            description="Essayez de modifier vos filtres ou votre recherche."
            actionLabel="Effacer les filtres"
            actionIcon="filter_alt_off"
            [actionClick]="resetFiltersFn">
          </app-empty-state>

          <div *ngIf="!loading() && !error() && products().length > 0"
               class="stagger" [class.grid]="viewMode() === 'grid'" [class.list]="viewMode() === 'list'">
            <app-product-card *ngFor="let product of products(); trackBy: trackById"
                              [product]="product" [viewMode]="viewMode()"></app-product-card>
          </div>

          <nav class="pager" *ngIf="!loading() && !error() && pages() > 1" aria-label="Pagination des produits">
            <button type="button" class="btn btn-outline btn-icon" (click)="goToPage(query().page - 1)"
                    [disabled]="query().page <= 1" aria-label="Page précédente">
              <mat-icon aria-hidden="true">chevron_left</mat-icon>
            </button>
            <ng-container *ngFor="let p of pageItems()">
              <span *ngIf="p === 0" class="pager-gap" aria-hidden="true">…</span>
              <button *ngIf="p !== 0" type="button" class="pager-num" (click)="goToPage(p)"
                      [attr.aria-current]="p === query().page ? 'page' : null" [attr.aria-label]="'Page ' + p">{{ p }}</button>
            </ng-container>
            <button type="button" class="btn btn-outline btn-icon" (click)="goToPage(query().page + 1)"
                    [disabled]="query().page >= pages()" aria-label="Page suivante">
              <mat-icon aria-hidden="true">chevron_right</mat-icon>
            </button>
            <span class="sr-only">Page {{ query().page }} sur {{ pages() }}</span>
          </nav>
        </section>
      </div>
    </div>

    <!-- Panneau de filtres (mobile / tablette) -->
    <ng-container *ngIf="mobileFiltersOpen()">
      <div class="sheet-backdrop" (click)="mobileFiltersOpen.set(false)" aria-hidden="true"></div>
      <div class="sheet" role="dialog" aria-modal="true" aria-labelledby="sheet-title"
           cdkTrapFocus [cdkTrapFocusAutoCapture]="true" (keydown.escape)="mobileFiltersOpen.set(false)">
        <div class="sheet-head">
          <h2 id="sheet-title">Filtres</h2>
          <button type="button" class="btn btn-ghost btn-icon" (click)="mobileFiltersOpen.set(false)" aria-label="Fermer les filtres">
            <mat-icon aria-hidden="true">close</mat-icon>
          </button>
        </div>
        <div class="sheet-body">
          <ng-container *ngTemplateOutlet="filtersTpl"></ng-container>
        </div>
        <div class="sheet-foot">
          <button type="button" class="btn btn-primary btn-block" (click)="mobileFiltersOpen.set(false)">
            Voir {{ total() | number:'1.0-0' }} produit{{ total() > 1 ? 's' : '' }}
          </button>
        </div>
      </div>
    </ng-container>

    <!-- Filtres (partagés entre la barre latérale et le panneau mobile) -->
    <ng-template #filtersTpl>
      <fieldset class="filter-group price-filter">
        <legend class="filter-label">Prix (FCFA)</legend>
        <div class="price-inputs">
          <mat-form-field appearance="outline" subscriptSizing="dynamic">
            <mat-label>Min</mat-label>
            <input matInput type="number" inputmode="numeric" min="0" step="100" [formControl]="minPriceControl" (keyup.enter)="applyPrice()">
          </mat-form-field>
          <mat-form-field appearance="outline" subscriptSizing="dynamic">
            <mat-label>Max</mat-label>
            <input matInput type="number" inputmode="numeric" min="0" step="100" [formControl]="maxPriceControl" (keyup.enter)="applyPrice()">
          </mat-form-field>
        </div>
        <button type="button" class="btn btn-secondary btn-block" (click)="applyPrice()">Appliquer le prix</button>
      </fieldset>

      <div class="filter-group">
        <mat-form-field appearance="outline" subscriptSizing="dynamic">
          <mat-label>Note minimale</mat-label>
          <mat-select [value]="query().minRating" (selectionChange)="updateQuery({ minRating: $event.value })">
            <mat-option [value]="null">Toutes les notes</mat-option>
            <mat-option *ngFor="let rating of ratingOptions" [value]="rating">{{ rating }}★ et plus</mat-option>
          </mat-select>
        </mat-form-field>
        <mat-checkbox [checked]="query().inStock" (change)="updateQuery({ inStock: $event.checked ? true : null })">
          En stock uniquement
        </mat-checkbox>
      </div>

      <button type="button" class="btn btn-ghost btn-block" *ngIf="hasActiveFilters()" (click)="resetFilters()">
        <mat-icon aria-hidden="true">filter_alt_off</mat-icon> Réinitialiser les filtres
      </button>
    </ng-template>
  `,
  styles: [`
    :host { display: block; }

    /* --- Bandeau : titre, recherche, catégories --- */
    .head { padding-block: var(--space-6) var(--space-5); background: var(--surface); border-bottom: 1px solid var(--border); }
    .head-top { display: flex; align-items: flex-end; justify-content: space-between; gap: var(--space-6); margin-bottom: var(--space-5); }
    .head h1 { margin-top: var(--space-1); }
    .head-trust { display: none; gap: var(--space-2); flex: none; list-style: none; margin: 0; padding: 0; }
    .head-trust .badge { padding: var(--space-1) var(--space-3); }
    .head-trust .mat-icon { font-size: 16px; width: 16px; height: 16px; }

    .finder { display: grid; gap: var(--space-2); }
    .finder-btn { display: none; }
    .field {
      display: flex; align-items: center; gap: var(--space-2); min-width: 0; padding-inline: var(--space-3);
      border: 1px solid var(--border-strong); border-radius: var(--radius-md); background: var(--surface);
    }
    .field:focus-within { border-color: var(--primary); box-shadow: var(--focus-ring); }
    .field .mat-icon { flex: none; color: var(--primary); pointer-events: none; }
    .field input, .field select {
      flex: 1; min-width: 0; width: 100%; height: var(--tap-target); border: 0; outline: none;
      background: transparent; color: var(--text); font: inherit; font-size: var(--text-base); appearance: none;
    }
    .field select { cursor: pointer; margin-right: -32px; padding-right: 32px; text-overflow: ellipsis; }

    .cats { display: flex; gap: var(--space-2); margin: var(--space-4) calc(-1 * var(--gutter)) 0; padding: 2px var(--gutter); overflow-x: auto; scrollbar-width: none; }
    .cats .chip { flex: none; min-height: var(--tap-target); }
    .cats .chip.is-active:hover { color: var(--on-primary); }

    .page-content { padding-top: var(--space-6); }
    .filters-btn { flex: none; }
    .count-dot {
      display: inline-grid; place-items: center; min-width: 20px; height: 20px; padding: 0 6px;
      border-radius: var(--radius-full); background: var(--primary); color: var(--on-primary); font-size: var(--text-xs);
    }
    .view-toggle { display: none; border: 1px solid var(--border-strong); border-radius: var(--radius-md); overflow: hidden; background: var(--surface); }
    .view-toggle button {
      display: grid; place-items: center; width: var(--tap-target); height: var(--tap-target);
      border: 0; background: none; color: var(--text-muted); cursor: pointer;
    }
    .view-toggle button[aria-pressed='true'] { background: var(--primary-tint); color: var(--primary); }

    .catalog { display: grid; gap: var(--space-6); align-items: start; }
    .sidebar { display: none; }
    .filters-title { display: flex; align-items: center; gap: var(--space-2); margin-bottom: var(--space-4); padding-bottom: var(--space-3); border-bottom: 1px solid var(--border); font-size: var(--text-lg); }
    .filters-title .mat-icon { color: var(--primary); }

    .results-bar { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-3); margin-bottom: var(--space-4); padding: var(--space-3) var(--space-4); }
    .results-count { flex: 1 1 100%; margin: 0; color: var(--text-secondary); font-size: var(--text-sm); }
    .results-count strong { color: var(--text); }
    .sort { display: flex; flex: 1; align-items: center; gap: var(--space-2); min-width: 0; }
    .sort label { display: none; flex: none; color: var(--text-secondary); font-size: var(--text-sm); }
    .sort .field { flex: 1; }

    .active-filters { display: flex; flex-wrap: wrap; gap: var(--space-2); list-style: none; padding: 0; margin: 0 0 var(--space-4); }
    .active-filters .chip { background: var(--primary-tint); border-color: var(--primary-border); color: var(--primary-strong); }
    .active-filters mat-icon { font-size: 16px; width: 16px; height: 16px; }

    .grid { display: grid; gap: var(--space-3); grid-template-columns: repeat(auto-fill, minmax(148px, 1fr)); }
    .list { display: flex; flex-direction: column; gap: var(--space-3); }

    .sk-card { display: flex; flex-direction: column; gap: var(--space-2); padding-bottom: var(--space-3); border: 1px solid var(--border); border-radius: var(--radius-lg); background: var(--surface); overflow: hidden; }
    .sk-card .skeleton { margin-inline: var(--space-3); }
    .sk-card .sk-img { margin: 0; aspect-ratio: 4 / 3; border-radius: 0; }
    .sk-line { height: 14px; }
    .sk-line.short { width: 50%; }
    .sk-btn { height: 40px; border-radius: var(--radius-md); }

    .pager { display: flex; flex-wrap: wrap; justify-content: center; align-items: center; gap: var(--space-1); margin-top: var(--space-10); }
    .pager-num {
      min-width: var(--tap-target); height: var(--tap-target); padding: 0 var(--space-2);
      border: 1px solid transparent; border-radius: var(--radius-md); background: none;
      color: var(--text-secondary); font-weight: 600; cursor: pointer;
    }
    .pager-num:hover { background: var(--surface-muted); color: var(--text); }
    .pager-num[aria-current='page'] { background: var(--primary); color: var(--on-primary); }
    .pager-gap { padding: 0 var(--space-1); color: var(--text-muted); }

    /* Filtres */
    .filter-group { display: flex; flex-direction: column; gap: var(--space-3); margin: 0 0 var(--space-5); padding: 0; border: 0; }
    .filter-label { margin: 0 0 var(--space-1); padding: 0; font-family: var(--font-body); font-size: var(--text-sm); font-weight: 600; color: var(--text); }
    .price-inputs { display: grid; grid-template-columns: 1fr 1fr; gap: var(--space-2); }

    /* Panneau mobile (bottom sheet) */
    .sheet-backdrop { position: fixed; inset: 0; z-index: var(--z-overlay); background: rgb(0 0 0 / 0.45); animation: lm-fade-in var(--dur) var(--ease); }
    .sheet {
      position: fixed; z-index: var(--z-modal); left: 0; right: 0; bottom: 0;
      display: flex; flex-direction: column; max-height: 88dvh;
      background: var(--surface); border-radius: var(--radius-xl) var(--radius-xl) 0 0; box-shadow: var(--shadow-xl);
      animation: sheet-in var(--dur-slow) var(--ease-out);
    }
    @keyframes sheet-in { from { transform: translateY(100%); } }
    .sheet-head { display: flex; justify-content: space-between; align-items: center; padding: var(--space-3) var(--space-4) var(--space-3) var(--space-5); border-bottom: 1px solid var(--border); }
    .sheet-head h2 { margin: 0; font-size: var(--text-lg); }
    .sheet-body { flex: 1; overflow-y: auto; overscroll-behavior: contain; padding: var(--space-5); }
    .sheet-foot { padding: var(--space-3) var(--space-5) calc(var(--space-3) + env(safe-area-inset-bottom)); border-top: 1px solid var(--border); }

    @media (min-width: 640px) {
      .grid { gap: var(--space-5); grid-template-columns: repeat(auto-fill, minmax(220px, 1fr)); }
      .results-count { flex: 1; }
      .sort { flex: none; }
      .sort label { display: block; }
      .sort .field { width: 180px; }
      .view-toggle { display: flex; }
      .finder { grid-template-columns: minmax(0, 1fr) 260px auto; padding: var(--space-2); border: 1px solid var(--border); border-radius: var(--radius-lg); background: var(--bg); }
      .finder-btn { display: inline-flex; }
      .finder .field { border-color: var(--border); }
      .sheet { left: auto; top: 0; width: 380px; max-height: none; border-radius: var(--radius-xl) 0 0 var(--radius-xl); animation-name: drawer-in; }
      @keyframes drawer-in { from { transform: translateX(100%); } }
    }
    @media (min-width: 1024px) {
      .head { padding-block: var(--space-8) var(--space-6); }
      .head-trust { display: flex; }
      .cats { flex-wrap: wrap; margin-inline: 0; padding-inline: 0; }
      .catalog { grid-template-columns: 260px minmax(0, 1fr); }
      .sidebar { display: block; position: sticky; top: calc(var(--header-height) + var(--space-4)); max-height: calc(100dvh - var(--header-height) - var(--space-8)); overflow-y: auto; }
      .filters-btn, .sheet, .sheet-backdrop { display: none; }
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
    return this.currentCategory()?.name ?? 'Tous nos produits du terroir';
  });

  // --- Formulaires -------------------------------------------------------------
  readonly searchControl = new FormControl(this.query().q ?? '', { nonNullable: true });
  readonly minPriceControl = new FormControl<number | null>(this.query().minPrice);
  readonly maxPriceControl = new FormControl<number | null>(this.query().maxPrice);

  readonly resetFiltersFn = () => this.resetFilters();

  /** Emplacements de squelettes affichés pendant le chargement. */
  readonly skeletons = Array.from({ length: 8 }, (_, i) => i);

  /** Nombre de filtres actifs dans le panneau (pastille du bouton « Filtres » sur mobile). */
  readonly activeFilterCount = computed(() => {
    const q = this.query();
    return [q.minPrice !== null || q.maxPrice !== null, q.inStock, q.minRating]
      .filter(Boolean).length;
  });

  /** Numéros de page à afficher (0 = ellipse). */
  readonly pageItems = computed(() => {
    const total = this.pages();
    const current = this.query().page;
    const items: number[] = [];
    for (let p = 1; p <= total; p++) {
      if (p === 1 || p === total || Math.abs(p - current) <= 1) items.push(p);
      else if (items[items.length - 1] !== 0) items.push(0);
    }
    return items;
  });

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

  /** Validation du formulaire : applique la recherche sans attendre la temporisation. */
  onSearch(event: Event): void {
    event.preventDefault();
    this.updateQuery({ q: this.searchControl.value.trim() || null });
  }

  setRegion(event: Event): void {
    this.updateQuery({ regionId: (event.target as HTMLSelectElement).value || null });
  }

  setSort(event: Event): void {
    this.updateQuery({ sort: (event.target as HTMLSelectElement).value || null });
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
