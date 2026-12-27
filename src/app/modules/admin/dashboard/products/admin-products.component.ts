import { Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { takeUntilDestroyed, toObservable, toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { catchError, debounceTime, distinctUntilChanged, filter, map, of, switchMap, tap } from 'rxjs';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatMenuModule } from '@angular/material/menu';
import { MatPaginatorModule, PageEvent } from '@angular/material/paginator';
import { MatDialog } from '@angular/material/dialog';

import { ProductService } from '@core/services/product.service';
import { StatisticsService } from '@core/services/statistics.service';
import { NotificationService } from '@core/services/notification.service';
import { Product, ProductSort } from '@shared/models/product.model';
import { Category } from '@shared/models/category.model';
import { Page } from '@shared/models/common.model';
import { ProductCounts } from '@shared/models/stats.model';
import { EmptyStateComponent } from '@shared/components/empty-state/empty-state.component';
import { ErrorStateComponent } from '@shared/components/error-state/error-state.component';
import { ConfirmDialogComponent, ConfirmDialogData } from '@shared/components/confirm-dialog/confirm-dialog.component';
import { ThumbDirective } from '@shared/utils/thumb.directive';

interface ProductQuery {
   page: number;
   size: number;
   q: string;
   category: string;
   vendorId: number | null;
   sort: ProductSort;
   reload: number;
}

type LoadState = { kind: 'loading' } | { kind: 'error' } | { kind: 'loaded'; page: Page<Product> };

const SORT_OPTIONS: { value: ProductSort; label: string }[] = [
   { value: 'newest', label: 'Plus récents' },
   { value: 'name', label: 'Nom' },
   { value: 'price_asc', label: 'Prix croissant' },
   { value: 'price_desc', label: 'Prix décroissant' },
   { value: 'popularity', label: 'Popularité' },
   { value: 'rating', label: 'Note' }
];

@Component({
   selector: 'app-admin-products',
   standalone: true,
   imports: [
        ThumbDirective,
      CommonModule,
      RouterLink,
      MatButtonModule,
      MatIconModule,
      MatMenuModule,
      MatPaginatorModule,
      ReactiveFormsModule,
      EmptyStateComponent,
      ErrorStateComponent
   ],
   template: `
    <header class="page-header animate-in">
      <div>
        <span class="eyebrow">Catalogue global</span>
        <h1>Produits</h1>
        <p class="page-subtitle">Modération et catalogue des produits de toutes les boutiques.</p>
      </div>
      <div class="bo-page-actions">
        <button type="button" class="btn btn-outline" (click)="refresh()">
          <mat-icon aria-hidden="true">refresh</mat-icon> Actualiser
        </button>
      </div>
    </header>

    <div class="bo-stack">
      @if (counts(); as c) {
        <ul class="bo-kpis stagger" aria-label="Synthèse du catalogue">
          <li class="bo-kpi">
            <span class="bo-kpi-icon" aria-hidden="true"><mat-icon>inventory</mat-icon></span>
            <div class="bo-kpi-body"><span class="bo-kpi-label">Produits actifs</span><span class="bo-kpi-value">{{ c.active | number }} <small>/ {{ c.total | number }}</small></span></div>
          </li>
          <li class="bo-kpi">
            <span class="bo-kpi-icon" data-tone="gold" aria-hidden="true"><mat-icon>star</mat-icon></span>
            <div class="bo-kpi-body"><span class="bo-kpi-label">Mis en avant</span><span class="bo-kpi-value">{{ c.featured | number }}</span></div>
          </li>
          <li class="bo-kpi">
            <span class="bo-kpi-icon" data-tone="warning" aria-hidden="true"><mat-icon>trending_down</mat-icon></span>
            <div class="bo-kpi-body"><span class="bo-kpi-label">Stock faible</span><span class="bo-kpi-value">{{ c.lowStock | number }}</span></div>
          </li>
          <li class="bo-kpi">
            <span class="bo-kpi-icon" data-tone="danger" aria-hidden="true"><mat-icon>remove_shopping_cart</mat-icon></span>
            <div class="bo-kpi-body"><span class="bo-kpi-label">En rupture</span><span class="bo-kpi-value">{{ c.outOfStock | number }}</span></div>
          </li>
        </ul>
      }

      <div class="bo-chips" role="group" aria-label="Vue">
        <button type="button" class="chip" [attr.aria-pressed]="tabIndex === 0" (click)="tabIndex = 0">
          Catalogue global <span class="bo-chip-count">{{ total() | number }}</span>
        </button>
        <button type="button" class="chip" [attr.aria-pressed]="tabIndex === 1" (click)="tabIndex = 1">
          Catégories <span class="bo-chip-count">{{ categories().length }}</span>
        </button>
      </div>

      @if (tabIndex === 0) {
        <div class="bo-toolbar" role="search">
          <label class="bo-search">
            <span class="sr-only">Rechercher un produit</span>
            <mat-icon aria-hidden="true">search</mat-icon>
            <input type="search" [formControl]="searchControl" placeholder="Rechercher un produit…">
          </label>
          <label class="sr-only" for="ap-cat">Catégorie</label>
          <select id="ap-cat" class="bo-select" [value]="query().category" (change)="setCategory($any($event.target).value)">
            <option value="">Toutes les catégories</option>
            @for (cat of categories(); track cat.id) { <option [value]="cat.slug" [selected]="cat.slug === query().category">{{ cat.name }}</option> }
          </select>
          <label class="sr-only" for="ap-sort">Trier par</label>
          <select id="ap-sort" class="bo-select" [value]="query().sort" (change)="setSort($any($event.target).value)">
            @for (opt of sortOptions; track opt.value) { <option [value]="opt.value">{{ opt.label }}</option> }
          </select>
        </div>

        @if (query().vendorId) {
          <p class="ap-filter">
            <span class="chip is-active">Boutique n° {{ query().vendorId }}
              <button type="button" class="ap-filter-x" (click)="clearVendor()" aria-label="Retirer le filtre boutique">
                <mat-icon aria-hidden="true">close</mat-icon>
              </button>
            </span>
          </p>
        }

        <div aria-live="polite">
          @switch (state().kind) {
            @case ('loading') {
              <div class="ap-grid" aria-busy="true" aria-label="Chargement des produits">
                @for (i of [1, 2, 3, 4, 5, 6]; track i) { <div class="skeleton ap-skel"></div> }
              </div>
            }
            @case ('error') {
              <app-error-state message="Impossible de charger les produits." (retry)="refresh()"></app-error-state>
            }
            @default {
              @if (products().length === 0) {
                <app-empty-state [compact]="true" icon="inventory_2" title="Aucun produit"
                  description="Aucun produit ne correspond à ces critères."
                  iconColor="var(--primary)" iconBackground="var(--primary-tint)"></app-empty-state>
              } @else {
                <ul class="ap-grid stagger">
                  @for (product of products(); track product.id) {
                    <li class="ap-card card-interactive" [class.is-inactive]="!product.isActive">
                      <div class="ap-media">
                        @if (product.images[0]) { <img [appThumb]="product.images[0]" alt="" loading="lazy"> }
                        @else { <mat-icon aria-hidden="true">image</mat-icon> }
                        <span class="ap-flags">
                          @if (product.featured) { <span class="badge badge-warning"><mat-icon aria-hidden="true">star</mat-icon> En avant</span> }
                          @if (!product.isActive) { <span class="badge">Masqué</span> }
                          @if (!product.inStock) { <span class="badge badge-danger">Rupture</span> }
                        </span>
                      </div>
                      <div class="ap-body">
                        <h2 class="ap-name"><a [routerLink]="['/products', product.id]">{{ product.name }}</a></h2>
                        <p class="bo-cell-sub">
                          @if (product.vendor; as v) {
                            <button type="button" class="bo-link" (click)="filterByVendor(v.id)"
                              [attr.aria-label]="'Filtrer sur la boutique ' + v.shopName">{{ v.shopName }}</button> ·
                          }
                          {{ product.category }} · stock {{ product.stock | number }}
                        </p>
                        <div class="ap-foot">
                          <span class="price">{{ product.price | number:'1.0-0' }}<span class="currency">FCFA</span></span>
                          <button mat-icon-button type="button" [matMenuTriggerFor]="productMenu" [disabled]="busyId() === product.id"
                            [attr.aria-label]="'Actions pour ' + product.name">
                            <mat-icon>more_vert</mat-icon>
                          </button>
                          <mat-menu #productMenu="matMenu">
                            <button mat-menu-item (click)="toggleFeatured(product)">
                              <mat-icon>{{ product.featured ? 'star_border' : 'star' }}</mat-icon>
                              <span>{{ product.featured ? 'Retirer de la mise en avant' : 'Mettre en avant' }}</span>
                            </button>
                            <button mat-menu-item (click)="toggleActive(product)">
                              <mat-icon>{{ product.isActive ? 'visibility_off' : 'visibility' }}</mat-icon>
                              <span>{{ product.isActive ? 'Masquer' : 'Réactiver' }}</span>
                            </button>
                            <button mat-menu-item class="bo-danger-item" (click)="deleteProduct(product)">
                              <mat-icon>delete</mat-icon><span>Supprimer…</span>
                            </button>
                          </mat-menu>
                        </div>
                      </div>
                    </li>
                  }
                </ul>
                <div class="bo-table-foot">
                  <mat-paginator [length]="total()" [pageIndex]="query().page - 1" [pageSize]="query().size"
                    [pageSizeOptions]="[12, 24, 48, 96]" (page)="onPage($event)"
                    aria-label="Pagination des produits"></mat-paginator>
                </div>
              }
            }
          }
        </div>
      } @else {
        @if (categories().length === 0) {
          <app-empty-state [compact]="true" icon="category" title="Aucune catégorie"
            iconColor="var(--primary)" iconBackground="var(--primary-tint)"></app-empty-state>
        } @else {
          <ul class="ap-cats stagger">
            @for (category of categories(); track category.id) {
              <li>
                <button type="button" class="ap-cat card-interactive" (click)="showCategory(category)"
                  [attr.aria-label]="'Voir les produits de la catégorie ' + category.name">
                  <span class="bo-kpi-icon" aria-hidden="true"><mat-icon>{{ category.icon || 'category' }}</mat-icon></span>
                  <span class="bo-cell-text">
                    <span class="bo-cell-title">{{ category.name }}</span>
                    <span class="bo-cell-sub">{{ category.productCount | number }} produit(s){{ category.isActive ? '' : ' · inactive' }}</span>
                  </span>
                  <mat-icon class="ap-chevron" aria-hidden="true">chevron_right</mat-icon>
                </button>
              </li>
            }
          </ul>
        }
      }
    </div>
  `,
   styles: [`
    .ap-grid, .ap-cats {
      display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 220px), 1fr));
      gap: var(--space-4); margin: 0; padding: 0; list-style: none;
    }
    .ap-cats { grid-template-columns: repeat(auto-fill, minmax(min(100%, 280px), 1fr)); }
    .ap-skel { height: 300px; border-radius: var(--radius-lg); }
    .ap-card { overflow: hidden; border: 1px solid var(--border); border-radius: var(--radius-lg); background: var(--surface); box-shadow: var(--shadow-xs); }
    .ap-media { position: relative; display: grid; place-items: center; aspect-ratio: 4 / 3; background: var(--surface-muted); color: var(--text-muted); }
    .ap-media img { width: 100%; height: 100%; object-fit: cover; }
    .is-inactive .ap-media img { opacity: 0.5; }
    .ap-flags { position: absolute; top: var(--space-2); left: var(--space-2); display: flex; flex-wrap: wrap; gap: var(--space-1); }
    .ap-flags .mat-icon { font-size: 14px; width: 14px; height: 14px; }
    .ap-body { display: grid; gap: var(--space-1); padding: var(--space-3) var(--space-4) var(--space-2); }
    .ap-body p { margin: 0; }
    .ap-name { margin: 0; font-size: var(--text-base); }
    .ap-name a { color: var(--text); }
    .ap-name a:hover { color: var(--primary); text-decoration: underline; }
    .ap-foot { display: flex; align-items: center; justify-content: space-between; }
    .ap-filter { margin: 0; }
    .ap-filter .chip { padding-right: var(--space-1); cursor: default; }
    .ap-filter-x { display: inline-grid; place-items: center; width: 32px; height: 32px; padding: 0; border: 0; border-radius: var(--radius-full); background: transparent; color: inherit; cursor: pointer; }
    .ap-cat {
      display: flex; align-items: center; gap: var(--space-3); width: 100%; padding: var(--space-4);
      border: 1px solid var(--border); border-radius: var(--radius-lg); background: var(--surface);
      font: inherit; text-align: left; cursor: pointer;
    }
    .ap-cat .bo-cell-text { flex: 1; }
    .ap-chevron { color: var(--text-muted); }
  `]
})
export class AdminProductsComponent {
   private readonly productService = inject(ProductService);
   private readonly statisticsService = inject(StatisticsService);
   private readonly notifications = inject(NotificationService);
   private readonly dialog = inject(MatDialog);
   private readonly route = inject(ActivatedRoute);
   private readonly destroyRef = inject(DestroyRef);

   readonly sortOptions = SORT_OPTIONS;
   readonly searchControl = new FormControl('', { nonNullable: true });
   tabIndex = 0;

   readonly query = signal<ProductQuery>({
      page: 1,
      size: 24,
      q: '',
      category: '',
      vendorId: this.initialVendorId(),
      sort: 'newest',
      reload: 0
   });
   readonly state = signal<LoadState>({ kind: 'loading' });
   readonly counts = signal<ProductCounts | null>(null);
   readonly busyId = signal<number | null>(null);

   readonly categories = toSignal(
      this.productService.getCategories().pipe(catchError(() => of<Category[]>([]))),
      { initialValue: [] as Category[] }
   );

   readonly products = computed(() => {
      const s = this.state();
      return s.kind === 'loaded' ? s.page.items : [];
   });
   readonly total = computed(() => {
      const s = this.state();
      return s.kind === 'loaded' ? s.page.total : 0;
   });

   constructor() {
      toObservable(this.query).pipe(
         tap(() => this.state.set({ kind: 'loading' })),
         switchMap(q => this.productService.getAdminProducts({
            page: q.page,
            size: q.size,
            q: q.q || undefined,
            category: q.category || undefined,
            vendorId: q.vendorId ?? undefined,
            sort: q.sort
         }).pipe(
            map((page): LoadState => ({ kind: 'loaded', page })),
            catchError(() => of<LoadState>({ kind: 'error' }))
         )),
         takeUntilDestroyed(this.destroyRef)
      ).subscribe(state => this.state.set(state));

      this.searchControl.valueChanges.pipe(
         debounceTime(350),
         map(value => value.trim()),
         distinctUntilChanged(),
         takeUntilDestroyed(this.destroyRef)
      ).subscribe(q => this.query.update(current => ({ ...current, q, page: 1 })));

      this.loadCounts();
   }

   setCategory(category: string): void {
      this.query.update(current => ({ ...current, category, page: 1 }));
   }

   setSort(sort: ProductSort): void {
      this.query.update(current => ({ ...current, sort, page: 1 }));
   }

   filterByVendor(vendorId: number): void {
      this.query.update(current => ({ ...current, vendorId, page: 1 }));
   }

   clearVendor(): void {
      this.query.update(current => ({ ...current, vendorId: null, page: 1 }));
   }

   showCategory(category: Category): void {
      this.tabIndex = 0;
      this.setCategory(category.slug);
   }

   onPage(event: PageEvent): void {
      this.query.update(current => ({ ...current, page: event.pageIndex + 1, size: event.pageSize }));
   }

   refresh(): void {
      this.query.update(current => ({ ...current, reload: current.reload + 1 }));
      this.loadCounts();
   }

   toggleFeatured(product: Product): void {
      const featured = !product.featured;
      this.update(product, { featured }, featured ? `« ${product.name} » mis en avant` : `« ${product.name} » retiré de la mise en avant`);
   }

   toggleActive(product: Product): void {
      const isActive = !product.isActive;
      this.update(product, { isActive }, isActive ? `« ${product.name} » réactivé` : `« ${product.name} » masqué`);
   }

   deleteProduct(product: Product): void {
      const data: ConfirmDialogData = {
         title: 'Supprimer ce produit ?',
         message: `« ${product.name} » sera définitivement retiré du catalogue.`,
         confirmText: 'Supprimer',
         confirmColor: 'warn',
         icon: 'delete_forever'
      };
      this.dialog.open<ConfirmDialogComponent, ConfirmDialogData, boolean>(ConfirmDialogComponent, { data, width: '440px' })
         .afterClosed()
         .pipe(
            filter(Boolean),
            tap(() => this.busyId.set(product.id)),
            switchMap(() => this.productService.deleteProduct(product.id)),
            takeUntilDestroyed(this.destroyRef)
         )
         .subscribe({
            next: () => {
               this.busyId.set(null);
               this.notifications.success('Produit supprimé');
               this.refresh();
            },
            error: () => this.busyId.set(null)
         });
   }

   private update(product: Product, changes: { featured?: boolean; isActive?: boolean }, message: string): void {
      this.busyId.set(product.id);
      this.productService.updateProduct(product.id, changes)
         .pipe(takeUntilDestroyed(this.destroyRef))
         .subscribe({
            next: updated => {
               this.busyId.set(null);
               this.state.update(state => state.kind === 'loaded'
                  ? { kind: 'loaded', page: { ...state.page, items: state.page.items.map(p => (p.id === updated.id ? updated : p)) } }
                  : state);
               this.notifications.success(message);
               this.loadCounts();
            },
            error: () => this.busyId.set(null)
         });
   }

   private loadCounts(): void {
      this.statisticsService.getAdminStats()
         .pipe(map(stats => stats.products), catchError(() => of(null)), takeUntilDestroyed(this.destroyRef))
         .subscribe(counts => this.counts.set(counts));
   }

   private initialVendorId(): number | null {
      const value = Number(this.route.snapshot.queryParamMap.get('vendorId'));
      return Number.isInteger(value) && value > 0 ? value : null;
   }
}
