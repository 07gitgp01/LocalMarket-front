import { Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { catchError, filter, forkJoin, map, of, switchMap } from 'rxjs';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatDialog, MatDialogModule } from '@angular/material/dialog';

import { OrderService } from '@core/services/order.service';
import { CartService } from '@core/services/cart.service';
import { PaymentService } from '@core/services/payment.service';
import { ProductService } from '@core/services/product.service';
import { NotificationService } from '@core/services/notification.service';
import {
    ORDER_STATUS_LABELS,
    ORDER_TRACKING_STEPS,
    Order,
    OrderStatus,
    PAYMENT_METHOD_LABELS,
    PAYMENT_STATUS_LABELS,
    Payment,
    PaymentMethod,
    PaymentMethodInfo,
    PaymentState
} from '@shared/models/order.model';
import { Product } from '@shared/models/product.model';
import { LoadingSpinnerComponent } from '@shared/components/loading-spinner/loading-spinner.component';
import { ErrorStateComponent } from '@shared/components/error-state/error-state.component';
import { ConfirmDialogComponent, ConfirmDialogData } from '@shared/components/confirm-dialog/confirm-dialog.component';
import { PaymentFlowComponent } from '@shared/components/payment-flow/payment-flow.component';

const STEP_DESCRIPTIONS: Partial<Record<OrderStatus, string>> = {
    pending: 'Votre commande a été reçue',
    confirmed: 'Le vendeur a confirmé votre commande',
    processing: 'Votre commande est en cours de préparation',
    shipped: 'Votre commande est en route vers vous',
    delivered: 'Commande livrée avec succès'
};

const STEP_NODE_CLASSES: Partial<Record<OrderStatus, string>> = {
    pending: 'od-sn-grn',
    confirmed: 'od-sn-blue',
    processing: 'od-sn-blue',
    shipped: 'od-sn-pur',
    delivered: 'od-sn-grn'
};

const MOBILE_MONEY: PaymentMethod[] = [PaymentMethod.ORANGE_MONEY, PaymentMethod.MOOV_MONEY, PaymentMethod.WAVE];

const PAYMENT_STATE_LABELS: Record<PaymentState, string> = {
    pending: 'En attente',
    awaiting_confirmation: 'En attente de confirmation',
    succeeded: 'Réussi',
    failed: 'Échoué',
    refunded: 'Remboursé',
    cancelled: 'Annulé'
};

interface TrackingStep {
    status: OrderStatus;
    label: string;
    description: string;
    nodeClass: string;
    date: string | null;
    note: string | null;
    past: boolean;
    now: boolean;
}

@Component({
  selector: 'app-order-detail',
  standalone: true,
  imports: [
    CommonModule, RouterLink, ReactiveFormsModule, MatButtonModule, MatIconModule, MatFormFieldModule,
    MatInputModule, MatProgressSpinnerModule, MatDialogModule,
    LoadingSpinnerComponent, ErrorStateComponent, PaymentFlowComponent
  ],
  template: `
<div class="od-page">
  <app-loading-spinner *ngIf="loading()" message="Chargement de la commande..."></app-loading-spinner>
  <app-error-state *ngIf="!loading() && error()" [message]="error()!" [showHome]="true" (retry)="reload()" (goHome)="goBack()"></app-error-state>

  <div *ngIf="!loading() && order() as order" class="od-wrap">

    <!-- HERO HEADER -->
    <div class="od-hero">
      <div class="od-hero-inner">
        <div class="od-hero-left">
          <button type="button" class="od-back-btn" (click)="goBack()" aria-label="Retour à mes commandes"><mat-icon>west</mat-icon></button>
          <div>
            <h1 class="od-hero-num">{{ order.orderNumber }}</h1>
            <div class="od-hero-date">Passée le {{ order.createdAt | date:'dd MMMM yyyy à HH:mm' }}</div>
          </div>
          <span class="od-status-pill" [ngClass]="'st-' + order.status">{{ statusLabels[order.status] }}</span>
        </div>
        <div class="od-hero-actions">
          <button type="button" class="od-act-btn" (click)="print()"><mat-icon>print</mat-icon> Imprimer</button>
          <button type="button" class="od-act-btn od-act-btn--grn" (click)="reorder()" [disabled]="reordering()">
            <mat-icon>repeat</mat-icon> {{ reordering() ? 'Ajout...' : 'Recommander' }}
          </button>
          <button type="button" class="od-act-btn od-act-btn--red" (click)="cancelPanelOpen.set(true)" *ngIf="canCancel() && !cancelPanelOpen()">
            <mat-icon>cancel</mat-icon> Annuler
          </button>
        </div>
      </div>
    </div>

    <!-- BODY -->
    <div class="od-body">

      <!-- LEFT COLUMN -->
      <div class="od-left">

        <!-- TRACKING TIMELINE -->
        <div class="od-card">
          <div class="od-card-hdr">
            <div class="od-card-ic od-ic-blue"><mat-icon>local_shipping</mat-icon></div>
            <h2 class="od-card-title">Suivi de commande</h2>
          </div>

          <ol class="od-timeline">
            <li *ngFor="let step of trackingSteps(); let last = last" class="od-step" [class.od-step--last]="last && !isTerminated()"
                [class.od-step--past]="step.past" [class.od-step--now]="step.now">
              <div class="od-step-node" [ngClass]="step.nodeClass">
                <mat-icon aria-hidden="true">{{ step.past ? 'check' : (step.now ? 'radio_button_checked' : 'radio_button_unchecked') }}</mat-icon>
              </div>
              <div class="od-step-body">
                <div class="od-step-name">{{ step.label }}</div>
                <div class="od-step-date" *ngIf="step.date">{{ step.date | date:'dd/MM/yyyy à HH:mm' }}</div>
                <div class="od-step-desc">{{ step.note || step.description }}</div>
                <div class="od-step-alert od-alert-pur" *ngIf="step.now && step.status === 'shipped'">
                  <mat-icon>local_shipping</mat-icon> Votre colis est en chemin !
                </div>
                <div class="od-step-alert od-alert-grn" *ngIf="step.status === 'delivered' && order.status === 'delivered'">
                  <mat-icon>check_circle</mat-icon> Commande livrée ! Merci pour votre confiance.
                </div>
              </div>
            </li>

            <li class="od-step od-step--last od-step--cancel" *ngIf="isTerminated()">
              <div class="od-step-node od-sn-red"><mat-icon aria-hidden="true">close</mat-icon></div>
              <div class="od-step-body">
                <div class="od-step-name">{{ statusLabels[order.status] }}</div>
                <div class="od-step-date" *ngIf="order.cancelledAt || terminationDate()">{{ (order.cancelledAt || terminationDate()) | date:'dd/MM/yyyy à HH:mm' }}</div>
                <div class="od-step-desc">{{ order.cancelReason || 'Cette commande a été ' + statusLabels[order.status].toLowerCase() }}</div>
              </div>
            </li>
          </ol>

          <p class="od-eta" *ngIf="order.estimatedDeliveryDate && !isTerminated() && order.status !== 'delivered'">
            <mat-icon aria-hidden="true">event</mat-icon>
            Livraison estimée le {{ order.estimatedDeliveryDate | date:'dd MMMM yyyy' }}
          </p>
        </div>

        <!-- ITEMS LIST -->
        <div class="od-card">
          <div class="od-card-hdr">
            <div class="od-card-ic od-ic-grn"><mat-icon>inventory_2</mat-icon></div>
            <h2 class="od-card-title">Articles commandés ({{ order.items.length }})</h2>
          </div>
          <div class="od-items">
            <div *ngFor="let item of order.items" class="od-item">
              <div class="od-item-img">
                <img *ngIf="item.image" [src]="item.image" [alt]="item.name" class="od-item-pic">
                <div *ngIf="!item.image" class="od-item-no-img"><mat-icon aria-hidden="true">image_not_supported</mat-icon></div>
              </div>
              <div class="od-item-info">
                <div class="od-item-name">{{ item.name }}</div>
                <div class="od-item-meta">
                  <span class="od-meta-chip">Qté : <strong>{{ item.quantity }}</strong> {{ item.unit }}</span>
                  <span class="od-meta-chip">{{ item.price | number:'1.0-0' }} FCFA/u</span>
                </div>
              </div>
              <div class="od-item-right">
                <div class="od-item-total">{{ item.total | number:'1.0-0' }} FCFA</div>
                <a class="od-item-link" [routerLink]="['/products', item.productId]" [attr.aria-label]="'Voir le produit ' + item.name">
                  <mat-icon aria-hidden="true">visibility</mat-icon> Voir
                </a>
              </div>
            </div>
          </div>
        </div>

      </div>

      <!-- RIGHT COLUMN -->
      <div class="od-right">

        <!-- ANNULATION -->
        <div class="od-card od-cancel" *ngIf="cancelPanelOpen() && canCancel()">
          <div class="od-card-hdr">
            <div class="od-card-ic od-ic-red"><mat-icon>cancel</mat-icon></div>
            <h2 class="od-card-title">Annuler la commande</h2>
          </div>
          <mat-form-field appearance="outline" class="od-fw">
            <mat-label>Motif (facultatif)</mat-label>
            <textarea matInput [formControl]="cancelReason" rows="2" maxlength="500"></textarea>
          </mat-form-field>
          <div class="od-cancel-actions">
            <button type="button" mat-stroked-button (click)="cancelPanelOpen.set(false)">Fermer</button>
            <button type="button" mat-flat-button color="warn" (click)="cancelOrder()" [disabled]="cancelling()">
              {{ cancelling() ? 'Annulation...' : 'Annuler la commande' }}
            </button>
          </div>
        </div>

        <div class="od-card">
          <div class="od-card-hdr">
            <div class="od-card-ic od-ic-grn"><mat-icon>location_on</mat-icon></div>
            <h2 class="od-card-title">Adresse de livraison</h2>
          </div>
          <div class="od-addr">
            <div class="od-addr-name">{{ order.shippingAddress.fullName }}</div>
            <div class="od-addr-line">{{ order.shippingAddress.street }}</div>
            <div class="od-addr-line">{{ order.shippingAddress.city }}, {{ order.shippingAddress.region }}</div>
            <div class="od-addr-line" *ngIf="order.shippingAddress.country">{{ order.shippingAddress.country }}</div>
            <div class="od-addr-phone" *ngIf="order.shippingAddress.phone"><mat-icon>phone</mat-icon> {{ order.shippingAddress.phone }}</div>
            <div class="od-addr-line" *ngIf="order.notes"><em>{{ order.notes }}</em></div>
          </div>
        </div>

        <div class="od-card">
          <div class="od-card-hdr">
            <div class="od-card-ic od-ic-pur"><mat-icon>credit_card</mat-icon></div>
            <h2 class="od-card-title">Paiement</h2>
          </div>
          <div class="od-pay-rows">
            <div class="od-pay-row"><span class="od-pay-lbl">Mode</span><span class="od-pay-val">{{ paymentMethodLabels[order.paymentMethod] }}</span></div>
            <div class="od-pay-row"><span class="od-pay-lbl">Statut</span><span class="od-pay-pill" [ngClass]="'pay-' + order.paymentStatus">{{ paymentStatusLabels[order.paymentStatus] }}</span></div>
          </div>

          <ng-container *ngIf="canPay()">
            <button type="button" mat-flat-button color="primary" class="od-pay-now" *ngIf="!payPanelOpen()" (click)="payPanelOpen.set(true)">
              <mat-icon>smartphone</mat-icon> Payer maintenant
            </button>
            <app-payment-flow
              *ngIf="payPanelOpen()"
              class="od-pay-flow"
              [orderId]="order.id"
              [method]="order.paymentMethod"
              [methodInfo]="methodInfo()"
              [amount]="order.total"
              [initialPhone]="order.shippingAddress.phone"
              (succeeded)="onPaid()">
            </app-payment-flow>
          </ng-container>

          <div class="od-totals">
            <div class="od-tot-row"><span>Sous-total</span><span>{{ order.subtotal | number:'1.0-0' }} FCFA</span></div>
            <div class="od-tot-row"><span>Livraison</span><span>{{ order.shippingCost | number:'1.0-0' }} FCFA</span></div>
            <div class="od-tot-row od-tot-disc" *ngIf="order.discount"><span>Réduction</span><span>-{{ order.discount | number:'1.0-0' }} FCFA</span></div>
            <div class="od-tot-row" *ngIf="order.tax"><span>Taxes</span><span>{{ order.tax | number:'1.0-0' }} FCFA</span></div>
            <div class="od-tot-final"><span>Total</span><span>{{ order.total | number:'1.0-0' }} FCFA</span></div>
          </div>

          <div class="od-payments" *ngIf="payments().length">
            <h3 class="od-sub-title">Historique des paiements</h3>
            <ul>
              <li *ngFor="let payment of payments()" class="od-payment">
                <div>
                  <div class="od-payment-ref">{{ payment.reference }}</div>
                  <div class="od-payment-date">{{ payment.createdAt | date:'dd/MM/yyyy HH:mm' }} · {{ paymentMethodLabels[payment.method] }}</div>
                  <div class="od-payment-err" *ngIf="payment.failureReason">{{ payment.failureReason }}</div>
                </div>
                <div class="od-payment-right">
                  <div class="od-payment-amt">{{ payment.amount | number:'1.0-0' }} FCFA</div>
                  <span class="od-pay-pill" [ngClass]="'pst-' + payment.status">{{ paymentStateLabels[payment.status] }}</span>
                </div>
              </li>
            </ul>
          </div>
        </div>

      </div>
    </div>
  </div>
</div>
  `,
  styles: [`
:host { display: block; background: #f8fafc; min-height: 100vh; }

.od-hero { background: linear-gradient(135deg, #065f46, #047857); color: white; padding: 20px 0; }
.od-hero-inner { max-width: 1200px; margin: 0 auto; padding: 0 24px; display: flex; align-items: center; justify-content: space-between; gap: 16px; flex-wrap: wrap; }
.od-hero-left { display: flex; align-items: center; gap: 14px; flex-wrap: wrap; }
.od-back-btn { background: rgba(255,255,255,.15); border: none; color: white; width: 38px; height: 38px; border-radius: 50%; display: flex; align-items: center; justify-content: center; cursor: pointer; transition: background .2s; flex-shrink: 0; }
.od-back-btn:hover { background: rgba(255,255,255,.25); }
.od-hero-num { font-size: 1.2rem; font-weight: 800; font-family: monospace; }
.od-hero-date { font-size: 0.78rem; opacity: 0.8; margin-top: 2px; }
.od-status-pill { padding: 4px 14px; border-radius: 20px; font-size: 0.72rem; font-weight: 700; background: rgba(255,255,255,.2); }
.od-hero-actions { display: flex; gap: 8px; flex-wrap: wrap; }
.od-act-btn { display: flex; align-items: center; gap: 6px; padding: 8px 14px; background: rgba(255,255,255,.15); border: 1px solid rgba(255,255,255,.3); color: white; border-radius: 8px; font-size: 0.8rem; font-weight: 500; cursor: pointer; transition: all .2s; }
.od-act-btn:hover { background: rgba(255,255,255,.25); }
.od-act-btn--grn { background: rgba(167,243,208,.2); border-color: #a7f3d0; }
.od-act-btn--red { background: rgba(254,202,202,.2); border-color: #fca5a5; }
.od-act-btn mat-icon { font-size: 16px; width: 16px; height: 16px; }

.od-body { max-width: 1200px; margin: 28px auto; padding: 0 24px; display: grid; grid-template-columns: 1fr 340px; gap: 24px; align-items: start; }
@media (max-width: 900px) { .od-body { grid-template-columns: 1fr; } }

.od-left { display: flex; flex-direction: column; gap: 20px; }
.od-right { display: flex; flex-direction: column; gap: 16px; }

.od-card { background: white; border-radius: 14px; padding: 24px; box-shadow: 0 1px 3px rgba(0,0,0,.08), 0 4px 12px rgba(0,0,0,.06); }
.od-card-hdr { display: flex; align-items: center; gap: 14px; margin-bottom: 24px; }
.od-card-ic { width: 44px; height: 44px; border-radius: 11px; display: flex; align-items: center; justify-content: center; flex-shrink: 0; }
.od-card-ic mat-icon { font-size: 22px; width: 22px; height: 22px; }
.od-ic-grn { background: #dcfce7; color: #059669; }
.od-ic-blue { background: #dbeafe; color: #2563eb; }
.od-ic-pur { background: #ede9fe; color: #7c3aed; }
.od-card-title { font-size: 1.1rem; font-weight: 700; color: #111827; margin: 0; }

.od-timeline { position: relative; padding-left: 52px; }
.od-timeline::before { content: ''; position: absolute; left: 17px; top: 8px; bottom: 8px; width: 2px; background: #e5e7eb; border-radius: 2px; }
.od-step { position: relative; margin-bottom: 28px; }
.od-step--last { margin-bottom: 0; }
.od-step-node { position: absolute; left: -52px; top: 0; width: 36px; height: 36px; border-radius: 50%; display: flex; align-items: center; justify-content: center; background: #f1f5f9; border: 2px solid #e5e7eb; z-index: 1; }
.od-step-node mat-icon { font-size: 18px; width: 18px; height: 18px; color: #9ca3af; }
.od-step--past .od-sn-grn { background: #dcfce7; border-color: #059669; }
.od-step--past .od-sn-grn mat-icon { color: #059669; }
.od-step--past .od-sn-blue { background: #dbeafe; border-color: #2563eb; }
.od-step--past .od-sn-blue mat-icon { color: #2563eb; }
.od-step--past .od-sn-pur { background: #ede9fe; border-color: #7c3aed; }
.od-step--past .od-sn-pur mat-icon { color: #7c3aed; }
.od-step--now .od-sn-grn { background: #059669; border-color: #059669; box-shadow: 0 0 0 4px rgba(5,150,105,.2); }
.od-step--now .od-sn-grn mat-icon { color: white; }
.od-step--now .od-sn-blue { background: #2563eb; border-color: #2563eb; box-shadow: 0 0 0 4px rgba(37,99,235,.2); }
.od-step--now .od-sn-blue mat-icon { color: white; }
.od-step--now .od-sn-pur { background: #7c3aed; border-color: #7c3aed; box-shadow: 0 0 0 4px rgba(124,58,237,.2); }
.od-step--now .od-sn-pur mat-icon { color: white; }
.od-sn-red { background: #fee2e2 !important; border-color: #ef4444 !important; }
.od-sn-red mat-icon { color: #ef4444 !important; }
.od-step-name { font-weight: 700; font-size: 0.9rem; color: #111827; }
.od-step-date { font-size: 0.78rem; color: #6b7280; margin-top: 2px; }
.od-step-desc { font-size: 0.82rem; color: #6b7280; margin-top: 4px; }
.od-step-alert { display: flex; align-items: center; gap: 8px; margin-top: 10px; padding: 10px 14px; border-radius: 8px; font-size: 0.82rem; font-weight: 600; }
.od-step-alert mat-icon { font-size: 18px; width: 18px; height: 18px; }
.od-alert-grn { background: #f0fdf4; color: #059669; }
.od-alert-pur { background: #f5f3ff; color: #7c3aed; }

.od-items { display: flex; flex-direction: column; }
.od-item { display: flex; gap: 16px; align-items: center; padding: 16px 0; border-bottom: 1px solid #f1f5f9; }
.od-item:last-child { border-bottom: none; }
.od-item-pic { width: 72px; height: 72px; object-fit: cover; border-radius: 10px; border: 1px solid #f1f5f9; flex-shrink: 0; }
.od-item-no-img { width: 72px; height: 72px; background: #f1f5f9; border-radius: 10px; display: flex; align-items: center; justify-content: center; color: #9ca3af; flex-shrink: 0; }
.od-item-info { flex: 1; min-width: 0; }
.od-item-name { font-weight: 700; font-size: 0.9rem; color: #111827; margin-bottom: 8px; }
.od-item-meta { display: flex; flex-wrap: wrap; gap: 8px; }
.od-meta-chip { display: flex; align-items: center; gap: 4px; font-size: 0.75rem; color: #6b7280; background: #f8fafc; padding: 3px 10px; border-radius: 20px; border: 1px solid #e5e7eb; }
.od-meta-chip mat-icon { font-size: 14px; width: 14px; height: 14px; }
.od-item-right { text-align: right; flex-shrink: 0; }
.od-item-total { font-weight: 800; font-size: 1rem; color: #059669; }
.od-item-link { display: inline-flex; align-items: center; gap: 4px; margin-top: 8px; font-size: 0.78rem; color: #059669; text-decoration: none; padding: 4px 10px; border: 1px solid #a7f3d0; border-radius: 6px; transition: all .2s; }
.od-item-link:hover { background: #f0fdf4; }
.od-item-link mat-icon { font-size: 14px; width: 14px; height: 14px; }

.od-addr { background: #f8fafc; border-radius: 10px; padding: 16px; }
.od-addr-name { font-weight: 700; color: #111827; margin-bottom: 6px; }
.od-addr-line { font-size: 0.875rem; color: #6b7280; line-height: 1.7; }
.od-addr-phone { display: flex; align-items: center; gap: 6px; margin-top: 10px; font-size: 0.875rem; color: #374151; font-weight: 500; }
.od-addr-phone mat-icon { font-size: 16px; width: 16px; height: 16px; color: #059669; }

.od-pay-rows { background: #f8fafc; border-radius: 10px; padding: 14px; margin-bottom: 16px; }
.od-pay-row { display: flex; justify-content: space-between; align-items: center; padding: 6px 0; }
.od-pay-lbl { font-size: 0.8rem; color: #6b7280; }
.od-pay-val { font-weight: 600; color: #111827; font-size: 0.875rem; }
.od-pay-pill { font-size: 0.72rem; font-weight: 700; padding: 3px 10px; border-radius: 20px; }
.od-totals { display: flex; flex-direction: column; }
.od-tot-row { display: flex; justify-content: space-between; font-size: 0.875rem; color: #6b7280; padding: 8px 0; border-bottom: 1px solid #f1f5f9; }
.od-tot-disc span:last-child { color: #059669; }
.od-tot-final { display: flex; justify-content: space-between; align-items: center; padding: 14px 16px; margin-top: 8px; background: linear-gradient(135deg, #f0fdf4, #ecfdf5); border: 1px solid #bbf7d0; border-radius: 10px; font-weight: 700; color: #065f46; }
.od-tot-final span:last-child { font-size: 1.2rem; font-weight: 800; }

@media (max-width: 600px) {
  .od-hero-inner { flex-direction: column; align-items: flex-start; }
  .od-body { padding: 0 16px; margin: 16px auto; }
  .od-card { padding: 18px 14px; }
}
.od-hero-num { margin: 0; }
.od-act-btn[disabled] { opacity: 0.6; cursor: not-allowed; }
.od-timeline { list-style: none; margin: 0; }
.od-ic-red { background: var(--danger-soft); color: var(--danger); }
.od-eta { display: flex; align-items: center; gap: 8px; margin: 20px 0 0; padding: 10px 14px; border-radius: 8px; background: var(--primary-tint); color: var(--primary); font-size: 0.85rem; font-weight: 600; }
.od-eta mat-icon { font-size: 18px; width: 18px; height: 18px; }
.od-fw { width: 100%; }
.od-cancel-actions { display: flex; justify-content: flex-end; gap: 8px; flex-wrap: wrap; }
.od-pay-now { width: 100%; margin-bottom: 16px; }
.od-pay-flow { display: block; margin-bottom: 16px; }
.od-sub-title { font-size: 0.9rem; font-weight: 700; color: var(--text); margin: 20px 0 8px; }
.od-payments ul { list-style: none; margin: 0; padding: 0; }
.od-payment { display: flex; justify-content: space-between; gap: 12px; padding: 10px 0; border-bottom: 1px solid var(--border); font-size: 0.8rem; }
.od-payment:last-child { border-bottom: none; }
.od-payment-ref { font-family: monospace; font-weight: 700; color: var(--text); }
.od-payment-date { color: var(--text-muted); margin-top: 2px; }
.od-payment-err { color: var(--danger); margin-top: 2px; }
.od-payment-right { text-align: right; flex-shrink: 0; }
.od-payment-amt { font-weight: 700; color: var(--text); margin-bottom: 4px; }
.st-pending { background: var(--status-pending-bg); color: var(--status-pending); }
.st-confirmed { background: var(--status-confirmed-bg); color: var(--status-confirmed); }
.st-processing { background: var(--status-processing-bg); color: var(--status-processing); }
.st-shipped { background: var(--status-shipped-bg); color: var(--status-shipped); }
.st-delivered { background: var(--status-delivered-bg); color: var(--status-delivered); }
.st-cancelled { background: var(--status-cancelled-bg); color: var(--status-cancelled); }
.st-refunded { background: var(--status-refunded-bg); color: var(--status-refunded); }
.pay-paid, .pst-succeeded { background: var(--success-soft); color: var(--success); }
.pay-pending, .pst-pending, .pst-awaiting_confirmation { background: var(--warning-soft); color: var(--warning); }
.pay-failed, .pst-failed { background: var(--danger-soft); color: var(--danger); }
.pay-refunded, .pst-refunded, .pst-cancelled { background: var(--status-refunded-bg); color: var(--status-refunded); }

@media print {
  .od-back-btn, .od-hero-actions, .od-item-link, .od-pay-now, .od-pay-flow, .od-cancel { display: none !important; }
  .od-hero { background: none; color: var(--text); }
  .od-body { grid-template-columns: 1fr; }
  .od-card { box-shadow: none; border: 1px solid var(--border); break-inside: avoid; }
}
  `]
})
export class OrderDetailComponent implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly orderService = inject(OrderService);
  private readonly paymentService = inject(PaymentService);
  private readonly productService = inject(ProductService);
  private readonly cartService = inject(CartService);
  private readonly notification = inject(NotificationService);
  private readonly dialog = inject(MatDialog);
  private readonly destroyRef = inject(DestroyRef);

  readonly statusLabels = ORDER_STATUS_LABELS;
  readonly paymentMethodLabels = PAYMENT_METHOD_LABELS;
  readonly paymentStatusLabels = PAYMENT_STATUS_LABELS;
  readonly paymentStateLabels = PAYMENT_STATE_LABELS;

  readonly order = signal<Order | null>(null);
  readonly payments = signal<Payment[]>([]);
  readonly methods = signal<PaymentMethodInfo[]>([]);
  readonly loading = signal(true);
  readonly error = signal<string | null>(null);

  readonly cancelPanelOpen = signal(false);
  readonly cancelling = signal(false);
  readonly payPanelOpen = signal(false);
  readonly reordering = signal(false);
  readonly cancelReason = new FormControl('', { nonNullable: true });

  private orderId = 0;

  readonly isTerminated = computed(() => {
    const status = this.order()?.status;
    return status === OrderStatus.CANCELLED || status === OrderStatus.REFUNDED;
  });

  readonly canCancel = computed(() => {
    const status = this.order()?.status;
    return status === OrderStatus.PENDING || status === OrderStatus.CONFIRMED;
  });

  readonly methodInfo = computed(() => this.methods().find(m => m.code === this.order()?.paymentMethod) ?? null);

  readonly canPay = computed(() => {
    const order = this.order();
    if (!order || order.paymentStatus === 'paid' || this.isTerminated()) return false;
    const info = this.methodInfo();
    return info ? info.kind === 'mobile_money' && info.enabled : MOBILE_MONEY.includes(order.paymentMethod);
  });

  readonly terminationDate = computed(() => {
    const order = this.order();
    if (!order) return null;
    return [...order.history].reverse().find(e => e.status === order.status)?.createdAt ?? null;
  });

  /** Étapes du suivi, datées à partir de l'historique renvoyé par l'API. */
  readonly trackingSteps = computed<TrackingStep[]>(() => {
    const order = this.order();
    if (!order) return [];
    const reached = new Map(order.history.map(e => [e.status, e]));
    const currentIndex = ORDER_TRACKING_STEPS.indexOf(order.status);
    // Pour une commande annulée : dernière étape atteinte d'après l'historique.
    const lastReached = currentIndex >= 0
      ? currentIndex
      : Math.max(0, ...ORDER_TRACKING_STEPS.map((s, i) => (reached.has(s) ? i : -1)));
    const terminated = this.isTerminated();
    return ORDER_TRACKING_STEPS.map((status, index) => {
      const event = reached.get(status);
      const isNow = !terminated && index === currentIndex && status !== OrderStatus.DELIVERED;
      return {
        status,
        label: ORDER_STATUS_LABELS[status],
        description: STEP_DESCRIPTIONS[status] ?? '',
        nodeClass: STEP_NODE_CLASSES[status] ?? 'od-sn-grn',
        date: event?.createdAt ?? (status === OrderStatus.PENDING ? order.createdAt : null),
        note: event?.note ?? null,
        past: index < lastReached || (index === lastReached && (terminated || status === OrderStatus.DELIVERED)),
        now: isNow
      };
    });
  });

  ngOnInit(): void {
    this.paymentService.getMethods()
      .pipe(catchError(() => of([] as PaymentMethodInfo[])), takeUntilDestroyed(this.destroyRef))
      .subscribe(methods => this.methods.set(methods));

    this.route.paramMap
      .pipe(
        map(params => Number(params.get('id'))),
        switchMap(id => {
          this.orderId = id;
          return this.load$(id);
        }),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe();
  }

  reload(): void {
    this.load$(this.orderId).pipe(takeUntilDestroyed(this.destroyRef)).subscribe();
  }

  goBack(): void {
    this.router.navigate(['/orders']);
  }

  print(): void {
    window.print();
  }

  onPaid(): void {
    this.notification.success('Paiement confirmé');
    this.payPanelOpen.set(false);
    this.reload();
  }

  reorder(): void {
    const order = this.order();
    if (!order || this.reordering()) return;
    this.reordering.set(true);
    const requests = order.items.map(item =>
      this.productService.getProduct(item.productId).pipe(
        map((product): { product: Product | null; quantity: number } => ({ product, quantity: item.quantity })),
        catchError(() => of({ product: null, quantity: item.quantity }))
      )
    );
    forkJoin(requests).pipe(takeUntilDestroyed(this.destroyRef)).subscribe(results => {
      this.reordering.set(false);
      let added = 0;
      for (const { product, quantity } of results) {
        if (product && product.isActive && product.stock > 0) {
          this.cartService.addToCart(product, Math.min(quantity, product.stock));
          added++;
        }
      }
      const missing = results.length - added;
      if (missing > 0) this.notification.warning(`${missing} article(s) ne sont plus disponibles`);
      if (added > 0) this.router.navigate(['/cart']);
    });
  }

  cancelOrder(): void {
    const order = this.order();
    if (!order) return;
    this.dialog.open<ConfirmDialogComponent, ConfirmDialogData, boolean>(ConfirmDialogComponent, {
      data: {
        title: 'Annuler la commande',
        message: `Êtes-vous sûr de vouloir annuler la commande ${order.orderNumber} ? Cette action est irréversible.`,
        confirmText: 'Annuler la commande',
        cancelText: 'Retour',
        icon: 'cancel'
      },
      width: '420px'
    }).afterClosed()
      .pipe(
        filter(confirmed => !!confirmed),
        switchMap(() => {
          this.cancelling.set(true);
          const reason = this.cancelReason.value.trim();
          return this.orderService.cancelOrder(order.id, reason || undefined);
        }),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe({
        next: updated => {
          this.cancelling.set(false);
          this.cancelPanelOpen.set(false);
          this.order.set(updated);
          this.notification.success('Commande annulée');
          this.loadPayments(updated.id);
        },
        error: () => this.cancelling.set(false)
      });
  }

  private load$(id: number) {
    this.loading.set(true);
    this.error.set(null);
    return forkJoin({
      order: this.orderService.getOrder(id),
      payments: this.paymentService.getOrderPayments(id).pipe(catchError(() => of([] as Payment[])))
    }).pipe(
      map(({ order, payments }) => {
        this.order.set(order);
        this.payments.set(payments);
        this.loading.set(false);
        return order;
      }),
      catchError(() => {
        this.loading.set(false);
        this.error.set('Impossible de charger cette commande.');
        return of(null);
      })
    );
  }

  private loadPayments(orderId: number): void {
    this.paymentService.getOrderPayments(orderId)
      .pipe(catchError(() => of([] as Payment[])), takeUntilDestroyed(this.destroyRef))
      .subscribe(payments => this.payments.set(payments));
  }
}
