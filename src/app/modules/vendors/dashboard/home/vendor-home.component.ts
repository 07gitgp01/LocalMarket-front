import { Component, DestroyRef, OnInit, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import { MatIconModule } from '@angular/material/icon';
import { forkJoin } from 'rxjs';

import { StatisticsService } from '@core/services/statistics.service';
import { OrderService } from '@core/services/order.service';
import { AuthService } from '@core/services/auth.service';
import { VendorStats } from '@shared/models/stats.model';
import { ORDER_STATUS_LABELS, Order } from '@shared/models/order.model';
import { ErrorStateComponent } from '@shared/components/error-state/error-state.component';
import { EmptyStateComponent } from '@shared/components/empty-state/empty-state.component';
import { VendorShopStore } from '../vendor-shop.store';

/** Accueil de l'espace vendeur : indicateurs clés et commandes récentes. */
@Component({
  selector: 'app-vendor-home',
  standalone: true,
  imports: [
    CommonModule, RouterLink, MatIconModule,
    ErrorStateComponent, EmptyStateComponent
  ],
  template: `
    <header class="page-header animate-in">
      <div>
        <p class="eyebrow">{{ currentDate }}</p>
        <h1>Bonjour, {{ firstName }}</h1>
        <p class="page-subtitle">Voici l'activité de {{ shop.vendor()?.shopName || 'votre boutique' }}.</p>
      </div>
      <div class="bo-page-actions">
        <a class="btn btn-outline" routerLink="/vendor-dashboard/analytics">
          <mat-icon aria-hidden="true">insights</mat-icon> Statistiques
        </a>
        <a class="btn btn-primary" routerLink="/vendor-dashboard/products/new">
          <mat-icon aria-hidden="true">add</mat-icon> Nouveau produit
        </a>
      </div>
    </header>

    @if (isLoading()) {
      <div class="bo-stack" aria-busy="true" aria-label="Chargement du tableau de bord">
        <div class="bo-kpis">
          @for (i of [1, 2, 3, 4]; track i) { <div class="skeleton bo-skeleton-kpi"></div> }
        </div>
        <div class="bo-skeleton-list">
          @for (i of [1, 2, 3]; track i) { <div class="skeleton"></div> }
        </div>
      </div>
    } @else if (hasError()) {
      <app-error-state message="Impossible de charger vos indicateurs." (retry)="load()"></app-error-state>
    } @else if (stats(); as s) {
      <div class="bo-stack">
        <ul class="bo-kpis stagger" aria-label="Indicateurs clés">
          <li class="bo-kpi">
            <span class="bo-kpi-icon" aria-hidden="true"><mat-icon>payments</mat-icon></span>
            <div class="bo-kpi-body">
              <span class="bo-kpi-label">Chiffre d'affaires</span>
              <span class="bo-kpi-value">{{ s.orders.revenue | number:'1.0-0' }} <small>FCFA</small></span>
              <span class="bo-kpi-meta">{{ s.orders.unitsSold | number:'1.0-0' }} unité(s) vendue(s)</span>
            </div>
          </li>
          <li class="bo-kpi">
            <span class="bo-kpi-icon" data-tone="accent" aria-hidden="true"><mat-icon>receipt_long</mat-icon></span>
            <div class="bo-kpi-body">
              <span class="bo-kpi-label">Commandes</span>
              <span class="bo-kpi-value">{{ s.orders.count | number:'1.0-0' }}</span>
              <span class="bo-kpi-meta">{{ s.orders.customers | number:'1.0-0' }} client(s)</span>
            </div>
          </li>
          <li class="bo-kpi">
            <span class="bo-kpi-icon" data-tone="info" aria-hidden="true"><mat-icon>inventory_2</mat-icon></span>
            <div class="bo-kpi-body">
              <span class="bo-kpi-label">Produits actifs</span>
              <span class="bo-kpi-value">{{ s.products.active }} <small>/ {{ s.products.total }}</small></span>
              <a class="bo-kpi-meta" routerLink="/vendor-dashboard/products"
                 [class.is-warn]="s.products.lowStock + s.products.outOfStock > 0">
                @if (s.products.lowStock + s.products.outOfStock > 0) { <mat-icon aria-hidden="true">warning</mat-icon> }
                {{ s.products.lowStock }} stock faible · {{ s.products.outOfStock }} en rupture
              </a>
            </div>
          </li>
          <li class="bo-kpi">
            <span class="bo-kpi-icon" data-tone="gold" aria-hidden="true"><mat-icon>star</mat-icon></span>
            <div class="bo-kpi-body">
              <span class="bo-kpi-label">Note moyenne</span>
              <span class="bo-kpi-value">{{ s.rating | number:'1.1-1' }} <small>/ 5</small></span>
              <span class="bo-kpi-meta">{{ shop.vendor()?.reviewCount ?? 0 }} avis clients</span>
            </div>
          </li>
        </ul>

        <section class="bo-panel animate-in" aria-labelledby="vh-recent">
          <div class="bo-panel-head">
            <div>
              <h2 id="vh-recent">Commandes récentes</h2>
              <p class="bo-panel-sub">{{ recentOrders().length }} dernière(s) commande(s)</p>
            </div>
            <a class="btn btn-secondary btn-sm" routerLink="/vendor-dashboard/orders">Voir tout</a>
          </div>
          <div class="bo-panel-body">
            @if (recentOrders().length > 0) {
              <ul class="vh-orders">
                @for (o of recentOrders(); track o.id) {
                  <li>
                    <a class="vh-order" routerLink="/vendor-dashboard/orders" [queryParams]="{ q: o.orderNumber }"
                       [attr.aria-label]="'Commande ' + o.orderNumber + ', ' + statusLabels[o.status]">
                      <span class="bo-cell-text">
                        <span class="bo-mono">{{ o.orderNumber }}</span>
                        <span class="bo-cell-sub">
                          {{ o.createdAt | date:'d MMM yyyy' }} · {{ o.items.length }} article(s)
                          @if (o.customer) { · {{ o.customer.firstName }} {{ o.customer.lastName }} }
                        </span>
                      </span>
                      <span class="price">{{ (o.vendorSubtotal ?? o.subtotal) | number:'1.0-0' }}<span class="currency">FCFA</span></span>
                      <span class="status-pill" [attr.data-status]="o.status">{{ statusLabels[o.status] }}</span>
                      <mat-icon class="vh-chevron" aria-hidden="true">chevron_right</mat-icon>
                    </a>
                  </li>
                }
              </ul>
            } @else {
              <app-empty-state icon="receipt_long" title="Aucune commande pour le moment"
                description="Les commandes de vos clients apparaîtront ici." [compact]="true"
                iconColor="var(--primary)" iconBackground="var(--primary-tint)"></app-empty-state>
            }
          </div>
        </section>
      </div>
    }
  `,
  styles: [`
    .vh-orders { display: grid; margin: 0; padding: 0; list-style: none; }
    .vh-orders li + li { border-top: 1px solid var(--border); }
    .vh-order {
      display: grid; grid-template-columns: minmax(0, 1fr) auto; align-items: center;
      gap: var(--space-1) var(--space-3); min-height: var(--tap-target);
      padding: var(--space-3) var(--space-2); margin: 0 calc(var(--space-2) * -1);
      border-radius: var(--radius-md); color: var(--text);
      transition: background-color var(--dur) var(--ease);
    }
    .vh-order:hover { background: var(--primary-tint); color: var(--text); }
    .vh-order .status-pill { justify-self: start; }
    .vh-chevron { display: none; color: var(--text-muted); }
    @media (min-width: 640px) {
      .vh-order { grid-template-columns: minmax(0, 1fr) auto 120px 24px; }
      .vh-order .status-pill { justify-self: end; }
      .vh-chevron { display: block; }
    }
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
