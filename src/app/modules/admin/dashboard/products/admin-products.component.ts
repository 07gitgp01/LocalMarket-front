import { Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { takeUntilDestroyed, toObservable, toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { catchError, debounceTime, distinctUntilChanged, filter, map, of, switchMap, tap } from 'rxjs';
import { MatTabsModule } from '@angular/material/tabs';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatMenuModule } from '@angular/material/menu';
import { MatInputModule } from '@angular/material/input';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatSelectModule } from '@angular/material/select';
import { MatPaginatorModule, PageEvent } from '@angular/material/paginator';
import { MatDialog } from '@angular/material/dialog';

import { ProductService } from '@core/services/product.service';
import { StatisticsService } from '@core/services/statistics.service';
import { NotificationService } from '@core/services/notification.service';
import { Product, ProductSort } from '@shared/models/product.model';
import { Category } from '@shared/models/category.model';
import { Page } from '@shared/models/common.model';
import { ProductCounts } from '@shared/models/stats.model';
import { LoadingSpinnerComponent } from '@shared/components/loading-spinner/loading-spinner.component';
import { EmptyStateComponent } from '@shared/components/empty-state/empty-state.component';
import { ErrorStateComponent } from '@shared/components/error-state/error-state.component';
import { ConfirmDialogComponent, ConfirmDialogData } from '@shared/components/confirm-dialog/confirm-dialog.component';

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
      CommonModule,
      RouterLink,
      MatTabsModule,
      MatButtonModule,
      MatIconModule,
      MatMenuModule,
      MatInputModule,
      MatFormFieldModule,
      MatSelectModule,
      MatPaginatorModule,
      ReactiveFormsModule,
      LoadingSpinnerComponent,
      EmptyStateComponent,
      ErrorStateComponent
   ],
   template: `
    <div class="products-container">
      <div class="page-header">
        <div>
          <h1>Gestion des produits</h1>
          <p>Modération et catalogue des produits</p>
        </div>
        <button mat-stroked-button (click)="refresh()">
          <mat-icon>refresh</mat-icon>
          Actualiser
        </button>
      </div>

      <!-- Stats Cards -->
      @if (counts(); as c) {
        <div class="stats-grid">
          <div class="stat-card">
            <div class="stat-icon blue"><mat-icon>inventory</mat-icon></div>
            <div class="stat-info">
              <span class="stat-value">{{ c.active | number }} / {{ c.total | number }}</span>
              <span class="stat-label">Produits actifs</span>
            </div>
          </div>
          <div class="stat-card">
            <div class="stat-icon purple"><mat-icon>star</mat-icon></div>
            <div class="stat-info">
              <span class="stat-value">{{ c.featured | number }}</span>
              <span class="stat-label">Mis en avant</span>
            </div>
          </div>
          <div class="stat-card">
            <div class="stat-icon orange"><mat-icon>trending_down</mat-icon></div>
            <div class="stat-info">
              <span class="stat-value">{{ c.lowStock | number }}</span>
              <span class="stat-label">Stock faible</span>
            </div>
          </div>
          <div class="stat-card">
            <div class="stat-icon red"><mat-icon>remove_shopping_cart</mat-icon></div>
            <div class="stat-info">
              <span class="stat-value">{{ c.outOfStock | number }}</span>
              <span class="stat-label">En rupture</span>
            </div>
          </div>
        </div>
      }

      <!-- Tabs -->
      <div class="tabs-container">
        <mat-tab-group class="products-tabs" [(selectedIndex)]="tabIndex">

          <!-- Catalogue -->
          <mat-tab>
            <ng-template mat-tab-label>
              <span>Catalogue global</span>
              <span class="tab-badge">{{ total() | number }}</span>
            </ng-template>

            <div class="tab-content">
              <div class="table-header">
                <div class="search-bar">
                  <mat-icon>search</mat-icon>
                  <input
                    type="text"
                    [formControl]="searchControl"
                    placeholder="Rechercher un produit..."
                    aria-label="Rechercher un produit"
                  >
                </div>
                <div class="filter-actions">
                  <mat-form-field appearance="outline" subscriptSizing="dynamic">
                    <mat-label>Catégorie</mat-label>
                    <mat-select [value]="query().category" (selectionChange)="setCategory($event.value)">
                      <mat-option value="">Toutes</mat-option>
                      @for (cat of categories(); track cat.id) {
                        <mat-option [value]="cat.slug">{{ cat.name }}</mat-option>
                      }
                    </mat-select>
                  </mat-form-field>
                  <mat-form-field appearance="outline" subscriptSizing="dynamic">
                    <mat-label>Trier par</mat-label>
                    <mat-select [value]="query().sort" (selectionChange)="setSort($event.value)">
                      @for (opt of sortOptions; track opt.value) {
                        <mat-option [value]="opt.value">{{ opt.label }}</mat-option>
                      }
                    </mat-select>
                  </mat-form-field>
                </div>
              </div>

              @if (query().vendorId) {
                <div class="active-filter">
                  <span>Boutique n° {{ query().vendorId }}</span>
                  <button mat-icon-button (click)="clearVendor()" aria-label="Retirer le filtre boutique">
                    <mat-icon>close</mat-icon>
                  </button>
                </div>
              }

              @switch (state().kind) {
                @case ('loading') {
                  <app-loading-spinner message="Chargement des produits..."></app-loading-spinner>
                }
                @case ('error') {
                  <app-error-state message="Impossible de charger les produits." (retry)="refresh()"></app-error-state>
                }
                @default {
                  @if (products().length === 0) {
                    <app-empty-state [compact]="true" icon="inventory_2" title="Aucun produit"
                      description="Aucun produit ne correspond à ces critères."></app-empty-state>
                  } @else {
                    <div class="products-grid">
                      @for (product of products(); track product.id) {
                        <div class="product-card-small" [class.inactive]="!product.isActive">
                          <div class="image-wrapper">
                            @if (product.images[0]) {
                              <img [src]="product.images[0]" [alt]="product.name" loading="lazy">
                            } @else {
                              <div class="no-image" aria-hidden="true"><mat-icon>image</mat-icon></div>
                            }
                            <div class="card-flags">
                              @if (product.featured) {
                                <span class="flag featured"><mat-icon>star</mat-icon> En avant</span>
                              }
                              @if (!product.isActive) {
                                <span class="flag hidden-flag">Masqué</span>
                              }
                              @if (!product.inStock) {
                                <span class="flag out">Rupture</span>
                              }
                            </div>
                          </div>
                          <div class="card-content">
                            <h4><a [routerLink]="['/products', product.id]">{{ product.name }}</a></h4>
                            <p class="vendor">
                              @if (product.vendor; as v) {
                                <button type="button" class="link-btn" (click)="filterByVendor(v.id)"
                                  [attr.aria-label]="'Filtrer sur la boutique ' + v.shopName">{{ v.shopName }}</button>
                              }
                              · {{ product.category }} · stock {{ product.stock | number }}
                            </p>
                            <div class="card-footer">
                              <span class="price">{{ product.price | number:'1.0-0' }} FCFA</span>
                              <button mat-icon-button [matMenuTriggerFor]="productMenu" [disabled]="busyId() === product.id"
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
                                <button mat-menu-item class="danger" (click)="deleteProduct(product)">
                                  <mat-icon color="warn">delete</mat-icon>
                                  <span>Supprimer</span>
                                </button>
                              </mat-menu>
                            </div>
                          </div>
                        </div>
                      }
                    </div>
                    <mat-paginator
                      [length]="total()"
                      [pageIndex]="query().page - 1"
                      [pageSize]="query().size"
                      [pageSizeOptions]="[12, 24, 48, 96]"
                      (page)="onPage($event)"
                      aria-label="Pagination des produits">
                    </mat-paginator>
                  }
                }
              }
            </div>
          </mat-tab>

          <!-- Categories -->
          <mat-tab>
            <ng-template mat-tab-label>
              <span>Catégories</span>
              <span class="tab-badge">{{ categories().length }}</span>
            </ng-template>

            <div class="tab-content">
              @if (categories().length === 0) {
                <app-empty-state [compact]="true" icon="category" title="Aucune catégorie"></app-empty-state>
              } @else {
                <div class="categories-grid">
                  @for (category of categories(); track category.id) {
                    <button type="button" class="category-card" (click)="showCategory(category)"
                      [attr.aria-label]="'Voir les produits de la catégorie ' + category.name">
                      <div class="category-icon">
                        <mat-icon>{{ category.icon || 'category' }}</mat-icon>
                      </div>
                      <div class="category-info">
                        <h4>{{ category.name }}</h4>
                        <p>{{ category.productCount | number }} produit(s){{ category.isActive ? '' : ' · inactive' }}</p>
                      </div>
                      <mat-icon class="chevron">chevron_right</mat-icon>
                    </button>
                  }
                </div>
              }
            </div>
          </mat-tab>

        </mat-tab-group>
      </div>
    </div>
  `,
   styles: [`
    .products-container {
      padding: 0;
    }

    .page-header {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      margin-bottom: 2rem;
    }

    .page-header h1 {
      font-size: 2rem;
      font-weight: 800;
      color: #1f2937;
      margin: 0 0 0.5rem 0;
    }

    .page-header p {
      color: #6b7280;
      margin: 0;
    }

    /* Stats Grid */
    .stats-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(240px, 1fr));
      gap: 1.5rem;
      margin-bottom: 2rem;
    }

    .stat-card {
      background: white;
      border-radius: 12px;
      padding: 1.5rem;
      display: flex;
      align-items: center;
      gap: 1rem;
      box-shadow: 0 1px 3px rgba(0, 0, 0, 0.1);
      transition: all 0.3s ease;
    }

    .stat-card:hover {
      box-shadow: 0 4px 12px rgba(0, 0, 0, 0.1);
      transform: translateY(-2px);
    }

    .stat-icon {
      width: 56px;
      height: 56px;
      border-radius: 12px;
      display: flex;
      align-items: center;
      justify-content: center;
    }

    .stat-icon.blue {
      background: #dbeafe;
      color: #3b82f6;
    }

    .stat-icon.orange {
      background: #fed7aa;
      color: #f59e0b;
    }

    .stat-icon.purple {
      background: #ede9fe;
      color: #8b5cf6;
    }

    .stat-icon.red {
      background: #fee2e2;
      color: #ef4444;
    }

    .stat-icon mat-icon {
      font-size: 28px;
      width: 28px;
      height: 28px;
    }

    .stat-info {
      display: flex;
      flex-direction: column;
    }

    .stat-value {
      font-size: 1.75rem;
      font-weight: 800;
      color: #1f2937;
    }

    .stat-label {
      font-size: 0.9rem;
      color: #6b7280;
      font-weight: 500;
    }

    /* Tabs */
    .tabs-container {
      background: white;
      border-radius: 12px;
      box-shadow: 0 1px 3px rgba(0, 0, 0, 0.1);
      overflow: hidden;
    }

    .products-tabs {
      ::ng-deep .mat-mdc-tab-labels {
        padding: 0 1.5rem;
        border-bottom: 1px solid #e5e7eb;
      }
    }

    .tab-badge {
      margin-left: 0.5rem;
      padding: 0.25rem 0.5rem;
      background: #e5e7eb;
      color: #374151;
      border-radius: 12px;
      font-size: 0.75rem;
      font-weight: 700;
    }


    .tab-content {
      padding: 1.5rem;
    }

    /* Table Header */
    .table-header {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 1rem;
      margin-bottom: 1.5rem;
      flex-wrap: wrap;
    }

    .search-bar {
      flex: 1;
      min-width: 300px;
      display: flex;
      align-items: center;
      gap: 0.75rem;
      padding: 0.75rem 1rem;
      background: #f9fafb;
      border: 2px solid #e5e7eb;
      border-radius: 8px;
      transition: all 0.3s ease;
    }

    .search-bar:focus-within {
      border-color: #10b981;
      background: white;
    }

    .search-bar mat-icon {
      color: #9ca3af;
      font-size: 20px;
      width: 20px;
      height: 20px;
    }

    .search-bar input {
      flex: 1;
      border: none;
      background: transparent;
      outline: none;
      font-size: 0.95rem;
      color: #1f2937;
    }

    .filter-actions {
      display: flex;
      gap: 0.75rem;
    }

    /* Products Grid */
    .products-grid {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(220px, 1fr));
      gap: 1.5rem;
    }

    .product-card-small {
      background: white;
      border-radius: 12px;
      overflow: hidden;
      border: 1px solid #e5e7eb;
      transition: all 0.3s ease;
    }

    .product-card-small:hover {
      box-shadow: 0 4px 12px rgba(0, 0, 0, 0.1);
      transform: translateY(-4px);
    }

    .product-card-small img {
      width: 100%;
      height: 180px;
      object-fit: cover;
    }

    .card-content {
      padding: 1rem;
    }

    .card-content h4 {
      font-size: 0.95rem;
      font-weight: 600;
      color: #1f2937;
      margin: 0 0 0.5rem 0;
    }

    .card-content .vendor {
      font-size: 0.85rem;
      color: #6b7280;
      margin: 0 0 0.75rem 0;
    }

    .card-footer {
      display: flex;
      justify-content: space-between;
      align-items: center;
    }

    .card-footer .price {
      font-weight: 700;
      color: #10b981;
    }

    /* Categories */
    .categories-header {
      margin-bottom: 1.5rem;
    }

    .categories-grid {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(280px, 1fr));
      gap: 1.5rem;
    }

    .category-card {
      display: flex;
      align-items: center;
      gap: 1rem;
      padding: 1.5rem;
      background: white;
      border: 1px solid #e5e7eb;
      border-radius: 12px;
      transition: all 0.3s ease;
    }

    .category-card:hover {
      box-shadow: 0 4px 12px rgba(0, 0, 0, 0.1);
    }

    .category-icon {
      width: 56px;
      height: 56px;
      border-radius: 12px;
      display: flex;
      align-items: center;
      justify-content: center;
      color: white;
    }

    .category-icon mat-icon {
      font-size: 28px;
      width: 28px;
      height: 28px;
    }

    .category-info {
      flex: 1;
    }

    .category-info h4 {
      font-size: 1rem;
      font-weight: 600;
      color: #1f2937;
      margin: 0 0 0.25rem 0;
    }

    .category-info p {
      font-size: 0.85rem;
      color: #6b7280;
      margin: 0;
    }

    .danger {
      color: #ef4444 !important;
    }
  
    .filter-actions mat-form-field { width: 180px; }

    .active-filter {
      display: inline-flex;
      align-items: center;
      gap: 0.25rem;
      padding-left: 0.75rem;
      margin-bottom: 1rem;
      border-radius: 999px;
      background: var(--primary-soft);
      color: var(--primary-strong);
      font-size: 0.85rem;
      font-weight: 600;
    }

    .image-wrapper { position: relative; }

    .no-image {
      height: 180px;
      display: flex;
      align-items: center;
      justify-content: center;
      background: var(--surface-muted);
      color: var(--text-muted);
    }

    .card-flags {
      position: absolute;
      top: 0.5rem;
      left: 0.5rem;
      display: flex;
      gap: 0.25rem;
      flex-wrap: wrap;
    }

    .flag {
      display: inline-flex;
      align-items: center;
      gap: 0.125rem;
      padding: 0.125rem 0.5rem;
      border-radius: 4px;
      font-size: 0.7rem;
      font-weight: 700;
    }

    .flag mat-icon { font-size: 14px; width: 14px; height: 14px; }
    .flag.featured { background: var(--gold-soft); color: var(--gold); }
    .flag.hidden-flag { background: var(--surface-sunken); color: var(--text-secondary); }
    .flag.out { background: var(--danger-soft); color: var(--danger); }

    .product-card-small.inactive img { opacity: 0.5; }

    .card-content h4 a { color: inherit; text-decoration: none; }
    .card-content h4 a:hover { text-decoration: underline; }

    .link-btn {
      background: none;
      border: none;
      padding: 0;
      font: inherit;
      color: var(--primary);
      cursor: pointer;
    }
    .link-btn:hover { text-decoration: underline; }

    button.category-card {
      width: 100%;
      text-align: left;
      font: inherit;
      cursor: pointer;
    }

    .category-card .category-icon { background: linear-gradient(135deg, #10b981, #059669); }
    .category-card .chevron { color: var(--text-muted); }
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
