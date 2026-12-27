import { Component } from '@angular/core';
import { NgFor } from '@angular/common';
import { RouterOutlet, RouterLink } from '@angular/router';
import { MatIconModule } from '@angular/material/icon';

@Component({
  selector: 'app-auth-layout',
  standalone: true,
  imports: [
    NgFor,
    RouterOutlet,
    RouterLink,
    MatIconModule
  ],
  template: `
    <header class="top">
      <div class="container top-inner">
        <a routerLink="/" class="brand" aria-label="LocalMarket, retour à l'accueil">
          <span class="brand-mark" aria-hidden="true"><mat-icon>storefront</mat-icon></span>
          <span>LocalMarket</span>
        </a>
        <a routerLink="/" class="back-link">
          <mat-icon aria-hidden="true">arrow_back</mat-icon> Accueil
        </a>
      </div>
    </header>

    <div class="container auth">
      <!-- Photo et engagements (ordinateur) -->
      <aside class="brand-panel" aria-label="À propos de LocalMarket">
        <p class="pitch-title">Du champ et de l'atelier <span>jusqu'à votre porte.</span></p>
        <p class="pitch-text">Suivez vos commandes, retrouvez vos favoris et gérez votre boutique.</p>
        <ul class="features">
          <li *ngFor="let f of features"><mat-icon aria-hidden="true">{{ f.icon }}</mat-icon>{{ f.text }}</li>
        </ul>
      </aside>

      <!-- Formulaire -->
      <main class="form-panel" id="contenu">
        <div class="form-wrap animate-in">
          <router-outlet></router-outlet>
        </div>
        <p class="legal">© LocalMarket · Paiement mobile money ou à la livraison</p>
      </main>
    </div>
  `,
  styles: [`
    :host { display: flex; flex-direction: column; min-height: 100dvh; background: var(--bg); }

    .top { background: var(--surface); border-bottom: 1px solid var(--border); }
    .top-inner { display: flex; align-items: center; justify-content: space-between; min-height: var(--header-height); }
    .brand {
      display: inline-flex;
      align-items: center;
      gap: var(--space-2);
      min-height: var(--tap-target);
      font-family: var(--font-heading);
      font-weight: 700;
      font-size: var(--text-lg);
      letter-spacing: -0.02em;
      color: var(--text);
    }
    .brand:hover { color: var(--text); }
    .brand-mark {
      display: inline-grid;
      place-items: center;
      width: 40px;
      height: 40px;
      border-radius: var(--radius-full);
      background: var(--primary);
      color: var(--on-primary);
    }
    .brand-mark .mat-icon { font-size: 22px; width: 22px; height: 22px; }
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

    .auth {
      display: grid;
      flex: 1;
      /* Colonne bornée à l'écran : sans minmax(0, …), le contenu le plus large du formulaire
         élargissait la colonne (366 px sur un écran de 360 px). */
      grid-template-columns: minmax(0, 1fr);
      padding-block: var(--space-6) var(--space-8);
    }
    .brand-panel { display: none; }

    .form-panel { display: flex; flex-direction: column; align-items: center; gap: var(--space-6); outline: none; }
    .form-wrap {
      width: 100%;
      max-width: 520px;
      padding: var(--space-6) var(--space-5);
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: var(--radius-xl);
      box-shadow: var(--shadow-md);
    }
    .legal { margin: 0; text-align: center; font-size: var(--text-xs); color: var(--text-muted); }

    @media (min-width: 640px) {
      .form-wrap { padding: var(--space-8); }
    }

    @media (min-width: 1024px) {
      .auth { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: var(--space-12); align-items: center; padding-block: var(--space-10); }
      .brand-panel {
        position: sticky;
        top: var(--space-10);
        align-self: start;
        display: flex;
        flex-direction: column;
        justify-content: flex-end;
        min-height: min(620px, calc(100dvh - 160px));
        padding: var(--space-8);
        border-radius: var(--radius-xl);
        color: var(--text-inverse);
        /* Voile sombre : garde le texte lisible sur la photo. Image chargée seulement sur ordinateur. */
        background:
          linear-gradient(180deg, transparent 25%, rgb(10 40 22 / 0.88) 62%, rgb(10 40 22 / 0.96)),
          url('/images/home/connexion.webp') center top / cover,
          var(--primary-strong);
      }
      .pitch-title {
        margin: 0 0 var(--space-3);
        font-family: var(--font-heading);
        font-weight: 700;
        font-size: var(--text-3xl);
        line-height: 1.15;
      }
      .pitch-title span { display: block; color: var(--on-dark-accent); }
      .pitch-text { margin: 0 0 var(--space-5); }
      .features { display: grid; gap: var(--space-2); list-style: none; margin: 0; padding: var(--space-4) 0 0; border-top: 1px solid rgb(255 255 255 / 0.25); font-size: var(--text-sm); }
      .features li { display: flex; align-items: center; gap: var(--space-2); }
      .features .mat-icon { font-size: 20px; width: 20px; height: 20px; color: var(--on-dark-accent); }
    }
  `]
})
export class AuthLayoutComponent {
  readonly features = [
    { icon: 'verified', text: 'Producteurs et artisans vérifiés' },
    { icon: 'smartphone', text: 'Paiement mobile money ou en espèces à la livraison' },
    { icon: 'local_shipping', text: 'Livraison suivie dans tout le pays' }
  ];
}
