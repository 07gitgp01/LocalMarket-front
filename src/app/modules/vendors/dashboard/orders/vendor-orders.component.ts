import { Component, DestroyRef, OnInit, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { CommonModule } from '@angular/common';
import { ActivatedRoute } from '@angular/router';
import { FormControl, FormsModule, ReactiveFormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatPaginatorModule, PageEvent } from '@angular/material/paginator';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { Subject, debounceTime, distinctUntilChanged, finalize, switchMap, tap, catchError, EMPTY } from 'rxjs';

import { OrderService } from '@core/services/order.service';
import { NotificationService } from '@core/services/notification.service';
import {
  ORDER_STATUS_LABELS,
  Order,
  OrderStatus,
  PAYMENT_METHOD_LABELS,
  PAYMENT_STATUS_LABELS
} from '@shared/models/order.model';
import { Page } from '@shared/models/common.model';
import { LoadingSpinnerComponent } from '@shared/components/loading-spinner/loading-spinner.component';
import { ErrorStateComponent } from '@shared/components/error-state/error-state.component';
import { EmptyStateComponent } from '@shared/components/empty-state/empty-state.component';

/** Transitions autorisées au vendeur (machine à états de l'API). Le vendeur ne peut pas annuler. */
const VENDOR_NEXT_STATUS: Partial<Record<OrderStatus, { status: OrderStatus; label: string; icon: string }>> = {
  [OrderStatus.PENDING]: { status: OrderStatus.CONFIRMED, label: 'Confirmer', icon: 'check_circle' },
  [OrderStatus.CONFIRMED]: { status: OrderStatus.PROCESSING, label: 'Préparer', icon: 'inventory' },
  [OrderStatus.PROCESSING]: { status: OrderStatus.SHIPPED, label: 'Expédier', icon: 'local_shipping' },
  [OrderStatus.SHIPPED]: { status: OrderStatus.DELIVERED, label: 'Marquer livrée', icon: 'task_alt' }
};

interface StatusTab {
  value: OrderStatus | '';
  label: string;
}

const TABS: StatusTab[] = [
  { value: '', label: 'Toutes' },
  { value: OrderStatus.PENDING, label: ORDER_STATUS_LABELS.pending },
  { value: OrderStatus.CONFIRMED, label: ORDER_STATUS_LABELS.confirmed },
  { value: OrderStatus.PROCESSING, label: ORDER_STATUS_LABELS.processing },
  { value: OrderStatus.SHIPPED, label: ORDER_STATUS_LABELS.shipped },
  { value: OrderStatus.DELIVERED, label: ORDER_STATUS_LABELS.delivered },
  { value: OrderStatus.CANCELLED, label: ORDER_STATUS_LABELS.cancelled }
];

@Component({
  selector: 'app-vendor-orders',
  standalone: true,
  imports: [
    CommonModule, FormsModule, ReactiveFormsModule,
    MatButtonModule, MatIconModule, MatPaginatorModule, MatProgressSpinnerModule,
    LoadingSpinnerComponent, ErrorStateComponent, EmptyStateComponent
  ],
  template: `
    <div class="orders-page">

      <!-- Header -->
      <div class="page-header">
        <div class="header-left">
          <h1 class="page-title">Gestion des Commandes</h1>
          <span class="total-count">{{ total() }} commande(s){{ status() ? ' · ' + statusLabels[status()!] : '' }}</span>
        </div>
        <div class="header-right">
          <label class="search">
            <mat-icon aria-hidden="true">search</mat-icon>
            <input type="search" [formControl]="searchControl" placeholder="N° de commande, client…" aria-label="Rechercher une commande">
          </label>
          <button type="button" class="refresh-btn" (click)="reload()" aria-label="Rafraîchir" title="Rafraîchir">
            <mat-icon>refresh</mat-icon>
          </button>
        </div>
      </div>

      <!-- Tab bar -->
      <div class="tab-bar" role="tablist" aria-label="Filtrer par statut">
        @for (tab of tabs; track tab.value) {
          <button type="button" role="tab" class="tab-item" [class.tab-active]="status() === (tab.value || null)"
            [attr.aria-selected]="status() === (tab.value || null)" (click)="selectTab(tab.value)">
            {{ tab.label }}
          </button>
        }
      </div>

      <div class="tab-content">
        @if (isLoading()) {
          <app-loading-spinner message="Chargement des commandes…"></app-loading-spinner>
        } @else if (hasError()) {
          <app-error-state message="Impossible de charger les commandes." (retry)="reload()"></app-error-state>
        } @else if (orders().length === 0) {
          <app-empty-state icon="inbox" title="Aucune commande"
            [description]="searchControl.value ? 'Aucun résultat pour cette recherche.' : 'Les nouvelles commandes apparaîtront ici.'"
            [compact]="true"></app-empty-state>
        } @else {
          @for (order of orders(); track order.id) {
            <article class="order-card" [style.border-left-color]="'var(--status-' + order.status + ')'">
              <div class="card-body card-body-pending">

                <!-- Info block -->
                <div class="order-info">
                  <div class="order-top-row">
                    <div>
                      <span class="order-number">{{ order.orderNumber }}</span>
                      <span class="order-date">{{ order.createdAt | date:'dd/MM/yyyy à HH:mm' }}</span>
                    </div>
                    <span class="status-chip"
                      [style.background]="'var(--status-' + order.status + '-bg)'"
                      [style.color]="'var(--status-' + order.status + ')'">{{ statusLabels[order.status] }}</span>
                  </div>

                  <div class="order-meta">
                    @if (order.customer; as c) {
                      <span class="font-medium">{{ c.firstName }} {{ c.lastName }}</span>
                      <span class="meta-sep">•</span>
                    }
                    <span>{{ order.items.length }} article(s)</span>
                    <span class="meta-sep">•</span>
                    Vos lignes&nbsp;: <strong class="amount-green">{{ (order.vendorSubtotal ?? 0) | number:'1.0-0' }} FCFA</strong>
                  </div>

                  <div class="address-row">
                    <mat-icon class="addr-icon" aria-hidden="true">location_on</mat-icon>
                    <span>
                      {{ order.shippingAddress.fullName }} · {{ order.shippingAddress.phone }}<br>
                      {{ order.shippingAddress.street }}, {{ order.shippingAddress.city }} ({{ order.shippingAddress.region }})
                    </span>
                  </div>

                  <div class="items-chips">
                    @for (item of order.items; track item.id) {
                      <span class="item-chip">{{ item.productName || item.name }} ×{{ item.quantity }} {{ item.unit }} — {{ item.total | number:'1.0-0' }} FCFA</span>
                    }
                  </div>

                  <div class="pay-row">
                    {{ paymentMethodLabels[order.paymentMethod] }} · {{ paymentStatusLabels[order.paymentStatus] }}
                    @if (order.notes) { <span class="meta-sep">•</span> Note client : « {{ order.notes }} » }
                  </div>

                  <button type="button" class="history-toggle" (click)="toggleHistory(order.id)"
                    [attr.aria-expanded]="expandedId() === order.id">
                    <mat-icon>{{ expandedId() === order.id ? 'expand_less' : 'history' }}</mat-icon>
                    Historique ({{ order.history.length }})
                  </button>

                  @if (expandedId() === order.id) {
                    <ol class="history">
                      @for (h of order.history; track $index) {
                        <li>
                          <span class="h-dot" [style.background]="'var(--status-' + h.status + ')'"></span>
                          <strong>{{ statusLabels[h.status] }}</strong>
                          <span class="h-date">{{ h.createdAt | date:'dd/MM/yyyy HH:mm' }}</span>
                          @if (h.note) { <span class="h-note">— {{ h.note }}</span> }
                        </li>
                      }
                    </ol>
                  }
                </div>

                <!-- Action -->
                @if (nextStep(order); as next) {
                  <div class="order-actions">
                    <input class="note-input" type="text" maxlength="500" placeholder="Note (optionnelle)"
                      [attr.aria-label]="'Note pour la commande ' + order.orderNumber"
                      [ngModel]="notes[order.id] || ''" (ngModelChange)="notes[order.id] = $event">
                    <button type="button" class="btn-process" (click)="advance(order, next.status)"
                      [disabled]="processingId() === order.id">
                      @if (processingId() === order.id) {
                        <mat-progress-spinner diameter="16" mode="indeterminate"></mat-progress-spinner>
                      } @else {
                        <mat-icon>{{ next.icon }}</mat-icon>
                        <span>{{ next.label }}</span>
                      }
                    </button>
                  </div>
                }
              </div>
            </article>
          }
        }

        <mat-paginator [length]="total()" [pageIndex]="page() - 1" [pageSize]="size()"
          [pageSizeOptions]="[10, 20, 50]" (page)="onPage($event)" showFirstLastButtons
          aria-label="Pagination des commandes"></mat-paginator>
      </div>
    </div>
  `,
  styles: [`
    .orders-page { min-height: 100%; box-sizing: border-box; }

    .page-header { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; flex-wrap: wrap; margin-bottom: 20px; }
    .page-title { font-size: 1.4rem; font-weight: 800; color: #0f172a; margin: 0 0 4px; line-height: 1.2; }
    .total-count { font-size: 0.82rem; color: #94a3b8; }
    .header-right { display: flex; gap: 8px; align-items: center; }
    .search {
      display: flex; align-items: center; gap: 6px; background: #fff;
      border: 1px solid #e2e8f0; border-radius: 10px; padding: 0 10px; height: 38px;
    }
    .search mat-icon { font-size: 18px; width: 18px; height: 18px; color: #94a3b8; }
    .search input { border: none; outline: none; background: transparent; font-size: 0.85rem; min-width: 200px; }
    .refresh-btn {
      display: flex; align-items: center; justify-content: center;
      width: 38px; height: 38px; border-radius: 10px; border: 1px solid #e2e8f0;
      background: #fff; color: #64748b; cursor: pointer; transition: background 0.15s, color 0.15s; flex-shrink: 0;
    }
    .refresh-btn:hover { background: #f1f5f9; color: #0f172a; }
    .refresh-btn mat-icon { font-size: 20px; width: 20px; height: 20px; }

    .tab-bar {
      display: flex; gap: 4px; background: #fff; border: 1px solid #f1f5f9;
      border-radius: 12px 12px 0 0; padding: 8px 12px 0; border-bottom: none; overflow-x: auto;
    }
    .tab-item {
      display: flex; align-items: center; gap: 8px; padding: 10px 18px;
      font-size: 0.875rem; font-weight: 500; color: #64748b; background: transparent;
      border: none; border-bottom: 2px solid transparent; cursor: pointer;
      border-radius: 8px 8px 0 0; transition: color 0.15s; white-space: nowrap;
    }
    .tab-item:hover { color: #0f172a; }
    .tab-active { color: #16a34a !important; font-weight: 700; border-bottom: 2px solid #16a34a; }

    .tab-content {
      background: #fff; border: 1px solid #f1f5f9; border-top: none;
      border-radius: 0 0 12px 12px; padding: 20px; display: flex; flex-direction: column; gap: 12px;
    }

    .order-card { background: #fff; border: 1px solid #f1f5f9; border-radius: 12px; border-left: 4px solid #e2e8f0; overflow: hidden; }
    .card-body-pending { display: flex; flex-direction: row; gap: 24px; padding: 20px; align-items: flex-start; }
    @media (max-width: 640px) { .card-body-pending { flex-direction: column; } }

    .order-info { flex: 1; min-width: 0; }
    .order-top-row { display: flex; justify-content: space-between; align-items: flex-start; gap: 12px; margin-bottom: 10px; flex-wrap: wrap; }
    .order-number { display: block; font-family: 'Courier New', Courier, monospace; font-size: 0.9rem; font-weight: 700; color: #0f172a; letter-spacing: 0.03em; }
    .order-date { display: block; font-size: 0.75rem; color: #94a3b8; margin-top: 2px; }
    .order-meta { font-size: 0.85rem; color: #64748b; margin-bottom: 10px; }
    .meta-sep { margin: 0 6px; color: #cbd5e1; }
    .amount-green { color: #15803d; }
    .address-row {
      display: flex; align-items: flex-start; gap: 6px; font-size: 0.82rem; color: #64748b;
      background: #f8fafc; padding: 8px 10px; border-radius: 8px; margin-bottom: 10px;
    }
    .addr-icon { font-size: 15px; width: 15px; height: 15px; margin-top: 1px; flex-shrink: 0; color: #94a3b8; }
    .items-chips { display: flex; flex-wrap: wrap; gap: 6px; }
    .item-chip { font-size: 0.75rem; background: #eff6ff; color: #1d4ed8; padding: 3px 8px; border-radius: 6px; }
    .pay-row { font-size: 0.75rem; color: #94a3b8; margin-top: 10px; }

    .history-toggle {
      display: inline-flex; align-items: center; gap: 4px; margin-top: 10px;
      background: none; border: none; padding: 0; cursor: pointer;
      font-size: 0.78rem; font-weight: 600; color: #64748b;
    }
    .history-toggle mat-icon { font-size: 16px; width: 16px; height: 16px; }
    .history { list-style: none; margin: 8px 0 0; padding: 0; display: flex; flex-direction: column; gap: 6px; }
    .history li { display: flex; align-items: center; gap: 8px; font-size: 0.78rem; color: #334155; flex-wrap: wrap; }
    .h-dot { width: 8px; height: 8px; border-radius: 50%; flex-shrink: 0; }
    .h-date { color: #94a3b8; }
    .h-note { color: #64748b; font-style: italic; }

    .status-chip { display: inline-flex; align-items: center; padding: 3px 10px; border-radius: 999px; font-size: 0.72rem; font-weight: 700; white-space: nowrap; }

    .order-actions { display: flex; flex-direction: column; gap: 8px; min-width: 170px; justify-content: center; flex-shrink: 0; }
    .note-input { border: 1px solid #e2e8f0; border-radius: 8px; padding: 7px 10px; font-size: 0.8rem; outline: none; }
    .note-input:focus { border-color: #16a34a; }
    .btn-process {
      display: flex; align-items: center; justify-content: center; gap: 6px;
      padding: 9px 16px; border-radius: 8px; border: none; background: #16a34a; color: #fff;
      font-size: 0.875rem; font-weight: 600; cursor: pointer; transition: background 0.15s;
    }
    .btn-process:hover:not(:disabled) { background: #15803d; }
    .btn-process:disabled { opacity: 0.55; cursor: not-allowed; }
    .btn-process mat-icon { font-size: 17px; width: 17px; height: 17px; }
  `]
})
export class VendorOrdersComponent implements OnInit {
  private readonly orderService = inject(OrderService);
  private readonly notification = inject(NotificationService);
  private readonly route = inject(ActivatedRoute);
  private readonly destroyRef = inject(DestroyRef);

  readonly tabs = TABS;
  readonly statusLabels = ORDER_STATUS_LABELS;
  readonly paymentMethodLabels = PAYMENT_METHOD_LABELS;
  readonly paymentStatusLabels = PAYMENT_STATUS_LABELS;

  readonly orders = signal<Order[]>([]);
  readonly total = signal(0);
  readonly page = signal(1);
  readonly size = signal(20);
  readonly status = signal<OrderStatus | null>(null);
  readonly isLoading = signal(true);
  readonly hasError = signal(false);
  readonly processingId = signal<number | null>(null);
  readonly expandedId = signal<number | null>(null);

  readonly searchControl = new FormControl(this.route.snapshot.queryParamMap.get('q') ?? '', { nonNullable: true });
  notes: Record<number, string> = {};

  private readonly reload$ = new Subject<void>();

  ngOnInit(): void {
    this.reload$.pipe(
      tap(() => {
        this.isLoading.set(true);
        this.hasError.set(false);
      }),
      switchMap(() => this.orderService.getVendorOrders({
        page: this.page(),
        size: this.size(),
        status: this.status() ?? undefined,
        q: this.searchControl.value.trim() || undefined
      }).pipe(
        catchError(() => {
          this.hasError.set(true);
          this.isLoading.set(false);
          return EMPTY;
        })
      )),
      takeUntilDestroyed(this.destroyRef)
    ).subscribe((result: Page<Order>) => {
      this.orders.set(result.items);
      this.total.set(result.total);
      this.isLoading.set(false);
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
  }

  selectTab(value: OrderStatus | ''): void {
    this.status.set(value || null);
    this.page.set(1);
    this.reload();
  }

  onPage(event: PageEvent): void {
    this.page.set(event.pageIndex + 1);
    this.size.set(event.pageSize);
    this.reload();
  }

  nextStep(order: Order) {
    return VENDOR_NEXT_STATUS[order.status] ?? null;
  }

  toggleHistory(id: number): void {
    this.expandedId.set(this.expandedId() === id ? null : id);
  }

  advance(order: Order, next: OrderStatus): void {
    this.processingId.set(order.id);
    const note = this.notes[order.id]?.trim() || undefined;
    this.orderService.updateOrderStatus(order.id, next, note).pipe(
      finalize(() => this.processingId.set(null)),
      takeUntilDestroyed(this.destroyRef)
    ).subscribe(updated => {
      // La réponse contient toutes les lignes de la commande : on conserve la vue vendeur (ses lignes uniquement).
      this.orders.update(list => list.map(o => o.id === order.id
        ? { ...o, status: updated.status, history: updated.history, updatedAt: updated.updatedAt,
            paymentStatus: updated.paymentStatus, deliveryDate: updated.deliveryDate,
            estimatedDeliveryDate: updated.estimatedDeliveryDate }
        : o));
      delete this.notes[order.id];
      this.notification.success(`Commande ${order.orderNumber} : ${ORDER_STATUS_LABELS[updated.status]}`);
    });
  }
}
