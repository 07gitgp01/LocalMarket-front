import { Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import { MatIconModule } from '@angular/material/icon';
import { MatButtonModule } from '@angular/material/button';

import { StatisticsService } from '@core/services/statistics.service';
import { VendorStats } from '@shared/models/stats.model';
import { ORDER_STATUS_LABELS, OrderStatus } from '@shared/models/order.model';
import { LoadingSpinnerComponent } from '@shared/components/loading-spinner/loading-spinner.component';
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
    CommonModule, RouterLink, MatIconModule, MatButtonModule,
    LoadingSpinnerComponent, ErrorStateComponent, EmptyStateComponent
  ],
  template: `
    @if (isLoading()) {
      <app-loading-spinner message="Chargement des statistiques…"></app-loading-spinner>
    } @else if (hasError()) {
      <app-error-state message="Impossible de charger les statistiques." (retry)="load()"></app-error-state>
    } @else if (stats(); as s) {

      <div class="welcome">
        <div class="welcome-left">
          <h1 class="welcome-title">Statistiques</h1>
          <p class="welcome-sub">Ventes des 6 derniers mois (commandes confirmées, hors annulations)</p>
        </div>
        <div class="welcome-right">
          <a mat-flat-button color="primary" routerLink="/vendor-dashboard/products/new" class="add-btn">
            <mat-icon>add</mat-icon> Nouveau produit
          </a>
        </div>
      </div>

      <!-- ── Charts row ───────────────────────────────────── -->
      <div class="charts-row">

        <!-- Monthly bar chart -->
        <div class="chart-card">
          <div class="card-head">
            <div>
              <h2 class="card-title">Revenus mensuels</h2>
              <p class="card-sub">Total : {{ s.orders.revenue | number:'1.0-0' }} FCFA · {{ s.orders.unitsSold | number:'1.0-0' }} unité(s)</p>
            </div>
            <div class="chart-legend" aria-hidden="true">
              <span class="legend-dot current"></span><span>Mois actuel</span>
              <span class="legend-dot past"></span><span>Passé</span>
            </div>
          </div>

          @if (hasSales()) {
            <div class="bar-chart" role="img" [attr.aria-label]="chartLabel()">
              @for (m of monthlyData(); track m.key) {
                <div class="bar-col">
                  <span class="bar-val" [class.bar-val-visible]="m.revenue > 0">
                    {{ m.revenue > 0 ? (m.revenue | number:'1.0-0') : '' }}
                  </span>
                  <div class="bar-track">
                    <div class="bar-fill" [class.current]="m.isCurrent" [style.height.%]="m.height || 2"></div>
                  </div>
                  <span class="bar-label" [class.bar-label-current]="m.isCurrent">{{ m.label }}</span>
                  @if (m.lines > 0) { <span class="bar-orders">{{ m.lines }} vente(s)</span> }
                </div>
              }
            </div>
          } @else {
            <app-empty-state icon="bar_chart" title="Aucune vente sur la période" [compact]="true"></app-empty-state>
          }
        </div>

        <!-- Top products -->
        <div class="top-card">
          <div class="card-head">
            <div>
              <h2 class="card-title">Meilleures ventes</h2>
              <p class="card-sub">Par quantité vendue</p>
            </div>
            <a routerLink="/vendor-dashboard/products" mat-button color="primary" class="see-all">Tout voir</a>
          </div>

          @if (topProducts().length > 0) {
            <ol class="top-list">
              @for (p of topProducts(); track p.productId; let i = $index) {
                <li class="top-item">
                  <span class="top-rank" [class.gold]="i===0" [class.silver]="i===1" [class.bronze]="i===2">#{{ i + 1 }}</span>
                  <div class="top-info">
                    <span class="top-name">{{ p.name }}</span>
                    <div class="top-bar-wrap">
                      <div class="top-bar"><div class="top-bar-fill" [style.width.%]="p.pct"></div></div>
                      <span class="top-sold">{{ p.quantity | number:'1.0-0' }} vendu(s)</span>
                    </div>
                    <span class="top-rev">{{ p.revenue | number:'1.0-0' }} FCFA</span>
                  </div>
                </li>
              }
            </ol>
          } @else {
            <app-empty-state icon="inventory_2" title="Aucune vente enregistrée" [compact]="true"></app-empty-state>
          }
        </div>
      </div>

      <!-- ── Repartitions ─────────────────────────────────── -->
      <div class="charts-row two">
        <div class="chart-card">
          <div class="card-head">
            <div>
              <h2 class="card-title">Commandes par statut</h2>
              <p class="card-sub">{{ s.orders.count | number:'1.0-0' }} commande(s) au total</p>
            </div>
          </div>
          @if (ordersByStatus().length > 0) {
            <ul class="share-list">
              @for (r of ordersByStatus(); track r.key) {
                <li class="share-row">
                  <span class="share-label">
                    <span class="share-dot" [style.background]="'var(--status-' + r.key + ')'"></span>{{ r.label }}
                  </span>
                  <div class="share-bar"><div class="share-fill" [style.width.%]="r.pct" [style.background]="'var(--status-' + r.key + ')'"></div></div>
                  <span class="share-val">{{ r.value }}</span>
                </li>
              }
            </ul>
          } @else {
            <app-empty-state icon="receipt_long" title="Aucune commande" [compact]="true"></app-empty-state>
          }
        </div>

        <div class="chart-card">
          <div class="card-head">
            <div>
              <h2 class="card-title">Produits par catégorie</h2>
              <p class="card-sub">{{ s.products.total }} produit(s) · {{ s.products.lowStock }} stock faible · {{ s.products.outOfStock }} en rupture</p>
            </div>
          </div>
          @if (productsByCategory().length > 0) {
            <ul class="share-list">
              @for (r of productsByCategory(); track r.key) {
                <li class="share-row">
                  <span class="share-label">{{ r.label }}</span>
                  <div class="share-bar"><div class="share-fill cat" [style.width.%]="r.pct"></div></div>
                  <span class="share-val">{{ r.value }}</span>
                </li>
              }
            </ul>
          } @else {
            <app-empty-state icon="category" title="Aucun produit" actionLabel="Ajouter un produit"
              actionRoute="/vendor-dashboard/products/new" [compact]="true"></app-empty-state>
          }
        </div>
      </div>
    }
  `,
  styles: [`
    .welcome { display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 12px; margin-bottom: 24px; }
    .welcome-title { font-size: 1.6rem; font-weight: 800; color: #0f172a; margin: 0; }
    .welcome-sub { font-size: 0.8rem; color: #94a3b8; margin: 4px 0 0; }
    .welcome-right { display: flex; align-items: center; gap: 10px; }
    .add-btn { border-radius: 10px !important; font-weight: 600 !important; }

    .charts-row { display: grid; grid-template-columns: 1fr 320px; gap: 16px; margin-bottom: 20px; }
    .charts-row.two { grid-template-columns: 1fr 1fr; }

    .chart-card, .top-card {
      background: white; border-radius: 14px; padding: 20px;
      border: 1px solid #f1f5f9; box-shadow: 0 1px 3px rgba(0,0,0,0.04);
    }
    .card-head { display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 20px; gap: 8px; }
    .card-title { font-size: 0.95rem; font-weight: 700; color: #0f172a; margin: 0; }
    .card-sub   { font-size: 0.72rem; color: #94a3b8; margin: 2px 0 0; }
    .see-all { font-size: 0.8rem !important; }

    .chart-legend { display: flex; align-items: center; gap: 12px; font-size: 0.72rem; color: #94a3b8; }
    .legend-dot { width: 8px; height: 8px; border-radius: 50%; display: inline-block; margin-right: 3px; }
    .legend-dot.current { background: #22c55e; }
    .legend-dot.past    { background: #bfdbfe; }

    .bar-chart { display: flex; align-items: flex-end; gap: 8px; height: 180px; padding-top: 24px; }
    .bar-col { flex: 1; display: flex; flex-direction: column; align-items: center; gap: 4px; height: 100%; }
    .bar-val { font-size: 0.58rem; color: #94a3b8; height: 14px; text-align: center; white-space: nowrap; overflow: hidden; }
    .bar-val-visible { color: #475569; font-weight: 600; }
    .bar-track { flex: 1; width: 100%; max-width: 36px; background: #f1f5f9; border-radius: 6px 6px 4px 4px; display: flex; align-items: flex-end; overflow: hidden; }
    .bar-fill { width: 100%; background: linear-gradient(to top, #93c5fd, #bfdbfe); border-radius: 4px 4px 0 0; transition: height 0.8s cubic-bezier(0.4, 0, 0.2, 1); min-height: 2px; }
    .bar-fill.current { background: linear-gradient(to top, #16a34a, #4ade80); box-shadow: 0 0 12px rgba(34,197,94,0.25); }
    .bar-label { font-size: 0.68rem; color: #94a3b8; font-weight: 500; text-transform: capitalize; }
    .bar-label-current { color: #16a34a; font-weight: 700; }
    .bar-orders { font-size: 0.58rem; color: #cbd5e1; }

    .top-list { display: flex; flex-direction: column; gap: 14px; list-style: none; margin: 0; padding: 0; }
    .top-item { display: flex; align-items: center; gap: 10px; }
    .top-rank { width: 24px; font-size: 0.7rem; font-weight: 800; color: #cbd5e1; text-align: center; flex-shrink: 0; }
    .top-rank.gold   { color: #f59e0b; }
    .top-rank.silver { color: #94a3b8; }
    .top-rank.bronze { color: #b45309; }
    .top-info { flex: 1; min-width: 0; }
    .top-name { font-size: 0.8rem; font-weight: 600; color: #334155; display: block; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; margin-bottom: 4px; }
    .top-bar-wrap { display: flex; align-items: center; gap: 8px; }
    .top-bar { flex: 1; height: 5px; background: #f1f5f9; border-radius: 3px; overflow: hidden; }
    .top-bar-fill { height: 100%; background: linear-gradient(90deg, #22c55e, #86efac); border-radius: 3px; }
    .top-sold { font-size: 0.65rem; color: #94a3b8; font-weight: 600; white-space: nowrap; flex-shrink: 0; }
    .top-rev { font-size: 0.65rem; color: #64748b; }

    .share-list { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 12px; }
    .share-row { display: grid; grid-template-columns: 140px 1fr 40px; align-items: center; gap: 10px; }
    .share-label { display: flex; align-items: center; gap: 6px; font-size: 0.8rem; font-weight: 600; color: #334155; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .share-dot { width: 8px; height: 8px; border-radius: 50%; flex-shrink: 0; }
    .share-bar { height: 8px; background: #f1f5f9; border-radius: 4px; overflow: hidden; }
    .share-fill { height: 100%; border-radius: 4px; }
    .share-fill.cat { background: var(--primary); }
    .share-val { font-size: 0.78rem; font-weight: 700; color: #0f172a; text-align: right; }

    @media (max-width: 1100px) { .charts-row, .charts-row.two { grid-template-columns: 1fr; } }
    @media (max-width: 600px) {
      .welcome { flex-direction: column; align-items: flex-start; }
      .share-row { grid-template-columns: 100px 1fr 32px; }
    }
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
