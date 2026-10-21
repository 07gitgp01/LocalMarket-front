import { Component } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterOutlet, RouterLink } from '@angular/router';
import { MatIconModule } from '@angular/material/icon';

@Component({
  selector: 'app-auth-layout',
  standalone: true,
  imports: [
    CommonModule,
    RouterOutlet,
    RouterLink,
    MatIconModule
  ],
  template: `
    <div class="auth">
      <!-- Panneau de marque (desktop) -->
      <aside class="brand-panel" aria-label="À propos de LocalMarket">
        <a routerLink="/" class="brand brand-light" aria-label="LocalMarket, retour à l'accueil">
          <ng-container *ngTemplateOutlet="mark"></ng-container>
          <span>LocalMarket</span>
        </a>

        <div class="pitch">
          <p class="pitch-title">Le meilleur du Burkina, direct du producteur.</p>
          <p class="pitch-text">Céréales, karité, Faso Dan Fani, miel : achetez auprès de producteurs et d'artisans vérifiés.</p>
        </div>

        <ul class="features">
          <li *ngFor="let f of features">
            <span class="feature-icon" aria-hidden="true"><mat-icon>{{ f.icon }}</mat-icon></span>
            <span>{{ f.text }}</span>
          </li>
        </ul>
      </aside>

      <!-- Formulaire -->
      <main class="form-panel" id="contenu">
        <div class="mobile-bar">
          <a routerLink="/" class="brand" aria-label="LocalMarket, retour à l'accueil">
            <ng-container *ngTemplateOutlet="mark"></ng-container>
            <span>LocalMarket</span>
          </a>
          <a routerLink="/" class="back-link">
            <mat-icon aria-hidden="true">arrow_back</mat-icon> Accueil
          </a>
        </div>

        <div class="form-wrap animate-in">
          <router-outlet></router-outlet>
        </div>

        <p class="legal">© LocalMarket · Paiement Orange Money, Moov Money, Wave ou à la livraison</p>
      </main>
    </div>

    <ng-template #mark>
      <svg class="brand-mark" viewBox="0 0 512 512" aria-hidden="true" focusable="false">
        <rect class="mark-bg" width="512" height="512" rx="112"/>
        <path class="mark-bag" d="M120 214h272l-22 170a32 32 0 0 1-32 28H174a32 32 0 0 1-32-28z"/>
        <path class="mark-handle" d="M184 214v-28a72 72 0 0 1 144 0v28"/>
        <path class="mark-star" d="m256 262 13 27 30 4-22 21 5 30-26-14-26 14 5-30-22-21 30-4z"/>
      </svg>
    </ng-template>
  `,
  styles: [`
    .auth {
      display: grid;
      min-height: 100dvh;
      background: var(--bg);
    }

    /* --- Logo --- */
    .brand {
      display: inline-flex;
      align-items: center;
      gap: var(--space-2);
      min-height: var(--tap-target);
      font-family: var(--font-heading);
      font-weight: 700;
      font-size: var(--text-lg);
      color: var(--text);
    }
    .brand:hover { color: var(--text); }
    .brand-mark { width: 36px; height: 36px; flex-shrink: 0; }
    .mark-bg { fill: var(--primary); }
    .mark-bag { fill: var(--on-primary); }
    .mark-handle { fill: none; stroke: var(--on-primary); stroke-width: 28; stroke-linecap: round; }
    .mark-star { fill: var(--gold); }

    .brand-light,
    .brand-light:hover { color: var(--text-inverse); font-size: var(--text-xl); }
    .brand-light .mark-bg { fill: var(--surface); }
    .brand-light .mark-bag { fill: var(--primary); }
    .brand-light .mark-handle { stroke: var(--primary); }

    /* --- Panneau de marque --- */
    .brand-panel { display: none; }

    /* --- Formulaire --- */
    .form-panel {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: var(--space-6);
      padding: var(--space-4) var(--gutter) var(--space-8);
      outline: none;
    }
    .mobile-bar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      width: 100%;
      max-width: 480px;
    }
    .back-link {
      display: inline-flex;
      align-items: center;
      gap: var(--space-1);
      min-height: var(--tap-target);
      padding: 0 var(--space-2);
      color: var(--text-secondary);
      font-size: var(--text-sm);
      font-weight: 500;
    }
    .back-link:hover { color: var(--primary); }
    .back-link .mat-icon { font-size: 18px; width: 18px; height: 18px; }

    .form-wrap {
      width: 100%;
      max-width: 480px;
      padding: var(--space-6) var(--space-5);
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: var(--radius-xl);
      box-shadow: var(--shadow-sm);
    }
    .legal {
      margin: auto 0 0;
      max-width: 480px;
      text-align: center;
      font-size: var(--text-xs);
      color: var(--text-muted);
    }

    @media (min-width: 640px) {
      .form-wrap { padding: var(--space-8); }
    }

    @media (min-width: 1024px) {
      .auth { grid-template-columns: minmax(0, 5fr) minmax(0, 6fr); }

      .brand-panel {
        position: sticky;
        top: 0;
        height: 100dvh;
        display: flex;
        flex-direction: column;
        justify-content: space-between;
        gap: var(--space-8);
        padding: var(--space-10) var(--space-12);
        color: var(--text-inverse);
        background:
          linear-gradient(160deg, rgb(0 0 0 / 0.15), rgb(0 0 0 / 0.45)),
          linear-gradient(135deg, var(--primary-strong), var(--primary));
        overflow: hidden;
      }
      .brand-panel::before {
        content: '';
        position: absolute;
        inset: 0;
        background: url('https://images.unsplash.com/photo-1464454709131-ffd692591ee5?w=1200&h=1400&fit=crop') center / cover;
        opacity: 0.22;
        mix-blend-mode: luminosity;
        pointer-events: none;
      }
      .brand-panel > * { position: relative; }

      .pitch-title {
        font-family: var(--font-heading);
        font-weight: 700;
        font-size: var(--text-4xl);
        line-height: 1.1;
        max-width: 14ch;
        margin: 0 0 var(--space-4);
      }
      .pitch-text { font-size: var(--text-lg); max-width: 40ch; margin: 0; }

      .features { list-style: none; margin: 0; padding: 0; display: grid; gap: var(--space-3); }
      .features li {
        display: flex;
        align-items: center;
        gap: var(--space-3);
        padding: var(--space-3) var(--space-4);
        border-radius: var(--radius-md);
        background: rgb(255 255 255 / 0.1);
        border: 1px solid rgb(255 255 255 / 0.18);
        font-weight: 500;
      }
      .feature-icon {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        width: 36px;
        height: 36px;
        flex-shrink: 0;
        border-radius: var(--radius-full);
        background: var(--surface);
        color: var(--primary);
      }
      .feature-icon .mat-icon { font-size: 20px; width: 20px; height: 20px; }

      .form-panel { justify-content: center; padding-block: var(--space-10); background: var(--surface); }
      .mobile-bar { justify-content: flex-end; }
      .mobile-bar .brand { display: none; }
      .form-wrap { border: 0; box-shadow: none; background: transparent; padding: 0; }
      .legal { margin-top: var(--space-4); }
    }
  `]
})
export class AuthLayoutComponent {
  readonly features = [
    { icon: 'verified', text: 'Producteurs et artisans vérifiés' },
    { icon: 'smartphone', text: 'Orange Money, Moov Money, Wave ou à la livraison' },
    { icon: 'local_shipping', text: 'Livraison suivie dans tout le pays' }
  ];
}
