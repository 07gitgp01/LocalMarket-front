import { Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatTableModule } from '@angular/material/table';
import { MatPaginatorModule, PageEvent } from '@angular/material/paginator';
import { MatMenuModule } from '@angular/material/menu';
import { MatDialog, MatDialogModule } from '@angular/material/dialog';
import { MatSelectModule } from '@angular/material/select';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatTooltipModule } from '@angular/material/tooltip';
import { MatDividerModule } from '@angular/material/divider';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { EMPTY, Subject, catchError, debounceTime, distinctUntilChanged, filter, forkJoin, switchMap, tap } from 'rxjs';

import { ProductService } from '@core/services/product.service';
import { StatisticsService } from '@core/services/statistics.service';
import { NotificationService } from '@core/services/notification.service';
import { Product, ProductInput, ProductSort } from '@shared/models/product.model';
import { ProductCounts } from '@shared/models/stats.model';
import { Page } from '@shared/models/common.model';
import { ConfirmDialogComponent, ConfirmDialogData } from '@shared/components/confirm-dialog/confirm-dialog.component';
import { LoadingSpinnerComponent } from '@shared/components/loading-spinner/loading-spinner.component';
import { ErrorStateComponent } from '@shared/components/error-state/error-state.component';
import { EmptyStateComponent } from '@shared/components/empty-state/empty-state.component';

/** Seuil de stock faible utilisé par l'API (catalog LOW_STOCK_THRESHOLD). */
export const LOW_STOCK_THRESHOLD = 5;

const SORT_OPTIONS: { value: ProductSort; label: string }[] = [
  { value: 'newest', label: 'Plus récents' },
  { value: 'name', label: 'Nom (A→Z)' },
  { value: 'price_asc', label: 'Prix croissant' },
  { value: 'price_desc', label: 'Prix décroissant' },
  { value: 'popularity', label: 'Plus vendus' },
  { value: 'rating', label: 'Mieux notés' }
];

@Component({
  selector: 'app-vendor-products',
  standalone: true,
  imports: [
    CommonModule, RouterLink, ReactiveFormsModule,
    MatButtonModule, MatIconModule, MatTableModule, MatPaginatorModule, MatMenuModule,
    MatDialogModule, MatSelectModule, MatCheckboxModule, MatTooltipModule, MatDividerModule,
    LoadingSpinnerComponent, ErrorStateComponent, EmptyStateComponent
  ],
  template: `
      <!-- ── Header ── -->
      <div class="p-header">
        <div>
          <h1 class="p-title">Mes Produits</h1>
          <p class="p-subtitle">{{ total() }} produit(s) dans votre catalogue</p>
        </div>
        <div class="p-header-actions">
          <button mat-stroked-button type="button" (click)="exportProducts()" class="p-btn-export" [disabled]="products().length === 0">
            <mat-icon>file_download</mat-icon> Exporter CSV
          </button>
          <a mat-flat-button color="primary" routerLink="/vendor-dashboard/products/new" class="p-btn-add">
            <mat-icon>add</mat-icon> Nouveau produit
          </a>
        </div>
      </div>

      <!-- ── Stat cards ── -->
      @if (counts(); as c) {
        <div class="p-stats">
          <div class="p-stat">
            <div class="p-stat-icon blue"><mat-icon>inventory_2</mat-icon></div>
            <div><div class="p-stat-label">Total</div><div class="p-stat-val">{{ c.total }}</div></div>
          </div>
          <div class="p-stat">
            <div class="p-stat-icon green"><mat-icon>check_circle</mat-icon></div>
            <div><div class="p-stat-label">Actifs</div><div class="p-stat-val">{{ c.active }}</div></div>
          </div>
          <div class="p-stat">
            <div class="p-stat-icon amber"><mat-icon>warning</mat-icon></div>
            <div><div class="p-stat-label">Stock faible</div><div class="p-stat-val">{{ c.lowStock }}</div></div>
          </div>
          <div class="p-stat">
            <div class="p-stat-icon red"><mat-icon>remove_shopping_cart</mat-icon></div>
            <div><div class="p-stat-label">Rupture</div><div class="p-stat-val">{{ c.outOfStock }}</div></div>
          </div>
        </div>
      }

      <!-- ── Filters ── -->
      <div class="p-filters">
        <label class="p-search">
          <mat-icon class="p-search-icon" aria-hidden="true">search</mat-icon>
          <input class="p-search-input" type="search" [formControl]="searchControl" placeholder="Rechercher un produit…" aria-label="Rechercher un produit">
        </label>
        <mat-select [value]="sort()" (selectionChange)="onSort($event.value)" class="p-select" aria-label="Trier">
          @for (o of sortOptions; track o.value) { <mat-option [value]="o.value">{{ o.label }}</mat-option> }
        </mat-select>
      </div>

      <!-- ── Bulk action bar ── -->
      @if (selectedIds().size > 0) {
        <div class="p-bulk">
          <mat-icon>check_box</mat-icon>
          <span><strong>{{ selectedIds().size }}</strong> produit(s) sélectionné(s)</span>
          <button type="button" class="p-bulk-delete" (click)="bulkDelete()" [disabled]="busy()"><mat-icon>delete</mat-icon> Supprimer</button>
          <button type="button" class="p-bulk-cancel" (click)="clearSelection()">Annuler</button>
        </div>
      }

      <!-- ── Table ── -->
      <div class="p-table-wrap">
        @if (isLoading()) {
          <app-loading-spinner message="Chargement des produits…"></app-loading-spinner>
        } @else if (hasError()) {
          <app-error-state message="Impossible de charger vos produits." (retry)="reload()"></app-error-state>
        } @else if (products().length === 0) {
          <app-empty-state icon="inventory_2" title="Aucun produit trouvé"
            [description]="searchControl.value ? 'Modifiez votre recherche.' : 'Ajoutez votre premier produit.'"
            actionLabel="Nouveau produit" actionIcon="add" actionRoute="/vendor-dashboard/products/new"></app-empty-state>
        } @else {
          <table mat-table [dataSource]="products()">

            <ng-container matColumnDef="select">
              <th mat-header-cell *matHeaderCellDef>
                <mat-checkbox (change)="toggleAllRows()" [checked]="allSelected()"
                  [indeterminate]="selectedIds().size > 0 && !allSelected()" aria-label="Tout sélectionner">
                </mat-checkbox>
              </th>
              <td mat-cell *matCellDef="let row">
                <mat-checkbox (change)="toggleRow(row)" [checked]="selectedIds().has(row.id)"
                  [attr.aria-label]="'Sélectionner ' + row.name">
                </mat-checkbox>
              </td>
            </ng-container>

            <ng-container matColumnDef="image">
              <th mat-header-cell *matHeaderCellDef><span class="sr-only">Image</span></th>
              <td mat-cell *matCellDef="let p">
                <div class="p-thumb">
                  @if (p.images[0]) { <img [src]="p.images[0]" [alt]="p.name" loading="lazy"> }
                  @else { <mat-icon class="p-thumb-empty" aria-hidden="true">image</mat-icon> }
                </div>
              </td>
            </ng-container>

            <ng-container matColumnDef="name">
              <th mat-header-cell *matHeaderCellDef>Produit</th>
              <td mat-cell *matCellDef="let p">
                <div class="p-name">{{ p.name }}</div>
                <div class="p-cat"><mat-icon>label_outline</mat-icon>{{ p.category || 'Sans catégorie' }}</div>
              </td>
            </ng-container>

            <ng-container matColumnDef="price">
              <th mat-header-cell *matHeaderCellDef>Prix</th>
              <td mat-cell *matCellDef="let p">
                <div class="p-price">{{ p.price | number:'1.0-0' }} <span>FCFA / {{ p.unit }}</span></div>
                @if (p.compareAtPrice) { <div class="p-compare">{{ p.compareAtPrice | number:'1.0-0' }}</div> }
              </td>
            </ng-container>

            <ng-container matColumnDef="stock">
              <th mat-header-cell *matHeaderCellDef>Stock</th>
              <td mat-cell *matCellDef="let p">
                <span class="p-stock-pill"
                  [class.out]="p.stock === 0"
                  [class.low]="p.stock > 0 && p.stock <= lowStock"
                  [class.ok]="p.stock > lowStock">
                  {{ p.stock === 0 ? 'Rupture' : p.stock <= lowStock ? p.stock + ' (faible)' : p.stock }}
                </span>
              </td>
            </ng-container>

            <ng-container matColumnDef="rating">
              <th mat-header-cell *matHeaderCellDef>Note</th>
              <td mat-cell *matCellDef="let p">
                <div class="p-rating">
                  <mat-icon aria-hidden="true">star</mat-icon>
                  {{ p.rating | number:'1.1-1' }}
                  <span>({{ p.reviewCount }})</span>
                </div>
              </td>
            </ng-container>

            <ng-container matColumnDef="status">
              <th mat-header-cell *matHeaderCellDef>Statut</th>
              <td mat-cell *matCellDef="let p">
                <span class="p-status" [class.active]="p.isActive">{{ p.isActive ? 'Actif' : 'Inactif' }}</span>
              </td>
            </ng-container>

            <ng-container matColumnDef="actions">
              <th mat-header-cell *matHeaderCellDef><span class="sr-only">Actions</span></th>
              <td mat-cell *matCellDef="let p">
                <div class="p-actions">
                  <a mat-icon-button [routerLink]="['/products', p.id]" matTooltip="Voir" class="p-act-view" [attr.aria-label]="'Voir ' + p.name">
                    <mat-icon>open_in_new</mat-icon>
                  </a>
                  <a mat-icon-button [routerLink]="['/vendor-dashboard/products', p.id, 'edit']" matTooltip="Modifier" class="p-act-edit" [attr.aria-label]="'Modifier ' + p.name">
                    <mat-icon>edit</mat-icon>
                  </a>
                  <button mat-icon-button type="button" [matMenuTriggerFor]="menu" class="p-act-more" [attr.aria-label]="'Plus d’actions pour ' + p.name">
                    <mat-icon>more_horiz</mat-icon>
                  </button>
                  <mat-menu #menu="matMenu">
                    <button mat-menu-item (click)="duplicateProduct(p)">
                      <mat-icon>content_copy</mat-icon> Dupliquer
                    </button>
                    <button mat-menu-item (click)="toggleProductStatus(p)">
                      <mat-icon>{{ p.isActive ? 'visibility_off' : 'visibility' }}</mat-icon>
                      {{ p.isActive ? 'Désactiver' : 'Activer' }}
                    </button>
                    <mat-divider></mat-divider>
                    <button mat-menu-item (click)="deleteProduct(p)" class="p-menu-delete">
                      <mat-icon>delete</mat-icon> Supprimer
                    </button>
                  </mat-menu>
                </div>
              </td>
            </ng-container>

            <tr mat-header-row *matHeaderRowDef="displayedColumns"></tr>
            <tr mat-row *matRowDef="let row; columns: displayedColumns;" class="p-row"
              [class.p-row-low]="row.stock <= lowStock"></tr>
          </table>
        }

        <mat-paginator [length]="total()" [pageIndex]="page() - 1" [pageSize]="size()"
          [pageSizeOptions]="[10, 20, 50, 100]" (page)="onPage($event)" showFirstLastButtons
          aria-label="Pagination des produits"></mat-paginator>
      </div>
  `,
  styles: [`

    /* Header */
    .p-header { display: flex; justify-content: space-between; align-items: flex-start; flex-wrap: wrap; gap: 12px; margin-bottom: 20px; }
    .p-title { font-size: 1.5rem; font-weight: 800; color: #0f172a; margin: 0; }
    .p-subtitle { font-size: 0.78rem; color: #94a3b8; margin: 4px 0 0; }
    .p-header-actions { display: flex; gap: 10px; align-items: center; }
    .p-btn-export { border-radius: 10px !important; font-weight: 500 !important; color: #475569 !important; border-color: #e2e8f0 !important; }
    .p-btn-add { border-radius: 10px !important; font-weight: 600 !important; }

    /* Stats */
    .p-stats { display: grid; grid-template-columns: repeat(4, 1fr); gap: 14px; margin-bottom: 20px; }
    .p-stat {
      background: white; border-radius: 12px; padding: 16px;
      display: flex; align-items: center; gap: 12px;
      border: 1px solid #f1f5f9;
      box-shadow: 0 1px 3px rgba(0,0,0,0.04);
    }
    .p-stat-icon {
      width: 40px; height: 40px; border-radius: 10px; flex-shrink: 0;
      display: flex; align-items: center; justify-content: center;
    }
    .p-stat-icon mat-icon { font-size: 20px; color: white; }
    .p-stat-icon.blue  { background: linear-gradient(135deg, #3b82f6, #1d4ed8); }
    .p-stat-icon.green { background: linear-gradient(135deg, #22c55e, #15803d); }
    .p-stat-icon.amber { background: linear-gradient(135deg, #f59e0b, #d97706); }
    .p-stat-icon.red   { background: linear-gradient(135deg, #f87171, #dc2626); }
    .p-stat-label { font-size: 0.7rem; font-weight: 600; color: #94a3b8; text-transform: uppercase; letter-spacing: 0.04em; }
    .p-stat-val { font-size: 1.4rem; font-weight: 800; color: #0f172a; line-height: 1; }

    /* Filters */
    .p-filters {
      display: flex; gap: 10px; align-items: center; flex-wrap: wrap;
      background: white; border-radius: 12px; padding: 12px 14px;
      border: 1px solid #f1f5f9; margin-bottom: 12px;
      box-shadow: 0 1px 3px rgba(0,0,0,0.04);
    }
    .p-search { display: flex; align-items: center; gap: 8px; flex: 1; min-width: 200px; }
    .p-search-icon { font-size: 18px; color: #94a3b8; flex-shrink: 0; }
    .p-search-input {
      flex: 1; border: none; outline: none;
      font-size: 0.875rem; color: #0f172a; background: transparent;
    }
    .p-search-input::placeholder { color: #cbd5e1; }
    .p-select {
      min-width: 150px; max-width: 180px;
      font-size: 0.82rem !important; color: #475569 !important;
    }

    /* Bulk bar */
    .p-bulk {
      display: flex; align-items: center; gap: 12px;
      background: #fff7ed; border: 1px solid #fed7aa; border-radius: 10px;
      padding: 10px 16px; margin-bottom: 12px; font-size: 0.85rem;
    }
    .p-bulk mat-icon { color: #f97316; font-size: 18px; }
    .p-bulk span { flex: 1; color: #7c2d12; }
    .p-bulk-delete {
      display: flex; align-items: center; gap: 4px;
      background: #dc2626; color: white; border: none; border-radius: 8px;
      padding: 6px 12px; font-size: 0.8rem; font-weight: 600; cursor: pointer;
    }
    .p-bulk-delete mat-icon { font-size: 16px; }
    .p-bulk-delete:hover { background: #b91c1c; }
    .p-bulk-cancel {
      background: white; color: #475569; border: 1px solid #e2e8f0;
      border-radius: 8px; padding: 6px 12px; font-size: 0.8rem; cursor: pointer;
    }
    .p-bulk-cancel:hover { background: #f8fafc; }

    /* Table */
    .p-table-wrap {
      background: white; border-radius: 14px; overflow: hidden;
      border: 1px solid #f1f5f9; box-shadow: 0 1px 3px rgba(0,0,0,0.04);
    }
    ::ng-deep .p-table-wrap table { width: 100%; }
    ::ng-deep .p-table-wrap .mat-mdc-header-row { background: #f8fafc; }
    ::ng-deep .p-table-wrap .mat-mdc-header-cell {
      font-size: 0.7rem; font-weight: 700; color: #94a3b8;
      text-transform: uppercase; letter-spacing: 0.06em;
      border-bottom: 1px solid #f1f5f9;
    }
    ::ng-deep .p-table-wrap .mat-mdc-cell { border-bottom: 1px solid #f8fafc; }
    .p-row { transition: background 0.15s; }
    .p-row:hover { background: #f8fafc !important; }

    .p-thumb { width: 44px; height: 44px; border-radius: 8px; overflow: hidden; border: 1px solid #f1f5f9; background: #f8fafc; }
    .p-thumb img { width: 100%; height: 100%; object-fit: cover; }
    .p-name { font-size: 0.88rem; font-weight: 700; color: #1e293b; }
    .p-cat { display: flex; align-items: center; gap: 3px; font-size: 0.7rem; color: #94a3b8; margin-top: 2px; }
    .p-cat mat-icon { font-size: 12px; width: 12px; }
    .p-price { font-size: 0.9rem; font-weight: 700; color: #0f172a; }
    .p-price span { font-size: 0.68rem; font-weight: 500; color: #94a3b8; }
    .p-compare { font-size: 0.7rem; color: #cbd5e1; text-decoration: line-through; }
    .p-stock-pill {
      display: inline-block; font-size: 0.72rem; font-weight: 700;
      padding: 3px 10px; border-radius: 20px;
    }
    .p-stock-pill.ok  { background: #dcfce7; color: #15803d; }
    .p-stock-pill.low { background: #fef3c7; color: #92400e; }
    .p-stock-pill.out { background: #fee2e2; color: #991b1b; }
    .p-rating { display: flex; align-items: center; gap: 3px; font-size: 0.82rem; font-weight: 600; color: #0f172a; }
    .p-rating mat-icon { font-size: 15px; color: #f59e0b; }
    .p-rating span { font-size: 0.7rem; color: #94a3b8; font-weight: 400; }
    .p-status {
      display: inline-block; font-size: 0.72rem; font-weight: 700;
      padding: 3px 10px; border-radius: 20px;
      background: #f1f5f9; color: #64748b;
    }
    .p-status.active { background: #dcfce7; color: #15803d; }
    .p-actions { display: flex; align-items: center; }
    .p-act-view  { color: #94a3b8 !important; } .p-act-view:hover  { color: #3b82f6 !important; }
    .p-act-edit  { color: #94a3b8 !important; } .p-act-edit:hover  { color: #22c55e !important; }
    .p-act-more  { color: #94a3b8 !important; } .p-act-more:hover  { color: #0f172a !important; }
    .p-menu-delete { color: #dc2626 !important; }

    .p-empty { display: flex; flex-direction: column; align-items: center; gap: 8px; padding: 48px; color: #cbd5e1; }
    .p-empty mat-icon { font-size: 40px; }
    .p-empty p { font-size: 0.9rem; font-weight: 600; color: #94a3b8; margin: 0; }
    .p-empty span { font-size: 0.78rem; color: #cbd5e1; }

    /* Responsive */
    @media (max-width: 900px) { .p-stats { grid-template-columns: repeat(2,1fr); } }
    @media (max-width: 600px) {
      .p-stats { grid-template-columns: repeat(2,1fr); }
      .p-filters { flex-direction: column; align-items: stretch; }
      .p-select { max-width: 100%; }
    }

    .sr-only { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
    .p-thumb { display: flex; align-items: center; justify-content: center; }
    .p-thumb-empty { color: #cbd5e1; font-size: 20px; }
    .p-row-low { background: var(--warning-soft); }
    .p-bulk-delete:disabled { opacity: 0.6; cursor: not-allowed; }
  `]
})
export class VendorProductsComponent implements OnInit {
  private readonly productService = inject(ProductService);
  private readonly statisticsService = inject(StatisticsService);
  private readonly notification = inject(NotificationService);
  private readonly dialog = inject(MatDialog);
  private readonly destroyRef = inject(DestroyRef);

  readonly displayedColumns = ['select', 'image', 'name', 'price', 'stock', 'rating', 'status', 'actions'];
  readonly sortOptions = SORT_OPTIONS;
  readonly lowStock = LOW_STOCK_THRESHOLD;

  readonly products = signal<Product[]>([]);
  readonly total = signal(0);
  readonly page = signal(1);
  readonly size = signal(20);
  readonly sort = signal<ProductSort>('newest');
  readonly isLoading = signal(true);
  readonly hasError = signal(false);
  readonly busy = signal(false);
  readonly counts = signal<ProductCounts | null>(null);
  readonly selectedIds = signal<ReadonlySet<number>>(new Set());
  readonly allSelected = computed(() =>
    this.products().length > 0 && this.products().every(p => this.selectedIds().has(p.id)));

  readonly searchControl = new FormControl('', { nonNullable: true });
  private readonly reload$ = new Subject<void>();

  ngOnInit(): void {
    this.reload$.pipe(
      tap(() => {
        this.isLoading.set(true);
        this.hasError.set(false);
      }),
      switchMap(() => this.productService.getMyProducts({
        page: this.page(),
        size: this.size(),
        q: this.searchControl.value.trim() || undefined,
        sort: this.sort()
      }).pipe(
        catchError(() => {
          this.hasError.set(true);
          this.isLoading.set(false);
          return EMPTY;
        })
      )),
      takeUntilDestroyed(this.destroyRef)
    ).subscribe((result: Page<Product>) => {
      this.products.set(result.items);
      this.total.set(result.total);
      this.isLoading.set(false);
      // Ne garder sélectionnés que les produits encore affichés.
      const visible = new Set(result.items.map(p => p.id));
      this.selectedIds.update(ids => new Set([...ids].filter(id => visible.has(id))));
    });

    this.searchControl.valueChanges.pipe(
      debounceTime(300),
      distinctUntilChanged(),
      takeUntilDestroyed(this.destroyRef)
    ).subscribe(() => {
      this.page.set(1);
      this.reload();
    });

    this.reload();
  }

  reload(): void {
    this.reload$.next();
    this.loadCounts();
  }

  private loadCounts(): void {
    this.statisticsService.getMyVendorStats().pipe(
      catchError(() => EMPTY),
      takeUntilDestroyed(this.destroyRef)
    ).subscribe(stats => this.counts.set(stats.products));
  }

  onSort(sort: ProductSort): void {
    this.sort.set(sort);
    this.page.set(1);
    this.reload$.next();
  }

  onPage(event: PageEvent): void {
    this.page.set(event.pageIndex + 1);
    this.size.set(event.pageSize);
    this.reload$.next();
  }

  // ── Sélection ────────────────────────────────────────────────────────────
  toggleRow(product: Product): void {
    this.selectedIds.update(ids => {
      const next = new Set(ids);
      if (next.has(product.id)) next.delete(product.id); else next.add(product.id);
      return next;
    });
  }

  toggleAllRows(): void {
    this.selectedIds.set(this.allSelected() ? new Set() : new Set(this.products().map(p => p.id)));
  }

  clearSelection(): void {
    this.selectedIds.set(new Set());
  }

  // ── Actions ──────────────────────────────────────────────────────────────
  private confirm(data: ConfirmDialogData) {
    return this.dialog.open(ConfirmDialogComponent, { data, width: '400px' }).afterClosed().pipe(
      filter((confirmed: unknown) => confirmed === true)
    );
  }

  deleteProduct(product: Product): void {
    this.confirm({
      title: 'Supprimer le produit',
      message: `Supprimer « ${product.name} » ? Cette action est irréversible.`,
      confirmText: 'Supprimer',
      icon: 'delete_forever'
    }).pipe(
      switchMap(() => this.productService.deleteProduct(product.id)),
      takeUntilDestroyed(this.destroyRef)
    ).subscribe(() => {
      this.notification.success('Produit supprimé');
      this.reload();
    });
  }

  bulkDelete(): void {
    const ids = [...this.selectedIds()];
    if (ids.length === 0) return;
    this.confirm({
      title: `Supprimer ${ids.length} produit(s)`,
      message: `Supprimer les ${ids.length} produit(s) sélectionné(s) ? Cette action est irréversible.`,
      confirmText: 'Supprimer',
      icon: 'delete_forever'
    }).pipe(
      tap(() => this.busy.set(true)),
      switchMap(() => forkJoin(ids.map(id => this.productService.deleteProduct(id)))),
      takeUntilDestroyed(this.destroyRef)
    ).subscribe({
      next: () => {
        this.busy.set(false);
        this.notification.success(`${ids.length} produit(s) supprimé(s)`);
        this.clearSelection();
        this.reload();
      },
      error: () => {
        // Une partie a pu être supprimée : on resynchronise la liste.
        this.busy.set(false);
        this.reload();
      }
    });
  }

  duplicateProduct(product: Product): void {
    const copy: ProductInput = {
      name: `${product.name} (copie)`.slice(0, 200),
      description: product.description,
      categoryId: product.categoryId,
      subCategory: product.subCategory,
      price: product.price,
      compareAtPrice: product.compareAtPrice,
      unit: product.unit,
      images: [...product.images],
      stock: product.stock,
      minOrder: product.minOrder,
      maxOrder: product.maxOrder,
      tags: [...product.tags],
      attributes: { ...product.attributes },
      isActive: false
    };
    if (copy.categoryId == null) copy.category = product.category;
    this.productService.createProduct(copy).pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => {
      this.notification.success(`« ${product.name} » dupliqué (inactif)`);
      this.reload();
    });
  }

  toggleProductStatus(product: Product): void {
    const isActive = !product.isActive;
    this.productService.updateProduct(product.id, { isActive }).pipe(takeUntilDestroyed(this.destroyRef)).subscribe(updated => {
      this.products.update(list => list.map(p => p.id === updated.id ? updated : p));
      this.notification.success(`Produit ${isActive ? 'activé' : 'désactivé'}`);
      this.loadCounts();
    });
  }

  /** Export CSV des produits affichés (page courante), généré côté client. */
  exportProducts(): void {
    const escape = (v: string | number) => `"${String(v).replace(/"/g, '""')}"`;
    const headers = ['Nom', 'Catégorie', 'Prix (FCFA)', 'Unité', 'Stock', 'Note', 'Statut'];
    const rows = this.products().map(p => [
      p.name, p.category, p.price, p.unit, p.stock, p.rating, p.isActive ? 'Actif' : 'Inactif'
    ].map(escape).join(','));
    const csv = [headers.map(escape).join(','), ...rows].join('\n');
    const blob = new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `produits-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }
}
