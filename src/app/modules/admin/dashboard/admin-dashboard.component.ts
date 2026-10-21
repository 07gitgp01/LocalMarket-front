import { Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterLink, RouterOutlet } from '@angular/router';
import { catchError, filter, of, startWith, switchMap, tap } from 'rxjs';
import { MatIconModule } from '@angular/material/icon';

import { VendorService } from '@core/services/vendor.service';
import { AuthService } from '@core/services/auth.service';
import { BoNavSection, BoShellComponent } from '@shared/components/back-office/bo-shell.component';

@Component({
    selector: 'app-admin-dashboard',
    standalone: true,
    imports: [RouterLink, RouterOutlet, MatIconModule, BoShellComponent],
    template: `
    <app-bo-shell
      brandTitle="Administration"
      brandSubtitle="LocalMarket"
      brandIcon="admin_panel_settings"
      navLabel="Navigation administration"
      [sections]="sections()"
      [pageTitle]="pageTitle()"
      [userName]="userName()"
      [userInitials]="initials()"
      userRole="Administrateur"
      (logout)="logout()">

      <a boActions class="bo-icon-btn bo-notif" routerLink="/admin/vendors" [queryParams]="{ status: 'pending' }"
         [attr.aria-label]="pendingVendors() > 0 ? pendingVendors() + ' boutique(s) en attente de validation' : 'Aucune boutique en attente de validation'">
        <mat-icon aria-hidden="true">{{ pendingVendors() > 0 ? 'notifications_active' : 'notifications_none' }}</mat-icon>
        @if (pendingVendors() > 0) {
          <span class="bo-notif-count" aria-hidden="true">{{ pendingVendors() > 9 ? '9+' : pendingVendors() }}</span>
        }
      </a>

      <router-outlet></router-outlet>
    </app-bo-shell>
  `,
    styles: [`
    :host { display: flex; flex-direction: column; flex: 1 0 auto; min-width: 0; }
  `]
})
export class AdminDashboardComponent {
    private readonly authService = inject(AuthService);
    private readonly vendorService = inject(VendorService);
    private readonly router = inject(Router);
    private readonly destroyRef = inject(DestroyRef);

    readonly sections = computed<BoNavSection[]>(() => [
        {
            label: 'Pilotage',
            items: [{ label: 'Tableau de bord', icon: 'space_dashboard', link: '/admin/analytics' }]
        },
        {
            label: 'Gestion',
            items: [
                { label: 'Commandes', icon: 'receipt_long', link: '/admin/orders' },
                { label: 'Reversements', icon: 'account_balance_wallet', link: '/admin/payouts' },
                {
                    label: 'Vendeurs', icon: 'store', link: '/admin/vendors',
                    badge: this.pendingVendors(), badgeLabel: `${this.pendingVendors()} boutique(s) en attente`
                },
                { label: 'Produits', icon: 'inventory_2', link: '/admin/products' },
                { label: 'Utilisateurs', icon: 'group', link: '/admin/users' },
                { label: 'Régions', icon: 'map', link: '/admin/regions' }
            ]
        }
    ]);

    private readonly titles: Record<string, string> = {
        analytics: 'Tableau de bord',
        orders: 'Commandes',
        payouts: 'Reversements',
        users: 'Utilisateurs',
        vendors: 'Vendeurs',
        products: 'Produits',
        regions: 'Régions'
    };

    private readonly currentUrl = signal(this.router.url);
    readonly pendingVendors = signal(0);

    readonly pageTitle = computed(() => {
        const segment = this.currentUrl().split('?')[0].split('/').filter(Boolean).pop() ?? '';
        return this.titles[segment] ?? 'Administration';
    });

    readonly userName = computed(() => {
        const user = this.authService.currentUser();
        return user ? `${user.firstName} ${user.lastName}`.trim() : 'Administrateur';
    });

    readonly initials = computed(() => {
        const user = this.authService.currentUser();
        return user ? `${user.firstName?.[0] ?? ''}${user.lastName?.[0] ?? ''}`.toUpperCase() || 'A' : 'A';
    });

    constructor() {
        // Titre + compteur des boutiques en attente, rafraîchis à chaque navigation
        this.router.events.pipe(
            filter((event): event is NavigationEnd => event instanceof NavigationEnd),
            startWith(null),
            tap(() => this.currentUrl.set(this.router.url)),
            switchMap(() => this.vendorService.getVendors({ status: 'pending', size: 1 }).pipe(catchError(() => of(null)))),
            takeUntilDestroyed(this.destroyRef)
        ).subscribe(page => {
            if (page) this.pendingVendors.set(page.total);
        });
    }

    logout(): void {
        this.authService.logout();
    }
}
