import { Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { Subject, catchError, debounceTime, distinctUntilChanged, forkJoin, map, of, startWith, switchMap } from 'rxjs';
import { MatPaginatorModule, PageEvent } from '@angular/material/paginator';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';

import { OrderService } from '@core/services/order.service';
import {
    ORDER_STATUS_LABELS,
    Order,
    OrderStatus,
    PAYMENT_METHOD_LABELS,
    PAYMENT_STATUS_LABELS
} from '@shared/models/order.model';
import { Page } from '@shared/models/common.model';
import { LoadingSpinnerComponent } from '@shared/components/loading-spinner/loading-spinner.component';
import { EmptyStateComponent } from '@shared/components/empty-state/empty-state.component';
import { ErrorStateComponent } from '@shared/components/error-state/error-state.component';

@Component({
    selector: 'app-order-list',
    standalone: true,
    imports: [
        CommonModule, RouterLink, ReactiveFormsModule,
        MatPaginatorModule, MatButtonModule, MatIconModule,
        LoadingSpinnerComponent, EmptyStateComponent, ErrorStateComponent
    ],
    template: `
<div class="ol-page">

  <!-- HERO HEADER -->
  <div class="ol-hero">
    <div class="ol-hero-inner">
      <div>
        <h1 class="ol-hero-title">Mes Commandes</h1>
        <p class="ol-hero-sub">Suivez l'état de vos achats et votre historique</p>
      </div>
      <div class="ol-stats" *ngIf="stats() as st">
        <div class="ol-stat">
          <div class="ol-stat-val">{{ st.total }}</div>
          <div class="ol-stat-lbl">Total</div>
        </div>
        <div class="ol-stat ol-stat--grn">
          <div class="ol-stat-val">{{ st.delivered }}</div>
          <div class="ol-stat-lbl">Livrées</div>
        </div>
        <div class="ol-stat ol-stat--amb">
          <div class="ol-stat-val">{{ st.inProgress }}</div>
          <div class="ol-stat-lbl">En cours</div>
        </div>
      </div>
    </div>
  </div>

  <div class="ol-body">
    <!-- FILTERS -->
    <div class="ol-filters">
      <div class="ol-filter-top">
        <label class="ol-search">
          <mat-icon aria-hidden="true">search</mat-icon>
          <input class="ol-search-input" type="search" [formControl]="search" placeholder="Rechercher par n° de commande..."
                 aria-label="Rechercher par numéro de commande">
        </label>
      </div>

      <div class="ol-chips" role="group" aria-label="Filtrer par statut">
        <button type="button" class="ol-chip" [class.ol-chip--sel]="status() === ''" [attr.aria-pressed]="status() === ''" (click)="filterByStatus('')">Toutes</button>
        <button type="button" *ngFor="let st of statusFilters" class="ol-chip" [ngClass]="'ol-chip--' + st"
                [class.ol-chip--sel]="status() === st" [attr.aria-pressed]="status() === st" (click)="filterByStatus(st)">
          {{ statusLabels[st] }}
        </button>
      </div>
    </div>

    <app-loading-spinner *ngIf="loading()" message="Chargement de vos commandes..."></app-loading-spinner>

    <app-error-state *ngIf="!loading() && error()" (retry)="reload()"></app-error-state>

    <ng-container *ngIf="!loading() && !error() && page() as result">
      <app-empty-state
        *ngIf="result.total === 0 && !hasFilters()"
        icon="shopping_bag"
        title="Aucune commande"
        description="Vous n'avez pas encore passé de commande. Découvrez nos produits locaux !"
        actionLabel="Découvrir les produits"
        actionRoute="/products">
      </app-empty-state>

      <div *ngIf="result.total === 0 && hasFilters()" class="ol-empty">
        <mat-icon>search_off</mat-icon>
        <p>Aucune commande ne correspond à vos critères.</p>
        <button type="button" class="ol-reset-btn" (click)="resetFilters()">Réinitialiser les filtres</button>
      </div>

      <!-- ORDER CARDS -->
      <div class="ol-list" *ngIf="result.items.length">
        <a *ngFor="let order of result.items; trackBy: trackById" class="ol-card" [ngClass]="'ol-card--' + order.status" [routerLink]="['/orders', order.id]"
           [attr.aria-label]="'Commande ' + order.orderNumber">
          <div class="ol-card-body">
            <div class="ol-card-top">
              <div class="ol-card-id">
                <span class="ol-order-num">{{ order.orderNumber }}</span>
                <span class="ol-status-pill" [ngClass]="'st-' + order.status">{{ statusLabels[order.status] }}</span>
              </div>
              <div class="ol-card-date">
                <mat-icon aria-hidden="true">calendar_today</mat-icon>
                {{ order.createdAt | date:'dd/MM/yyyy à HH:mm' }}
              </div>
            </div>

            <div class="ol-items-row">
              <div *ngFor="let item of order.items.slice(0, 3)" class="ol-preview">
                <img *ngIf="item.image" [src]="item.image" [alt]="item.name" class="ol-preview-img">
                <div *ngIf="!item.image" class="ol-preview-ph"><mat-icon aria-hidden="true">inventory_2</mat-icon></div>
                <div class="ol-preview-info">
                  <div class="ol-preview-name">{{ item.name }}</div>
                  <div class="ol-preview-qty">×{{ item.quantity }}</div>
                </div>
              </div>
              <div *ngIf="order.items.length > 3" class="ol-preview ol-preview--more">
                +{{ order.items.length - 3 }} autre(s)
              </div>
            </div>

            <div class="ol-card-meta">
              <div class="ol-meta-item">
                <mat-icon aria-hidden="true">payment</mat-icon>
                {{ paymentMethodLabels[order.paymentMethod] }}
                <span class="ol-pay-st" [ngClass]="'pay-' + order.paymentStatus">{{ paymentStatusLabels[order.paymentStatus] }}</span>
              </div>
              <div class="ol-meta-item" *ngIf="order.deliveryDate; else estimated">
                <mat-icon aria-hidden="true">local_shipping</mat-icon>
                Livrée le {{ order.deliveryDate | date:'dd/MM/yyyy' }}
              </div>
              <ng-template #estimated>
                <div class="ol-meta-item" *ngIf="order.estimatedDeliveryDate && order.status !== 'cancelled'">
                  <mat-icon aria-hidden="true">local_shipping</mat-icon>
                  Livraison estimée : {{ order.estimatedDeliveryDate | date:'dd/MM/yyyy' }}
                </div>
              </ng-template>
            </div>
          </div>

          <div class="ol-card-right">
            <div class="ol-card-total">
              <div class="ol-total-lbl">Total</div>
              <div class="ol-total-val">{{ order.total | number:'1.0-0' }} FCFA</div>
              <div class="ol-total-sub">{{ order.items.length }} article(s)</div>
            </div>
            <div class="ol-card-arrow" aria-hidden="true"><mat-icon>east</mat-icon></div>
          </div>
        </a>
      </div>

      <mat-paginator
        *ngIf="result.total > pageSizeOptions[0]"
        [length]="result.total"
        [pageIndex]="pageIndex()"
        [pageSize]="pageSize()"
        [pageSizeOptions]="pageSizeOptions"
        (page)="onPageChange($event)"
        class="ol-paginator"
        aria-label="Pagination des commandes">
      </mat-paginator>
    </ng-container>
  </div>
</div>
    `,
    styles: [`
:host { display: block; background: #f8fafc; min-height: 100vh; }

.ol-hero { background: linear-gradient(135deg, #065f46, #047857); color: white; padding: 28px 0; }
.ol-hero-inner { max-width: 1200px; margin: 0 auto; padding: 0 24px; display: flex; align-items: center; justify-content: space-between; gap: 24px; flex-wrap: wrap; }
.ol-hero-title { font-size: 1.75rem; font-weight: 800; margin: 0; }
.ol-hero-sub { font-size: 0.875rem; opacity: 0.85; margin: 6px 0 0; }

.ol-stats { display: flex; gap: 16px; }
.ol-stat { background: rgba(255,255,255,.15); border-radius: 12px; padding: 14px 20px; text-align: center; min-width: 72px; border: 1px solid rgba(255,255,255,.25); }
.ol-stat--grn { background: rgba(167,243,208,.2); border-color: rgba(167,243,208,.4); }
.ol-stat--amb { background: rgba(253,230,138,.2); border-color: rgba(253,230,138,.3); }
.ol-stat-val { font-size: 1.5rem; font-weight: 800; }
.ol-stat-lbl { font-size: 0.72rem; opacity: 0.8; margin-top: 2px; }

.ol-body { max-width: 1200px; margin: 28px auto; padding: 0 24px; }

.ol-filters { background: white; border-radius: 14px; padding: 20px; margin-bottom: 20px; box-shadow: 0 1px 3px rgba(0,0,0,.08), 0 4px 12px rgba(0,0,0,.06); }
.ol-filter-top { display: grid; grid-template-columns: 1fr; gap: 12px; margin-bottom: 16px; }
@media (max-width: 600px) { .ol-filter-top { grid-template-columns: 1fr; } }
.ol-search { display: flex; align-items: center; gap: 10px; padding: 10px 16px; border: 1.5px solid #e5e7eb; border-radius: 10px; transition: border-color .2s; }
.ol-search:focus-within { border-color: #059669; }
.ol-search mat-icon { color: #9ca3af; font-size: 20px; width: 20px; height: 20px; }
.ol-search-input { flex: 1; border: none; outline: none; font-size: 0.875rem; color: #374151; background: transparent; }

.ol-chips { display: flex; flex-wrap: wrap; gap: 8px; }
.ol-chip { padding: 6px 14px; border-radius: 20px; border: 1.5px solid #e5e7eb; background: transparent; font-size: 0.8rem; font-weight: 500; color: #6b7280; cursor: pointer; transition: all .2s; }
.ol-chip:hover { border-color: #d1d5db; background: #f9fafb; }
.ol-chip--sel { background: #f1f5f9 !important; border-color: #374151 !important; color: #111827 !important; font-weight: 700; }
.ol-chip--pending.ol-chip--sel { background: #fef3c7 !important; border-color: #d97706 !important; color: #92400e !important; }
.ol-chip--processing.ol-chip--sel { background: #dbeafe !important; border-color: #2563eb !important; color: #1e40af !important; }
.ol-chip--shipped.ol-chip--sel { background: #ede9fe !important; border-color: #7c3aed !important; color: #4c1d95 !important; }
.ol-chip--delivered.ol-chip--sel { background: #dcfce7 !important; border-color: #059669 !important; color: #065f46 !important; }
.ol-chip--cancelled.ol-chip--sel { background: #fee2e2 !important; border-color: #ef4444 !important; color: #7f1d1d !important; }

.ol-list { display: flex; flex-direction: column; gap: 12px; margin-bottom: 20px; }

.ol-card { display: flex; background: white; border-radius: 14px; overflow: hidden; box-shadow: 0 1px 3px rgba(0,0,0,.08), 0 2px 8px rgba(0,0,0,.05); border-left: 4px solid #e5e7eb; cursor: pointer; transition: all .25s; text-decoration: none; }
.ol-card:hover { transform: translateY(-2px); box-shadow: 0 4px 16px rgba(0,0,0,.12); }
.ol-card--pending { border-left-color: #f59e0b; }
.ol-card--processing { border-left-color: #3b82f6; }
.ol-card--shipped { border-left-color: #8b5cf6; }
.ol-card--delivered { border-left-color: #059669; }
.ol-card--cancelled { border-left-color: #ef4444; opacity: 0.8; }

.ol-card { color: inherit; }
.ol-card:focus-visible { outline: 2px solid var(--primary); outline-offset: 2px; }
.ol-card-body { flex: 1; padding: 18px 20px; min-width: 0; }
.ol-card-top { display: flex; align-items: center; justify-content: space-between; margin-bottom: 14px; flex-wrap: wrap; gap: 8px; }
.ol-card-id { display: flex; align-items: center; gap: 10px; }
.ol-order-num { font-weight: 800; font-size: 0.95rem; color: #111827; font-family: monospace; }
.ol-status-pill { padding: 3px 10px; border-radius: 20px; font-size: 0.7rem; font-weight: 700; }
.ol-card-date { display: flex; align-items: center; gap: 5px; font-size: 0.78rem; color: #9ca3af; }
.ol-card-date mat-icon { font-size: 14px; width: 14px; height: 14px; }

.ol-items-row { display: flex; flex-wrap: wrap; gap: 8px; margin-bottom: 14px; }
.ol-preview { display: flex; align-items: center; gap: 8px; background: #f8fafc; border: 1px solid #f1f5f9; border-radius: 8px; padding: 6px 10px; }
.ol-preview-img { width: 36px; height: 36px; object-fit: cover; border-radius: 6px; flex-shrink: 0; }
.ol-preview-ph { width: 36px; height: 36px; background: #e5e7eb; border-radius: 6px; display: flex; align-items: center; justify-content: center; flex-shrink: 0; }
.ol-preview-ph mat-icon { font-size: 18px; width: 18px; height: 18px; color: #9ca3af; }
.ol-preview-name { font-size: 0.78rem; font-weight: 600; color: #374151; max-width: 120px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ol-preview-qty { font-size: 0.72rem; color: #9ca3af; }
.ol-preview--more { color: #6b7280; font-size: 0.78rem; font-weight: 600; background: #f1f5f9; }

.ol-card-meta { display: flex; flex-wrap: wrap; gap: 16px; }
.ol-meta-item { display: flex; align-items: center; gap: 5px; font-size: 0.78rem; color: #6b7280; }
.ol-meta-item mat-icon { font-size: 16px; width: 16px; height: 16px; }
.ol-pay-st { font-size: 0.68rem; font-weight: 700; padding: 2px 8px; border-radius: 20px; }
.pay-paid { background: var(--success-soft); color: var(--success); }
.pay-pending { background: var(--warning-soft); color: var(--warning); }
.pay-failed { background: var(--danger-soft); color: var(--danger); }
.pay-refunded { background: var(--status-refunded-bg); color: var(--status-refunded); }
.st-pending { background: var(--status-pending-bg); color: var(--status-pending); }
.st-confirmed { background: var(--status-confirmed-bg); color: var(--status-confirmed); }
.st-processing { background: var(--status-processing-bg); color: var(--status-processing); }
.st-shipped { background: var(--status-shipped-bg); color: var(--status-shipped); }
.st-delivered { background: var(--status-delivered-bg); color: var(--status-delivered); }
.st-cancelled { background: var(--status-cancelled-bg); color: var(--status-cancelled); }
.st-refunded { background: var(--status-refunded-bg); color: var(--status-refunded); }
.ol-chip--confirmed.ol-chip--sel { background: var(--status-confirmed-bg) !important; border-color: var(--status-confirmed) !important; color: var(--status-confirmed) !important; }
.ol-card--confirmed { border-left-color: var(--status-confirmed); }

.ol-card-right { display: flex; flex-direction: column; align-items: flex-end; justify-content: space-between; padding: 18px 20px; background: linear-gradient(180deg, #fafafa, #f4f4f5); border-left: 1px solid #f1f5f9; min-width: 160px; flex-shrink: 0; }
.ol-card--delivered .ol-card-right { background: linear-gradient(180deg, #f0fdf4, #ecfdf5); border-left-color: #d1fae5; }
.ol-total-lbl { font-size: 0.72rem; color: #9ca3af; text-transform: uppercase; letter-spacing: .04em; }
.ol-total-val { font-size: 1.15rem; font-weight: 800; color: #059669; margin-top: 4px; }
.ol-total-sub { font-size: 0.75rem; color: #9ca3af; margin-top: 2px; }
.ol-card-arrow { width: 34px; height: 34px; background: #059669; border-radius: 50%; display: flex; align-items: center; justify-content: center; color: white; transition: transform .2s; }
.ol-card:hover .ol-card-arrow { transform: translateX(3px); }
.ol-card-arrow mat-icon { font-size: 18px; width: 18px; height: 18px; }

.ol-empty { text-align: center; padding: 48px 24px; background: white; border-radius: 14px; box-shadow: 0 1px 3px rgba(0,0,0,.08); }
.ol-empty mat-icon { font-size: 4rem; width: 4rem; height: 4rem; color: #d1d5db; display: block; margin: 0 auto 16px; }
.ol-empty p { color: #6b7280; margin-bottom: 16px; }
.ol-reset-btn { padding: 8px 20px; background: #059669; color: white; border: none; border-radius: 8px; font-size: 0.875rem; font-weight: 600; cursor: pointer; }

.ol-paginator { margin-top: 20px; border-radius: 12px; overflow: hidden; box-shadow: 0 1px 3px rgba(0,0,0,.08); }

@media (max-width: 600px) {
  .ol-hero-inner { flex-direction: column; align-items: flex-start; }
  .ol-stats { gap: 10px; }
  .ol-body { padding: 0 16px; margin: 16px auto; }
  .ol-card { flex-direction: column; }
  .ol-card-right { flex-direction: row; min-width: auto; border-left: none; border-top: 1px solid #f1f5f9; }
}
    `]
})
export class OrderListComponent implements OnInit {
    private readonly orderService = inject(OrderService);
    private readonly destroyRef = inject(DestroyRef);

    readonly statusLabels = ORDER_STATUS_LABELS;
    readonly paymentMethodLabels = PAYMENT_METHOD_LABELS;
    readonly paymentStatusLabels = PAYMENT_STATUS_LABELS;
    readonly statusFilters: OrderStatus[] = [
        OrderStatus.PENDING, OrderStatus.CONFIRMED, OrderStatus.PROCESSING,
        OrderStatus.SHIPPED, OrderStatus.DELIVERED, OrderStatus.CANCELLED
    ];
    readonly pageSizeOptions = [5, 10, 20, 50];

    readonly search = new FormControl('', { nonNullable: true });
    readonly status = signal<OrderStatus | ''>('');
    readonly query = signal('');
    readonly pageIndex = signal(0);
    readonly pageSize = signal(10);

    readonly page = signal<Page<Order> | null>(null);
    readonly loading = signal(true);
    readonly error = signal(false);
    readonly stats = signal<{ total: number; delivered: number; inProgress: number } | null>(null);

    readonly hasFilters = computed(() => !!this.status() || !!this.query());

    private readonly reload$ = new Subject<void>();

    ngOnInit(): void {
        this.search.valueChanges
            .pipe(debounceTime(300), map(v => v.trim()), distinctUntilChanged(), takeUntilDestroyed(this.destroyRef))
            .subscribe(q => {
                this.query.set(q);
                this.pageIndex.set(0);
                this.reload$.next();
            });

        this.reload$
            .pipe(
                startWith(undefined),
                switchMap(() => {
                    this.loading.set(true);
                    this.error.set(false);
                    const status = this.status();
                    const q = this.query();
                    return this.orderService.getOrders({
                        page: this.pageIndex() + 1,
                        size: this.pageSize(),
                        ...(status ? { status } : {}),
                        ...(q ? { q } : {})
                    }).pipe(catchError(() => of(null)));
                }),
                takeUntilDestroyed(this.destroyRef)
            )
            .subscribe(result => {
                this.loading.set(false);
                if (result) this.page.set(result);
                else this.error.set(true);
            });

        const count = (status?: string) =>
            this.orderService.getOrders({ page: 1, size: 1, ...(status ? { status } : {}) }).pipe(map(p => p.total));
        forkJoin({
            total: count(),
            delivered: count(OrderStatus.DELIVERED),
            inProgress: count([OrderStatus.PENDING, OrderStatus.CONFIRMED, OrderStatus.PROCESSING, OrderStatus.SHIPPED].join(','))
        })
            .pipe(catchError(() => of(null)), takeUntilDestroyed(this.destroyRef))
            .subscribe(stats => this.stats.set(stats));
    }

    filterByStatus(status: OrderStatus | ''): void {
        this.status.set(status);
        this.pageIndex.set(0);
        this.reload$.next();
    }

    resetFilters(): void {
        this.status.set('');
        this.query.set('');
        this.search.setValue('', { emitEvent: false });
        this.pageIndex.set(0);
        this.reload$.next();
    }

    reload(): void {
        this.reload$.next();
    }

    onPageChange(event: PageEvent): void {
        this.pageIndex.set(event.pageIndex);
        this.pageSize.set(event.pageSize);
        this.reload$.next();
    }

    trackById(_: number, order: Order): number {
        return order.id;
    }
}
