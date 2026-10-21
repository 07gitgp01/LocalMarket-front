import { Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { takeUntilDestroyed, toObservable, toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { Observable, catchError, debounceTime, distinctUntilChanged, filter, forkJoin, map, of, switchMap, tap } from 'rxjs';
import { MatTableModule } from '@angular/material/table';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { MatMenuModule } from '@angular/material/menu';
import { MatCardModule } from '@angular/material/card';
import { MatTooltipModule } from '@angular/material/tooltip';
import { MatDialog } from '@angular/material/dialog';
import { MatDividerModule } from '@angular/material/divider';
import { MatPaginatorModule, PageEvent } from '@angular/material/paginator';

import { VendorService } from '@core/services/vendor.service';
import { RegionService } from '@core/services/region.service';
import { NotificationService } from '@core/services/notification.service';
import { Vendor, VendorFilters, VendorStatus } from '@shared/models/product.model';
import { Region } from '@shared/models/region.model';
import { Page } from '@shared/models/common.model';
import { LoadingSpinnerComponent } from '@shared/components/loading-spinner/loading-spinner.component';
import { EmptyStateComponent } from '@shared/components/empty-state/empty-state.component';
import { ErrorStateComponent } from '@shared/components/error-state/error-state.component';
import { ConfirmDialogComponent, ConfirmDialogData } from '@shared/components/confirm-dialog/confirm-dialog.component';
import { ReasonDialogComponent, ReasonDialogData } from '../../shared/reason-dialog.component';

type VendorSort = NonNullable<VendorFilters['sort']>;

const VENDOR_STATUSES: VendorStatus[] = ['pending', 'active', 'suspended', 'rejected'];

const STATUS_LABELS: Record<VendorStatus, string> = {
  pending: 'En attente',
  active: 'Active',
  suspended: 'Suspendue',
  rejected: 'Rejetée'
};

interface VendorQuery {
  page: number;
  size: number;
  status: VendorStatus | '';
  q: string;
  regionId: number | null;
  sort: VendorSort;
  reload: number;
}

type LoadState = { kind: 'loading' } | { kind: 'error' } | { kind: 'loaded'; page: Page<Vendor> };

interface VendorCounts {
  total: number;
  pending: number;
  active: number;
  suspended: number;
  rejected: number;
}

@Component({
  selector: 'app-vendor-list',
  standalone: true,
  imports: [
    CommonModule,
    RouterLink,
    ReactiveFormsModule,
    MatTableModule,
    MatButtonModule,
    MatIconModule,
    MatFormFieldModule,
    MatInputModule,
    MatSelectModule,
    MatMenuModule,
    MatCardModule,
    MatTooltipModule,
    MatDividerModule,
    MatPaginatorModule,
    LoadingSpinnerComponent,
    EmptyStateComponent,
    ErrorStateComponent
  ],
  template: `
    <div class="vendor-list-page">
      <!-- Header -->
      <div class="page-header">
        <div>
          <h1>Gestion des Vendeurs</h1>
          <p class="text-gray-600">Gérez et supervisez tous les vendeurs de la plateforme</p>
        </div>
        <button mat-raised-button color="primary" (click)="setStatus('pending')">
          <mat-icon>pending_actions</mat-icon>
          Vendeurs en attente ({{ counts()?.pending ?? 0 }})
        </button>
      </div>

      <!-- Stats Cards -->
      @if (counts(); as c) {
        <div class="stats-grid">
          <mat-card class="stat-card">
            <div class="stat-icon blue"><mat-icon>store</mat-icon></div>
            <div class="stat-content">
              <p class="stat-label">Total Vendeurs</p>
              <h3 class="stat-value">{{ c.total | number }}</h3>
            </div>
          </mat-card>

          <mat-card class="stat-card">
            <div class="stat-icon green"><mat-icon>check_circle</mat-icon></div>
            <div class="stat-content">
              <p class="stat-label">Actives</p>
              <h3 class="stat-value">{{ c.active | number }}</h3>
              <p class="stat-change">{{ c.total ? ((c.active / c.total) * 100 | number:'1.0-0') : 0 }}% du total</p>
            </div>
          </mat-card>

          <mat-card class="stat-card">
            <div class="stat-icon orange"><mat-icon>hourglass_empty</mat-icon></div>
            <div class="stat-content">
              <p class="stat-label">En attente</p>
              <h3 class="stat-value">{{ c.pending | number }}</h3>
              <p class="stat-change">À examiner</p>
            </div>
          </mat-card>

          <mat-card class="stat-card">
            <div class="stat-icon purple"><mat-icon>block</mat-icon></div>
            <div class="stat-content">
              <p class="stat-label">Suspendues / rejetées</p>
              <h3 class="stat-value">{{ c.suspended | number }} / {{ c.rejected | number }}</h3>
            </div>
          </mat-card>
        </div>
      }

      <!-- Filters -->
      <mat-card class="filters-card">
        <div class="filters-row">
          <mat-form-field appearance="outline" class="search-field">
            <mat-label>Rechercher</mat-label>
            <input matInput [formControl]="searchControl" placeholder="Nom de boutique...">
            <mat-icon matPrefix>search</mat-icon>
          </mat-form-field>

          <mat-form-field appearance="outline">
            <mat-label>Statut</mat-label>
            <mat-select [value]="query().status" (selectionChange)="setStatus($event.value)">
              <mat-option value="">Tous</mat-option>
              @for (s of statuses; track s) {
                <mat-option [value]="s">{{ statusLabels[s] }}</mat-option>
              }
            </mat-select>
          </mat-form-field>

          <mat-form-field appearance="outline">
            <mat-label>Région</mat-label>
            <mat-select [value]="query().regionId" (selectionChange)="setRegion($event.value)">
              <mat-option [value]="null">Toutes</mat-option>
              @for (region of regions(); track region.id) {
                <mat-option [value]="region.id">{{ region.name }}</mat-option>
              }
            </mat-select>
          </mat-form-field>

          <mat-form-field appearance="outline">
            <mat-label>Trier par</mat-label>
            <mat-select [value]="query().sort" (selectionChange)="setSort($event.value)">
              <mat-option value="date">Date d'inscription</mat-option>
              <mat-option value="name">Nom</mat-option>
              <mat-option value="rating">Note</mat-option>
              <mat-option value="products">Produits</mat-option>
            </mat-select>
          </mat-form-field>

          <button mat-stroked-button (click)="resetFilters()">
            <mat-icon>clear</mat-icon>
            Réinitialiser
          </button>

          <button mat-stroked-button (click)="exportVendors()" [disabled]="vendors().length === 0">
            <mat-icon>download</mat-icon>
            Exporter (CSV)
          </button>
        </div>
      </mat-card>

      @switch (state().kind) {
        @case ('loading') {
          <app-loading-spinner message="Chargement des vendeurs..."></app-loading-spinner>
        }
        @case ('error') {
          <app-error-state message="Impossible de charger les vendeurs." (retry)="refresh()"></app-error-state>
        }
        @default {
          <mat-card class="table-card">
            <div class="table-header">
              <h3>Liste des Vendeurs ({{ total() | number }})</h3>
            </div>

            @if (vendors().length === 0) {
              <app-empty-state [compact]="true" icon="store_mall_directory" title="Aucun vendeur trouvé"
                description="Essayez de modifier vos filtres de recherche"></app-empty-state>
            } @else {
              <div class="table-container">
                <table mat-table [dataSource]="vendors()" class="vendors-table">
                  <!-- Vendor Column -->
                  <ng-container matColumnDef="vendor">
                    <th mat-header-cell *matHeaderCellDef>Vendeur</th>
                    <td mat-cell *matCellDef="let vendor">
                      <div class="vendor-cell">
                        <img [src]="vendor.logo || avatarFor(vendor)" [alt]="'Logo de ' + vendor.shopName" class="vendor-avatar">
                        <div>
                          <a class="vendor-name" [routerLink]="['/vendors', vendor.id]">{{ vendor.shopName }}</a>
                          <div class="vendor-email">{{ vendor.category }}</div>
                        </div>
                      </div>
                    </td>
                  </ng-container>

                  <!-- Contact Column -->
                  <ng-container matColumnDef="contact">
                    <th mat-header-cell *matHeaderCellDef>Contact</th>
                    <td mat-cell *matCellDef="let vendor">
                      <div class="contact-cell">
                        <div><mat-icon class="small-icon" aria-hidden="true">email</mat-icon> {{ vendor.contact?.email || '—' }}</div>
                        <div><mat-icon class="small-icon" aria-hidden="true">phone</mat-icon> {{ vendor.contact?.phone || '—' }}</div>
                        <div><mat-icon class="small-icon" aria-hidden="true">place</mat-icon> {{ vendor.location?.city }}{{ vendor.location?.region ? ', ' + vendor.location.region : '' }}</div>
                      </div>
                    </td>
                  </ng-container>

                  <!-- Status Column -->
                  <ng-container matColumnDef="status">
                    <th mat-header-cell *matHeaderCellDef>Statut</th>
                    <td mat-cell *matCellDef="let vendor">
                      <span class="status-pill" [ngClass]="'status-' + vendor.status">{{ statusLabels[asVendor(vendor).status] }}</span>
                      @if (vendor.status === 'rejected' && vendor.rejectionReason) {
                        <div class="reason">{{ vendor.rejectionReason }}</div>
                      }
                      @if (vendor.status === 'suspended' && vendor.suspensionReason) {
                        <div class="reason">{{ vendor.suspensionReason }}</div>
                      }
                    </td>
                  </ng-container>

                  <!-- Products Column -->
                  <ng-container matColumnDef="products">
                    <th mat-header-cell *matHeaderCellDef>Produits</th>
                    <td mat-cell *matCellDef="let vendor">
                      <a class="products-cell" routerLink="/admin/products" [queryParams]="{ vendorId: vendor.id }">
                        <strong>{{ vendor.productCount | number }}</strong>
                        <span class="text-gray-500">produits</span>
                      </a>
                    </td>
                  </ng-container>

                  <!-- Rating Column -->
                  <ng-container matColumnDef="rating">
                    <th mat-header-cell *matHeaderCellDef>Note</th>
                    <td mat-cell *matCellDef="let vendor">
                      <strong>{{ vendor.rating | number:'1.1-1' }}</strong>
                      <span class="text-gray-500"> ({{ vendor.reviewCount }})</span>
                    </td>
                  </ng-container>

                  <!-- Date Column -->
                  <ng-container matColumnDef="date">
                    <th mat-header-cell *matHeaderCellDef>Inscription</th>
                    <td mat-cell *matCellDef="let vendor">
                      {{ vendor.createdAt | date:'dd/MM/yyyy' }}
                    </td>
                  </ng-container>

                  <!-- Actions Column -->
                  <ng-container matColumnDef="actions">
                    <th mat-header-cell *matHeaderCellDef>Actions</th>
                    <td mat-cell *matCellDef="let vendor">
                      @if (vendor.status === 'pending') {
                        <button mat-icon-button color="primary" (click)="approveVendor(vendor)" [disabled]="busyId() === vendor.id"
                          matTooltip="Approuver" [attr.aria-label]="'Approuver ' + vendor.shopName">
                          <mat-icon>check_circle</mat-icon>
                        </button>
                      }
                      <button mat-icon-button [matMenuTriggerFor]="menu" [disabled]="busyId() === vendor.id"
                        [attr.aria-label]="'Actions pour ' + vendor.shopName">
                        <mat-icon>more_vert</mat-icon>
                      </button>
                      <mat-menu #menu="matMenu">
                        <a mat-menu-item [routerLink]="['/vendors', vendor.id]">
                          <mat-icon>visibility</mat-icon>
                          <span>Voir la boutique</span>
                        </a>
                        @if (vendor.status === 'pending') {
                          <button mat-menu-item (click)="approveVendor(vendor)">
                            <mat-icon>check_circle</mat-icon>
                            <span>Approuver</span>
                          </button>
                          <button mat-menu-item (click)="rejectVendor(vendor)">
                            <mat-icon>cancel</mat-icon>
                            <span>Rejeter…</span>
                          </button>
                        }
                        @if (vendor.status === 'active') {
                          <button mat-menu-item (click)="suspendVendor(vendor)">
                            <mat-icon>block</mat-icon>
                            <span>Suspendre…</span>
                          </button>
                        }
                        @if (vendor.status === 'suspended' || vendor.status === 'rejected') {
                          <button mat-menu-item (click)="reactivateVendor(vendor)">
                            <mat-icon>check_circle</mat-icon>
                            <span>Réactiver</span>
                          </button>
                        }
                        <mat-divider></mat-divider>
                        <button mat-menu-item (click)="deleteVendor(vendor)" class="danger">
                          <mat-icon>delete</mat-icon>
                          <span>Supprimer</span>
                        </button>
                      </mat-menu>
                    </td>
                  </ng-container>

                  <tr mat-header-row *matHeaderRowDef="displayedColumns"></tr>
                  <tr mat-row *matRowDef="let row; columns: displayedColumns;"></tr>
                </table>
              </div>
              <mat-paginator
                [length]="total()"
                [pageIndex]="query().page - 1"
                [pageSize]="query().size"
                [pageSizeOptions]="[10, 20, 50, 100]"
                (page)="onPage($event)"
                aria-label="Pagination des vendeurs">
              </mat-paginator>
            }
          </mat-card>
        }
      }
    </div>
  `,
  styles: [`
    .vendor-list-page {
      padding: 2rem;
      max-width: 1400px;
      margin: 0 auto;
    }

    .page-header {
      display: flex;
      justify-content: space-between;
      align-items: center;
      margin-bottom: 2rem;
    }

    .page-header h1 {
      font-size: 2rem;
      font-weight: 700;
      margin: 0 0 0.5rem 0;
      color: #1f2937;
    }

    /* Stats Grid */
    .stats-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(250px, 1fr));
      gap: 1.5rem;
      margin-bottom: 2rem;
    }

    .stat-card {
      display: flex;
      gap: 1rem;
      padding: 1.5rem !important;
    }

    .stat-icon {
      width: 56px;
      height: 56px;
      border-radius: 12px;
      display: flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
    }

    .stat-icon mat-icon {
      font-size: 28px;
      width: 28px;
      height: 28px;
    }

    .stat-icon.blue { background: #dbeafe; color: #3b82f6; }
    .stat-icon.green { background: #d1fae5; color: #10b981; }
    .stat-icon.orange { background: #fed7aa; color: #f97316; }
    .stat-icon.purple { background: #e9d5ff; color: #a855f7; }

    .stat-content {
      flex: 1;
    }

    .stat-label {
      font-size: 0.875rem;
      color: #6b7280;
      margin: 0 0 0.5rem 0;
    }

    .stat-value {
      font-size: 1.875rem;
      font-weight: 700;
      margin: 0 0 0.25rem 0;
      color: #1f2937;
    }

    .stat-change {
      font-size: 0.875rem;
      color: #6b7280;
      margin: 0;
    }

    .stat-change.positive {
      color: #10b981;
    }

    /* Filters */
    .filters-card {
      margin-bottom: 2rem;
      padding: 1.5rem !important;
    }

    .filters-row {
      display: flex;
      gap: 1rem;
      flex-wrap: wrap;
      align-items: center;
    }

    .search-field {
      flex: 1;
      min-width: 250px;
    }

    /* Table */
    .table-card {
      padding: 0 !important;
      overflow: hidden;
    }

    .table-header {
      padding: 1.5rem;
      border-bottom: 1px solid #e5e7eb;
      display: flex;
      justify-content: space-between;
      align-items: center;
    }

    .table-header h3 {
      margin: 0;
      font-size: 1.25rem;
      font-weight: 600;
    }

    .table-container {
      overflow-x: auto;
    }

    .vendors-table {
      width: 100%;
    }

    .vendor-cell {
      display: flex;
      align-items: center;
      gap: 0.75rem;
    }

    .vendor-avatar {
      width: 40px;
      height: 40px;
      border-radius: 8px;
      object-fit: cover;
    }

    .vendor-name {
      font-weight: 600;
      color: #1f2937;
    }

    .vendor-email {
      font-size: 0.875rem;
      color: #6b7280;
    }

    .contact-cell {
      display: flex;
      flex-direction: column;
      gap: 0.25rem;
      font-size: 0.875rem;
    }

    .contact-cell div {
      display: flex;
      align-items: center;
      gap: 0.5rem;
    }

    .small-icon {
      font-size: 16px;
      width: 16px;
      height: 16px;
      color: #9ca3af;
    }

    .products-cell {
      display: flex;
      flex-direction: column;
    }

    a.vendor-name { text-decoration: none; display: block; }
    a.vendor-name:hover { text-decoration: underline; }
    a.products-cell { color: inherit; text-decoration: none; }
    a.products-cell:hover strong { text-decoration: underline; }

    .status-pill {
      display: inline-block;
      padding: 0.25rem 0.625rem;
      border-radius: 999px;
      font-size: 0.75rem;
      font-weight: 600;
    }
    .status-pill.status-active { background: #d1fae5; color: #065f46; }
    .status-pill.status-pending { background: #fed7aa; color: #9a3412; }
    .status-pill.status-suspended { background: #fee2e2; color: #991b1b; }
    .status-pill.status-rejected { background: #f3f4f6; color: #4b5563; }

    .reason {
      margin-top: 0.25rem;
      font-size: 0.75rem;
      color: #6b7280;
      max-width: 220px;
    }

    .danger { color: var(--danger); }
`]
})
export class AdminVendorListComponent {
  private readonly vendorService = inject(VendorService);
  private readonly regionService = inject(RegionService);
  private readonly notifications = inject(NotificationService);
  private readonly dialog = inject(MatDialog);
  private readonly route = inject(ActivatedRoute);
  private readonly destroyRef = inject(DestroyRef);

  readonly statuses = VENDOR_STATUSES;
  readonly statusLabels = STATUS_LABELS;
  readonly displayedColumns = ['vendor', 'contact', 'status', 'products', 'rating', 'date', 'actions'];

  readonly searchControl = new FormControl('', { nonNullable: true });

  readonly query = signal<VendorQuery>({
    page: 1,
    size: 20,
    status: this.parseStatus(this.route.snapshot.queryParamMap.get('status')),
    q: '',
    regionId: this.parseRegionId(this.route.snapshot.queryParamMap.get('regionId')),
    sort: 'date',
    reload: 0
  });
  readonly state = signal<LoadState>({ kind: 'loading' });
  readonly counts = signal<VendorCounts | null>(null);
  readonly busyId = signal<number | null>(null);

  readonly regions = toSignal(
    this.regionService.getRegions().pipe(catchError(() => of<Region[]>([]))),
    { initialValue: [] as Region[] }
  );

  readonly vendors = computed(() => {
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
      switchMap(q => this.vendorService.getVendors({
        page: q.page,
        size: q.size,
        status: q.status || undefined,
        q: q.q || undefined,
        regionId: q.regionId ?? undefined,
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

    // Liens entrants : ?status=pending (en-tête admin, tableau de bord) et ?regionId= (régions)
    this.route.queryParamMap.pipe(
      map(params => ({
        status: this.parseStatus(params.get('status')),
        regionId: this.parseRegionId(params.get('regionId'))
      })),
      filter(({ status, regionId }) => status !== this.query().status || regionId !== this.query().regionId),
      takeUntilDestroyed(this.destroyRef)
    ).subscribe(({ status, regionId }) => this.query.update(current => ({ ...current, status, regionId, page: 1 })));

    this.loadCounts();
  }

  asVendor(vendor: Vendor): Vendor {
    return vendor;
  }

  avatarFor(vendor: Vendor): string {
    return `https://ui-avatars.com/api/?name=${encodeURIComponent(vendor.shopName)}`;
  }

  setStatus(status: VendorStatus | ''): void {
    this.query.update(current => ({ ...current, status, page: 1 }));
  }

  setRegion(regionId: number | null): void {
    this.query.update(current => ({ ...current, regionId, page: 1 }));
  }

  setSort(sort: VendorSort): void {
    this.query.update(current => ({ ...current, sort, page: 1 }));
  }

  onPage(event: PageEvent): void {
    this.query.update(current => ({ ...current, page: event.pageIndex + 1, size: event.pageSize }));
  }

  refresh(): void {
    this.query.update(current => ({ ...current, reload: current.reload + 1 }));
    this.loadCounts();
  }

  resetFilters(): void {
    this.searchControl.setValue('', { emitEvent: false });
    this.query.update(current => ({ ...current, page: 1, status: '', q: '', regionId: null, sort: 'date' }));
  }

  approveVendor(vendor: Vendor): void {
    this.run(vendor, this.vendorService.approveVendor(vendor.id), `« ${vendor.shopName} » approuvée`);
  }

  rejectVendor(vendor: Vendor): void {
    this.askReason({
      title: `Rejeter « ${vendor.shopName} »`,
      message: 'Le motif sera communiqué au vendeur.',
      label: 'Motif du rejet',
      confirmText: 'Rejeter',
      required: true
    }).subscribe(reason =>
      this.run(vendor, this.vendorService.rejectVendor(vendor.id, reason), `« ${vendor.shopName} » rejetée`));
  }

  suspendVendor(vendor: Vendor): void {
    this.askReason({
      title: `Suspendre « ${vendor.shopName} »`,
      message: 'La boutique et ses produits ne seront plus visibles du public.',
      label: 'Motif de la suspension',
      confirmText: 'Suspendre'
    }).subscribe(reason =>
      this.run(vendor, this.vendorService.suspendVendor(vendor.id, reason || undefined), `« ${vendor.shopName} » suspendue`));
  }

  reactivateVendor(vendor: Vendor): void {
    this.run(vendor, this.vendorService.reactivateVendor(vendor.id), `« ${vendor.shopName} » réactivée`);
  }

  deleteVendor(vendor: Vendor): void {
    const data: ConfirmDialogData = {
      title: 'Supprimer cette boutique ?',
      message: `« ${vendor.shopName} » et ses produits seront définitivement supprimés.`,
      confirmText: 'Supprimer',
      confirmColor: 'warn',
      icon: 'delete_forever'
    };
    this.dialog.open<ConfirmDialogComponent, ConfirmDialogData, boolean>(ConfirmDialogComponent, { data, width: '440px' })
      .afterClosed()
      .pipe(filter(Boolean), takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.run(vendor, this.vendorService.deleteVendor(vendor.id), `« ${vendor.shopName} » supprimée`));
  }

  /** Export CSV de la page affichée (généré côté client). */
  exportVendors(): void {
    const header = ['ID', 'Boutique', 'Catégorie', 'Email', 'Téléphone', 'Ville', 'Région', 'Statut', 'Produits', 'Note', 'Inscription'];
    const rows = this.vendors().map(v => [
      v.id,
      v.shopName,
      v.category,
      v.contact?.email ?? '',
      v.contact?.phone ?? '',
      v.location?.city ?? '',
      v.location?.region ?? '',
      STATUS_LABELS[v.status],
      v.productCount,
      v.rating,
      v.createdAt.slice(0, 10)
    ]);
    const csv = [header, ...rows].map(r => r.map(cell => this.csvCell(cell)).join(';')).join('\r\n');
    const blob = new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `vendeurs-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  }

  private askReason(data: ReasonDialogData): Observable<string> {
    return this.dialog.open<ReasonDialogComponent, ReasonDialogData, string>(ReasonDialogComponent, { data, width: '480px' })
      .afterClosed()
      .pipe(
        filter((reason): reason is string => reason !== undefined),
        takeUntilDestroyed(this.destroyRef)
      );
  }

  private run(vendor: Vendor, action$: Observable<unknown>, message: string): void {
    this.busyId.set(vendor.id);
    action$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => {
        this.busyId.set(null);
        this.notifications.success(message);
        this.refresh();
      },
      error: () => this.busyId.set(null)
    });
  }

  /** Effectifs par statut : un appel size=1 par statut (seul `total` est lu). */
  private loadCounts(): void {
    const count = (status?: VendorStatus) =>
      this.vendorService.getVendors({ status, size: 1 }).pipe(map(page => page.total));
    forkJoin({
      total: count(),
      pending: count('pending'),
      active: count('active'),
      suspended: count('suspended'),
      rejected: count('rejected')
    }).pipe(catchError(() => of(null)), takeUntilDestroyed(this.destroyRef))
      .subscribe(counts => this.counts.set(counts));
  }

  private parseStatus(value: string | null): VendorStatus | '' {
    return value && (VENDOR_STATUSES as string[]).includes(value) ? value as VendorStatus : '';
  }

  private parseRegionId(value: string | null): number | null {
    const id = Number(value);
    return value && Number.isInteger(id) && id > 0 ? id : null;
  }

  private csvCell(value: string | number): string {
    const text = String(value);
    return /[";\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
  }
}
