import { Component, DestroyRef, computed, inject, input, output, signal } from '@angular/core';
import { DatePipe, DecimalPipe } from '@angular/common';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { MatDialog } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { catchError, filter, map, of, switchMap } from 'rxjs';

import { OrderService } from '@core/services/order.service';
import { NotificationService } from '@core/services/notification.service';
import { CashRemittanceDue } from '@shared/models/order.model';
import { ConfirmDialogComponent, ConfirmDialogData } from '@shared/components/confirm-dialog/confirm-dialog.component';
import { EmptyStateComponent } from '@shared/components/empty-state/empty-state.component';
import { ErrorStateComponent } from '@shared/components/error-state/error-state.component';

type State = { kind: 'loading' } | { kind: 'error' } | { kind: 'loaded'; items: CashRemittanceDue[] };

/**
 * Remise de caisse des livreurs : colis payés en espèces, encaissés à la livraison
 * mais pas encore remis à LocalMarket. Une vente en espèces ne devient reversable
 * à la boutique qu'après cette remise.
 */
@Component({
    selector: 'app-cash-remittances',
    standalone: true,
    imports: [DatePipe, DecimalPipe, MatIconModule, EmptyStateComponent, ErrorStateComponent],
    template: `
<section class="cr" aria-labelledby="cr-title">
  <div class="cr-head">
    <div>
      <h2 id="cr-title" class="cr-h2">Espèces à récupérer auprès des livreurs</h2>
      <p class="cr-sub">Cochez les colis dont le livreur vous a remis l'argent. Ils deviennent ensuite reversables aux boutiques.</p>
    </div>
    @if (selectedIds().size) {
      <button type="button" class="btn btn-primary" (click)="remit()" [disabled]="busy()">
        <mat-icon aria-hidden="true">savings</mat-icon>
        {{ busy() ? 'Enregistrement…' : 'Enregistrer la remise · ' + (selectedAmount() | number:'1.0-0') + ' FCFA' }}
      </button>
    }
  </div>

  <div aria-live="polite">
    @switch (state().kind) {
      @case ('loading') { <div class="skeleton cr-sk" aria-busy="true" aria-label="Chargement des remises"></div> }
      @case ('error') {
        <app-error-state message="Impossible de charger les espèces à récupérer." (retry)="reload()"></app-error-state>
      }
      @default {
        @if (!items().length) {
          <app-empty-state icon="task_alt" title="Aucune espèce en attente"
            description="Toutes les espèces encaissées par les livreurs ont été remises."
            [compact]="true" iconColor="var(--success)" iconBackground="var(--success-soft)"></app-empty-state>
        } @else {
          <div class="bo-table-card">
            <div class="bo-table-wrap">
              <table class="bo-table">
                <caption class="sr-only">Colis payés en espèces, pas encore remis par le livreur</caption>
                <thead>
                  <tr>
                    <th scope="col">
                      <input type="checkbox" [checked]="allSelected()" (change)="toggleAll()" aria-label="Tout sélectionner">
                    </th>
                    <th scope="col">Colis</th>
                    <th scope="col">Boutique</th>
                    <th scope="col">Encaissé le</th>
                    <th scope="col">Montant</th>
                  </tr>
                </thead>
                <tbody>
                  @for (row of items(); track row.vendorOrderId) {
                    <tr>
                      <td>
                        <input type="checkbox" [checked]="selectedIds().has(row.vendorOrderId)" (change)="toggle(row.vendorOrderId)"
                               [attr.aria-label]="'Remise du colis ' + row.number">
                      </td>
                      <td class="bo-td-main">
                        <span class="bo-cell-text">
                          <span class="bo-cell-title">{{ row.number }}</span>
                          <span class="bo-cell-sub">Commande {{ row.orderNumber }}</span>
                        </span>
                      </td>
                      <td data-label="Boutique">{{ row.shopName || 'Boutique #' + row.vendorId }}</td>
                      <td data-label="Encaissé le">{{ row.collectedAt | date:'dd/MM/yyyy HH:mm' }}</td>
                      <td data-label="Montant" class="bo-num">
                        <span class="price">{{ row.amount | number:'1.0-0' }}<span class="currency">FCFA</span></span>
                      </td>
                    </tr>
                  }
                </tbody>
              </table>
            </div>
          </div>
          <p class="cr-total">Total chez les livreurs : <strong>{{ totalAmount() | number:'1.0-0' }} FCFA</strong></p>
        }
      }
    }
  </div>
</section>
    `,
    styles: [`
.cr { display: grid; gap: var(--space-3); margin-top: var(--space-5); }
.cr-head { display: flex; flex-wrap: wrap; align-items: flex-end; justify-content: space-between; gap: var(--space-3); }
.cr-h2 { margin: 0; font-size: var(--text-lg); }
.cr-sub { margin: var(--space-1) 0 0; font-size: var(--text-sm); color: var(--text-secondary); }
.cr-sk { height: 120px; border-radius: var(--radius-lg); }
.cr-total { margin: 0; font-size: var(--text-sm); color: var(--text-secondary); text-align: right; }
input[type='checkbox'] { width: 20px; height: 20px; accent-color: var(--primary); }
    `]
})
export class CashRemittancesComponent {
    private readonly orderService = inject(OrderService);
    private readonly notification = inject(NotificationService);
    private readonly dialog = inject(MatDialog);
    private readonly destroyRef = inject(DestroyRef);

    /** Incrémenté par la page parente (bouton « Actualiser ») pour recharger la liste. */
    readonly refreshKey = input(0);
    /** Émis après une remise : les soldes à reverser ont changé. */
    readonly remitted = output<void>();

    readonly state = signal<State>({ kind: 'loading' });
    readonly selectedIds = signal<ReadonlySet<number>>(new Set());
    readonly busy = signal(false);
    private readonly reloadCount = signal(0);

    readonly items = computed(() => {
        const state = this.state();
        return state.kind === 'loaded' ? state.items : [];
    });
    readonly totalAmount = computed(() => this.items().reduce((sum, row) => sum + row.amount, 0));
    readonly selectedAmount = computed(() =>
        this.items().filter(row => this.selectedIds().has(row.vendorOrderId)).reduce((sum, row) => sum + row.amount, 0)
    );
    readonly allSelected = computed(() => this.items().length > 0 && this.selectedIds().size === this.items().length);

    constructor() {
        toObservable(computed(() => [this.refreshKey(), this.reloadCount()] as const)).pipe(
            switchMap(() => {
                this.state.set({ kind: 'loading' });
                this.selectedIds.set(new Set());
                return this.orderService.getCashRemittancesPending().pipe(
                    map((items): State => ({ kind: 'loaded', items })),
                    catchError(() => of<State>({ kind: 'error' }))
                );
            }),
            takeUntilDestroyed(this.destroyRef)
        ).subscribe(state => this.state.set(state));
    }

    reload(): void {
        this.reloadCount.update(n => n + 1);
    }

    toggle(id: number): void {
        const next = new Set(this.selectedIds());
        if (next.has(id)) next.delete(id);
        else next.add(id);
        this.selectedIds.set(next);
    }

    toggleAll(): void {
        this.selectedIds.set(this.allSelected() ? new Set() : new Set(this.items().map(row => row.vendorOrderId)));
    }

    remit(): void {
        const ids = [...this.selectedIds()];
        if (!ids.length || this.busy()) return;
        const amount = this.selectedAmount();
        const data: ConfirmDialogData = {
            title: 'Enregistrer la remise de caisse',
            message: `Confirmez-vous avoir reçu ${amount.toLocaleString('fr-FR')} FCFA en espèces pour ${ids.length} colis ? `
                + 'Ces montants deviendront reversables aux boutiques.',
            confirmText: 'Oui, argent reçu',
            icon: 'savings'
        };
        this.dialog.open<ConfirmDialogComponent, ConfirmDialogData, boolean>(ConfirmDialogComponent, { data, width: '420px' })
            .afterClosed()
            .pipe(
                filter(confirmed => confirmed === true),
                switchMap(() => {
                    this.busy.set(true);
                    return this.orderService.remitCash(ids);
                }),
                takeUntilDestroyed(this.destroyRef)
            )
            .subscribe({
                next: result => {
                    this.busy.set(false);
                    this.notification.success(`Remise enregistrée : ${result.remitted} colis, ${result.amount.toLocaleString('fr-FR')} FCFA`);
                    this.reload();
                    this.remitted.emit();
                },
                error: () => this.busy.set(false)
            });
    }
}
