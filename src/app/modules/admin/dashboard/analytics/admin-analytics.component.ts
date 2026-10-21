import { Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { MatCardModule } from '@angular/material/card';
import { MatIconModule } from '@angular/material/icon';
import { MatButtonModule } from '@angular/material/button';

import { StatisticsService } from '@core/services/statistics.service';
import { AdminStats } from '@shared/models/stats.model';
import {
  ORDER_STATUS_LABELS,
  OrderStatus,
  PAYMENT_METHOD_LABELS,
  PaymentMethod
} from '@shared/models/order.model';
import { LoadingSpinnerComponent } from '@shared/components/loading-spinner/loading-spinner.component';
import { ErrorStateComponent } from '@shared/components/error-state/error-state.component';
import { EmptyStateComponent } from '@shared/components/empty-state/empty-state.component';

interface BreakdownRow {
  key: string;
  label: string;
  value: number;
  percent: number;
}

interface MonthBar {
  month: string;
  label: string;
  revenue: number;
  orders: number;
  x: number;
  y: number;
  height: number;
}

const USER_ROLE_LABELS: Record<string, string> = {
  admin: 'Administrateurs',
  vendor: 'Vendeurs',
  customer: 'Clients'
};

const VENDOR_STATUS_LABELS: Record<string, string> = {
  pending: 'En attente',
  active: 'Actives',
  suspended: 'Suspendues',
  rejected: 'Rejetées'
};

const CHART_HEIGHT = 180;
const CHART_BAR_WIDTH = 32;
const CHART_GAP = 16;

@Component({
  selector: 'app-admin-analytics',
  standalone: true,
  imports: [
    CommonModule,
    RouterLink,
    MatCardModule,
    MatIconModule,
    MatButtonModule,
    LoadingSpinnerComponent,
    ErrorStateComponent,
    EmptyStateComponent
  ],
  template: `
    @if (isLoading() && !stats()) {
      <app-loading-spinner [fullscreen]="false" message="Chargement des statistiques..."></app-loading-spinner>
    } @else if (hasError() && !stats()) {
      <app-error-state message="Impossible de charger les statistiques." (retry)="loadAnalytics()"></app-error-state>
    } @else if (stats(); as s) {
      <div class="analytics-container">
        <div class="page-header">
          <div>
            <h1>Tableau de bord</h1>
            <p>Vue d'ensemble de la plateforme LocalMarket.bf</p>
          </div>
          <div class="header-actions">
            <button mat-stroked-button (click)="exportData()">
              <mat-icon>file_download</mat-icon>
              Exporter (CSV)
            </button>
            <button mat-flat-button color="primary" (click)="loadAnalytics()" [disabled]="isLoading()">
              <mat-icon>refresh</mat-icon>
              Actualiser
            </button>
          </div>
        </div>

        <!-- KPI Cards -->
        <div class="kpi-grid">
          <div class="kpi-card blue">
            <div class="kpi-content">
              <div class="kpi-info">
                <span class="kpi-label">Utilisateurs</span>
                <h2 class="kpi-value">{{ s.totals.users | number }}</h2>
                <div class="kpi-change neutral">
                  <mat-icon>person</mat-icon>
                  <span>{{ s.totals.customers | number }} clients</span>
                </div>
              </div>
              <div class="kpi-icon blue">
                <mat-icon>people</mat-icon>
              </div>
            </div>
          </div>

          <div class="kpi-card green">
            <div class="kpi-content">
              <div class="kpi-info">
                <span class="kpi-label">Chiffre d'affaires</span>
                <h2 class="kpi-value">{{ s.totals.revenue | number:'1.0-0' }} FCFA</h2>
                <div class="kpi-change neutral">
                  <mat-icon>receipt_long</mat-icon>
                  <span>Panier moyen : {{ s.totals.averageOrderValue | number:'1.0-0' }} FCFA</span>
                </div>
              </div>
              <div class="kpi-icon green">
                <mat-icon>payments</mat-icon>
              </div>
            </div>
            @if (sparkRevenue().length) {
              <div class="kpi-chart" aria-hidden="true">
                <div class="mini-chart">
                  @for (h of sparkRevenue(); track $index) {
                    <div class="bar" [style.height.%]="h"></div>
                  }
                </div>
              </div>
            }
          </div>

          <div class="kpi-card purple">
            <div class="kpi-content">
              <div class="kpi-info">
                <span class="kpi-label">Boutiques</span>
                <h2 class="kpi-value">{{ s.totals.vendors | number }}</h2>
                @if (pendingVendors() > 0) {
                  <a class="kpi-change warning kpi-link" routerLink="/admin/vendors" [queryParams]="{ status: 'pending' }">
                    <mat-icon>schedule</mat-icon>
                    <span>{{ pendingVendors() }} en attente de validation</span>
                  </a>
                } @else {
                  <div class="kpi-change positive">
                    <mat-icon>check_circle</mat-icon>
                    <span>{{ s.vendorsByStatus['active'] || 0 }} actives</span>
                  </div>
                }
              </div>
              <div class="kpi-icon purple">
                <mat-icon>store</mat-icon>
              </div>
            </div>
          </div>

          <div class="kpi-card orange">
            <div class="kpi-content">
              <div class="kpi-info">
                <span class="kpi-label">Commandes</span>
                <h2 class="kpi-value">{{ s.totals.orders | number }}</h2>
                <a class="kpi-change warning kpi-link" routerLink="/admin/orders" [queryParams]="{ status: 'pending' }">
                  <mat-icon>schedule</mat-icon>
                  <span>{{ s.ordersByStatus['pending'] || 0 }} en attente</span>
                </a>
              </div>
              <div class="kpi-icon orange">
                <mat-icon>shopping_bag</mat-icon>
              </div>
            </div>
            @if (sparkOrders().length) {
              <div class="kpi-chart" aria-hidden="true">
                <div class="mini-chart">
                  @for (h of sparkOrders(); track $index) {
                    <div class="bar" [style.height.%]="h"></div>
                  }
                </div>
              </div>
            }
          </div>
        </div>

        <!-- Ventes mensuelles + boutiques -->
        <div class="charts-grid">
          <mat-card class="chart-card large">
            <div class="card-header">
              <div>
                <h3>Ventes des 12 derniers mois</h3>
                <p>Chiffre d'affaires mensuel (commandes payées ou en cours)</p>
              </div>
            </div>
            @if (monthBars().length) {
              <div class="month-chart">
                <svg [attr.viewBox]="'0 0 ' + chartWidth() + ' ' + (chartHeight + 40)" preserveAspectRatio="xMidYMid meet"
                     role="img" aria-label="Histogramme du chiffre d'affaires mensuel">
                  <line x1="0" [attr.x2]="chartWidth()" [attr.y1]="chartHeight" [attr.y2]="chartHeight" class="axis"></line>
                  @for (bar of monthBars(); track bar.month) {
                    <g>
                      <rect [attr.x]="bar.x" [attr.y]="bar.y" [attr.width]="barWidth" [attr.height]="bar.height" rx="4" class="month-bar">
                        <title>{{ bar.label }} : {{ bar.revenue | number:'1.0-0' }} FCFA — {{ bar.orders }} commande(s)</title>
                      </rect>
                      <text [attr.x]="bar.x + barWidth / 2" [attr.y]="chartHeight + 18" text-anchor="middle" class="month-label">{{ bar.label }}</text>
                    </g>
                  }
                </svg>
              </div>
            } @else {
              <app-empty-state [compact]="true" icon="bar_chart" title="Aucune vente sur la période"></app-empty-state>
            }
          </mat-card>

          <mat-card class="chart-card">
            <div class="card-header">
              <div>
                <h3>Boutiques</h3>
                <p>{{ pendingVendors() }} en attente de validation</p>
              </div>
              <a routerLink="/admin/vendors" [queryParams]="{ status: 'pending' }" class="view-all">Examiner</a>
            </div>
            <div class="breakdown-list">
              @for (row of vendorRows(); track row.key) {
                <a class="breakdown-item breakdown-link" routerLink="/admin/vendors" [queryParams]="{ status: row.key }">
                  <div class="breakdown-head">
                    <span>{{ row.label }}</span>
                    <strong>{{ row.value | number }}</strong>
                  </div>
                  <div class="progress"><div class="progress-fill purple" [style.width.%]="row.percent"></div></div>
                </a>
              } @empty {
                <app-empty-state [compact]="true" icon="store" title="Aucune boutique"></app-empty-state>
              }
            </div>
          </mat-card>
        </div>

        <!-- Répartitions -->
        <div class="breakdown-grid">
          <mat-card class="chart-card">
            <div class="card-header"><div><h3>Commandes par statut</h3></div></div>
            <div class="breakdown-list">
              @for (row of orderRows(); track row.key) {
                <a class="breakdown-item breakdown-link" routerLink="/admin/orders" [queryParams]="{ status: row.key }">
                  <div class="breakdown-head">
                    <span class="status-chip" [attr.data-status]="row.key">{{ row.label }}</span>
                    <strong>{{ row.value | number }}</strong>
                  </div>
                  <div class="progress"><div class="progress-fill orange" [style.width.%]="row.percent"></div></div>
                </a>
              } @empty {
                <app-empty-state [compact]="true" icon="shopping_bag" title="Aucune commande"></app-empty-state>
              }
            </div>
          </mat-card>

          <mat-card class="chart-card">
            <div class="card-header"><div><h3>Utilisateurs par rôle</h3></div></div>
            <div class="breakdown-list">
              @for (row of userRows(); track row.key) {
                <div class="breakdown-item">
                  <div class="breakdown-head">
                    <span>{{ row.label }}</span>
                    <strong>{{ row.value | number }}</strong>
                  </div>
                  <div class="progress"><div class="progress-fill blue" [style.width.%]="row.percent"></div></div>
                </div>
              } @empty {
                <app-empty-state [compact]="true" icon="people" title="Aucun utilisateur"></app-empty-state>
              }
            </div>
          </mat-card>

          <mat-card class="chart-card">
            <div class="card-header"><div><h3>Moyens de paiement</h3></div></div>
            <div class="breakdown-list">
              @for (row of paymentRows(); track row.key) {
                <div class="breakdown-item">
                  <div class="breakdown-head">
                    <span>{{ row.label }}</span>
                    <strong>{{ row.value | number }}</strong>
                  </div>
                  <div class="progress"><div class="progress-fill green" [style.width.%]="row.percent"></div></div>
                </div>
              } @empty {
                <app-empty-state [compact]="true" icon="payments" title="Aucun paiement"></app-empty-state>
              }
            </div>
          </mat-card>

          <mat-card class="chart-card">
            <div class="card-header">
              <div>
                <h3>Catalogue</h3>
                <p>{{ s.products.total | number }} produits · {{ s.products.active | number }} actifs · {{ s.products.featured | number }} mis en avant</p>
              </div>
              <a routerLink="/admin/products" class="view-all">Gérer</a>
            </div>
            <div class="stock-alerts">
              <span class="stock-pill warning">{{ s.products.lowStock | number }} stock faible</span>
              <span class="stock-pill danger">{{ s.products.outOfStock | number }} en rupture</span>
            </div>
            <div class="breakdown-list">
              @for (row of categoryRows(); track row.key) {
                <div class="breakdown-item">
                  <div class="breakdown-head">
                    <span>{{ row.label }}</span>
                    <strong>{{ row.value | number }}</strong>
                  </div>
                  <div class="progress"><div class="progress-fill green" [style.width.%]="row.percent"></div></div>
                </div>
              } @empty {
                <app-empty-state [compact]="true" icon="inventory_2" title="Aucun produit"></app-empty-state>
              }
            </div>
          </mat-card>
        </div>

        <!-- Classements -->
        <div class="charts-grid even">
          <mat-card class="activity-card">
            <div class="card-header"><div><h3>Produits les plus vendus</h3></div></div>
            @if (s.topProducts.length) {
              <table class="rank-table">
                <thead>
                  <tr><th scope="col">#</th><th scope="col">Produit</th><th scope="col">Quantité</th><th scope="col">CA</th></tr>
                </thead>
                <tbody>
                  @for (p of s.topProducts; track p.productId; let i = $index) {
                    <tr>
                      <td>{{ i + 1 }}</td>
                      <td><a [routerLink]="['/products', p.productId]">{{ p.name }}</a></td>
                      <td>{{ p.quantity | number }}</td>
                      <td>{{ p.revenue | number:'1.0-0' }} FCFA</td>
                    </tr>
                  }
                </tbody>
              </table>
            } @else {
              <app-empty-state [compact]="true" icon="inventory" title="Aucune vente"></app-empty-state>
            }
          </mat-card>

          <mat-card class="activity-card">
            <div class="card-header"><div><h3>Meilleures boutiques</h3></div></div>
            @if (s.topVendors.length) {
              <table class="rank-table">
                <thead>
                  <tr><th scope="col">#</th><th scope="col">Boutique</th><th scope="col">Commandes</th><th scope="col">CA</th></tr>
                </thead>
                <tbody>
                  @for (v of s.topVendors; track v.vendorId; let i = $index) {
                    <tr>
                      <td>{{ i + 1 }}</td>
                      <td><a [routerLink]="['/vendors', v.vendorId]">{{ v.shopName }}</a></td>
                      <td>{{ v.orders | number }}</td>
                      <td>{{ v.revenue | number:'1.0-0' }} FCFA</td>
                    </tr>
                  }
                </tbody>
              </table>
            } @else {
              <app-empty-state [compact]="true" icon="store" title="Aucune vente"></app-empty-state>
            }
          </mat-card>
        </div>
      </div>
    }
  `,
  styles: [`
    .analytics-container { padding: 0; }

    .page-header {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      flex-wrap: wrap;
      gap: 1rem;
      margin-bottom: 2rem;
    }

    .page-header h1 {
      font-size: 2rem;
      font-weight: 800;
      color: #1f2937;
      margin: 0 0 0.5rem 0;
    }

    .page-header p { color: #6b7280; margin: 0; }

    .header-actions { display: flex; gap: 1rem; flex-wrap: wrap; }

    /* KPI Cards */
    .kpi-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(240px, 1fr));
      gap: 1.5rem;
      margin-bottom: 2rem;
    }

    .kpi-card {
      background: white;
      border-radius: 16px;
      padding: 1.5rem;
      box-shadow: 0 1px 3px rgba(0, 0, 0, 0.1);
      border-left: 4px solid;
      transition: all 0.3s ease;
    }

    .kpi-card:hover {
      box-shadow: 0 10px 25px rgba(0, 0, 0, 0.1);
      transform: translateY(-4px);
    }

    .kpi-card.blue { border-left-color: #3b82f6; }
    .kpi-card.green { border-left-color: #10b981; }
    .kpi-card.purple { border-left-color: #8b5cf6; }
    .kpi-card.orange { border-left-color: #f59e0b; }

    .kpi-content {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
    }

    .kpi-label {
      font-size: 0.85rem;
      color: #6b7280;
      font-weight: 600;
      text-transform: uppercase;
      letter-spacing: 0.5px;
    }

    .kpi-value {
      font-size: 1.75rem;
      font-weight: 800;
      color: #1f2937;
      margin: 0.5rem 0;
    }

    .kpi-change {
      display: flex;
      align-items: center;
      gap: 0.25rem;
      font-size: 0.85rem;
      font-weight: 600;
    }

    .kpi-change.positive { color: #10b981; }
    .kpi-change.warning { color: var(--warning); }
    .kpi-change.neutral { color: #6b7280; }
    .kpi-link { text-decoration: none; }
    .kpi-link:hover { text-decoration: underline; }

    .kpi-change mat-icon { font-size: 18px; width: 18px; height: 18px; }

    .kpi-icon {
      width: 56px;
      height: 56px;
      border-radius: 12px;
      display: flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
    }

    .kpi-icon.blue { background: #dbeafe; color: #3b82f6; }
    .kpi-icon.green { background: #d1fae5; color: #10b981; }
    .kpi-icon.purple { background: #ede9fe; color: #8b5cf6; }
    .kpi-icon.orange { background: #fed7aa; color: #f59e0b; }

    .kpi-icon mat-icon { font-size: 28px; width: 28px; height: 28px; }

    .kpi-chart { margin-top: 1rem; }

    .mini-chart {
      display: flex;
      align-items: flex-end;
      gap: 4px;
      height: 40px;
    }

    .mini-chart .bar {
      flex: 1;
      min-height: 2px;
      background: linear-gradient(to top, #10b981, #34d399);
      border-radius: 2px;
      opacity: 0.6;
      transition: opacity 0.3s ease;
    }

    .kpi-card:hover .mini-chart .bar { opacity: 1; }

    /* Charts Grid */
    .charts-grid {
      display: grid;
      grid-template-columns: 2fr 1fr;
      gap: 1.5rem;
      margin-bottom: 2rem;
    }

    .charts-grid.even { grid-template-columns: 1fr 1fr; }

    .breakdown-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(260px, 1fr));
      gap: 1.5rem;
      margin-bottom: 2rem;
    }

    @media (max-width: 1024px) {
      .charts-grid, .charts-grid.even { grid-template-columns: 1fr; }
    }

    .chart-card, .activity-card { padding: 0 !important; }

    .card-header {
      padding: 1.5rem;
      border-bottom: 1px solid #e5e7eb;
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: 1rem;
    }

    .card-header h3 {
      font-size: 1.1rem;
      font-weight: 700;
      color: #1f2937;
      margin: 0 0 0.25rem 0;
    }

    .card-header p { font-size: 0.85rem; color: #6b7280; margin: 0; }

    .view-all {
      color: #10b981;
      text-decoration: none;
      font-size: 0.9rem;
      font-weight: 600;
      white-space: nowrap;
    }

    .view-all:hover { text-decoration: underline; }

    /* Histogramme mensuel */
    .month-chart { padding: 1.5rem; }
    .month-chart svg { width: 100%; height: auto; max-height: 280px; display: block; }
    .month-bar { fill: #10b981; opacity: 0.85; }
    .month-bar:hover { opacity: 1; }
    .axis { stroke: #e5e7eb; stroke-width: 1; }
    .month-label { font-size: 11px; fill: #6b7280; }

    /* Répartitions */
    .breakdown-list {
      padding: 1rem 1.5rem 1.5rem;
      display: flex;
      flex-direction: column;
      gap: 0.875rem;
    }

    .breakdown-item { display: flex; flex-direction: column; gap: 0.375rem; color: inherit; }
    .breakdown-link { text-decoration: none; border-radius: 8px; }
    .breakdown-link:hover .breakdown-head span { text-decoration: underline; }

    .breakdown-head {
      display: flex;
      justify-content: space-between;
      font-size: 0.9rem;
      color: #374151;
    }

    .progress { height: 8px; background: #f3f4f6; border-radius: 4px; overflow: hidden; }
    .progress-fill { height: 100%; border-radius: 4px; }
    .progress-fill.blue { background: #3b82f6; }
    .progress-fill.green { background: #10b981; }
    .progress-fill.purple { background: #8b5cf6; }
    .progress-fill.orange { background: #f59e0b; }

    .status-chip {
      padding: 0.125rem 0.5rem;
      border-radius: 999px;
      font-size: 0.8rem;
      font-weight: 600;
    }
    .status-chip[data-status='pending'] { color: var(--status-pending); background: var(--status-pending-bg); }
    .status-chip[data-status='confirmed'] { color: var(--status-confirmed); background: var(--status-confirmed-bg); }
    .status-chip[data-status='processing'] { color: var(--status-processing); background: var(--status-processing-bg); }
    .status-chip[data-status='shipped'] { color: var(--status-shipped); background: var(--status-shipped-bg); }
    .status-chip[data-status='delivered'] { color: var(--status-delivered); background: var(--status-delivered-bg); }
    .status-chip[data-status='cancelled'] { color: var(--status-cancelled); background: var(--status-cancelled-bg); }
    .status-chip[data-status='refunded'] { color: var(--status-refunded); background: var(--status-refunded-bg); }

    .stock-alerts { display: flex; gap: 0.5rem; padding: 1rem 1.5rem 0; flex-wrap: wrap; }
    .stock-pill { padding: 0.25rem 0.625rem; border-radius: 999px; font-size: 0.8rem; font-weight: 600; }
    .stock-pill.warning { color: var(--warning); background: var(--warning-soft); }
    .stock-pill.danger { color: var(--danger); background: var(--danger-soft); }

    /* Classements */
    .rank-table { width: 100%; border-collapse: collapse; font-size: 0.9rem; }
    .rank-table th {
      text-align: left;
      padding: 0.75rem 1.5rem;
      color: #6b7280;
      font-weight: 600;
      font-size: 0.8rem;
      text-transform: uppercase;
      border-bottom: 1px solid #e5e7eb;
    }
    .rank-table td { padding: 0.75rem 1.5rem; border-bottom: 1px solid #f3f4f6; color: #374151; }
    .rank-table a { color: #1f2937; font-weight: 600; text-decoration: none; }
    .rank-table a:hover { text-decoration: underline; }
  `]
})
export class AdminAnalyticsComponent implements OnInit {
  private readonly statisticsService = inject(StatisticsService);
  private readonly destroyRef = inject(DestroyRef);

  readonly isLoading = signal(true);
  readonly hasError = signal(false);
  readonly stats = signal<AdminStats | null>(null);

  readonly chartHeight = CHART_HEIGHT;
  readonly barWidth = CHART_BAR_WIDTH;

  readonly pendingVendors = computed(() => this.stats()?.vendorsByStatus['pending'] ?? 0);

  readonly orderRows = computed(() =>
    this.breakdown(this.stats()?.ordersByStatus, key => ORDER_STATUS_LABELS[key as OrderStatus] ?? key, Object.keys(ORDER_STATUS_LABELS)));
  readonly userRows = computed(() =>
    this.breakdown(this.stats()?.usersByRole, key => USER_ROLE_LABELS[key] ?? key));
  readonly vendorRows = computed(() =>
    this.breakdown(this.stats()?.vendorsByStatus, key => VENDOR_STATUS_LABELS[key] ?? key, Object.keys(VENDOR_STATUS_LABELS)));
  readonly paymentRows = computed(() =>
    this.breakdown(this.stats()?.paymentMethods, key => PAYMENT_METHOD_LABELS[key as PaymentMethod] ?? key));
  readonly categoryRows = computed(() =>
    this.breakdown(this.stats()?.productsByCategory, key => key));

  readonly monthBars = computed<MonthBar[]>(() => {
    const months = this.stats()?.salesByMonth ?? [];
    const max = Math.max(1, ...months.map(m => m.revenue));
    return months.map((m, i) => {
      const height = Math.round((m.revenue / max) * (CHART_HEIGHT - 10));
      return {
        month: m.month,
        label: this.monthLabel(m.month),
        revenue: m.revenue,
        orders: m.orders,
        x: CHART_GAP / 2 + i * (CHART_BAR_WIDTH + CHART_GAP),
        y: CHART_HEIGHT - height,
        height
      };
    });
  });

  readonly chartWidth = computed(() => Math.max(1, this.monthBars().length) * (CHART_BAR_WIDTH + CHART_GAP));

  /** Mini-histogrammes des 6 derniers mois (hauteurs en %) */
  readonly sparkRevenue = computed(() => this.spark(this.stats()?.salesByMonth.map(m => m.revenue) ?? []));
  readonly sparkOrders = computed(() => this.spark(this.stats()?.salesByMonth.map(m => m.orders) ?? []));

  ngOnInit(): void {
    this.loadAnalytics();
  }

  loadAnalytics(): void {
    this.isLoading.set(true);
    this.hasError.set(false);
    this.statisticsService.getAdminStats()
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

  /** Export CSV des données affichées (généré côté client). */
  exportData(): void {
    const s = this.stats();
    if (!s) return;
    const rows: (string | number)[][] = [['Section', 'Libellé', 'Valeur', 'Valeur 2']];
    rows.push(
      ['Totaux', 'Utilisateurs', s.totals.users, ''],
      ['Totaux', 'Clients', s.totals.customers, ''],
      ['Totaux', 'Boutiques', s.totals.vendors, ''],
      ['Totaux', 'Commandes', s.totals.orders, ''],
      ['Totaux', "Chiffre d'affaires (FCFA)", s.totals.revenue, ''],
      ['Totaux', 'Panier moyen (FCFA)', s.totals.averageOrderValue, ''],
      ['Produits', 'Total', s.products.total, ''],
      ['Produits', 'Actifs', s.products.active, ''],
      ['Produits', 'Mis en avant', s.products.featured, ''],
      ['Produits', 'Stock faible', s.products.lowStock, ''],
      ['Produits', 'En rupture', s.products.outOfStock, '']
    );
    this.orderRows().forEach(r => rows.push(['Commandes par statut', r.label, r.value, '']));
    this.userRows().forEach(r => rows.push(['Utilisateurs par rôle', r.label, r.value, '']));
    this.vendorRows().forEach(r => rows.push(['Boutiques par statut', r.label, r.value, '']));
    this.paymentRows().forEach(r => rows.push(['Moyens de paiement', r.label, r.value, '']));
    this.categoryRows().forEach(r => rows.push(['Produits par catégorie', r.label, r.value, '']));
    s.salesByMonth.forEach(m => rows.push(['Ventes mensuelles (CA FCFA / commandes)', m.month, m.revenue, m.orders]));
    s.topProducts.forEach(p => rows.push(['Top produits (quantité / CA FCFA)', p.name, p.quantity, p.revenue]));
    s.topVendors.forEach(v => rows.push(['Top boutiques (commandes / CA FCFA)', v.shopName, v.orders, v.revenue]));

    const csv = rows.map(r => r.map(cell => this.csvCell(cell)).join(';')).join('\r\n');
    const blob = new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `statistiques-localmarket-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  }

  private breakdown(data: Record<string, number> | undefined, label: (key: string) => string, order?: string[]): BreakdownRow[] {
    if (!data) return [];
    const entries = Object.entries(data).filter(([, value]) => value > 0);
    if (order) {
      entries.sort(([a], [b]) => this.rank(order, a) - this.rank(order, b));
    } else {
      entries.sort(([, a], [, b]) => b - a);
    }
    const max = Math.max(1, ...entries.map(([, value]) => value));
    return entries.map(([key, value]) => ({ key, label: label(key), value, percent: Math.round((value / max) * 100) }));
  }

  private rank(order: string[], key: string): number {
    const index = order.indexOf(key);
    return index === -1 ? order.length : index;
  }

  private spark(values: number[]): number[] {
    const last = values.slice(-6);
    if (!last.length) return [];
    const max = Math.max(1, ...last);
    return last.map(v => Math.round((v / max) * 100));
  }

  private monthLabel(month: string): string {
    const [year, m] = month.split('-').map(Number);
    if (!year || !m) return month;
    return new Date(year, m - 1, 1).toLocaleDateString('fr-FR', { month: 'short' });
  }

  private csvCell(value: string | number): string {
    const text = String(value);
    return /[";\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
  }
}
