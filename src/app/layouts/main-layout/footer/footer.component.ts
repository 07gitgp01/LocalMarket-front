import { Component, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import { MatIconModule } from '@angular/material/icon';
import { MatButtonModule } from '@angular/material/button';
import { catchError, map, of } from 'rxjs';

import { environment } from '@environments/environment';
import { ProductService } from '@core/services/product.service';
import { Category } from '@shared/models/category.model';

@Component({
  selector: 'app-footer',
  standalone: true,
  imports: [
    CommonModule,
    RouterLink,
    MatIconModule,
    MatButtonModule
  ],
  template: `
    <footer class="modern-footer">
      <!-- Contact Section -->
      <div class="newsletter-section">
        <div class="newsletter-container">
          <div class="newsletter-content">
            <mat-icon class="newsletter-icon" aria-hidden="true">mail_outline</mat-icon>
            <div class="newsletter-text">
              <h3>Une question ?</h3>
              <p>Notre équipe vous répond par e-mail ou sur WhatsApp</p>
            </div>
          </div>
          <div class="newsletter-form">
            <a mat-flat-button class="newsletter-btn" [href]="'mailto:' + contactEmail">
              <mat-icon>send</mat-icon>
              <span>Nous écrire</span>
            </a>
            <a *ngIf="whatsappUrl" mat-flat-button class="newsletter-btn"
               [href]="whatsappUrl" target="_blank" rel="noopener">
              <mat-icon>chat</mat-icon>
              <span>WhatsApp</span>
            </a>
          </div>
        </div>
      </div>

      <!-- Main Footer -->
      <div class="footer-main">
        <div class="footer-container">
          <!-- About Column -->
          <div class="footer-column">
            <div class="footer-logo">
              <mat-icon aria-hidden="true">storefront</mat-icon>
              <span>LocalMarket.bf</span>
            </div>
            <p class="footer-description">
              La marketplace 100% burkinabè qui connecte les producteurs locaux aux consommateurs.
            </p>
            <div class="social-links">
              <a *ngIf="social.facebook" [href]="social.facebook" target="_blank" rel="noopener"
                 class="social-link" aria-label="LocalMarket sur Facebook">
                <mat-icon>facebook</mat-icon>
              </a>
              <a *ngIf="social.instagram" [href]="social.instagram" target="_blank" rel="noopener"
                 class="social-link" aria-label="LocalMarket sur Instagram">
                <mat-icon>photo_camera</mat-icon>
              </a>
              <a *ngIf="whatsappUrl" [href]="whatsappUrl" target="_blank" rel="noopener"
                 class="social-link" aria-label="Contacter LocalMarket sur WhatsApp">
                <mat-icon>chat</mat-icon>
              </a>
            </div>
          </div>

          <!-- Quick Links -->
          <div class="footer-column">
            <h4 class="footer-title">Liens rapides</h4>
            <ul class="footer-links">
              <li><a routerLink="/products">Tous les produits</a></li>
              <li><a routerLink="/vendors">Nos vendeurs</a></li>
              <li><a routerLink="/regions">Par région</a></li>
              <li><a routerLink="/cart">Mon panier</a></li>
            </ul>
          </div>

          <!-- Categories (API) -->
          <div class="footer-column" *ngIf="categories().length">
            <h4 class="footer-title">Catégories</h4>
            <ul class="footer-links">
              <li *ngFor="let category of categories()">
                <a routerLink="/products" [queryParams]="{ category: category.slug }">{{ category.name }}</a>
              </li>
            </ul>
          </div>

          <!-- Account -->
          <div class="footer-column">
            <h4 class="footer-title">Mon compte</h4>
            <ul class="footer-links">
              <li><a routerLink="/orders">Suivre mes commandes</a></li>
              <li><a routerLink="/profile">Mon profil</a></li>
              <li><a routerLink="/auth/register" [queryParams]="{ role: 'vendor' }">Devenir vendeur</a></li>
              <li><a routerLink="/vendor-dashboard">Espace vendeur</a></li>
            </ul>
          </div>

          <!-- Contact Info -->
          <div class="footer-column">
            <h4 class="footer-title">Contact</h4>
            <ul class="contact-info">
              <li>
                <mat-icon aria-hidden="true">place</mat-icon>
                <span>Ouagadougou, Burkina Faso</span>
              </li>
              <li *ngIf="social.whatsapp">
                <mat-icon aria-hidden="true">phone</mat-icon>
                <a [href]="'tel:' + social.whatsapp">{{ social.whatsapp }}</a>
              </li>
              <li>
                <mat-icon aria-hidden="true">email</mat-icon>
                <a [href]="'mailto:' + contactEmail">{{ contactEmail }}</a>
              </li>
            </ul>
          </div>
        </div>
      </div>

      <!-- Bottom Bar -->
      <div class="footer-bottom">
        <div class="footer-container">
          <div class="footer-bottom-content">
            <p class="copyright">
              © {{ currentYear }} LocalMarket.bf - Tous droits réservés
            </p>
            <div class="payment-methods">
              <span class="payment-label">Orange Money · Moov Money · Wave · Paiement à la livraison</span>
              <div class="payment-icons" aria-hidden="true">
                <mat-icon>phone_android</mat-icon>
                <mat-icon>payments</mat-icon>
              </div>
            </div>
          </div>
        </div>
      </div>
    </footer>
  `,
  styles: [`
    .modern-footer {
      background: linear-gradient(to bottom, #1f2937, #111827);
      color: #e5e7eb;
    }

    /* Newsletter Section */
    .newsletter-section {
      background: linear-gradient(135deg, #10b981 0%, #059669 100%);
      padding: 3rem 1.5rem;
    }

    .newsletter-container {
      max-width: 1400px;
      margin: 0 auto;
      display: flex;
      flex-direction: column;
      gap: 2rem;
      align-items: center;
      text-align: center;
    }

    @media (min-width: 768px) {
      .newsletter-container {
        flex-direction: row;
        justify-content: space-between;
        text-align: left;
      }
    }

    .newsletter-content {
      display: flex;
      align-items: center;
      gap: 1.5rem;
      color: white;
    }

    .newsletter-icon {
      font-size: 48px;
      width: 48px;
      height: 48px;
      opacity: 0.9;
    }

    .newsletter-text h3 {
      font-size: 1.5rem;
      font-weight: 700;
      margin: 0 0 0.25rem 0;
    }

    .newsletter-text p {
      margin: 0;
      opacity: 0.9;
      font-size: 0.95rem;
    }

    .newsletter-form {
      display: flex;
      gap: 0.75rem;
      width: 100%;
      max-width: 400px;
    }

    .newsletter-input {
      flex: 1;
      padding: 0.75rem 1.25rem;
      border-radius: 50px;
      border: 2px solid rgba(255, 255, 255, 0.3);
      background: rgba(255, 255, 255, 0.15);
      color: white;
      font-size: 0.95rem;
      outline: none;
      transition: all 0.3s ease;
    }

    .newsletter-input::placeholder {
      color: rgba(255, 255, 255, 0.7);
    }

    .newsletter-input:focus {
      background: rgba(255, 255, 255, 0.25);
      border-color: rgba(255, 255, 255, 0.5);
    }

    .newsletter-btn {
      border-radius: 50px !important;
      padding: 0 1.5rem !important;
      background: white !important;
      color: #10b981 !important;
      font-weight: 600 !important;
    }

    /* Main Footer */
    .footer-main {
      padding: 4rem 1.5rem 2rem;
    }

    .footer-container {
      max-width: 1400px;
      margin: 0 auto;
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
      gap: 3rem;
    }

    @media (min-width: 1024px) {
      .footer-container {
        grid-template-columns: 2fr 1fr 1fr 1fr 1.5fr;
      }
    }

    .footer-column {
      display: flex;
      flex-direction: column;
      gap: 1.25rem;
    }

    .footer-logo {
      display: flex;
      align-items: center;
      gap: 0.75rem;
      font-size: 1.5rem;
      font-weight: 700;
      color: white;
      margin-bottom: 0.5rem;
    }

    .footer-logo mat-icon {
      font-size: 32px;
      width: 32px;
      height: 32px;
      color: #10b981;
    }

    .footer-description {
      color: #9ca3af;
      line-height: 1.6;
      font-size: 0.9rem;
    }

    .social-links {
      display: flex;
      gap: 0.75rem;
      margin-top: 0.5rem;
    }

    .social-link {
      width: 40px;
      height: 40px;
      border-radius: 50%;
      background: rgba(255, 255, 255, 0.1);
      display: flex;
      align-items: center;
      justify-content: center;
      color: #9ca3af;
      transition: all 0.3s ease;
    }

    .social-link:hover {
      background: #10b981;
      color: white;
      transform: translateY(-3px);
    }

    .footer-title {
      color: white;
      font-size: 1.1rem;
      font-weight: 600;
      margin: 0 0 0.5rem 0;
    }

    .footer-links {
      list-style: none;
      padding: 0;
      margin: 0;
      display: flex;
      flex-direction: column;
      gap: 0.75rem;
    }

    .footer-links a {
      color: #9ca3af;
      text-decoration: none;
      font-size: 0.9rem;
      transition: all 0.3s ease;
      display: inline-block;
    }

    .footer-links a:hover {
      color: #10b981;
      transform: translateX(4px);
    }

    .contact-info {
      list-style: none;
      padding: 0;
      margin: 0;
      display: flex;
      flex-direction: column;
      gap: 1rem;
    }

    .contact-info li {
      display: flex;
      align-items: flex-start;
      gap: 0.75rem;
      color: #9ca3af;
      font-size: 0.9rem;
    }

    .contact-info mat-icon {
      color: #10b981;
      font-size: 20px;
      width: 20px;
      height: 20px;
      flex-shrink: 0;
    }

    /* Bottom Bar */
    .footer-bottom {
      border-top: 1px solid rgba(255, 255, 255, 0.1);
      padding: 1.5rem 1.5rem;
    }

    .footer-bottom-content {
      max-width: 1400px;
      margin: 0 auto;
      display: flex;
      flex-direction: column;
      gap: 1rem;
      align-items: center;
      text-align: center;
    }

    @media (min-width: 768px) {
      .footer-bottom-content {
        flex-direction: row;
        justify-content: space-between;
        text-align: left;
      }
    }

    .copyright {
      color: #9ca3af;
      font-size: 0.85rem;
      margin: 0;
    }

    .footer-bottom-links {
      display: flex;
      gap: 0.75rem;
      align-items: center;
      flex-wrap: wrap;
      justify-content: center;
    }

    .footer-bottom-links a {
      color: #9ca3af;
      text-decoration: none;
      font-size: 0.85rem;
      transition: color 0.3s ease;
    }

    .footer-bottom-links a:hover {
      color: #10b981;
    }

    .separator {
      color: #4b5563;
    }

    .payment-methods {
      display: flex;
      align-items: center;
      gap: 0.75rem;
    }

    .payment-label {
      color: #9ca3af;
      font-size: 0.85rem;
    }

    .payment-icons {
      display: flex;
      gap: 0.5rem;
    }

    .payment-icons mat-icon {
      color: #9ca3af;
      font-size: 20px;
      width: 20px;
      height: 20px;
    }

    .contact-info a {
      color: inherit;
      text-decoration: none;
    }

    .contact-info a:hover,
    .contact-info a:focus-visible {
      color: var(--primary-border);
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

  /** Cinq premières catégories actives (liens vers le catalogue filtré). */
  readonly categories = toSignal(
    this.productService.getCategories().pipe(
      map(categories => categories.filter(c => c.isActive).slice(0, 5)),
      catchError(() => of([] as Category[]))
    ),
    { initialValue: [] as Category[] }
  );
}
