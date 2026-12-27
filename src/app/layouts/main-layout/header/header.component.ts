import { Component, DestroyRef, ElementRef, HostListener, afterNextRender, computed, inject, Injector, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink, RouterLinkActive, Router, NavigationEnd } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { filter } from 'rxjs';
import { MatIconModule } from '@angular/material/icon';

import { AuthService } from '@core/services/auth.service';
import { CartService } from '@core/services/cart.service';
import { WishlistService } from '@core/services/wishlist.service';
import { InboxService } from '@core/services/inbox.service';

/**
 * En-tête principal.
 * Une seule barre collante : logo, navigation (ordinateur), panier et compte.
 * La recherche se fait depuis l'accueil et le catalogue.
 * La navigation mobile principale est assurée par app-bottom-nav : rien n'est dupliqué ici.
 */
@Component({
  selector: 'app-header',
  standalone: true,
  imports: [
    CommonModule,
    RouterLink,
    RouterLinkActive,
    MatIconModule
  ],
  template: `
    <header class="topbar" [class.is-scrolled]="isScrolled">
      <div class="container topbar-inner">
        <a routerLink="/" class="brand" aria-label="LocalMarket, accueil">
          <span class="brand-mark" aria-hidden="true"><mat-icon>storefront</mat-icon></span>
          <span class="brand-name">LocalMarket</span>
        </a>

        <nav class="nav" aria-label="Navigation principale">
          <a *ngFor="let link of navLinks" [routerLink]="link.path" class="nav-link"
             routerLinkActive="is-active" [routerLinkActiveOptions]="{ exact: !!link.exact }"
             #rla="routerLinkActive" [attr.aria-current]="rla.isActive ? 'page' : null">
            {{ link.label }}
          </a>
          <a *ngIf="!isVendor()" routerLink="/auth/register" [queryParams]="{ role: 'vendor' }" class="nav-link">Vendre</a>
          <a *ngIf="isVendor()" routerLink="/vendor-dashboard" class="nav-link"
             routerLinkActive="is-active" #rlaSell="routerLinkActive"
             [attr.aria-current]="rlaSell.isActive ? 'page' : null">Ma boutique</a>
        </nav>

        <div class="actions">
          <a *ngIf="isAuthenticated()" routerLink="/profile/notifications" class="icon-link"
             routerLinkActive="is-active" #rlaNotif="routerLinkActive"
             [attr.aria-current]="rlaNotif.isActive ? 'page' : null"
             [attr.aria-label]="unreadCount() ? 'Notifications, ' + unreadCount() + ' non lue(s)' : 'Notifications'">
            <mat-icon aria-hidden="true">notifications_none</mat-icon>
            <span class="count" *ngIf="unreadCount() > 0" aria-hidden="true">{{ unreadCount() > 99 ? '99+' : unreadCount() }}</span>
          </a>

          <a *ngIf="isAuthenticated()" routerLink="/profile/wishlist" class="icon-link desktop-only"
             routerLinkActive="is-active" #rlaWish="routerLinkActive"
             [attr.aria-current]="rlaWish.isActive ? 'page' : null"
             [attr.aria-label]="'Mes favoris, ' + wishlistCount() + ' article(s)'">
            <mat-icon aria-hidden="true">favorite_border</mat-icon>
            <span class="count" *ngIf="wishlistCount() > 0" aria-hidden="true">{{ wishlistCount() > 99 ? '99+' : wishlistCount() }}</span>
          </a>

          <a routerLink="/cart" class="icon-link cart-link"
             routerLinkActive="is-active" #rlaCart="routerLinkActive"
             [attr.aria-current]="rlaCart.isActive ? 'page' : null"
             [attr.aria-label]="'Mon panier, ' + cartCount() + ' article(s)'">
            <mat-icon aria-hidden="true">shopping_cart</mat-icon>
            <span class="count" *ngIf="cartCount() > 0" aria-hidden="true">{{ cartCount() > 99 ? '99+' : cartCount() }}</span>
          </a>

          <ng-container *ngIf="isAuthenticated(); else guestActions">
            <button type="button" class="account-btn" data-menu-trigger="account" (click)="toggleMenu('account')"
                    aria-controls="account-menu" [attr.aria-expanded]="openMenu() === 'account'"
                    [attr.aria-label]="'Menu du compte de ' + userName()">
              <img *ngIf="userAvatar() as avatar; else initials" [src]="avatar" class="avatar" alt="">
              <ng-template #initials><span class="avatar avatar-initials" aria-hidden="true">{{ userInitials() }}</span></ng-template>
              <span class="account-name desktop-only">{{ userName() }}</span>
              <mat-icon class="desktop-only caret" aria-hidden="true">expand_more</mat-icon>
            </button>
          </ng-container>

          <ng-template #guestActions>
            <a routerLink="/auth/login" class="btn btn-outline btn-login">Connexion</a>
            <a routerLink="/auth/register" class="btn btn-primary desktop-only">Créer un compte</a>
            <button type="button" class="icon-link mobile-only" data-menu-trigger="account" (click)="toggleMenu('account')"
                    aria-controls="account-menu" [attr.aria-expanded]="openMenu() === 'account'" aria-label="Plus d'options">
              <mat-icon aria-hidden="true">menu</mat-icon>
            </button>
          </ng-template>

          @if (openMenu() === 'account') {
            <ng-container *ngTemplateOutlet="accountMenu"></ng-container>
          }
        </div>
      </div>
    </header>

    <!-- Menus maison (sans MatMenu ni CDK Overlay : ~30 Ko de moins au premier chargement). -->
    <ng-template #accountMenu>
    <div id="account-menu" class="menu-panel account-menu" (click)="closeMenu()">
      <ng-container *ngIf="isAuthenticated()">
        <div class="menu-user">
          <img *ngIf="userAvatar() as avatar; else menuInitials" [src]="avatar" class="avatar avatar-lg" alt="">
          <ng-template #menuInitials><span class="avatar avatar-lg avatar-initials" aria-hidden="true">{{ userInitials() }}</span></ng-template>
          <div class="menu-user-text">
            <strong>{{ userFullName() }}</strong>
            <span>{{ userEmail() }}</span>
          </div>
        </div>
        <hr class="menu-sep">
        <a class="menu-item" routerLink="/profile">
          <mat-icon aria-hidden="true">person_outline</mat-icon><span>Mon profil</span>
        </a>
        <a class="menu-item" routerLink="/orders">
          <mat-icon aria-hidden="true">receipt_long</mat-icon><span>Mes commandes</span>
        </a>
        <a class="menu-item" routerLink="/profile/notifications">
          <mat-icon aria-hidden="true">notifications_none</mat-icon>
          <span>Notifications<ng-container *ngIf="unreadCount() > 0"> ({{ unreadCount() }})</ng-container></span>
        </a>
        <a *ngIf="isVendor()" class="menu-item" routerLink="/vendor-dashboard">
          <mat-icon aria-hidden="true">storefront</mat-icon><span>Espace vendeur</span>
        </a>
        <a *ngIf="isAdmin()" class="menu-item" routerLink="/admin">
          <mat-icon aria-hidden="true">admin_panel_settings</mat-icon><span>Administration</span>
        </a>
      </ng-container>

      <!-- Liens secondaires, absents de la barre basse mobile -->
      <div class="mobile-only-block">
        <hr class="menu-sep" *ngIf="isAuthenticated()">
        <a class="menu-item" routerLink="/vendors">
          <mat-icon aria-hidden="true">store</mat-icon><span>Boutiques</span>
        </a>
        <a class="menu-item" routerLink="/regions">
          <mat-icon aria-hidden="true">map</mat-icon><span>Régions</span>
        </a>
        <ng-container *ngIf="!isAuthenticated()">
          <hr class="menu-sep">
          <a class="menu-item" routerLink="/auth/login">
            <mat-icon aria-hidden="true">login</mat-icon><span>Connexion</span>
          </a>
          <a class="menu-item" routerLink="/auth/register">
            <mat-icon aria-hidden="true">person_add_alt</mat-icon><span>Créer un compte</span>
          </a>
        </ng-container>
      </div>

      <ng-container *ngIf="isAuthenticated()">
        <hr class="menu-sep">
        <button class="menu-item menu-danger" type="button" (click)="logout()">
          <mat-icon aria-hidden="true">logout</mat-icon><span>Déconnexion</span>
        </button>
      </ng-container>
    </div>
    </ng-template>
  `,
  styles: [`
    :host { display: contents; }

    /* --- Barre supérieure (collante) --- */
    .topbar {
      position: sticky;
      top: 0;
      z-index: var(--z-sticky);
      background: rgb(255 255 255 / 0.9);
      backdrop-filter: blur(12px) saturate(160%);
      -webkit-backdrop-filter: blur(12px) saturate(160%);
      border-bottom: 1px solid var(--border);
      transition: box-shadow var(--dur) var(--ease);
    }
    .topbar.is-scrolled { box-shadow: var(--shadow-sm); }

    .topbar-inner {
      display: flex;
      align-items: center;
      gap: var(--space-3);
      min-height: var(--header-height);
    }

    .brand {
      display: inline-flex;
      align-items: center;
      gap: var(--space-2);
      min-height: var(--tap-target);
      flex-shrink: 0;
      margin-right: auto;
      color: var(--text);
      border-radius: var(--radius-sm);
    }
    .brand:hover { color: var(--text); }
    .brand-mark {
      display: inline-grid;
      place-items: center;
      width: 40px;
      height: 40px;
      flex-shrink: 0;
      border-radius: var(--radius-full);
      background: var(--primary);
      color: var(--on-primary);
    }
    .brand-mark .mat-icon { font-size: 22px; width: 22px; height: 22px; }
    .brand-name {
      font-family: var(--font-heading);
      font-weight: 700;
      font-size: var(--text-lg);
      letter-spacing: -0.02em;
    }

    /* --- Navigation --- */
    .nav { display: none; gap: var(--space-1); margin-inline: auto; }
    .nav-link {
      position: relative;
      display: inline-flex;
      align-items: center;
      min-height: var(--header-height);
      padding: 0 var(--space-3);
      color: var(--text-secondary);
      font-weight: 500;
      font-size: var(--text-sm);
      white-space: nowrap;
      transition: color var(--dur) var(--ease);
    }
    .nav-link:hover { color: var(--primary); }
    .nav-link::after {
      content: '';
      position: absolute;
      inset: auto var(--space-3) 8px;
      height: 2px;
      border-radius: var(--radius-full);
      background: var(--primary);
      transform: scaleX(0);
      transition: transform var(--dur) var(--ease);
    }
    .nav-link.is-active { color: var(--primary); font-weight: 600; }
    .nav-link.is-active::after { transform: none; }

    /* --- Actions --- */
    .actions {
      display: flex;
      align-items: center;
      gap: var(--space-1);
      flex-shrink: 0;
    }

    .icon-link {
      position: relative;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: var(--tap-target);
      height: var(--tap-target);
      border: 0;
      border-radius: var(--radius-full);
      background: transparent;
      color: var(--text-secondary);
      cursor: pointer;
      transition: background-color var(--dur) var(--ease), color var(--dur) var(--ease);
    }
    .icon-link:hover { background: var(--surface-muted); color: var(--text); }
    .icon-link.is-active { color: var(--primary); background: var(--primary-tint); }
    .cart-link { border: 1px solid var(--border); background: var(--surface); color: var(--text); }
    .btn-login { padding-inline: var(--space-4); }

    .count {
      position: absolute;
      top: 4px;
      right: 2px;
      min-width: 18px;
      height: 18px;
      padding: 0 4px;
      border-radius: var(--radius-full);
      background: var(--accent);
      color: var(--on-accent);
      border: 2px solid var(--surface);
      font-size: 10px;
      font-weight: 700;
      line-height: 14px;
      text-align: center;
    }

    .account-btn {
      display: inline-flex;
      align-items: center;
      gap: var(--space-2);
      min-height: var(--tap-target);
      min-width: var(--tap-target);
      padding: 0 var(--space-1);
      border: 0;
      border-radius: var(--radius-full);
      background: transparent;
      color: var(--text);
      font-weight: 600;
      font-size: var(--text-sm);
      cursor: pointer;
      transition: background-color var(--dur) var(--ease);
    }
    .account-btn:hover,
    .account-btn[aria-expanded='true'] { background: var(--surface-muted); }
    .account-name { max-width: 120px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .caret { font-size: 20px; width: 20px; height: 20px; color: var(--text-muted); }

    .avatar {
      width: 34px;
      height: 34px;
      border-radius: 50%;
      object-fit: cover;
      flex-shrink: 0;
      box-shadow: 0 0 0 2px var(--surface), 0 0 0 3px var(--border);
    }
    .avatar-lg { width: 44px; height: 44px; }
    .avatar-initials {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      background: var(--primary-soft);
      color: var(--primary-strong);
      font-weight: 700;
      font-size: var(--text-xs);
    }
    .avatar-lg.avatar-initials { font-size: var(--text-sm); }

    .desktop-only { display: none; }

    /* --- Menus --- */
    .actions { position: relative; }
    .menu-panel {
      position: absolute;
      top: calc(100% + var(--space-1));
      right: 0;
      z-index: calc(var(--z-sticky) + 1);
      min-width: 220px;
      max-width: min(320px, calc(100vw - 2 * var(--gutter)));
      max-height: min(70vh, 480px);
      overflow-y: auto;
      padding: var(--space-2) 0;
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: var(--radius-md);
      box-shadow: var(--shadow-lg);
      text-align: left;
    }
    .menu-item {
      display: flex;
      align-items: center;
      gap: var(--space-3);
      width: 100%;
      min-height: var(--tap-target);
      padding: 0 var(--space-4);
      border: 0;
      background: none;
      color: var(--text);
      font: inherit;
      font-size: var(--text-sm);
      text-align: left;
      text-decoration: none;
      cursor: pointer;
    }
    .menu-item:hover,
    .menu-item:focus-visible { background: var(--surface-muted); color: var(--text); }
    .menu-item:focus-visible { outline: 2px solid var(--primary); outline-offset: -2px; }
    .menu-item .mat-icon { color: var(--text-secondary); font-size: 20px; width: 20px; height: 20px; }
    .menu-sep { margin: var(--space-2) 0; border: 0; border-top: 1px solid var(--border); }
    .menu-user {
      display: flex;
      align-items: center;
      gap: var(--space-3);
      padding: var(--space-3) var(--space-4);
      max-width: 280px;
    }
    .menu-user-text { display: flex; flex-direction: column; min-width: 0; }
    .menu-user-text strong { font-size: var(--text-sm); color: var(--text); }
    .menu-user-text span {
      font-size: var(--text-xs);
      color: var(--text-muted);
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .menu-danger,
    .menu-danger .mat-icon,
    .menu-danger:hover { color: var(--danger); }


    /* Petits téléphones : la barre basse et le menu donnent déjà accès à la connexion. */
    @media (max-width: 479.98px) {
      .topbar-inner { gap: var(--space-2); }
      .brand-name { font-size: var(--text-base); }
      .btn-login { min-height: 40px; padding-inline: var(--space-3); font-size: var(--text-xs); }
    }
    @media (max-width: 379.98px) {
      .btn-login { display: none; }
    }

    /* Mobile : « Connexion » est le seul bouton, il prend la couleur principale. */
    @media (max-width: 767.98px) {
      .btn-login { background: var(--primary); border-color: var(--primary); color: var(--on-primary); }
    }

    /* --- Desktop --- */
    @media (min-width: 768px) {
      .desktop-only { display: inline-flex; }
      .actions { gap: var(--space-2); }
      .account-btn { padding: 0 var(--space-2) 0 var(--space-1); }
    }

    @media (min-width: 960px) {
      .brand { margin-right: 0; }
      .brand-name { font-size: var(--text-xl); }
      .nav { display: flex; }
      .mobile-only,
      .mobile-only-block { display: none; }
    }
  `]
})
export class HeaderComponent {
  private readonly authService = inject(AuthService);
  private readonly cartService = inject(CartService);
  private readonly wishlistService = inject(WishlistService);
  private readonly inboxService = inject(InboxService);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);

  private readonly host: ElementRef<HTMLElement> = inject(ElementRef);
  private readonly injector = inject(Injector);

  /** Menu déroulant ouvert (bouton « disclosure » : aria-expanded + liens tabulables). */
  readonly openMenu = signal<'account' | null>(null);
  isScrolled = false;

  readonly navLinks = [
    { path: '/', label: 'Accueil', exact: true },
    { path: '/products', label: 'Produits' },
    { path: '/vendors', label: 'Boutiques' },
    { path: '/regions', label: 'Régions' }
  ];

  // Signals
  readonly cartCount = this.cartService.itemCount;
  readonly wishlistCount = this.wishlistService.itemCount;
  readonly unreadCount = this.inboxService.unreadCount;
  readonly isAuthenticated = this.authService.isAuthenticated;
  readonly currentUser = this.authService.currentUser;
  readonly isVendor = this.authService.isVendor;
  readonly isAdmin = this.authService.isAdmin;

  // Computed helpers
  readonly userName = computed(() => this.currentUser()?.firstName || 'Utilisateur');
  readonly userFullName = computed(() => {
    const user = this.currentUser();
    return [user?.firstName, user?.lastName].filter(Boolean).join(' ') || 'Utilisateur';
  });
  readonly userEmail = computed(() => this.currentUser()?.email || '');
  readonly userAvatar = computed(() => this.currentUser()?.avatar || null);
  readonly userInitials = computed(() => {
    const user = this.currentUser();
    const initials = `${user?.firstName?.charAt(0) ?? ''}${user?.lastName?.charAt(0) ?? ''}`.toUpperCase();
    return initials || 'U';
  });

  constructor() {
    this.router.events
      .pipe(
        filter((event): event is NavigationEnd => event instanceof NavigationEnd),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe(() => this.openMenu.set(null));
  }

  toggleMenu(menu: 'account'): void {
    const opening = this.openMenu() !== menu;
    this.openMenu.set(opening ? menu : null);
    if (opening) {
      // Focus sur le premier choix, comme un menu natif.
      afterNextRender(() => {
        this.host.nativeElement.querySelector<HTMLElement>(`#${menu}-menu .menu-item`)?.focus();
      }, { injector: this.injector });
    }
  }

  closeMenu(): void {
    this.openMenu.set(null);
  }

  /** Échap ferme le menu et rend le focus au bouton qui l'a ouvert. */
  @HostListener('document:keydown.escape')
  onEscape(): void {
    const menu = this.openMenu();
    if (!menu) return;
    this.openMenu.set(null);
    const triggers = this.host.nativeElement.querySelectorAll<HTMLElement>(`[data-menu-trigger="${menu}"]`);
    Array.from(triggers).find(trigger => trigger.offsetParent !== null)?.focus();
  }

  /** Clic en dehors d'un menu ou de son bouton : fermeture. */
  @HostListener('document:click', ['$event'])
  onDocumentClick(event: MouseEvent): void {
    const target = event.target as HTMLElement | null;
    if (this.openMenu() && !target?.closest('.menu-panel, [data-menu-trigger]')) {
      this.openMenu.set(null);
    }
  }

  @HostListener('window:scroll')
  onWindowScroll() {
    this.isScrolled = window.scrollY > 8;
  }

  logout(): void {
    this.authService.logout();
  }
}
