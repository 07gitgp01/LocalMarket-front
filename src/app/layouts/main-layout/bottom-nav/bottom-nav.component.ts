import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { RouterLink, RouterLinkActive } from '@angular/router';
import { MatIconModule } from '@angular/material/icon';
import { CartService } from '@core/services/cart.service';
import { AuthService } from '@core/services/auth.service';
import { WishlistService } from '@core/services/wishlist.service';

interface NavItem {
    label: string;
    icon: string;
    link: string;
    exact?: boolean;
    badge?: () => number;
}

/** Barre de navigation basse, mobile uniquement (< 768 px). Cibles tactiles ≥ 44 px. */
@Component({
    selector: 'app-bottom-nav',
    standalone: true,
    imports: [RouterLink, RouterLinkActive, MatIconModule],
    changeDetection: ChangeDetectionStrategy.OnPush,
    template: `
    <nav class="bottom-nav" aria-label="Navigation principale mobile">
      @for (item of items(); track item.link) {
        <a [routerLink]="item.link"
           routerLinkActive="is-active"
           [routerLinkActiveOptions]="{ exact: !!item.exact }"
           #rla="routerLinkActive"
           [attr.aria-current]="rla.isActive ? 'page' : null"
           [attr.aria-label]="item.badge && item.badge() > 0 ? item.label + ', ' + item.badge() + ' article(s)' : null">
          <span class="icon-wrap">
            <mat-icon aria-hidden="true">{{ item.icon }}</mat-icon>
            @if (item.badge && item.badge() > 0) {
              <!-- Compteur porté par le nom du lien (aria-label interdit sur un span sans rôle). -->
              <span class="badge-dot" aria-hidden="true">{{ item.badge()! > 99 ? '99+' : item.badge() }}</span>
            }
          </span>
          <span class="label">{{ item.label }}</span>
        </a>
      }
    </nav>
  `,
    styles: [`
    :host { display: contents; }
    .bottom-nav {
      position: fixed;
      inset: auto 0 0 0;
      z-index: var(--z-sticky);
      display: grid;
      grid-template-columns: repeat(5, 1fr);
      height: calc(var(--bottom-nav-height) + env(safe-area-inset-bottom));
      padding-bottom: env(safe-area-inset-bottom);
      background: rgb(255 255 255 / 0.94);
      backdrop-filter: blur(12px) saturate(160%);
      border-top: 1px solid var(--border);
      box-shadow: 0 -4px 16px rgb(22 24 29 / 0.06);
    }
    a {
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 2px;
      min-height: var(--tap-target);
      color: var(--text-muted);
      font-size: 11px;
      font-weight: 500;
      transition: color var(--dur) var(--ease);
    }
    a.is-active { color: var(--primary); font-weight: 600; }
    a.is-active .icon-wrap::after {
      content: '';
      position: absolute;
      inset: -4px -12px;
      border-radius: var(--radius-full);
      background: var(--primary-soft);
      z-index: -1;
      animation: lm-fade-in var(--dur) var(--ease);
    }
    .icon-wrap { position: relative; display: inline-flex; isolation: isolate; }
    .badge-dot {
      position: absolute;
      top: -6px;
      right: -10px;
      min-width: 18px;
      height: 18px;
      padding: 0 4px;
      border-radius: var(--radius-full);
      background: var(--accent);
      color: var(--on-accent);
      font-size: 10px;
      font-weight: 700;
      line-height: 18px;
      text-align: center;
      border: 2px solid var(--surface);
    }
    @media (min-width: 768px) { .bottom-nav { display: none; } }
  `]
})
export class BottomNavComponent {
    private readonly cart = inject(CartService);
    private readonly wishlist = inject(WishlistService);
    private readonly auth = inject(AuthService);

    readonly items = computed<NavItem[]>(() => {
        const user = this.auth.currentUser();
        const account: NavItem = !user
            ? { label: 'Connexion', icon: 'person_outline', link: '/auth/login' }
            : user.role === 'vendor'
              ? { label: 'Boutique', icon: 'storefront', link: '/vendor-dashboard' }
              : user.role === 'admin'
                ? { label: 'Admin', icon: 'admin_panel_settings', link: '/admin' }
                : { label: 'Compte', icon: 'person', link: '/profile' };
        return [
            { label: 'Accueil', icon: 'home', link: '/', exact: true },
            { label: 'Catalogue', icon: 'storefront', link: '/products' },
            { label: 'Panier', icon: 'shopping_cart', link: '/cart', badge: () => this.cart.itemCount() },
            { label: 'Favoris', icon: 'favorite_border', link: '/profile/wishlist', badge: () => this.wishlist.itemCount() },
            account
        ];
    });
}
