import { Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatPaginatorModule, PageEvent } from '@angular/material/paginator';
import { MatMenuModule } from '@angular/material/menu';
import { MatDialog, MatDialogModule } from '@angular/material/dialog';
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
import { ErrorStateComponent } from '@shared/components/error-state/error-state.component';
import { EmptyStateComponent } from '@shared/components/empty-state/empty-state.component';
import { ThumbDirective } from '@shared/utils/thumb.directive';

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
        ThumbDirective,
    CommonModule, RouterLink, ReactiveFormsModule,
    MatButtonModule, MatIconModule, MatPaginatorModule, MatMenuModule,
    MatDialogModule, MatCheckboxModule, MatTooltipModule, MatDividerModule,
ErrorStateComponent, EmptyStateComponent
  ],
  template: `
    <header class="page-header animate-in">
      <div>
        <span class="eyebrow">Catalogue de la boutique</span>
        <h1>Mes produits</h1>
        <p class="page-subtitle">{{ total() }} produit(s) dans votre catalogue</p>
      </div>
      <div class="bo-page-actions">
        <button type="button" class="btn btn-outline" (click)="exportProducts()" [disabled]="products().length === 0">
          <mat-icon aria-hidden="true">file_download</mat-icon> Exporter CSV
        </button>
        <a class="btn btn-accent" routerLink="/vendor-dashboard/products/new">
          <mat-icon aria-hidden="true">add</mat-icon> Nouveau produit
        </a>
      </div>
    </header>

    <div class="bo-stack">
      @if (counts(); as c) {
        <ul class="bo-kpis stagger" aria-label="Synthèse du catalogue">
          <li class="bo-kpi">
            <span class="bo-kpi-icon" data-tone="info" aria-hidden="true"><mat-icon>inventory_2</mat-icon></span>
            <div class="bo-kpi-body"><span class="bo-kpi-label">Total</span><span class="bo-kpi-value">{{ c.total }}</span></div>
          </li>
          <li class="bo-kpi">
            <span class="bo-kpi-icon" aria-hidden="true"><mat-icon>check_circle</mat-icon></span>
            <div class="bo-kpi-body"><span class="bo-kpi-label">Actifs</span><span class="bo-kpi-value">{{ c.active }}</span></div>
          </li>
          <li class="bo-kpi">
            <span class="bo-kpi-icon" data-tone="warning" aria-hidden="true"><mat-icon>warning</mat-icon></span>
            <div class="bo-kpi-body"><span class="bo-kpi-label">Stock faible</span><span class="bo-kpi-value">{{ c.lowStock }}</span></div>
          </li>
          <li class="bo-kpi">
            <span class="bo-kpi-icon" data-tone="danger" aria-hidden="true"><mat-icon>remove_shopping_cart</mat-icon></span>
            <div class="bo-kpi-body"><span class="bo-kpi-label">En rupture</span><span class="bo-kpi-value">{{ c.outOfStock }}</span></div>
          </li>
        </ul>
      }

      <div class="bo-toolbar" role="search">
        <label class="bo-search">
          <span class="sr-only">Rechercher un produit</span>
          <mat-icon aria-hidden="true">search</mat-icon>
          <input type="search" [formControl]="searchControl" placeholder="Rechercher un produit…">
        </label>
        <label class="sr-only" for="vp-sort">Trier par</label>
        <select id="vp-sort" class="bo-select" [value]="sort()" (change)="onSort($any($event.target).value)">
          @for (o of sortOptions; track o.value) { <option [value]="o.value">{{ o.label }}</option> }
        </select>
        @if (products().length > 0) {
          <mat-checkbox class="vp-select-all" (change)="toggleAllRows()" [checked]="allSelected()"
            [indeterminate]="selectedIds().size > 0 && !allSelected()">Tout sélectionner</mat-checkbox>
        }
      </div>

      @if (selectedIds().size > 0) {
        <div class="bo-alert animate-in" data-tone="accent" role="status">
          <mat-icon aria-hidden="true">check_box</mat-icon>
          <p><strong>{{ selectedIds().size }} produit(s) sélectionné(s)</strong></p>
          <div class="bo-alert-actions">
            <button type="button" class="btn btn-ghost btn-sm" (click)="clearSelection()">Annuler</button>
            <button type="button" class="btn btn-danger btn-sm" (click)="bulkDelete()" [disabled]="busy()">
              <mat-icon aria-hidden="true">delete</mat-icon> Supprimer
            </button>
          </div>
        </div>
      }

      <div aria-live="polite">
        @if (isLoading()) {
          <div class="bo-skeleton-list" aria-busy="true" aria-label="Chargement des produits">
            @for (i of [1, 2, 3, 4, 5]; track i) { <div class="skeleton"></div> }
          </div>
        } @else if (hasError()) {
          <app-error-state message="Impossible de charger vos produits." (retry)="reload()"></app-error-state>
        } @else if (products().length === 0) {
          <app-empty-state icon="inventory_2" title="Aucun produit trouvé"
            [description]="searchControl.value ? 'Modifiez votre recherche.' : 'Ajoutez votre premier produit.'"
            actionLabel="Nouveau produit" actionIcon="add" actionRoute="/vendor-dashboard/products/new"
            iconColor="var(--primary)" iconBackground="var(--primary-tint)"></app-empty-state>
        } @else {
          <div class="bo-table-card">
            <div class="bo-table-wrap">
              <table class="bo-table">
                <caption class="sr-only">Produits du catalogue</caption>
                <thead>
                  <tr>
                    <th scope="col" class="bo-td-check">
                      <mat-checkbox (change)="toggleAllRows()" [checked]="allSelected()"
                        [indeterminate]="selectedIds().size > 0 && !allSelected()" aria-label="Tout sélectionner"></mat-checkbox>
                    </th>
                    <th scope="col">Produit</th>
                    <th scope="col">Prix</th>
                    <th scope="col">Stock</th>
                    <th scope="col">Note</th>
                    <th scope="col">Statut</th>
                    <th scope="col"><span class="sr-only">Actions</span></th>
                  </tr>
                </thead>
                <tbody class="stagger">
                  @for (p of products(); track p.id) {
                    <tr [class.is-selected]="selectedIds().has(p.id)" [class.is-warn]="p.stock <= lowStock">
                      <td class="bo-td-check">
                        <mat-checkbox (change)="toggleRow(p)" [checked]="selectedIds().has(p.id)"
                          [aria-label]="'Sélectionner ' + p.name"></mat-checkbox>
                      </td>
                      <td class="bo-td-main">
                        <div class="bo-cell-main">
                          <span class="bo-thumb">
                            @if (p.images[0]) { <img [appThumb]="p.images[0]" alt="" loading="lazy" width="52" height="52"> }
                            @else { <mat-icon aria-hidden="true">image</mat-icon> }
                          </span>
                          <span class="bo-cell-text">
                            <span class="bo-cell-title">{{ p.name }}</span>
                            <span class="bo-cell-sub">{{ p.category || 'Sans catégorie' }}</span>
                          </span>
                        </div>
                      </td>
                      <td data-label="Prix">
                        <span>
                          <span class="price">{{ p.price | number:'1.0-0' }}<span class="currency">FCFA / {{ p.unit }}</span></span>
                          @if (p.compareAtPrice) { <span class="price-compare vp-compare">{{ p.compareAtPrice | number:'1.0-0' }}</span> }
                        </span>
                      </td>
                      <td data-label="Stock">
                        @if (p.stock === 0) { <span class="badge badge-danger">Rupture</span> }
                        @else if (p.stock <= lowStock) { <span class="badge badge-warning">{{ p.stock }} · faible</span> }
                        @else { <span class="badge badge-success">{{ p.stock }}</span> }
                      </td>
                      <td data-label="Note">
                        <span class="vp-rating">
                          <mat-icon aria-hidden="true">star</mat-icon>{{ p.rating | number:'1.1-1' }}
                          <span class="bo-cell-sub">({{ p.reviewCount }} avis)</span>
                        </span>
                      </td>
                      <td data-label="Statut">
                        <span class="badge" [class.badge-success]="p.isActive">{{ p.isActive ? 'Actif' : 'Inactif' }}</span>
                      </td>
                      <td class="bo-td-actions">
                        <span class="bo-actions">
                          <a mat-icon-button [routerLink]="['/products', p.id]" matTooltip="Voir la fiche" [attr.aria-label]="'Voir ' + p.name">
                            <mat-icon>open_in_new</mat-icon>
                          </a>
                          <a mat-icon-button [routerLink]="['/vendor-dashboard/products', p.id, 'edit']" matTooltip="Modifier" [attr.aria-label]="'Modifier ' + p.name">
                            <mat-icon>edit</mat-icon>
                          </a>
                          <button mat-icon-button type="button" [matMenuTriggerFor]="menu" [attr.aria-label]="'Plus d’actions pour ' + p.name">
                            <mat-icon>more_vert</mat-icon>
                          </button>
                        </span>
                        <mat-menu #menu="matMenu">
                          <button mat-menu-item (click)="duplicateProduct(p)">
                            <mat-icon>content_copy</mat-icon> Dupliquer
                          </button>
                          <button mat-menu-item (click)="toggleProductStatus(p)">
                            <mat-icon>{{ p.isActive ? 'visibility_off' : 'visibility' }}</mat-icon>
                            {{ p.isActive ? 'Désactiver' : 'Activer' }}
                          </button>
                          <mat-divider></mat-divider>
                          <button mat-menu-item class="bo-danger-item" (click)="deleteProduct(p)">
                            <mat-icon>delete</mat-icon> Supprimer…
                          </button>
                        </mat-menu>
                      </td>
                    </tr>
                  }
                </tbody>
              </table>
            </div>
          </div>
        }
      </div>

      <div class="bo-table-foot">
        <mat-paginator [length]="total()" [pageIndex]="page() - 1" [pageSize]="size()"
          [pageSizeOptions]="[10, 20, 50, 100]" (page)="onPage($event)" showFirstLastButtons
          aria-label="Pagination des produits"></mat-paginator>
      </div>
    </div>
  `,
  styles: [`
    .vp-compare { margin-left: var(--space-2); }
    .vp-rating { display: inline-flex; align-items: center; gap: 4px; color: var(--text); font-weight: 600; }
    .vp-rating .mat-icon { font-size: 18px; width: 18px; height: 18px; color: var(--gold); }
    @media (min-width: 1024px) { .vp-select-all { display: none; } }
  `]
})
export class VendorProductsComponent implements OnInit {
  private readonly productService = inject(ProductService);
  private readonly statisticsService = inject(StatisticsService);
  private readonly notification = inject(NotificationService);
  private readonly dialog = inject(MatDialog);
  private readonly destroyRef = inject(DestroyRef);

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
