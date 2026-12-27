import { Component } from '@angular/core';
import { CommonModule } from '@angular/common';
import { MatIconModule } from '@angular/material/icon';
import { environment } from '@environments/environment';

const SUPPORT_EMAIL = 'support@localmarket.bf';

@Component({
  selector: 'app-vendor-support',
  standalone: true,
  imports: [CommonModule, MatIconModule],
  template: `
    <header class="page-header animate-in">
      <div>
        <span class="eyebrow">Besoin d'un coup de main</span>
        <h1>Aide & support</h1>
        <p class="page-subtitle">Les réponses aux questions courantes, et une équipe joignable si besoin.</p>
      </div>
    </header>

    <div class="bo-grid sp-grid">
      <section class="bo-panel sp-faq" aria-labelledby="sp-faq-title">
        <div class="bo-panel-head">
          <div>
            <h2 id="sp-faq-title">Questions fréquentes</h2>
            <p class="bo-panel-sub">{{ faqs.length }} réponses disponibles</p>
          </div>
        </div>
        <div class="bo-panel-body bo-faq">
          @for (faq of faqs; track faq.question) {
            <details>
              <summary>{{ faq.question }} <mat-icon aria-hidden="true">expand_more</mat-icon></summary>
              <p>{{ faq.answer }}</p>
            </details>
          }
        </div>
      </section>

      <section class="bo-panel" aria-labelledby="sp-contact-title">
        <div class="bo-panel-head">
          <div>
            <h2 id="sp-contact-title">Contacter l'équipe</h2>
            <p class="bo-panel-sub">Précisez votre numéro de commande ou le nom du produit concerné.</p>
          </div>
        </div>
        <div class="bo-panel-body sp-channels">
          <a class="sp-channel card-interactive" [href]="mailtoUrl">
            <span class="bo-kpi-icon" data-tone="accent" aria-hidden="true"><mat-icon>mail_outline</mat-icon></span>
            <span class="bo-cell-text">
              <span class="bo-cell-title">{{ supportEmail }}</span>
              <span class="bo-cell-sub">Écrire au support par e-mail</span>
            </span>
          </a>
          @if (whatsappUrl) {
            <a class="sp-channel card-interactive" [href]="whatsappUrl" target="_blank" rel="noopener">
              <span class="bo-kpi-icon" aria-hidden="true"><mat-icon>chat</mat-icon></span>
              <span class="bo-cell-text">
                <span class="bo-cell-title">WhatsApp {{ whatsappNumber }}</span>
                <span class="bo-cell-sub">Discuter avec le support (nouvel onglet)</span>
              </span>
            </a>
          }
        </div>
      </section>
    </div>
  `,
  styles: [`
    .sp-channels { display: grid; gap: var(--space-3); }
    .sp-channel {
      display: flex; align-items: center; gap: var(--space-3); min-height: var(--tap-target);
      padding: var(--space-3); border: 1px solid var(--border); border-radius: var(--radius-md);
      color: var(--text);
    }
    @media (min-width: 1024px) {
      .sp-grid { grid-template-columns: minmax(0, 2fr) minmax(280px, 1fr); }
    }
  `]
})
export class VendorSupportComponent {
  readonly supportEmail = SUPPORT_EMAIL;
  readonly mailtoUrl = `mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent('Support vendeur LocalMarket')}`;
  readonly whatsappNumber = environment.social?.whatsapp ?? '';
  readonly whatsappUrl = this.whatsappNumber
    ? `https://wa.me/${this.whatsappNumber.replace(/\D/g, '')}`
    : null;

  readonly faqs = [
    { question: 'Comment ajouter un nouveau produit ?', answer: 'Allez dans « Mes Produits » puis cliquez sur « Nouveau produit ». Renseignez le nom, la catégorie, le prix, le stock et les liens de vos photos, puis enregistrez.' },
    { question: 'Comment traiter une commande ?', answer: 'Dans « Commandes », faites avancer chaque commande étape par étape : Confirmer, Préparer, Expédier puis Marquer livrée. Vous pouvez joindre une note visible dans l’historique. Le client est notifié à chaque étape.' },
    { question: 'Puis-je annuler une commande ?', answer: 'Non : l’annulation est réservée au client (tant que la commande n’est pas en préparation) et à l’équipe LocalMarket. Contactez le support si vous ne pouvez pas honorer une commande.' },
    { question: 'Comment modifier mes informations de boutique ?', answer: 'Allez dans « Ma Boutique » : nom, description, logo, localisation, contacts et horaires sont modifiables à tout moment.' },
    { question: 'Pourquoi ma boutique est-elle en attente ?', answer: 'Chaque nouvelle boutique est vérifiée par l’équipe LocalMarket. Vous pouvez préparer votre catalogue en attendant ; vos produits seront visibles dès l’approbation.' }
  ];
}
