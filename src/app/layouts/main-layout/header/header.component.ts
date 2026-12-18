import { Component, DestroyRef, ElementRef, HostListener, afterNextRender, computed, inject, Injector, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink, RouterLinkActive, Router, NavigationEnd } from '@angular/router';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { catchError, filter, map, of } from 'rxjs';
import { MatIconModule } from '@angular/material/icon';

import { AuthService } from '@core/services/auth.service';
import { CartService } from '@core/services/cart.service';
import { WishlistService } from '@core/services/wishlist.service';
import { InboxService } from '@core/services/inbox.service';
import { RegionService } from '@core/services/region.service';
import { Region } from '@shared/models/region.model';

/**
 * En-tête principal.
 * - Barre supérieure collante (logo, recherche desktop, actions) sur fond clair translucide.
 * - Sous-barre non collante : navigation + région (desktop), recherche pleine largeur (mobile).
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
          <svg class="brand-mark" viewBox="0 0 512 512" aria-hidden="true" focusable="false">
            <rect class="mark-bg" width="512" height="512" rx="112"/>
            <path class="mark-bag" d="M120 214h272l-22 170a32 32 0 0 1-32 28H174a32 32 0 0 1-32-28z"/>
            <path class="mark-handle" d="M184 214v-28a72 72 0 0 1 144 0v28"/>
            <path class="mark-star" d="m256 262 13 27 30 4-22 21 5 30-26-14-26 14 5-30-22-21 30-4z"/>
          </svg>
          <span class="brand-name">Local<span>Market</span></span>
        </a>

        <form class="search search-desktop" role="search" (submit)="onSearch($event)">
          <label for="header-search" class="sr-only">Rechercher des produits</label>
          <mat-icon class="search-icon" aria-hidden="true">search</mat-icon>
          <input id="header-search" name="q" type="search" autocomplete="off"
                 placeholder="Rechercher un produit, un producteur…"
                 [value]="searchQuery" (input)="searchQuery = $any($event.target).value">
          <button type="submit" class="btn btn-primary btn-sm search-submit">Rechercher</button>
        </form>

        <div class="actions">
          <a *ngIf="isAuthenticated()" routerLink="/profile/notifications" class="icon-link"
             routerLinkActive="is-active" #rlaNotif="routerLinkActive"
             [attr.aria-current]="rlaNotif.isActive ? 'page' : null"
             [attr.aria-label]="unreadCount() ? 'Notifications, ' + unreadCount() + ' non lue(s)' : 'Notifications'">
            <mat-icon aria-hidden="true">notifications_none</mat-icon>
            <span class="count" *ngIf="unreadCount() > 0" aria-hidden="true">{{ unreadCount() > 99 ? '99+' : unreadCount() }}</span>
          </a>

          <a routerLink="/profile/wishlist" class="icon-link desktop-only"
             routerLinkActive="is-active" #rlaWish="routerLinkActive"
             [attr.aria-current]="rlaWish.isActive ? 'page' : null"
             [attr.aria-label]="'Mes favoris, ' + wishlistCount() + ' article(s)'">
            <mat-icon aria-hidden="true">favorite_border</mat-icon>
            <span class="count" *ngIf="wishlistCount() > 0" aria-hidden="true">{{ wishlistCount() > 99 ? '99+' : wishlistCount() }}</span>
          </a>

          <a routerLink="/cart" class="icon-link desktop-only"
             routerLinkActive="is-active" #rlaCart="routerLinkActive"
             [attr.aria-current]="rlaCart.isActive ? 'page' : null"
             [attr.aria-label]="'Mon panier, ' + cartCount() + ' article(s)'">
            <mat-icon aria-hidden="true">shopping_bag</mat-icon>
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
            <a routerLink="/auth/login" class="btn btn-ghost desktop-only">Connexion</a>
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

    <div class="subbar">
      <div class="container subbar-inner">
        <form class="search search-mobile" role="search" (submit)="onSearch($event)">
          <label for="header-search-mobile" class="sr-only">Rechercher des produits</label>
          <mat-icon class="search-icon" aria-hidden="true">search</mat-icon>
          <input id="header-search-mobile" name="q" type="search" autocomplete="off" enterkeyhint="search"
                 placeholder="Rechercher un produit…"
                 [value]="searchQuery" (input)="searchQuery = $any($event.target).value">
        </form>

        <nav class="nav" aria-label="Navigation principale">
          <a *ngFor="let link of navLinks" [routerLink]="link.path" class="nav-link"
             routerLinkActive="is-active" [routerLinkActiveOptions]="{ exact: !!link.exact }"
             #rla="routerLinkActive" [attr.aria-current]="rla.isActive ? 'page' : null">
            {{ link.label }}
          </a>
        </nav>

        <div class="menu-anchor region-anchor">
          <button type="button" class="region-btn" data-menu-trigger="region" (click)="toggleMenu('region')"
                  aria-controls="region-menu" [attr.aria-expanded]="openMenu() === 'region'"
                  [attr.aria-label]="'Région : ' + selectedRegionName() + '. Changer de région'">
            <mat-icon aria-hidden="true">place</mat-icon>
            <span class="region-text">{{ selectedRegionName() }}</span>
            <mat-icon class="caret" aria-hidden="true">expand_more</mat-icon>
          </button>
          @if (openMenu() === 'region') {
            <div id="region-menu" class="menu-panel" (click)="closeMenu()">
              <button class="menu-item" type="button" (click)="selectRegion(null)">
                <mat-icon aria-hidden="true">public</mat-icon>
                <span>Toutes les régions</span>
              </button>
              <hr class="menu-sep">
              <button class="menu-item" type="button" *ngFor="let region of regions()" (click)="selectRegion(region)">
                <mat-icon aria-hidden="true">location_city</mat-icon>
                <span>{{ region.name }}</span>
              </button>
            </div>
          }
        </div>
      </div>
    </div>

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
          <mat-icon aria-hidden="true">store</mat-icon><span>Vendeurs</span>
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
    .brand-mark { width: 36px; height: 36px; flex-shrink: 0; }
    .mark-bg { fill: var(--primary); }
    .mark-bag { fill: var(--on-primary); }
    .mark-handle { fill: none; stroke: var(--on-primary); stroke-width: 28; stroke-linecap: round; }
    .mark-star { fill: var(--gold); }
    .brand-name {
      font-family: var(--font-heading);
      font-weight: 700;
      font-size: var(--text-lg);
      letter-spacing: -0.02em;
    }
    .brand-name span { color: var(--primary); }

    /* --- Recherche --- */
    .search {
      position: relative;
      display: flex;
      align-items: center;
      min-width: 0;
      background: var(--surface-muted);
      border: 1.5px solid var(--border);
      border-radius: var(--radius-full);
      transition: border-color var(--dur) var(--ease), background-color var(--dur) var(--ease), box-shadow var(--dur) var(--ease);
    }
    .search:focus-within {
      background: var(--surface);
      border-color: var(--primary);
      box-shadow: var(--focus-ring);
    }
    .search-icon {
      position: absolute;
      left: var(--space-3);
      color: var(--text-muted);
      pointer-events: none;
    }
    .search input {
      flex: 1;
      min-width: 0;
      height: var(--tap-target);
      padding: 0 var(--space-3) 0 calc(var(--space-3) + 28px);
      border: 0;
      background: transparent;
      color: var(--text);
      font-size: var(--text-base);
      outline: none;
    }
    .search input::placeholder { color: var(--text-muted); }
    .search input::-webkit-search-cancel-button { cursor: pointer; }
    .search-submit { margin-right: 4px; border-radius: var(--radius-full); }

    .search-desktop { display: none; }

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

    /* --- Sous-barre (défile avec la page) --- */
    .subbar {
      background: var(--surface);
      border-bottom: 1px solid var(--border);
    }
    .subbar-inner {
      display: flex;
      align-items: center;
      gap: var(--space-4);
      padding-block: var(--space-2);
    }
    .search-mobile { flex: 1; }
    .nav,
    .region-btn { display: none; }

    .nav { gap: var(--space-1); margin-right: auto; }
    .nav-link {
      position: relative;
      display: inline-flex;
      align-items: center;
      min-height: var(--tap-target);
      padding: 0 var(--space-3);
      border-radius: var(--radius-md);
      color: var(--text-secondary);
      font-weight: 500;
      font-size: var(--text-sm);
      transition: color var(--dur) var(--ease), background-color var(--dur) var(--ease);
    }
    .nav-link:hover { color: var(--text); background: var(--surface-muted); }
    .nav-link.is-active { color: var(--primary); font-weight: 600; }
    .nav-link.is-active::after {
      content: '';
      position: absolute;
      left: var(--space-3);
      right: var(--space-3);
      bottom: 4px;
      height: 2px;
      border-radius: var(--radius-full);
      background: var(--primary);
    }

    .region-btn {
      align-items: center;
      gap: var(--space-1);
      min-height: var(--tap-target);
      padding: 0 var(--space-3);
      border: 1px solid var(--border);
      border-radius: var(--radius-full);
      background: var(--surface);
      color: var(--text-secondary);
      font-size: var(--text-sm);
      font-weight: 500;
      cursor: pointer;
      transition: border-color var(--dur) var(--ease), color var(--dur) var(--ease);
    }
    .region-btn:hover { border-color: var(--primary-border); color: var(--primary); }
    .region-btn > .mat-icon:first-child { font-size: 18px; width: 18px; height: 18px; color: var(--primary); }
    .region-text { max-width: 160px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }

    /* --- Menus --- */
    .actions,
    .menu-anchor { position: relative; }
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

    /* --- Desktop --- */
    @media (min-width: 768px) {
      .brand { margin-right: 0; }
      .brand-mark { width: 40px; height: 40px; }
      .brand-name { font-size: var(--text-xl); }
      .search-desktop { display: flex; flex: 1; max-width: 640px; margin-inline: auto; }
      .desktop-only { display: inline-flex; }
      .mobile-only,
      .mobile-only-block { display: none; }
      .search-mobile { display: none; }
      .nav { display: flex; }
      .region-btn { display: inline-flex; }
      .subbar-inner { padding-block: 0; }
      .actions { gap: var(--space-2); }
      .account-btn { padding: 0 var(--space-2) 0 var(--space-1); }
    }

    @media (min-width: 768px) and (max-width: 1023.98px) {
      .search-submit { display: none; }
      .actions .btn-ghost { display: none; }
    }
  `]
})
export class HeaderComponent {
  private readonly authService = inject(AuthService);
  private readonly cartService = inject(CartService);
  private readonly wishlistService = inject(WishlistService);
  private readonly inboxService = inject(InboxService);
  private readonly regionService = inject(RegionService);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);

  private readonly host: ElementRef<HTMLElement> = inject(ElementRef);
  private readonly injector = inject(Injector);

  searchQuery = '';
  /** Menu déroulant ouvert (bouton « disclosure » : aria-expanded + liens tabulables). */
  readonly openMenu = signal<'account' | 'region' | null>(null);
  isScrolled = false;

  readonly navLinks = [
    { path: '/', label: 'Accueil', exact: true },
    { path: '/products', label: 'Produits' },
    { path: '/vendors', label: 'Vendeurs' },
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

  readonly regions = toSignal(
    this.regionService.getRegions().pipe(
      map(regions => regions.filter(region => region.isActive)),
      catchError(() => of([] as Region[]))
    ),
    { initialValue: [] as Region[] }
  );
  private readonly selectedRegionId = signal<number | null>(null);
  readonly selectedRegionName = computed(() => {
    const id = this.selectedRegionId();
    return (id && this.regions().find(region => region.id === id)?.name) || 'Burkina Faso';
  });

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
      .subscribe(() => {
        this.openMenu.set(null);
        // Région active = celle filtrée dans l'URL du catalogue.
        const regionId = Number(this.router.parseUrl(this.router.url).queryParamMap.get('regionId'));
        this.selectedRegionId.set(Number.isInteger(regionId) && regionId > 0 ? regionId : null);
      });
  }

  toggleMenu(menu: 'account' | 'region'): void {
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

  /** Formulaire natif (sans FormsModule : 11 Ko de moins au premier chargement). */
  onSearch(event: Event): void {
    event.preventDefault();
    const q = this.searchQuery.trim();
    if (q) {
      this.router.navigate(['/products'], { queryParams: { q } });
    }
  }

  selectRegion(region: Region | null): void {
    this.selectedRegionId.set(region?.id ?? null);
    this.router.navigate(['/products'], { queryParams: region ? { regionId: region.id } : {} });
  }

  logout(): void {
    this.authService.logout();
  }
}
