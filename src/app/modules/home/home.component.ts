import { Component, DestroyRef, ElementRef, OnInit, computed, inject, signal, viewChild } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Params, Router, RouterLink } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatIconModule } from '@angular/material/icon';
import { map } from 'rxjs';

import { ProductCardComponent } from '@shared/components/product-card/product-card.component';
import { EmptyStateComponent } from '@shared/components/empty-state/empty-state.component';
import { ErrorStateComponent } from '@shared/components/error-state/error-state.component';
import { AuthService } from '@core/services/auth.service';
import { ProductService } from '@core/services/product.service';
import { RegionService } from '@core/services/region.service';
import { VendorService } from '@core/services/vendor.service';
import { Product, Vendor } from '@shared/models/product.model';
import { Category } from '@shared/models/category.model';
import { Region } from '@shared/models/region.model';
import { ThumbDirective } from '@shared/utils/thumb.directive';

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
      <picture class="hero-photo">
        <source media="(min-width: 768px)" srcset="images/home/hero-1335.webp" width="1335" height="746">
        <img src="images/home/hero-800.webp" width="800" height="447" alt="" fetchpriority="high" decoding="async">
      </picture>
      <div class="container hero-inner">
        <span class="hero-kicker"><mat-icon aria-hidden="true">eco</mat-icon> Marché local du Burkina Faso</span>
        <h1 id="hero-title">Le meilleur du Burkina, <span>direct du producteur</span></h1>
        <p class="hero-lead">
          Commandez riz parfumé, fonio, beurre de karité, miel et Faso Dan Fani
          auprès de nos agriculteurs, coopératives et artisans locaux.
        </p>
        <div class="hero-actions">
          <a routerLink="/products" class="btn btn-lg btn-accent">
            Découvrir les produits <mat-icon aria-hidden="true">arrow_forward</mat-icon>
          </a>
          <a [routerLink]="sellLink().path" [queryParams]="sellLink().params" class="btn btn-lg btn-on-dark">Vendre mes produits</a>
        </div>
      </div>
    </section>

    <!-- Recherche et engagements -->
    <div class="container finder-wrap">
      <div class="finder">
        <form class="finder-form" role="search" (submit)="onSearch($event)">
          <div class="field">
            <label for="home-search" class="sr-only">Rechercher des produits</label>
            <mat-icon aria-hidden="true">search</mat-icon>
            <input #q id="home-search" name="q" type="search" autocomplete="off" enterkeyhint="search"
                   placeholder="Rechercher mil, karité, miel, riz…">
          </div>
          <div class="field">
            <label for="home-region" class="sr-only">Région</label>
            <mat-icon aria-hidden="true">place</mat-icon>
            <select #region id="home-region" name="regionId">
              <option value="">Tout le Burkina Faso</option>
              <option *ngFor="let r of regions()" [value]="r.id">{{ r.capital }} ({{ r.name }})</option>
            </select>
            <mat-icon aria-hidden="true">expand_more</mat-icon>
          </div>
          <button type="submit" class="btn btn-lg btn-primary">Rechercher</button>
        </form>
        <ul class="trust-list" aria-label="Nos engagements">
          <li *ngFor="let value of values">
            <span class="dot" [ngClass]="value.tone" aria-hidden="true"><mat-icon>{{ value.icon }}</mat-icon></span>
            {{ value.title }}
          </li>
        </ul>
      </div>
    </div>

    <!-- Catégories -->
    <section class="section" *ngIf="categories().length" aria-labelledby="cat-title">
      <div class="container">
        <div class="section-header">
          <div>
            <span class="eyebrow">Savoir-faire local</span>
            <h2 id="cat-title">Catégories populaires</h2>
          </div>
          <a routerLink="/products" class="see-all">Voir tout le catalogue <mat-icon aria-hidden="true">arrow_forward</mat-icon></a>
        </div>
        <ul class="categories stagger">
          <li *ngFor="let category of categories()">
            <a [routerLink]="['/products']" [queryParams]="{ category: category.slug }" class="card-interactive category">
              <img [appThumb]="category.image" alt="" loading="lazy" width="400" height="300">
              <span class="category-name">{{ category.name }} <mat-icon aria-hidden="true">arrow_forward</mat-icon></span>
            </a>
          </li>
        </ul>
      </div>
    </section>

    <!-- Produits du moment -->
    <section class="section section-tight" aria-labelledby="featured-title">
      <div class="container">
        <div class="section-header">
          <div>
            <span class="eyebrow">Récoltes &amp; créations</span>
            <h2 id="featured-title">Produits du moment</h2>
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
            message="Impossible de charger les produits du moment."
            (retry)="loadFeaturedProducts()">
          </app-error-state>

          <app-empty-state
            *ngIf="!featuredLoading() && !featuredError() && featuredProducts().length === 0"
            icon="inventory_2"
            title="Aucun produit à la une pour le moment"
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

    <!-- Deux parcours -->
    <section class="section paths" aria-label="Acheter ou vendre">
      <div class="container">
        <article class="card path">
          <img src="images/home/acheter.webp" alt="" loading="lazy" decoding="async" width="800" height="530">
          <div class="path-text">
            <span class="eyebrow">Pour les familles et acheteurs</span>
            <h2>J'achète des produits authentiques</h2>
            <p>Retrouvez les saveurs et le savoir-faire de nos régions, sans intermédiaire, à des prix affichés en FCFA.</p>
            <ul>
              <li *ngFor="let item of buyPoints"><span class="dot tone-primary"><mat-icon aria-hidden="true">{{ item.icon }}</mat-icon></span>{{ item.text }}</li>
            </ul>
            <a routerLink="/products" class="btn btn-lg btn-primary">Explorer le catalogue <mat-icon aria-hidden="true">arrow_forward</mat-icon></a>
          </div>
        </article>
        <article class="card path path-sell">
          <img src="images/home/vendre.webp" alt="" loading="lazy" decoding="async" width="800" height="530">
          <div class="path-text">
            <span class="eyebrow">Pour les producteurs &amp; coopératives</span>
            <h2>Je vends mes récoltes et créations</h2>
            <p>Ouvrez votre boutique en ligne et touchez des acheteurs dans tout le Burkina Faso.</p>
            <ul>
              <li *ngFor="let item of sellPoints"><span class="dot tone-accent"><mat-icon aria-hidden="true">{{ item.icon }}</mat-icon></span>{{ item.text }}</li>
            </ul>
            <a [routerLink]="sellLink().path" [queryParams]="sellLink().params" class="btn btn-lg btn-accent">
              {{ isVendor() ? 'Gérer ma boutique' : 'Ouvrir ma boutique' }} <mat-icon aria-hidden="true">arrow_forward</mat-icon>
            </a>
          </div>
        </article>
      </div>
    </section>

    <!-- Comment ça marche -->
    <section class="section section-tight" aria-labelledby="how-title">
      <div class="container">
        <div class="section-header">
          <div>
            <span class="eyebrow">Simple et transparent</span>
            <h2 id="how-title">Comment ça marche</h2>
          </div>
        </div>
        <ol class="card steps">
          <li *ngFor="let step of steps; let i = index">
            <span class="step-index" aria-hidden="true">{{ i + 1 }}</span>
            <div>
              <h3>{{ step.title }}</h3>
              <p>{{ step.text }}</p>
            </div>
          </li>
        </ol>
      </div>
    </section>

    <!-- Boutiques -->
    <section class="section" *ngIf="vendors().length" aria-labelledby="vendors-title">
      <div class="container">
        <div class="section-header">
          <div>
            <span class="eyebrow">Visages de LocalMarket</span>
            <h2 id="vendors-title">Nos producteurs partenaires</h2>
          </div>
          <a routerLink="/vendors" class="see-all">Toutes les boutiques <mat-icon aria-hidden="true">arrow_forward</mat-icon></a>
        </div>
        <ul class="vendors stagger">
          <li *ngFor="let vendor of vendors()">
            <a [routerLink]="['/vendors', vendor.id]" class="card card-interactive vendor">
              <span class="vendor-logo">
                <img *ngIf="vendor.logo; else initial" [appThumb]="vendor.logo" alt="" loading="lazy" width="64" height="64">
                <ng-template #initial><span aria-hidden="true">{{ vendor.shopName.charAt(0) }}</span></ng-template>
              </span>
              <span class="vendor-text">
                <strong>{{ vendor.shopName }}</strong>
                <span class="vendor-cat">{{ vendor.category }}</span>
                <span class="vendor-place"><mat-icon aria-hidden="true">place</mat-icon>{{ vendor.location.city }}</span>
              </span>
            </a>
          </li>
        </ul>
      </div>
    </section>
  `,
  styles: [`
    :host { display: block; }

    /* --- Boutons sur fond vert --- */
    .btn-light { background: var(--surface); color: var(--primary-strong); }
    .btn-light:hover { background: var(--primary-tint); color: var(--primary-strong); box-shadow: var(--shadow-md); }
    .btn-on-dark { background: transparent; color: var(--text-inverse); border-color: var(--text-inverse); }
    .btn-on-dark:hover { background: rgb(255 255 255 / 0.12); color: var(--text-inverse); }

    /* --- Héros : photo au-dessus du texte (mobile), derrière le texte (ordinateur) --- */
    .hero { position: relative; color: var(--text-inverse); background: var(--primary-strong); }
    .hero-photo img {
      display: block;
      width: 100%;
      height: auto;
      aspect-ratio: 16 / 9;
      object-fit: cover;
      object-position: 70% 30%;
    }
    .hero-inner { position: relative; padding-block: var(--space-6) 88px; }
    .hero-kicker {
      display: inline-flex;
      align-items: center;
      gap: var(--space-2);
      padding: var(--space-1) var(--space-3);
      border-radius: var(--radius-full);
      border: 1px solid rgb(255 255 255 / 0.25);
      background: rgb(255 255 255 / 0.12);
      color: var(--on-dark-accent);
      font-size: var(--text-sm);
      font-weight: 600;
    }
    .hero-kicker .mat-icon { font-size: 18px; width: 18px; height: 18px; }
    .hero h1 {
      margin: var(--space-4) 0;
      color: var(--text-inverse);
      max-width: none;
      font-size: clamp(1.75rem, 1.25rem + 2.2vw, 3rem);
      line-height: 1.15;
      text-wrap: wrap;
    }
    .hero h1 span { display: block; color: var(--on-dark-accent); }
    .hero-lead { max-width: 48ch; margin: 0 0 var(--space-6); }
    .hero-actions { display: flex; flex-wrap: wrap; gap: var(--space-3); }
    .hero-actions .btn { flex: 1 1 220px; }

    /* --- Carte de recherche, à cheval sur le héros --- */
    .finder-wrap { position: relative; margin-top: -56px; }
    .finder {
      padding: var(--space-4);
      border: 1px solid var(--border);
      border-radius: var(--radius-lg);
      background: var(--surface);
      box-shadow: var(--shadow-lg);
    }
    .finder-form { display: grid; gap: var(--space-3); }
    .field {
      display: flex;
      align-items: center;
      gap: var(--space-2);
      min-width: 0;
      padding-inline: var(--space-3);
      border: 1px solid var(--border);
      border-radius: var(--radius-md);
      background: var(--bg);
    }
    .field:focus-within { border-color: var(--primary); box-shadow: var(--focus-ring); }
    .field .mat-icon { flex: none; color: var(--primary); pointer-events: none; }
    .field input,
    .field select {
      flex: 1;
      min-width: 0;
      width: 100%;
      height: 50px;
      border: 0;
      outline: none;
      background: transparent;
      color: var(--text);
      text-overflow: ellipsis;
      appearance: none;
      cursor: inherit;
    }
    .field select { cursor: pointer; margin-right: -32px; padding-right: 32px; }
    .field input::placeholder { color: var(--text-muted); opacity: 1; }
    .trust-list {
      display: grid;
      gap: var(--space-3);
      margin: var(--space-4) 0 0;
      padding: var(--space-4) 0 0;
      border-top: 1px solid var(--border);
      list-style: none;
    }
    .trust-list li { display: flex; align-items: center; gap: var(--space-3); font-size: var(--text-sm); font-weight: 600; }
    /* --- Pastilles rondes d'icônes --- */
    .dot { display: inline-grid; place-items: center; flex: none; width: 36px; height: 36px; border-radius: var(--radius-full); }
    .dot .mat-icon { font-size: 20px; width: 20px; height: 20px; }
    .tone-primary { background: var(--primary-soft); color: var(--primary-strong); }
    .tone-accent { background: var(--accent-soft); color: var(--accent-hover); }

    /* --- Sections --- */
    .section-tight { padding-block: 0; }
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
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: var(--space-3);
      margin: 0;
      padding: 0;
      list-style: none;
    }
    .category {
      position: relative;
      display: block;
      overflow: hidden;
      border: 1px solid var(--border);
      border-radius: var(--radius-lg);
      background: var(--surface-muted);
    }
    .category img { display: block; width: 100%; height: 100%; aspect-ratio: 4 / 3; object-fit: cover; }
    .category-name {
      position: absolute;
      inset: auto var(--space-2) var(--space-2);
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: var(--space-1);
      min-height: 36px;
      padding: var(--space-1) var(--space-3);
      border-radius: 18px;
      background: var(--surface);
      color: var(--text);
      box-shadow: var(--shadow-sm);
      font-size: var(--text-sm);
      font-weight: 600;
      line-height: 1.25;
    }
    .category-name .mat-icon { flex: none; font-size: 18px; width: 18px; height: 18px; color: var(--primary); }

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

    /* --- J'achète / Je vends --- */
    .paths .container { display: grid; gap: var(--space-6); }
    .path { display: grid; padding: 0; overflow: hidden; }
    .path > img { display: block; width: 100%; height: 100%; aspect-ratio: 16 / 9; object-fit: cover; background: var(--surface-muted); }
    .path-text { padding: var(--space-5); }
    .path-sell .eyebrow { color: var(--accent); }
    .path h2 { margin: var(--space-2) 0; font-size: var(--text-2xl); }
    .path p { color: var(--text-secondary); }
    .path ul { display: grid; gap: var(--space-3); margin: 0 0 var(--space-6); padding: 0; list-style: none; }
    .path li { display: flex; align-items: center; gap: var(--space-3); font-size: var(--text-sm); }

    /* --- Étapes --- */
    .steps { display: grid; margin: 0; padding: 0 var(--space-5); list-style: none; }
    .steps li { display: flex; gap: var(--space-4); padding-block: var(--space-5); }
    .steps li + li { border-top: 1px solid var(--border); }
    .step-index {
      display: inline-grid;
      place-items: center;
      flex: none;
      width: 40px;
      height: 40px;
      border-radius: var(--radius-full);
      background: var(--primary);
      color: var(--on-primary);
      font-weight: 700;
    }
    .steps h3 { margin-bottom: var(--space-1); font-size: var(--text-lg); }
    .steps p { margin: 0; color: var(--text-secondary); font-size: var(--text-sm); }

    /* --- Boutiques --- */
    .vendors { display: grid; gap: var(--space-4); margin: 0; padding: 0; list-style: none; }
    .vendor { display: flex; align-items: center; gap: var(--space-4); height: 100%; padding: var(--space-4); color: var(--text); }
    .vendor:hover { color: var(--text); }
    .vendor-logo {
      display: grid;
      place-items: center;
      flex: none;
      width: 64px;
      height: 64px;
      overflow: hidden;
      border-radius: var(--radius-full);
      background: var(--primary-soft);
      color: var(--primary-strong);
      font-size: var(--text-2xl);
      font-weight: 700;
    }
    .vendor-logo img { width: 100%; height: 100%; object-fit: cover; }
    .vendor-text { display: grid; min-width: 0; font-size: var(--text-xs); overflow-wrap: anywhere; }
    .vendor-text strong { font-family: var(--font-heading); font-size: var(--text-base); }
    .vendor-cat { color: var(--primary); font-weight: 600; }
    .vendor-place { display: flex; align-items: center; gap: 2px; color: var(--text-secondary); }
    .vendor-place .mat-icon { font-size: 14px; width: 14px; height: 14px; }

    @media (min-width: 640px) {
      .hero-actions .btn { flex: 0 0 auto; }
      .trust-list { grid-template-columns: repeat(3, minmax(0, 1fr)); }
    }

    @media (min-width: 768px) {
      .hero { display: grid; min-height: clamp(400px, 40vw, 520px); overflow: hidden; }
      .hero-photo,
      .hero-inner { grid-area: 1 / 1; }
      .hero-photo { position: relative; }
      .hero-photo img { position: absolute; inset: 0; height: 100%; aspect-ratio: auto; object-position: 100% 25%; }
      .hero-photo::after {
        content: '';
        position: absolute;
        inset: 0;
        background: linear-gradient(90deg, var(--primary-strong) 25%, rgb(20 83 45 / 0.85) 45%, rgb(20 83 45 / 0) 75%);
      }
      .hero-inner { align-self: center; padding-block: var(--space-12) 104px; }
      .hero-inner > * { max-width: 560px; }
      .hero-lead { font-size: var(--text-lg); }
      .finder-form { grid-template-columns: minmax(0, 1.5fr) minmax(0, 1fr) auto; }
      .categories { grid-template-columns: repeat(4, minmax(0, 1fr)); gap: var(--space-4); }
      .products { grid-template-columns: repeat(4, minmax(0, 1fr)); gap: var(--space-4); }
      .vendors,
      .steps { grid-template-columns: repeat(3, minmax(0, 1fr)); }
      .steps { padding: var(--space-5); }
      .steps li { flex-direction: column; padding: 0 var(--space-5); }
      .steps li + li { border-top: 0; border-left: 1px solid var(--border); }
      .path { grid-template-columns: repeat(2, minmax(0, 1fr)); align-items: center; padding: var(--space-5); }
      .path > img { aspect-ratio: 3 / 2; border-radius: var(--radius-md); }
      .path-text { padding: 0 0 0 var(--space-5); }
      .path-sell > img { order: 1; }
      .path-sell .path-text { padding: 0 var(--space-5) 0 0; }
    }
  `]
})
export class HomeComponent implements OnInit {
  private readonly productService = inject(ProductService);
  private readonly vendorService = inject(VendorService);
  private readonly regionService = inject(RegionService);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);

  readonly featuredProducts = signal<Product[]>([]);
  readonly featuredLoading = signal(true);
  readonly featuredError = signal(false);
  readonly categories = signal<Category[]>([]);
  readonly vendors = signal<Vendor[]>([]);
  /** Régions actives, dans l'ordre alphabétique (ordre de l'API). */
  readonly regions = signal<Region[]>([]);

  readonly isVendor = inject(AuthService).isVendor;
  /** « Vendre » : la boutique d'un vendeur, sinon l'inscription vendeur. */
  readonly sellLink = computed<{ path: string; params: Params | null }>(() =>
    this.isVendor() ? { path: '/vendor-dashboard', params: null } : { path: '/auth/register', params: { role: 'vendor' } }
  );

  private readonly searchInput = viewChild.required<ElementRef<HTMLInputElement>>('q');
  private readonly regionSelect = viewChild.required<ElementRef<HTMLSelectElement>>('region');

  readonly skeletons = Array.from({ length: 4 });

  readonly values = [
    { icon: 'verified', title: 'Producteurs locaux', tone: 'tone-primary' },
    { icon: 'payments', title: 'Paiement à la livraison possible', tone: 'tone-accent' },
    { icon: 'local_shipping', title: 'Livraison suivie', tone: 'tone-primary' }
  ];

  readonly buyPoints = [
    { icon: 'eco', text: 'Des produits issus des producteurs et coopératives' },
    { icon: 'smartphone', text: 'Paiement mobile ou en espèces à la réception' },
    { icon: 'local_shipping', text: 'Commande suivie étape par étape' },
    { icon: 'verified_user', text: 'Boutiques contrôlées avant leur mise en ligne' }
  ];
  readonly sellPoints = [
    { icon: 'storefront', text: 'Une boutique dédiée à votre coopérative ou atelier' },
    { icon: 'account_balance_wallet', text: 'Vos ventes et vos reversements au même endroit' },
    { icon: 'inventory_2', text: 'Gestion simple des stocks et des commandes' },
    { icon: 'support_agent', text: 'Une équipe pour vous accompagner' }
  ];

  readonly steps = [
    { title: 'Choisissez vos produits', text: 'Cherchez par ville ou par catégorie et ajoutez les récoltes ou créations à votre panier.' },
    { title: 'Payez à votre convenance', text: 'Réglez par mobile money ou choisissez le paiement en espèces à la livraison.' },
    { title: 'Recevez chez vous', text: 'Suivez votre commande étape par étape, jusqu\'à sa remise chez vous ou au point de retrait.' }
  ];

  ngOnInit(): void {
    this.loadFeaturedProducts();

    this.productService.getCategories()
      .pipe(
        map(categories => categories.filter(c => c.isActive && !c.parentId).slice(0, 8)),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe({ next: categories => this.categories.set(categories) });

    this.regionService.getRegions()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({ next: regions => this.regions.set(regions.filter(r => r.isActive)), error: () => undefined });

    this.vendorService.getVendors({ sort: 'rating', size: 3 })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({ next: page => this.vendors.set(page.items), error: () => undefined });
  }

  /** Formulaire natif (sans FormsModule : 11 Ko de moins au premier chargement). */
  onSearch(event: Event): void {
    event.preventDefault();
    const q = this.searchInput().nativeElement.value.trim();
    const regionId = this.regionSelect().nativeElement.value;
    this.router.navigate(['/products'], { queryParams: { ...(q ? { q } : {}), ...(regionId ? { regionId } : {}) } });
  }

  loadFeaturedProducts(): void {
    this.featuredLoading.set(true);
    this.featuredError.set(false);
    this.productService.getProducts({ featured: true, size: 4 })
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

  trackById(_: number, product: Product): number {
    return product.id;
  }
}
