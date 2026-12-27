import { Component, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import { MatIconModule } from '@angular/material/icon';
import { catchError, map, of } from 'rxjs';

import { environment } from '@environments/environment';
import { ProductService } from '@core/services/product.service';
import { PAYMENT_SHORT_LABELS, PaymentService } from '@core/services/payment.service';
import { Category } from '@shared/models/category.model';

function upperFirst(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

@Component({
  selector: 'app-footer',
  standalone: true,
  imports: [
    CommonModule,
    RouterLink,
    MatIconModule
  ],
  template: `
    <footer>
      <div class="container">
        <section class="help" aria-labelledby="footer-help-title">
          <div class="help-text">
            <span class="help-icon" aria-hidden="true"><mat-icon>support_agent</mat-icon></span>
            <div>
              <h2 id="footer-help-title">Besoin d'aide&nbsp;?</h2>
              <p>Notre équipe vous accompagne pour commander ou ouvrir votre boutique.</p>
            </div>
          </div>
          <div class="help-actions">
            <a class="btn btn-on-dark" [href]="'mailto:' + contactEmail">
              <mat-icon aria-hidden="true">mail_outline</mat-icon> Nous écrire
            </a>
            <a *ngIf="whatsappUrl" class="btn btn-accent" [href]="whatsappUrl" target="_blank" rel="noopener">
              <mat-icon aria-hidden="true">chat</mat-icon> WhatsApp
              <span class="sr-only">(nouvelle fenêtre)</span>
            </a>
          </div>
        </section>
      </div>

      <div class="footer">
        <div class="container">
        <div class="footer-grid">
          <div class="about">
            <a routerLink="/" class="brand" aria-label="LocalMarket, accueil">
              <span class="brand-mark" aria-hidden="true"><mat-icon>storefront</mat-icon></span>
              <span>LocalMarket</span>
            </a>
            <p>La marketplace 100&nbsp;% burkinabè qui relie producteurs, coopératives et artisans aux consommateurs.</p>
            <ul class="social" aria-label="Réseaux sociaux">
              <li *ngIf="social.facebook">
                <a [href]="social.facebook" target="_blank" rel="noopener" aria-label="LocalMarket sur Facebook (nouvelle fenêtre)">
                  <mat-icon aria-hidden="true">facebook</mat-icon>
                </a>
              </li>
              <li *ngIf="social.instagram">
                <a [href]="social.instagram" target="_blank" rel="noopener" aria-label="LocalMarket sur Instagram (nouvelle fenêtre)">
                  <mat-icon aria-hidden="true">photo_camera</mat-icon>
                </a>
              </li>
              <li *ngIf="whatsappUrl">
                <a [href]="whatsappUrl" target="_blank" rel="noopener" aria-label="LocalMarket sur WhatsApp (nouvelle fenêtre)">
                  <mat-icon aria-hidden="true">chat</mat-icon>
                </a>
              </li>
            </ul>
          </div>

          <nav class="col" aria-labelledby="footer-discover">
            <h2 id="footer-discover" class="col-title">Découvrir</h2>
            <ul>
              <li><a routerLink="/products">Tous les produits</a></li>
              <li><a routerLink="/vendors">Nos boutiques</a></li>
              <li><a routerLink="/regions">Par région</a></li>
              <li><a routerLink="/cart">Mon panier</a></li>
            </ul>
          </nav>

          <nav class="col" *ngIf="categories().length" aria-labelledby="footer-categories">
            <h2 id="footer-categories" class="col-title">Catégories</h2>
            <ul>
              <li *ngFor="let category of categories()">
                <a routerLink="/products" [queryParams]="{ category: category.slug }">{{ category.name }}</a>
              </li>
            </ul>
          </nav>

          <nav class="col" aria-labelledby="footer-account">
            <h2 id="footer-account" class="col-title">Mon compte</h2>
            <ul>
              <li><a routerLink="/orders">Suivre mes commandes</a></li>
              <li><a routerLink="/profile">Mon profil</a></li>
              <li><a routerLink="/auth/register" [queryParams]="{ role: 'vendor' }">Devenir vendeur</a></li>
              <li><a routerLink="/vendor-dashboard">Espace vendeur</a></li>
            </ul>
          </nav>

          <div class="col">
            <h2 class="col-title">Contact</h2>
            <ul class="contact">
              <li><mat-icon aria-hidden="true">place</mat-icon><span>Ouagadougou, Burkina Faso</span></li>
              <li *ngIf="social.whatsapp">
                <mat-icon aria-hidden="true">phone</mat-icon><a [href]="'tel:' + social.whatsapp">{{ social.whatsapp }}</a>
              </li>
              <li><mat-icon aria-hidden="true">mail_outline</mat-icon><a [href]="'mailto:' + contactEmail">{{ contactEmail }}</a></li>
            </ul>
          </div>
        </div>

        <div class="bottom">
          <p class="copyright">© {{ currentYear }} LocalMarket — Tous droits réservés</p>
          <div class="payments">
            <span class="payments-label" id="footer-payments">Paiement&nbsp;:</span>
            <ul aria-labelledby="footer-payments">
              <li *ngFor="let method of paymentMethods()" class="badge badge-primary">{{ method }}</li>
            </ul>
          </div>
        </div>
        </div>
      </div>
    </footer>
  `,
  styles: [`
    :host { margin-top: auto; }
    .footer {
      padding-top: var(--space-10);
      background: var(--primary-strong);
      color: rgb(255 255 255 / 0.85);
      font-size: var(--text-sm);
    }
    .footer :focus-visible { outline-color: var(--on-dark-accent); }

    /* Bandeau d'aide */
    .help {
      display: flex;
      flex-direction: column;
      gap: var(--space-4);
      margin-block: var(--space-8);
      padding: var(--space-5);
      border-radius: var(--radius-lg);
      background: var(--primary-strong);
      color: var(--text-inverse);
    }
    .help-text { display: flex; align-items: center; gap: var(--space-4); }
    .help-icon {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 48px;
      height: 48px;
      flex-shrink: 0;
      border-radius: var(--radius-full);
      background: var(--primary);
    }
    .help h2 { font-size: var(--text-2xl); margin: 0 0 var(--space-1); color: inherit; }
    .help p { margin: 0; font-size: var(--text-sm); }
    .help-actions { display: flex; flex-wrap: wrap; gap: var(--space-2); }
    .help-actions .btn { flex: 1 1 140px; }
    .btn-on-dark { background: transparent; color: var(--text-inverse); border-color: var(--text-inverse); }
    .btn-on-dark:hover { background: rgb(255 255 255 / 0.12); color: var(--text-inverse); }

    /* Grille */
    .footer-grid {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: var(--space-8) var(--space-6);
      padding-bottom: var(--space-8);
    }
    .about { grid-column: 1 / -1; }
    .about p { max-width: 38ch; margin: var(--space-3) 0 var(--space-4); }

    .brand {
      display: inline-flex;
      align-items: center;
      gap: var(--space-2);
      min-height: var(--tap-target);
      font-family: var(--font-heading);
      font-weight: 700;
      font-size: var(--text-lg);
      color: var(--text-inverse);
    }
    .brand:hover { color: var(--text-inverse); }
    .brand-mark {
      display: inline-grid;
      place-items: center;
      width: 36px;
      height: 36px;
      border-radius: var(--radius-full);
      background: var(--primary);
      color: var(--on-primary);
    }
    .brand-mark .mat-icon { font-size: 20px; width: 20px; height: 20px; }

    ul { list-style: none; margin: 0; padding: 0; }

    .social { display: flex; gap: var(--space-2); }
    .social a {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: var(--tap-target);
      height: var(--tap-target);
      border: 1px solid rgb(255 255 255 / 0.3);
      border-radius: var(--radius-full);
      color: inherit;
      transition: color var(--dur) var(--ease), border-color var(--dur) var(--ease), background-color var(--dur) var(--ease);
    }
    .social a:hover { color: var(--text-inverse); background: rgb(255 255 255 / 0.12); }

    .col-title {
      font-family: var(--font-body);
      font-size: var(--text-xs);
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.08em;
      color: var(--text-inverse);
      margin: 0 0 var(--space-2);
    }
    .col ul a {
      display: inline-flex;
      align-items: center;
      min-height: 36px;
      color: inherit;
    }
    .col ul a:hover { color: var(--text-inverse); text-decoration: underline; text-underline-offset: 3px; }

    .contact li { display: flex; align-items: center; gap: var(--space-2); min-height: 36px; overflow-wrap: anywhere; }
    .contact .mat-icon { font-size: 18px; width: 18px; height: 18px; color: var(--on-dark-accent); flex-shrink: 0; }

    /* Bas de page */
    .bottom {
      display: flex;
      flex-direction: column;
      gap: var(--space-3);
      padding-block: var(--space-5);
      border-top: 1px solid rgb(255 255 255 / 0.2);
    }
    .copyright { margin: 0; color: inherit; }
    .payments { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-2); }
    .payments-label { color: inherit; }
    .payments ul { display: flex; flex-wrap: wrap; gap: var(--space-2); }

    @media (min-width: 640px) {
      .help { flex-direction: row; align-items: center; justify-content: space-between; padding: var(--space-6); }
      .help-actions { flex-shrink: 0; }
      .help-actions .btn { flex: 0 0 auto; }
    }

    @media (min-width: 768px) {
      .footer-grid { grid-template-columns: repeat(3, minmax(0, 1fr)); }
      .bottom { flex-direction: row; align-items: center; justify-content: space-between; }
    }

    @media (min-width: 1024px) {
      .footer-grid { grid-template-columns: 1.5fr repeat(4, minmax(0, 1fr)); }
      .about { grid-column: auto; }
    }
  `]
})
export class FooterComponent {
  private readonly productService = inject(ProductService);

  readonly social = environment.social;
  readonly contactEmail = 'contact@localmarket.bf';
  readonly whatsappUrl = environment.social.whatsapp
    ? `https://wa.me/${environment.social.whatsapp.replace(/\D/g, '')}`
    : '';
  readonly currentYear = new Date().getFullYear();
  /** Moyens réellement acceptés (pilote : Wave et espèces à la livraison). */
  readonly paymentMethods = toSignal(
    inject(PaymentService).getAcceptedCodes().pipe(map(codes => codes.map(code => upperFirst(PAYMENT_SHORT_LABELS[code])))),
    { initialValue: [] as string[] }
  );

  /** Cinq premières catégories actives (liens vers le catalogue filtré). */
  readonly categories = toSignal(
    this.productService.getCategories().pipe(
      map(categories => categories.filter(c => c.isActive).slice(0, 5)),
      catchError(() => of([] as Category[]))
    ),
    { initialValue: [] as Category[] }
  );
}
