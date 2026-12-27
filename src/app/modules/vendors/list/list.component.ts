import { Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { takeUntilDestroyed, toObservable, toSignal } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatSelectModule } from '@angular/material/select';
import { MatInputModule } from '@angular/material/input';
import { catchError, debounceTime, distinctUntilChanged, map, of, switchMap, tap } from 'rxjs';

import { VendorService } from '@core/services/vendor.service';
import { RegionService } from '@core/services/region.service';
import { ProductService } from '@core/services/product.service';
import { Vendor, VendorFilters } from '@shared/models/product.model';
import { Region } from '@shared/models/region.model';
import { Category } from '@shared/models/category.model';
import { Page } from '@shared/models/common.model';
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
        MatInputModule,
        MatSelectModule,
        EmptyStateComponent,
        ErrorStateComponent,
        RatingStarsComponent
    ],
    template: `
    <div class="container page-content">
      <header class="page-header animate-in">
        <div>
          <span class="eyebrow">Annuaire</span>
          <h1>Nos boutiques</h1>
          <p class="page-subtitle">Producteurs, coopératives et artisans du Burkina Faso.</p>
        </div>
      </header>

      <div class="filters" role="search" aria-label="Filtrer les boutiques">
        <mat-form-field appearance="outline" class="f-search" subscriptSizing="dynamic">
          <mat-label>Rechercher une boutique</mat-label>
          <mat-icon matPrefix aria-hidden="true">search</mat-icon>
          <input matInput type="search" [formControl]="searchControl" placeholder="Nom, produit…" enterkeyhint="search">
        </mat-form-field>
        <mat-form-field appearance="outline" subscriptSizing="dynamic">
          <mat-label>Région</mat-label>
          <mat-select [value]="query().regionId" (selectionChange)="patch({ regionId: $event.value })">
            <mat-option [value]="null">Toutes les régions</mat-option>
            <mat-option *ngFor="let region of regions()" [value]="region.id">{{ region.name }} ({{ region.capital }})</mat-option>
          </mat-select>
        </mat-form-field>
        <mat-form-field appearance="outline" subscriptSizing="dynamic">
          <mat-label>Catégorie</mat-label>
          <mat-select [value]="query().category" (selectionChange)="patch({ category: $event.value })">
            <mat-option [value]="null">Toutes</mat-option>
            <mat-option *ngFor="let category of categories()" [value]="category.name">{{ category.name }}</mat-option>
          </mat-select>
        </mat-form-field>
        <mat-form-field appearance="outline" class="f-search" subscriptSizing="dynamic">
          <mat-label>Trier par</mat-label>
          <mat-select [value]="query().sort" (selectionChange)="patch({ sort: $event.value })">
            <mat-option value="rating">Meilleures notes</mat-option>
            <mat-option value="products">Nombre de produits</mat-option>
            <mat-option value="name">Nom (A-Z)</mat-option>
            <mat-option value="date">Plus récentes</mat-option>
          </mat-select>
        </mat-form-field>
      </div>

      <div class="results-bar">
        <p class="results-count" aria-live="polite" aria-atomic="true">
          <ng-container *ngIf="loading()">Recherche en cours…</ng-container>
          <ng-container *ngIf="!loading() && !error()"><strong>{{ total() }}</strong> boutique{{ total() > 1 ? 's' : '' }} trouvée{{ total() > 1 ? 's' : '' }}</ng-container>
        </p>
        <button type="button" class="btn btn-ghost btn-sm" (click)="resetFilters()" *ngIf="hasFilters()">
          <mat-icon aria-hidden="true">filter_alt_off</mat-icon> Réinitialiser
        </button>
      </div>

      <div *ngIf="loading()" class="grid" aria-hidden="true">
        <div *ngFor="let s of skeletons" class="card vc sk">
          <div class="skeleton vc-banner"></div>
          <div class="vc-body"><div class="skeleton sk-l"></div><div class="skeleton sk-l short"></div></div>
        </div>
      </div>

      <app-error-state *ngIf="error() && !loading()" message="Impossible de charger l'annuaire des boutiques." (retry)="reload()"></app-error-state>

      <ng-container *ngIf="!loading() && !error()">
        <ul class="grid stagger" *ngIf="vendors().length">
          <li *ngFor="let vendor of vendors(); trackBy: trackById">
            <article class="card vc card-interactive">
              <div class="vc-banner">
                <img *ngIf="vendor.banner" [src]="vendor.banner" alt="" loading="lazy" (error)="onImageError($event)">
              </div>
              <div class="vc-logo">
                <img *ngIf="vendor.logo; else initialTpl" [src]="vendor.logo" alt="" (error)="onImageError($event)">
                <ng-template #initialTpl><span aria-hidden="true">{{ vendor.shopName.charAt(0) }}</span></ng-template>
              </div>
              <div class="vc-body">
                <h2 class="vc-name">
                  <a [routerLink]="['/vendors', vendor.id]">{{ vendor.shopName }}</a>
                  <mat-icon *ngIf="vendor.verified" class="verified" aria-label="Boutique vérifiée">verified</mat-icon>
                </h2>
                <p class="vc-cat" *ngIf="vendor.category">{{ vendor.category }}</p>
                <div class="vc-rating">
                  <app-rating-stars [rating]="vendor.rating" [showCount]="false" [size]="16"></app-rating-stars>
                  <span>{{ vendor.rating | number:'1.1-1' }} ({{ vendor.reviewCount }} avis)</span>
                </div>
                <p class="vc-desc" *ngIf="vendor.description">{{ vendor.description }}</p>
                <ul class="vc-meta">
                  <li><mat-icon aria-hidden="true">place</mat-icon>{{ vendor.location.city }}<ng-container *ngIf="vendor.location.region">, {{ vendor.location.region }}</ng-container></li>
                  <li><mat-icon aria-hidden="true">inventory_2</mat-icon>{{ vendor.productCount }} produit{{ vendor.productCount > 1 ? 's' : '' }}</li>
                </ul>
              </div>
            </article>
          </li>
        </ul>

        <app-empty-state
          *ngIf="vendors().length === 0"
          icon="store_mall_directory"
          title="Aucune boutique trouvée"
          description="Essayez de modifier vos critères de recherche."
          actionLabel="Réinitialiser les filtres"
          [actionClick]="resetFiltersFn">
        </app-empty-state>

        <nav class="pager" *ngIf="pages() > 1" aria-label="Pagination des boutiques">
          <button type="button" class="btn btn-outline" (click)="goToPage(query().page - 1)" [disabled]="query().page <= 1">
            <mat-icon aria-hidden="true">chevron_left</mat-icon> Précédent
          </button>
          <span aria-live="polite">Page {{ query().page }} sur {{ pages() }}</span>
          <button type="button" class="btn btn-outline" (click)="goToPage(query().page + 1)" [disabled]="query().page >= pages()">
            Suivant <mat-icon aria-hidden="true">chevron_right</mat-icon>
          </button>
        </nav>
      </ng-container>
    </div>
    `,
    styles: [`
    .filters { display: grid; gap: var(--space-3); grid-template-columns: 1fr 1fr; margin-bottom: var(--space-4); }
    .f-search { grid-column: 1 / -1; }
    .results-bar { display: flex; align-items: center; justify-content: space-between; gap: var(--space-3); min-height: var(--tap-target); margin-bottom: var(--space-3); }
    .results-count { margin: 0; color: var(--text-secondary); font-size: var(--text-sm); }
    .results-count strong { color: var(--text); }

    .grid { display: grid; gap: var(--space-4); grid-template-columns: repeat(auto-fill, minmax(260px, 1fr)); list-style: none; margin: 0; padding: 0; }
    .grid > li { display: flex; }
    .vc { position: relative; display: flex; flex-direction: column; width: 100%; padding: 0; overflow: hidden; }
    .vc-banner { aspect-ratio: 3 / 1; background: linear-gradient(135deg, var(--primary-strong), var(--primary)); }
    .vc-banner img { display: block; width: 100%; height: 100%; object-fit: cover; }
    .vc-logo {
      display: grid; place-items: center; width: 72px; height: 72px; margin: -36px 0 0 var(--space-4);
      border: 3px solid var(--surface); border-radius: var(--radius-full); overflow: hidden;
      background: var(--primary-soft); color: var(--primary-strong); box-shadow: var(--shadow-sm);
      font-family: var(--font-heading); font-size: var(--text-2xl); font-weight: 700; position: relative;
    }
    .vc-logo img { width: 100%; height: 100%; object-fit: cover; }
    .vc-body { display: flex; flex-direction: column; gap: var(--space-2); padding: var(--space-3) var(--space-4) var(--space-4); flex: 1; }
    .vc-name { display: flex; align-items: center; gap: var(--space-1); margin: 0; font-size: var(--text-lg); }
    .vc-name a { color: var(--text); }
    .vc-name a::after { content: ''; position: absolute; inset: 0; }
    .vc-name a:hover { color: var(--primary); }
    .verified { color: var(--primary); font-size: 20px; width: 20px; height: 20px; flex: none; }
    .vc-cat { margin: 0; font-size: var(--text-sm); color: var(--accent); font-weight: 600; }
    .vc-rating { display: flex; align-items: center; gap: var(--space-2); font-size: var(--text-sm); color: var(--text-secondary); }
    .vc-desc { margin: 0; font-size: var(--text-sm); color: var(--text-secondary);
      display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
    .vc-meta { display: flex; flex-wrap: wrap; gap: var(--space-1) var(--space-4); list-style: none; margin: auto 0 0; padding: var(--space-3) 0 0;
      border-top: 1px solid var(--border); font-size: var(--text-sm); color: var(--text-muted); }
    .vc-meta li { display: inline-flex; align-items: center; gap: var(--space-1); }
    .vc-meta mat-icon { font-size: 18px; width: 18px; height: 18px; }
    .sk .vc-banner { background: none; }
    .sk-l { height: 14px; } .sk-l.short { width: 60%; }

    .pager { display: flex; flex-wrap: wrap; align-items: center; justify-content: center; gap: var(--space-3); margin-top: var(--space-10); color: var(--text-secondary); font-size: var(--text-sm); }

    @media (min-width: 768px) {
      .filters { grid-template-columns: 2fr 1fr 1fr 1fr; }
      .f-search { grid-column: auto; }
    }
    @media (min-width: 1024px) {
      .grid { gap: var(--space-6); grid-template-columns: repeat(auto-fill, minmax(280px, 1fr)); }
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
    /** Emplacements de squelettes affichés pendant le chargement. */
    readonly skeletons = [1, 2, 3, 4, 5, 6];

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
