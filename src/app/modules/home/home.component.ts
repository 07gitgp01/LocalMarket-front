import { Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatIconModule } from '@angular/material/icon';
import { map } from 'rxjs';

import { ProductCardComponent } from '@shared/components/product-card/product-card.component';
import { EmptyStateComponent } from '@shared/components/empty-state/empty-state.component';
import { ErrorStateComponent } from '@shared/components/error-state/error-state.component';
import { ProductService } from '@core/services/product.service';
import { StatisticsService } from '@core/services/statistics.service';
import { PILOT_PAYMENT_METHODS, PaymentService, formatPaymentList } from '@core/services/payment.service';
import { PaymentMethod } from '@shared/models/order.model';
import { Product } from '@shared/models/product.model';
import { Category } from '@shared/models/category.model';
import { PublicStats } from '@shared/models/stats.model';
import { ThumbDirective } from '@shared/utils/thumb.directive';

/** Icône Material par famille de catégorie (les icônes « pi-* » de l'API ne sont pas chargées). */
const CATEGORY_ICONS: [RegExp, string][] = [
  [/cereal|grain|riz/, 'grass'],
  [/fruit|legume/, 'eco'],
  [/artisan/, 'palette'],
  [/textile|dan-fani|vetement|pagne/, 'checkroom'],
  [/karite|cosmet/, 'spa'],
  [/epice|condiment/, 'local_fire_department'],
  [/volaille|oeuf|viande/, 'egg'],
  [/miel|ruche/, 'emoji_nature'],
  [/boisson|jus/, 'local_cafe'],
  [/tubercule|igname|manioc/, 'agriculture']
];

/** Teintes de fond des pastilles de catégories (variables du thème). */
const CATEGORY_TONES = ['tone-primary', 'tone-accent', 'tone-gold'];

/** Présentation des moyens de paiement sur l'accueil. */
const PAYMENT_DISPLAY: Partial<Record<PaymentMethod, { name: string; hint: string; icon: string; tone: string }>> = {
  [PaymentMethod.WAVE]: { name: 'Wave', hint: 'Mobile money', icon: 'smartphone', tone: 'tone-gold' },
  [PaymentMethod.CASH_ON_DELIVERY]: { name: 'À la livraison', hint: 'Espèces à la réception', icon: 'payments', tone: 'tone-primary' },
  [PaymentMethod.ORANGE_MONEY]: { name: 'Orange Money', hint: 'Mobile money', icon: 'smartphone', tone: 'tone-accent' },
  [PaymentMethod.MOOV_MONEY]: { name: 'Moov Money', hint: 'Mobile money', icon: 'smartphone', tone: 'tone-primary' }
};

function upperFirst(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

@Component({
  selector: 'app-home',
  standalone: true,
  imports: [
        ThumbDirective,
    CommonModule,
    RouterLink,
    MatIconModule,
    ProductCardComponent,
    EmptyStateComponent,
    ErrorStateComponent
  ],
  template: `
    <!-- Héros -->
    <section class="hero" aria-labelledby="hero-title">
      <div class="container hero-inner">
        <div class="hero-text animate-in">
          <span class="hero-kicker">
            <mat-icon aria-hidden="true">verified</mat-icon> Marketplace 100&nbsp;% burkinabè
          </span>
          <h1 id="hero-title">Le meilleur du Burkina, direct du producteur</h1>
          <p class="hero-lead">
            Céréales, karité, Faso Dan Fani, miel… Commandez auprès de producteurs et d'artisans vérifiés,
            payez par mobile money ou à la livraison.
          </p>
          <div class="hero-actions">
            <a routerLink="/products" class="btn btn-lg btn-light">
              <mat-icon aria-hidden="true">storefront</mat-icon> Explorer le catalogue
            </a>
            <a routerLink="/vendors" class="btn btn-lg btn-on-dark">
              Rencontrer les producteurs
            </a>
          </div>

          <dl class="hero-stats" *ngIf="stats() as s">
            <div>
              <dt>Produits</dt>
              <dd>{{ s.products | number:'1.0-0' }}</dd>
            </div>
            <div>
              <dt>Vendeurs</dt>
              <dd>{{ s.vendors | number:'1.0-0' }}</dd>
            </div>
            <div>
              <dt>Régions</dt>
              <dd>{{ s.regions | number:'1.0-0' }}</dd>
            </div>
          </dl>
        </div>

        <div class="hero-visual" aria-hidden="true" *ngIf="heroImages().length === 3">
          <img *ngFor="let src of heroImages(); let i = index" [appThumb]="src" alt="" [class]="'tile tile-' + (i + 1)"
               loading="eager" decoding="async">
          <div class="hero-note">
            <mat-icon>smartphone</mat-icon>
            <div>
              <strong>Paiement simple</strong>
              <span>{{ paymentSummary() }}</span>
            </div>
          </div>
        </div>
      </div>
    </section>

    <!-- Engagements -->
    <section class="trust" aria-label="Nos engagements">
      <ul class="container trust-list stagger">
        <li *ngFor="let value of values">
          <span class="trust-icon" aria-hidden="true"><mat-icon>{{ value.icon }}</mat-icon></span>
          <div>
            <strong>{{ value.title }}</strong>
            <span>{{ value.text }}</span>
          </div>
        </li>
      </ul>
    </section>

    <!-- Catégories -->
    <section class="section" *ngIf="categories().length" aria-labelledby="cat-title">
      <div class="container">
        <div class="section-header">
          <div>
            <span class="eyebrow">Rayons</span>
            <h2 id="cat-title">Catégories populaires</h2>
          </div>
          <a routerLink="/products" class="see-all">Tout le catalogue <mat-icon aria-hidden="true">arrow_forward</mat-icon></a>
        </div>
        <ul class="categories stagger">
          <li *ngFor="let category of categories(); let i = index">
            <a [routerLink]="['/products']" [queryParams]="{ category: category.slug }" class="card card-interactive category">
              <span class="category-icon" [ngClass]="toneOf(i)" aria-hidden="true">
                <mat-icon>{{ iconOf(category) }}</mat-icon>
              </span>
              <span class="category-name">{{ category.name }}</span>
              <span class="category-count">{{ category.productCount }} produit{{ category.productCount > 1 ? 's' : '' }}</span>
            </a>
          </li>
        </ul>
      </div>
    </section>

    <!-- Produits vedettes -->
    <section class="section section-alt" aria-labelledby="featured-title">
      <div class="container">
        <div class="section-header">
          <div>
            <span class="eyebrow">Sélection</span>
            <h2 id="featured-title">Produits vedettes</h2>
            <p>La sélection de nos producteurs du moment</p>
          </div>
          <a routerLink="/products" class="see-all">Voir tous les produits <mat-icon aria-hidden="true">arrow_forward</mat-icon></a>
        </div>

        <div aria-live="polite" [attr.aria-busy]="featuredLoading()">
          <div class="products" *ngIf="featuredLoading()">
            <div class="product-skeleton" *ngFor="let s of skeletons">
              <div class="skeleton sk-media"></div>
              <div class="skeleton sk-line"></div>
              <div class="skeleton sk-line short"></div>
            </div>
            <span class="sr-only">Chargement des produits vedettes…</span>
          </div>

          <app-error-state
            *ngIf="featuredError() && !featuredLoading()"
            message="Impossible de charger les produits vedettes."
            (retry)="loadFeaturedProducts()">
          </app-error-state>

          <app-empty-state
            *ngIf="!featuredLoading() && !featuredError() && featuredProducts().length === 0"
            icon="inventory_2"
            title="Aucun produit vedette pour le moment"
            description="Parcourez tout le catalogue pour découvrir nos producteurs."
            actionLabel="Voir le catalogue"
            actionRoute="/products"
            [compact]="true">
          </app-empty-state>

          <div class="products stagger" *ngIf="!featuredLoading() && featuredProducts().length">
            <app-product-card
              *ngFor="let product of featuredProducts(); trackBy: trackById"
              [product]="product">
            </app-product-card>
          </div>
        </div>
      </div>
    </section>

    <!-- Comment ça marche -->
    <section class="section" aria-labelledby="how-title">
      <div class="container">
        <div class="section-header section-header-center">
          <div>
            <span class="eyebrow">Simple et sûr</span>
            <h2 id="how-title">Comment ça marche&nbsp;?</h2>
            <p>Trois étapes pour acheter local, où que vous soyez au Burkina.</p>
          </div>
        </div>
        <ol class="steps stagger">
          <li *ngFor="let step of steps; let i = index" class="card step">
            <span class="step-index" aria-hidden="true">{{ i + 1 }}</span>
            <span class="step-icon" aria-hidden="true"><mat-icon>{{ step.icon }}</mat-icon></span>
            <h3>{{ step.title }}</h3>
            <p>{{ step.text }}</p>
          </li>
        </ol>
      </div>
    </section>

    <!-- Paiement -->
    <section class="section section-tight" aria-labelledby="pay-title">
      <div class="container">
        <div class="card payments">
          <div class="payments-text">
            <span class="eyebrow">Paiement</span>
            <h2 id="pay-title">Payez comme vous en avez l'habitude</h2>
            <p>Mobile money confirmé en quelques secondes, ou règlement en espèces à la réception de votre commande.</p>
          </div>
          <ul class="pay-list stagger">
            <li *ngFor="let method of paymentMethods()" class="pay-item">
              <span class="pay-icon" [ngClass]="method.tone" aria-hidden="true"><mat-icon>{{ method.icon }}</mat-icon></span>
              <span>
                <strong>{{ method.name }}</strong>
                <small>{{ method.hint }}</small>
              </span>
            </li>
          </ul>
        </div>
      </div>
    </section>

    <!-- Devenir vendeur -->
    <section class="section" aria-labelledby="vendor-title">
      <div class="container">
        <div class="vendor-cta">
          <div class="vendor-text">
            <span class="vendor-kicker"><mat-icon aria-hidden="true">storefront</mat-icon> Producteurs, coopératives, artisans</span>
            <h2 id="vendor-title">Vendez vos produits dans tout le Burkina</h2>
            <p>Ouvrez votre boutique gratuitement, gérez vos commandes et encaissez par mobile money.</p>
          </div>
          <div class="vendor-actions">
            <a routerLink="/auth/register" [queryParams]="{ role: 'vendor' }" class="btn btn-lg btn-light">
              Devenir vendeur <mat-icon aria-hidden="true">arrow_forward</mat-icon>
            </a>
            <a routerLink="/vendors" class="btn btn-lg btn-on-dark">Voir les boutiques</a>
          </div>
        </div>
      </div>
    </section>
  `,
  styles: [`
    :host { display: block; }

    /* --- Boutons sur fond vert (héros, bandeau vendeur) --- */
    .btn-light {
      background: var(--surface);
      color: var(--primary-strong);
    }
    .btn-light:hover { background: var(--primary-tint); color: var(--primary-strong); box-shadow: var(--shadow-md); }
    .btn-on-dark {
      background: transparent;
      color: var(--text-inverse);
      border-color: rgb(255 255 255 / 0.6);
    }
    .btn-on-dark:hover { background: rgb(255 255 255 / 0.12); border-color: var(--text-inverse); color: var(--text-inverse); }

    /* --- Héros --- */
    .hero {
      position: relative;
      overflow: hidden;
      color: var(--text-inverse);
      background:
        radial-gradient(circle at 85% 15%, rgb(255 255 255 / 0.1), transparent 45%),
        radial-gradient(circle at 10% 110%, rgb(255 255 255 / 0.08), transparent 40%),
        linear-gradient(135deg, var(--primary-strong), var(--primary));
    }
    .hero-inner {
      display: grid;
      gap: var(--space-10);
      align-items: center;
      padding-block: var(--space-8) var(--space-10);
    }
    .hero-kicker {
      display: inline-flex;
      align-items: center;
      gap: var(--space-2);
      padding: var(--space-1) var(--space-3);
      border-radius: var(--radius-full);
      background: rgb(255 255 255 / 0.14);
      border: 1px solid rgb(255 255 255 / 0.25);
      font-size: var(--text-sm);
      font-weight: 600;
    }
    .hero-kicker .mat-icon { font-size: 18px; width: 18px; height: 18px; color: var(--gold-soft); }
    .hero h1 {
      color: var(--text-inverse);
      font-size: clamp(2rem, 1.3rem + 3.2vw, 3.4rem);
      line-height: 1.1;
      margin: var(--space-4) 0;
      max-width: 16ch;
    }
    .hero-lead {
      font-size: var(--text-base);
      max-width: 52ch;
      margin: 0 0 var(--space-8);
      color: var(--text-inverse);
    }
    .hero-actions { display: flex; flex-wrap: wrap; gap: var(--space-3); }
    .hero-actions .btn { flex: 1 1 220px; }

    .hero-stats {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: var(--space-4);
      max-width: 440px;
      margin: var(--space-8) 0 0;
      padding-top: var(--space-5);
      border-top: 1px solid rgb(255 255 255 / 0.25);
    }
    .hero-stats div { display: flex; flex-direction: column-reverse; }
    .hero-stats dt { font-size: var(--text-sm); }
    .hero-stats dd {
      margin: 0;
      font-family: var(--font-heading);
      font-weight: 700;
      font-size: var(--text-3xl);
      line-height: 1.1;
      font-variant-numeric: tabular-nums;
    }

    .hero-visual { display: none; }

    /* --- Bandeau de confiance --- */
    .trust { background: var(--surface); border-bottom: 1px solid var(--border); }
    .trust-list {
      list-style: none;
      margin-block: 0;
      display: grid;
      gap: var(--space-4);
      padding-block: var(--space-6);
    }
    .trust-list li { display: flex; align-items: flex-start; gap: var(--space-3); }
    .trust-list strong { display: block; color: var(--text); font-size: var(--text-sm); }
    .trust-list span { font-size: var(--text-sm); color: var(--text-secondary); }
    .trust-icon {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 40px;
      height: 40px;
      flex-shrink: 0;
      border-radius: var(--radius-md);
      background: var(--primary-tint);
      color: var(--primary);
    }

    /* --- Sections --- */
    .section-alt { background: var(--surface); border-block: 1px solid var(--border); }
    .section-tight { padding-block: 0; }
    .section-header-center { justify-content: center; text-align: center; }
    .section-header-center p { max-width: 52ch; margin-inline: auto; }
    .section-header .eyebrow { margin-bottom: var(--space-1); }
    .see-all {
      display: inline-flex;
      align-items: center;
      gap: var(--space-1);
      min-height: var(--tap-target);
      font-weight: 600;
      font-size: var(--text-sm);
    }
    .see-all .mat-icon { font-size: 18px; width: 18px; height: 18px; transition: transform var(--dur) var(--ease); }
    .see-all:hover .mat-icon { transform: translateX(3px); }

    /* --- Catégories --- */
    .categories {
      list-style: none;
      margin: 0;
      padding: 0;
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: var(--space-3);
    }
    .category {
      display: flex;
      flex-direction: column;
      align-items: flex-start;
      gap: var(--space-1);
      height: 100%;
      padding: var(--space-4);
      color: var(--text);
    }
    .category:hover { color: var(--text); }
    .category-icon {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 48px;
      height: 48px;
      margin-bottom: var(--space-2);
      border-radius: var(--radius-md);
    }
    .category-name { font-weight: 600; line-height: 1.3; }
    .category-count { font-size: var(--text-sm); color: var(--text-muted); }

    .tone-primary { background: var(--primary-soft); color: var(--primary-strong); }
    .tone-accent { background: var(--accent-soft); color: var(--accent-hover); }
    .tone-gold { background: var(--gold-soft); color: var(--warning); }

    /* --- Produits --- */
    .products {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(148px, 1fr));
      gap: var(--space-3);
    }
    .product-skeleton {
      display: flex;
      flex-direction: column;
      gap: var(--space-2);
      padding-bottom: var(--space-3);
      border: 1px solid var(--border);
      border-radius: var(--radius-lg);
      background: var(--surface);
      overflow: hidden;
    }
    .sk-media { aspect-ratio: 4 / 3; border-radius: 0; }
    .sk-line { height: 14px; margin-inline: var(--space-3); }
    .sk-line.short { width: 50%; }

    /* --- Étapes --- */
    .steps {
      list-style: none;
      margin: 0;
      padding: 0;
      display: grid;
      gap: var(--space-4);
    }
    .step { position: relative; padding: var(--space-6); }
    .step-index {
      position: absolute;
      top: var(--space-4);
      right: var(--space-5);
      font-family: var(--font-heading);
      font-weight: 700;
      font-size: var(--text-3xl);
      color: var(--primary-border);
      line-height: 1;
    }
    .step-icon {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 52px;
      height: 52px;
      margin-bottom: var(--space-4);
      border-radius: var(--radius-full);
      background: var(--primary);
      color: var(--on-primary);
    }
    .step h3 { margin-bottom: var(--space-2); }
    .step p { margin: 0; color: var(--text-secondary); }

    /* --- Paiement --- */
    .payments {
      display: grid;
      gap: var(--space-6);
      padding: var(--space-6);
    }
    .payments-text h2 { font-size: var(--text-2xl); margin-top: var(--space-1); }
    .payments-text p { margin: 0; color: var(--text-secondary); }
    .pay-list {
      list-style: none;
      margin: 0;
      padding: 0;
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(min(100%, 200px), 1fr));
      gap: var(--space-3);
    }
    .pay-item {
      display: flex;
      align-items: center;
      gap: var(--space-3);
      padding: var(--space-3);
      border: 1px solid var(--border);
      border-radius: var(--radius-md);
      background: var(--bg);
    }
    .pay-item strong { display: block; font-size: var(--text-sm); }
    .pay-item small { font-size: var(--text-xs); color: var(--text-muted); }
    .pay-icon {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 40px;
      height: 40px;
      flex-shrink: 0;
      border-radius: var(--radius-md);
    }

    /* --- Bandeau vendeur --- */
    .vendor-cta {
      display: grid;
      gap: var(--space-6);
      padding: var(--space-8) var(--space-6);
      border-radius: var(--radius-xl);
      color: var(--text-inverse);
      background:
        radial-gradient(circle at 100% 0%, rgb(255 255 255 / 0.12), transparent 50%),
        linear-gradient(135deg, var(--primary-strong), var(--primary));
      box-shadow: var(--shadow-lg);
    }
    .vendor-kicker {
      display: inline-flex;
      align-items: center;
      gap: var(--space-2);
      font-size: var(--text-sm);
      font-weight: 600;
    }
    .vendor-kicker .mat-icon { font-size: 20px; width: 20px; height: 20px; }
    .vendor-cta h2 { color: var(--text-inverse); margin: var(--space-2) 0; }
    .vendor-cta p { margin: 0; max-width: 52ch; }
    .vendor-actions { display: flex; flex-wrap: wrap; gap: var(--space-3); }
    .vendor-actions .btn { flex: 1 1 200px; }

    @media (min-width: 640px) {
      .hero-lead { font-size: var(--text-lg); }
      .categories { grid-template-columns: repeat(auto-fill, minmax(180px, 1fr)); gap: var(--space-4); }
      .trust-list { grid-template-columns: repeat(3, minmax(0, 1fr)); }
      .steps { grid-template-columns: repeat(3, minmax(0, 1fr)); }
      .hero-actions .btn,
      .vendor-actions .btn { flex: 0 0 auto; }
    }

    @media (min-width: 768px) {
      .products { grid-template-columns: repeat(auto-fill, minmax(220px, 1fr)); gap: var(--space-5); }
      .vendor-cta { padding: var(--space-12); }
    }

    @media (min-width: 1024px) {
      .hero-inner {
        grid-template-columns: minmax(0, 1.1fr) minmax(0, 1fr);
        padding-block: var(--space-16);
      }
      .hero-visual {
        position: relative;
        display: grid;
        grid-template-columns: 1.2fr 1fr;
        grid-template-rows: 1fr 1fr;
        gap: var(--space-4);
        height: 420px;
      }
      .tile {
        width: 100%;
        height: 100%;
        object-fit: cover;
        border-radius: var(--radius-xl);
        border: 4px solid rgb(255 255 255 / 0.2);
        box-shadow: var(--shadow-xl);
      }
      .tile-1 { grid-row: 1 / 3; }
      .hero-note {
        position: absolute;
        left: -24px;
        bottom: 28px;
        display: flex;
        align-items: center;
        gap: var(--space-3);
        padding: var(--space-3) var(--space-4);
        border-radius: var(--radius-lg);
        background: var(--surface);
        color: var(--text);
        box-shadow: var(--shadow-xl);
      }
      .hero-note .mat-icon { color: var(--primary); }
      .hero-note strong { display: block; font-size: var(--text-sm); }
      .hero-note span { font-size: var(--text-xs); color: var(--text-muted); }

      .payments { grid-template-columns: minmax(0, 1fr) minmax(0, 1.3fr); align-items: center; padding: var(--space-8); }
      .vendor-cta { grid-template-columns: minmax(0, 1fr) auto; align-items: center; }
    }
  `]
})
export class HomeComponent implements OnInit {
  private readonly productService = inject(ProductService);
  private readonly statisticsService = inject(StatisticsService);
  private readonly destroyRef = inject(DestroyRef);

  readonly featuredProducts = signal<Product[]>([]);
  readonly featuredLoading = signal(true);
  readonly featuredError = signal(false);
  readonly categories = signal<Category[]>([]);
  readonly stats = signal<PublicStats | null>(null);

  /** Trois visuels réels (images des catégories) pour la mosaïque du héros. */
  readonly heroImages = computed(() =>
    this.categories().map(c => c.image).filter((src): src is string => !!src).slice(0, 3)
  );

  readonly skeletons = Array.from({ length: 4 });

  /** Engagements de la plateforme (contenu éditorial, pas de faux avis clients). */
  readonly values = [
    {
      icon: 'agriculture',
      title: 'Directement du producteur',
      text: 'Producteurs, coopératives et artisans burkinabè.'
    },
    {
      icon: 'verified_user',
      title: 'Vendeurs validés',
      text: 'Chaque boutique est vérifiée par notre équipe.'
    },
    {
      icon: 'rate_review',
      title: 'Avis authentiques',
      text: 'Seuls les clients livrés peuvent laisser un avis « achat vérifié ».'
    }
  ];

  private readonly acceptedPayments = toSignal(inject(PaymentService).getAcceptedCodes(), { initialValue: [...PILOT_PAYMENT_METHODS] });
  /** « Wave ou à la livraison » : ce qui est réellement accepté (pilote : Wave et espèces). */
  readonly paymentSummary = computed(() => upperFirst(formatPaymentList(this.acceptedPayments())));

  readonly steps = [
    { icon: 'search', title: 'Choisissez', text: 'Parcourez le catalogue par catégorie, région ou producteur et ajoutez vos produits au panier.' },
    { icon: 'smartphone', title: 'Payez simplement', text: 'Par mobile money ou en espèces à la livraison, selon votre préférence.' },
    { icon: 'local_shipping', title: 'Faites-vous livrer', text: 'Suivez votre commande étape par étape jusqu\'à sa remise, chez vous ou au point de retrait.' }
  ];

  readonly paymentMethods = computed(() =>
    this.acceptedPayments().map(code => PAYMENT_DISPLAY[code]).filter(method => !!method)
  );

  ngOnInit(): void {
    this.loadFeaturedProducts();

    this.productService.getCategories()
      .pipe(
        map(categories => categories.filter(c => c.isActive && !c.parentId).slice(0, 6)),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe({ next: categories => this.categories.set(categories) });

    this.statisticsService.getPublicStats()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({ next: stats => this.stats.set(stats) });
  }

  loadFeaturedProducts(): void {
    this.featuredLoading.set(true);
    this.featuredError.set(false);
    this.productService.getProducts({ featured: true, size: 8 })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: page => {
          this.featuredProducts.set(page.items);
          this.featuredLoading.set(false);
        },
        error: () => {
          this.featuredError.set(true);
          this.featuredLoading.set(false);
        }
      });
  }

  toneOf(index: number): string {
    return CATEGORY_TONES[index % CATEGORY_TONES.length];
  }

  iconOf(category: Category): string {
    const key = `${category.slug} ${category.name}`.toLowerCase();
    return CATEGORY_ICONS.find(([pattern]) => pattern.test(key))?.[1] ?? 'category';
  }

  trackById(_: number, product: Product): number {
    return product.id;
  }
}
