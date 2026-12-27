import { Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { takeUntilDestroyed, toObservable, toSignal } from '@angular/core/rxjs-interop';
import { MatIconModule } from '@angular/material/icon';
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
        MatIconModule,
        EmptyStateComponent,
        ErrorStateComponent
    ],
    template: `
    <div class="page-band">
      <div class="container">
        <header class="animate-in">
          <span class="eyebrow">Producteurs &amp; coopératives</span>
          <h1>Nos boutiques</h1>
          <p class="page-subtitle">Producteurs, coopératives et artisans du Burkina Faso, contrôlés avant leur mise en ligne.</p>
        </header>

        <div class="filters" role="search" aria-label="Filtrer les boutiques">
          <div class="search-field f-search">
            <label for="shop-search" class="sr-only">Rechercher une boutique</label>
            <mat-icon aria-hidden="true">search</mat-icon>
            <input id="shop-search" type="search" [formControl]="searchControl" placeholder="Nom de boutique, produit…" enterkeyhint="search" autocomplete="off">
          </div>
          <div class="search-field f-search">
            <label for="shop-region" class="sr-only">Région</label>
            <mat-icon aria-hidden="true">place</mat-icon>
            <select id="shop-region" (change)="patch({ regionId: toId($event) })">
              <option value="" [selected]="!query().regionId">Tout le Burkina Faso</option>
              <option *ngFor="let r of regions()" [value]="r.id" [selected]="r.id === query().regionId">{{ r.capital }} ({{ r.name }})</option>
            </select>
            <mat-icon aria-hidden="true">expand_more</mat-icon>
          </div>
          <div class="search-field">
            <label for="shop-category" class="sr-only">Catégorie</label>
            <select id="shop-category" (change)="patch({ category: toValue($event) || null })">
              <option value="" [selected]="!query().category">Catégories</option>
              <option *ngFor="let c of categories()" [value]="c.name" [selected]="c.name === query().category">{{ c.name }}</option>
            </select>
            <mat-icon aria-hidden="true">expand_more</mat-icon>
          </div>
          <div class="search-field">
            <label for="shop-sort" class="sr-only">Trier par</label>
            <select id="shop-sort" (change)="setSort($event)">
              <option *ngFor="let o of sortOptions" [value]="o.value" [selected]="o.value === query().sort">{{ o.label }}</option>
            </select>
            <mat-icon aria-hidden="true">expand_more</mat-icon>
          </div>
        </div>
      </div>
    </div>

    <div class="container page-content">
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
                <span *ngIf="vendor.reviewCount" class="badge vc-rating" role="img"
                      [attr.aria-label]="'Note : ' + (vendor.rating | number:'1.1-1') + ' sur 5, ' + vendor.reviewCount + ' avis'">
                  <mat-icon aria-hidden="true">star</mat-icon>{{ vendor.rating | number:'1.1-1' }} ({{ vendor.reviewCount }})
                </span>
                <span *ngIf="vendor.verified" class="badge badge-primary vc-verified"><mat-icon aria-hidden="true">verified</mat-icon>Vérifiée</span>
              </div>
              <div class="vc-logo">
                <img *ngIf="vendor.logo; else initialTpl" [src]="vendor.logo" alt="" (error)="onImageError($event)">
                <ng-template #initialTpl><span aria-hidden="true">{{ vendor.shopName.charAt(0) }}</span></ng-template>
              </div>
              <div class="vc-body">
                <p class="vc-place"><ng-container *ngIf="vendor.location.region">{{ vendor.location.region }} · </ng-container>{{ vendor.location.city }}</p>
                <h2 class="vc-name"><a [routerLink]="['/vendors', vendor.id]">{{ vendor.shopName }}</a></h2>
                <p class="vc-desc" *ngIf="vendor.description || vendor.category">{{ vendor.description || vendor.category }}</p>
                <div class="vc-foot">
                  <span>{{ vendor.productCount }} produit{{ vendor.productCount > 1 ? 's' : '' }}</span>
                  <!-- Le lien du titre couvre toute la carte : ce bouton est son rappel visuel. -->
                  <span class="btn btn-accent btn-sm" aria-hidden="true">Voir la boutique <mat-icon>arrow_forward</mat-icon></span>
                </div>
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
    :host { display: block; }
    .page-content { padding-top: var(--space-5); }
    .filters { display: grid; gap: var(--space-2); grid-template-columns: repeat(2, minmax(0, 1fr)); margin-top: var(--space-5); }
    .f-search { grid-column: 1 / -1; }
    .results-bar { display: flex; align-items: center; justify-content: space-between; gap: var(--space-3); min-height: var(--tap-target); margin-bottom: var(--space-3); }
    .results-count { margin: 0; color: var(--text-secondary); font-size: var(--text-sm); }
    .results-count strong { color: var(--text); }

    .grid { display: grid; gap: var(--space-4); grid-template-columns: repeat(auto-fill, minmax(260px, 1fr)); list-style: none; margin: 0; padding: 0; }
    .grid > li { display: flex; }
    .vc { position: relative; display: flex; flex-direction: column; width: 100%; padding: 0; overflow: hidden; }
    .vc-banner { position: relative; aspect-ratio: 5 / 2; background: linear-gradient(135deg, var(--primary-strong), var(--primary)); }
    .vc-banner img { display: block; width: 100%; height: 100%; object-fit: cover; }
    .vc-logo {
      display: grid; place-items: center; width: 72px; height: 72px; margin: -36px 0 0 var(--space-4);
      border: 3px solid var(--surface); border-radius: var(--radius-full); overflow: hidden;
      background: var(--primary-soft); color: var(--primary-strong); box-shadow: var(--shadow-sm);
      font-family: var(--font-heading); font-size: var(--text-2xl); font-weight: 700; position: relative;
    }
    .vc-logo img { width: 100%; height: 100%; object-fit: cover; }
    .vc-body { display: flex; flex-direction: column; gap: var(--space-1); padding: var(--space-3) var(--space-4) var(--space-4); flex: 1; }
    .vc-rating, .vc-verified { position: absolute; top: var(--space-3); }
    .vc-rating { left: var(--space-3); background: var(--surface); color: var(--text); }
    .vc-rating mat-icon { color: var(--gold); }
    .vc-verified { right: var(--space-3); }
    .badge mat-icon { font-size: 14px; width: 14px; height: 14px; }
    .vc-place { margin: 0; font-size: var(--text-xs); font-weight: 600; letter-spacing: 0.06em; text-transform: uppercase; color: var(--primary); }
    .vc-name { margin: 0; font-size: var(--text-lg); }
    .vc-name a { color: var(--text); }
    .vc-name a::after { content: ''; position: absolute; inset: 0; }
    .vc-name a:hover { color: var(--primary); }
    .vc-desc { margin: 0 0 var(--space-3); font-size: var(--text-sm); color: var(--text-secondary);
      display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
    .vc-foot { display: flex; align-items: center; justify-content: space-between; gap: var(--space-2); margin-top: auto; padding-top: var(--space-3);
      border-top: 1px solid var(--border); font-size: var(--text-sm); color: var(--text-secondary); }
    .sk .vc-banner { background: none; }
    .sk-l { height: 14px; } .sk-l.short { width: 60%; }

    .pager { display: flex; flex-wrap: wrap; align-items: center; justify-content: center; gap: var(--space-3); margin-top: var(--space-10); color: var(--text-secondary); font-size: var(--text-sm); }

    @media (min-width: 768px) {
      .filters { grid-template-columns: minmax(0, 2fr) repeat(3, minmax(0, 1fr)); }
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

    readonly sortOptions: { value: DirectoryQuery['sort']; label: string }[] = [
        { value: 'rating', label: 'Mieux notées' },
        { value: 'products', label: 'Nombre de produits' },
        { value: 'name', label: 'Nom (A-Z)' },
        { value: 'date', label: 'Plus récentes' }
    ];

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

    toValue(event: Event): string {
        return (event.target as HTMLSelectElement).value;
    }

    toId(event: Event): number | null {
        return Number(this.toValue(event)) || null;
    }

    setSort(event: Event): void {
        this.patch({ sort: this.toValue(event) as DirectoryQuery['sort'] });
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
