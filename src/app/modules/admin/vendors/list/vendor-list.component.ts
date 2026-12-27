import { Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { takeUntilDestroyed, toObservable, toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { Observable, catchError, debounceTime, distinctUntilChanged, filter, forkJoin, map, of, switchMap, tap } from 'rxjs';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatMenuModule } from '@angular/material/menu';
import { MatDialog } from '@angular/material/dialog';
import { MatDividerModule } from '@angular/material/divider';
import { MatPaginatorModule, PageEvent } from '@angular/material/paginator';

import { VendorService } from '@core/services/vendor.service';
import { RegionService } from '@core/services/region.service';
import { NotificationService } from '@core/services/notification.service';
import { Vendor, VendorFilters, VendorStatus } from '@shared/models/product.model';
import { Region } from '@shared/models/region.model';
import { Page } from '@shared/models/common.model';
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
    MatButtonModule,
    MatIconModule,
    MatMenuModule,
    MatDividerModule,
    MatPaginatorModule,
    EmptyStateComponent,
    ErrorStateComponent
  ],
  template: `
    <header class="page-header animate-in">
      <div>
        <span class="eyebrow">Boutiques de la plateforme</span>
        <h1>Vendeurs</h1>
        <p class="page-subtitle">Validez les nouvelles boutiques et supervisez les vendeurs de la plateforme.</p>
      </div>
      <div class="bo-page-actions">
        <button type="button" class="btn btn-outline" (click)="exportVendors()" [disabled]="vendors().length === 0">
          <mat-icon aria-hidden="true">file_download</mat-icon> Exporter CSV
        </button>
        <button type="button" class="btn btn-primary" (click)="setStatus('pending')">
          <mat-icon aria-hidden="true">pending_actions</mat-icon> En attente ({{ counts()?.pending ?? 0 }})
        </button>
      </div>
    </header>

    <div class="bo-stack">
      @if (counts(); as c) {
        <ul class="bo-kpis stagger" aria-label="Boutiques par statut">
          <li class="bo-kpi">
            <span class="bo-kpi-icon" data-tone="info" aria-hidden="true"><mat-icon>store</mat-icon></span>
            <div class="bo-kpi-body"><span class="bo-kpi-label">Total vendeurs</span><span class="bo-kpi-value">{{ c.total | number }}</span></div>
          </li>
          <li class="bo-kpi">
            <span class="bo-kpi-icon" aria-hidden="true"><mat-icon>check_circle</mat-icon></span>
            <div class="bo-kpi-body">
              <span class="bo-kpi-label">Actives</span><span class="bo-kpi-value">{{ c.active | number }}</span>
              <span class="bo-kpi-meta">{{ c.total ? ((c.active / c.total) * 100 | number:'1.0-0') : 0 }} % du total</span>
            </div>
          </li>
          <li class="bo-kpi">
            <span class="bo-kpi-icon" data-tone="warning" aria-hidden="true"><mat-icon>hourglass_empty</mat-icon></span>
            <div class="bo-kpi-body">
              <span class="bo-kpi-label">En attente</span><span class="bo-kpi-value">{{ c.pending | number }}</span>
              <span class="bo-kpi-meta" [class.is-warn]="c.pending > 0">À examiner</span>
            </div>
          </li>
          <li class="bo-kpi">
            <span class="bo-kpi-icon" data-tone="danger" aria-hidden="true"><mat-icon>block</mat-icon></span>
            <div class="bo-kpi-body"><span class="bo-kpi-label">Suspendues / rejetées</span><span class="bo-kpi-value">{{ c.suspended | number }} <small>/ {{ c.rejected | number }}</small></span></div>
          </li>
        </ul>
      }

      <div class="bo-toolbar" role="search">
        <label class="bo-search">
          <span class="sr-only">Rechercher une boutique</span>
          <mat-icon aria-hidden="true">search</mat-icon>
          <input type="search" [formControl]="searchControl" placeholder="Nom de boutique…">
        </label>
        <label class="sr-only" for="av-region">Région</label>
        <select id="av-region" class="bo-select" (change)="setRegion($any($event.target).value ? +$any($event.target).value : null)">
          <option value="" [selected]="query().regionId === null">Toutes les régions</option>
          @for (region of regions(); track region.id) {
            <option [value]="region.id" [selected]="query().regionId === region.id">{{ region.name }} ({{ region.capital }})</option>
          }
        </select>
        <label class="sr-only" for="av-sort">Trier par</label>
        <select id="av-sort" class="bo-select" [value]="query().sort" (change)="setSort($any($event.target).value)">
          <option value="date">Date d'inscription</option>
          <option value="name">Nom</option>
          <option value="rating">Note</option>
          <option value="products">Produits</option>
        </select>
        <button type="button" class="btn btn-ghost" (click)="resetFilters()">
          <mat-icon aria-hidden="true">filter_alt_off</mat-icon> Réinitialiser
        </button>
      </div>

      <div class="bo-chips" role="group" aria-label="Filtrer par statut">
        <button type="button" class="chip" [attr.aria-pressed]="query().status === ''" (click)="setStatus('')">Toutes</button>
        @for (s of statuses; track s) {
          <button type="button" class="chip" [attr.aria-pressed]="query().status === s" (click)="setStatus(s)">
            {{ statusLabels[s] }}
            @if (counts(); as c) { <span class="bo-chip-count">{{ c[s] }}</span> }
          </button>
        }
      </div>

      <div aria-live="polite">
        @switch (state().kind) {
          @case ('loading') {
            <div class="bo-skeleton-list" aria-busy="true" aria-label="Chargement des vendeurs">
              @for (i of [1, 2, 3, 4, 5]; track i) { <div class="skeleton"></div> }
            </div>
          }
          @case ('error') {
            <app-error-state message="Impossible de charger les vendeurs." (retry)="refresh()"></app-error-state>
          }
          @default {
            @if (vendors().length === 0) {
              <app-empty-state [compact]="true" icon="store_mall_directory" title="Aucun vendeur trouvé"
                description="Essayez de modifier vos filtres de recherche."
                iconColor="var(--primary)" iconBackground="var(--primary-tint)"></app-empty-state>
            } @else {
              <div class="bo-table-card">
                <div class="bo-table-wrap">
                  <table class="bo-table">
                    <caption class="sr-only">Vendeurs ({{ total() }})</caption>
                    <thead>
                      <tr>
                        <th scope="col">Boutique</th>
                        <th scope="col">Contact</th>
                        <th scope="col">Statut</th>
                        <th scope="col">Produits</th>
                        <th scope="col">Note</th>
                        <th scope="col">Inscription</th>
                        <th scope="col"><span class="sr-only">Actions</span></th>
                      </tr>
                    </thead>
                    <tbody>
                      @for (vendor of vendors(); track vendor.id) {
                        <tr [class.is-warn]="vendor.status === 'pending'">
                          <td class="bo-td-main">
                            <div class="bo-cell-main">
                              <span class="bo-avatar" data-tone="accent">
                                @if (vendor.logo) { <img [src]="vendor.logo" [alt]="'Logo de ' + vendor.shopName"> }
                                @else { <span aria-hidden="true">{{ initials(vendor.shopName) }}</span> }
                              </span>
                              <span class="bo-cell-text">
                                <a class="bo-cell-title" [routerLink]="['/vendors', vendor.id]">{{ vendor.shopName }}</a>
                                <span class="bo-cell-sub">{{ vendor.category || 'Sans catégorie' }}</span>
                              </span>
                            </div>
                          </td>
                          <td data-label="Contact">
                            <span class="bo-cell-text av-contact">
                              <span>{{ vendor.contact.email || '—' }}</span>
                              <span class="bo-cell-sub">{{ vendor.contact.phone || '—' }} · {{ vendor.location.city }}{{ vendor.location.region ? ', ' + vendor.location.region : '' }}</span>
                            </span>
                          </td>
                          <td data-label="Statut">
                            <span class="bo-cell-text">
                              <span class="badge" [ngClass]="statusBadge[vendor.status]">{{ statusLabels[vendor.status] }}</span>
                              @if (vendor.status === 'rejected' && vendor.rejectionReason) { <span class="bo-cell-sub av-reason">{{ vendor.rejectionReason }}</span> }
                              @if (vendor.status === 'suspended' && vendor.suspensionReason) { <span class="bo-cell-sub av-reason">{{ vendor.suspensionReason }}</span> }
                            </span>
                          </td>
                          <td data-label="Produits">
                            <a routerLink="/admin/products" [queryParams]="{ vendorId: vendor.id }"
                               [attr.aria-label]="vendor.productCount + ' produits de ' + vendor.shopName">{{ vendor.productCount | number }} produit(s)</a>
                          </td>
                          <td data-label="Note">
                            <span class="av-rating"><mat-icon aria-hidden="true">star</mat-icon>{{ vendor.rating | number:'1.1-1' }}
                              <span class="bo-cell-sub">({{ vendor.reviewCount }})</span></span>
                          </td>
                          <td data-label="Inscription">{{ vendor.createdAt | date:'dd/MM/yyyy' }}</td>
                          <td class="bo-td-actions">
                            <span class="bo-actions">
                              @if (vendor.status === 'pending') {
                                <button type="button" class="btn btn-accent btn-sm" (click)="approveVendor(vendor)" [disabled]="busyId() === vendor.id"
                                  [attr.aria-label]="'Approuver ' + vendor.shopName">
                                  <mat-icon aria-hidden="true">check</mat-icon> Approuver
                                </button>
                              }
                              <button mat-icon-button type="button" [matMenuTriggerFor]="menu" [disabled]="busyId() === vendor.id"
                                [attr.aria-label]="'Actions pour ' + vendor.shopName">
                                <mat-icon>more_vert</mat-icon>
                              </button>
                            </span>
                            <mat-menu #menu="matMenu">
                              <a mat-menu-item [routerLink]="['/vendors', vendor.id]"><mat-icon>visibility</mat-icon><span>Voir la boutique</span></a>
                              @if (vendor.status === 'pending') {
                                <button mat-menu-item (click)="approveVendor(vendor)"><mat-icon>check_circle</mat-icon><span>Approuver</span></button>
                                <button mat-menu-item (click)="rejectVendor(vendor)"><mat-icon>cancel</mat-icon><span>Rejeter…</span></button>
                              }
                              @if (vendor.status === 'active') {
                                <button mat-menu-item (click)="suspendVendor(vendor)"><mat-icon>block</mat-icon><span>Suspendre…</span></button>
                              }
                              @if (vendor.status === 'suspended' || vendor.status === 'rejected') {
                                <button mat-menu-item (click)="reactivateVendor(vendor)"><mat-icon>check_circle</mat-icon><span>Réactiver</span></button>
                              }
                              <mat-divider></mat-divider>
                              <button mat-menu-item class="bo-danger-item" (click)="deleteVendor(vendor)"><mat-icon>delete</mat-icon><span>Supprimer…</span></button>
                            </mat-menu>
                          </td>
                        </tr>
                      }
                    </tbody>
                  </table>
                </div>
              </div>
              <div class="bo-table-foot">
                <span class="bo-muted">{{ total() | number }} vendeur(s)</span>
                <mat-paginator [length]="total()" [pageIndex]="query().page - 1" [pageSize]="query().size"
                  [pageSizeOptions]="[10, 20, 50, 100]" (page)="onPage($event)"
                  aria-label="Pagination des vendeurs"></mat-paginator>
              </div>
            }
          }
        }
      </div>
    </div>
  `,
  styles: [`
    .av-contact { max-width: 260px; }
    .av-reason { max-width: 220px; }
    .av-rating { display: inline-flex; align-items: center; gap: 4px; color: var(--text); font-weight: 600; }
    .av-rating .mat-icon { font-size: 18px; width: 18px; height: 18px; color: var(--gold); }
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
  readonly statusBadge: Record<VendorStatus, string> = {
    pending: 'badge-warning',
    active: 'badge-success',
    suspended: 'badge-danger',
    rejected: ''
  };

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

  initials(name: string): string {
    return name.split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0]).join('').toUpperCase() || 'B';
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
