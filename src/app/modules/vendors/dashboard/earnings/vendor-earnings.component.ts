import { Component, DestroyRef, OnInit, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import { MatIconModule } from '@angular/material/icon';
import { MatPaginatorModule, PageEvent } from '@angular/material/paginator';
import { EMPTY, Subject, catchError, switchMap, tap } from 'rxjs';

import { OrderService } from '@core/services/order.service';
import { VendorEarnings, VendorPayout, payoutMethodLabel } from '@shared/models/order.model';
import { ErrorStateComponent } from '@shared/components/error-state/error-state.component';
import { EmptyStateComponent } from '@shared/components/empty-state/empty-state.component';

/** Revenus de la boutique : solde (en cours, disponible, reversé), commission et historique des reversements. */
@Component({
  selector: 'app-vendor-earnings',
  standalone: true,
  imports: [CommonModule, RouterLink, MatIconModule, MatPaginatorModule, ErrorStateComponent, EmptyStateComponent],
  template: `
    <header class="page-header animate-in">
      <div>
        <h1>Revenus</h1>
        <p class="page-subtitle">Votre solde et les reversements effectués par LocalMarket.</p>
      </div>
      <div class="bo-page-actions">
        <button type="button" class="btn btn-outline" (click)="load()">
          <mat-icon aria-hidden="true">refresh</mat-icon> Actualiser
        </button>
      </div>
    </header>

    <div class="bo-stack">
      <section aria-labelledby="ve-balance" aria-live="polite">
        <h2 id="ve-balance" class="sr-only">Solde de la boutique</h2>
        @if (earningsLoading()) {
          <div class="bo-kpis" aria-busy="true" aria-label="Chargement du solde">
            @for (i of [1, 2, 3, 4]; track i) { <div class="skeleton bo-skeleton-kpi"></div> }
          </div>
        } @else if (earningsError()) {
          <app-error-state message="Impossible de charger votre solde." (retry)="load()"></app-error-state>
        } @else if (earnings(); as e) {
          <ul class="bo-kpis stagger" aria-label="Solde de la boutique">
            <li class="bo-kpi">
              <span class="bo-kpi-icon" data-tone="info" aria-hidden="true"><mat-icon>hourglass_top</mat-icon></span>
              <div class="bo-kpi-body">
                <span class="bo-kpi-label">En cours</span>
                <span class="bo-kpi-value">{{ e.pending | number:'1.0-0' }} <small>FCFA</small></span>
                <span class="bo-kpi-meta">Commandes pas encore livrées ou payées</span>
              </div>
            </li>
            <li class="bo-kpi">
              <span class="bo-kpi-icon" data-tone="success" aria-hidden="true"><mat-icon>account_balance_wallet</mat-icon></span>
              <div class="bo-kpi-body">
                <span class="bo-kpi-label">Disponible au reversement</span>
                <span class="bo-kpi-value">{{ e.available | number:'1.0-0' }} <small>FCFA</small></span>
                <span class="bo-kpi-meta">{{ e.availableOrders }} commande(s) livrée(s) et payée(s)</span>
              </div>
            </li>
            <li class="bo-kpi">
              <span class="bo-kpi-icon" aria-hidden="true"><mat-icon>savings</mat-icon></span>
              <div class="bo-kpi-body">
                <span class="bo-kpi-label">Déjà reversé</span>
                <span class="bo-kpi-value">{{ e.paidOut | number:'1.0-0' }} <small>FCFA</small></span>
                <span class="bo-kpi-meta">{{ total() }} reversement(s)</span>
              </div>
            </li>
            <li class="bo-kpi">
              <span class="bo-kpi-icon" data-tone="neutral" aria-hidden="true"><mat-icon>percent</mat-icon></span>
              <div class="bo-kpi-body">
                <span class="bo-kpi-label">Commissions LocalMarket</span>
                <span class="bo-kpi-value">{{ e.totalCommission | number:'1.0-0' }} <small>FCFA</small></span>
                <span class="bo-kpi-meta">Taux : {{ e.commissionRate | percent:'1.0-1' }} des ventes livrées</span>
              </div>
            </li>
          </ul>
        }
      </section>

      <section class="bo-panel" aria-labelledby="ve-how">
        <div class="bo-panel-head">
          <div>
            <h2 id="ve-how">Comment fonctionnent les reversements ?</h2>
            <p class="bo-panel-sub">Vos ventes vous sont reversées, commission déduite.</p>
          </div>
        </div>
        <ol class="bo-panel-body ve-steps">
          <li>
            <span class="bo-tone ve-step-icon" data-tone="info" aria-hidden="true"><mat-icon>local_shipping</mat-icon></span>
            <p><strong>Vous livrez votre colis.</strong> Tant qu'il n'est pas livré, le montant reste « en cours ».</p>
          </li>
          <li>
            <span class="bo-tone ve-step-icon" data-tone="success" aria-hidden="true"><mat-icon>task_alt</mat-icon></span>
            <p><strong>Livré + payé par le client ⇒ disponible.</strong> Pour un paiement à la livraison, l'encaissement est constaté à la remise du dernier colis de la commande.</p>
          </li>
          <li>
            <span class="bo-tone ve-step-icon" aria-hidden="true"><mat-icon>smartphone</mat-icon></span>
            <p><strong>L'équipe LocalMarket vous reverse le disponible</strong> par mobile money, moins la commission. Vous recevez une notification à chaque reversement.</p>
          </li>
        </ol>
      </section>

      <section class="ve-history" aria-labelledby="ve-hist">
        <h2 id="ve-hist" class="ve-h2">Historique des reversements</h2>
        <div aria-live="polite">
          @if (payoutsLoading()) {
            <div class="bo-skeleton-list" aria-busy="true" aria-label="Chargement des reversements">
              @for (i of [1, 2, 3]; track i) { <div class="skeleton"></div> }
            </div>
          } @else if (payoutsError()) {
            <app-error-state message="Impossible de charger l'historique des reversements." (retry)="reloadPayouts()"></app-error-state>
          } @else if (payouts().length === 0) {
            <app-empty-state icon="savings" title="Aucun reversement pour le moment"
              description="Dès que des commandes livrées et payées seront reversées, elles apparaîtront ici."
              [compact]="true" iconColor="var(--primary)" iconBackground="var(--primary-tint)"></app-empty-state>
          } @else {
            <div class="bo-table-card">
              <div class="bo-table-wrap">
                <table class="bo-table">
                  <caption class="sr-only">Reversements reçus</caption>
                  <thead>
                    <tr>
                      <th scope="col">Référence</th>
                      <th scope="col">Date</th>
                      <th scope="col">Montant</th>
                      <th scope="col">Commandes</th>
                      <th scope="col">Moyen</th>
                    </tr>
                  </thead>
                  <tbody>
                    @for (p of payouts(); track p.id) {
                      <tr>
                        <td class="bo-td-main">
                          <span class="bo-cell-text">
                            <span class="bo-mono bo-cell-title">{{ p.reference }}</span>
                            @if (p.note) { <span class="bo-cell-sub">{{ p.note }}</span> }
                          </span>
                        </td>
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
          }
        </div>
        @if (total() > size()) {
          <div class="bo-table-foot">
            <mat-paginator [length]="total()" [pageIndex]="page() - 1" [pageSize]="size()"
              [pageSizeOptions]="[10, 20, 50]" (page)="onPage($event)"
              aria-label="Pagination des reversements"></mat-paginator>
          </div>
        }
      </section>

      <p class="bo-muted ve-foot">
        <mat-icon aria-hidden="true">help_outline</mat-icon>
        Une question sur un reversement ? <a class="bo-link" routerLink="/vendor-dashboard/support">Contactez le support</a>.
      </p>
    </div>
  `,
  styles: [`
    .ve-steps { display: grid; gap: var(--space-3); margin: 0; list-style: none; }
    .ve-steps li { display: flex; align-items: flex-start; gap: var(--space-3); }
    .ve-steps p { margin: 0; color: var(--text-secondary); font-size: var(--text-sm); }
    .ve-steps strong { color: var(--text); }
    .ve-step-icon { display: grid; place-items: center; width: 36px; height: 36px; flex-shrink: 0; border-radius: var(--radius-md); }
    .ve-step-icon .mat-icon { font-size: 20px; width: 20px; height: 20px; }
    .ve-h2 { margin: 0 0 var(--space-3); font-size: var(--text-lg); }
    .ve-foot { display: flex; align-items: center; gap: var(--space-2); margin: 0; font-size: var(--text-sm); }
    @media (min-width: 1024px) {
      .ve-steps { grid-template-columns: repeat(3, minmax(0, 1fr)); }
    }
  `]
})
export class VendorEarningsComponent implements OnInit {
  private readonly orderService = inject(OrderService);
  private readonly destroyRef = inject(DestroyRef);

  readonly earnings = signal<VendorEarnings | null>(null);
  readonly earningsLoading = signal(true);
  readonly earningsError = signal(false);

  readonly payouts = signal<VendorPayout[]>([]);
  readonly total = signal(0);
  readonly page = signal(1);
  readonly size = signal(10);
  readonly payoutsLoading = signal(true);
  readonly payoutsError = signal(false);

  private readonly payouts$ = new Subject<void>();

  ngOnInit(): void {
    this.payouts$.pipe(
      tap(() => {
        this.payoutsLoading.set(true);
        this.payoutsError.set(false);
      }),
      switchMap(() => this.orderService.getPayouts({ page: this.page(), size: this.size() }).pipe(
        catchError(() => {
          this.payoutsError.set(true);
          this.payoutsLoading.set(false);
          return EMPTY;
        })
      )),
      takeUntilDestroyed(this.destroyRef)
    ).subscribe(result => {
      this.payouts.set(result.items);
      this.total.set(result.total);
      this.payoutsLoading.set(false);
    });
    this.load();
  }

  load(): void {
    this.earningsLoading.set(true);
    this.earningsError.set(false);
    this.orderService.getMyEarnings().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: earnings => {
        this.earnings.set(earnings);
        this.earningsLoading.set(false);
      },
      error: () => {
        this.earningsError.set(true);
        this.earningsLoading.set(false);
      }
    });
    this.reloadPayouts();
  }

  reloadPayouts(): void {
    this.payouts$.next();
  }

  onPage(event: PageEvent): void {
    this.page.set(event.pageIndex + 1);
    this.size.set(event.pageSize);
    this.reloadPayouts();
  }

  methodLabel(method: string): string {
    return payoutMethodLabel(method);
  }
}
