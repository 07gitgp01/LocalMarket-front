import { Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { EMPTY, Subscription, catchError, filter, forkJoin, map, of, switchMap, take, takeWhile, timer } from 'rxjs';
import { MatIconModule } from '@angular/material/icon';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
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
import { ErrorStateComponent } from '@shared/components/error-state/error-state.component';
import { ConfirmDialogComponent, ConfirmDialogData } from '@shared/components/confirm-dialog/confirm-dialog.component';
import { PaymentFlowComponent } from '@shared/components/payment-flow/payment-flow.component';
import { PARCEL_STATUS_LABELS, itemsOfParcel, parcelSteps, parcelSummary } from '../parcels';
import { ThumbDirective } from '@shared/utils/thumb.directive';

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
        ThumbDirective,
    CommonModule, RouterLink, ReactiveFormsModule, MatIconModule, MatFormFieldModule,
    MatInputModule, MatDialogModule,
    ErrorStateComponent, PaymentFlowComponent
  ],
  template: `
<div class="container page-content">
  <a routerLink="/orders" class="od-back no-print"><mat-icon aria-hidden="true">arrow_back</mat-icon> Mes commandes</a>

  @if (loading() && !order()) {
    <div aria-busy="true" aria-label="Chargement de la commande">
      <span class="skeleton od-sk-title"></span>
      <div class="card"><span class="skeleton od-sk"></span><span class="skeleton od-sk"></span><span class="skeleton od-sk short"></span></div>
    </div>
  }
  @if (!loading() && error()) {
    <app-error-state [message]="error()!" [showHome]="true" (retry)="reload()" (goHome)="goBack()"></app-error-state>
  }

  @if (order(); as order) {
    <header class="page-header od-head animate-in">
      <div>
        <p class="eyebrow">Commande</p>
        <h1>{{ order.orderNumber }}</h1>
        <p class="page-subtitle">
          Passée le {{ order.createdAt | date:'d MMMM yyyy à HH:mm' }}
          <span class="status-pill" [attr.data-status]="order.status">{{ statusLabels[order.status] }}</span>
        </p>
      </div>
      <div class="od-actions no-print">
        <button type="button" class="btn btn-outline btn-sm" (click)="print()"><mat-icon aria-hidden="true">print</mat-icon> Imprimer</button>
        <button type="button" class="btn btn-secondary btn-sm" (click)="reorder()" [disabled]="reordering()">
          <mat-icon aria-hidden="true">replay</mat-icon> {{ reordering() ? 'Ajout…' : 'Recommander' }}
        </button>
        @if (canCancel() && !cancelPanelOpen()) {
          <button type="button" class="btn btn-ghost btn-sm od-danger" (click)="cancelPanelOpen.set(true)">
            <mat-icon aria-hidden="true">cancel</mat-icon> Annuler
          </button>
        }
      </div>
    </header>

    <div aria-live="polite">
      <!-- Retour depuis l'opérateur (Wave : /orders/{id}?payment=success|error) -->
      @if (paymentReturn(); as ret) {
        <div class="od-refund no-print" [attr.data-tone]="ret === 'error' ? 'danger' : 'success'" role="status">
          <mat-icon aria-hidden="true">{{ ret === 'error' ? 'error_outline' : (order.paymentStatus === 'paid' ? 'check_circle' : 'hourglass_top') }}</mat-icon>
          <p>
            @if (ret === 'error') {
              <strong>Le paiement n'a pas abouti.</strong> Aucun montant n'a été prélevé. Vous pouvez réessayer ci-dessous.
            } @else if (order.paymentStatus === 'paid') {
              <strong>Paiement confirmé.</strong> Merci, votre commande est réglée.
            } @else {
              <strong>Paiement transmis.</strong> Nous attendons la confirmation de {{ paymentMethodLabels[order.paymentMethod] }} : cette page se met à jour automatiquement.
            }
          </p>
          <button type="button" class="btn btn-ghost btn-icon" (click)="dismissPaymentReturn()" aria-label="Fermer le message">
            <mat-icon aria-hidden="true">close</mat-icon>
          </button>
        </div>
      }
      @if (order.refundDue > 0) {
        <div class="od-refund" role="status">
          <mat-icon aria-hidden="true">currency_exchange</mat-icon>
          <p>
            <strong>{{ order.refundDue | number:'1.0-0' }} FCFA vous seront remboursés.</strong>
            Une partie de votre commande a été annulée après paiement : l'équipe LocalMarket procède au remboursement.
          </p>
        </div>
      }
    </div>

    <div class="od-body">
      <div class="od-col">
        <!-- Suivi -->
        <section class="card" aria-labelledby="od-track">
          <h2 id="od-track" class="od-h2">{{ isMultiShop() ? 'Suivi global' : 'Suivi de commande' }}</h2>
          @if (isMultiShop()) {
            <p class="od-muted od-track-hint">
              Votre commande est livrée en {{ order.vendorOrders.length }} colis, un par boutique.
              L'avancement global suit le colis le plus en retard{{ summary() ? ' (' + summary() + ')' : '' }}.
            </p>
          }
          <ol class="od-tl" role="list">
            @for (step of trackingSteps(); track step.status) {
              <li [class.is-past]="step.past" [class.is-now]="step.now" [attr.aria-current]="step.now ? 'step' : null">
                <span class="od-node" aria-hidden="true">
                  <mat-icon>{{ step.past ? 'check' : (step.now ? 'radio_button_checked' : 'radio_button_unchecked') }}</mat-icon>
                </span>
                <div class="od-step">
                  <p class="od-step-name">{{ step.label }}@if (step.past) {<span class="sr-only"> (terminé)</span>}@if (step.now) {<span class="sr-only"> (en cours)</span>}</p>
                  @if (step.date) { <p class="od-step-date">{{ step.date | date:'dd/MM/yyyy HH:mm' }}</p> }
                  <p class="od-step-desc">{{ step.note || step.description }}</p>
                </div>
              </li>
            }
            @if (isTerminated()) {
              <li class="is-stop">
                <span class="od-node" aria-hidden="true"><mat-icon>close</mat-icon></span>
                <div class="od-step">
                  <p class="od-step-name">{{ statusLabels[order.status] }}</p>
                  @if (order.cancelledAt || terminationDate()) { <p class="od-step-date">{{ (order.cancelledAt || terminationDate()) | date:'dd/MM/yyyy HH:mm' }}</p> }
                  <p class="od-step-desc">{{ order.cancelReason || 'Cette commande a été ' + statusLabels[order.status].toLowerCase() }}</p>
                </div>
              </li>
            }
          </ol>
          @if (order.status === 'shipped') {
            <p class="od-note"><mat-icon aria-hidden="true">local_shipping</mat-icon> Votre colis est en chemin !</p>
          }
          @if (order.status === 'delivered') {
            <p class="od-note"><mat-icon aria-hidden="true">check_circle</mat-icon> Commande livrée. Merci pour votre confiance !</p>
          }
          @if (order.estimatedDeliveryDate && !isTerminated() && order.status !== 'delivered') {
            <p class="od-note"><mat-icon aria-hidden="true">event</mat-icon> Livraison estimée le {{ order.estimatedDeliveryDate | date:'d MMMM yyyy' }}</p>
          }
        </section>

        @if (isMultiShop()) {
          <!-- Colis : une sous-commande par boutique -->
          <section class="card" aria-labelledby="od-parcels">
            <h2 id="od-parcels" class="od-h2">Vos colis ({{ order.vendorOrders.length }})</h2>
            <ul class="od-parcels" role="list">
              @for (parcel of parcels(); track parcel.vo.id) {
                <li><article class="od-parcel" [attr.aria-labelledby]="'od-parcel-' + parcel.vo.id">
                  <div class="od-parcel-head">
                    <div class="od-parcel-id">
                      <h3 class="od-parcel-shop" [id]="'od-parcel-' + parcel.vo.id">
                        <mat-icon aria-hidden="true">storefront</mat-icon>
                        <span>{{ parcel.vo.shopName || 'Boutique' }}</span>
                      </h3>
                      <p class="od-muted">Colis {{ parcel.vo.number }}</p>
                    </div>
                    <span class="status-pill" [attr.data-status]="parcel.vo.status">{{ parcelLabels[parcel.vo.status] }}</span>
                  </div>

                  <ol class="od-mini" role="list" [attr.aria-label]="'Suivi du colis ' + parcel.vo.number">
                    @for (step of parcel.steps; track step.status) {
                      <li [class.is-done]="step.done" [class.is-now]="step.current" [attr.aria-current]="step.current ? 'step' : null">
                        <span class="od-mini-dot" aria-hidden="true">
                          @if (step.done) { <mat-icon>check</mat-icon> }
                        </span>
                        <span class="od-mini-label">{{ step.label }}@if (step.done) {<span class="sr-only"> (terminé)</span>}@if (step.current) {<span class="sr-only"> (en cours)</span>}</span>
                        @if (step.date) { <time class="od-mini-date" [attr.datetime]="step.date">{{ step.date | date:'dd/MM HH:mm' }}</time> }
                      </li>
                    }
                  </ol>

                  @if (parcel.vo.status === 'cancelled') {
                    <p class="od-parcel-cancel">
                      <mat-icon aria-hidden="true">info</mat-icon>
                      <span>
                        Colis annulé{{ parcel.vo.cancelledAt ? ' le ' + (parcel.vo.cancelledAt | date:'dd/MM/yyyy') : '' }}.
                        @if (parcel.vo.cancelReason) { Motif : « {{ parcel.vo.cancelReason }} » }
                      </span>
                    </p>
                  }

                  <ul class="od-items" role="list" [attr.aria-label]="'Articles du colis ' + parcel.vo.number">
                    @for (item of parcel.items; track item.id) {
                      <li>
                        <a class="od-thumb" [routerLink]="['/products', item.productId]" tabindex="-1" aria-hidden="true">
                          @if (item.image) { <img [appThumb]="item.image" alt="" loading="lazy" width="64" height="64"> }
                          @else { <mat-icon>image_not_supported</mat-icon> }
                        </a>
                        <div class="od-item-body">
                          <a class="od-item-name" [routerLink]="['/products', item.productId]">{{ item.name }}</a>
                          <p class="od-item-meta">{{ item.quantity }} {{ item.unit }} × {{ item.price | number:'1.0-0' }} FCFA</p>
                        </div>
                        <span class="od-item-total">{{ item.total | number:'1.0-0' }} FCFA</span>
                      </li>
                    }
                  </ul>
                  <p class="od-parcel-sub">Sous-total du colis : <strong>{{ parcel.vo.subtotal | number:'1.0-0' }} FCFA</strong></p>
                </article></li>
              }
            </ul>
          </section>
        } @else {
        <!-- Articles -->
        <section class="card" aria-labelledby="od-items">
          <h2 id="od-items" class="od-h2">Articles ({{ order.items.length }})</h2>
          <ul class="od-items" role="list">
            @for (item of order.items; track $index) {
              <li>
                <a class="od-thumb" [routerLink]="['/products', item.productId]" tabindex="-1" aria-hidden="true">
                  @if (item.image) { <img [appThumb]="item.image" alt="" loading="lazy" width="64" height="64"> }
                  @else { <mat-icon>image_not_supported</mat-icon> }
                </a>
                <div class="od-item-body">
                  <a class="od-item-name" [routerLink]="['/products', item.productId]">{{ item.name }}</a>
                  <p class="od-item-meta">{{ item.quantity }} {{ item.unit }} × {{ item.price | number:'1.0-0' }} FCFA</p>
                </div>
                <span class="od-item-total">{{ item.total | number:'1.0-0' }} FCFA</span>
              </li>
            }
          </ul>
        </section>
        }
      </div>

      <div class="od-col">
        @if (cancelPanelOpen() && canCancel()) {
          <section class="card od-cancel no-print animate-in" aria-labelledby="od-cancel">
            <h2 id="od-cancel" class="od-h2">Annuler la commande</h2>
            <mat-form-field appearance="outline" class="od-fw">
              <mat-label>Motif (facultatif)</mat-label>
              <textarea matInput [formControl]="cancelReason" rows="2" maxlength="500"></textarea>
            </mat-form-field>
            <div class="od-row-actions">
              <button type="button" class="btn btn-outline" (click)="cancelPanelOpen.set(false)">Fermer</button>
              <button type="button" class="btn btn-danger" (click)="cancelOrder()" [disabled]="cancelling()">
                {{ cancelling() ? 'Annulation…' : 'Annuler la commande' }}
              </button>
            </div>
          </section>
        }

        <!-- Paiement -->
        <section class="card" aria-labelledby="od-pay">
          <h2 id="od-pay" class="od-h2">Paiement</h2>
          <dl class="od-dl">
            <div><dt>Mode</dt><dd>{{ paymentMethodLabels[order.paymentMethod] }}</dd></div>
            <div><dt>Statut</dt><dd><span class="badge" [attr.data-tone]="order.paymentStatus">{{ paymentStatusLabels[order.paymentStatus] }}</span></dd></div>
            <div><dt>Sous-total</dt><dd>{{ order.subtotal | number:'1.0-0' }} FCFA</dd></div>
            <div><dt>Livraison</dt><dd>{{ order.shippingCost === 0 ? 'Offerte' : (order.shippingCost | number:'1.0-0') + ' FCFA' }}</dd></div>
            @if (order.discount) { <div><dt>Réduction</dt><dd class="od-ok">-{{ order.discount | number:'1.0-0' }} FCFA</dd></div> }
            @if (order.tax) { <div><dt>Taxes</dt><dd>{{ order.tax | number:'1.0-0' }} FCFA</dd></div> }
            <div class="od-total"><dt>Total</dt><dd class="price">{{ order.total | number:'1.0-0' }}<span class="currency">FCFA</span></dd></div>
          </dl>

          @if (cashParcels().length) {
            <!-- Paiement à la livraison : montant à préparer, colis par colis -->
            <div class="od-refund" data-tone="success" style="margin: var(--space-4) 0 0">
              <mat-icon aria-hidden="true">payments</mat-icon>
              <div>
              <strong>Espèces à remettre au livreur</strong>
              <ul class="od-cash-list" role="list">
                @for (vo of cashParcels(); track vo.id) {
                  <li>
                    @if (isMultiShop()) { <span>{{ vo.shopName || 'Boutique' }} · colis {{ vo.number }} : </span> }
                    @if (vo.cashCollectedAt) {
                      <span class="od-ok">{{ (vo.cashCollectedAmount ?? vo.cashDue) | number:'1.0-0' }} FCFA remis le {{ vo.cashCollectedAt | date:'dd/MM/yyyy' }}</span>
                    } @else {
                      <strong>{{ vo.cashDue | number:'1.0-0' }} FCFA</strong>
                    }
                  </li>
                }
              </ul>
              @if (cashStillDue() > 0) {
                <p class="od-muted">Préparez l'appoint si possible : le livreur n'a pas toujours de monnaie.</p>
              }
              </div>
            </div>
          }

          @if (canPay()) {
            <div class="no-print od-pay">
              @if (!payPanelOpen()) {
                <button type="button" class="btn btn-primary btn-lg btn-block" (click)="payPanelOpen.set(true)">
                  <mat-icon aria-hidden="true">smartphone</mat-icon> Payer maintenant
                </button>
              } @else {
                <app-payment-flow
                  [orderId]="order.id"
                  [method]="order.paymentMethod"
                  [methodInfo]="methodInfo()"
                  [amount]="order.total"
                  [initialPhone]="order.shippingAddress.phone"
                  [autoStart]="methodInfo()?.requiresPhone === false"
                  (succeeded)="onPaid()">
                </app-payment-flow>
              }
            </div>
          }

          @if (payments().length) {
            <h3 class="od-h3">Historique des paiements</h3>
            <ul class="od-payments" role="list">
              @for (payment of payments(); track payment.id) {
                <li>
                  <div>
                    <p class="od-ref">{{ payment.reference }}</p>
                    <p class="od-muted">{{ payment.createdAt | date:'dd/MM/yyyy HH:mm' }} · {{ paymentMethodLabels[payment.method] }}</p>
                    @if (payment.failureReason) { <p class="od-err">{{ payment.failureReason }}</p> }
                  </div>
                  <div class="od-pay-right">
                    <strong>{{ payment.amount | number:'1.0-0' }} FCFA</strong>
                    <span class="badge" [attr.data-tone]="payment.status">{{ paymentStateLabels[payment.status] }}</span>
                  </div>
                </li>
              }
            </ul>
          }
        </section>

        <!-- Adresse -->
        <section class="card" aria-labelledby="od-addr">
          <h2 id="od-addr" class="od-h2">Livraison</h2>
          <address class="od-addr">
            <strong>{{ order.shippingAddress.fullName }}</strong>
            <span>{{ order.shippingAddress.street }}</span>
            <span>{{ order.shippingAddress.city }}, {{ order.shippingAddress.region }}</span>
            @if (order.shippingAddress.country) { <span>{{ order.shippingAddress.country }}</span> }
            @if (order.shippingAddress.phone) {
              <a [href]="'tel:' + order.shippingAddress.phone"><mat-icon aria-hidden="true">phone</mat-icon> {{ order.shippingAddress.phone }}</a>
            }
          </address>
          @if (order.notes) { <p class="od-muted od-notes">« {{ order.notes }} »</p> }
        </section>
      </div>
    </div>
  }
</div>
  `,
  styles: [`
.od-back { display: inline-flex; align-items: center; gap: var(--space-1); min-height: var(--tap-target); margin-bottom: var(--space-2); font-size: var(--text-sm); font-weight: 500; color: var(--text-secondary); }
.od-back mat-icon { font-size: 18px; width: 18px; height: 18px; }
.od-head h1 { overflow-wrap: anywhere; }
.od-head .eyebrow { margin: 0; }
.od-head .page-subtitle { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-2); }
.od-actions { display: flex; flex-wrap: wrap; gap: var(--space-2); }
.od-danger { color: var(--danger); }
.od-sk-title { display: block; width: 50%; height: 32px; margin-bottom: var(--space-5); }
.od-sk { display: block; height: 16px; margin-bottom: var(--space-3); }
.od-sk.short { width: 40%; }

.od-body, .od-col { display: grid; gap: var(--space-5); align-content: start; }
.od-h2 { font-size: var(--text-lg); margin-bottom: var(--space-4); }
.od-h3 { font-size: var(--text-base); margin: var(--space-5) 0 var(--space-2); }
p { margin: 0; }

/* Frise : verticale (mobile) */
.od-tl { --node: 32px; list-style: none; margin: 0; padding: 0; display: grid; }
.od-tl li { position: relative; display: grid; grid-template-columns: var(--node) 1fr; gap: var(--space-3); padding-bottom: var(--space-5); }
.od-tl li:last-child { padding-bottom: 0; }
.od-tl li:not(:last-child)::after { content: ''; position: absolute; left: calc(var(--node) / 2 - 1px); top: var(--node); bottom: 0; width: 2px; background: var(--border); }
.od-tl li.is-past:not(:last-child)::after { background: var(--primary); }
.od-node { display: grid; place-items: center; width: var(--node); height: var(--node); border-radius: 50%; background: var(--surface-muted); color: var(--text-muted); position: relative; z-index: 1; }
.od-node mat-icon { font-size: 18px; width: 18px; height: 18px; }
.is-past .od-node { background: var(--primary-soft); color: var(--primary-strong); }
.is-now .od-node { background: var(--primary); color: var(--on-primary); box-shadow: var(--focus-ring); }
.is-stop .od-node { background: var(--danger-soft); color: var(--danger); }
.od-step-name { font-weight: 600; color: var(--text-secondary); }
.is-past .od-step-name, .is-now .od-step-name, .is-stop .od-step-name { color: var(--text); }
.od-step-date { font-size: var(--text-xs); color: var(--text-muted); }
.od-step-desc { font-size: var(--text-sm); color: var(--text-secondary); }
.od-note { display: flex; align-items: center; gap: var(--space-2); margin-top: var(--space-4); padding: var(--space-3); border-radius: var(--radius-md); background: var(--primary-tint); color: var(--primary-strong); font-size: var(--text-sm); font-weight: 600; }
.od-note mat-icon { font-size: 20px; width: 20px; height: 20px; flex-shrink: 0; }

.od-items { list-style: none; margin: 0; padding: 0; }
.od-items li { display: grid; grid-template-columns: 56px minmax(0, 1fr) auto; gap: var(--space-3); align-items: center; padding: var(--space-3) 0; }
.od-items li + li { border-top: 1px solid var(--border); }
.od-thumb { display: grid; place-items: center; width: 56px; height: 56px; border-radius: var(--radius-md); overflow: hidden; background: var(--surface-muted); color: var(--text-muted); }
.od-thumb img { width: 100%; height: 100%; object-fit: cover; }
.od-item-name { font-weight: 600; color: var(--text); }
.od-item-name:hover { color: var(--primary); }
.od-item-meta, .od-muted { font-size: var(--text-sm); color: var(--text-muted); }
.od-item-total { font-weight: 700; white-space: nowrap; }

.od-dl { margin: 0; display: grid; gap: var(--space-2); }
.od-dl div { display: flex; justify-content: space-between; align-items: center; gap: var(--space-3); font-size: var(--text-sm); }
.od-dl dt { color: var(--text-secondary); }
.od-dl dd { margin: 0; font-weight: 600; text-align: right; }
.od-ok { color: var(--success); }
.od-total { margin-top: var(--space-2); padding-top: var(--space-3); border-top: 1px solid var(--border); }
.od-total dt { color: var(--text); font-weight: 700; font-size: var(--text-base); }
.od-total dd { font-size: var(--text-2xl); }
.badge[data-tone='paid'], .badge[data-tone='succeeded'] { background: var(--success-soft); color: var(--success); }
.badge[data-tone='pending'], .badge[data-tone='awaiting_confirmation'] { background: var(--warning-soft); color: var(--warning); }
.badge[data-tone='failed'] { background: var(--danger-soft); color: var(--danger); }
.od-pay { margin-top: var(--space-4); }
.od-payments { list-style: none; margin: 0; padding: 0; }
.od-payments li { display: flex; justify-content: space-between; gap: var(--space-3); padding: var(--space-3) 0; font-size: var(--text-sm); }
.od-payments li + li { border-top: 1px solid var(--border); }
.od-ref { font-weight: 600; overflow-wrap: anywhere; }
.od-err { color: var(--danger); font-size: var(--text-sm); }
.od-pay-right { display: flex; flex-direction: column; align-items: flex-end; gap: var(--space-1); flex-shrink: 0; }

.od-addr { display: flex; flex-direction: column; gap: 2px; font-style: normal; font-size: var(--text-sm); color: var(--text-secondary); }
.od-addr strong { color: var(--text); font-size: var(--text-base); }
.od-addr a { display: inline-flex; align-items: center; gap: var(--space-1); min-height: var(--tap-target); font-weight: 600; }
.od-addr a mat-icon { font-size: 18px; width: 18px; height: 18px; }
.od-notes { margin-top: var(--space-2); font-style: italic; }
.od-fw { width: 100%; }
.od-row-actions { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: var(--space-2); }

/* Remboursement dû */
.od-refund[data-tone='success'] { border-left-color: var(--success); }
.od-refund[data-tone='danger'] { border-left-color: var(--danger); }
.od-refund { display: flex; align-items: flex-start; gap: var(--space-3); margin-bottom: var(--space-5); padding: var(--space-3) var(--space-4); border: 1px solid var(--border); border-left: 4px solid var(--info); border-radius: var(--radius-md); background: var(--info-soft); color: var(--text-secondary); font-size: var(--text-sm); }
.od-refund > .mat-icon { flex-shrink: 0; color: var(--info); }
.od-refund strong { display: block; color: var(--text); }
.od-track-hint { margin: calc(var(--space-2) * -1) 0 var(--space-4); }

/* Colis (multi-boutiques) */
.od-parcels { list-style: none; margin: 0; padding: 0; display: grid; gap: var(--space-4); }
.od-parcel { display: grid; gap: var(--space-3); padding: var(--space-4); border: 1px solid var(--border); border-radius: var(--radius-lg); background: var(--surface); }
.od-parcel-head { display: flex; flex-wrap: wrap; align-items: flex-start; justify-content: space-between; gap: var(--space-2); }
.od-parcel-id { min-width: 0; }
.od-parcel-shop { display: flex; align-items: center; gap: var(--space-2); margin: 0; font-size: var(--text-base); overflow-wrap: anywhere; }
.od-parcel-shop mat-icon { font-size: 20px; width: 20px; height: 20px; color: var(--primary); flex-shrink: 0; }
.od-cash-list { margin: 4px 0 0; padding: 0; list-style: none; }
.od-parcel-cancel { display: flex; gap: var(--space-2); align-items: flex-start; padding: var(--space-2) var(--space-3); border-radius: var(--radius-md); background: var(--danger-soft); color: var(--text); font-size: var(--text-sm); }
.od-parcel-cancel mat-icon { font-size: 18px; width: 18px; height: 18px; color: var(--danger); flex-shrink: 0; }
.od-parcel-sub { font-size: var(--text-sm); color: var(--text-secondary); text-align: right; }
.od-parcel .od-items li:first-child { border-top: 1px solid var(--border); }
.od-mini { list-style: none; margin: 0; padding: 0; display: grid; gap: var(--space-2); }
.od-mini li { display: grid; grid-template-columns: 20px minmax(0, 1fr) auto; align-items: center; gap: var(--space-2); font-size: var(--text-sm); color: var(--text-muted); }
.od-mini-dot { display: grid; place-items: center; width: 20px; height: 20px; border-radius: 50%; border: 2px solid var(--border-strong); background: var(--surface); }
.od-mini-dot mat-icon { font-size: 14px; width: 14px; height: 14px; }
.od-mini li.is-done { color: var(--text); }
.od-mini li.is-done .od-mini-dot { border-color: var(--primary); background: var(--primary); color: var(--on-primary); }
.od-mini li.is-now { color: var(--text); font-weight: 600; }
.od-mini li.is-now .od-mini-dot { border-color: var(--primary); box-shadow: var(--focus-ring); }
.od-mini-date { font-size: var(--text-xs); color: var(--text-muted); font-variant-numeric: tabular-nums; }

/* Frise horizontale (desktop) */
@media (min-width: 768px) {
  .od-tl { grid-auto-flow: column; grid-auto-columns: minmax(0, 1fr); }
  .od-tl li { grid-template-columns: 1fr; justify-items: center; align-content: start; text-align: center; gap: var(--space-2); padding: 0 var(--space-1); }
  .od-tl li:not(:last-child)::after { left: calc(50% + var(--node) / 2 + 4px); right: calc(-50% + var(--node) / 2 + 4px); top: calc(var(--node) / 2 - 1px); bottom: auto; width: auto; height: 2px; }
}
@media (min-width: 1024px) {
  .od-body { grid-template-columns: minmax(0, 1fr) 360px; gap: var(--space-6); }
}
@media print {
  .od-body { grid-template-columns: 1fr; }
  .card { box-shadow: none; break-inside: avoid; }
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
  readonly parcelLabels = PARCEL_STATUS_LABELS;
  readonly paymentMethodLabels = PAYMENT_METHOD_LABELS;
  readonly paymentStatusLabels = PAYMENT_STATUS_LABELS;

  /** Colis payés en espèces à la livraison (champ `cashDue` de l'API), annulés exclus. */
  readonly cashParcels = computed(() => {
    const order = this.order();
    if (!order || order.paymentMethod !== PaymentMethod.CASH_ON_DELIVERY) return [];
    return (order.vendorOrders ?? []).filter(vo => vo.cashDue != null && vo.status !== OrderStatus.CANCELLED);
  });
  readonly cashStillDue = computed(() =>
    this.cashParcels().filter(vo => !vo.cashCollectedAt).reduce((sum, vo) => sum + (vo.cashDue ?? 0), 0)
  );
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

  /** Commande répartie entre plusieurs boutiques : un colis par boutique. */
  readonly isMultiShop = computed(() => (this.order()?.vendorOrders?.length ?? 0) > 1);

  readonly summary = computed(() => {
    const order = this.order();
    return order ? parcelSummary(order) : null;
  });

  readonly parcels = computed(() => {
    const order = this.order();
    if (!order) return [];
    return (order.vendorOrders ?? []).map(vo => ({ vo, items: itemsOfParcel(order, vo), steps: parcelSteps(vo) }));
  });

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
    this.readPaymentReturn();
  }

  /** Retour de Wave : `?payment=success|error` sur l'URL du détail (contrat back PR 2). */
  readonly paymentReturn = signal<'success' | 'error' | null>(null);
  private returnWatch: Subscription | null = null;

  dismissPaymentReturn(): void {
    this.paymentReturn.set(null);
    this.returnWatch?.unsubscribe();
  }

  /**
   * Lit `?payment=` puis le retire de l'URL (un rechargement ne réaffiche pas le bandeau).
   * Succès : on relit la commande toutes les 4 s (1 min au plus) jusqu'au statut « payée »,
   * le webhook Wave pouvant arriver après la redirection. Échec : panneau de paiement ouvert.
   */
  private readPaymentReturn(): void {
    const value = this.route.snapshot.queryParamMap.get('payment');
    if (value !== 'success' && value !== 'error') return;
    this.paymentReturn.set(value);
    this.router.navigate([], { relativeTo: this.route, queryParams: { payment: null }, queryParamsHandling: 'merge', replaceUrl: true });
    if (value === 'error') {
      this.payPanelOpen.set(true);
      return;
    }
    this.returnWatch?.unsubscribe();
    this.returnWatch = timer(4_000, 4_000).pipe(
      take(15),
      takeWhile(() => this.order()?.paymentStatus !== 'paid'),
      switchMap(() => this.orderService.getOrder(this.orderId).pipe(catchError(() => EMPTY))),
      takeUntilDestroyed(this.destroyRef)
    ).subscribe(order => {
      this.order.set(order);
      if (order.paymentStatus === 'paid') this.loadPayments(order.id);
    });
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
