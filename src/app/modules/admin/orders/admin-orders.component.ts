import { Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { catchError, debounceTime, distinctUntilChanged, filter, map, of, switchMap, tap } from 'rxjs';
import { MatIconModule } from '@angular/material/icon';
import { MatButtonModule } from '@angular/material/button';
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
        MatMenuModule,
        MatPaginatorModule,
        EmptyStateComponent,
        ErrorStateComponent
    ],
    template: `
        <header class="page-header animate-in">
            <div>
                <h1>Commandes</h1>
                <p class="page-subtitle">{{ total() | number }} commande(s){{ query().status ? ' · ' + $any(statusLabels)[query().status] : '' }}</p>
            </div>
            <div class="bo-page-actions">
                <button type="button" class="btn btn-outline" (click)="refresh()">
                    <mat-icon aria-hidden="true">refresh</mat-icon> Actualiser
                </button>
            </div>
        </header>

        <div class="bo-stack">
            <div class="bo-toolbar" role="search">
                <label class="bo-search">
                    <span class="sr-only">Rechercher un numéro de commande</span>
                    <mat-icon aria-hidden="true">search</mat-icon>
                    <input type="search" [formControl]="searchControl" placeholder="N° de commande (LM-…)">
                </label>
            </div>

            <div class="bo-chips" role="group" aria-label="Filtrer par statut">
                <button type="button" class="chip" [attr.aria-pressed]="query().status === ''" (click)="setStatus('')">Toutes</button>
                @for (s of statuses; track s) {
                    <button type="button" class="chip" [attr.aria-pressed]="query().status === s" (click)="setStatus(s)">{{ statusLabels[s] }}</button>
                }
            </div>

            <div aria-live="polite">
                @switch (state().kind) {
                    @case ('loading') {
                        <div class="bo-skeleton-list" aria-busy="true" aria-label="Chargement des commandes">
                            @for (i of [1, 2, 3, 4, 5]; track i) { <div class="skeleton"></div> }
                        </div>
                    }
                    @case ('error') {
                        <app-error-state message="Impossible de charger les commandes." (retry)="refresh()"></app-error-state>
                    }
                    @default {
                        @if (orders().length === 0) {
                            <app-empty-state icon="receipt_long" title="Aucune commande"
                                description="Aucune commande ne correspond à ces critères."
                                iconColor="var(--primary)" iconBackground="var(--primary-tint)"></app-empty-state>
                        } @else {
                            <div class="bo-table-card">
                                <div class="bo-table-wrap">
                                    <table class="bo-table">
                                        <caption class="sr-only">Commandes de la plateforme</caption>
                                        <thead>
                                            <tr>
                                                <th scope="col">Commande</th>
                                                <th scope="col">Client</th>
                                                <th scope="col">Articles</th>
                                                <th scope="col">Total</th>
                                                <th scope="col">Paiement</th>
                                                <th scope="col">Statut</th>
                                                <th scope="col"><span class="sr-only">Actions</span></th>
                                            </tr>
                                        </thead>
                                        <tbody>
                                            @for (order of orders(); track order.id) {
                                                <tr [class.is-selected]="expandedId() === order.id">
                                                    <td class="bo-td-main">
                                                        <span class="bo-cell-text">
                                                            <span class="bo-mono">{{ order.orderNumber }}</span>
                                                            <span class="bo-cell-sub">{{ order.createdAt | date:'dd/MM/yyyy HH:mm' }}</span>
                                                        </span>
                                                    </td>
                                                    <td data-label="Client">
                                                        @if (order.customer; as c) {
                                                            <span class="bo-cell-text">
                                                                <span class="bo-cell-title">{{ c.firstName }} {{ c.lastName }}</span>
                                                                <span class="bo-cell-sub">{{ c.email }}</span>
                                                            </span>
                                                        } @else { <span class="bo-muted">—</span> }
                                                    </td>
                                                    <td data-label="Articles">{{ itemCount(order) }}</td>
                                                    <td data-label="Total" class="bo-num">
                                                        <span class="price">{{ order.total | number:'1.0-0' }}<span class="currency">FCFA</span></span>
                                                    </td>
                                                    <td data-label="Paiement">
                                                        <span class="bo-cell-text">
                                                            <span>{{ paymentLabels[order.paymentMethod] }}</span>
                                                            <span class="badge" [class.badge-success]="order.paymentStatus === 'paid'"
                                                                [class.badge-danger]="order.paymentStatus === 'failed'"
                                                                [class.badge-warning]="order.paymentStatus === 'pending'">{{ paymentStatusLabels[order.paymentStatus] }}</span>
                                                        </span>
                                                    </td>
                                                    <td data-label="Statut"><span class="status-pill" [attr.data-status]="order.status">{{ statusLabels[order.status] }}</span></td>
                                                    <td class="bo-td-actions">
                                                        <span class="bo-actions">
                                                            @if (nextStatuses(order).length) {
                                                                <button type="button" class="btn btn-outline btn-sm" [matMenuTriggerFor]="statusMenu" [disabled]="busyId() === order.id">
                                                                    Changer le statut <mat-icon aria-hidden="true">arrow_drop_down</mat-icon>
                                                                </button>
                                                                <mat-menu #statusMenu="matMenu">
                                                                    @for (next of nextStatuses(order); track next) {
                                                                        @if (next === cancelledStatus) {
                                                                            <button mat-menu-item class="bo-danger-item" (click)="cancel(order)">
                                                                                <mat-icon>cancel</mat-icon><span>Annuler la commande…</span>
                                                                            </button>
                                                                        } @else {
                                                                            <button mat-menu-item (click)="changeStatus(order, next)">
                                                                                <mat-icon>arrow_forward</mat-icon><span>{{ statusLabels[next] }}</span>
                                                                            </button>
                                                                        }
                                                                    }
                                                                </mat-menu>
                                                            }
                                                            <button mat-icon-button type="button" (click)="toggle(order.id)"
                                                                [attr.aria-expanded]="expandedId() === order.id"
                                                                [attr.aria-label]="'Détail de la commande ' + order.orderNumber">
                                                                <mat-icon>{{ expandedId() === order.id ? 'expand_less' : 'expand_more' }}</mat-icon>
                                                            </button>
                                                        </span>
                                                    </td>
                                                </tr>
                                                @if (expandedId() === order.id) {
                                                    <tr class="bo-detail-row">
                                                        <td colspan="7">
                                                            <div class="ao-detail">
                                                                <section>
                                                                    <h2 class="ao-h">Articles</h2>
                                                                    <ul class="ao-items">
                                                                        @for (item of order.items; track item.id) {
                                                                            <li>
                                                                                <span class="bo-thumb ao-thumb">
                                                                                    @if (item.image) { <img [src]="item.image" alt="" width="40" height="40"> }
                                                                                    @else { <mat-icon aria-hidden="true">image</mat-icon> }
                                                                                </span>
                                                                                <span class="bo-cell-text">
                                                                                    <a class="bo-cell-title" [routerLink]="['/products', item.productId]">{{ item.productName || item.name }}</a>
                                                                                    <span class="bo-cell-sub">{{ item.quantity }} × {{ item.price | number:'1.0-0' }} FCFA</span>
                                                                                </span>
                                                                                <span class="price">{{ item.total | number:'1.0-0' }}<span class="currency">FCFA</span></span>
                                                                            </li>
                                                                        }
                                                                    </ul>
                                                                    <dl class="ao-totals">
                                                                        <dt>Sous-total</dt><dd>{{ order.subtotal | number:'1.0-0' }} FCFA</dd>
                                                                        <dt>Livraison</dt><dd>{{ order.shippingCost | number:'1.0-0' }} FCFA</dd>
                                                                        @if (order.discount) { <dt>Remise</dt><dd>-{{ order.discount | number:'1.0-0' }} FCFA</dd> }
                                                                        <dt>Total</dt><dd><strong>{{ order.total | number:'1.0-0' }} FCFA</strong></dd>
                                                                    </dl>
                                                                </section>
                                                                <section>
                                                                    <h2 class="ao-h">Livraison</h2>
                                                                    <address>
                                                                        <strong>{{ order.shippingAddress.fullName }}</strong><br>
                                                                        {{ order.shippingAddress.street }}<br>
                                                                        {{ order.shippingAddress.city }}, {{ order.shippingAddress.region }}<br>
                                                                        {{ order.shippingAddress.phone }}
                                                                        @if (order.shippingAddress.instructions) { <br><em>{{ order.shippingAddress.instructions }}</em> }
                                                                    </address>
                                                                    @if (order.notes) { <p><strong>Note du client :</strong> {{ order.notes }}</p> }
                                                                    @if (order.cancelReason) { <p class="ao-danger"><strong>Motif d'annulation :</strong> {{ order.cancelReason }}</p> }
                                                                    @if (order.transactionId) { <p class="bo-muted">Transaction : {{ order.transactionId }}</p> }
                                                                </section>
                                                                <section>
                                                                    <h2 class="ao-h">Historique</h2>
                                                                    <ol class="ao-history">
                                                                        @for (event of order.history; track $index) {
                                                                            <li>
                                                                                <span class="status-pill" [attr.data-status]="event.status">{{ statusLabels[event.status] }}</span>
                                                                                <span class="bo-cell-sub">{{ event.createdAt | date:'dd/MM/yyyy HH:mm' }}</span>
                                                                                @if (event.note) { <p>{{ event.note }}</p> }
                                                                            </li>
                                                                        } @empty {
                                                                            <li class="bo-muted">Aucun historique</li>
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
                            </div>
                            <div class="bo-table-foot">
                                <mat-paginator [length]="total()" [pageIndex]="query().page - 1" [pageSize]="query().size"
                                    [pageSizeOptions]="[10, 20, 50, 100]" (page)="onPage($event)"
                                    aria-label="Pagination des commandes"></mat-paginator>
                            </div>
                        }
                    }
                }
            </div>
        </div>
    `,
    styles: [`
        .ao-detail { display: grid; gap: var(--space-5); padding: var(--space-2) 0; color: var(--text-secondary); font-size: var(--text-sm); }
        .ao-detail p { margin: var(--space-2) 0 0; }
        .ao-h { margin: 0 0 var(--space-3); font-size: var(--text-base); }
        .ao-items { display: grid; gap: var(--space-2); margin: 0; padding: 0; list-style: none; }
        .ao-items li { display: grid; grid-template-columns: auto minmax(0, 1fr) auto; align-items: center; gap: var(--space-3); }
        .ao-thumb { width: 40px; height: 40px; }
        .ao-totals { display: grid; grid-template-columns: 1fr auto; gap: var(--space-1) var(--space-4); margin: var(--space-3) 0 0; }
        .ao-totals dd { margin: 0; text-align: right; color: var(--text); }
        address { font-style: normal; line-height: var(--leading-normal); }
        .ao-danger { color: var(--danger); }
        .ao-history { display: grid; gap: var(--space-3); margin: 0; padding: 0; list-style: none; }
        .ao-history li { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-2); }
        .ao-history p { flex-basis: 100%; margin: 0; }
        @media (min-width: 1024px) { .ao-detail { grid-template-columns: 2fr 1fr 1fr; } }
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
