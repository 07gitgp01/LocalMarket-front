import { Component, DestroyRef, OnInit, computed, effect, inject, signal } from '@angular/core';
import { takeUntilDestroyed, toObservable, toSignal } from '@angular/core/rxjs-interop';
import { CommonModule } from '@angular/common';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { HttpErrorResponse } from '@angular/common/http';
import { catchError, combineLatest, debounceTime, forkJoin, map, of, startWith, switchMap, tap } from 'rxjs';
import { MatStepperModule } from '@angular/material/stepper';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatButtonModule } from '@angular/material/button';
import { MatRadioModule } from '@angular/material/radio';
import { MatSelectModule } from '@angular/material/select';
import { MatIconModule } from '@angular/material/icon';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';

import { AuthService } from '@core/services/auth.service';
import { CartService } from '@core/services/cart.service';
import { OrderService } from '@core/services/order.service';
import { PaymentService } from '@core/services/payment.service';
import { RegionService } from '@core/services/region.service';
import { UserService } from '@core/services/user.service';
import { NetworkService } from '@core/services/network.service';
import { apiErrorCode, apiErrorMessage } from '@core/interceptors/http.interceptor';
import {
    DeliveryMethod,
    Order,
    PAYMENT_METHOD_LABELS,
    PaymentMethod,
    PaymentMethodInfo,
    ShippingAddress,
    ShippingQuote
} from '@shared/models/order.model';
import { Address } from '@shared/models/user.model';
import { Region } from '@shared/models/region.model';
import { PHONE_PATTERN, PaymentFlowComponent } from '@shared/components/payment-flow/payment-flow.component';
import { ThumbDirective } from '@shared/utils/thumb.directive';

interface DeliveryOption {
    code: DeliveryMethod;
    label: string;
    icon: string;
    iconClass: string;
    tag?: { label: string; cls: string };
}

const DELIVERY_OPTIONS: DeliveryOption[] = [
    { code: 'standard', label: 'Livraison standard', icon: 'local_shipping', iconClass: '' },
    { code: 'express', label: 'Express', icon: 'bolt', iconClass: '', tag: { label: 'Rapide', cls: 'badge-accent' } },
    { code: 'pickup', label: 'Retrait en point relais', icon: 'store', iconClass: '', tag: { label: 'Économique', cls: 'badge-success' } }
];

interface StockIssue {
    productId: number;
    name: string;
    message: string;
}

@Component({
    selector: 'app-checkout',
    standalone: true,
    imports: [
        ThumbDirective,
        CommonModule, RouterLink, ReactiveFormsModule, MatStepperModule, MatFormFieldModule,
        MatInputModule, MatButtonModule, MatRadioModule, MatSelectModule, MatCheckboxModule,
        MatIconModule, MatProgressSpinnerModule,
        PaymentFlowComponent
    ],
    template: `
<div class="container page-content co-page">

  <header class="page-header co-head">
    <div>
      <a routerLink="/cart" class="co-back"><mat-icon aria-hidden="true">arrow_back</mat-icon> Panier</a>
      <p class="eyebrow flex m-0">Commande sécurisée</p>
      <h1>Finaliser la commande</h1>
    </div>
  </header>

  <!-- Indicateur d'étapes -->
  <nav class="co-steps" aria-label="Étapes de la commande">
    <ol>
      @for (s of steps; track s; let i = $index) {
        <li [class.is-done]="stepper.selectedIndex > i" [class.is-current]="stepper.selectedIndex === i"
            [attr.aria-current]="stepper.selectedIndex === i ? 'step' : null">
          <span class="co-step-num">
            @if (stepper.selectedIndex > i) { <mat-icon aria-hidden="true">check</mat-icon><span class="sr-only">Terminé :</span> }
            @else { {{ i + 1 }} }
          </span>
          <span class="co-step-lbl">{{ s }}</span>
        </li>
      }
    </ol>
    <p class="co-step-now" aria-live="polite">Étape {{ stepper.selectedIndex + 1 }} sur {{ steps.length }} · <strong>{{ steps[stepper.selectedIndex] }}</strong></p>
  </nav>

  <div class="co-body">
    <div class="co-main">
      <mat-stepper linear #stepper class="co-stepper" (selectionChange)="onStepChange()">

        <!-- 1. Adresse -->
        <mat-step [stepControl]="addressForm" [editable]="!placedOrder()">
          <ng-template matStepLabel>Adresse</ng-template>
          <form [formGroup]="addressForm" class="card co-card">
            <h2 class="co-title"><mat-icon aria-hidden="true">location_on</mat-icon> Adresse de livraison</h2>

            @if (addressesLoading()) {
              <div class="co-opts" aria-busy="true" aria-label="Chargement de vos adresses">
                <span class="skeleton co-sk"></span><span class="skeleton co-sk"></span>
              </div>
            } @else {
              <mat-radio-group formControlName="choice" class="co-opts" aria-label="Adresse de livraison">
                @for (address of addresses(); track address.id) {
                  <label class="co-opt" [class.is-selected]="addressForm.controls.choice.value === address.id">
                    <mat-radio-button [value]="address.id"></mat-radio-button>
                    <span class="co-opt-txt">
                      <span class="co-opt-name">
                        {{ address.label || 'Adresse' }}
                        @if (address.isDefault) { <span class="badge badge-primary">Par défaut</span> }
                      </span>
                      <span class="co-opt-desc">{{ address.fullName || fullUserName() }} · {{ address.phone || userPhone() }}</span>
                      <span class="co-opt-desc">{{ address.street }}, {{ address.city }} ({{ address.region }})</span>
                    </span>
                  </label>
                }
                <label class="co-opt" [class.is-selected]="addressForm.controls.choice.value === 'new'">
                  <mat-radio-button value="new"></mat-radio-button>
                  <span class="co-opt-txt">
                    <span class="co-opt-name"><mat-icon aria-hidden="true">add_location_alt</mat-icon> Nouvelle adresse</span>
                    <span class="co-opt-desc">Saisir une autre adresse de livraison</span>
                  </span>
                </label>
              </mat-radio-group>
            }

            @if (addressForm.controls.choice.value === 'new') {
              <div formGroupName="newAddress" class="co-new animate-in">
                <div class="co-f2">
                  <mat-form-field appearance="outline">
                    <mat-label>Nom complet</mat-label>
                    <input matInput formControlName="fullName" autocomplete="name" required>
                  </mat-form-field>
                  <mat-form-field appearance="outline">
                    <mat-label>Téléphone</mat-label>
                    <input matInput type="tel" inputmode="tel" formControlName="phone" autocomplete="tel" required placeholder="+226 70 00 00 00">
                    <mat-error>Numéro invalide (8 à 20 chiffres)</mat-error>
                  </mat-form-field>
                </div>
                <mat-form-field appearance="outline" class="co-fw">
                  <mat-label>Quartier / Secteur / Rue</mat-label>
                  <textarea matInput formControlName="street" rows="2" required autocomplete="street-address"
                            placeholder="Ex : Patte d'oie, Secteur 15, face à la pharmacie…"></textarea>
                  <mat-hint>Des repères facilitent la livraison</mat-hint>
                </mat-form-field>
                <div class="co-f2">
                  <mat-form-field appearance="outline">
                    <mat-label>Ville</mat-label>
                    <input matInput formControlName="city" autocomplete="address-level2" required>
                  </mat-form-field>
                  <mat-form-field appearance="outline">
                    <mat-label>Région</mat-label>
                    <mat-select formControlName="region" required>
                      @for (region of regions(); track region.name) {
                        <mat-option [value]="region.name">{{ region.name }} ({{ region.capital }})</mat-option>
                      }
                    </mat-select>
                  </mat-form-field>
                </div>
                <mat-checkbox formControlName="saveToBook">Enregistrer dans mon carnet d'adresses</mat-checkbox>
              </div>
            }

            <div class="co-actions">
              <button type="button" class="btn btn-primary btn-lg" matStepperNext [disabled]="addressForm.invalid">
                Continuer <mat-icon aria-hidden="true">arrow_forward</mat-icon>
              </button>
            </div>
          </form>
        </mat-step>

        <!-- 2. Livraison -->
        <mat-step [stepControl]="deliveryForm" [editable]="!placedOrder()">
          <ng-template matStepLabel>Livraison</ng-template>
          <form [formGroup]="deliveryForm" class="card co-card">
            <h2 class="co-title"><mat-icon aria-hidden="true">local_shipping</mat-icon> Mode de livraison</h2>
            <p class="co-sub">Livraison en {{ selectedRegion() || 'Burkina Faso' }}</p>

            <mat-radio-group formControlName="method" class="co-opts" aria-label="Mode de livraison">
              @for (option of deliveryOptions; track option.code) {
                <label class="co-opt" [class.is-selected]="deliveryForm.controls.method.value === option.code">
                  <mat-radio-button [value]="option.code"></mat-radio-button>
                  <span class="co-ic" aria-hidden="true"><mat-icon>{{ option.icon }}</mat-icon></span>
                  <span class="co-opt-txt">
                    <span class="co-opt-name">
                      {{ option.label }}
                      @if (option.tag) { <span class="badge" [ngClass]="option.tag.cls">{{ option.tag.label }}</span> }
                    </span>
                    @if (quotes()?.[option.code]; as q) {
                      <span class="co-opt-desc">Délai estimé : {{ q.estimatedDays }} jour{{ q.estimatedDays > 1 ? 's' : '' }}</span>
                    }
                  </span>
                  <span class="co-cost" [class.is-free]="quotes()?.[option.code]?.shippingCost === 0">
                    @if (quotes()?.[option.code]; as q) { {{ q.shippingCost === 0 ? 'Offerte' : (q.shippingCost | number:'1.0-0') + ' FCFA' }} }
                    @else { <span class="skeleton co-sk-cost"></span> }
                  </span>
                </label>
              }
            </mat-radio-group>

            @if (freeShippingThreshold(); as threshold) {
              <p class="co-hint"><mat-icon aria-hidden="true">info</mat-icon>
                Livraison standard offerte dès {{ threshold | number:'1.0-0' }} FCFA d'achat.</p>
            }

            <div class="co-actions">
              <button type="button" class="btn btn-outline btn-lg" matStepperPrevious><mat-icon aria-hidden="true">arrow_back</mat-icon> Retour</button>
              <button type="button" class="btn btn-primary btn-lg" matStepperNext>Continuer <mat-icon aria-hidden="true">arrow_forward</mat-icon></button>
            </div>
          </form>
        </mat-step>

        <!-- 3. Paiement -->
        <mat-step [stepControl]="paymentForm" [editable]="!placedOrder()">
          <ng-template matStepLabel>Paiement</ng-template>
          <form [formGroup]="paymentForm" class="card co-card">
            <h2 class="co-title"><mat-icon aria-hidden="true">account_balance_wallet</mat-icon> Moyen de paiement</h2>

            @if (methodsLoading()) {
              <div class="co-opts" aria-busy="true" aria-label="Chargement des moyens de paiement">
                <span class="skeleton co-sk"></span><span class="skeleton co-sk"></span><span class="skeleton co-sk"></span>
              </div>
            }

            <mat-radio-group formControlName="method" class="co-opts" aria-label="Moyen de paiement">
              @for (method of availableMethods(); track method.code) {
                <label class="co-opt" [class.is-selected]="paymentForm.controls.method.value === method.code">
                  <mat-radio-button [value]="method.code"></mat-radio-button>
                  <span class="op" [attr.data-op]="method.code" aria-hidden="true">
                    @switch (method.code) {
                      @case ('orange_money') { OM }
                      @case ('moov_money') { Moov }
                      @case ('wave') { Wave }
                      @case ('cash_on_delivery') { <mat-icon>payments</mat-icon> }
                      @default { <mat-icon>credit_card</mat-icon> }
                    }
                  </span>
                  <span class="co-opt-txt">
                    <span class="co-opt-name">{{ method.label }}</span>
                    <span class="co-opt-desc">{{ method.description }}</span>
                  </span>
                </label>
              }
            </mat-radio-group>
            @if (unavailableMethodsLabel(); as soon) {
              <p class="co-soon"><mat-icon aria-hidden="true">schedule</mat-icon> Bientôt disponible : {{ soon }}</p>
            }
            @if (!methodsLoading() && !availableMethods().length) {
              <p class="co-alert" role="alert">Impossible de charger les moyens de paiement. Vérifiez votre connexion puis rechargez la page.</p>
            }

            @if (selectedMethodInfo()?.requiresPhone) {
              <mat-form-field appearance="outline" class="co-fw co-phone animate-in">
                <mat-label>Numéro {{ selectedMethodInfo()?.label }}</mat-label>
                <input matInput type="tel" inputmode="tel" formControlName="phone" autocomplete="tel" placeholder="+226 70 00 00 00">
                <mat-hint>Ce numéro recevra la demande de paiement</mat-hint>
                <mat-error>Numéro invalide (8 à 20 chiffres)</mat-error>
              </mat-form-field>
            }

            <div class="co-actions">
              <button type="button" class="btn btn-outline btn-lg" matStepperPrevious><mat-icon aria-hidden="true">arrow_back</mat-icon> Retour</button>
              <button type="button" class="btn btn-primary btn-lg" matStepperNext [disabled]="paymentForm.invalid">Continuer <mat-icon aria-hidden="true">arrow_forward</mat-icon></button>
            </div>
          </form>
        </mat-step>

        <!-- 4. Récapitulatif -->
        <mat-step>
          <ng-template matStepLabel>Récapitulatif</ng-template>
          <div class="card co-card">
            <h2 class="co-title"><mat-icon aria-hidden="true">fact_check</mat-icon>
              {{ placedOrder() ? 'Commande ' + placedOrder()!.orderNumber : 'Vérifiez votre commande' }}</h2>
            <p class="co-sub">{{ placedOrder() ? 'Votre commande est enregistrée. Il reste à régler le paiement.' : 'Tout est correct ? Confirmez pour passer commande.' }}</p>

            <dl class="co-review">
              <div>
                <dt><mat-icon aria-hidden="true">location_on</mat-icon> Livraison à</dt>
                <dd>
                  @if (shippingAddress(); as address) {
                    <strong>{{ address.fullName }}</strong>
                    <span>{{ address.street }}, {{ address.city }} ({{ address.region }})</span>
                    <span>{{ address.phone }}</span>
                  }
                </dd>
                @if (!placedOrder()) { <button type="button" class="btn btn-ghost btn-sm" (click)="stepper.selectedIndex = 0">Modifier</button> }
              </div>
              <div>
                <dt><mat-icon aria-hidden="true">local_shipping</mat-icon> Mode</dt>
                <dd><strong>{{ deliveryLabel() }}</strong></dd>
                @if (!placedOrder()) { <button type="button" class="btn btn-ghost btn-sm" (click)="stepper.selectedIndex = 1">Modifier</button> }
              </div>
              <div>
                <dt><mat-icon aria-hidden="true">account_balance_wallet</mat-icon> Paiement</dt>
                <dd>
                  <strong>{{ paymentLabel() }}</strong>
                  @if (selectedMethodInfo()?.requiresPhone) { <span>{{ paymentForm.controls.phone.value }}</span> }
                </dd>
                @if (!placedOrder()) { <button type="button" class="btn btn-ghost btn-sm" (click)="stepper.selectedIndex = 2">Modifier</button> }
              </div>
            </dl>

            @if (!placedOrder()) {
              <mat-form-field appearance="outline" class="co-fw">
                <mat-label>Note pour la livraison (facultatif)</mat-label>
                <textarea matInput [formControl]="notes" rows="2" maxlength="1000"></textarea>
              </mat-form-field>

              <div aria-live="polite">
                @if (stockIssues().length) {
                  <div class="co-alert" role="alert">
                    <p class="co-alert-title"><mat-icon aria-hidden="true">inventory</mat-icon> Certains articles ne peuvent pas être commandés</p>
                    <ul>
                      @for (issue of stockIssues(); track issue.productId) { <li><strong>{{ issue.name }}</strong> : {{ issue.message }}</li> }
                    </ul>
                    <a routerLink="/cart" class="btn btn-outline btn-sm">Modifier mon panier</a>
                  </div>
                }
                @if (orderError()) { <p class="co-alert" role="alert">{{ orderError() }}</p> }
                @if (!network.online()) {
                  <p class="co-alert" role="status"><mat-icon aria-hidden="true">cloud_off</mat-icon> Vous êtes hors ligne : la commande pourra être validée dès le retour du réseau.</p>
                }
              </div>

              <p class="co-hint"><mat-icon aria-hidden="true">lock</mat-icon>
                Le montant définitif (prix et livraison) est calculé par le serveur à la validation.</p>

              <div class="co-actions">
                <button type="button" class="btn btn-outline btn-lg" matStepperPrevious><mat-icon aria-hidden="true">arrow_back</mat-icon> Retour</button>
                <button type="button" class="btn btn-accent btn-lg co-confirm" (click)="placeOrder()" [disabled]="placing() || !network.online()" [attr.aria-busy]="placing()">
                  @if (placing()) { <mat-spinner diameter="20" class="co-spin" aria-hidden="true"></mat-spinner> Traitement… }
                  @else {
                    <mat-icon aria-hidden="true">check_circle</mat-icon>
                    {{ (isCashOnDelivery() ? 'Commander' : 'Payer') + ' · ' + (estimatedTotal() | number:'1.0-0') + ' FCFA' }}
                  }
                </button>
              </div>
            } @else {
              @if (placedOrder(); as order) {
                <app-payment-flow
                  [orderId]="order.id"
                  [method]="order.paymentMethod"
                  [methodInfo]="selectedMethodInfo()"
                  [amount]="order.total"
                  [initialPhone]="paymentForm.controls.phone.value"
                  [autoStart]="true"
                  (succeeded)="goToSuccess(order.id)">
                </app-payment-flow>
                <p class="co-hint">
                  Vous pourrez aussi payer plus tard depuis
                  <a [routerLink]="['/orders', order.id]">le détail de la commande</a>.
                </p>
              }
            }
          </div>
        </mat-step>

      </mat-stepper>
    </div>

    <!-- Récapitulatif -->
    <aside class="card co-aside" aria-labelledby="co-aside-title">
      <span class="eyebrow">Récapitulatif</span>
      <h2 id="co-aside-title" class="co-aside-title">
        {{ placedOrder() ? 'Votre commande' : 'Votre panier (' + cartCount() + ')' }}
      </h2>

      @if (placedOrder(); as order) {
        <ul class="co-items" role="list" tabindex="0" aria-label="Articles de la commande">
          @for (item of order.items; track $index) {
            <li>
              <span class="co-thumb">
                @if (item.image) { <img [appThumb]="item.image" alt="" loading="lazy"> }
                <span class="co-qty" [attr.aria-label]="'Quantité ' + item.quantity">{{ item.quantity }}</span>
              </span>
              <span class="co-item-name">{{ item.name }}</span>
              <span class="co-item-price">{{ item.total | number:'1.0-0' }} FCFA</span>
            </li>
          }
        </ul>
        <dl class="co-totals">
          <div><dt>Sous-total</dt><dd>{{ order.subtotal | number:'1.0-0' }} FCFA</dd></div>
          <div><dt>Livraison</dt><dd>{{ order.shippingCost | number:'1.0-0' }} FCFA</dd></div>
          @if (order.discount) { <div><dt>Réduction</dt><dd>-{{ order.discount | number:'1.0-0' }} FCFA</dd></div> }
          @if (order.tax) { <div><dt>Taxes</dt><dd>{{ order.tax | number:'1.0-0' }} FCFA</dd></div> }
          <div class="co-grand"><dt>Total à payer</dt><dd class="price">{{ order.total | number:'1.0-0' }}<span class="currency">FCFA</span></dd></div>
        </dl>
      } @else {
        <ul class="co-items" role="list" tabindex="0" aria-label="Articles de la commande">
          @for (item of cartItems(); track item.id) {
            <li>
              <span class="co-thumb">
                @if (item.product?.images?.[0]; as img) { <img [appThumb]="img" alt="" loading="lazy"> }
                <span class="co-qty" [attr.aria-label]="'Quantité ' + item.quantity">{{ item.quantity }}</span>
              </span>
              <span class="co-item-name">{{ item.product?.name }}</span>
              <span class="co-item-price">{{ (item.product?.price ?? 0) * item.quantity | number:'1.0-0' }} FCFA</span>
            </li>
          }
        </ul>
        <dl class="co-totals">
          <div><dt>Sous-total</dt><dd>{{ subtotal() | number:'1.0-0' }} FCFA</dd></div>
          <div><dt>Livraison</dt><dd>{{ selectedQuote() ? (selectedQuote()!.shippingCost === 0 ? 'Offerte' : (selectedQuote()!.shippingCost | number:'1.0-0') + ' FCFA') : '—' }}</dd></div>
          <div class="co-grand"><dt>Total estimé</dt><dd class="price">{{ estimatedTotal() | number:'1.0-0' }}<span class="currency">FCFA</span></dd></div>
        </dl>
      }

      <ul class="co-trust" role="list">
        <li><mat-icon aria-hidden="true">verified_user</mat-icon> Paiement sécurisé</li>
        <li><mat-icon aria-hidden="true">local_shipping</mat-icon> Livraison suivie</li>
      </ul>
    </aside>
  </div>
</div>
    `,
    styles: [`
.co-head h1 { margin: var(--space-1) 0 0; }
.co-back { display: inline-flex; align-items: center; gap: var(--space-1); min-height: var(--tap-target); font-size: var(--text-sm); color: var(--text-secondary); }
mat-icon, mat-radio-button { flex-shrink: 0; }
.co-back mat-icon, .co-trust mat-icon, .co-soon mat-icon, .co-hint mat-icon, .co-step-num mat-icon, .co-review dt mat-icon { font-size: 18px; width: 18px; height: 18px; }

/* Étapes */
.co-steps { margin-bottom: var(--space-5); }
.co-steps ol { list-style: none; margin: 0; padding: var(--space-3) var(--space-2); display: flex; border: 1px solid var(--border); border-radius: var(--radius-lg); background: var(--surface); }
.co-steps li { flex: 1; position: relative; display: flex; flex-direction: column; align-items: center; gap: var(--space-1); font-size: var(--text-xs); color: var(--text-muted); text-align: center; }
.co-steps li + li::before { content: ''; position: absolute; top: 16px; left: calc(-50% + 22px); right: calc(50% + 22px); height: 2px; background: var(--border); }
.co-steps li.is-done + li::before { background: var(--primary); }
.co-step-num { display: grid; place-items: center; width: 34px; height: 34px; border-radius: 50%; border: 2px solid var(--border-strong); background: var(--surface); font-weight: 700; font-size: var(--text-sm); color: var(--text-secondary); }
.is-done .co-step-num { background: var(--primary-soft); border-color: var(--primary); color: var(--primary-strong); }
.is-current { color: var(--text); font-weight: 600; }
.is-current .co-step-num { background: var(--primary); border-color: var(--primary); color: var(--on-primary); box-shadow: var(--focus-ring); }
.co-step-lbl { display: none; }
.co-step-now { margin: var(--space-3) 0 0; text-align: center; font-size: var(--text-sm); color: var(--text-secondary); }

.co-body { display: grid; gap: var(--space-6); align-items: start; }
/* En-tête natif du mat-stepper masqué (remplacé par l'indicateur ci-dessus) */
:host ::ng-deep .co-stepper .mat-horizontal-stepper-header-container { display: none; }
:host ::ng-deep .co-stepper .mat-horizontal-content-container { padding: 0; }
.co-stepper { background: none; }

.co-card { padding: var(--space-5) var(--space-4); }
.co-title { display: flex; align-items: center; gap: var(--space-2); font-size: var(--text-xl); margin-bottom: var(--space-4); }
.co-title mat-icon { display: grid; place-items: center; width: 40px; height: 40px; border-radius: 50%; background: var(--primary-soft); color: var(--primary-strong); font-size: 22px; }
.co-sub { margin: calc(var(--space-2) * -1) 0 var(--space-4); font-size: var(--text-sm); color: var(--text-secondary); }

/* Cartes radio */
.co-opts { display: grid; gap: var(--space-3); }
.co-opt { display: flex; align-items: center; gap: var(--space-3); min-height: 64px; padding: var(--space-3) var(--space-4) var(--space-3) var(--space-1); border: 1.5px solid var(--border); border-radius: var(--radius-lg); background: var(--surface); cursor: pointer; }
.co-opt:hover { border-color: var(--primary-border); }
.co-opt.is-selected { border-color: var(--primary); background: var(--primary-tint); box-shadow: inset 0 0 0 1px var(--primary); }
.co-opt:has(input:focus-visible) { box-shadow: var(--focus-ring); }
.co-soon { display: flex; align-items: center; gap: var(--space-2); margin: var(--space-3) 0 0; font-size: var(--text-sm); color: var(--text-secondary); }
.co-opt-txt { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 2px; font-size: var(--text-sm); color: var(--text-secondary); overflow-wrap: anywhere; }
.co-opt-name { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-2); font-size: var(--text-base); font-weight: 600; color: var(--text); }
.co-ic, .op { display: none; place-items: center; flex-shrink: 0; width: 44px; height: 44px; border-radius: 50%; background: var(--surface-muted); color: var(--text-secondary); }
.op { display: grid; font-size: var(--text-xs); font-weight: 700; }
.is-selected .co-ic, .op[data-op='cash_on_delivery'] { background: var(--primary-soft); color: var(--primary-strong); }
.op[data-op='orange_money'] { background: var(--accent-soft); color: var(--accent-hover); }
.op[data-op='moov_money'] { background: var(--info-soft); color: var(--info); }
.op[data-op='wave'] { background: var(--status-shipped-bg); color: var(--status-shipped); }
.co-cost { font-weight: 700; white-space: nowrap; }
.co-cost.is-free { color: var(--success); }
.co-sk { display: block; height: 64px; border-radius: var(--radius-lg); }
.co-sk-cost { display: inline-block; width: 56px; height: 14px; }

/* Formulaires */
.co-new { margin-top: var(--space-5); }
.co-f2 { display: grid; gap: 0 var(--space-3); }
.co-f2 mat-form-field, .co-fw { width: 100%; }
.co-phone { margin-top: var(--space-4); }
.co-hint { display: flex; gap: var(--space-2); margin: var(--space-4) 0 0; font-size: var(--text-sm); color: var(--text-secondary); }
.co-hint mat-icon { color: var(--primary); }
.co-actions { display: flex; flex-wrap: wrap-reverse; justify-content: flex-end; gap: var(--space-3); margin-top: var(--space-6); padding-top: var(--space-5); border-top: 1px solid var(--border); }
.co-actions .btn { flex: 1 1 auto; }
.co-spin { --mat-progress-spinner-active-indicator-color: var(--on-primary); }

/* Vérification (étape 4) */
.co-review { margin: 0 0 var(--space-5); border: 1px solid var(--border); border-radius: var(--radius-lg); }
.co-review > div { display: grid; grid-template-columns: 1fr auto; gap: var(--space-1) var(--space-3); padding: var(--space-4); }
.co-review > div + div, .co-totals .co-grand { border-top: 1px solid var(--border); }
.co-review dt { display: flex; align-items: center; gap: var(--space-2); font-size: var(--text-xs); font-weight: 600; text-transform: uppercase; letter-spacing: 0.05em; color: var(--text-muted); }
.co-review dt mat-icon { color: var(--primary); }
.co-review dd { grid-column: 1; margin: 0; display: flex; flex-direction: column; font-size: var(--text-sm); color: var(--text-secondary); }
.co-review dd strong { font-size: var(--text-base); color: var(--text); }
.co-review .btn { grid-column: 2; grid-row: 1 / span 2; align-self: center; }
.co-alert { margin: 0 0 var(--space-4); padding: var(--space-3) var(--space-4); border-radius: var(--radius-md); background: var(--danger-soft); color: var(--danger); font-size: var(--text-sm); }
.co-alert-title { display: flex; gap: var(--space-2); margin: 0; font-weight: 700; }

/* Colonne récapitulatif */
.co-aside-title { font-size: var(--text-xl); margin: var(--space-1) 0 var(--space-4); padding-bottom: var(--space-3); border-bottom: 1px solid var(--border); }
.co-items { list-style: none; margin: 0 0 var(--space-4); padding: 6px 0 0; display: grid; gap: var(--space-3); max-height: 280px; overflow-y: auto; }
.co-items li { display: grid; grid-template-columns: 52px minmax(0, 1fr) auto; align-items: center; gap: var(--space-3); font-size: var(--text-sm); }
.co-thumb { position: relative; width: 52px; height: 52px; border-radius: var(--radius-md); background: var(--surface-muted); }
.co-thumb img { width: 100%; height: 100%; object-fit: cover; border-radius: inherit; }
.co-qty { position: absolute; top: -6px; right: -6px; display: grid; place-items: center; min-width: 20px; height: 20px; padding: 0 4px; border-radius: var(--radius-full); background: var(--text-secondary); color: var(--text-inverse); font-size: 11px; font-weight: 700; }
.co-item-name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.co-item-price { font-weight: 600; white-space: nowrap; }
.co-totals { margin: 0; padding-top: var(--space-4); border-top: 1px solid var(--border); display: grid; gap: var(--space-2); }
.co-totals div { display: flex; justify-content: space-between; align-items: baseline; gap: var(--space-3); font-size: var(--text-sm); color: var(--text-secondary); }
.co-totals dd { margin: 0; font-weight: 600; color: var(--text); }
.co-totals .co-grand { margin-top: var(--space-2); padding-top: var(--space-3); font-weight: 700; color: var(--text); }
.co-totals .co-grand dd { font-size: var(--text-2xl); color: var(--accent); }
.co-grand .currency { color: inherit; }
.co-trust { list-style: none; margin: var(--space-4) 0 0; padding: var(--space-3) var(--space-4); border: 1px solid var(--border); border-radius: var(--radius-md); background: var(--bg); display: grid; gap: var(--space-2); font-size: var(--text-sm); color: var(--text-secondary); }
.co-trust mat-icon { vertical-align: sub; margin-right: var(--space-1); color: var(--primary); }

@media (min-width: 640px) {
  .co-card { padding: var(--space-6); }
  .co-f2 { grid-template-columns: 1fr 1fr; }
  .co-ic { display: grid; }
  .co-actions { justify-content: space-between; }
  .co-actions .btn { flex: 0 0 auto; }
  .co-actions .btn:only-child { margin-left: auto; }
  .co-step-lbl { display: block; }
  .co-step-now { display: none; }
}
@media (min-width: 1024px) {
  .co-body { grid-template-columns: minmax(0, 1fr) 360px; gap: var(--space-8); }
  .co-aside { position: sticky; top: calc(var(--header-height) + var(--space-4)); }
  .co-steps { max-width: 640px; }
}
    `]
})
export class CheckoutComponent implements OnInit {
    private readonly fb = inject(FormBuilder);
    private readonly cartService = inject(CartService);
    private readonly orderService = inject(OrderService);
    private readonly paymentService = inject(PaymentService);
    readonly network = inject(NetworkService);
    private readonly regionService = inject(RegionService);
    private readonly userService = inject(UserService);
    private readonly auth = inject(AuthService);
    private readonly router = inject(Router);
    private readonly destroyRef = inject(DestroyRef);

    readonly steps = ['Adresse', 'Livraison', 'Paiement', 'Récapitulatif'];
    readonly deliveryOptions = DELIVERY_OPTIONS;

    readonly cartItems = this.cartService.cartItems;
    readonly cartCount = this.cartService.itemCount;
    readonly subtotal = this.cartService.totalAmount;

    // --- Formulaires -----------------------------------------------------------
    readonly addressForm = this.fb.nonNullable.group({
        choice: this.fb.nonNullable.control<number | 'new'>('new', Validators.required),
        newAddress: this.fb.nonNullable.group({
            fullName: ['', [Validators.required, Validators.minLength(2), Validators.maxLength(200)]],
            phone: ['', [Validators.required, Validators.pattern(PHONE_PATTERN)]],
            street: ['', [Validators.required, Validators.minLength(2), Validators.maxLength(255)]],
            city: ['', [Validators.required, Validators.minLength(2), Validators.maxLength(100)]],
            region: ['', Validators.required],
            saveToBook: [true]
        })
    });
    readonly deliveryForm = this.fb.nonNullable.group({
        method: this.fb.nonNullable.control<DeliveryMethod>('standard', Validators.required)
    });
    readonly paymentForm = this.fb.nonNullable.group({
        method: this.fb.nonNullable.control<PaymentMethod | ''>('', Validators.required),
        phone: ['']
    });
    readonly notes = this.fb.nonNullable.control('');

    // --- Données ----------------------------------------------------------------
    readonly addresses = signal<Address[]>([]);
    readonly addressesLoading = signal(true);
    readonly regions = toSignal(this.regionService.getRegions().pipe(
        map(regions => regions.filter(r => r.isActive)),
        catchError(() => of([] as Region[]))
    ), { initialValue: [] as Region[] });

    readonly methodsLoading = signal(true);
    readonly paymentMethods = toSignal(this.paymentService.getMethods().pipe(
        catchError(() => of([] as PaymentMethodInfo[])),
        tap(() => this.methodsLoading.set(false))
    ), { initialValue: [] as PaymentMethodInfo[] });

    private readonly addressValue = toSignal(this.addressForm.valueChanges.pipe(map(() => this.addressForm.getRawValue())), {
        initialValue: this.addressForm.getRawValue()
    });
    private readonly deliveryMethod = toSignal(this.deliveryForm.controls.method.valueChanges, { initialValue: this.deliveryForm.controls.method.value });
    private readonly paymentMethod = toSignal(this.paymentForm.controls.method.valueChanges, { initialValue: this.paymentForm.controls.method.value });

    readonly fullUserName = computed(() => {
        const user = this.auth.currentUser();
        return user ? `${user.firstName} ${user.lastName}`.trim() : '';
    });
    readonly userPhone = computed(() => this.auth.currentUser()?.phone ?? '');

    /** Adresse de livraison telle qu'elle sera envoyée à l'API. */
    readonly shippingAddress = computed<ShippingAddress | null>(() => {
        const value = this.addressValue();
        if (value.choice === 'new') {
            const a = value.newAddress;
            return { fullName: a.fullName.trim(), phone: a.phone.trim(), street: a.street.trim(), city: a.city.trim(), region: a.region };
        }
        const saved = this.addresses().find(a => a.id === value.choice);
        if (!saved) return null;
        return {
            fullName: saved.fullName || this.fullUserName(),
            phone: saved.phone || this.userPhone(),
            street: saved.street,
            city: saved.city,
            region: saved.region,
            postalCode: saved.postalCode || undefined,
            country: saved.country || undefined
        };
    });
    readonly selectedRegion = computed(() => this.shippingAddress()?.region || null);

    /** Devis des trois modes de livraison, recalculés quand la région ou le panier change. */
    readonly quotes = toSignal(
        combineLatest([toObservable(this.subtotal), toObservable(this.selectedRegion)]).pipe(
            debounceTime(250),
            switchMap(([subtotal, region]) => forkJoin({
                standard: this.orderService.getShippingQuote(subtotal, region, 'standard'),
                express: this.orderService.getShippingQuote(subtotal, region, 'express'),
                pickup: this.orderService.getShippingQuote(subtotal, region, 'pickup')
            }).pipe(catchError(() => of(null))))
        ),
        { initialValue: null as Record<DeliveryMethod, ShippingQuote> | null }
    );
    readonly selectedQuote = computed(() => this.quotes()?.[this.deliveryMethod()] ?? null);
    readonly freeShippingThreshold = computed(() => this.quotes()?.standard.freeShippingThreshold ?? null);
    readonly estimatedTotal = computed(() => this.subtotal() + (this.selectedQuote()?.shippingCost ?? 0));

    /** Moyens proposés : uniquement ceux activés côté API (pilote : Wave et paiement à la livraison). */
    readonly availableMethods = computed(() => this.paymentMethods().filter(m => m.enabled));
    readonly unavailableMethodsLabel = computed(() =>
        this.paymentMethods().filter(m => !m.enabled && m.code !== PaymentMethod.CARD).map(m => m.label).join(', ')
    );
    readonly selectedMethodInfo = computed(() => this.paymentMethods().find(m => m.code === this.paymentMethod()) ?? null);
    readonly isCashOnDelivery = computed(() => this.paymentMethod() === PaymentMethod.CASH_ON_DELIVERY);
    readonly deliveryLabel = computed(() => DELIVERY_OPTIONS.find(o => o.code === this.deliveryMethod())?.label ?? '');
    readonly paymentLabel = computed(() => {
        const code = this.paymentMethod();
        return code ? (this.selectedMethodInfo()?.label ?? PAYMENT_METHOD_LABELS[code]) : '';
    });

    // --- État de la commande ---------------------------------------------------
    readonly placing = signal(false);
    readonly placedOrder = signal<Order | null>(null);
    readonly stockIssues = signal<StockIssue[]>([]);
    readonly orderError = signal<string | null>(null);

    constructor() {
        // Panier vide (et aucune commande en cours) : retour au panier.
        effect(() => {
            if (!this.cartService.loading() && this.cartService.isEmpty() && !this.placedOrder() && !this.placing()) {
                this.router.navigate(['/cart']);
            }
        });
        // Sélection par défaut du premier moyen de paiement disponible.
        effect(() => {
            const methods = this.paymentMethods();
            if (!this.paymentForm.controls.method.value) {
                const first = methods.find(m => m.enabled);
                if (first) this.paymentForm.controls.method.setValue(first.code);
            }
        });
        // Numéro obligatoire uniquement pour les moyens qui l'exigent (mobile money).
        effect(() => {
            const phone = this.paymentForm.controls.phone;
            if (this.selectedMethodInfo()?.requiresPhone) {
                phone.setValidators([Validators.required, Validators.pattern(PHONE_PATTERN)]);
            } else {
                phone.clearValidators();
            }
            phone.updateValueAndValidity({ emitEvent: false });
        });
    }

    ngOnInit(): void {
        this.addressForm.controls.choice.valueChanges
            .pipe(startWith(this.addressForm.controls.choice.value), takeUntilDestroyed(this.destroyRef))
            .subscribe(choice => {
                const group = this.addressForm.controls.newAddress;
                if (choice === 'new') group.enable({ emitEvent: false });
                else group.disable({ emitEvent: false });
                this.prefillPhone();
            });

        const user = this.auth.currentUser();
        if (user) {
            this.addressForm.controls.newAddress.patchValue({ fullName: this.fullUserName(), phone: user.phone ?? '' });
        }
        this.userService.getMyAddresses().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
            next: addresses => {
                this.addresses.set(addresses);
                this.addressesLoading.set(false);
                const preferred = addresses.find(a => a.isDefault) ?? addresses[0];
                if (preferred) this.addressForm.controls.choice.setValue(preferred.id);
            },
            error: () => this.addressesLoading.set(false)
        });
    }

    placeOrder(): void {
        const address = this.shippingAddress();
        const method = this.paymentForm.controls.method.value;
        if (!address || !method || this.addressForm.invalid || this.paymentForm.invalid || this.placing()) return;

        if (!this.network.online()) {
            this.orderError.set('Vous êtes hors ligne. Reconnectez-vous pour valider la commande.');
            return;
        }

        const items = this.cartItems().map(item => ({ productId: item.productId, quantity: item.quantity }));
        const notes = this.notes.value.trim();
        const submittedAt = Date.now();
        this.placing.set(true);
        this.stockIssues.set([]);
        this.orderError.set(null);

        this.orderService.placeOrder({
            items,
            shippingAddress: address,
            paymentMethod: method,
            deliveryMethod: this.deliveryForm.controls.method.value,
            ...(notes ? { notes } : {})
        }).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
            next: order => this.onOrderPlaced(order),
            error: (err: unknown) => {
                if (isConnectionLost(err)) {
                    this.recoverOrder(items.map(i => i.productId), submittedAt, err);
                    return;
                }
                this.placing.set(false);
                if (apiErrorCode(err) === 'stock_error') {
                    this.stockIssues.set(this.toStockIssues(err));
                } else {
                    this.orderError.set(apiErrorMessage(err));
                }
            }
        });
    }

    private onOrderPlaced(order: Order): void {
        this.placedOrder.set(order);
        this.placing.set(false);
        this.cartService.removeOrderedProducts(order.items.map(i => i.productId));
        this.saveAddressIfRequested();
        if (order.paymentMethod === PaymentMethod.CASH_ON_DELIVERY) {
            this.goToSuccess(order.id);
        }
    }

    /**
     * Réseau coupé pendant l'envoi : la commande a pu être enregistrée sans que la
     * réponse arrive. On vérifie la dernière commande avant de proposer de réessayer,
     * pour éviter les doublons sur les réseaux mobiles instables.
     */
    private recoverOrder(productIds: number[], submittedAt: number, originalError: unknown): void {
        this.orderService.getLatestOrder().pipe(
            catchError(() => of(null)),
            takeUntilDestroyed(this.destroyRef)
        ).subscribe(latest => {
            if (latest && isSameRecentOrder(latest, productIds, submittedAt)) {
                this.onOrderPlaced(latest);
                return;
            }
            this.placing.set(false);
            this.orderError.set(apiErrorMessage(originalError));
        });
    }

    /** Changement d'étape : on remonte en haut pour afficher l'indicateur et le début de l'étape (mobile). */
    onStepChange(): void {
        if (typeof window !== 'undefined') window.scrollTo({ top: 0, behavior: 'smooth' });
    }

    goToSuccess(orderId: number): void {
        this.router.navigate(['/checkout/success', orderId]);
    }

    private saveAddressIfRequested(): void {
        const value = this.addressForm.getRawValue();
        if (value.choice !== 'new' || !value.newAddress.saveToBook) return;
        const a = value.newAddress;
        this.userService.addAddress({
            label: 'Livraison',
            fullName: a.fullName.trim(),
            phone: a.phone.trim(),
            street: a.street.trim(),
            city: a.city.trim(),
            region: a.region,
            isDefault: this.addresses().length === 0
        }).subscribe();
    }

    private prefillPhone(): void {
        const phone = this.paymentForm.controls.phone;
        if (phone.value) return;
        const value = this.addressForm.getRawValue();
        const saved = value.choice === 'new' ? null : this.addresses().find(a => a.id === value.choice);
        phone.setValue((value.choice === 'new' ? value.newAddress.phone : saved?.phone) || this.userPhone());
    }

    private toStockIssues(err: unknown): StockIssue[] {
        const details = err instanceof HttpErrorResponse ? (err.error as { details?: unknown } | null)?.details : null;
        if (!Array.isArray(details)) return [];
        return details.map((d: { productId?: number; message?: string }) => {
            const productId = d.productId ?? 0;
            const item = this.cartItems().find(i => i.productId === productId);
            return { productId, name: item?.product?.name ?? `Produit #${productId}`, message: d.message ?? 'Indisponible' };
        });
    }
}

/** Erreur réseau (requête partie sans réponse) ou délai dépassé côté passerelle. */
function isConnectionLost(error: unknown): boolean {
    return error instanceof HttpErrorResponse && (error.status === 0 || error.status === 504);
}

/** Commande créée pendant l'envoi (marge d'une minute pour l'horloge) avec les mêmes produits. */
export function isSameRecentOrder(order: Order, productIds: number[], submittedAt: number): boolean {
    if (Date.parse(order.createdAt) < submittedAt - 60_000) return false;
    const ordered = new Set(order.items.map(i => i.productId));
    return productIds.length === ordered.size && productIds.every(id => ordered.has(id));
}
