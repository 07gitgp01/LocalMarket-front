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
import { MatDividerModule } from '@angular/material/divider';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';

import { AuthService } from '@core/services/auth.service';
import { CartService } from '@core/services/cart.service';
import { OrderService } from '@core/services/order.service';
import { PaymentService } from '@core/services/payment.service';
import { RegionService } from '@core/services/region.service';
import { UserService } from '@core/services/user.service';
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
import { LoadingSpinnerComponent } from '@shared/components/loading-spinner/loading-spinner.component';

interface DeliveryOption {
    code: DeliveryMethod;
    label: string;
    icon: string;
    iconClass: string;
    tag?: { label: string; cls: string };
}

const DELIVERY_OPTIONS: DeliveryOption[] = [
    { code: 'standard', label: 'Livraison standard', icon: 'schedule', iconClass: 'co-oi-std' },
    { code: 'express', label: 'Express', icon: 'bolt', iconClass: 'co-oi-exp', tag: { label: 'Rapide', cls: 'co-tag-amb' } },
    { code: 'pickup', label: 'Retrait en point relais', icon: 'store', iconClass: 'co-oi-pur', tag: { label: 'Économique', cls: 'co-tag-grn' } }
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
        CommonModule, RouterLink, ReactiveFormsModule, MatStepperModule, MatFormFieldModule,
        MatInputModule, MatButtonModule, MatRadioModule, MatSelectModule, MatCheckboxModule,
        MatIconModule, MatDividerModule, MatProgressSpinnerModule,
        PaymentFlowComponent, LoadingSpinnerComponent
    ],
    template: `
<div class="co-page">

  <!-- HERO WITH STEP PROGRESS -->
  <div class="co-hero">
    <div class="co-hero-inner">
      <div class="co-hero-left">
        <h1 class="co-hero-title">Finaliser la commande</h1>
        <p class="co-hero-sub">Quelques étapes pour recevoir vos produits</p>
      </div>
      <ol class="co-steps-bar" aria-label="Étapes de la commande">
        <ng-container *ngFor="let s of steps; let i = index">
          <li class="co-step-dot" [class.co-step-dot--done]="stepper.selectedIndex > i" [class.co-step-dot--active]="stepper.selectedIndex === i"
              [attr.aria-current]="stepper.selectedIndex === i ? 'step' : null">
            <div class="co-step-num">
              <mat-icon *ngIf="stepper.selectedIndex > i" class="co-chk" aria-hidden="true">check</mat-icon>
              <span *ngIf="stepper.selectedIndex <= i">{{ i + 1 }}</span>
            </div>
            <span class="co-step-lbl">{{ s }}</span>
          </li>
          <li *ngIf="i < steps.length - 1" class="co-step-line" [class.co-step-line--done]="stepper.selectedIndex > i" aria-hidden="true"></li>
        </ng-container>
      </ol>
    </div>
  </div>

  <!-- BODY -->
  <div class="co-body">

    <!-- MAIN STEPPER -->
    <div class="co-main">
      <mat-stepper linear #stepper class="co-stepper">

        <!-- ── STEP 1: ADRESSE ── -->
        <mat-step [stepControl]="addressForm" [editable]="!placedOrder()">
          <ng-template matStepLabel>Adresse</ng-template>
          <form [formGroup]="addressForm" class="co-card">
            <div class="co-card-hdr">
              <div class="co-card-ic co-ic-grn"><mat-icon>location_on</mat-icon></div>
              <div>
                <h2 class="co-card-title">Adresse de livraison</h2>
                <p class="co-card-sub">Où souhaitez-vous être livré ?</p>
              </div>
            </div>

            <app-loading-spinner *ngIf="addressesLoading()" [size]="32" message="Chargement de vos adresses..."></app-loading-spinner>

            <mat-radio-group *ngIf="!addressesLoading()" formControlName="choice" class="co-opts" aria-label="Adresse de livraison">
              <label class="co-opt" *ngFor="let address of addresses()" [class.co-opt--sel]="addressForm.controls.choice.value === address.id">
                <mat-radio-button [value]="address.id" class="co-radio"></mat-radio-button>
                <div class="co-opt-ic co-oi-cash"><mat-icon>home</mat-icon></div>
                <div class="co-opt-txt">
                  <div class="co-opt-name">
                    {{ address.label || 'Adresse' }}
                    <span class="co-tag co-tag-grn" *ngIf="address.isDefault">Par défaut</span>
                  </div>
                  <div class="co-opt-desc">{{ address.fullName || fullUserName() }} — {{ address.phone || userPhone() }}</div>
                  <div class="co-opt-desc">{{ address.street }}, {{ address.city }} ({{ address.region }})</div>
                </div>
              </label>
              <label class="co-opt" [class.co-opt--sel]="addressForm.controls.choice.value === 'new'">
                <mat-radio-button value="new" class="co-radio"></mat-radio-button>
                <div class="co-opt-ic co-oi-std"><mat-icon>add_location_alt</mat-icon></div>
                <div class="co-opt-txt">
                  <div class="co-opt-name">Nouvelle adresse</div>
                  <div class="co-opt-desc">Saisir une autre adresse de livraison</div>
                </div>
              </label>
            </mat-radio-group>

            <div *ngIf="addressForm.controls.choice.value === 'new'" formGroupName="newAddress" class="co-new-addr">
              <div class="co-f2">
                <mat-form-field appearance="outline" class="co-f">
                  <mat-label>Nom complet</mat-label>
                  <input matInput formControlName="fullName" autocomplete="name" required>
                </mat-form-field>
                <mat-form-field appearance="outline" class="co-f">
                  <mat-label>Téléphone</mat-label>
                  <input matInput type="tel" formControlName="phone" autocomplete="tel" required placeholder="+226 70 00 00 00">
                  <mat-error>Numéro invalide (8 à 20 chiffres)</mat-error>
                </mat-form-field>
              </div>
              <mat-form-field appearance="outline" class="co-fw">
                <mat-label>Quartier / Secteur / Rue</mat-label>
                <textarea matInput formControlName="street" rows="2" required autocomplete="street-address"
                          placeholder="Ex: Patte d'oie, Secteur 15, face à la pharmacie..."></textarea>
                <mat-hint>Donnez des précisions pour faciliter la livraison</mat-hint>
              </mat-form-field>
              <div class="co-f2">
                <mat-form-field appearance="outline" class="co-f">
                  <mat-label>Ville</mat-label>
                  <input matInput formControlName="city" autocomplete="address-level2" required>
                </mat-form-field>
                <mat-form-field appearance="outline" class="co-f">
                  <mat-label>Région</mat-label>
                  <mat-select formControlName="region" required>
                    <mat-option *ngFor="let region of regions()" [value]="region.name">{{ region.name }}</mat-option>
                  </mat-select>
                </mat-form-field>
              </div>
              <mat-checkbox formControlName="saveToBook">Enregistrer dans mon carnet d'adresses</mat-checkbox>
            </div>

            <div class="co-actions">
              <button type="button" class="co-btn-next" matStepperNext [disabled]="addressForm.invalid">
                Suivant <mat-icon>east</mat-icon>
              </button>
            </div>
          </form>
        </mat-step>

        <!-- ── STEP 2: MODE DE LIVRAISON ── -->
        <mat-step [stepControl]="deliveryForm" [editable]="!placedOrder()">
          <ng-template matStepLabel>Livraison</ng-template>
          <form [formGroup]="deliveryForm" class="co-card">
            <div class="co-card-hdr">
              <div class="co-card-ic co-ic-blue"><mat-icon>local_shipping</mat-icon></div>
              <div>
                <h2 class="co-card-title">Mode de livraison</h2>
                <p class="co-card-sub">Livraison en {{ selectedRegion() || 'Burkina Faso' }}</p>
              </div>
            </div>

            <mat-radio-group formControlName="method" class="co-opts" aria-label="Mode de livraison">
              <label class="co-opt" *ngFor="let option of deliveryOptions" [class.co-opt--sel]="deliveryForm.controls.method.value === option.code">
                <mat-radio-button [value]="option.code" class="co-radio"></mat-radio-button>
                <div class="co-opt-ic" [ngClass]="option.iconClass"><mat-icon>{{ option.icon }}</mat-icon></div>
                <div class="co-opt-txt">
                  <div class="co-opt-name">
                    {{ option.label }}
                    <span *ngIf="option.tag" class="co-tag" [ngClass]="option.tag.cls">{{ option.tag.label }}</span>
                  </div>
                  <div class="co-opt-desc" *ngIf="quotes()?.[option.code] as q">
                    Délai estimé : {{ q.estimatedDays }} jour(s)
                  </div>
                </div>
                <span class="co-opt-cost" *ngIf="quotes()?.[option.code] as q; else costLoading">
                  {{ q.shippingCost === 0 ? 'Offerte' : (q.shippingCost | number:'1.0-0') + ' FCFA' }}
                </span>
                <ng-template #costLoading><span class="co-opt-cost">—</span></ng-template>
              </label>
            </mat-radio-group>

            <p class="co-hint" *ngIf="freeShippingThreshold() as threshold">
              <mat-icon aria-hidden="true">info</mat-icon>
              Livraison standard offerte dès {{ threshold | number:'1.0-0' }} FCFA d'achat.
            </p>

            <div class="co-actions co-actions-2">
              <button type="button" class="co-btn-back" matStepperPrevious><mat-icon>west</mat-icon> Retour</button>
              <button type="button" class="co-btn-next" matStepperNext>Suivant <mat-icon>east</mat-icon></button>
            </div>
          </form>
        </mat-step>

        <!-- ── STEP 3: PAIEMENT ── -->
        <mat-step [stepControl]="paymentForm" [editable]="!placedOrder()">
          <ng-template matStepLabel>Paiement</ng-template>
          <form [formGroup]="paymentForm" class="co-card">
            <div class="co-card-hdr">
              <div class="co-card-ic co-ic-pur"><mat-icon>credit_card</mat-icon></div>
              <div>
                <h2 class="co-card-title">Moyen de paiement</h2>
                <p class="co-card-sub">Choisissez votre méthode préférée</p>
              </div>
            </div>

            <app-loading-spinner *ngIf="methodsLoading()" [size]="32" message="Chargement des moyens de paiement..."></app-loading-spinner>

            <mat-radio-group formControlName="method" class="co-opts" aria-label="Moyen de paiement">
              <label class="co-opt" *ngFor="let method of paymentMethods()" [class.co-opt--sel]="paymentForm.controls.method.value === method.code"
                     [class.co-opt--off]="!method.enabled">
                <mat-radio-button [value]="method.code" class="co-radio" [disabled]="!method.enabled"></mat-radio-button>
                <ng-container [ngSwitch]="method.code">
                  <div *ngSwitchCase="'orange_money'" class="co-pay-logo co-pl-om" aria-hidden="true">OM</div>
                  <div *ngSwitchCase="'moov_money'" class="co-pay-logo co-pl-moov" aria-hidden="true">Moov</div>
                  <div *ngSwitchCase="'wave'" class="co-pay-logo co-pl-wave" aria-hidden="true">W</div>
                  <div *ngSwitchCase="'cash_on_delivery'" class="co-opt-ic co-oi-cash"><mat-icon>payments</mat-icon></div>
                  <div *ngSwitchDefault class="co-opt-ic co-oi-pur"><mat-icon>credit_card</mat-icon></div>
                </ng-container>
                <div class="co-opt-txt">
                  <div class="co-opt-name">
                    {{ method.label }}
                    <span class="co-tag co-tag-neu" *ngIf="!method.enabled">Indisponible</span>
                  </div>
                  <div class="co-opt-desc">{{ method.description }}</div>
                </div>
              </label>
            </mat-radio-group>

            <mat-form-field appearance="outline" class="co-fw co-pay-phone" *ngIf="selectedMethodInfo()?.requiresPhone">
              <mat-label>Numéro {{ selectedMethodInfo()?.label }}</mat-label>
              <input matInput type="tel" formControlName="phone" autocomplete="tel" placeholder="+226 70 00 00 00">
              <mat-hint>Le numéro qui recevra la demande de paiement</mat-hint>
              <mat-error>Numéro invalide (8 à 20 chiffres)</mat-error>
            </mat-form-field>

            <div class="co-actions co-actions-2">
              <button type="button" class="co-btn-back" matStepperPrevious><mat-icon>west</mat-icon> Retour</button>
              <button type="button" class="co-btn-next" matStepperNext [disabled]="paymentForm.invalid">Suivant <mat-icon>east</mat-icon></button>
            </div>
          </form>
        </mat-step>

        <!-- ── STEP 4: RÉCAPITULATIF ── -->
        <mat-step>
          <ng-template matStepLabel>Récapitulatif</ng-template>
          <div class="co-card">
            <div class="co-card-hdr">
              <div class="co-card-ic co-ic-grn"><mat-icon>fact_check</mat-icon></div>
              <div>
                <h2 class="co-card-title">{{ placedOrder() ? 'Commande ' + placedOrder()!.orderNumber : 'Vérifiez votre commande' }}</h2>
                <p class="co-card-sub" *ngIf="!placedOrder()">Tout est correct ? Confirmez pour passer commande.</p>
                <p class="co-card-sub" *ngIf="placedOrder()">Votre commande est enregistrée. Il reste à régler le paiement.</p>
              </div>
            </div>

            <div class="co-confirm-box">
              <div class="co-conf-row">
                <div class="co-conf-ic co-conf-ic-grn"><mat-icon>location_on</mat-icon></div>
                <div class="co-conf-body" *ngIf="shippingAddress() as address">
                  <div class="co-conf-lbl">Adresse de livraison</div>
                  <div class="co-conf-val">{{ address.fullName }}</div>
                  <div class="co-conf-sub">{{ address.street }}, {{ address.city }} ({{ address.region }})</div>
                  <div class="co-conf-sub">{{ address.phone }}</div>
                </div>
              </div>
              <div class="co-conf-div"></div>
              <div class="co-conf-row">
                <div class="co-conf-ic co-conf-ic-blue"><mat-icon>local_shipping</mat-icon></div>
                <div class="co-conf-body">
                  <div class="co-conf-lbl">Mode de livraison</div>
                  <div class="co-conf-val">{{ deliveryLabel() }}</div>
                </div>
              </div>
              <div class="co-conf-div"></div>
              <div class="co-conf-row">
                <div class="co-conf-ic co-conf-ic-pur"><mat-icon>credit_card</mat-icon></div>
                <div class="co-conf-body">
                  <div class="co-conf-lbl">Paiement</div>
                  <div class="co-conf-val">{{ paymentLabel() }}</div>
                  <div class="co-conf-sub" *ngIf="selectedMethodInfo()?.requiresPhone">{{ paymentForm.controls.phone.value }}</div>
                </div>
              </div>
            </div>

            <ng-container *ngIf="!placedOrder(); else payStep">
              <mat-form-field appearance="outline" class="co-fw">
                <mat-label>Note pour la livraison (facultatif)</mat-label>
                <textarea matInput [formControl]="notes" rows="2" maxlength="1000"></textarea>
              </mat-form-field>

              <div class="co-stock-err" role="alert" *ngIf="stockIssues().length">
                <div class="co-stock-title"><mat-icon>inventory</mat-icon> Certains articles ne peuvent pas être commandés</div>
                <ul>
                  <li *ngFor="let issue of stockIssues()"><strong>{{ issue.name }}</strong> : {{ issue.message }}</li>
                </ul>
                <a routerLink="/cart" class="co-link">Modifier mon panier</a>
              </div>
              <p class="co-err" role="alert" *ngIf="orderError()">{{ orderError() }}</p>

              <div class="co-secure-badge">
                <mat-icon>lock</mat-icon>
                <span>Le montant définitif (prix et frais de livraison) est calculé par le serveur à la validation.</span>
              </div>

              <div class="co-actions co-actions-2">
                <button type="button" class="co-btn-back" matStepperPrevious><mat-icon>west</mat-icon> Retour</button>
                <button type="button" class="co-btn-confirm" (click)="placeOrder()" [disabled]="placing()">
                  <mat-spinner *ngIf="placing()" diameter="20" class="co-spin"></mat-spinner>
                  <mat-icon *ngIf="!placing()">check_circle</mat-icon>
                  <span>{{ placing() ? 'Traitement...' : (isCashOnDelivery() ? 'Commander' : 'Payer') + ' · ' + (estimatedTotal() | number:'1.0-0') + ' FCFA' }}</span>
                </button>
              </div>
            </ng-container>

            <ng-template #payStep>
              <app-payment-flow
                *ngIf="placedOrder() as order"
                [orderId]="order.id"
                [method]="order.paymentMethod"
                [methodInfo]="selectedMethodInfo()"
                [amount]="order.total"
                [initialPhone]="paymentForm.controls.phone.value"
                [autoStart]="true"
                (succeeded)="goToSuccess(order.id)">
              </app-payment-flow>
              <p class="co-later">
                Vous pourrez aussi payer plus tard depuis
                <a class="co-link" [routerLink]="['/orders', placedOrder()!.id]">le détail de la commande</a>.
              </p>
            </ng-template>
          </div>
        </mat-step>

      </mat-stepper>
    </div>

    <!-- SIDEBAR -->
    <div class="co-aside">
      <div class="co-aside-wrap">
        <div class="co-aside-hdr">
          <mat-icon>shopping_bag</mat-icon>
          <span>{{ placedOrder() ? 'Votre commande' : 'Votre panier (' + cartCount() + ')' }}</span>
        </div>

        <!-- Après validation : montants renvoyés par l'API -->
        <ng-container *ngIf="placedOrder() as order; else cartSummary">
          <div class="co-aside-items">
            <div *ngFor="let item of order.items" class="co-aitem">
              <div class="co-aitem-img-wrap">
                <img *ngIf="item.image" [src]="item.image" class="co-aitem-img" [alt]="item.name">
                <span class="co-aitem-qty">{{ item.quantity }}</span>
              </div>
              <div class="co-aitem-info">
                <div class="co-aitem-name">{{ item.name }}</div>
                <div class="co-aitem-price">{{ item.total | number:'1.0-0' }} FCFA</div>
              </div>
            </div>
          </div>
          <div class="co-aside-totals">
            <div class="co-atot-row"><span>Sous-total</span><span>{{ order.subtotal | number:'1.0-0' }} FCFA</span></div>
            <div class="co-atot-row"><span>Livraison</span><span>{{ order.shippingCost | number:'1.0-0' }} FCFA</span></div>
            <div class="co-atot-row" *ngIf="order.discount"><span>Réduction</span><span>-{{ order.discount | number:'1.0-0' }} FCFA</span></div>
            <div class="co-atot-row" *ngIf="order.tax"><span>Taxes</span><span>{{ order.tax | number:'1.0-0' }} FCFA</span></div>
            <div class="co-atot-final">
              <span>Total à payer</span>
              <strong>{{ order.total | number:'1.0-0' }} FCFA</strong>
            </div>
          </div>
        </ng-container>

        <ng-template #cartSummary>
          <div class="co-aside-items">
            <div *ngFor="let item of cartItems()" class="co-aitem">
              <div class="co-aitem-img-wrap">
                <img *ngIf="item.product?.images?.[0]" [src]="item.product?.images?.[0]" class="co-aitem-img" [alt]="item.product?.name ?? 'Produit'">
                <span class="co-aitem-qty">{{ item.quantity }}</span>
              </div>
              <div class="co-aitem-info">
                <div class="co-aitem-name">{{ item.product?.name }}</div>
                <div class="co-aitem-price">{{ (item.product?.price ?? 0) * item.quantity | number:'1.0-0' }} FCFA</div>
              </div>
            </div>
          </div>
          <div class="co-aside-totals">
            <div class="co-atot-row"><span>Sous-total</span><span>{{ subtotal() | number:'1.0-0' }} FCFA</span></div>
            <div class="co-atot-row">
              <span>Livraison</span>
              <span>{{ selectedQuote() ? (selectedQuote()!.shippingCost | number:'1.0-0') + ' FCFA' : '—' }}</span>
            </div>
            <div class="co-atot-final">
              <span>Total estimé</span>
              <strong>{{ estimatedTotal() | number:'1.0-0' }} FCFA</strong>
            </div>
          </div>
        </ng-template>

        <div class="co-trust-grid">
          <div class="co-trust-item"><div class="co-tric co-tric-g"><mat-icon>security</mat-icon></div><span>Sécurisé</span></div>
          <div class="co-trust-item"><div class="co-tric co-tric-b"><mat-icon>local_shipping</mat-icon></div><span>Livraison rapide</span></div>
          <div class="co-trust-item"><div class="co-tric co-tric-a"><mat-icon>replay</mat-icon></div><span>Retours faciles</span></div>
          <div class="co-trust-item"><div class="co-tric co-tric-p"><mat-icon>support_agent</mat-icon></div><span>Support 7j/7</span></div>
        </div>
      </div>
    </div>

  </div>
</div>
    `,
    styles: [`
:host { display: block; background: #f8fafc; min-height: 100vh; }

.co-hero { background: linear-gradient(135deg, #065f46 0%, #047857 60%, #059669 100%); color: white; padding: 24px 0; }
.co-hero-inner { max-width: 1200px; margin: 0 auto; padding: 0 24px; display: flex; align-items: center; justify-content: space-between; gap: 24px; flex-wrap: wrap; }
.co-hero-title { font-size: 1.5rem; font-weight: 700; margin: 0; }
.co-hero-sub { font-size: 0.875rem; opacity: 0.85; margin: 4px 0 0; }

.co-steps-bar { display: flex; align-items: center; }
.co-step-dot { display: flex; flex-direction: column; align-items: center; gap: 6px; }
.co-step-num { width: 36px; height: 36px; border-radius: 50%; display: flex; align-items: center; justify-content: center; font-weight: 700; font-size: 0.875rem; background: rgba(255,255,255,.2); border: 2px solid rgba(255,255,255,.35); transition: all .3s; }
.co-step-dot--active .co-step-num { background: white; color: #059669; border-color: white; box-shadow: 0 0 0 4px rgba(255,255,255,.25); }
.co-step-dot--done .co-step-num { background: #a7f3d0; color: #065f46; border-color: #a7f3d0; }
.co-step-lbl { font-size: 0.7rem; opacity: 0.8; white-space: nowrap; }
.co-step-dot--active .co-step-lbl { opacity: 1; font-weight: 600; }
.co-step-line { width: 48px; height: 2px; background: rgba(255,255,255,.3); margin: 0 6px 22px; transition: background .3s; }
.co-step-line--done { background: #a7f3d0; }
.co-chk { font-size: 18px !important; width: 18px !important; height: 18px !important; }

.co-body { max-width: 1200px; margin: 32px auto; padding: 0 24px; display: grid; grid-template-columns: 1fr 360px; gap: 28px; align-items: start; }
@media (max-width: 900px) { .co-body { grid-template-columns: 1fr; } .co-aside { order: -1; } }

::ng-deep .mat-horizontal-stepper-header-container { display: none !important; }
::ng-deep .mat-horizontal-content-container { padding: 0 !important; }
::ng-deep .co-stepper { box-shadow: none !important; background: transparent !important; }
::ng-deep .co-stepper .mat-horizontal-stepper-wrapper { background: transparent !important; }

.co-card { background: white; border-radius: 16px; padding: 28px; box-shadow: 0 1px 3px rgba(0,0,0,.08), 0 4px 16px rgba(0,0,0,.06); }
.co-card-hdr { display: flex; align-items: center; gap: 16px; margin-bottom: 24px; }
.co-card-ic { width: 48px; height: 48px; border-radius: 12px; display: flex; align-items: center; justify-content: center; flex-shrink: 0; }
.co-card-ic mat-icon { font-size: 24px; width: 24px; height: 24px; }
.co-ic-grn { background: #dcfce7; color: #059669; }
.co-ic-blue { background: #dbeafe; color: #2563eb; }
.co-ic-pur { background: #ede9fe; color: #7c3aed; }
.co-card-title { font-size: 1.2rem; font-weight: 700; color: #111827; margin: 0; }
.co-card-sub { font-size: 0.85rem; color: #6b7280; margin: 3px 0 0; }

.co-f2 { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
@media (max-width: 600px) { .co-f2 { grid-template-columns: 1fr; } }
.co-f { width: 100%; }
.co-fw { width: 100%; display: block; }

.co-actions { display: flex; justify-content: flex-end; margin-top: 24px; padding-top: 20px; border-top: 1px solid #f1f5f9; }
.co-actions-2 { justify-content: space-between; }
.co-btn-next { display: flex; align-items: center; gap: 8px; padding: 12px 28px; background: linear-gradient(135deg, #059669, #047857); color: white; border: none; border-radius: 10px; font-size: 0.9rem; font-weight: 600; cursor: pointer; transition: all .2s; box-shadow: 0 4px 12px rgba(5,150,105,.35); }
.co-btn-next:hover:not([disabled]) { transform: translateY(-1px); box-shadow: 0 6px 18px rgba(5,150,105,.45); }
.co-btn-next[disabled] { opacity: 0.5; cursor: not-allowed; }
.co-btn-back { display: flex; align-items: center; gap: 6px; padding: 12px 20px; background: transparent; color: #6b7280; border: 1px solid #e5e7eb; border-radius: 10px; font-size: 0.875rem; font-weight: 500; cursor: pointer; transition: all .2s; }
.co-btn-back:hover { background: #f9fafb; border-color: #d1d5db; color: #374151; }

.co-opts { display: flex; flex-direction: column; gap: 12px; }
.co-opt { display: flex; align-items: center; gap: 14px; padding: 16px 20px; border: 1.5px solid #e5e7eb; border-radius: 12px; cursor: pointer; transition: all .2s; }
.co-opt:hover { border-color: #a7f3d0; background: #f9fffe; }
.co-opt--sel { border-color: #059669 !important; background: #f0fdf4 !important; }
.co-opt-ic { width: 42px; height: 42px; border-radius: 10px; display: flex; align-items: center; justify-content: center; flex-shrink: 0; }
.co-opt-ic mat-icon { font-size: 22px; width: 22px; height: 22px; }
.co-oi-std { background: #e0f2fe; color: #0284c7; }
.co-oi-exp { background: #fef3c7; color: #d97706; }
.co-oi-pur { background: #f3e8ff; color: #7c3aed; }
.co-oi-cash { background: #dcfce7; color: #059669; }
.co-opt-txt { flex: 1; min-width: 0; }
.co-opt-name { font-weight: 600; font-size: 0.9rem; color: #111827; display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.co-opt-desc { font-size: 0.8rem; color: #6b7280; margin-top: 2px; }
.co-opt-cost { font-weight: 700; font-size: 0.95rem; color: #374151; white-space: nowrap; }
.co-cost-amb { color: #d97706; }
.co-cost-grn { color: #059669; }
.co-radio { flex-shrink: 0; }

.co-pay-logo { width: 42px; height: 42px; border-radius: 10px; display: flex; align-items: center; justify-content: center; font-weight: 800; font-size: 0.85rem; flex-shrink: 0; }
.co-pl-om { background: #ff6b00; color: white; }
.co-pl-wave { background: #1a56db; color: white; }

.co-tag { font-size: 0.65rem; font-weight: 700; padding: 2px 8px; border-radius: 20px; text-transform: uppercase; letter-spacing: .03em; }
.co-tag-org { background: #ffedd5; color: #ea580c; }
.co-tag-amb { background: #fef3c7; color: #b45309; }
.co-tag-grn { background: #dcfce7; color: #059669; }
.co-tag-neu { background: #f1f5f9; color: #475569; }

.co-confirm-box { background: linear-gradient(135deg, #f0fdf4, #ecfdf5); border: 1px solid #bbf7d0; border-radius: 12px; padding: 20px; margin-bottom: 20px; }
.co-conf-row { display: flex; align-items: flex-start; gap: 14px; padding: 12px 0; }
.co-conf-div { border-top: 1px solid #d1fae5; }
.co-conf-ic { width: 38px; height: 38px; border-radius: 8px; display: flex; align-items: center; justify-content: center; flex-shrink: 0; }
.co-conf-ic mat-icon { font-size: 20px; width: 20px; height: 20px; }
.co-conf-ic-grn { background: #dcfce7; color: #059669; }
.co-conf-ic-blue { background: #dbeafe; color: #2563eb; }
.co-conf-ic-pur { background: #ede9fe; color: #7c3aed; }
.co-conf-lbl { font-size: 0.7rem; color: #6b7280; text-transform: uppercase; letter-spacing: .05em; font-weight: 600; }
.co-conf-val { font-size: 0.9rem; font-weight: 700; color: #111827; margin-top: 2px; }
.co-conf-sub { font-size: 0.8rem; color: #6b7280; margin-top: 1px; }

.co-secure-badge { display: flex; align-items: center; gap: 10px; font-size: 0.8rem; color: #6b7280; background: #f8fafc; padding: 12px 16px; border-radius: 8px; margin-bottom: 20px; }
.co-secure-badge mat-icon { font-size: 18px; width: 18px; height: 18px; color: #059669; }

.co-btn-confirm { display: flex; align-items: center; gap: 10px; padding: 13px 28px; background: linear-gradient(135deg, #059669, #047857); color: white; border: none; border-radius: 10px; font-size: 0.9rem; font-weight: 700; cursor: pointer; transition: all .2s; box-shadow: 0 4px 16px rgba(5,150,105,.4); }
.co-btn-confirm:hover:not([disabled]) { transform: translateY(-1px); box-shadow: 0 6px 22px rgba(5,150,105,.5); }
.co-btn-confirm[disabled] { opacity: 0.6; cursor: not-allowed; }
::ng-deep .co-spin { display: inline-flex !important; width: 20px !important; height: 20px !important; }
::ng-deep .co-spin svg { width: 20px !important; height: 20px !important; }
::ng-deep .co-spin circle { stroke: white !important; }

.co-aside-wrap { background: white; border-radius: 16px; padding: 24px; box-shadow: 0 1px 3px rgba(0,0,0,.08), 0 4px 16px rgba(0,0,0,.06); position: sticky; top: 88px; }
.co-aside-hdr { display: flex; align-items: center; gap: 10px; font-size: 1rem; font-weight: 700; color: #111827; margin-bottom: 20px; padding-bottom: 16px; border-bottom: 1px solid #f1f5f9; }
.co-aside-hdr mat-icon { color: #059669; }
.co-aside-items { max-height: 260px; overflow-y: auto; display: flex; flex-direction: column; gap: 14px; margin-bottom: 20px; padding-right: 4px; }
.co-aitem { display: flex; gap: 12px; align-items: center; }
.co-aitem-img-wrap { position: relative; flex-shrink: 0; }
.co-aitem-img { width: 54px; height: 54px; object-fit: cover; border-radius: 8px; border: 1px solid #f1f5f9; }
.co-aitem-qty { position: absolute; top: -6px; right: -6px; width: 20px; height: 20px; background: #059669; color: white; font-size: 0.7rem; font-weight: 700; border-radius: 50%; display: flex; align-items: center; justify-content: center; }
.co-aitem-info { flex: 1; min-width: 0; }
.co-aitem-name { font-size: 0.82rem; font-weight: 600; color: #374151; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.co-aitem-price { font-size: 0.8rem; color: #059669; font-weight: 600; margin-top: 2px; }
.co-aside-totals { margin-bottom: 20px; }
.co-atot-row { display: flex; justify-content: space-between; font-size: 0.875rem; color: #6b7280; padding: 6px 0; }
.co-atot-final { display: flex; justify-content: space-between; align-items: center; padding: 14px 16px; background: linear-gradient(135deg, #f0fdf4, #ecfdf5); border: 1px solid #bbf7d0; border-radius: 10px; margin-top: 8px; font-size: 0.875rem; font-weight: 600; color: #065f46; }
.co-atot-final strong { font-size: 1.1rem; font-weight: 800; }
.co-trust-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; padding-top: 16px; border-top: 1px solid #f1f5f9; }
.co-trust-item { display: flex; align-items: center; gap: 8px; font-size: 0.75rem; color: #6b7280; }
.co-tric { width: 28px; height: 28px; border-radius: 7px; display: flex; align-items: center; justify-content: center; flex-shrink: 0; }
.co-tric mat-icon { font-size: 14px; width: 14px; height: 14px; }
.co-tric-g { background: #dcfce7; color: #059669; }
.co-tric-b { background: #dbeafe; color: #2563eb; }
.co-tric-a { background: #fef3c7; color: #b45309; }
.co-tric-p { background: #f3e8ff; color: #7c3aed; }

@media (max-width: 600px) {
  .co-hero-inner { flex-direction: column; align-items: flex-start; }
  .co-steps-bar { display: none; }
  .co-body { padding: 0 16px; margin: 16px auto; }
  .co-card { padding: 20px 16px; }
}
.co-steps-bar { list-style: none; margin: 0; padding: 0; }
.co-new-addr { margin-top: 20px; }
.co-opt--off { opacity: 0.55; cursor: not-allowed; }
.co-pl-moov { background: #009fe3; color: white; font-size: 0.7rem; }
.co-pay-phone { margin-top: 16px; }
.co-hint { display: flex; align-items: center; gap: 8px; margin: 16px 0 0; font-size: 0.82rem; color: var(--text-muted); }
.co-hint mat-icon { font-size: 18px; width: 18px; height: 18px; color: var(--primary); }
.co-stock-err { background: var(--danger-soft); color: var(--danger); border-radius: 10px; padding: 14px 16px; margin-bottom: 16px; font-size: 0.875rem; }
.co-stock-title { display: flex; align-items: center; gap: 8px; font-weight: 700; }
.co-stock-err ul { margin: 8px 0; padding-left: 20px; }
.co-err { background: var(--danger-soft); color: var(--danger); border-radius: 10px; padding: 12px 16px; margin: 0 0 16px; font-size: 0.875rem; }
.co-link { color: var(--primary); font-weight: 600; }
.co-later { font-size: 0.82rem; color: var(--text-muted); margin: 16px 0 0; }
    `]
})
export class CheckoutComponent implements OnInit {
    private readonly fb = inject(FormBuilder);
    private readonly cartService = inject(CartService);
    private readonly orderService = inject(OrderService);
    private readonly paymentService = inject(PaymentService);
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

        const items = this.cartItems().map(item => ({ productId: item.productId, quantity: item.quantity }));
        const notes = this.notes.value.trim();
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
            next: order => {
                this.placedOrder.set(order);
                this.placing.set(false);
                this.cartService.removeOrderedProducts(order.items.map(i => i.productId));
                this.saveAddressIfRequested();
                if (order.paymentMethod === PaymentMethod.CASH_ON_DELIVERY) {
                    this.goToSuccess(order.id);
                }
            },
            error: (err: unknown) => {
                this.placing.set(false);
                if (apiErrorCode(err) === 'stock_error') {
                    this.stockIssues.set(this.toStockIssues(err));
                } else {
                    this.orderError.set(apiErrorMessage(err));
                }
            }
        });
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
