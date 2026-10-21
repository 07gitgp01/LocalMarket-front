import { Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { catchError, debounceTime, distinctUntilChanged, filter, map, of, switchMap, tap } from 'rxjs';
import { MatIconModule } from '@angular/material/icon';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { MatMenuModule } from '@angular/material/menu';
import { MatPaginatorModule, PageEvent } from '@angular/material/paginator';
import { MatDialog } from '@angular/material/dialog';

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
import { EmptyStateComponent } from '@shared/components/empty-state/empty-state.component';
import { ErrorStateComponent } from '@shared/components/error-state/error-state.component';
import { ReasonDialogComponent, ReasonDialogData } from '../shared/reason-dialog.component';

/** Machine à états des commandes (miroir de l'API). L'annulation passe par le dialog dédié. */
const NEXT_STATUSES: Record<OrderStatus, OrderStatus[]> = {
    [OrderStatus.PENDING]: [OrderStatus.CONFIRMED, OrderStatus.PROCESSING, OrderStatus.CANCELLED],
    [OrderStatus.CONFIRMED]: [OrderStatus.PROCESSING, OrderStatus.SHIPPED, OrderStatus.CANCELLED],
    [OrderStatus.PROCESSING]: [OrderStatus.SHIPPED, OrderStatus.CANCELLED],
    [OrderStatus.SHIPPED]: [OrderStatus.DELIVERED],
    [OrderStatus.DELIVERED]: [OrderStatus.REFUNDED],
    [OrderStatus.CANCELLED]: [],
    [OrderStatus.REFUNDED]: []
};

interface OrderQuery {
    page: number;
    size: number;
    status: OrderStatus | '';
    q: string;
    reload: number;
}

type LoadState = { kind: 'loading' } | { kind: 'error' } | { kind: 'loaded'; page: Page<Order> };

@Component({
    selector: 'app-admin-orders',
    standalone: true,
    imports: [
        CommonModule,
        RouterLink,
        ReactiveFormsModule,
        MatIconModule,
        MatButtonModule,
        MatFormFieldModule,
        MatInputModule,
        MatSelectModule,
        MatMenuModule,
        MatPaginatorModule,
        LoadingSpinnerComponent,
        EmptyStateComponent,
        ErrorStateComponent
    ],
    template: `
        <div class="orders-page">
            <div class="page-header">
                <div>
                    <h1>Commandes</h1>
                    <p>{{ total() | number }} commande(s)</p>
                </div>
                <button mat-stroked-button (click)="refresh()">
                    <mat-icon>refresh</mat-icon>
                    Actualiser
                </button>
            </div>

            <div class="filters">
                <mat-form-field appearance="outline" class="search-field">
                    <mat-label>Rechercher un numéro de commande</mat-label>
                    <mat-icon matPrefix>search</mat-icon>
                    <input matInput [formControl]="searchControl" placeholder="LM-...">
                </mat-form-field>
                <mat-form-field appearance="outline">
                    <mat-label>Statut</mat-label>
                    <mat-select [value]="query().status" (selectionChange)="setStatus($event.value)">
                        <mat-option value="">Tous les statuts</mat-option>
                        @for (s of statuses; track s) {
                            <mat-option [value]="s">{{ statusLabels[s] }}</mat-option>
                        }
                    </mat-select>
                </mat-form-field>
            </div>

            @switch (state().kind) {
                @case ('loading') {
                    <app-loading-spinner message="Chargement des commandes..."></app-loading-spinner>
                }
                @case ('error') {
                    <app-error-state message="Impossible de charger les commandes." (retry)="refresh()"></app-error-state>
                }
                @default {
                    @if (orders().length === 0) {
                        <app-empty-state icon="receipt_long" title="Aucune commande"
                            description="Aucune commande ne correspond à ces critères."></app-empty-state>
                    } @else {
                        <div class="table-wrapper">
                            <table class="orders-table">
                                <thead>
                                    <tr>
                                        <th scope="col"><span class="sr-only">Détail</span></th>
                                        <th scope="col">N°</th>
                                        <th scope="col">Date</th>
                                        <th scope="col">Client</th>
                                        <th scope="col">Articles</th>
                                        <th scope="col">Total</th>
                                        <th scope="col">Paiement</th>
                                        <th scope="col">Statut</th>
                                        <th scope="col">Actions</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    @for (order of orders(); track order.id) {
                                        <tr [class.expanded]="expandedId() === order.id">
                                            <td>
                                                <button mat-icon-button (click)="toggle(order.id)"
                                                    [attr.aria-expanded]="expandedId() === order.id"
                                                    [attr.aria-label]="'Détail de la commande ' + order.orderNumber">
                                                    <mat-icon>{{ expandedId() === order.id ? 'expand_less' : 'expand_more' }}</mat-icon>
                                                </button>
                                            </td>
                                            <td class="order-number">{{ order.orderNumber }}</td>
                                            <td>{{ order.createdAt | date:'dd/MM/yyyy HH:mm' }}</td>
                                            <td>
                                                @if (order.customer; as c) {
                                                    <div class="customer">
                                                        <strong>{{ c.firstName }} {{ c.lastName }}</strong>
                                                        <span>{{ c.email }}</span>
                                                    </div>
                                                } @else {
                                                    <span class="muted">—</span>
                                                }
                                            </td>
                                            <td>{{ itemCount(order) }}</td>
                                            <td class="amount">{{ order.total | number:'1.0-0' }} FCFA</td>
                                            <td>
                                                <div class="payment">
                                                    <span>{{ paymentLabels[order.paymentMethod] }}</span>
                                                    <span class="pay-status" [attr.data-status]="order.paymentStatus">{{ paymentStatusLabels[order.paymentStatus] }}</span>
                                                </div>
                                            </td>
                                            <td><span class="status-chip" [attr.data-status]="order.status">{{ statusLabels[order.status] }}</span></td>
                                            <td>
                                                @if (nextStatuses(order).length) {
                                                    <button mat-stroked-button [matMenuTriggerFor]="statusMenu" [disabled]="busyId() === order.id">
                                                        Changer le statut
                                                        <mat-icon iconPositionEnd>arrow_drop_down</mat-icon>
                                                    </button>
                                                    <mat-menu #statusMenu="matMenu">
                                                        @for (next of nextStatuses(order); track next) {
                                                            @if (next === cancelledStatus) {
                                                                <button mat-menu-item class="danger" (click)="cancel(order)">
                                                                    <mat-icon>cancel</mat-icon>
                                                                    <span>Annuler la commande…</span>
                                                                </button>
                                                            } @else {
                                                                <button mat-menu-item (click)="changeStatus(order, next)">
                                                                    <mat-icon>arrow_forward</mat-icon>
                                                                    <span>{{ statusLabels[next] }}</span>
                                                                </button>
                                                            }
                                                        }
                                                    </mat-menu>
                                                } @else {
                                                    <span class="muted">—</span>
                                                }
                                            </td>
                                        </tr>
                                        @if (expandedId() === order.id) {
                                            <tr class="detail-row">
                                                <td colspan="9">
                                                    <div class="detail">
                                                        <section>
                                                            <h3>Articles</h3>
                                                            <ul class="items">
                                                                @for (item of order.items; track item.id) {
                                                                    <li>
                                                                        @if (item.image) {
                                                                            <img [src]="item.image" [alt]="item.productName || item.name" width="40" height="40">
                                                                        }
                                                                        <a [routerLink]="['/products', item.productId]">{{ item.productName || item.name }}</a>
                                                                        <span class="muted">{{ item.quantity }} × {{ item.price | number:'1.0-0' }} FCFA</span>
                                                                        <strong>{{ item.total | number:'1.0-0' }} FCFA</strong>
                                                                    </li>
                                                                }
                                                            </ul>
                                                            <dl class="totals">
                                                                <dt>Sous-total</dt><dd>{{ order.subtotal | number:'1.0-0' }} FCFA</dd>
                                                                <dt>Livraison</dt><dd>{{ order.shippingCost | number:'1.0-0' }} FCFA</dd>
                                                                @if (order.discount) {
                                                                    <dt>Remise</dt><dd>-{{ order.discount | number:'1.0-0' }} FCFA</dd>
                                                                }
                                                                <dt>Total</dt><dd><strong>{{ order.total | number:'1.0-0' }} FCFA</strong></dd>
                                                            </dl>
                                                        </section>
                                                        <section>
                                                            <h3>Livraison</h3>
                                                            <address>
                                                                <strong>{{ order.shippingAddress.fullName }}</strong><br>
                                                                {{ order.shippingAddress.street }}<br>
                                                                {{ order.shippingAddress.city }}, {{ order.shippingAddress.region }}<br>
                                                                {{ order.shippingAddress.phone }}
                                                                @if (order.shippingAddress.instructions) {
                                                                    <br><em>{{ order.shippingAddress.instructions }}</em>
                                                                }
                                                            </address>
                                                            @if (order.notes) {
                                                                <p><strong>Note du client :</strong> {{ order.notes }}</p>
                                                            }
                                                            @if (order.cancelReason) {
                                                                <p class="danger"><strong>Motif d'annulation :</strong> {{ order.cancelReason }}</p>
                                                            }
                                                            @if (order.transactionId) {
                                                                <p class="muted">Transaction : {{ order.transactionId }}</p>
                                                            }
                                                        </section>
                                                        <section>
                                                            <h3>Historique</h3>
                                                            <ol class="history">
                                                                @for (event of order.history; track $index) {
                                                                    <li>
                                                                        <span class="status-chip" [attr.data-status]="event.status">{{ statusLabels[event.status] }}</span>
                                                                        <span class="muted">{{ event.createdAt | date:'dd/MM/yyyy HH:mm' }}</span>
                                                                        @if (event.note) {
                                                                            <p>{{ event.note }}</p>
                                                                        }
                                                                    </li>
                                                                } @empty {
                                                                    <li class="muted">Aucun historique</li>
                                                                }
                                                            </ol>
                                                        </section>
                                                    </div>
                                                </td>
                                            </tr>
                                        }
                                    }
                                </tbody>
                            </table>
                        </div>
                        <mat-paginator
                            [length]="total()"
                            [pageIndex]="query().page - 1"
                            [pageSize]="query().size"
                            [pageSizeOptions]="[10, 20, 50, 100]"
                            (page)="onPage($event)"
                            aria-label="Pagination des commandes">
                        </mat-paginator>
                    }
                }
            }
        </div>
    `,
    styles: [`
        .page-header {
            display: flex;
            justify-content: space-between;
            align-items: flex-start;
            gap: 1rem;
            flex-wrap: wrap;
            margin-bottom: 1.5rem;
        }
        .page-header h1 { font-size: 2rem; font-weight: 800; color: var(--text); margin: 0 0 0.25rem; }
        .page-header p { color: var(--text-muted); margin: 0; }

        .filters { display: flex; gap: 1rem; flex-wrap: wrap; }
        .search-field { flex: 1; min-width: 240px; }

        .table-wrapper {
            background: var(--surface);
            border-radius: 16px;
            box-shadow: var(--shadow-sm);
            overflow-x: auto;
        }
        .orders-table { width: 100%; border-collapse: collapse; font-size: 0.9rem; }
        .orders-table th {
            text-align: left;
            padding: 0.875rem 1rem;
            font-size: 0.75rem;
            text-transform: uppercase;
            color: var(--text-muted);
            border-bottom: 1px solid var(--border);
            white-space: nowrap;
        }
        .orders-table td { padding: 0.75rem 1rem; border-bottom: 1px solid var(--border); vertical-align: middle; }
        .orders-table tr.expanded td { background: var(--surface-muted); border-bottom: none; }
        .order-number { font-weight: 700; white-space: nowrap; }
        .amount { font-weight: 700; white-space: nowrap; }
        .customer { display: flex; flex-direction: column; }
        .customer span, .muted { color: var(--text-muted); font-size: 0.85rem; }
        .payment { display: flex; flex-direction: column; gap: 0.25rem; }
        .pay-status { font-size: 0.75rem; font-weight: 600; }
        .pay-status[data-status='paid'] { color: var(--success); }
        .pay-status[data-status='failed'] { color: var(--danger); }
        .pay-status[data-status='pending'] { color: var(--warning); }
        .danger { color: var(--danger); }

        .status-chip {
            display: inline-block;
            padding: 0.25rem 0.625rem;
            border-radius: 999px;
            font-size: 0.75rem;
            font-weight: 600;
            white-space: nowrap;
        }
        .status-chip[data-status='pending'] { color: var(--status-pending); background: var(--status-pending-bg); }
        .status-chip[data-status='confirmed'] { color: var(--status-confirmed); background: var(--status-confirmed-bg); }
        .status-chip[data-status='processing'] { color: var(--status-processing); background: var(--status-processing-bg); }
        .status-chip[data-status='shipped'] { color: var(--status-shipped); background: var(--status-shipped-bg); }
        .status-chip[data-status='delivered'] { color: var(--status-delivered); background: var(--status-delivered-bg); }
        .status-chip[data-status='cancelled'] { color: var(--status-cancelled); background: var(--status-cancelled-bg); }
        .status-chip[data-status='refunded'] { color: var(--status-refunded); background: var(--status-refunded-bg); }

        .detail-row td { background: var(--surface-muted); }
        .detail {
            display: grid;
            grid-template-columns: 2fr 1fr 1fr;
            gap: 1.5rem;
            padding: 0.5rem 0.5rem 1rem;
        }
        @media (max-width: 1024px) { .detail { grid-template-columns: 1fr; } }
        .detail h3 { font-size: 0.95rem; font-weight: 700; margin: 0 0 0.75rem; }
        .items { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 0.5rem; }
        .items li { display: flex; align-items: center; gap: 0.75rem; }
        .items img { border-radius: 6px; object-fit: cover; }
        .items a { flex: 1; color: var(--text); font-weight: 600; text-decoration: none; }
        .items a:hover { text-decoration: underline; }
        .totals { display: grid; grid-template-columns: 1fr auto; gap: 0.25rem 1rem; margin: 1rem 0 0; }
        .totals dt { color: var(--text-muted); }
        .totals dd { margin: 0; text-align: right; }
        address { font-style: normal; line-height: 1.6; }
        .history { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 0.75rem; }
        .history li { display: flex; flex-wrap: wrap; align-items: center; gap: 0.5rem; }
        .history p { flex-basis: 100%; margin: 0; font-size: 0.85rem; }

        .sr-only {
            position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px;
            overflow: hidden; clip: rect(0, 0, 0, 0); border: 0;
        }
    `]
})
export class AdminOrdersComponent {
    private readonly orderService = inject(OrderService);
    private readonly notifications = inject(NotificationService);
    private readonly dialog = inject(MatDialog);
    private readonly route = inject(ActivatedRoute);
    private readonly destroyRef = inject(DestroyRef);

    readonly statusLabels = ORDER_STATUS_LABELS;
    readonly paymentLabels = PAYMENT_METHOD_LABELS;
    readonly paymentStatusLabels = PAYMENT_STATUS_LABELS;
    readonly statuses = Object.values(OrderStatus);
    readonly cancelledStatus = OrderStatus.CANCELLED;

    readonly searchControl = new FormControl('', { nonNullable: true });

    readonly query = signal<OrderQuery>({ page: 1, size: 20, status: this.initialStatus(), q: '', reload: 0 });
    readonly state = signal<LoadState>({ kind: 'loading' });
    readonly expandedId = signal<number | null>(null);
    readonly busyId = signal<number | null>(null);

    readonly orders = computed(() => {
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
            switchMap(q => this.orderService.getOrders({
                page: q.page,
                size: q.size,
                status: q.status || undefined,
                q: q.q || undefined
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

        this.route.queryParamMap.pipe(
            map(params => this.parseStatus(params.get('status'))),
            filter(status => status !== this.query().status),
            takeUntilDestroyed(this.destroyRef)
        ).subscribe(status => this.query.update(current => ({ ...current, status, page: 1 })));
    }

    setStatus(status: OrderStatus | ''): void {
        this.query.update(current => ({ ...current, status, page: 1 }));
    }

    onPage(event: PageEvent): void {
        this.query.update(current => ({ ...current, page: event.pageIndex + 1, size: event.pageSize }));
    }

    refresh(): void {
        this.query.update(current => ({ ...current, reload: current.reload + 1 }));
    }

    toggle(id: number): void {
        this.expandedId.update(current => (current === id ? null : id));
    }

    itemCount(order: Order): number {
        return order.items.reduce((sum, item) => sum + item.quantity, 0);
    }

    nextStatuses(order: Order): OrderStatus[] {
        return NEXT_STATUSES[order.status] ?? [];
    }

    changeStatus(order: Order, status: OrderStatus): void {
        this.busyId.set(order.id);
        this.orderService.updateOrderStatus(order.id, status)
            .pipe(takeUntilDestroyed(this.destroyRef))
            .subscribe({
                next: updated => {
                    this.replace(updated);
                    this.notifications.success(`Commande ${order.orderNumber} : ${ORDER_STATUS_LABELS[status]}`);
                },
                error: () => this.busyId.set(null)
            });
    }

    cancel(order: Order): void {
        const data: ReasonDialogData = {
            title: `Annuler la commande ${order.orderNumber}`,
            message: 'Le stock des articles sera restitué. Cette action est définitive.',
            label: "Motif d'annulation",
            confirmText: 'Annuler la commande',
            required: true
        };
        this.dialog.open<ReasonDialogComponent, ReasonDialogData, string>(ReasonDialogComponent, { data, width: '480px' })
            .afterClosed()
            .pipe(
                filter((reason): reason is string => reason !== undefined),
                tap(() => this.busyId.set(order.id)),
                switchMap(reason => this.orderService.cancelOrder(order.id, reason)),
                takeUntilDestroyed(this.destroyRef)
            )
            .subscribe({
                next: updated => {
                    this.replace(updated);
                    this.notifications.success(`Commande ${order.orderNumber} annulée`);
                },
                error: () => this.busyId.set(null)
            });
    }

    /** Remplace la commande dans la page courante (en conservant le client, absent de certaines réponses). */
    private replace(updated: Order): void {
        this.busyId.set(null);
        this.state.update(state => {
            if (state.kind !== 'loaded') return state;
            const items = state.page.items.map(o =>
                o.id === updated.id ? { ...updated, customer: updated.customer ?? o.customer } : o);
            return { kind: 'loaded', page: { ...state.page, items } };
        });
    }

    private initialStatus(): OrderStatus | '' {
        return this.parseStatus(this.route.snapshot.queryParamMap.get('status'));
    }

    private parseStatus(value: string | null): OrderStatus | '' {
        return value && (Object.values(OrderStatus) as string[]).includes(value) ? value as OrderStatus : '';
    }
}
