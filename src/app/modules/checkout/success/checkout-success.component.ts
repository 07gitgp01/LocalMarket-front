import { Component, DestroyRef, OnInit, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { MatIconModule } from '@angular/material/icon';

import { OrderService } from '@core/services/order.service';
import { ORDER_STATUS_LABELS, Order, PAYMENT_METHOD_LABELS, PAYMENT_STATUS_LABELS } from '@shared/models/order.model';
import { ErrorStateComponent } from '@shared/components/error-state/error-state.component';

@Component({
    selector: 'app-checkout-success',
    standalone: true,
    imports: [CommonModule, RouterLink, MatIconModule, ErrorStateComponent],
    template: `
<div class="container page-content sc">
  <section class="sc-hero animate-in" aria-labelledby="sc-title">
    <span class="sc-icon pop" aria-hidden="true"><mat-icon>check</mat-icon></span>
    <p class="eyebrow">Commande enregistrée</p>
    <h1 id="sc-title">Merci, commande confirmée !</h1>
    <p class="sc-lead">Nos producteurs préparent déjà vos produits. Vous recevrez une notification à chaque étape.</p>
  </section>

  <div aria-live="polite">
    @if (loading()) {
      <div class="card sc-card" aria-busy="true" aria-label="Chargement de la commande">
        <span class="skeleton sc-sk"></span><span class="skeleton sc-sk"></span><span class="skeleton sc-sk short"></span>
      </div>
    }
    @if (error()) {
      <app-error-state message="Impossible de charger le récapitulatif de la commande." (retry)="load()"></app-error-state>
    }

    @if (order(); as order) {
      <section class="card sc-card animate-in" aria-label="Récapitulatif de la commande">
        <div class="sc-num-row">
          <div>
            <p class="sc-lbl">Numéro de commande</p>
            <p class="sc-num">{{ order.orderNumber }}</p>
          </div>
          <button type="button" class="btn btn-outline btn-sm" (click)="copyNumber(order.orderNumber)"
                  [attr.aria-label]="'Copier le numéro de commande ' + order.orderNumber">
            <mat-icon aria-hidden="true" [class.pop]="copied()">{{ copied() ? 'check' : 'content_copy' }}</mat-icon>
            {{ copied() ? 'Copié' : 'Copier' }}
          </button>
        </div>
        <span class="sr-only" aria-live="polite">{{ copied() ? 'Numéro copié dans le presse-papiers' : '' }}</span>

        <dl class="sc-rows">
          <div><dt>Statut</dt><dd><span class="status-pill" [attr.data-status]="order.status">{{ statusLabels[order.status] }}</span></dd></div>
          <div><dt>Paiement</dt><dd>{{ paymentMethodLabels[order.paymentMethod] }} ·
            <span class="sc-pay" [attr.data-pay]="order.paymentStatus">{{ paymentStatusLabels[order.paymentStatus] }}</span></dd></div>
          @if (order.estimatedDeliveryDate) {
            <div><dt>Livraison estimée</dt><dd>{{ order.estimatedDeliveryDate | date:'EEEE d MMMM' }}</dd></div>
          }
          <div><dt>Sous-total</dt><dd>{{ order.subtotal | number:'1.0-0' }} FCFA</dd></div>
          <div><dt>Livraison</dt><dd>{{ order.shippingCost === 0 ? 'Offerte' : (order.shippingCost | number:'1.0-0') + ' FCFA' }}</dd></div>
          @if (order.discount) {
            <div><dt>Réduction</dt><dd>-{{ order.discount | number:'1.0-0' }} FCFA</dd></div>
          }
          <div class="sc-total"><dt>Total</dt><dd class="price">{{ order.total | number:'1.0-0' }}<span class="currency">FCFA</span></dd></div>
        </dl>
      </section>
    }
  </div>

  <section class="card sc-card" aria-labelledby="sc-next">
    <h2 id="sc-next" class="sc-h2">Et maintenant ?</h2>
    <ol class="sc-steps" role="list">
      <li class="is-done"><span class="sc-dot" aria-hidden="true"><mat-icon>check</mat-icon></span>
        <span><strong>Commande reçue</strong><small>Le producteur est prévenu.</small></span></li>
      <li><span class="sc-dot" aria-hidden="true"><mat-icon>inventory_2</mat-icon></span>
        <span><strong>Préparation</strong><small>Vos produits sont rassemblés et emballés.</small></span></li>
      <li><span class="sc-dot" aria-hidden="true"><mat-icon>local_shipping</mat-icon></span>
        <span><strong>Expédition</strong><small>Le livreur vous appelle avant de passer.</small></span></li>
      <li><span class="sc-dot" aria-hidden="true"><mat-icon>home</mat-icon></span>
        <span><strong>Livraison</strong><small>Vérifiez vos produits à la réception.</small></span></li>
    </ol>
  </section>

  <div class="sc-actions">
    <a [routerLink]="order() ? ['/orders', order()!.id] : ['/orders']" class="btn btn-accent btn-lg">
      <mat-icon aria-hidden="true">local_shipping</mat-icon> Suivre ma commande
    </a>
    <a routerLink="/products" class="btn btn-outline btn-lg">
      <mat-icon aria-hidden="true">storefront</mat-icon> Continuer mes achats
    </a>
  </div>
</div>
    `,
    styles: [`
.sc { max-width: 640px; }
.sc-hero { text-align: center; padding: var(--space-6) 0 var(--space-8); }
.sc-icon { display: inline-grid; place-items: center; width: 80px; height: 80px; margin-bottom: var(--space-5); border-radius: 50%; background: var(--primary); color: var(--on-primary); box-shadow: 0 0 0 10px var(--primary-soft); }
.sc-icon mat-icon { font-size: 44px; width: 44px; height: 44px; }
.sc-hero .eyebrow { display: flex; justify-content: center; margin: 0 0 var(--space-2); }
.sc-hero h1 { font-size: var(--text-3xl); }
.sc-lead { color: var(--text-secondary); max-width: 46ch; margin-inline: auto; }

.sc-card { margin-bottom: var(--space-5); }
.sc-sk { display: block; height: 18px; margin-bottom: var(--space-3); }
.sc-sk.short { width: 50%; }
.sc-num-row { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: var(--space-3); padding: var(--space-4); margin-bottom: var(--space-4); border-radius: var(--radius-md); background: var(--primary-tint); border: 1px dashed var(--primary-border); }
.sc-lbl { margin: 0; font-size: var(--text-xs); font-weight: 600; text-transform: uppercase; letter-spacing: 0.06em; color: var(--text-muted); }
.sc-num { margin: 0; font-family: var(--font-heading); font-size: var(--text-xl); font-weight: 700; letter-spacing: 0.02em; overflow-wrap: anywhere; }
.sc-rows { margin: 0; display: grid; gap: var(--space-3); }
.sc-rows div { display: flex; justify-content: space-between; align-items: center; gap: var(--space-3); font-size: var(--text-sm); }
.sc-rows dt { color: var(--text-secondary); }
.sc-rows dd { margin: 0; font-weight: 600; text-align: right; }
.sc-pay[data-pay='paid'] { color: var(--success); }
.sc-pay[data-pay='pending'] { color: var(--warning); }
.sc-pay[data-pay='failed'] { color: var(--danger); }
.sc-total { padding-top: var(--space-3); border-top: 1px solid var(--border); }
.sc-total dt { color: var(--text); font-weight: 700; font-size: var(--text-base); }
.sc-total dd { font-size: var(--text-2xl); color: var(--accent); }
.sc-total .currency { color: inherit; }

.sc-h2 { font-size: var(--text-xl); margin-bottom: var(--space-4); }
.sc-steps { list-style: none; margin: 0; padding: 0; display: grid; gap: var(--space-4); }
.sc-steps li { position: relative; display: flex; gap: var(--space-3); align-items: flex-start; }
.sc-steps li + li::before { content: ''; position: absolute; left: 17px; top: -18px; height: 18px; width: 2px; background: var(--border); }
.sc-dot { display: grid; place-items: center; flex-shrink: 0; width: 36px; height: 36px; border-radius: 50%; background: var(--surface-muted); color: var(--text-secondary); }
.sc-dot mat-icon { font-size: 20px; width: 20px; height: 20px; }
.is-done .sc-dot { background: var(--primary); color: var(--on-primary); }
.sc-steps strong { display: block; }
.sc-steps small { display: block; font-size: var(--text-sm); color: var(--text-secondary); }

.sc-actions { display: flex; flex-direction: column; gap: var(--space-3); }
@media (min-width: 640px) {
  .sc-actions { flex-direction: row; justify-content: center; }
}
    `]
})
export class CheckoutSuccessComponent implements OnInit {
    private readonly route = inject(ActivatedRoute);
    private readonly orderService = inject(OrderService);
    private readonly destroyRef = inject(DestroyRef);

    readonly statusLabels = ORDER_STATUS_LABELS;
    readonly paymentMethodLabels = PAYMENT_METHOD_LABELS;
    readonly paymentStatusLabels = PAYMENT_STATUS_LABELS;

    readonly order = signal<Order | null>(null);
    readonly loading = signal(true);
    readonly error = signal(false);

    readonly copied = signal(false);

    /** Copie le numéro de commande (retour visuel 2 s). */
    copyNumber(orderNumber: string): void {
        navigator.clipboard?.writeText(orderNumber).then(() => {
            this.copied.set(true);
            setTimeout(() => this.copied.set(false), 2000);
        }).catch(() => undefined);
    }

    ngOnInit(): void {
        this.load();
    }

    load(): void {
        const id = Number(this.route.snapshot.paramMap.get('id'));
        if (!id) {
            this.loading.set(false);
            this.error.set(true);
            return;
        }
        this.loading.set(true);
        this.error.set(false);
        this.orderService.getOrder(id).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
            next: order => {
                this.order.set(order);
                this.loading.set(false);
            },
            error: () => {
                this.loading.set(false);
                this.error.set(true);
            }
        });
    }
}
