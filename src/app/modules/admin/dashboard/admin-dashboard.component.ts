import { Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { catchError, filter, of, startWith, switchMap, tap } from 'rxjs';
import { MatDividerModule } from '@angular/material/divider';
import { VendorService } from '@core/services/vendor.service';
import { MatSidenavModule } from '@angular/material/sidenav';
import { MatListModule } from '@angular/material/list';
import { MatIconModule } from '@angular/material/icon';
import { MatToolbarModule } from '@angular/material/toolbar';
import { MatButtonModule } from '@angular/material/button';
import { MatMenuModule } from '@angular/material/menu';

import { AuthService } from '@core/services/auth.service';

@Component({
    selector: 'app-admin-dashboard',
    standalone: true,
    imports: [
        CommonModule,
        RouterLink,
        RouterLinkActive,
        RouterOutlet,
        MatSidenavModule,
        MatListModule,
        MatIconModule,
        MatToolbarModule,
        MatButtonModule,
        MatMenuModule,
        MatDividerModule
    ],
    template: `
    <div class="dashboard-container">
      <!-- Mobile sidebar overlay -->
      <button type="button" class="sidebar-overlay" *ngIf="sidebarOpen" (click)="sidebarOpen = false" aria-label="Fermer le menu"></button>

      <!-- Compact Sidebar -->
      <aside class="sidebar" [class.mobile-open]="sidebarOpen">
        <div class="sidebar-header">
          <div class="logo">
            <mat-icon class="logo-icon">storefront</mat-icon>
            <span class="logo-text">LocalMarket</span>
          </div>
        </div>

        <nav class="sidebar-nav" aria-label="Navigation administration">
          <div class="nav-section">
            <div class="nav-label">MENU PRINCIPAL</div>
            <a routerLink="analytics" routerLinkActive="active" class="nav-item" (click)="sidebarOpen = false">
              <mat-icon>dashboard</mat-icon>
              <span>Tableau de bord</span>
            </a>
          </div>

          <div class="nav-section">
            <div class="nav-label">GESTION</div>
            @for (item of navItems; track item.route) {
              <a [routerLink]="item.route" routerLinkActive="active" class="nav-item" (click)="sidebarOpen = false">
                <mat-icon>{{ item.icon }}</mat-icon>
                <span>{{ item.label }}</span>
              </a>
            }
          </div>
        </nav>

        <div class="sidebar-footer">
          <button mat-button class="logout-btn" (click)="logout()">
            <mat-icon>logout</mat-icon>
            <span>Déconnexion</span>
          </button>
        </div>
      </aside>

      <!-- Main Content -->
      <main class="main-content">
        <!-- Top Header -->
        <header class="top-header">
          <div class="header-left">
            <button mat-icon-button class="hamburger-btn" (click)="sidebarOpen = !sidebarOpen" aria-label="Ouvrir le menu">
              <mat-icon>menu</mat-icon>
            </button>
            <h1 class="page-title">{{ pageTitle() }}</h1>
          </div>

          <div class="header-right">
            <a mat-icon-button class="header-btn notification-btn" routerLink="vendors" [queryParams]="{ status: 'pending' }"
               [attr.aria-label]="pendingVendors() + ' boutique(s) en attente de validation'">
              <mat-icon>notifications_none</mat-icon>
              @if (pendingVendors() > 0) {
                <span class="badge">{{ pendingVendors() }}</span>
              }
            </a>
            <button mat-button [matMenuTriggerFor]="userMenu" class="user-btn" aria-label="Menu utilisateur">
              <div class="avatar">
                <img [src]="avatarUrl()" [alt]="userName()">
              </div>
            </button>
            <mat-menu #userMenu="matMenu" class="user-menu">
              <button mat-menu-item routerLink="/">
                <mat-icon>home</mat-icon>
                <span>Retour au site</span>
              </button>
              <button mat-menu-item routerLink="/profile">
                <mat-icon>person</mat-icon>
                <span>Profil</span>
              </button>
              <mat-divider></mat-divider>
              <button mat-menu-item (click)="logout()">
                <mat-icon>logout</mat-icon>
                <span>Déconnexion</span>
              </button>
            </mat-menu>
          </div>
        </header>

        <!-- Content Area -->
        <div class="content-area">
          <router-outlet></router-outlet>
        </div>
      </main>
    </div>
  `,
    styles: [`
    :host {
      display: flex;
      flex: 1;
      min-height: 0;
      overflow: hidden;
    }

    .dashboard-container {
      display: flex;
      flex: 1;
      height: 100%;
      background: #f8f9fa;
      min-height: 0;
    }

    /* Sidebar */
    .sidebar {
      width: 240px;
      background: #ffffff;
      border-right: 1px solid #e5e7eb;
      display: flex;
      flex-direction: column;
      box-shadow: 2px 0 8px rgba(0, 0, 0, 0.04);
    }

    .sidebar-header {
      padding: 1.5rem 1.25rem;
      border-bottom: 1px solid #e5e7eb;
    }

    .logo {
      display: flex;
      align-items: center;
      gap: 0.75rem;
    }

    .logo-icon {
      width: 32px;
      height: 32px;
      font-size: 32px;
      color: #4F46E5;
    }

    .logo-text {
      font-size: 1.25rem;
      font-weight: 700;
      color: #1f2937;
      letter-spacing: -0.02em;
    }

    .sidebar-nav {
      flex: 1;
      overflow-y: auto;
      padding: 1rem 0.75rem;
    }

    .nav-section {
      margin-bottom: 1.5rem;
    }

    .nav-label {
      font-size: 0.6875rem;
      font-weight: 700;
      color: #9ca3af;
      letter-spacing: 0.05em;
      padding: 0 0.75rem;
      margin-bottom: 0.5rem;
    }

    .nav-item {
      display: flex;
      align-items: center;
      gap: 0.75rem;
      padding: 0.625rem 0.75rem;
      border-radius: 8px;
      color: #6b7280;
      text-decoration: none;
      font-size: 0.875rem;
      font-weight: 500;
      transition: all 0.2s ease;
      margin-bottom: 0.25rem;
    }

    .nav-item mat-icon {
      width: 20px;
      height: 20px;
      font-size: 20px;
      color: inherit;
    }

    .nav-item:hover {
      background: #f3f4f6;
      color: #4F46E5;
    }

    .nav-item.active {
      background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
      color: white;
      box-shadow: 0 4px 12px rgba(102, 126, 234, 0.4);
    }

    .sidebar-footer {
      padding: 1rem;
      border-top: 1px solid #e5e7eb;
    }

    .logout-btn {
      width: 100%;
      display: flex;
      align-items: center;
      gap: 0.75rem;
      padding: 0.625rem 0.75rem;
      color: #6b7280;
      font-size: 0.875rem;
      font-weight: 500;
    }

    .logout-btn:hover {
      background: #fef2f2;
      color: #dc2626;
    }

    /* Main Content */
    .main-content {
      flex: 1;
      display: flex;
      flex-direction: column;
      overflow: hidden;
    }

    .top-header {
      background: white;
      border-bottom: 1px solid #e5e7eb;
      padding: 1rem 2rem;
      display: flex;
      justify-content: space-between;
      align-items: center;
      min-height: 72px;
    }

    .header-left {
      display: flex;
      flex-direction: column;
      gap: 0.25rem;
    }

    .page-title {
      font-size: 1.5rem;
      font-weight: 700;
      color: #1f2937;
      margin: 0;
    }

    .header-right {
      display: flex;
      align-items: center;
      gap: 0.5rem;
    }

    .header-btn {
      width: 40px;
      height: 40px;
      border-radius: 10px;
      background: #f9fafb;
      color: #6b7280;
      transition: all 0.2s ease;
    }

    .header-btn:hover {
      background: #f3f4f6;
      color: #4F46E5;
    }

    .notification-btn {
      position: relative;
    }

    .notification-btn .badge {
      position: absolute;
      top: 6px;
      right: 6px;
      background: #ef4444;
      color: white;
      font-size: 0.625rem;
      font-weight: 700;
      padding: 0.125rem 0.375rem;
      border-radius: 10px;
      min-width: 18px;
      text-align: center;
    }

    .user-btn {
      padding: 0.25rem;
      border-radius: 12px;
      min-width: auto;
    }

    .avatar {
      width: 40px;
      height: 40px;
      border-radius: 10px;
      overflow: hidden;
      border: 2px solid #e5e7eb;
    }

    .avatar img {
      width: 100%;
      height: 100%;
      object-fit: cover;
    }

    .content-area {
      flex: 1;
      overflow-y: auto;
      padding: 2rem;
      background: #f8f9fa;
    }

    /* Scrollbar */
    .sidebar-nav::-webkit-scrollbar,
    .content-area::-webkit-scrollbar {
      width: 6px;
    }

    .sidebar-nav::-webkit-scrollbar-track,
    .content-area::-webkit-scrollbar-track {
      background: transparent;
    }

    .sidebar-nav::-webkit-scrollbar-thumb,
    .content-area::-webkit-scrollbar-thumb {
      background: #d1d5db;
      border-radius: 3px;
    }

    .sidebar-nav::-webkit-scrollbar-thumb:hover,
    .content-area::-webkit-scrollbar-thumb:hover {
      background: #9ca3af;
    }

    ::ng-deep .user-menu {
      margin-top: 0.5rem;
      border-radius: 12px;
      box-shadow: 0 10px 40px rgba(0, 0, 0, 0.1);
    }

    /* Responsive sidebar */
    .hamburger-btn { display: none; }

    @media (max-width: 768px) {
      .hamburger-btn { display: inline-flex; margin-right: 0.5rem; }

      .sidebar {
        position: fixed;
        top: 0;
        left: -260px;
        height: 100vh;
        z-index: 1000;
        transition: left 0.3s ease;
        box-shadow: 4px 0 20px rgba(0, 0, 0, 0.15);
      }

      .sidebar.mobile-open {
        left: 0;
      }

      .sidebar-overlay {
        position: fixed;
        inset: 0;
        background: rgba(0, 0, 0, 0.45);
        z-index: 999;
        border: none;
        padding: 0;
        cursor: pointer;
      }

      .top-header { padding: 0.75rem 1rem; }
      .content-area { padding: 1rem; }
    }
  `]
})
export class AdminDashboardComponent {
    private readonly authService = inject(AuthService);
    private readonly vendorService = inject(VendorService);
    private readonly router = inject(Router);
    private readonly destroyRef = inject(DestroyRef);

    sidebarOpen = false;

    readonly navItems = [
        { route: 'orders', label: 'Commandes', icon: 'shopping_cart' },
        { route: 'users', label: 'Utilisateurs', icon: 'people' },
        { route: 'vendors', label: 'Vendeurs', icon: 'store' },
        { route: 'products', label: 'Produits', icon: 'inventory_2' },
        { route: 'regions', label: 'Régions', icon: 'map' }
    ];

    private readonly titles: Record<string, string> = {
        analytics: 'Tableau de bord',
        orders: 'Commandes',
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

    readonly avatarUrl = computed(() => {
        const user = this.authService.currentUser();
        return user?.avatar || `https://ui-avatars.com/api/?name=${encodeURIComponent(this.userName())}&background=4F46E5&color=fff`;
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
