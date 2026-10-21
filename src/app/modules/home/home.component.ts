import { Component, DestroyRef, OnInit, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { map } from 'rxjs';

import { ProductCardComponent } from '@shared/components/product-card/product-card.component';
import { LoadingSpinnerComponent } from '@shared/components/loading-spinner/loading-spinner.component';
import { EmptyStateComponent } from '@shared/components/empty-state/empty-state.component';
import { ErrorStateComponent } from '@shared/components/error-state/error-state.component';
import { ProductService } from '@core/services/product.service';
import { StatisticsService } from '@core/services/statistics.service';
import { Product } from '@shared/models/product.model';
import { Category } from '@shared/models/category.model';
import { PublicStats } from '@shared/models/stats.model';

/** Teintes de fond des pastilles de catégories (variables du thème). */
const CATEGORY_TONES = ['tone-primary', 'tone-accent', 'tone-gold', 'tone-strong'];

@Component({
  selector: 'app-home',
  standalone: true,
  imports: [
    CommonModule,
    RouterLink,
    MatButtonModule,
    MatIconModule,
    ProductCardComponent,
    LoadingSpinnerComponent,
    EmptyStateComponent,
    ErrorStateComponent
  ],
  template: `
    <!-- Hero Section -->
    <section class="hero-section">
      <div class="hero-background"></div>
      <div class="hero-content">
        <div class="hero-text">
          <span class="hero-badge">🇧🇫 100% Burkinabè</span>
          <h1 class="hero-title">
            Découvrez les <span class="highlight">Trésors</span> du Burkina Faso
          </h1>
          <p class="hero-description">
            Connectez-vous directement aux producteurs locaux et soutenez l'économie burkinabè.
            Des produits authentiques, frais et de qualité.
          </p>
          <div class="hero-actions">
            <a routerLink="/products" mat-flat-button color="primary" class="hero-btn-primary">
              <mat-icon>shopping_bag</mat-icon>
              <span>Explorer les produits</span>
            </a>
            <a routerLink="/auth/register" [queryParams]="{ role: 'vendor' }" mat-stroked-button class="hero-btn-secondary">
              <mat-icon>store</mat-icon>
              <span>Devenir vendeur</span>
            </a>
          </div>
          <div class="hero-stats" *ngIf="stats() as s" aria-label="LocalMarket en chiffres">
            <div class="stat-item">
              <div class="stat-number">{{ s.products | number:'1.0-0' }}</div>
              <div class="stat-label">Produits</div>
            </div>
            <div class="stat-item">
              <div class="stat-number">{{ s.vendors | number:'1.0-0' }}</div>
              <div class="stat-label">Vendeurs</div>
            </div>
            <div class="stat-item">
              <div class="stat-number">{{ s.regions | number:'1.0-0' }}</div>
              <div class="stat-label">Régions</div>
            </div>
          </div>
        </div>
        <div class="hero-image" aria-hidden="true">
          <div class="floating-card card-1">
            <mat-icon>shopping_basket</mat-icon>
            <span>Produits Frais</span>
          </div>
          <div class="floating-card card-2">
            <mat-icon>verified</mat-icon>
            <span>Vendeurs vérifiés</span>
          </div>
          <div class="floating-card card-3">
            <mat-icon>local_shipping</mat-icon>
            <span>Livraison locale</span>
          </div>
        </div>
      </div>
    </section>

    <!-- Categories Section -->
    <section class="categories-section" *ngIf="categories().length">
      <div class="section-container">
        <div class="section-header">
          <h2 class="section-title">Catégories populaires</h2>
          <p class="section-subtitle">Explorez nos produits par catégorie</p>
        </div>
        <div class="categories-grid">
          <a *ngFor="let category of categories(); let i = index"
             [routerLink]="['/products']"
             [queryParams]="{ category: category.slug }"
             class="category-card">
            <div class="category-icon" [ngClass]="toneOf(i)" aria-hidden="true">
              <i class="pi" [ngClass]="category.icon || 'pi-tag'"></i>
            </div>
            <h3 class="category-name">{{ category.name }}</h3>
            <p class="category-count">{{ category.productCount }} produit{{ category.productCount > 1 ? 's' : '' }}</p>
          </a>
        </div>
      </div>
    </section>

    <!-- Featured Products Section -->
    <section class="featured-section">
      <div class="section-container">
        <div class="section-header">
          <h2 class="section-title">Produits vedettes</h2>
          <p class="section-subtitle">La sélection de nos producteurs du moment</p>
        </div>

        <app-loading-spinner *ngIf="featuredLoading()" message="Chargement des produits..."></app-loading-spinner>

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

        <div class="products-carousel" *ngIf="!featuredLoading() && featuredProducts().length">
          <div class="products-grid">
            <app-product-card
              *ngFor="let product of featuredProducts(); trackBy: trackById"
              [product]="product"
              class="product-item">
            </app-product-card>
          </div>
        </div>
        <div class="section-action">
          <a routerLink="/products" mat-stroked-button color="primary">
            Voir tous les produits
            <mat-icon>arrow_forward</mat-icon>
          </a>
        </div>
      </div>
    </section>

    <!-- How It Works Section -->
    <section class="how-it-works-section">
      <div class="section-container">
        <div class="section-header">
          <h2 class="section-title">Comment ça marche ?</h2>
          <p class="section-subtitle">Acheter local n'a jamais été aussi simple</p>
        </div>
        <div class="steps-grid">
          <div class="step-card">
            <div class="step-number" aria-hidden="true">1</div>
            <div class="step-icon" aria-hidden="true">
              <mat-icon>search</mat-icon>
            </div>
            <h3 class="step-title">Parcourez</h3>
            <p class="step-description">
              Explorez notre catalogue de produits locaux authentiques
            </p>
          </div>
          <div class="step-card">
            <div class="step-number" aria-hidden="true">2</div>
            <div class="step-icon" aria-hidden="true">
              <mat-icon>shopping_cart</mat-icon>
            </div>
            <h3 class="step-title">Commandez</h3>
            <p class="step-description">
              Ajoutez vos produits préférés au panier et payez par Mobile Money ou à la livraison
            </p>
          </div>
          <div class="step-card">
            <div class="step-number" aria-hidden="true">3</div>
            <div class="step-icon" aria-hidden="true">
              <mat-icon>local_shipping</mat-icon>
            </div>
            <h3 class="step-title">Recevez</h3>
            <p class="step-description">
              Suivez votre commande jusqu'à sa livraison chez vous
            </p>
          </div>
        </div>
      </div>
    </section>

    <!-- Values Section -->
    <section class="testimonials-section">
      <div class="section-container">
        <div class="section-header">
          <h2 class="section-title">Nos engagements</h2>
          <p class="section-subtitle">Ce qui guide LocalMarket au quotidien</p>
        </div>
        <div class="testimonials-grid">
          <div *ngFor="let value of values" class="testimonial-card value-card">
            <div class="value-icon" aria-hidden="true">
              <mat-icon>{{ value.icon }}</mat-icon>
            </div>
            <h3 class="value-title">{{ value.title }}</h3>
            <p class="testimonial-text value-text">{{ value.text }}</p>
          </div>
        </div>
      </div>
    </section>

    <!-- CTA Section -->
    <section class="cta-section">
      <div class="cta-content">
        <h2 class="cta-title">Prêt à soutenir l'économie locale ?</h2>
        <p class="cta-description">
          Créez votre compte et commandez directement auprès des producteurs burkinabè
        </p>
        <a routerLink="/auth/register" mat-flat-button color="primary" class="cta-btn">
          <mat-icon>person_add</mat-icon>
          <span>Créer un compte gratuit</span>
        </a>
      </div>
    </section>
  `,
  styles: [`
    /* Hero Section */
    .hero-section {
      position: relative;
      min-height: 600px;
      display: flex;
      align-items: center;
      overflow: hidden;
      padding: 2rem 1.5rem;
    }

    @media (min-width: 768px) {
      .hero-section {
        min-height: 700px;
        padding: 4rem 1.5rem;
      }
    }

    .hero-background {
      position: absolute;
      inset: 0;
      background: linear-gradient(135deg, #10b981 0%, #059669 50%, #047857 100%);
      opacity: 0.95;
    }

    .hero-background::before {
      content: '';
      position: absolute;
      inset: 0;
      background: url('data:image/svg+xml,<svg width="60" height="60" viewBox="0 0 60 60" xmlns="http://www.w3.org/2000/svg"><g fill="none" fill-rule="evenodd"><g fill="%23ffffff" fill-opacity="0.05"><path d="M36 34v-4h-2v4h-4v2h4v4h2v-4h4v-2h-4zm0-30V0h-2v4h-4v2h4v4h2V6h4V4h-4zM6 34v-4H4v4H0v2h4v4h2v-4h4v-2H6zM6 4V0H4v4H0v2h4v4h2V6h4V4H6z"/></g></g></svg>');
    }

    .hero-content {
      position: relative;
      max-width: 1400px;
      margin: 0 auto;
      display: grid;
      grid-template-columns: 1fr;
      gap: 3rem;
      align-items: center;
    }

    @media (min-width: 1024px) {
      .hero-content {
        grid-template-columns: 1fr 1fr;
      }
    }

    .hero-text {
      color: white;
      animation: fadeInUp 0.8s ease-out;
    }

    .hero-badge {
      display: inline-block;
      background: rgba(255, 255, 255, 0.2);
      padding: 0.5rem 1rem;
      border-radius: 50px;
      font-size: 0.9rem;
      font-weight: 600;
      margin-bottom: 1.5rem;
      backdrop-filter: blur(10px);
    }

    .hero-title {
      font-size: 2.5rem;
      font-weight: 800;
      line-height: 1.2;
      margin: 0 0 1.5rem 0;
    }

    @media (min-width: 768px) {
      .hero-title {
        font-size: 3.5rem;
      }
    }

    .highlight {
      background: linear-gradient(to right, #fbbf24, #f59e0b);
      -webkit-background-clip: text;
      -webkit-text-fill-color: transparent;
      background-clip: text;
    }

    .hero-description {
      font-size: 1.1rem;
      line-height: 1.7;
      opacity: 0.95;
      margin: 0 0 2rem 0;
      max-width: 600px;
    }

    .hero-actions {
      display: flex;
      flex-wrap: wrap;
      gap: 1rem;
      margin-bottom: 3rem;
    }

    .hero-btn-primary,
    .hero-btn-secondary {
      padding: 0 2rem !important;
      height: 48px !important;
      font-size: 1rem !important;
      font-weight: 600 !important;
      border-radius: 50px !important;
    }

    .hero-btn-secondary {
      background: rgba(255, 255, 255, 0.15) !important;
      color: white !important;
      border-color: rgba(255, 255, 255, 0.3) !important;
      backdrop-filter: blur(10px);
    }

    .hero-stats {
      display: grid;
      grid-template-columns: repeat(3, 1fr);
      gap: 2rem;
      max-width: 500px;
    }

    .stat-item {
      text-align: center;
    }

    .stat-number {
      font-size: 2rem;
      font-weight: 800;
      margin-bottom: 0.25rem;
    }

    .stat-label {
      font-size: 0.9rem;
      opacity: 0.9;
    }

    .hero-image {
      position: relative;
      height: 400px;
      display: none;
    }

    @media (min-width: 1024px) {
      .hero-image {
        display: block;
      }
    }

    .floating-card {
      position: absolute;
      background: white;
      padding: 1.25rem 1.5rem;
      border-radius: 16px;
      box-shadow: 0 20px 40px rgba(0, 0, 0, 0.15);
      display: flex;
      align-items: center;
      gap: 0.75rem;
      animation: float 3s ease-in-out infinite;
    }

    .floating-card mat-icon {
      color: #10b981;
      font-size: 28px;
      width: 28px;
      height: 28px;
    }

    .floating-card span {
      font-weight: 600;
      color: #1f2937;
    }

    .card-1 {
      top: 10%;
      left: 10%;
      animation-delay: 0s;
    }

    .card-2 {
      top: 45%;
      right: 15%;
      animation-delay: 1s;
    }

    .card-3 {
      bottom: 15%;
      left: 20%;
      animation-delay: 2s;
    }

    @keyframes float {
      0%, 100% { transform: translateY(0); }
      50% { transform: translateY(-20px); }
    }

    @keyframes fadeInUp {
      from {
        opacity: 0;
        transform: translateY(30px);
      }
      to {
        opacity: 1;
        transform: translateY(0);
      }
    }

    /* Sections */
    .section-container {
      max-width: 1400px;
      margin: 0 auto;
      padding: 4rem 1.5rem;
    }

    @media (max-width: 768px) {
      .section-container { padding: 2.5rem 1rem; }
    }

    .section-header {
      text-align: center;
      margin-bottom: 3rem;
    }

    .section-title {
      font-size: 2rem;
      font-weight: 800;
      color: #1f2937;
      margin: 0 0 0.75rem 0;
    }

    @media (max-width: 768px) {
      .section-title { font-size: 1.5rem; }
      .section-header { margin-bottom: 1.75rem; }
    }

    .section-subtitle {
      font-size: 1.1rem;
      color: #6b7280;
      margin: 0;
    }

    @media (max-width: 768px) {
      .section-subtitle { font-size: 0.95rem; }
    }

    .section-action {
      text-align: center;
      margin-top: 3rem;
    }

    /* Categories */
    .categories-section {
      background: #f9fafb;
    }

    .categories-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
      gap: 1.5rem;
    }

    @media (max-width: 600px) {
      .categories-grid { grid-template-columns: repeat(2, 1fr); gap: 1rem; }
      .category-card { padding: 1.25rem 1rem; }
    }

    .category-card {
      background: white;
      padding: 2rem 1.5rem;
      border-radius: 16px;
      text-align: center;
      text-decoration: none;
      transition: all 0.3s ease;
      border: 2px solid transparent;
    }

    .category-card:hover {
      transform: translateY(-8px);
      box-shadow: 0 12px 24px rgba(0, 0, 0, 0.1);
      border-color: #10b981;
    }

    .category-icon {
      width: 64px;
      height: 64px;
      border-radius: 16px;
      display: flex;
      align-items: center;
      justify-content: center;
      margin: 0 auto 1rem;
    }

    .category-icon mat-icon {
      font-size: 32px;
      width: 32px;
      height: 32px;
      color: white;
    }

    .category-name {
      font-size: 1.1rem;
      font-weight: 600;
      color: #1f2937;
      margin: 0 0 0.5rem 0;
    }

    .category-count {
      font-size: 0.9rem;
      color: #6b7280;
      margin: 0;
    }

    /* Products */
    .products-grid {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(280px, 1fr));
      gap: 2rem;
    }

    /* How It Works */
    .how-it-works-section {
      background: linear-gradient(to bottom, white, #f9fafb);
    }

    .steps-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(250px, 1fr));
      gap: 2rem;
    }

    .step-card {
      position: relative;
      text-align: center;
      padding: 2rem;
    }

    .step-number {
      position: absolute;
      top: 0;
      right: 1rem;
      font-size: 4rem;
      font-weight: 800;
      color: #10b981;
      opacity: 0.1;
    }

    .step-icon {
      width: 80px;
      height: 80px;
      background: linear-gradient(135deg, #10b981, #059669);
      border-radius: 50%;
      display: flex;
      align-items: center;
      justify-content: center;
      margin: 0 auto 1.5rem;
    }

    .step-icon mat-icon {
      font-size: 40px;
      width: 40px;
      height: 40px;
      color: white;
    }

    .step-title {
      font-size: 1.25rem;
      font-weight: 700;
      color: #1f2937;
      margin: 0 0 0.75rem 0;
    }

    .step-description {
      color: #6b7280;
      line-height: 1.6;
      margin: 0;
    }

    /* Testimonials */
    .testimonials-section {
      background: #f9fafb;
    }

    .testimonials-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(300px, 1fr));
      gap: 2rem;
    }

    .testimonial-card {
      background: white;
      padding: 2rem;
      border-radius: 16px;
      box-shadow: 0 4px 12px rgba(0, 0, 0, 0.05);
    }

    .testimonial-rating {
      display: flex;
      gap: 0.25rem;
      margin-bottom: 1rem;
    }

    .testimonial-rating mat-icon {
      color: #fbbf24;
      font-size: 20px;
      width: 20px;
      height: 20px;
    }

    .testimonial-text {
      font-style: italic;
      color: #4b5563;
      line-height: 1.7;
      margin: 0 0 1.5rem 0;
    }

    .testimonial-author {
      display: flex;
      align-items: center;
      gap: 1rem;
    }

    .author-avatar {
      width: 48px;
      height: 48px;
      border-radius: 50%;
      object-fit: cover;
    }

    .author-name {
      font-weight: 600;
      color: #1f2937;
    }

    .author-role {
      font-size: 0.9rem;
      color: #6b7280;
    }

    /* CTA Section */
    .cta-section {
      background: linear-gradient(135deg, #10b981, #059669);
      padding: 5rem 1.5rem;
    }

    .cta-content {
      max-width: 800px;
      margin: 0 auto;
      text-align: center;
      color: white;
    }

    .cta-title {
      font-size: 2.5rem;
      font-weight: 800;
      margin: 0 0 1rem 0;
    }

    @media (max-width: 768px) {
      .cta-title { font-size: 1.6rem; }
    }

    .cta-description {
      font-size: 1.2rem;
      opacity: 0.95;
      margin: 0 0 2rem 0;
    }

    @media (max-width: 768px) {
      .cta-description { font-size: 1rem; }
      .cta-section { padding: 3rem 1rem; }
    }

    .cta-btn {
      padding: 0 2.5rem !important;
      height: 56px !important;
      font-size: 1.1rem !important;
      font-weight: 600 !important;
      border-radius: 50px !important;
      background: white !important;
      color: #10b981 !important;
    }
    /* Pastilles de catégories (icônes PrimeIcons fournies par l'API) */
    .category-icon .pi {
      font-size: 28px;
      color: var(--on-primary);
    }

    .tone-primary { background: var(--primary); }
    .tone-accent { background: var(--accent); }
    .tone-gold { background: var(--gold); }
    .tone-strong { background: var(--primary-strong); }

    /* Engagements */
    .value-card {
      text-align: center;
    }

    .value-icon {
      width: 64px;
      height: 64px;
      border-radius: 50%;
      background: var(--primary-soft);
      display: flex;
      align-items: center;
      justify-content: center;
      margin: 0 auto 1rem;
    }

    .value-icon mat-icon {
      color: var(--primary);
      font-size: 32px;
      width: 32px;
      height: 32px;
    }

    .value-title {
      font-size: 1.15rem;
      font-weight: 700;
      color: var(--text);
      margin: 0 0 0.75rem 0;
    }

    .value-text {
      font-style: normal;
      margin: 0;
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

  /** Engagements de la plateforme (contenu éditorial, pas de faux avis clients). */
  readonly values = [
    {
      icon: 'agriculture',
      title: 'Directement du producteur',
      text: 'Chaque boutique est tenue par un producteur, une coopérative ou un artisan burkinabè.'
    },
    {
      icon: 'verified_user',
      title: 'Vendeurs validés',
      text: 'Les boutiques sont vérifiées par notre équipe avant d\'apparaître sur la plateforme.'
    },
    {
      icon: 'rate_review',
      title: 'Avis authentiques',
      text: 'Les avis « achat vérifié » proviennent de clients ayant reçu leur commande.'
    }
  ];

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

  trackById(_: number, product: Product): number {
    return product.id;
  }
}
