import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { MatIconModule } from '@angular/material/icon';

@Component({
    selector: 'app-not-found',
    standalone: true,
    imports: [RouterLink, MatIconModule],
    template: `
    <main class="nf" id="contenu">
      <a routerLink="/" class="brand" aria-label="LocalMarket, accueil">
        <svg class="brand-mark" viewBox="0 0 512 512" aria-hidden="true" focusable="false">
          <rect class="mark-bg" width="512" height="512" rx="112"/>
          <path class="mark-bag" d="M120 214h272l-22 170a32 32 0 0 1-32 28H174a32 32 0 0 1-32-28z"/>
          <path class="mark-handle" d="M184 214v-28a72 72 0 0 1 144 0v28"/>
          <path class="mark-star" d="m256 262 13 27 30 4-22 21 5 30-26-14-26 14 5-30-22-21 30-4z"/>
        </svg>
        <span>LocalMarket</span>
      </a>

      <div class="nf-body animate-in">
        <div class="nf-illustration" aria-hidden="true">
          <mat-icon>wrong_location</mat-icon>
          <span class="nf-code">404</span>
        </div>
        <h1>Cette page s'est égarée au marché</h1>
        <p>L'adresse est peut-être erronée, ou la page a été déplacée ou supprimée.</p>
        <div class="nf-actions">
          <a routerLink="/" class="btn btn-primary btn-lg">
            <mat-icon aria-hidden="true">home</mat-icon> Retour à l'accueil
          </a>
          <a routerLink="/products" class="btn btn-outline btn-lg">
            <mat-icon aria-hidden="true">storefront</mat-icon> Parcourir le catalogue
          </a>
        </div>
      </div>
    </main>
  `,
    styles: [`
    .nf {
      display: flex;
      flex-direction: column;
      align-items: center;
      min-height: 100dvh;
      padding: var(--space-4) var(--gutter) var(--space-12);
      background: var(--bg);
      outline: none;
    }
    .brand {
      display: inline-flex;
      align-items: center;
      gap: var(--space-2);
      min-height: var(--tap-target);
      align-self: flex-start;
      font-family: var(--font-heading);
      font-weight: 700;
      font-size: var(--text-lg);
      color: var(--text);
    }
    .brand:hover { color: var(--text); }
    .brand-mark { width: 36px; height: 36px; }
    .mark-bg { fill: var(--primary); }
    .mark-bag { fill: var(--on-primary); }
    .mark-handle { fill: none; stroke: var(--on-primary); stroke-width: 28; stroke-linecap: round; }
    .mark-star { fill: var(--gold); }

    .nf-body {
      margin-block: auto;
      max-width: 520px;
      text-align: center;
    }
    .nf-illustration {
      position: relative;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 128px;
      height: 128px;
      margin-bottom: var(--space-6);
      border-radius: var(--radius-full);
      background: var(--primary-tint);
      border: 1px solid var(--primary-border);
      color: var(--primary);
    }
    .nf-illustration .mat-icon { font-size: 56px; width: 56px; height: 56px; }
    .nf-code {
      position: absolute;
      right: -14px;
      bottom: 6px;
      padding: 2px 10px;
      border-radius: var(--radius-full);
      background: var(--accent);
      color: var(--on-accent);
      font-family: var(--font-heading);
      font-weight: 700;
      font-size: var(--text-sm);
      box-shadow: var(--shadow-sm);
    }
    h1 { font-size: var(--text-3xl); }
    p { color: var(--text-secondary); margin-bottom: var(--space-8); }
    .nf-actions { display: flex; flex-wrap: wrap; justify-content: center; gap: var(--space-3); }
    .nf-actions .btn { flex: 1 1 220px; }

    @media (min-width: 640px) {
      .nf { padding-top: var(--space-6); }
      .nf-actions .btn { flex: 0 0 auto; }
    }
  `]
})
export class NotFoundComponent { }
