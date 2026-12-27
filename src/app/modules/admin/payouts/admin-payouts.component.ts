import { Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { EMPTY, catchError, filter, map, of, switchMap, tap } from 'rxjs';
import { MatIconModule } from '@angular/material/icon';
import { MatPaginatorModule, PageEvent } from '@angular/material/paginator';
import { MatDialog } from '@angular/material/dialog';

import { OrderService } from '@core/services/order.service';
import { VendorService } from '@core/services/vendor.service';
import { NotificationService } from '@core/services/notification.service';
import { PayoutDue, VendorPayout, payoutMethodLabel } from '@shared/models/order.model';
import { Page } from '@shared/models/common.model';
import { EmptyStateComponent } from '@shared/components/empty-state/empty-state.component';
import { ErrorStateComponent } from '@shared/components/error-state/error-state.component';
import { PayoutDialogComponent, PayoutDialogResult } from './payout-dialog.component';
import { CashRemittancesComponent } from './cash-remittances.component';

type DueState = { kind: 'loading' } | { kind: 'error' } | { kind: 'loaded'; items: PayoutDue[] };
type HistoryState = { kind: 'loading' } | { kind: 'error' } | { kind: 'loaded'; page: Page<VendorPayout> };

interface HistoryQuery {
    page: number;
    size: number;
    vendorId: number | null;
    reload: number;
}

/** Reversements aux boutiques : soldes à reverser, enregistrement d'un reversement, historique. */
@Component({
    selector: 'app-admin-payouts',
    standalone: true,
    imports: [CommonModule, FormsModule, MatIconModule, MatPaginatorModule, EmptyStateComponent, ErrorStateComponent, CashRemittancesComponent],
    template: `
        <header class="page-header animate-in">
            <div>
                <span class="eyebrow">Argent des boutiques</span>
                <h1>Reversements</h1>
                <p class="page-subtitle">Ventes livrées et payées à reverser aux boutiques, commission déduite. Les ventes en espèces le deviennent une fois l'argent remis par le livreur.</p>
            </div>
            <div class="bo-page-actions">
                <button type="button" class="btn btn-outline" (click)="refresh()">
                    <mat-icon aria-hidden="true">refresh</mat-icon> Actualiser
                </button>
            </div>
        </header>

        <div class="bo-stack">
            <div aria-live="polite">
                @switch (due().kind) {
                    @case ('loading') {
                        <div class="bo-kpis" aria-busy="true" aria-label="Chargement des soldes">
                            @for (i of [1, 2, 3]; track i) { <div class="skeleton bo-skeleton-kpi"></div> }
                        </div>
                    }
                    @case ('error') {
                        <app-error-state message="Impossible de charger les montants à reverser." (retry)="reloadDue()"></app-error-state>
                    }
                    @default {
                        <ul class="bo-kpis" aria-label="Synthèse des reversements">
                            <li class="bo-kpi">
                                <span class="bo-kpi-icon" data-tone="success" aria-hidden="true"><mat-icon>account_balance_wallet</mat-icon></span>
                                <div class="bo-kpi-body">
                                    <span class="bo-kpi-label">Total à reverser</span>
                                    <span class="bo-kpi-value" data-testid="payouts-total-due">{{ totals().amount | number:'1.0-0' }} <small>FCFA</small></span>
                                    <span class="bo-kpi-meta">Livré + payé, pas encore reversé</span>
                                </div>
                            </li>
                            <li class="bo-kpi">
                                <span class="bo-kpi-icon" data-tone="accent" aria-hidden="true"><mat-icon>store</mat-icon></span>
                                <div class="bo-kpi-body">
                                    <span class="bo-kpi-label">Boutiques concernées</span>
                                    <span class="bo-kpi-value">{{ totals().shops }}</span>
                                </div>
                            </li>
                            <li class="bo-kpi">
                                <span class="bo-kpi-icon" data-tone="info" aria-hidden="true"><mat-icon>receipt_long</mat-icon></span>
                                <div class="bo-kpi-body">
                                    <span class="bo-kpi-label">Sous-commandes</span>
                                    <span class="bo-kpi-value">{{ totals().orders }}</span>
                                </div>
                            </li>
                        </ul>

                        <section class="ap-section" aria-labelledby="ap-due">
                            <h2 id="ap-due" class="ap-h2">À reverser</h2>
                            @if (dueItems().length === 0) {
                                <app-empty-state icon="task_alt" title="Rien à reverser"
                                    description="Toutes les ventes livrées et payées ont été reversées."
                                    [compact]="true" iconColor="var(--success)" iconBackground="var(--success-soft)"></app-empty-state>
                            } @else {
                                <div class="bo-table-card">
                                    <div class="bo-table-wrap">
                                        <table class="bo-table">
                                            <caption class="sr-only">Boutiques ayant un solde à reverser</caption>
                                            <thead>
                                                <tr>
                                                    <th scope="col">Boutique</th>
                                                    <th scope="col">Montant</th>
                                                    <th scope="col">Commandes</th>
                                                    <th scope="col"><span class="sr-only">Actions</span></th>
                                                </tr>
                                            </thead>
                                            <tbody>
                                                @for (row of dueItems(); track row.vendorId) {
                                                    <tr>
                                                        <td class="bo-td-main">
                                                            <span class="bo-cell-text">
                                                                <span class="bo-cell-title">{{ shopLabel(row) }}</span>
                                                                <span class="bo-cell-sub">Boutique #{{ row.vendorId }}</span>
                                                            </span>
                                                        </td>
                                                        <td data-label="Montant" class="bo-num">
                                                            <span class="price">{{ row.amount | number:'1.0-0' }}<span class="currency">FCFA</span></span>
                                                        </td>
                                                        <td data-label="Commandes" class="bo-num">{{ row.ordersCount }}</td>
                                                        <td class="bo-td-actions">
                                                            <button type="button" class="btn btn-accent btn-sm" (click)="pay(row)"
                                                                [disabled]="busyVendorId() === row.vendorId"
                                                                [attr.aria-label]="'Reverser ' + (row.amount | number:'1.0-0') + ' FCFA à ' + shopLabel(row)">
                                                                <mat-icon aria-hidden="true">send</mat-icon>
                                                                {{ busyVendorId() === row.vendorId ? 'Enregistrement…' : 'Reverser' }}
                                                            </button>
                                                        </td>
                                                    </tr>
                                                }
                                            </tbody>
                                        </table>
                                    </div>
                                </div>
                            }
                        </section>
                    }
                }
            </div>

            <app-cash-remittances [refreshKey]="cashRefresh()" (remitted)="reloadDue()"></app-cash-remittances>

            <section class="ap-section" aria-labelledby="ap-history">
                <div class="ap-history-head">
                    <h2 id="ap-history" class="ap-h2">Historique</h2>
                    <label class="ap-filter">
                        <span class="sr-only">Filtrer par boutique</span>
                        <select class="bo-select" [ngModel]="historyQuery().vendorId" (ngModelChange)="filterVendor($event)" aria-label="Filtrer par boutique">
                            <option [ngValue]="null">Toutes les boutiques</option>
                            @for (v of vendorOptions(); track v.id) {
                                <option [ngValue]="v.id">{{ v.name }}</option>
                            }
                        </select>
                    </label>
                </div>
                <div aria-live="polite">
                    @switch (history().kind) {
                        @case ('loading') {
                            <div class="bo-skeleton-list" aria-busy="true" aria-label="Chargement de l'historique">
                                @for (i of [1, 2, 3]; track i) { <div class="skeleton"></div> }
                            </div>
                        }
                        @case ('error') {
                            <app-error-state message="Impossible de charger l'historique des reversements." (retry)="reloadHistory()"></app-error-state>
                        }
                        @default {
                            @if (historyItems().length === 0) {
                                <app-empty-state icon="history" title="Aucun reversement"
                                    [description]="historyQuery().vendorId ? 'Aucun reversement pour cette boutique.' : 'Les reversements enregistrés apparaîtront ici.'"
                                    [compact]="true" iconColor="var(--primary)" iconBackground="var(--primary-tint)"></app-empty-state>
                            } @else {
                                <div class="bo-table-card">
                                    <div class="bo-table-wrap">
                                        <table class="bo-table">
                                            <caption class="sr-only">Historique des reversements</caption>
                                            <thead>
                                                <tr>
                                                    <th scope="col">Référence</th>
                                                    <th scope="col">Boutique</th>
                                                    <th scope="col">Date</th>
                                                    <th scope="col">Montant</th>
                                                    <th scope="col">Commandes</th>
                                                    <th scope="col">Moyen</th>
                                                </tr>
                                            </thead>
                                            <tbody>
                                                @for (p of historyItems(); track p.id) {
                                                    <tr [class.is-selected]="p.id === lastCreatedId()">
                                                        <td class="bo-td-main">
                                                            <span class="bo-cell-text">
                                                                <span class="bo-mono bo-cell-title">{{ p.reference }}</span>
                                                                @if (p.note) { <span class="bo-cell-sub">{{ p.note }}</span> }
                                                            </span>
                                                        </td>
                                                        <td data-label="Boutique">{{ p.shopName || 'Boutique #' + p.vendorId }}</td>
                                                        <td data-label="Date"><time [attr.datetime]="p.createdAt">{{ p.createdAt | date:'dd/MM/yyyy HH:mm' }}</time></td>
                                                        <td data-label="Montant" class="bo-num"><span class="price">{{ p.amount | number:'1.0-0' }}<span class="currency">FCFA</span></span></td>
                                                        <td data-label="Commandes" class="bo-num">{{ p.ordersCount }}</td>
                                                        <td data-label="Moyen">{{ methodLabel(p.method) }}</td>
                                                    </tr>
                                                }
                                            </tbody>
                                        </table>
                                    </div>
                                </div>
                                <div class="bo-table-foot">
                                    <mat-paginator [length]="historyTotal()" [pageIndex]="historyQuery().page - 1" [pageSize]="historyQuery().size"
                                        [pageSizeOptions]="[10, 20, 50]" (page)="onPage($event)"
                                        aria-label="Pagination des reversements"></mat-paginator>
                                </div>
                            }
                        }
                    }
                </div>
            </section>
        </div>
    `,
    styles: [`
        .ap-section { display: grid; gap: var(--space-3); margin-top: var(--space-5); }
        .ap-h2 { margin: 0; font-size: var(--text-lg); }
        .ap-history-head { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: var(--space-3); }
        .ap-filter { display: flex; flex: 1 1 220px; max-width: 320px; }
    `]
})
export class AdminPayoutsComponent {
    private readonly orderService = inject(OrderService);
    private readonly vendorService = inject(VendorService);
    private readonly notifications = inject(NotificationService);
    private readonly dialog = inject(MatDialog);
    private readonly destroyRef = inject(DestroyRef);

    readonly due = signal<DueState>({ kind: 'loading' });
    readonly history = signal<HistoryState>({ kind: 'loading' });
    readonly historyQuery = signal<HistoryQuery>({ page: 1, size: 20, vendorId: null, reload: 0 });
    readonly busyVendorId = signal<number | null>(null);
    readonly lastCreatedId = signal<number | null>(null);
    private readonly vendors = signal<{ id: number; name: string }[]>([]);

    readonly dueItems = computed(() => {
        const s = this.due();
        return s.kind === 'loaded' ? s.items : [];
    });
    readonly totals = computed(() => {
        const items = this.dueItems();
        return {
            amount: items.reduce((sum, d) => sum + d.amount, 0),
            orders: items.reduce((sum, d) => sum + d.ordersCount, 0),
            shops: items.length
        };
    });
    readonly historyItems = computed(() => {
        const s = this.history();
        return s.kind === 'loaded' ? s.page.items : [];
    });
    readonly historyTotal = computed(() => {
        const s = this.history();
        return s.kind === 'loaded' ? s.page.total : 0;
    });
    /** Boutiques du filtre : annuaire + celles apparaissant dans les soldes (au cas où). */
    readonly vendorOptions = computed(() => {
        const map = new Map(this.vendors().map(v => [v.id, v.name]));
        for (const d of this.dueItems()) if (!map.has(d.vendorId)) map.set(d.vendorId, this.shopLabel(d));
        return [...map].map(([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name, 'fr'));
    });

    constructor() {
        this.reloadDue();

        toObservable(this.historyQuery).pipe(
            tap(() => this.history.set({ kind: 'loading' })),
            switchMap(q => this.orderService.getPayouts({
                page: q.page,
                size: q.size,
                ...(q.vendorId ? { vendorId: q.vendorId } : {})
            }).pipe(
                map((page): HistoryState => ({ kind: 'loaded', page })),
                catchError(() => of<HistoryState>({ kind: 'error' }))
            )),
            takeUntilDestroyed(this.destroyRef)
        ).subscribe(state => this.history.set(state));

        this.vendorService.getVendors({ page: 1, size: 100 }).pipe(
            map(page => page.items.map(v => ({ id: v.id, name: v.shopName }))),
            catchError(() => of([])),
            takeUntilDestroyed(this.destroyRef)
        ).subscribe(list => this.vendors.set(list));
    }

    shopLabel(row: PayoutDue): string {
        return row.shopName || `Boutique #${row.vendorId}`;
    }

    methodLabel(method: string): string {
        return payoutMethodLabel(method);
    }

    /** Rechargement de la liste des espèces à récupérer (composant enfant). */
    readonly cashRefresh = signal(0);

    refresh(): void {
        this.cashRefresh.update(n => n + 1);
        this.reloadDue();
        this.reloadHistory();
    }

    reloadDue(): void {
        this.due.set({ kind: 'loading' });
        this.orderService.getPayoutsDue().pipe(
            map((items): DueState => ({ kind: 'loaded', items })),
            catchError(() => of<DueState>({ kind: 'error' })),
            takeUntilDestroyed(this.destroyRef)
        ).subscribe(state => this.due.set(state));
    }

    reloadHistory(): void {
        this.historyQuery.update(q => ({ ...q, reload: q.reload + 1 }));
    }

    filterVendor(vendorId: number | null): void {
        this.historyQuery.update(q => ({ ...q, vendorId, page: 1 }));
    }

    onPage(event: PageEvent): void {
        this.historyQuery.update(q => ({ ...q, page: event.pageIndex + 1, size: event.pageSize }));
    }

    /** Dialogue (moyen, note, confirmation du montant) puis enregistrement du reversement. */
    pay(row: PayoutDue): void {
        this.dialog.open<PayoutDialogComponent, PayoutDue, PayoutDialogResult>(PayoutDialogComponent, {
            data: row,
            width: '480px',
            maxWidth: 'calc(100vw - 32px)',
            autoFocus: 'first-tabbable'
        }).afterClosed().pipe(
            filter((result): result is PayoutDialogResult => !!result),
            tap(() => this.busyVendorId.set(row.vendorId)),
            switchMap(result => this.orderService.createPayout(row.vendorId, result.method, result.note).pipe(
                catchError(() => {
                    // Solde déjà reversé entre-temps (nothing_to_pay) ou autre erreur : le toast vient de l'intercepteur.
                    this.busyVendorId.set(null);
                    this.reloadDue();
                    return EMPTY;
                })
            )),
            takeUntilDestroyed(this.destroyRef)
        ).subscribe(payout => {
            this.busyVendorId.set(null);
            this.lastCreatedId.set(payout.id);
            this.notifications.success(
                `${payout.amount.toLocaleString('fr-FR')} FCFA reversés à ${payout.shopName || this.shopLabel(row)} (réf. ${payout.reference})`,
                'Reversement enregistré'
            );
            this.reloadDue();
            this.historyQuery.update(q => ({ ...q, page: 1, reload: q.reload + 1 }));
        });
    }
}
