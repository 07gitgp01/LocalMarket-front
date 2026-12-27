import { Component, computed, inject } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { CommonModule } from '@angular/common';
import { Router, RouterLink } from '@angular/router';
import { catchError, debounceTime, map, of, switchMap } from 'rxjs';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatDialog, MatDialogModule } from '@angular/material/dialog';
import { MatTooltipModule } from '@angular/material/tooltip';

import { CartService } from '@core/services/cart.service';
import { AuthService } from '@core/services/auth.service';
import { OrderService } from '@core/services/order.service';
import { PaymentService } from '@core/services/payment.service';
import { NotificationService } from '@core/services/notification.service';
import { PaymentMethodInfo, ShippingQuote } from '@shared/models/order.model';
import { CartItem } from '@shared/models/cart.model';
import { ConfirmDialogComponent, ConfirmDialogData } from '@shared/components/confirm-dialog/confirm-dialog.component';
import { ThumbDirective } from '@shared/utils/thumb.directive';

interface CartShop {
  id: number;
  name: string;
  place: string;
  items: CartItem[];
}

@Component({
  selector: 'app-cart',
  standalone: true,
  imports: [
        ThumbDirective,
    CommonModule,
    RouterLink,
    MatButtonModule,
    MatIconModule,
    MatDialogModule,
    MatTooltipModule
  ],
  template: `
    <div class="container page-content cart-page" [class.has-bar]="cartCount() > 0">
      <header class="page-header cart-head">
        <div>
          <span class="eyebrow">Commande sécurisée</span>
          <h1>Mon panier</h1>
        </div>
        <ol class="steps" aria-label="Étapes de l'achat">
          <li aria-current="step"><span class="num">1</span>Panier</li>
          <li><span class="num">2</span>Livraison</li>
          <li><span class="num">3</span>Paiement</li>
        </ol>
      </header>

      @if (loading() && cartCount() === 0) {
        <div class="lines card" aria-busy="true" aria-label="Chargement du panier">
          @for (i of [1, 2, 3]; track i) {
            <div class="line">
              <span class="skeleton thumb"></span>
              <div class="line-body"><span class="skeleton sk-text"></span><span class="skeleton sk-text short"></span></div>
            </div>
          }
        </div>
      } @else if (cartCount() === 0) {
        <section class="card empty animate-in">
          <span class="empty-icon" aria-hidden="true"><mat-icon>shopping_basket</mat-icon></span>
          <h2>Votre panier est vide</h2>
          <p>Découvrez les produits de nos producteurs locaux et remplissez votre panier.</p>
          <a routerLink="/products" class="btn btn-primary btn-lg">
            <mat-icon aria-hidden="true">storefront</mat-icon>
            Découvrir les produits
          </a>
        </section>
      } @else {
        <div class="cart-layout">
          <section class="card basket" aria-labelledby="cart-lines-title">
            <header class="basket-head">
              <h2 id="cart-lines-title">Articles du panier</h2>
              <p class="basket-count" aria-live="polite">
                {{ cartCount() }} article{{ cartCount() > 1 ? 's' : '' }} · {{ shops().length }} boutique{{ shops().length > 1 ? 's' : '' }}
              </p>
            </header>
            @for (shop of shops(); track shop.id) {
            <div class="shop">
              <h3 class="shop-head">
                <mat-icon aria-hidden="true">storefront</mat-icon>
                <span class="shop-name">{{ shop.name }}</span>
                @if (shop.place) { <span class="badge badge-primary">{{ shop.place }}</span> }
              </h3>
            <ul class="lines" role="list">
              @for (item of shop.items; track item.id) {
                <li class="line">
                  <a [routerLink]="['/products', item.productId]" class="thumb" tabindex="-1" aria-hidden="true">
                    @if (item.product?.images?.[0]; as img) {
                      <img [appThumb]="img" alt="" loading="lazy" width="96" height="96">
                    } @else {
                      <mat-icon>image_not_supported</mat-icon>
                    }
                  </a>
                  <div class="line-body">
                    <a [routerLink]="['/products', item.productId]" class="line-name">{{ item.product?.name }}</a>
                    <p class="line-unit">
                      <span class="price">{{ item.product?.price ?? 0 | number:'1.0-0' }}<span class="currency">FCFA</span></span>
                      / {{ item.product?.unit || 'unité' }}
                    </p>
                    <div class="line-actions">
                      <div class="stepper" role="group" [attr.aria-label]="'Quantité de ' + (item.product?.name ?? 'l’article')">
                        <button type="button" (click)="updateQuantity(item.id, item.quantity - 1)"
                                [disabled]="item.quantity <= (item.product?.minOrder ?? 1)" aria-label="Diminuer la quantité">
                          <mat-icon aria-hidden="true">remove</mat-icon>
                        </button>
                        <input type="number" inputmode="numeric" [value]="item.quantity"
                               (change)="onQuantityChange($event, item.id)" [min]="item.product?.minOrder ?? 1"
                               [attr.aria-label]="'Quantité de ' + (item.product?.name ?? 'l’article')">
                        <button type="button" (click)="updateQuantity(item.id, item.quantity + 1)" aria-label="Augmenter la quantité">
                          <mat-icon aria-hidden="true">add</mat-icon>
                        </button>
                      </div>
                      <span class="price line-total">{{ (item.product?.price ?? 0) * item.quantity | number:'1.0-0' }}<span class="currency">FCFA</span></span>
                    </div>
                  </div>
                  <button type="button" class="btn btn-ghost btn-icon remove" (click)="removeItem(item.id)" matTooltip="Retirer"
                          [attr.aria-label]="'Retirer ' + (item.product?.name ?? 'l’article') + ' du panier'">
                    <mat-icon aria-hidden="true">delete_outline</mat-icon>
                  </button>
                </li>
              }
            </ul>
            </div>
            }
            <div class="basket-foot">
              <a routerLink="/products" class="btn btn-ghost btn-sm">
                <mat-icon aria-hidden="true">arrow_back</mat-icon>
                Continuer mes achats
              </a>
              <button type="button" class="btn btn-ghost btn-sm" (click)="clearCart()">
                <mat-icon aria-hidden="true">delete_outline</mat-icon>
                Vider le panier
              </button>
            </div>
          </section>

          <aside class="summary card" aria-labelledby="summary-title">
            <span class="eyebrow">Récapitulatif</span>
            <h2 id="summary-title">Total de la commande</h2>

            @if (quote()) {
              <div class="free-ship" aria-live="polite">
                @if (remainingForFreeShipping() > 0) {
                  <p><mat-icon aria-hidden="true">local_shipping</mat-icon>
                    <span>Plus que <strong>{{ remainingForFreeShipping() | number:'1.0-0' }} FCFA</strong> pour la livraison offerte</span></p>
                } @else {
                  <p><mat-icon aria-hidden="true">check_circle</mat-icon> Livraison offerte !</p>
                }
                <div class="bar" role="progressbar" aria-label="Progression vers la livraison offerte"
                     aria-valuemin="0" aria-valuemax="100" [attr.aria-valuenow]="freeShippingProgress()">
                  <span [style.width.%]="freeShippingProgress()"></span>
                </div>
              </div>
            }

            <dl class="rows">
              <div><dt>Articles ({{ cartCount() }})</dt><dd>{{ subtotal() | number:'1.0-0' }} FCFA</dd></div>
              <div>
                <dt>Livraison standard (estim.)</dt>
                <dd [class.free]="quote()?.shippingCost === 0">
                  @if (quote(); as q) { {{ q.shippingCost === 0 ? 'Offerte' : (q.shippingCost | number:'1.0-0') + ' FCFA' }} } @else { — }
                </dd>
              </div>
              <div class="total">
                <dt>Total estimé</dt>
                <dd class="price">{{ total() | number:'1.0-0' }}<span class="currency">FCFA</span></dd>
              </div>
            </dl>
            <p class="note">Le montant définitif est calculé à la validation.</p>

            <button type="button" class="btn btn-accent btn-lg btn-block" (click)="checkout()">
              Commander
              <mat-icon aria-hidden="true">arrow_forward</mat-icon>
            </button>

            @if (paymentMethods().length) {
              <ul class="trust">
                <li><mat-icon aria-hidden="true">payments</mat-icon>Paiement mobile ou en espèces</li>
                <li><mat-icon aria-hidden="true">local_shipping</mat-icon>Livraison suivie étape par étape</li>
                <li><mat-icon aria-hidden="true">eco</mat-icon>Producteurs et artisans locaux</li>
              </ul>
              <div class="pay">
                <p><mat-icon aria-hidden="true">lock</mat-icon> Paiement sécurisé</p>
                <ul role="list">
                  @for (method of paymentMethods(); track method.code) {
                    <li class="op" [attr.data-op]="method.code" [title]="method.label">
                      @switch (method.code) {
                        @case ('orange_money') { <span aria-hidden="true">OM</span> }
                        @case ('moov_money') { <span aria-hidden="true">Moov</span> }
                        @case ('wave') { <span aria-hidden="true">Wave</span> }
                        @case ('cash_on_delivery') { <mat-icon aria-hidden="true">payments</mat-icon> }
                        @default { <mat-icon aria-hidden="true">credit_card</mat-icon> }
                      }
                      <span class="sr-only">{{ method.label }}</span>
                    </li>
                  }
                </ul>
              </div>
            }
          </aside>
        </div>

        <!-- Barre mobile collée au-dessus de la navigation basse -->
        <div class="mobile-bar">
          <div>
            <span class="mb-label">Total estimé</span>
            <span class="price">{{ total() | number:'1.0-0' }}<span class="currency">FCFA</span></span>
          </div>
          <button type="button" class="btn btn-accent" (click)="checkout()">
            Commander <mat-icon aria-hidden="true">arrow_forward</mat-icon>
          </button>
        </div>
      }
    </div>
  `,
  styles: [`
    .cart-head h1 { margin: var(--space-1) 0 0; }
    .steps { display: none; align-items: center; gap: var(--space-5); list-style: none; margin: 0; padding: var(--space-2) var(--space-5) var(--space-2) var(--space-2); border: 1px solid var(--border); border-radius: var(--radius-full); background: var(--surface); font-size: var(--text-sm); color: var(--text-secondary); }
    .steps li { display: flex; align-items: center; gap: var(--space-2); }
    .steps [aria-current] { color: var(--text); font-weight: 600; }
    .num { display: grid; place-items: center; width: 28px; height: 28px; border-radius: 50%; background: var(--surface-muted); font-size: var(--text-xs); font-weight: 700; }
    [aria-current] .num { background: var(--primary); color: var(--on-primary); }

    .cart-page.has-bar { padding-bottom: calc(var(--space-16) + 72px); }

    .empty { text-align: center; padding: var(--space-12) var(--space-5); }
    .empty-icon { display: inline-grid; place-items: center; width: 96px; height: 96px; border-radius: 50%; background: var(--primary-tint); color: var(--primary); margin-bottom: var(--space-4); }
    .empty-icon mat-icon { font-size: 48px; width: 48px; height: 48px; }
    .empty h2 { font-size: var(--text-2xl); }
    .empty p { color: var(--text-secondary); margin-bottom: var(--space-6); }

    .cart-layout { display: grid; gap: var(--space-6); align-items: start; }

    .basket { min-width: 0; padding: var(--space-4); }
    .basket-head { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; gap: var(--space-1) var(--space-3); padding-bottom: var(--space-3); border-bottom: 1px solid var(--border); }
    .basket-head h2 { margin: 0; font-size: var(--text-xl); }
    .basket-count { margin: 0; font-size: var(--text-sm); color: var(--text-secondary); }
    .shop { margin-top: var(--space-4); padding: var(--space-3) var(--space-4); border: 1px solid var(--border); border-radius: var(--radius-lg); background: var(--bg); }
    .shop-head { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-2); margin: 0; padding-bottom: var(--space-3); border-bottom: 1px solid var(--border); font-size: var(--text-base); }
    .shop-head .mat-icon { font-size: 20px; width: 20px; height: 20px; color: var(--primary); }
    .shop-name { overflow-wrap: anywhere; }
    .basket-foot { display: flex; flex-wrap: wrap; justify-content: space-between; gap: var(--space-2); margin-top: var(--space-3); }

    .lines { list-style: none; margin: 0; padding: 0; }
    .line { display: grid; grid-template-columns: 72px minmax(0, 1fr) auto; gap: var(--space-3); padding-block: var(--space-4); align-items: start; }
    .line + .line { border-top: 1px solid var(--border); }
    .thumb { width: 72px; height: 72px; border-radius: var(--radius-md); overflow: hidden; background: var(--surface-muted); display: grid; place-items: center; color: var(--text-muted); }
    .thumb img { width: 100%; height: 100%; object-fit: cover; }
    .line-body { min-width: 0; display: flex; flex-direction: column; gap: var(--space-1); }
    .line-name { color: var(--text); font-weight: 600; line-height: var(--leading-tight); overflow-wrap: anywhere; }
    .line-name:hover { color: var(--primary); }
    .line-unit { margin: 0; font-size: var(--text-sm); color: var(--text-muted); }
    .line-unit .price { color: var(--text-secondary); }
    .line-actions { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: var(--space-2); margin-top: var(--space-2); }
    .line-total { font-size: var(--text-lg); }
    .remove { margin: calc(var(--space-2) * -1) calc(var(--space-2) * -1) 0 0; color: var(--text-muted); }
    .remove:hover:not(:disabled) { color: var(--danger); background: var(--danger-soft); }
    .sk-text { display: block; height: 14px; width: 70%; margin-bottom: var(--space-2); }
    .sk-text.short { width: 40%; }

    .stepper { display: inline-flex; align-items: center; border: 1px solid var(--border-strong); border-radius: var(--radius-full); background: var(--surface); }
    .stepper button { width: var(--tap-target); height: var(--tap-target); display: grid; place-items: center; border: 0; background: none; border-radius: 50%; color: var(--text); cursor: pointer; transition: background-color var(--dur) var(--ease); }
    .stepper button:hover:not(:disabled) { background: var(--primary-tint); color: var(--primary); }
    .stepper button:disabled { color: var(--text-muted); opacity: 0.45; cursor: not-allowed; }
    .stepper mat-icon { font-size: 20px; width: 20px; height: 20px; }
    .stepper input { width: 3ch; min-width: 36px; border: 0; background: none; text-align: center; font-size: var(--text-base); font-weight: 600; color: var(--text); -moz-appearance: textfield; appearance: textfield; }
    .stepper input::-webkit-inner-spin-button, .stepper input::-webkit-outer-spin-button { -webkit-appearance: none; margin: 0; }

    .summary h2 { font-size: var(--text-xl); margin: var(--space-1) 0 var(--space-4); padding-bottom: var(--space-3); border-bottom: 1px solid var(--border); }
    .free-ship { margin-bottom: var(--space-4); padding: var(--space-3); border-radius: var(--radius-md); background: var(--primary-tint); font-size: var(--text-sm); color: var(--primary-strong); }
    .free-ship p { display: flex; align-items: center; gap: var(--space-2); margin: 0 0 var(--space-2); }
    .free-ship mat-icon { font-size: 20px; width: 20px; height: 20px; flex-shrink: 0; }
    .bar { height: 6px; border-radius: var(--radius-full); background: var(--primary-soft); overflow: hidden; }
    .bar span { display: block; height: 100%; background: var(--primary); border-radius: inherit; transition: width var(--dur-slow) var(--ease-out); }
    .rows { margin: 0; display: grid; gap: var(--space-3); }
    .rows div { display: flex; justify-content: space-between; gap: var(--space-3); font-size: var(--text-sm); }
    .rows dt { color: var(--text-secondary); }
    .rows dd { margin: 0; font-weight: 600; text-align: right; }
    .rows dd.free { color: var(--success); }
    .rows .total { padding-top: var(--space-3); border-top: 1px solid var(--border); align-items: baseline; }
    .rows .total dt { color: var(--text); font-weight: 700; font-size: var(--text-base); }
    .rows .total dd { font-size: var(--text-2xl); color: var(--accent); }
    .rows .total .currency { color: inherit; }
    .note { font-size: var(--text-xs); color: var(--text-muted); margin: var(--space-2) 0 var(--space-4); }

    .trust { display: grid; gap: var(--space-2); list-style: none; margin: var(--space-4) 0 0; padding: var(--space-3) var(--space-4); border: 1px solid var(--border); border-radius: var(--radius-md); background: var(--bg); font-size: var(--text-sm); color: var(--text-secondary); }
    .trust li { display: flex; align-items: center; gap: var(--space-2); }
    .trust .mat-icon { font-size: 18px; width: 18px; height: 18px; color: var(--primary); }
    .pay { margin-top: var(--space-4); text-align: center; }
    .pay p { display: inline-flex; align-items: center; gap: var(--space-1); font-size: var(--text-xs); color: var(--text-muted); margin-bottom: var(--space-3); }
    .pay p mat-icon { font-size: 16px; width: 16px; height: 16px; }
    .pay ul { list-style: none; margin: 0; padding: 0; display: flex; flex-wrap: wrap; justify-content: center; gap: var(--space-2); }
    .op { display: grid; place-items: center; min-width: 52px; height: 32px; padding: 0 var(--space-2); border-radius: var(--radius-sm); font-size: var(--text-xs); font-weight: 700; background: var(--surface-muted); color: var(--text-secondary); }
    .op mat-icon { font-size: 18px; width: 18px; height: 18px; }
    .op[data-op='orange_money'] { background: var(--accent-soft); color: var(--accent-hover); }
    .op[data-op='moov_money'] { background: var(--info-soft); color: var(--info); }
    .op[data-op='wave'] { background: var(--status-shipped-bg); color: var(--status-shipped); }

    .mobile-bar {
      position: fixed; left: 0; right: 0; z-index: var(--z-sticky);
      bottom: calc(var(--bottom-nav-height) + env(safe-area-inset-bottom));
      display: flex; align-items: center; justify-content: space-between; gap: var(--space-3);
      padding: var(--space-3) var(--gutter);
      background: var(--surface); border-top: 1px solid var(--border); box-shadow: var(--shadow-lg);
      animation: lm-fade-up var(--dur-slow) var(--ease-out) both;
    }
    .mobile-bar > div { display: flex; flex-direction: column; line-height: 1.2; }
    .mb-label { font-size: var(--text-xs); color: var(--text-muted); }
    .mobile-bar .price { font-size: var(--text-xl); }

    @media (min-width: 640px) {
      .basket { padding: var(--space-5); }
      .steps { display: flex; }
      .line { grid-template-columns: 96px minmax(0, 1fr) auto; gap: var(--space-4); }
      .thumb { width: 96px; height: 96px; }
    }
    @media (min-width: 768px) {
      .mobile-bar { bottom: 0; }
    }
    @media (min-width: 1024px) {
      .cart-page.has-bar { padding-bottom: var(--space-16); }
      .cart-layout { grid-template-columns: minmax(0, 1fr) 360px; gap: var(--space-8); }
      .summary { position: sticky; top: calc(var(--header-height) + var(--space-4)); }
      .mobile-bar { display: none; }
    }
  `]
})
export class CartComponent {
  private readonly cartService = inject(CartService);
  private readonly orderService = inject(OrderService);
  private readonly paymentService = inject(PaymentService);
  private readonly auth = inject(AuthService);
  private readonly notification = inject(NotificationService);
  private readonly dialog = inject(MatDialog);
  private readonly router = inject(Router);

  readonly cartItems = this.cartService.cartItems;
  readonly cartCount = this.cartService.itemCount;
  readonly loading = this.cartService.loading;

  /** Articles regroupés par boutique : chaque boutique prépare son propre colis. */
  readonly shops = computed<CartShop[]>(() => {
    const shops = new Map<number, CartShop>();
    for (const item of this.cartItems()) {
      const vendor = item.product?.vendor;
      const id = item.product?.vendorId ?? 0;
      let shop = shops.get(id);
      if (!shop) {
        shop = {
          id,
          name: vendor?.shopName ?? 'Boutique',
          place: [vendor?.location.region, vendor?.location.city].filter(Boolean).join(' · '),
          items: []
        };
        shops.set(id, shop);
      }
      shop.items.push(item);
    }
    return [...shops.values()];
  });
  readonly subtotal = this.cartService.totalAmount;

  /** Région de l'adresse par défaut de l'utilisateur connecté (sinon tarif national). */
  private readonly region = computed(() => this.auth.currentUser()?.address?.region ?? null);

  /** Estimation des frais de livraison standard, recalculée quand le panier change. */
  readonly quote = toSignal(
    toObservable(computed(() => ({ subtotal: this.subtotal(), region: this.region() }))).pipe(
      debounceTime(250),
      switchMap(({ subtotal, region }) =>
        subtotal > 0
          ? this.orderService.getShippingQuote(subtotal, region, 'standard').pipe(catchError(() => of(null)))
          : of(null)
      )
    ),
    { initialValue: null as ShippingQuote | null }
  );

  readonly remainingForFreeShipping = computed(() => {
    const q = this.quote();
    return q && q.shippingCost > 0 ? Math.max(0, q.freeShippingThreshold - this.subtotal()) : 0;
  });

  /** Avancement (0–100) vers le seuil de livraison offerte (barre de progression). */
  readonly freeShippingProgress = computed(() => {
    const q = this.quote();
    if (!q || q.shippingCost === 0 || !q.freeShippingThreshold) return 100;
    return Math.min(100, Math.round((this.subtotal() / q.freeShippingThreshold) * 100));
  });

  readonly total = computed(() => this.subtotal() + (this.quote()?.shippingCost ?? 0));

  readonly paymentMethods = toSignal(
    this.paymentService.getMethods().pipe(
      map(methods => methods.filter(m => m.enabled)),
      catchError(() => of([] as PaymentMethodInfo[]))
    ),
    { initialValue: [] as PaymentMethodInfo[] }
  );

  updateQuantity(itemId: number, quantity: number): void {
    if (quantity > 0) {
      this.cartService.updateQuantity(itemId, quantity);
    }
  }

  onQuantityChange(event: Event, itemId: number): void {
    const input = event.target as HTMLInputElement;
    const quantity = parseInt(input.value, 10);
    if (quantity > 0) {
      this.updateQuantity(itemId, quantity);
    } else {
      const current = this.cartItems().find(i => i.id === itemId);
      input.value = String(current?.quantity ?? 1);
    }
  }

  removeItem(itemId: number): void {
    this.cartService.removeFromCart(itemId);
  }

  clearCart(): void {
    this.dialog.open<ConfirmDialogComponent, ConfirmDialogData, boolean>(ConfirmDialogComponent, {
      data: {
        title: 'Vider le panier',
        message: 'Êtes-vous sûr de vouloir supprimer tous les articles de votre panier ?',
        confirmText: 'Vider',
        icon: 'remove_shopping_cart'
      },
      width: '400px'
    }).afterClosed().subscribe(confirmed => {
      if (confirmed) {
        this.cartService.clearCart();
        this.notification.info('Panier vidé');
      }
    });
  }

  checkout(): void {
    if (this.auth.isAuthenticated()) {
      this.router.navigate(['/checkout']);
    } else {
      this.router.navigate(['/auth/login'], { queryParams: { returnUrl: '/checkout' } });
    }
  }
}
