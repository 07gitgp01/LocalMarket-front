import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  ViewEncapsulation,
  afterNextRender,
  inject,
  input,
  output,
  signal,
  viewChild
} from '@angular/core';
import { DOCUMENT } from '@angular/common';
import { RouterLink, RouterLinkActive } from '@angular/router';
import { MatIconModule } from '@angular/material/icon';

export interface BoNavItem {
  label: string;
  icon: string;
  link: string;
  exact?: boolean;
  /** Compteur affiché à droite du lien (masqué si 0 / absent) */
  badge?: number;
  /** Libellé accessible du compteur, ex. « 3 commandes en attente » */
  badgeLabel?: string;
}

export interface BoNavSection {
  label: string;
  items: BoNavItem[];
}

/** Largeur sous laquelle la barre latérale devient un tiroir. */
const DRAWER_QUERY = '(max-width: 1023.98px)';

/**
 * Coque commune des back-offices (espace vendeur et administration) :
 * barre latérale foncée (tiroir sur mobile/tablette), fil d'Ariane + actions, zone de contenu.
 *
 * Les feuilles de style sont globales (ViewEncapsulation.None, préfixe `bo-`) : elles fournissent
 * aussi les composants de page partagés (KPI, panneaux, tableaux responsives, graphiques, formulaires).
 */
@Component({
  selector: 'app-bo-shell',
  standalone: true,
  imports: [RouterLink, RouterLinkActive, MatIconModule],
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrls: ['./bo-shell.scss', './bo-ui.scss', './bo-hero.scss', './bo-data.scss', './bo-form.scss'],
  host: {
    class: 'bo',
    '(document:keydown.escape)': 'onEscape()'
  },
  template: `
    <aside id="bo-drawer" class="bo-sidebar" [class.is-open]="open()" [attr.aria-label]="navLabel()">
      <div class="bo-sidebar-inner">
        <div class="bo-brand">
          <span class="bo-brand-mark" aria-hidden="true"><mat-icon>{{ brandIcon() }}</mat-icon></span>
          <span class="bo-brand-text">
            <strong>{{ brandTitle() }}</strong>
            @if (brandSubtitle()) { <small>{{ brandSubtitle() }}</small> }
          </span>
          <button #closeBtn type="button" class="bo-icon-btn bo-close" (click)="close(true)" aria-label="Fermer le menu">
            <mat-icon aria-hidden="true">close</mat-icon>
          </button>
        </div>

        <nav class="bo-nav" [attr.aria-label]="navLabel()">
          @for (section of sections(); track section.label) {
            <p class="bo-nav-label">{{ section.label }}</p>
            <ul class="bo-nav-list">
              @for (item of section.items; track item.link) {
                <li>
                  <a class="bo-nav-link" [routerLink]="item.link" routerLinkActive="is-active"
                     [routerLinkActiveOptions]="{ exact: !!item.exact }" #rla="routerLinkActive"
                     [attr.aria-current]="rla.isActive ? 'page' : null" (click)="close(false)">
                    <span class="bo-nav-icon" aria-hidden="true"><mat-icon>{{ item.icon }}</mat-icon></span>
                    <span class="bo-nav-text">{{ item.label }}</span>
                    @if (item.badge) {
                      <span class="bo-nav-badge" [attr.aria-label]="item.badgeLabel || null">{{ item.badge > 99 ? '99+' : item.badge }}</span>
                    }
                  </a>
                </li>
              }
            </ul>
          }
        </nav>

        <div class="bo-sidebar-foot">
          <a class="bo-nav-link" routerLink="/" (click)="close(false)">
            <span class="bo-nav-icon" aria-hidden="true"><mat-icon>storefront</mat-icon></span>
            <span class="bo-nav-text">Retour au site</span>
          </a>
          <div class="bo-user">
            <span class="bo-avatar" aria-hidden="true">{{ userInitials() }}</span>
            <span class="bo-user-text">
              <strong>{{ userName() }}</strong>
              <small>{{ userRole() }}</small>
            </span>
            <button type="button" class="bo-icon-btn" (click)="logout.emit()" aria-label="Se déconnecter" title="Se déconnecter">
              <mat-icon aria-hidden="true">logout</mat-icon>
            </button>
          </div>
        </div>
      </div>
    </aside>

    @if (open()) {
      <button type="button" class="bo-backdrop" tabindex="-1" aria-label="Fermer le menu" (click)="close(true)"></button>
    }

    <div class="bo-main" [attr.inert]="open() ? '' : null">
      <div class="bo-topbar">
        <button #menuBtn type="button" class="bo-icon-btn bo-menu-btn" (click)="toggle()"
          aria-controls="bo-drawer" [attr.aria-expanded]="open()" aria-label="Ouvrir le menu de navigation">
          <mat-icon aria-hidden="true">menu</mat-icon>
        </button>
        <p class="bo-crumb">
          <span class="bo-crumb-root">{{ brandTitle() }}</span>
          <mat-icon aria-hidden="true">chevron_right</mat-icon>
          <span class="bo-crumb-current">{{ pageTitle() }}</span>
        </p>
        <div class="bo-topbar-actions"><ng-content select="[boActions]"></ng-content></div>
      </div>
      <div class="bo-content">
        <ng-content></ng-content>
      </div>
    </div>
  `
})
export class BoShellComponent {
  readonly brandTitle = input.required<string>();
  readonly brandSubtitle = input<string>('');
  readonly brandIcon = input<string>('storefront');
  readonly navLabel = input<string>('Navigation');
  readonly sections = input<BoNavSection[]>([]);
  readonly pageTitle = input<string>('');
  readonly userName = input<string>('');
  readonly userInitials = input<string>('');
  readonly userRole = input<string>('');
  readonly logout = output<void>();

  readonly open = signal(false);

  private readonly menuBtn = viewChild<ElementRef<HTMLButtonElement>>('menuBtn');
  private readonly closeBtn = viewChild<ElementRef<HTMLButtonElement>>('closeBtn');
  private readonly document = inject(DOCUMENT);
  private readonly injector = inject(Injector);

  constructor() {
    // Retour en mise en page large : le tiroir n'a plus lieu d'être ouvert.
    const media = this.document.defaultView?.matchMedia?.(DRAWER_QUERY);
    if (media) {
      const onChange = (e: MediaQueryListEvent) => { if (!e.matches) this.open.set(false); };
      media.addEventListener('change', onChange);
      inject(DestroyRef).onDestroy(() => media.removeEventListener('change', onChange));
    }
  }

  toggle(): void {
    if (this.open()) {
      this.close(true);
      return;
    }
    this.open.set(true);
    // Le focus passe dans le tiroir une fois celui-ci rendu (visible).
    afterNextRender(() => this.closeBtn()?.nativeElement.focus(), { injector: this.injector });
  }

  close(restoreFocus: boolean): void {
    if (!this.open()) return;
    this.open.set(false);
    if (restoreFocus) afterNextRender(() => this.menuBtn()?.nativeElement.focus(), { injector: this.injector });
  }

  onEscape(): void {
    this.close(true);
  }
}
