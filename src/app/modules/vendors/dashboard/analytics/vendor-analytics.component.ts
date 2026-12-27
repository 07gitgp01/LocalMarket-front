import { Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import { MatIconModule } from '@angular/material/icon';

import { StatisticsService } from '@core/services/statistics.service';
import { VendorStats } from '@shared/models/stats.model';
import { ORDER_STATUS_LABELS, OrderStatus } from '@shared/models/order.model';
import { ErrorStateComponent } from '@shared/components/error-state/error-state.component';
import { EmptyStateComponent } from '@shared/components/empty-state/empty-state.component';

interface MonthBar {
  key: string;
  label: string;
  revenue: number;
  lines: number;
  height: number;
  isCurrent: boolean;
}

interface ShareRow {
  key: string;
  label: string;
  value: number;
  pct: number;
}

/** Statistiques de la boutique : tout provient de GET /stats/vendor (aucun calcul sur les commandes). */
@Component({
  selector: 'app-vendor-analytics',
  standalone: true,
  imports: [
    CommonModule, RouterLink, MatIconModule,
ErrorStateComponent, EmptyStateComponent
  ],
  template: `
    <header class="page-header animate-in">
      <div>
        <span class="eyebrow">Évolution des ventes</span>
        <h1>Statistiques</h1>
        <p class="page-subtitle">Ventes des 6 derniers mois (commandes confirmées, hors annulations).</p>
      </div>
      <div class="bo-page-actions">
        <a class="btn btn-accent" routerLink="/vendor-dashboard/products/new">
          <mat-icon aria-hidden="true">add</mat-icon> Nouveau produit
        </a>
      </div>
    </header>

    @if (isLoading()) {
      <div class="bo-grid" aria-busy="true" aria-label="Chargement des statistiques">
        @for (i of [1, 2, 3, 4]; track i) { <div class="skeleton va-skel"></div> }
      </div>
    } @else if (hasError()) {
      <app-error-state message="Impossible de charger les statistiques." (retry)="load()"></app-error-state>
    } @else if (stats(); as s) {
      <div class="bo-grid stagger">
        <!-- Revenus mensuels -->
        <section class="bo-panel va-wide" aria-labelledby="va-monthly">
          <div class="bo-panel-head">
            <div>
              <h2 id="va-monthly">Revenus mensuels</h2>
              <p class="bo-panel-sub">Total : {{ s.orders.revenue | number:'1.0-0' }} FCFA · {{ s.orders.unitsSold | number:'1.0-0' }} unité(s)</p>
            </div>
            <p class="bo-legend" aria-hidden="true">
              <span class="is-current"><i></i>Mois en cours</span>
              <span><i></i>Mois passés</span>
            </p>
          </div>
          <div class="bo-panel-body">
            @if (hasSales()) {
              <figure class="bo-chart">
                <div class="bo-bars" aria-hidden="true">
                  @for (m of monthlyData(); track m.key) {
                    <div class="bo-bar">
                      <span class="bo-bar-value">{{ m.revenue > 0 ? (m.revenue | number:'1.0-0') : '' }}</span>
                      <span class="bo-bar-track"><span class="bo-bar-fill" [class.is-current]="m.isCurrent" [style.height.%]="m.height || 2"></span></span>
                      <span class="bo-bar-label" [class.is-current]="m.isCurrent">{{ m.label }}</span>
                    </div>
                  }
                </div>
                <figcaption class="sr-only">{{ chartLabel() }}</figcaption>
                <table class="sr-only">
                  <caption>Revenus et ventes par mois</caption>
                  <thead><tr><th scope="col">Mois</th><th scope="col">Revenus (FCFA)</th><th scope="col">Ventes</th></tr></thead>
                  <tbody>
                    @for (m of monthlyData(); track m.key) {
                      <tr><th scope="row">{{ m.label }}</th><td>{{ m.revenue | number:'1.0-0' }}</td><td>{{ m.lines }}</td></tr>
                    }
                  </tbody>
                </table>
              </figure>
            } @else {
              <app-empty-state icon="bar_chart" title="Aucune vente sur la période" [compact]="true"
                iconColor="var(--primary)" iconBackground="var(--primary-tint)"></app-empty-state>
            }
          </div>
        </section>

        <!-- Meilleures ventes -->
        <section class="bo-panel" aria-labelledby="va-top">
          <div class="bo-panel-head">
            <div>
              <h2 id="va-top">Meilleures ventes</h2>
              <p class="bo-panel-sub">Par quantité vendue</p>
            </div>
            <a class="btn btn-ghost btn-sm" routerLink="/vendor-dashboard/products">Tout voir</a>
          </div>
          <div class="bo-panel-body">
            @if (topProducts().length > 0) {
              <ol class="bo-rank">
                @for (p of topProducts(); track p.productId) {
                  <li class="bo-rank-item">
                    <div class="bo-hbar">
                      <span class="bo-hbar-label bo-cell-title">{{ p.name }}</span>
                      <span class="bo-cell-sub">{{ p.quantity | number:'1.0-0' }} vendu(s)</span>
                      <span class="bo-hbar-track" aria-hidden="true"><span class="bo-hbar-fill" [style.width.%]="p.pct"></span></span>
                    </div>
                    <span class="price">{{ p.revenue | number:'1.0-0' }}<span class="currency">FCFA</span></span>
                  </li>
                }
              </ol>
            } @else {
              <app-empty-state icon="inventory_2" title="Aucune vente enregistrée" [compact]="true"
                iconColor="var(--primary)" iconBackground="var(--primary-tint)"></app-empty-state>
            }
          </div>
        </section>

        <!-- Commandes par statut -->
        <section class="bo-panel" aria-labelledby="va-status">
          <div class="bo-panel-head">
            <div>
              <h2 id="va-status">Commandes par statut</h2>
              <p class="bo-panel-sub">{{ s.orders.count | number:'1.0-0' }} commande(s) au total</p>
            </div>
          </div>
          <div class="bo-panel-body">
            @if (ordersByStatus().length > 0) {
              <ul class="bo-hbars">
                @for (r of ordersByStatus(); track r.key) {
                  <li class="bo-hbar">
                    <span class="bo-hbar-label"><span class="status-pill" [attr.data-status]="r.key">{{ r.label }}</span></span>
                    <span class="bo-hbar-value">{{ r.value }}</span>
                    <span class="bo-hbar-track" aria-hidden="true">
                      <span class="bo-hbar-fill" [style.width.%]="r.pct" [style.background]="'var(--status-' + r.key + ')'"></span>
                    </span>
                  </li>
                }
              </ul>
            } @else {
              <app-empty-state icon="receipt_long" title="Aucune commande" [compact]="true"
                iconColor="var(--primary)" iconBackground="var(--primary-tint)"></app-empty-state>
            }
          </div>
        </section>

        <!-- Produits par catégorie -->
        <section class="bo-panel" aria-labelledby="va-cat">
          <div class="bo-panel-head">
            <div>
              <h2 id="va-cat">Produits par catégorie</h2>
              <p class="bo-panel-sub">{{ s.products.total }} produit(s) · {{ s.products.lowStock }} stock faible · {{ s.products.outOfStock }} en rupture</p>
            </div>
          </div>
          <div class="bo-panel-body">
            @if (productsByCategory().length > 0) {
              <ul class="bo-hbars">
                @for (r of productsByCategory(); track r.key) {
                  <li class="bo-hbar">
                    <span class="bo-hbar-label">{{ r.label }}</span>
                    <span class="bo-hbar-value">{{ r.value }}</span>
                    <span class="bo-hbar-track" aria-hidden="true"><span class="bo-hbar-fill" [style.width.%]="r.pct"></span></span>
                  </li>
                }
              </ul>
            } @else {
              <app-empty-state icon="category" title="Aucun produit" actionLabel="Ajouter un produit"
                actionRoute="/vendor-dashboard/products/new" [compact]="true"
                iconColor="var(--primary)" iconBackground="var(--primary-tint)"></app-empty-state>
            }
          </div>
        </section>
      </div>
    }
  `,
  styles: [`
    .va-skel { height: 260px; border-radius: var(--radius-lg); }
    .bo-rank-item .bo-hbar { gap: 4px var(--space-3); }
    .bo-rank-item .bo-hbar-label { grid-column: 1 / -1; }
    @media (min-width: 1280px) { .va-wide { grid-column: span 2; } }
  `]
})
export class VendorAnalyticsComponent implements OnInit {
  private readonly statisticsService = inject(StatisticsService);
  private readonly destroyRef = inject(DestroyRef);

  readonly isLoading = signal(true);
  readonly hasError = signal(false);
  readonly stats = signal<VendorStats | null>(null);

  /** 6 derniers mois, complétés à 0 pour les mois sans vente (l'API ne renvoie que les mois actifs). */
  readonly monthlyData = computed<MonthBar[]>(() => {
    const s = this.stats();
    if (!s) return [];
    const byMonth = new Map(s.salesByMonth.map(m => [m.month, m]));
    const bars: MonthBar[] = [];
    for (let i = 5; i >= 0; i--) {
      const d = new Date();
      d.setDate(1);
      d.setMonth(d.getMonth() - i);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      const m = byMonth.get(key);
      bars.push({
        key,
        label: d.toLocaleDateString('fr-FR', { month: 'short' }),
        revenue: m?.revenue ?? 0,
        lines: m?.orders ?? 0,
        height: 0,
        isCurrent: i === 0
      });
    }
    const max = Math.max(...bars.map(b => b.revenue), 1);
    return bars.map(b => ({ ...b, height: Math.round((b.revenue / max) * 100) }));
  });

  readonly hasSales = computed(() => this.monthlyData().some(m => m.revenue > 0));

  readonly chartLabel = computed(() =>
    'Revenus mensuels : ' + this.monthlyData().map(m => `${m.label} ${m.revenue} FCFA`).join(', '));

  readonly topProducts = computed(() => {
    const top = this.stats()?.topProducts ?? [];
    const max = Math.max(...top.map(p => p.quantity), 1);
    return top.map(p => ({ ...p, pct: Math.round((p.quantity / max) * 100) }));
  });

  readonly ordersByStatus = computed<ShareRow[]>(() => {
    const byStatus = this.stats()?.orders.byStatus ?? {};
    return this.toShares(byStatus, key => ORDER_STATUS_LABELS[key as OrderStatus] ?? key);
  });

  readonly productsByCategory = computed<ShareRow[]>(() =>
    this.toShares(this.stats()?.productsByCategory ?? {}, key => key || 'Sans catégorie'));

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    this.isLoading.set(true);
    this.hasError.set(false);
    this.statisticsService.getMyVendorStats()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: stats => {
          this.stats.set(stats);
          this.isLoading.set(false);
        },
        error: () => {
          this.hasError.set(true);
          this.isLoading.set(false);
        }
      });
  }

  private toShares(record: Record<string, number>, label: (key: string) => string): ShareRow[] {
    const entries = Object.entries(record).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]);
    const max = Math.max(...entries.map(([, v]) => v), 1);
    return entries.map(([key, value]) => ({ key, label: label(key), value, pct: Math.round((value / max) * 100) }));
  }
}
