import { Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { Subject, catchError, debounceTime, distinctUntilChanged, forkJoin, map, of, startWith, switchMap } from 'rxjs';
import { MatPaginatorModule, PageEvent } from '@angular/material/paginator';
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
import { EmptyStateComponent } from '@shared/components/empty-state/empty-state.component';
import { ErrorStateComponent } from '@shared/components/error-state/error-state.component';
import { parcelSummary, shopCount } from '../parcels';
import { ThumbDirective } from '@shared/utils/thumb.directive';

@Component({
    selector: 'app-order-list',
    standalone: true,
    imports: [
        ThumbDirective,
        CommonModule, RouterLink, ReactiveFormsModule,
        MatPaginatorModule, MatIconModule,
        EmptyStateComponent, ErrorStateComponent
    ],
    template: `
<div class="container page-content ol-page">
  <header class="page-header">
    <div>
      <span class="eyebrow">Espace client</span>
      <h1>Mes commandes</h1>
      <p class="page-subtitle">Suivez vos achats et retrouvez votre historique.</p>
    </div>
    @if (stats(); as st) {
      <dl class="ol-stats">
        <div><dt>Total</dt><dd>{{ st.total }}</dd></div>
        <div class="is-progress"><dt>En cours</dt><dd>{{ st.inProgress }}</dd></div>
        <div class="is-done"><dt>Livrées</dt><dd>{{ st.delivered }}</dd></div>
      </dl>
    }
  </header>

  <!-- Retour depuis l'opérateur (Wave : /orders?payment=success|error) -->
  <div aria-live="polite">
    @if (paymentReturn(); as ret) {
      <div class="ol-banner" [attr.data-tone]="ret === 'success' ? 'success' : 'danger'" role="status">
        <mat-icon aria-hidden="true">{{ ret === 'success' ? 'check_circle' : 'error_outline' }}</mat-icon>
        <p>
          @if (ret === 'success') {
            <strong>Paiement transmis.</strong> La confirmation peut prendre quelques instants : le statut de votre commande sera mis à jour automatiquement.
          } @else {
            <strong>Le paiement n'a pas abouti.</strong> Ouvrez votre commande pour relancer le paiement.
          }
        </p>
        <button type="button" class="btn btn-ghost btn-icon" (click)="dismissPaymentReturn()" aria-label="Fermer le message">
          <mat-icon aria-hidden="true">close</mat-icon>
        </button>
      </div>
    }
  </div>

  <div class="ol-filters">
    <label class="ol-search">
      <mat-icon aria-hidden="true">search</mat-icon>
      <span class="sr-only">Rechercher par numéro de commande</span>
      <input type="search" [formControl]="search" placeholder="N° de commande…" enterkeyhint="search">
    </label>
    <div class="ol-chips" role="group" aria-label="Filtrer par statut">
      <button type="button" class="chip" [attr.aria-pressed]="status() === ''" (click)="filterByStatus('')">Toutes</button>
      @for (st of statusFilters; track st) {
        <button type="button" class="chip" [attr.aria-pressed]="status() === st" (click)="filterByStatus(st)">{{ statusLabels[st] }}</button>
      }
    </div>
  </div>

  <div aria-live="polite">
    @if (loading()) {
      <div class="ol-list" aria-busy="true" aria-label="Chargement de vos commandes">
        @for (i of [1, 2, 3]; track i) {
          <div class="card ol-card">
            <span class="skeleton ol-sk"></span>
            <span class="skeleton ol-sk short"></span>
            <div class="ol-thumbs"><span class="skeleton ol-th"></span><span class="skeleton ol-th"></span></div>
          </div>
        }
      </div>
    } @else if (error()) {
      <app-error-state (retry)="reload()"></app-error-state>
    } @else if (page(); as result) {
      @if (result.total === 0 && !hasFilters()) {
        <app-empty-state
          icon="shopping_bag"
          title="Aucune commande"
          description="Vous n'avez pas encore passé de commande. Découvrez nos produits locaux !"
          actionLabel="Découvrir les produits"
          actionRoute="/products">
        </app-empty-state>
      }
      @if (result.total === 0 && hasFilters()) {
        <div class="card ol-empty">
          <mat-icon aria-hidden="true">search_off</mat-icon>
          <p>Aucune commande ne correspond à vos critères.</p>
          <button type="button" class="btn btn-secondary" (click)="resetFilters()">Réinitialiser les filtres</button>
        </div>
      }

      @if (result.items.length) {
        <ul class="ol-list stagger" role="list">
          @for (order of result.items; track order.id) {
            <li>
              <a class="card card-interactive ol-card" [class.is-open]="isOpen(order)" [routerLink]="['/orders', order.id]"
                 [attr.aria-label]="ariaLabel(order, (order.total | number:'1.0-0') ?? '')">
                <div class="ol-top">
                  <span class="ol-num">{{ order.orderNumber }}</span>
                  <span class="status-pill" [attr.data-status]="order.status">{{ statusLabels[order.status] }}</span>
                </div>
                <p class="ol-date">
                  <time [attr.datetime]="order.createdAt">{{ order.createdAt | date:'d MMM yyyy, HH:mm' }}</time>
                  @if (order.deliveryDate) { · Livrée le {{ order.deliveryDate | date:'d MMM' }} }
                  @else if (order.estimatedDeliveryDate && order.status !== 'cancelled') { · Livraison prévue le {{ order.estimatedDeliveryDate | date:'d MMM' }} }
                </p>
                @if (summaryOf(order); as summary) {
                  <p class="ol-parcels"><mat-icon aria-hidden="true">inventory_2</mat-icon> {{ summary }}</p>
                }

                <div class="ol-thumbs" aria-hidden="true">
                  @for (item of order.items.slice(0, 4); track $index) {
                    <span class="ol-th">
                      @if (item.image) { <img [appThumb]="item.image" alt="" loading="lazy" width="48" height="48"> }
                      @else { <mat-icon>inventory_2</mat-icon> }
                    </span>
                  }
                  @if (order.items.length > 4) { <span class="ol-th ol-more">+{{ order.items.length - 4 }}</span> }
                </div>

                <div class="ol-foot">
                  <span class="ol-meta">
                    {{ order.items.length }} article{{ order.items.length > 1 ? 's' : '' }}
                    @if (shopsOf(order) > 1) { · {{ shopsOf(order) }} boutiques }
                    · {{ paymentMethodLabels[order.paymentMethod] }}
                    <span class="ol-pay" [attr.data-pay]="order.paymentStatus">{{ paymentStatusLabels[order.paymentStatus] }}</span>
                  </span>
                  <span class="price ol-total">{{ order.total | number:'1.0-0' }}<span class="currency">FCFA</span></span>
                  @if (isOpen(order)) { <span class="btn btn-accent btn-sm" aria-hidden="true">Suivre <mat-icon>arrow_forward</mat-icon></span> }
                  @else { <mat-icon class="ol-chev" aria-hidden="true">chevron_right</mat-icon> }
                </div>
              </a>
            </li>
          }
        </ul>
      }

      @if (result.total > pageSizeOptions[0]) {
        <mat-paginator
          [length]="result.total"
          [pageIndex]="pageIndex()"
          [pageSize]="pageSize()"
          [pageSizeOptions]="pageSizeOptions"
          (page)="onPageChange($event)"
          class="card ol-paginator"
          aria-label="Pagination des commandes">
        </mat-paginator>
      }
    }
  </div>
</div>
    `,
    styles: [`
.ol-banner { display: flex; align-items: flex-start; gap: var(--space-3); margin-bottom: var(--space-4); padding: var(--space-3) var(--space-3) var(--space-3) var(--space-4); border-radius: var(--radius-md); border: 1px solid var(--border); font-size: var(--text-sm); color: var(--text); }
.ol-banner p { flex: 1; margin: 0; padding-top: var(--space-3); }
.ol-banner > .mat-icon { flex-shrink: 0; margin-top: var(--space-3); }
.ol-banner[data-tone='success'] { background: var(--success-soft); border-color: var(--success-soft); }
.ol-banner[data-tone='success'] > .mat-icon { color: var(--success); }
.ol-banner[data-tone='danger'] { background: var(--danger-soft); border-color: var(--danger-soft); }
.ol-banner[data-tone='danger'] > .mat-icon { color: var(--danger); }
/* Intégrée dans l'espace « Mon compte » : pas de double marge */
:host-context(.acct-main) .ol-page { padding: 0; max-width: none; }
.ol-stats { display: flex; gap: var(--space-2); margin: 0; }
.ol-stats div { min-width: 76px; padding: var(--space-2) var(--space-3); border: 1px solid var(--border); border-radius: var(--radius-md); background: var(--surface); text-align: center; }
.ol-stats dt { font-size: var(--text-xs); color: var(--text-muted); }
.ol-stats dd { margin: 0; font-family: var(--font-heading); font-size: var(--text-xl); font-weight: 700; }
.ol-stats .is-progress dd { color: var(--warning); }
.ol-stats .is-done dd { color: var(--success); }

.ol-filters { display: grid; gap: var(--space-3); margin-bottom: var(--space-5); }
.ol-search { display: flex; align-items: center; gap: var(--space-2); min-height: 48px; padding: 0 var(--space-4); border: 1px solid var(--border-strong); border-radius: var(--radius-md); background: var(--surface); color: var(--text-muted); transition: border-color var(--dur) var(--ease), box-shadow var(--dur) var(--ease); }
.ol-search:focus-within { border-color: var(--primary); box-shadow: var(--focus-ring); }
.ol-search input { flex: 1; min-width: 0; border: 0; outline: none; background: none; font-size: var(--text-base); color: var(--text); }
.ol-chips { display: flex; gap: var(--space-2); overflow-x: auto; margin-inline: calc(var(--gutter) * -1); padding: 2px var(--gutter) var(--space-2); scroll-snap-type: x proximity; scrollbar-width: none; }
.ol-chips::-webkit-scrollbar { display: none; }
.ol-chips .chip { flex-shrink: 0; scroll-snap-align: start; min-height: var(--tap-target); }

.ol-list { list-style: none; margin: 0 0 var(--space-5); padding: 0; display: grid; gap: var(--space-3); }
.ol-card { display: block; padding: var(--space-4); color: var(--text); }
.ol-card:hover { color: var(--text); }
.ol-card.is-open { border: 1.5px solid var(--primary); }
.ol-top { display: flex; align-items: center; justify-content: space-between; gap: var(--space-2); flex-wrap: wrap; }
.ol-num { font-family: var(--font-heading); font-weight: 700; letter-spacing: 0.01em; }
.ol-date { margin: var(--space-1) 0 var(--space-3); font-size: var(--text-sm); color: var(--text-muted); }
.ol-thumbs { display: flex; gap: var(--space-2); margin-bottom: var(--space-3); }
.ol-th { display: grid; place-items: center; width: 48px; height: 48px; flex-shrink: 0; border-radius: var(--radius-md); background: var(--surface-muted); color: var(--text-muted); overflow: hidden; }
.ol-th img { width: 100%; height: 100%; object-fit: cover; }
.ol-th mat-icon { font-size: 20px; width: 20px; height: 20px; }
.ol-more { font-size: var(--text-sm); font-weight: 600; color: var(--text-secondary); }
.ol-foot { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-2); padding-top: var(--space-3); border-top: 1px solid var(--border); }
.ol-meta { flex: 1 1 100%; min-width: 0; font-size: var(--text-sm); color: var(--text-secondary); }
.ol-pay { display: inline-block; margin-left: var(--space-1); font-weight: 600; }
.ol-pay[data-pay='paid'] { color: var(--success); }
.ol-pay[data-pay='pending'] { color: var(--warning); }
.ol-pay[data-pay='failed'] { color: var(--danger); }
.ol-total { margin-right: auto; font-size: var(--text-xl); white-space: nowrap; color: var(--accent); }
.ol-total .currency { color: inherit; }
.ol-chev { color: var(--text-muted); transition: transform var(--dur) var(--ease); }
.ol-card:hover .ol-chev { transform: translateX(3px); color: var(--primary); }

.ol-parcels { display: flex; align-items: center; gap: var(--space-1); margin: calc(var(--space-2) * -1) 0 var(--space-3); font-size: var(--text-sm); color: var(--text-secondary); }
.ol-parcels mat-icon { font-size: 16px; width: 16px; height: 16px; color: var(--text-muted); }
.ol-sk { display: block; height: 16px; width: 60%; margin-bottom: var(--space-3); }
.ol-sk.short { width: 35%; }
.ol-empty { text-align: center; padding: var(--space-10) var(--space-5); }
.ol-empty mat-icon { font-size: 48px; width: 48px; height: 48px; color: var(--text-muted); }
.ol-empty p { color: var(--text-secondary); }
.ol-paginator { padding: 0; overflow: hidden; }

@media (min-width: 768px) {
  .ol-meta { flex: 1; }
  .ol-total { margin-right: 0; }
  .ol-filters { grid-template-columns: minmax(240px, 320px) minmax(0, 1fr); align-items: center; }
  .ol-chips { margin: 0; padding: 2px; flex-wrap: wrap; overflow: visible; }
  .ol-card { padding: var(--space-5); }
}
    `]
})
export class OrderListComponent implements OnInit {
    private readonly orderService = inject(OrderService);
    private readonly destroyRef = inject(DestroyRef);
    private readonly route = inject(ActivatedRoute);
    private readonly router = inject(Router);

    /** Bandeau de retour de paiement (redirection opérateur). */
    readonly paymentReturn = signal<'success' | 'error' | null>(readPaymentReturn(this.route.snapshot.queryParamMap.get('payment')));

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

    dismissPaymentReturn(): void {
        this.paymentReturn.set(null);
    }

    ngOnInit(): void {
        if (this.paymentReturn()) {
            // Retire le paramètre de l'URL : un rechargement n'affichera plus le bandeau.
            this.router.navigate([], { relativeTo: this.route, queryParams: { payment: null }, queryParamsHandling: 'merge', replaceUrl: true });
        }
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

    shopsOf(order: Order): number {
        return shopCount(order);
    }

    /** « 1 colis expédié sur 2 » quand les boutiques avancent à des rythmes différents. */
    summaryOf(order: Order): string | null {
        return parcelSummary(order);
    }

    ariaLabel(order: Order, total: string): string {
        const parts = [`Commande ${order.orderNumber}`, this.statusLabels[order.status]];
        const shops = shopCount(order);
        if (shops > 1) parts.push(`${shops} boutiques`);
        const summary = parcelSummary(order);
        if (summary) parts.push(summary);
        parts.push(`${total} FCFA`);
        return parts.join(', ');
    }

    /** Commande encore en cours : mise en avant dans la liste. */
    isOpen(order: Order): boolean {
        return ['pending', 'confirmed', 'processing', 'shipped'].includes(order.status);
    }

    trackById(_: number, order: Order): number {
        return order.id;
    }
}

function readPaymentReturn(value: string | null): 'success' | 'error' | null {
    return value === 'success' || value === 'error' ? value : null;
}
