import { Component, DestroyRef, OnInit, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { CommonModule } from '@angular/common';
import { ActivatedRoute } from '@angular/router';
import { FormControl, FormsModule, ReactiveFormsModule } from '@angular/forms';
import { MatIconModule } from '@angular/material/icon';
import { MatPaginatorModule, PageEvent } from '@angular/material/paginator';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatDialog } from '@angular/material/dialog';
import { Subject, debounceTime, distinctUntilChanged, filter, finalize, switchMap, tap, catchError, EMPTY } from 'rxjs';

import { OrderService } from '@core/services/order.service';
import { NotificationService } from '@core/services/notification.service';
import {
  ORDER_STATUS_LABELS,
  Order,
  OrderStatus,
  PAYMENT_METHOD_LABELS,
  PAYMENT_STATUS_LABELS,
  VendorOrder
} from '@shared/models/order.model';
import { Page } from '@shared/models/common.model';
import { ErrorStateComponent } from '@shared/components/error-state/error-state.component';
import { EmptyStateComponent } from '@shared/components/empty-state/empty-state.component';
import { ReasonDialogComponent, ReasonDialogData } from '@shared/components/reason-dialog/reason-dialog.component';

/** Statuts où le vendeur peut encore annuler SA partie (avant expédition). */
const VENDOR_CANCELLABLE: OrderStatus[] = [OrderStatus.PENDING, OrderStatus.CONFIRMED, OrderStatus.PROCESSING];

/** Transitions autorisées au vendeur sur SA sous-commande (machine à états de l'API). L'annulation passe par un dialogue. */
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
MatIconModule, MatPaginatorModule, MatProgressSpinnerModule,
ErrorStateComponent, EmptyStateComponent
  ],
  template: `
    <header class="page-header animate-in">
      <div>
        <span class="eyebrow">Suivi des colis</span>
        <h1>Commandes</h1>
        <p class="page-subtitle">{{ total() }} commande(s){{ status() ? ' · ' + statusLabels[status()!] : '' }}</p>
      </div>
      <div class="bo-page-actions">
        <button type="button" class="btn btn-outline" (click)="reload()">
          <mat-icon aria-hidden="true">refresh</mat-icon> Actualiser
        </button>
      </div>
    </header>

    <div class="bo-stack">
      <div class="bo-toolbar" role="search">
        <label class="bo-search">
          <span class="sr-only">Rechercher une commande</span>
          <mat-icon aria-hidden="true">search</mat-icon>
          <input type="search" [formControl]="searchControl" placeholder="N° de commande, client…">
        </label>
      </div>

      <div class="bo-chips" role="group" aria-label="Filtrer par statut">
        @for (tab of tabs; track tab.value) {
          <button type="button" class="chip" [attr.aria-pressed]="status() === (tab.value || null)" (click)="selectTab(tab.value)">
            {{ tab.label }}
          </button>
        }
      </div>

      <div aria-live="polite">
        @if (isLoading()) {
          <div class="bo-skeleton-list" aria-busy="true" aria-label="Chargement des commandes">
            @for (i of [1, 2, 3]; track i) { <div class="skeleton vo-skel"></div> }
          </div>
        } @else if (hasError()) {
          <app-error-state message="Impossible de charger les commandes." (retry)="reload()"></app-error-state>
        } @else if (orders().length === 0) {
          <app-empty-state icon="inbox" title="Aucune commande"
            [description]="searchControl.value ? 'Aucun résultat pour cette recherche.' : 'Les nouvelles commandes apparaîtront ici.'"
            [compact]="true" iconColor="var(--primary)" iconBackground="var(--primary-tint)"></app-empty-state>
        } @else {
          <ul class="vo-list stagger">
            @for (order of orders(); track order.id) {
              <li>
                <article class="vo-card" [attr.aria-labelledby]="'vo-' + order.id">
                  <div class="vo-info">
                    <div class="vo-top">
                      <div>
                        <h2 class="vo-number bo-mono" [id]="'vo-' + order.id">{{ order.orderNumber }}</h2>
                        <p class="bo-cell-sub">{{ order.createdAt | date:'dd/MM/yyyy à HH:mm' }}</p>
                      </div>
                      <span class="status-pill" [attr.data-status]="order.status">{{ statusLabels[order.status] }}</span>
                    </div>

                    <p class="vo-meta">
                      @if (order.customer; as c) { <strong>{{ c.firstName }} {{ c.lastName }}</strong> · }
                      {{ order.items.length }} article(s)
                      @if (mine(order); as sub) { · Colis <span class="bo-mono">{{ sub.number }}</span> }
                    </p>

                    @if (mine(order); as sub) {
                      <dl class="vo-money" [attr.aria-label]="'Montants de votre partie, commande ' + order.orderNumber">
                        <div>
                          <dt>Vos lignes</dt>
                          <dd>{{ sub.subtotal | number:'1.0-0' }} FCFA</dd>
                        </div>
                        <div>
                          <dt>Commission LocalMarket ({{ sub.commissionRate | percent:'1.0-1' }})</dt>
                          <dd>−{{ sub.commissionAmount | number:'1.0-0' }} FCFA</dd>
                        </div>
                        <div class="vo-net" [class.is-void]="sub.status === 'cancelled'">
                          <dt>Net à recevoir</dt>
                          <dd>
                            @if (sub.status === 'cancelled') { 0 FCFA <span class="bo-cell-sub">(partie annulée)</span> }
                            @else {
                              {{ sub.payoutAmount | number:'1.0-0' }} FCFA
                              @if (sub.payoutId) { <span class="badge badge-success">Reversé</span> }
                            }
                          </dd>
                        </div>
                      </dl>
                      @if (sub.status === 'cancelled' && sub.cancelReason) {
                        <p class="vo-cancelled"><mat-icon aria-hidden="true">info</mat-icon> Vous avez annulé votre partie : « {{ sub.cancelReason }} »</p>
                      }
                    } @else {
                      <p class="vo-meta">Vos lignes :
                        <span class="price">{{ (order.vendorSubtotal ?? 0) | number:'1.0-0' }}<span class="currency">FCFA</span></span>
                      </p>
                    }

                    <div class="vo-address">
                      <mat-icon aria-hidden="true">location_on</mat-icon>
                      <span>
                        {{ order.shippingAddress.fullName }} · {{ order.shippingAddress.phone }}<br>
                        {{ order.shippingAddress.street }}, {{ order.shippingAddress.city }} ({{ order.shippingAddress.region }})
                      </span>
                    </div>

                    <ul class="vo-items" aria-label="Articles">
                      @for (item of order.items; track item.id) {
                        <li>
                          <span>{{ item.productName || item.name }} <span class="bo-cell-sub">× {{ item.quantity }} {{ item.unit }}</span></span>
                          <span class="price">{{ item.total | number:'1.0-0' }}<span class="currency">FCFA</span></span>
                        </li>
                      }
                    </ul>

                    <p class="bo-muted vo-pay">
                      {{ paymentMethodLabels[order.paymentMethod] }} · {{ paymentStatusLabels[order.paymentStatus] }}
                      @if (order.notes) { · Note client : « {{ order.notes }} » }
                    </p>

                    <button type="button" class="btn btn-ghost btn-sm vo-history-btn" (click)="toggleHistory(order.id)"
                      [attr.aria-expanded]="expandedId() === order.id" [attr.aria-controls]="'vo-h-' + order.id">
                      <mat-icon aria-hidden="true">{{ expandedId() === order.id ? 'expand_less' : 'history' }}</mat-icon>
                      Historique ({{ order.history.length }})
                    </button>

                    @if (expandedId() === order.id) {
                      <ol class="vo-history" [id]="'vo-h-' + order.id">
                        @for (h of order.history; track $index) {
                          <li>
                            <span class="status-pill" [attr.data-status]="h.status">{{ statusLabels[h.status] }}</span>
                            <span class="bo-cell-sub">{{ h.createdAt | date:'dd/MM/yyyy HH:mm' }}</span>
                            @if (h.note) { <span class="vo-note">{{ h.note }}</span> }
                          </li>
                        }
                      </ol>
                    }
                  </div>

                  @if (nextStep(order); as next) {
                    <div class="vo-actions">
                      <label class="sr-only" [for]="'vo-note-' + order.id">Note pour la commande {{ order.orderNumber }}</label>
                      <input class="bo-input" [id]="'vo-note-' + order.id" type="text" maxlength="500" placeholder="Note (optionnelle)"
                        [ngModel]="notes[order.id] || ''" (ngModelChange)="notes[order.id] = $event">
                      <button type="button" class="btn" [class.btn-accent]="order.status === 'pending'" [class.btn-primary]="order.status !== 'pending'" (click)="advance(order, next.status)"
                        [disabled]="processingId() === order.id">
                        @if (processingId() === order.id) {
                          <mat-progress-spinner diameter="18" mode="indeterminate" aria-label="Mise à jour…"></mat-progress-spinner>
                        } @else {
                          <mat-icon aria-hidden="true">{{ next.icon }}</mat-icon>
                        }
                        <span>{{ next.label }}</span>
                      </button>
                      @if (canCancel(order)) {
                        <button type="button" class="btn btn-ghost btn-sm vo-cancel" (click)="cancelMyPart(order)"
                          [disabled]="processingId() === order.id"
                          [attr.aria-label]="'Annuler ma partie de la commande ' + order.orderNumber + ' (ma boutique uniquement)'">
                          <mat-icon aria-hidden="true">remove_shopping_cart</mat-icon>
                          <span>Annuler ma partie</span>
                        </button>
                        <p class="bo-cell-sub vo-cancel-hint">Concerne uniquement les articles de votre boutique.</p>
                      }
                    </div>
                  }
                </article>
              </li>
            }
          </ul>
        }
      </div>

      <div class="bo-table-foot">
        <mat-paginator [length]="total()" [pageIndex]="page() - 1" [pageSize]="size()"
          [pageSizeOptions]="[10, 20, 50]" (page)="onPage($event)" showFirstLastButtons
          aria-label="Pagination des commandes"></mat-paginator>
      </div>
    </div>
  `,
  styles: [`
    .vo-skel { height: 180px; }
    .vo-list { display: grid; gap: var(--space-3); margin: 0; padding: 0; list-style: none; }
    .vo-card {
      display: grid; gap: var(--space-4); padding: var(--space-4);
      border: 1px solid var(--border); border-radius: var(--radius-lg);
      background: var(--surface); box-shadow: var(--shadow-xs);
    }
    .vo-info { display: grid; gap: var(--space-3); min-width: 0; }
    .vo-info p { margin: 0; }
    .vo-top { display: flex; flex-wrap: wrap; align-items: flex-start; justify-content: space-between; gap: var(--space-2); }
    .vo-number { margin: 0; font-size: var(--text-base); }
    .vo-meta { color: var(--text-secondary); font-size: var(--text-sm); }
    .vo-address {
      display: flex; gap: var(--space-2); padding: var(--space-2) var(--space-3);
      border-radius: var(--radius-md); background: var(--surface-muted);
      color: var(--text-secondary); font-size: var(--text-sm);
    }
    .vo-address .mat-icon { flex-shrink: 0; font-size: 18px; width: 18px; height: 18px; color: var(--primary); }
    .vo-items { display: grid; gap: var(--space-1); margin: 0; padding: 0; list-style: none; font-size: var(--text-sm); }
    .vo-items li { display: flex; justify-content: space-between; gap: var(--space-3); }
    .vo-history-btn { justify-self: start; padding-inline: var(--space-2); }
    .vo-history { display: grid; gap: var(--space-2); margin: 0; padding: 0; list-style: none; }
    .vo-history li { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-2); }
    .vo-note { flex-basis: 100%; color: var(--text-secondary); font-size: var(--text-sm); font-style: italic; }
    .vo-actions { display: grid; gap: var(--space-2); align-content: start; }
    .vo-actions .mat-mdc-progress-spinner { --mat-progress-spinner-active-indicator-color: currentColor; }
    .vo-cancel { color: var(--danger); min-height: var(--tap-target); }
    .vo-cancel-hint { margin: 0; text-align: center; }
    .vo-money { display: grid; gap: var(--space-1); margin: 0; padding: var(--space-2) var(--space-3); border: 1px solid var(--border); border-radius: var(--radius-md); font-size: var(--text-sm); }
    .vo-money div { display: flex; flex-wrap: wrap; justify-content: space-between; gap: var(--space-1) var(--space-3); }
    .vo-money dt { color: var(--text-secondary); }
    .vo-money dd { margin: 0; font-variant-numeric: tabular-nums; color: var(--text); display: inline-flex; align-items: center; gap: var(--space-2); }
    .vo-net { padding-top: var(--space-1); border-top: 1px dashed var(--border); font-weight: 700; }
    .vo-net dt { color: var(--text); }
    .vo-net.is-void dd { color: var(--text-muted); }
    .vo-cancelled { display: flex; align-items: flex-start; gap: var(--space-2); padding: var(--space-2) var(--space-3); border-radius: var(--radius-md); background: var(--danger-soft); color: var(--text); font-size: var(--text-sm); }
    .vo-cancelled .mat-icon { flex-shrink: 0; font-size: 18px; width: 18px; height: 18px; color: var(--danger); }
    @media (min-width: 768px) {
      .vo-card { padding: var(--space-5); }
      .vo-card:has(.vo-actions) { grid-template-columns: minmax(0, 1fr) 220px; }
    }
  `]
})
export class VendorOrdersComponent implements OnInit {
  private readonly orderService = inject(OrderService);
  private readonly notification = inject(NotificationService);
  private readonly route = inject(ActivatedRoute);
  private readonly dialog = inject(MatDialog);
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

  /** Sous-commande du vendeur connecté (la vue vendeur n'en contient qu'une). */
  mine(order: Order): VendorOrder | null {
    return order.vendorOrders?.[0] ?? null;
  }

  canCancel(order: Order): boolean {
    return VENDOR_CANCELLABLE.includes(order.status);
  }

  /** Annule la partie de la commande qui concerne la boutique du vendeur (motif obligatoire). */
  cancelMyPart(order: Order): void {
    const data: ReasonDialogData = {
      title: `Annuler ma partie de la commande ${order.orderNumber} ?`,
      message: 'Seuls les articles de votre boutique sont annulés, leur stock vous est restitué. '
        + 'Les autres boutiques de la commande ne sont pas concernées. Le client est prévenu avec votre motif. Cette action est définitive.',
      label: "Motif (ex. rupture de stock)",
      confirmText: 'Annuler ma partie',
      required: true
    };
    this.dialog.open<ReasonDialogComponent, ReasonDialogData, string>(ReasonDialogComponent, { data, width: '480px', maxWidth: 'calc(100vw - 32px)' })
      .afterClosed()
      .pipe(
        filter((reason): reason is string => reason !== undefined),
        tap(() => this.processingId.set(order.id)),
        switchMap(reason => this.orderService.updateOrderStatus(order.id, OrderStatus.CANCELLED, reason).pipe(
          finalize(() => this.processingId.set(null))
        )),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe(updated => {
        this.merge(order.id, updated);
        this.notification.success(`Votre partie de la commande ${order.orderNumber} est annulée`);
      });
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
      this.merge(order.id, updated);
      delete this.notes[order.id];
      this.notification.success(`Commande ${order.orderNumber} : ${ORDER_STATUS_LABELS[updated.status]}`);
    });
  }

  /** Reporte la réponse (vue vendeur : sa sous-commande) dans la liste, sans perdre le client. */
  private merge(id: number, updated: Order): void {
    this.orders.update(list => list.map(o => o.id === id
      ? { ...o, status: updated.status, history: updated.history, updatedAt: updated.updatedAt,
          paymentStatus: updated.paymentStatus, deliveryDate: updated.deliveryDate,
          estimatedDeliveryDate: updated.estimatedDeliveryDate,
          vendorOrders: updated.vendorOrders ?? o.vendorOrders, refundDue: updated.refundDue ?? o.refundDue }
      : o));
  }
}
