import { Component, DestroyRef, OnInit, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import { MatIconModule } from '@angular/material/icon';
import { MatButtonModule } from '@angular/material/button';
import { forkJoin } from 'rxjs';

import { StatisticsService } from '@core/services/statistics.service';
import { OrderService } from '@core/services/order.service';
import { AuthService } from '@core/services/auth.service';
import { VendorStats } from '@shared/models/stats.model';
import { ORDER_STATUS_LABELS, Order } from '@shared/models/order.model';
import { LoadingSpinnerComponent } from '@shared/components/loading-spinner/loading-spinner.component';
import { ErrorStateComponent } from '@shared/components/error-state/error-state.component';
import { EmptyStateComponent } from '@shared/components/empty-state/empty-state.component';
import { VendorShopStore } from '../vendor-shop.store';

/** Accueil de l'espace vendeur : indicateurs clés et commandes récentes. */
@Component({
  selector: 'app-vendor-home',
  standalone: true,
  imports: [
    CommonModule, RouterLink, MatIconModule, MatButtonModule,
    LoadingSpinnerComponent, ErrorStateComponent, EmptyStateComponent
  ],
  template: `
    @if (isLoading()) {
      <app-loading-spinner message="Chargement du tableau de bord…"></app-loading-spinner>
    } @else if (hasError()) {
      <app-error-state message="Impossible de charger vos indicateurs." (retry)="load()"></app-error-state>
    } @else if (stats(); as s) {

      <!-- ── Welcome banner ──────────────────────────────── -->
      <div class="welcome">
        <div class="welcome-left">
          <h1 class="welcome-title">Bonjour, {{ firstName }}</h1>
          <p class="welcome-sub">{{ currentDate }} · Voici le résumé de {{ shop.vendor()?.shopName }}</p>
        </div>
        <div class="welcome-right">
          <a mat-stroked-button routerLink="/vendor-dashboard/analytics" class="add-btn">
            <mat-icon>insights</mat-icon> Statistiques
          </a>
          <a mat-flat-button color="primary" routerLink="/vendor-dashboard/products/new" class="add-btn">
            <mat-icon>add</mat-icon> Nouveau produit
          </a>
        </div>
      </div>

      <!-- ── KPI Cards ────────────────────────────────────── -->
      <div class="kpi-grid">
        <div class="kpi-card">
          <div class="kpi-icon kpi-blue"><mat-icon>payments</mat-icon></div>
          <div class="kpi-body">
            <span class="kpi-label">Chiffre d'affaires</span>
            <span class="kpi-value">{{ s.orders.revenue | number:'1.0-0' }}<small> FCFA</small></span>
            <span class="kpi-info"><mat-icon>scale</mat-icon>{{ s.orders.unitsSold | number:'1.0-0' }} unité(s) vendue(s)</span>
          </div>
        </div>

        <div class="kpi-card">
          <div class="kpi-icon kpi-violet"><mat-icon>shopping_bag</mat-icon></div>
          <div class="kpi-body">
            <span class="kpi-label">Commandes</span>
            <span class="kpi-value">{{ s.orders.count | number:'1.0-0' }}</span>
            <span class="kpi-info"><mat-icon>group</mat-icon>{{ s.orders.customers | number:'1.0-0' }} client(s)</span>
          </div>
        </div>

        <div class="kpi-card">
          <div class="kpi-icon kpi-amber"><mat-icon>inventory_2</mat-icon></div>
          <div class="kpi-body">
            <span class="kpi-label">Produits actifs</span>
            <span class="kpi-value">{{ s.products.active }}<small> / {{ s.products.total }}</small></span>
            <a class="kpi-info kpi-link" routerLink="/vendor-dashboard/products" [class.kpi-warn]="s.products.lowStock + s.products.outOfStock > 0">
              <mat-icon>warning</mat-icon>
              {{ s.products.lowStock }} stock faible · {{ s.products.outOfStock }} en rupture
            </a>
          </div>
        </div>

        <div class="kpi-card">
          <div class="kpi-icon kpi-green"><mat-icon>star</mat-icon></div>
          <div class="kpi-body">
            <span class="kpi-label">Note moyenne</span>
            <span class="kpi-value">{{ s.rating | number:'1.1-1' }}<small> /5</small></span>
            <span class="kpi-info"><mat-icon>reviews</mat-icon>{{ shop.vendor()?.reviewCount ?? 0 }} avis clients</span>
          </div>
        </div>
      </div>

      <!-- ── Recent orders ────────────────────────────────── -->
      <div class="orders-card">
        <div class="card-head">
          <div>
            <h2 class="card-title">Commandes récentes</h2>
            <p class="card-sub">{{ recentOrders().length }} dernière(s) commande(s)</p>
          </div>
          <a routerLink="/vendor-dashboard/orders" mat-stroked-button color="primary">Voir tout</a>
        </div>

        @if (recentOrders().length > 0) {
          <div class="orders-list">
            @for (o of recentOrders(); track o.id) {
              <div class="order-row">
                <div class="order-num">
                  <span class="order-hash">{{ o.orderNumber }}</span>
                  <span class="order-items">
                    {{ o.items.length }} article(s)
                    @if (o.customer) { · {{ o.customer.firstName }} {{ o.customer.lastName }} }
                  </span>
                </div>
                <div class="order-date">{{ o.createdAt | date:'dd MMM yyyy' }}</div>
                <div class="order-amount">{{ (o.vendorSubtotal ?? o.subtotal) | number:'1.0-0' }} <span class="fcfa">FCFA</span></div>
                <span class="order-chip"
                  [style.background]="'var(--status-' + o.status + '-bg)'"
                  [style.color]="'var(--status-' + o.status + ')'">{{ statusLabels[o.status] }}</span>
                <a mat-icon-button routerLink="/vendor-dashboard/orders" [queryParams]="{ q: o.orderNumber }" class="order-view"
                  [attr.aria-label]="'Voir la commande ' + o.orderNumber">
                  <mat-icon>arrow_forward</mat-icon>
                </a>
              </div>
            }
          </div>
        } @else {
          <app-empty-state icon="receipt_long" title="Aucune commande pour le moment"
            description="Les commandes de vos clients apparaîtront ici." [compact]="true"></app-empty-state>
        }
      </div>
    }
  `,
  styles: [`
    .welcome {
      display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 12px;
      margin-bottom: 24px;
    }
    .welcome-title { font-size: 1.6rem; font-weight: 800; color: #0f172a; margin: 0; }
    .welcome-sub { font-size: 0.8rem; color: #94a3b8; margin: 4px 0 0; }
    .welcome-right { display: flex; align-items: center; gap: 10px; }
    .add-btn { border-radius: 10px !important; font-weight: 600 !important; }

    .kpi-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 16px; margin-bottom: 24px; }
    .kpi-card {
      background: white; border-radius: 14px;
      padding: 20px; display: flex; gap: 14px; align-items: flex-start;
      border: 1px solid #f1f5f9;
      box-shadow: 0 1px 3px rgba(0,0,0,0.04), 0 1px 2px rgba(0,0,0,0.03);
      transition: box-shadow 0.2s, transform 0.2s;
    }
    .kpi-card:hover { box-shadow: 0 8px 24px rgba(0,0,0,0.07); transform: translateY(-1px); }
    .kpi-icon { width: 44px; height: 44px; border-radius: 12px; flex-shrink: 0; display: flex; align-items: center; justify-content: center; }
    .kpi-icon mat-icon { font-size: 22px; color: white; }
    .kpi-blue  { background: linear-gradient(135deg, #3b82f6, #1d4ed8); box-shadow: 0 4px 14px rgba(59,130,246,0.3); }
    .kpi-violet{ background: linear-gradient(135deg, #8b5cf6, #6d28d9); box-shadow: 0 4px 14px rgba(139,92,246,0.3); }
    .kpi-amber { background: linear-gradient(135deg, #f59e0b, #d97706); box-shadow: 0 4px 14px rgba(245,158,11,0.3); }
    .kpi-green { background: linear-gradient(135deg, #22c55e, #15803d); box-shadow: 0 4px 14px rgba(34,197,94,0.3); }
    .kpi-body { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
    .kpi-label { font-size: 0.72rem; font-weight: 600; color: #94a3b8; text-transform: uppercase; letter-spacing: 0.04em; }
    .kpi-value { font-size: 1.6rem; font-weight: 800; color: #0f172a; line-height: 1.1; }
    .kpi-value small { font-size: 0.75rem; font-weight: 600; color: #94a3b8; }
    .kpi-info { display: flex; align-items: center; gap: 3px; font-size: 0.72rem; color: #94a3b8; margin-top: 4px; }
    .kpi-info mat-icon { font-size: 13px; width: 13px; height: 13px; }
    .kpi-link { text-decoration: none; }
    .kpi-link:hover { text-decoration: underline; }
    .kpi-warn { color: var(--warning); font-weight: 600; }

    .orders-card {
      background: white; border-radius: 14px; padding: 20px;
      border: 1px solid #f1f5f9; box-shadow: 0 1px 3px rgba(0,0,0,0.04);
    }
    .card-head { display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 20px; }
    .card-title { font-size: 0.95rem; font-weight: 700; color: #0f172a; margin: 0; }
    .card-sub   { font-size: 0.72rem; color: #94a3b8; margin: 2px 0 0; }
    .orders-list { display: flex; flex-direction: column; gap: 2px; }
    .order-row {
      display: grid; grid-template-columns: 1fr auto auto auto 40px;
      align-items: center; gap: 16px; padding: 12px 0; border-bottom: 1px solid #f8fafc;
    }
    .order-row:last-child { border-bottom: none; }
    .order-num { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
    .order-hash { font-size: 0.82rem; font-weight: 700; color: #1e293b; font-family: monospace; }
    .order-items { font-size: 0.7rem; color: #94a3b8; }
    .order-date { font-size: 0.78rem; color: #64748b; }
    .order-amount { font-size: 0.88rem; font-weight: 700; color: #0f172a; }
    .fcfa { font-size: 0.68rem; font-weight: 500; color: #94a3b8; }
    .order-chip { font-size: 0.68rem; font-weight: 700; padding: 3px 9px; border-radius: 20px; white-space: nowrap; }
    .order-view { color: #94a3b8 !important; }
    .order-view:hover { color: #16a34a !important; }

    @media (max-width: 1100px) { .kpi-grid { grid-template-columns: repeat(2, 1fr); } }
    @media (max-width: 600px) {
      .welcome { flex-direction: column; align-items: flex-start; }
      .welcome-right { width: 100%; flex-wrap: wrap; }
      .order-row { grid-template-columns: 1fr auto auto; }
      .order-date, .order-view { display: none; }
    }
    @media (max-width: 420px) { .kpi-grid { grid-template-columns: 1fr; } }
  `]
})
export class VendorHomeComponent implements OnInit {
  private readonly statisticsService = inject(StatisticsService);
  private readonly orderService = inject(OrderService);
  private readonly destroyRef = inject(DestroyRef);
  readonly shop = inject(VendorShopStore);

  readonly statusLabels = ORDER_STATUS_LABELS;
  readonly firstName = inject(AuthService).currentUser()?.firstName || 'Vendeur';
  readonly currentDate = new Date().toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });

  readonly isLoading = signal(true);
  readonly hasError = signal(false);
  readonly stats = signal<VendorStats | null>(null);
  readonly recentOrders = signal<Order[]>([]);

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    this.isLoading.set(true);
    this.hasError.set(false);
    forkJoin({
      stats: this.statisticsService.getMyVendorStats(),
      orders: this.orderService.getVendorOrders({ page: 1, size: 5 })
    }).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: ({ stats, orders }) => {
        this.stats.set(stats);
        this.recentOrders.set(orders.items);
        this.isLoading.set(false);
      },
      error: () => {
        this.hasError.set(true);
        this.isLoading.set(false);
      }
    });
  }
}
