import { Component } from '@angular/core';
import { CommonModule } from '@angular/common';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatExpansionModule } from '@angular/material/expansion';
import { environment } from '@environments/environment';

const SUPPORT_EMAIL = 'support@localmarket.bf';

@Component({
  selector: 'app-vendor-support',
  standalone: true,
  imports: [CommonModule, MatButtonModule, MatIconModule, MatExpansionModule],
  template: `
    <!-- Header -->
    <div class="sp-header">
      <div>
        <h1 class="sp-title">Aide & Support</h1>
        <p class="sp-sub">Comment pouvons-nous vous aider aujourd'hui ?</p>
      </div>
    </div>

    <!-- Main content -->
    <div class="sp-layout">

      <!-- ── FAQ ── -->
      <div class="sp-faq-card">
        <div class="sp-card-head">
          <div class="sp-head-icon"><mat-icon>quiz</mat-icon></div>
          <div>
            <h2 class="sp-card-title">Questions fréquentes</h2>
            <div class="sp-card-sub">{{ faqs.length }} réponses disponibles</div>
          </div>
        </div>

        <mat-accordion class="sp-accordion">
          @for (faq of faqs; track faq.question; let i = $index) {
            <mat-expansion-panel class="sp-panel">
              <mat-expansion-panel-header class="sp-panel-header">
                <mat-panel-title class="sp-panel-title">
                  <span class="sp-faq-num">{{ i + 1 }}</span>
                  {{ faq.question }}
                </mat-panel-title>
              </mat-expansion-panel-header>
              <div class="sp-panel-body">{{ faq.answer }}</div>
            </mat-expansion-panel>
          }
        </mat-accordion>
      </div>

      <!-- ── Contact ── -->
      <div class="sp-form-card">
        <div class="sp-card-head">
          <div class="sp-head-icon violet"><mat-icon>support_agent</mat-icon></div>
          <div>
            <h2 class="sp-card-title">Contacter l'équipe</h2>
            <div class="sp-card-sub">Précisez votre numéro de commande ou le nom du produit concerné</div>
          </div>
        </div>

        <div class="sp-channels">
          <a class="sp-channel" [href]="mailtoUrl">
            <div class="sp-ch-icon amber"><mat-icon>mail_outline</mat-icon></div>
            <div>
              <div class="sp-ch-label">{{ supportEmail }}</div>
              <div class="sp-ch-info">Écrire au support par e-mail</div>
            </div>
          </a>
          @if (whatsappUrl) {
            <a class="sp-channel" [href]="whatsappUrl" target="_blank" rel="noopener">
              <div class="sp-ch-icon green"><mat-icon>chat</mat-icon></div>
              <div>
                <div class="sp-ch-label">WhatsApp {{ whatsappNumber }}</div>
                <div class="sp-ch-info">Discuter avec le support (s'ouvre dans un nouvel onglet)</div>
              </div>
            </a>
          }
        </div>
      </div>

    </div>
  `,
  styles: [`
    .sp-header { margin-bottom: 20px; }
    .sp-title { font-size: 1.5rem; font-weight: 800; color: #0f172a; margin: 0; }
    .sp-sub { font-size: 0.78rem; color: #94a3b8; margin: 4px 0 0; }

    .sp-layout { display: grid; grid-template-columns: 1fr 360px; gap: 18px; align-items: start; }

    .sp-faq-card, .sp-form-card {
      background: white; border-radius: 14px; padding: 22px;
      border: 1px solid #f1f5f9; box-shadow: 0 1px 3px rgba(0,0,0,0.04);
    }
    .sp-card-head { display: flex; align-items: flex-start; gap: 12px; margin-bottom: 18px; }
    .sp-head-icon {
      width: 38px; height: 38px; border-radius: 10px; flex-shrink: 0;
      background: linear-gradient(135deg, #22c55e, #15803d);
      display: flex; align-items: center; justify-content: center;
    }
    .sp-head-icon.violet { background: linear-gradient(135deg, #8b5cf6, #6d28d9); }
    .sp-head-icon mat-icon { font-size: 19px; color: white; }
    .sp-card-title { font-size: 0.95rem; font-weight: 700; color: #0f172a; margin: 0; }
    .sp-card-sub   { font-size: 0.72rem; color: #94a3b8; margin-top: 2px; }

    /* Channels */
    .sp-channels { display: flex; flex-direction: column; gap: 10px; }
    .sp-channel {
      display: flex; align-items: center; gap: 12px; text-decoration: none;
      border-radius: 12px; padding: 14px; border: 1px solid #f1f5f9;
      transition: box-shadow 0.2s, transform 0.2s;
    }
    .sp-channel:hover, .sp-channel:focus-visible { box-shadow: 0 6px 20px rgba(0,0,0,0.07); transform: translateY(-1px); }
    .sp-ch-icon { width: 40px; height: 40px; border-radius: 12px; flex-shrink: 0; display: flex; align-items: center; justify-content: center; }
    .sp-ch-icon mat-icon { font-size: 20px; color: white; }
    .sp-ch-icon.green { background: linear-gradient(135deg, #22c55e, #15803d); }
    .sp-ch-icon.amber { background: linear-gradient(135deg, #f59e0b, #d97706); }
    .sp-ch-label { font-size: 0.85rem; font-weight: 700; color: #1e293b; }
    .sp-ch-info  { font-size: 0.7rem; color: #94a3b8; }

    /* FAQ accordion */
    .sp-accordion { display: flex; flex-direction: column; gap: 6px; }
    ::ng-deep .sp-panel {
      border-radius: 10px !important; border: 1px solid #f1f5f9 !important;
      box-shadow: none !important; margin: 0 !important;
    }
    ::ng-deep .sp-panel .mat-expansion-panel-header { border-radius: 10px !important; padding: 0 16px !important; }
    ::ng-deep .sp-panel.mat-expanded .mat-expansion-panel-header { background: #f8fafc !important; border-radius: 10px 10px 0 0 !important; }
    .sp-panel-title { display: flex; align-items: center; gap: 10px; font-size: 0.85rem; font-weight: 600; color: #1e293b; }
    .sp-faq-num {
      width: 22px; height: 22px; border-radius: 6px;
      background: #f1f5f9; color: #64748b;
      font-size: 0.65rem; font-weight: 800;
      display: flex; align-items: center; justify-content: center; flex-shrink: 0;
    }
    ::ng-deep .sp-panel.mat-expanded .sp-faq-num { background: #dcfce7; color: #16a34a; }
    .sp-panel-body { font-size: 0.82rem; color: #475569; line-height: 1.7; padding: 0 16px 12px; }

    @media (max-width: 900px) { .sp-layout { grid-template-columns: 1fr; } }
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
