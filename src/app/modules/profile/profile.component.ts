import { Component, inject } from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { MatIconModule } from '@angular/material/icon';

import { AuthService } from '@core/services/auth.service';

@Component({
    selector: 'app-profile',
    standalone: true,
    imports: [RouterLink, RouterLinkActive, RouterOutlet, MatIconModule],
    template: `
    <div class="container page-content acct">
      <aside class="acct-side">
        <div class="acct-user">
          <span class="acct-avatar" aria-hidden="true">
            @if (user()?.avatar) { <img [src]="user()?.avatar" alt=""> }
            @else { {{ user()?.firstName?.charAt(0) }}{{ user()?.lastName?.charAt(0) }} }
          </span>
          <span class="acct-id">
            <strong>{{ user()?.firstName }} {{ user()?.lastName }}</strong>
            <small>{{ user()?.email }}</small>
          </span>
        </div>

        <nav class="acct-nav" aria-label="Mon compte">
          @for (link of links; track link.path) {
            <a [routerLink]="link.path" routerLinkActive="is-active" #rla="routerLinkActive" #tab
               (isActiveChange)="showTab($event, tab)"
               [attr.aria-current]="rla.isActive ? 'page' : null">
              <mat-icon aria-hidden="true">{{ link.icon }}</mat-icon>
              <span>{{ link.label }}</span>
            </a>
          }
          <button type="button" class="acct-logout" (click)="logout()">
            <mat-icon aria-hidden="true">logout</mat-icon>
            <span>Déconnexion</span>
          </button>
        </nav>
      </aside>

      <div class="acct-main">
        <router-outlet></router-outlet>
      </div>
    </div>
  `,
    styles: [`
    .acct { display: grid; gap: var(--space-5); align-items: start; }
    .acct-side { min-width: 0; }
    .acct-user { display: flex; align-items: center; gap: var(--space-3); margin-bottom: var(--space-3); }
    .acct-avatar { display: grid; place-items: center; flex-shrink: 0; width: 48px; height: 48px; border-radius: 50%; overflow: hidden; background: var(--primary-soft); color: var(--primary-strong); font-family: var(--font-heading); font-weight: 700; text-transform: uppercase; }
    .acct-avatar img { width: 100%; height: 100%; object-fit: cover; }
    .acct-id { display: flex; flex-direction: column; min-width: 0; }
    .acct-id strong, .acct-id small { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .acct-id small { color: var(--text-muted); font-size: var(--text-sm); }

    /* Mobile : onglets défilables */
    .acct-nav { display: flex; gap: var(--space-2); overflow-x: auto; margin-inline: calc(var(--gutter) * -1); padding: 2px var(--gutter) var(--space-2); scroll-snap-type: x proximity; scrollbar-width: none; border-bottom: 1px solid var(--border); }
    .acct-nav::-webkit-scrollbar { display: none; }
    .acct-nav a, .acct-nav button { flex-shrink: 0; scroll-snap-align: start; display: inline-flex; align-items: center; gap: var(--space-2); min-height: var(--tap-target); padding: 0 var(--space-4); border: 1px solid var(--border); border-radius: var(--radius-full); background: var(--surface); color: var(--text-secondary); font: inherit; font-size: var(--text-sm); font-weight: 500; white-space: nowrap; cursor: pointer; transition: background-color var(--dur) var(--ease), color var(--dur) var(--ease), border-color var(--dur) var(--ease); }
    .acct-nav mat-icon { font-size: 20px; width: 20px; height: 20px; }
    .acct-nav a:hover { color: var(--primary); border-color: var(--primary-border); }
    .acct-nav a.is-active { background: var(--primary); border-color: var(--primary); color: var(--on-primary); }
    .acct-nav .acct-logout { color: var(--danger); }
    .acct-main { min-width: 0; }

    /* Desktop : colonne latérale */
    @media (min-width: 1024px) {
      .acct { grid-template-columns: 260px minmax(0, 1fr); gap: var(--space-8); }
      .acct-side { position: sticky; top: calc(var(--header-height) + var(--space-4)); background: var(--surface); border: 1px solid var(--border); border-radius: var(--radius-lg); box-shadow: var(--shadow-xs); overflow: hidden; }
      .acct-user { margin: 0; padding: var(--space-5); background: var(--primary-strong); color: var(--on-primary); }
      .acct-user .acct-id small { color: inherit; }
      .acct-nav { flex-direction: column; gap: 2px; margin: 0; padding: var(--space-2); overflow: visible; border: 0; }
      .acct-nav a, .acct-nav button { width: 100%; border: 0; border-radius: var(--radius-md); background: none; }
      .acct-nav a:hover, .acct-nav button:hover { background: var(--surface-muted); color: var(--text); }
      .acct-nav a.is-active { background: var(--primary-tint); color: var(--primary-strong); font-weight: 600; box-shadow: inset 3px 0 0 var(--primary); }
      .acct-nav .acct-logout { margin-top: var(--space-2); border-top: 1px solid var(--border); border-radius: 0; }
      .acct-nav .acct-logout:hover { background: var(--danger-soft); color: var(--danger); }
    }
  `]
})
export class ProfileComponent {
    private readonly authService = inject(AuthService);
    readonly user = this.authService.currentUser;

    readonly links = [
        { path: 'info', label: 'Mon profil', icon: 'person' },
        { path: 'orders', label: 'Commandes', icon: 'receipt_long' },
        { path: 'addresses', label: 'Adresses', icon: 'location_on' },
        { path: 'wishlist', label: 'Favoris', icon: 'favorite' },
        { path: 'reviews', label: 'Mes avis', icon: 'star' },
        { path: 'notifications', label: 'Notifications', icon: 'notifications' }
    ];

    /** Mobile : ramène l'onglet actif dans la partie visible de la barre défilante. */
    showTab(active: boolean, tab: HTMLElement): void {
        const bar = tab.parentElement;
        if (!active || !bar || bar.scrollWidth <= bar.clientWidth) return;
        bar.scrollTo({ left: tab.offsetLeft - bar.offsetLeft - (bar.clientWidth - tab.offsetWidth) / 2 });
    }

    logout(): void {
        this.authService.logout();
    }
}
