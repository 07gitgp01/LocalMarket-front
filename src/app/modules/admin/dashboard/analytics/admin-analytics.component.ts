import { Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { MatIconModule } from '@angular/material/icon';

import { catchError, map, of } from 'rxjs';

import { OrderService } from '@core/services/order.service';
import { StatisticsService } from '@core/services/statistics.service';
import { AdminStats } from '@shared/models/stats.model';
import {
  ORDER_STATUS_LABELS,
  OrderStatus,
  PAYMENT_METHOD_LABELS,
  PaymentMethod
} from '@shared/models/order.model';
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
    MatIconModule,
    ErrorStateComponent,
    EmptyStateComponent
  ],
  template: `
    <header class="page-header animate-in">
      <div>
        <span class="eyebrow">Pilotage</span>
        <h1>Tableau de bord</h1>
        <p class="page-subtitle">Vue d'ensemble de la plateforme LocalMarket.bf</p>
      </div>
      <div class="bo-page-actions">
        <button type="button" class="btn btn-outline" (click)="exportData()" [disabled]="!stats()">
          <mat-icon aria-hidden="true">file_download</mat-icon> Exporter CSV
        </button>
        <button type="button" class="btn btn-outline" (click)="loadAnalytics()" [disabled]="isLoading()">
          <mat-icon aria-hidden="true">refresh</mat-icon> Actualiser
        </button>
      </div>
    </header>

    @if (isLoading() && !stats()) {
      <div class="bo-stack" aria-busy="true" aria-label="Chargement des statistiques">
        <div class="bo-kpis">@for (i of [1, 2, 3, 4]; track i) { <div class="skeleton bo-skeleton-kpi"></div> }</div>
        <div class="bo-grid">@for (i of [1, 2]; track i) { <div class="skeleton aa-skel"></div> }</div>
      </div>
    } @else if (hasError() && !stats()) {
      <app-error-state message="Impossible de charger les statistiques." (retry)="loadAnalytics()"></app-error-state>
    } @else if (stats(); as s) {
      <div class="bo-stack">
        @if (pendingVendors() || payoutsDue().shops || s.ordersByStatus['pending']) {
          <section class="bo-todo" aria-labelledby="aa-todo">
            <span class="eyebrow">À traiter en priorité</span>
            <h2 id="aa-todo">Demandes en attente d'action</h2>
            <ul>
              @if (pendingVendors(); as n) {
                <li>
                  <span>Boutiques à vérifier</span>
                  <strong>{{ n | number }} demande{{ n > 1 ? 's' : '' }}</strong>
                  <a class="btn btn-accent" routerLink="/admin/vendors" [queryParams]="{ status: 'pending' }">Vérifier les boutiques</a>
                </li>
              }
              @if (payoutsDue(); as due) {
                @if (due.shops) {
                  <li>
                    <span>Reversements dus à {{ due.shops }} boutique{{ due.shops > 1 ? 's' : '' }}</span>
                    <strong>{{ due.amount | number:'1.0-0' }} FCFA</strong>
                    <a class="btn btn-outline" routerLink="/admin/payouts">Gérer les reversements</a>
                  </li>
                }
              }
              @if (s.ordersByStatus['pending']; as n) {
                <li>
                  <span>Commandes en attente</span>
                  <strong>{{ n | number }} commande{{ n > 1 ? 's' : '' }}</strong>
                  <a class="btn btn-outline" routerLink="/admin/orders" [queryParams]="{ status: 'pending' }">Voir les commandes</a>
                </li>
              }
            </ul>
          </section>
        }

        <ul class="bo-kpis stagger" aria-label="Indicateurs clés">
          <li class="bo-kpi">
            <span class="bo-kpi-icon" data-tone="info" aria-hidden="true"><mat-icon>group</mat-icon></span>
            <div class="bo-kpi-body">
              <span class="bo-kpi-label">Utilisateurs</span>
              <span class="bo-kpi-value">{{ s.totals.users | number }}</span>
              <span class="bo-kpi-meta">{{ s.totals.customers | number }} clients</span>
            </div>
          </li>
          <li class="bo-kpi">
            <span class="bo-kpi-icon" aria-hidden="true"><mat-icon>payments</mat-icon></span>
            <div class="bo-kpi-body">
              <span class="bo-kpi-label">Chiffre d'affaires</span>
              <span class="bo-kpi-value">{{ s.totals.revenue | number:'1.0-0' }} <small>FCFA</small></span>
              <span class="bo-kpi-meta">Panier moyen : {{ s.totals.averageOrderValue | number:'1.0-0' }} FCFA</span>
            </div>
          </li>
          <li class="bo-kpi">
            <span class="bo-kpi-icon" data-tone="accent" aria-hidden="true"><mat-icon>store</mat-icon></span>
            <div class="bo-kpi-body">
              <span class="bo-kpi-label">Boutiques</span>
              <span class="bo-kpi-value">{{ s.totals.vendors | number }}</span>
              @if (pendingVendors() > 0) {
                <a class="bo-kpi-meta is-warn" routerLink="/admin/vendors" [queryParams]="{ status: 'pending' }">
                  <mat-icon aria-hidden="true">schedule</mat-icon> {{ pendingVendors() }} en attente de validation
                </a>
              } @else {
                <span class="bo-kpi-meta">{{ s.vendorsByStatus['active'] || 0 }} actives</span>
              }
            </div>
          </li>
          <li class="bo-kpi">
            <span class="bo-kpi-icon" data-tone="gold" aria-hidden="true"><mat-icon>receipt_long</mat-icon></span>
            <div class="bo-kpi-body">
              <span class="bo-kpi-label">Commandes</span>
              <span class="bo-kpi-value">{{ s.totals.orders | number }}</span>
              <a class="bo-kpi-meta" [class.is-warn]="(s.ordersByStatus['pending'] || 0) > 0" routerLink="/admin/orders" [queryParams]="{ status: 'pending' }">
                {{ s.ordersByStatus['pending'] || 0 }} en attente
              </a>
            </div>
          </li>
        </ul>

        <div class="bo-grid aa-main">
          <section class="bo-panel" aria-labelledby="aa-month">
            <div class="bo-panel-head">
              <div>
                <h2 id="aa-month">Ventes des 12 derniers mois</h2>
                <p class="bo-panel-sub">Chiffre d'affaires mensuel (commandes payées ou en cours)</p>
              </div>
            </div>
            <div class="bo-panel-body">
              @if (monthBars().length) {
                <figure class="bo-chart">
                  <div class="bo-bars" aria-hidden="true">
                    @for (bar of monthBars(); track bar.month; let last = $last) {
                      <div class="bo-bar" [title]="bar.label + ' : ' + (bar.revenue | number:'1.0-0') + ' FCFA'">
                        <span class="bo-bar-value aa-bar-value">{{ bar.revenue > 0 ? (bar.revenue / 1000 | number:'1.0-0') + 'k' : '' }}</span>
                        <span class="bo-bar-track"><span class="bo-bar-fill" [class.is-current]="last" [style.height.%]="(bar.height / (chartHeight - 10)) * 100"></span></span>
                        <span class="bo-bar-label" [class.is-current]="last">{{ bar.label }}</span>
                      </div>
                    }
                  </div>
                  <figcaption class="sr-only">Histogramme du chiffre d'affaires mensuel, détaillé dans le tableau suivant.</figcaption>
                  <table class="sr-only">
                    <caption>Ventes mensuelles</caption>
                    <thead><tr><th scope="col">Mois</th><th scope="col">Chiffre d'affaires (FCFA)</th><th scope="col">Commandes</th></tr></thead>
                    <tbody>
                      @for (bar of monthBars(); track bar.month) {
                        <tr><th scope="row">{{ bar.month }}</th><td>{{ bar.revenue | number:'1.0-0' }}</td><td>{{ bar.orders }}</td></tr>
                      }
                    </tbody>
                  </table>
                </figure>
              } @else {
                <app-empty-state [compact]="true" icon="bar_chart" title="Aucune vente sur la période"
                  iconColor="var(--primary)" iconBackground="var(--primary-tint)"></app-empty-state>
              }
            </div>
          </section>

          <section class="bo-panel" aria-labelledby="aa-vendors">
            <div class="bo-panel-head">
              <div>
                <h2 id="aa-vendors">Boutiques</h2>
                <p class="bo-panel-sub">{{ pendingVendors() }} en attente de validation</p>
              </div>
              <a class="btn btn-secondary btn-sm" routerLink="/admin/vendors" [queryParams]="{ status: 'pending' }">Examiner</a>
            </div>
            <div class="bo-panel-body">
              <ul class="bo-hbars">
                @for (row of vendorRows(); track row.key) {
                  <li>
                    <a class="bo-hbar" routerLink="/admin/vendors" [queryParams]="{ status: row.key }">
                      <span class="bo-hbar-label">{{ row.label }}</span>
                      <span class="bo-hbar-value">{{ row.value | number }}</span>
                      <span class="bo-hbar-track" aria-hidden="true"><span class="bo-hbar-fill" [style.width.%]="row.percent"></span></span>
                    </a>
                  </li>
                } @empty {
                  <li><app-empty-state [compact]="true" icon="store" title="Aucune boutique"
                    iconColor="var(--primary)" iconBackground="var(--primary-tint)"></app-empty-state></li>
                }
              </ul>
            </div>
          </section>
        </div>

        <div class="bo-grid stagger">
          <section class="bo-panel" aria-labelledby="aa-orders">
            <div class="bo-panel-head"><h2 id="aa-orders">Commandes par statut</h2></div>
            <div class="bo-panel-body">
              <ul class="bo-hbars">
                @for (row of orderRows(); track row.key) {
                  <li>
                    <a class="bo-hbar" routerLink="/admin/orders" [queryParams]="{ status: row.key }">
                      <span class="bo-hbar-label"><span class="status-pill" [attr.data-status]="row.key">{{ row.label }}</span></span>
                      <span class="bo-hbar-value">{{ row.value | number }}</span>
                      <span class="bo-hbar-track" aria-hidden="true"><span class="bo-hbar-fill" [style.width.%]="row.percent" [style.background]="'var(--status-' + row.key + ')'"></span></span>
                    </a>
                  </li>
                } @empty {
                  <li><app-empty-state [compact]="true" icon="shopping_bag" title="Aucune commande"
                    iconColor="var(--primary)" iconBackground="var(--primary-tint)"></app-empty-state></li>
                }
              </ul>
            </div>
          </section>

          <section class="bo-panel" aria-labelledby="aa-users">
            <div class="bo-panel-head"><h2 id="aa-users">Utilisateurs par rôle</h2></div>
            <div class="bo-panel-body">
              <ul class="bo-hbars">
                @for (row of userRows(); track row.key) {
                  <li class="bo-hbar">
                    <span class="bo-hbar-label">{{ row.label }}</span>
                    <span class="bo-hbar-value">{{ row.value | number }}</span>
                    <span class="bo-hbar-track" aria-hidden="true"><span class="bo-hbar-fill aa-info" [style.width.%]="row.percent"></span></span>
                  </li>
                } @empty {
                  <li><app-empty-state [compact]="true" icon="people" title="Aucun utilisateur"
                    iconColor="var(--primary)" iconBackground="var(--primary-tint)"></app-empty-state></li>
                }
              </ul>
            </div>
          </section>

          <section class="bo-panel" aria-labelledby="aa-pay">
            <div class="bo-panel-head"><h2 id="aa-pay">Moyens de paiement</h2></div>
            <div class="bo-panel-body">
              <ul class="bo-hbars">
                @for (row of paymentRows(); track row.key) {
                  <li class="bo-hbar">
                    <span class="bo-hbar-label">{{ row.label }}</span>
                    <span class="bo-hbar-value">{{ row.value | number }}</span>
                    <span class="bo-hbar-track" aria-hidden="true"><span class="bo-hbar-fill aa-accent" [style.width.%]="row.percent"></span></span>
                  </li>
                } @empty {
                  <li><app-empty-state [compact]="true" icon="payments" title="Aucun paiement"
                    iconColor="var(--primary)" iconBackground="var(--primary-tint)"></app-empty-state></li>
                }
              </ul>
            </div>
          </section>

          <section class="bo-panel" aria-labelledby="aa-cat">
            <div class="bo-panel-head">
              <div>
                <h2 id="aa-cat">Catalogue</h2>
                <p class="bo-panel-sub">{{ s.products.total | number }} produits · {{ s.products.active | number }} actifs · {{ s.products.featured | number }} mis en avant</p>
              </div>
              <a class="btn btn-ghost btn-sm" routerLink="/admin/products">Gérer</a>
            </div>
            <div class="bo-panel-body bo-stack">
              <p class="aa-alerts">
                <span class="badge badge-warning">{{ s.products.lowStock | number }} stock faible</span>
                <span class="badge badge-danger">{{ s.products.outOfStock | number }} en rupture</span>
              </p>
              <ul class="bo-hbars">
                @for (row of categoryRows(); track row.key) {
                  <li class="bo-hbar">
                    <span class="bo-hbar-label">{{ row.label }}</span>
                    <span class="bo-hbar-value">{{ row.value | number }}</span>
                    <span class="bo-hbar-track" aria-hidden="true"><span class="bo-hbar-fill" [style.width.%]="row.percent"></span></span>
                  </li>
                } @empty {
                  <li><app-empty-state [compact]="true" icon="inventory_2" title="Aucun produit"
                    iconColor="var(--primary)" iconBackground="var(--primary-tint)"></app-empty-state></li>
                }
              </ul>
            </div>
          </section>
        </div>

        <div class="bo-grid">
          <section class="bo-panel" aria-labelledby="aa-topp">
            <div class="bo-panel-head"><h2 id="aa-topp">Produits les plus vendus</h2></div>
            <div class="bo-panel-body">
              @if (s.topProducts.length) {
                <ol class="bo-rank">
                  @for (p of s.topProducts; track p.productId) {
                    <li class="bo-rank-item">
                      <span class="bo-cell-text">
                        <a class="bo-cell-title" [routerLink]="['/products', p.productId]">{{ p.name }}</a>
                        <span class="bo-cell-sub">{{ p.quantity | number }} vendu(s)</span>
                      </span>
                      <span class="price">{{ p.revenue | number:'1.0-0' }}<span class="currency">FCFA</span></span>
                    </li>
                  }
                </ol>
              } @else {
                <app-empty-state [compact]="true" icon="inventory" title="Aucune vente"
                  iconColor="var(--primary)" iconBackground="var(--primary-tint)"></app-empty-state>
              }
            </div>
          </section>

          <section class="bo-panel" aria-labelledby="aa-topv">
            <div class="bo-panel-head"><h2 id="aa-topv">Meilleures boutiques</h2></div>
            <div class="bo-panel-body">
              @if (s.topVendors.length) {
                <ol class="bo-rank">
                  @for (v of s.topVendors; track v.vendorId) {
                    <li class="bo-rank-item">
                      <span class="bo-cell-text">
                        <a class="bo-cell-title" [routerLink]="['/vendors', v.vendorId]">{{ v.shopName }}</a>
                        <span class="bo-cell-sub">{{ v.orders | number }} commande(s)</span>
                      </span>
                      <span class="price">{{ v.revenue | number:'1.0-0' }}<span class="currency">FCFA</span></span>
                    </li>
                  }
                </ol>
              } @else {
                <app-empty-state [compact]="true" icon="store" title="Aucune vente"
                  iconColor="var(--primary)" iconBackground="var(--primary-tint)"></app-empty-state>
              }
            </div>
          </section>
        </div>
      </div>
    }
  `,
  styles: [`
    .aa-skel { height: 280px; border-radius: var(--radius-lg); }
    .aa-alerts { display: flex; flex-wrap: wrap; gap: var(--space-2); margin: 0; }
    .aa-info { background: var(--info); }
    .aa-accent { background: var(--accent); }
    .aa-bar-value { font-size: 10px; }
    .bo-hbars > li:has(> .bo-hbar) { display: grid; }
    @media (min-width: 1280px) { .aa-main { grid-template-columns: minmax(0, 2fr) minmax(0, 1fr); } }
  `]
})
export class AdminAnalyticsComponent implements OnInit {
  private readonly statisticsService = inject(StatisticsService);
  private readonly orderService = inject(OrderService);
  private readonly destroyRef = inject(DestroyRef);

  readonly isLoading = signal(true);
  readonly hasError = signal(false);
  readonly stats = signal<AdminStats | null>(null);

  /** Montant à reverser aux boutiques ; vide si l'appel échoue (le reste de la page n'en dépend pas). */
  readonly payoutsDue = signal({ shops: 0, amount: 0 });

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
    this.orderService.getPayoutsDue()
      .pipe(
        map(rows => ({ shops: rows.length, amount: rows.reduce((sum, row) => sum + row.amount, 0) })),
        catchError(() => of({ shops: 0, amount: 0 })),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe(due => this.payoutsDue.set(due));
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
