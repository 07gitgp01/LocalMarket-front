import { Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterLink, RouterOutlet, Router, NavigationEnd } from '@angular/router';
import { MatIconModule } from '@angular/material/icon';
import { EMPTY, filter, map, startWith, switchMap } from 'rxjs';

import { AuthService } from '@core/services/auth.service';
import { OrderService } from '@core/services/order.service';
import { OrderStatus } from '@shared/models/order.model';
import { LoadingSpinnerComponent } from '@shared/components/loading-spinner/loading-spinner.component';
import { ErrorStateComponent } from '@shared/components/error-state/error-state.component';
import { BoNavSection, BoShellComponent } from '@shared/components/back-office/bo-shell.component';
import { VendorShopStore } from './vendor-shop.store';
import { VendorApplyComponent } from './onboarding/vendor-apply.component';

const PAGE_TITLES: { segment: string; title: string }[] = [
  { segment: '/analytics', title: 'Statistiques' },
  { segment: '/products/new', title: 'Nouveau produit' },
  { segment: '/edit', title: 'Modifier le produit' },
  { segment: '/products', title: 'Mes produits' },
  { segment: '/orders', title: 'Commandes' },
  { segment: '/earnings', title: 'Revenus' },
  { segment: '/profile', title: 'Ma boutique' },
  { segment: '/support', title: 'Aide & support' },
];

@Component({
  selector: 'app-vendor-dashboard',
  standalone: true,
  imports: [
    RouterLink, RouterOutlet, MatIconModule,
    LoadingSpinnerComponent, ErrorStateComponent, VendorApplyComponent, BoShellComponent
  ],
  template: `
    <app-bo-shell
      brandTitle="Espace vendeur"
      [brandSubtitle]="vendor()?.shopName || 'LocalMarket'"
      brandIcon="storefront"
      navLabel="Espace vendeur"
      [sections]="sections()"
      [pageTitle]="pageTitle()"
      [userName]="userName()"
      [userInitials]="initials()"
      [userRole]="statusBadge() || 'Vendeur'"
      (logout)="logout()">

      <a boActions class="bo-icon-btn bo-notif" routerLink="/vendor-dashboard/orders"
         [attr.aria-label]="pendingOrders() > 0 ? pendingOrders() + ' commande(s) en attente de confirmation' : 'Commandes : rien à confirmer'">
        <mat-icon aria-hidden="true">{{ pendingOrders() > 0 ? 'notifications_active' : 'notifications_none' }}</mat-icon>
        @if (pendingOrders() > 0) {
          <span class="bo-notif-count" aria-hidden="true">{{ pendingOrders() > 9 ? '9+' : pendingOrders() }}</span>
        }
      </a>

      @switch (shop.state()) {
        @case ('loading') {
          <app-loading-spinner message="Chargement de votre boutique…"></app-loading-spinner>
        }
        @case ('error') {
          <app-error-state title="Impossible de charger votre boutique"
            [message]="shop.errorMessage() || undefined" (retry)="reload()"></app-error-state>
        }
        @case ('none') {
          <app-vendor-apply></app-vendor-apply>
        }
        @default {
          @if (vendor(); as v) {
            @if (v.status === 'pending') {
              <div class="bo-alert vd-banner" data-tone="warning" role="status">
                <mat-icon aria-hidden="true">hourglass_top</mat-icon>
                <div>
                  <strong>Boutique en attente de validation par l'équipe LocalMarket</strong>
                  <p>Vous pouvez déjà préparer votre catalogue ; vos produits seront visibles dès l'approbation.</p>
                </div>
              </div>
            } @else if (v.status === 'rejected') {
              <div class="bo-alert vd-banner" data-tone="danger" role="alert">
                <mat-icon aria-hidden="true">block</mat-icon>
                <div>
                  <strong>Votre demande de boutique a été refusée</strong>
                  <p>Motif : {{ v.rejectionReason || 'non précisé' }}</p>
                </div>
              </div>
            } @else if (v.status === 'suspended') {
              <div class="bo-alert vd-banner" data-tone="danger" role="alert">
                <mat-icon aria-hidden="true">pause_circle</mat-icon>
                <div>
                  <strong>Votre boutique est suspendue</strong>
                  <p>Motif : {{ v.suspensionReason || 'non précisé' }}</p>
                </div>
              </div>
            }
          }
          <router-outlet></router-outlet>
        }
      }
    </app-bo-shell>
  `,
  styles: [`
    :host { display: flex; flex-direction: column; flex: 1 0 auto; min-width: 0; }
    .vd-banner { margin-bottom: var(--space-5); }
  `]
})
export class VendorDashboardComponent implements OnInit {
  private readonly authService = inject(AuthService);
  private readonly orderService = inject(OrderService);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  readonly shop = inject(VendorShopStore);

  readonly user = this.authService.currentUser;
  readonly vendor = this.shop.vendor;
  readonly pendingOrders = signal(0);


  private readonly currentUrl = signal(this.router.url);

  readonly pageTitle = computed(() => {
    const url = this.currentUrl().split('?')[0];
    return PAGE_TITLES.find(t => url.includes(t.segment))?.title ?? 'Tableau de bord';
  });

  readonly userName = computed(() => {
    const u = this.user();
    return u ? `${u.firstName ?? ''} ${u.lastName ?? ''}`.trim() : 'Vendeur';
  });

  readonly sections = computed<BoNavSection[]>(() => [
    {
      label: 'Aperçu',
      items: [
        { label: 'Tableau de bord', icon: 'space_dashboard', link: '/vendor-dashboard', exact: true },
        { label: 'Statistiques', icon: 'insights', link: '/vendor-dashboard/analytics' }
      ]
    },
    {
      label: 'Gestion',
      items: [
        { label: 'Mes produits', icon: 'inventory_2', link: '/vendor-dashboard/products' },
        {
          label: 'Commandes', icon: 'receipt_long', link: '/vendor-dashboard/orders',
          badge: this.pendingOrders(), badgeLabel: `${this.pendingOrders()} commande(s) en attente`
        },
        { label: 'Revenus', icon: 'account_balance_wallet', link: '/vendor-dashboard/earnings' }
      ]
    },
    {
      label: 'Boutique',
      items: [
        { label: 'Ma boutique', icon: 'store', link: '/vendor-dashboard/profile' },
        { label: 'Aide & support', icon: 'support_agent', link: '/vendor-dashboard/support' }
      ]
    }
  ]);

  readonly initials = computed(() => {
    const u = this.user();
    if (!u) return 'V';
    return (`${u.firstName?.[0] || ''}${u.lastName?.[0] || ''}`).toUpperCase() || 'V';
  });

  readonly statusBadge = computed(() => {
    const v = this.vendor();
    if (!v) return '';
    switch (v.status) {
      case 'active': return v.verified ? 'Vendeur vérifié' : 'Boutique active';
      case 'pending': return 'En attente de validation';
      case 'rejected': return 'Demande refusée';
      case 'suspended': return 'Boutique suspendue';
    }
  });

  ngOnInit(): void {
    this.reload();

    // Titre de page + compteur de commandes en attente rafraîchi à chaque navigation.
    this.router.events.pipe(
      filter((e): e is NavigationEnd => e instanceof NavigationEnd),
      map(e => e.urlAfterRedirects),
      startWith(this.router.url),
      switchMap(url => {
        this.currentUrl.set(url);
        if (this.shop.state() !== 'ready') return EMPTY;
        return this.orderService.getVendorOrders({ status: OrderStatus.PENDING, page: 1, size: 1 });
      }),
      takeUntilDestroyed(this.destroyRef)
    ).subscribe(page => this.pendingOrders.set(page.total));
  }

  reload(): void {
    this.shop.load().pipe(
      switchMap(vendor => vendor
        ? this.orderService.getVendorOrders({ status: OrderStatus.PENDING, page: 1, size: 1 })
        : EMPTY),
      takeUntilDestroyed(this.destroyRef)
    ).subscribe(page => this.pendingOrders.set(page.total));
  }

  logout(): void { this.authService.logout(); }
}
