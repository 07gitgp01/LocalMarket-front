import { Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { CommonModule } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import {
  AbstractControl,
  FormArray,
  FormControl,
  FormGroup,
  NonNullableFormBuilder,
  ReactiveFormsModule,
  ValidationErrors,
  ValidatorFn,
  Validators
} from '@angular/forms';
import { MatIconModule } from '@angular/material/icon';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import { EMPTY, catchError, finalize, map, of, switchMap, tap } from 'rxjs';

import { ProductService } from '@core/services/product.service';
import { NotificationService } from '@core/services/notification.service';
import { PRODUCT_UNITS, Product, ProductInput, ProductUnit } from '@shared/models/product.model';
import { Category } from '@shared/models/category.model';
import { ApiError } from '@shared/models/common.model';
import { ErrorStateComponent } from '@shared/components/error-state/error-state.component';

const MAX_IMAGES = 10;
const MAX_TAGS = 20;
const URL_PATTERN = /^https?:\/\/\S+$/i;
const ATTRIBUTE_SUGGESTIONS = ['origin', 'certification', 'variété', 'conditionnement', 'conservation'];

/** maxOrder ≥ minOrder (même règle que l'API). */
const orderRangeValidator: ValidatorFn = (group: AbstractControl): ValidationErrors | null => {
  const min = group.get('minOrder')?.value as number | null;
  const max = group.get('maxOrder')?.value as number | null;
  return min != null && max != null && max < min ? { orderRange: true } : null;
};

type AttributeGroup = FormGroup<{ key: FormControl<string>; value: FormControl<string> }>;

interface ValidationDetail {
  field: string;
  message: string;
}

@Component({
  selector: 'app-product-form',
  standalone: true,
  imports: [
    CommonModule, ReactiveFormsModule, RouterLink,
MatIconModule, MatFormFieldModule, MatInputModule, MatSelectModule, MatSlideToggleModule,
ErrorStateComponent
  ],
  template: `
    <header class="page-header animate-in">
      <div>
        <a class="bo-back" routerLink="/vendor-dashboard/products"><mat-icon aria-hidden="true">arrow_back</mat-icon> Mes produits</a>
        <h1>{{ isEdit() ? 'Modifier le produit' : 'Nouveau produit' }}</h1>
        <p class="page-subtitle">Les champs marqués * sont obligatoires. Un produit masqué reste un brouillon invisible des clients.</p>
      </div>
    </header>

    @if (isLoading()) {
      <div class="bo-stack" aria-busy="true" aria-label="Chargement du produit">
        @for (i of [1, 2, 3]; track i) { <div class="skeleton pf-skel"></div> }
      </div>
    } @else if (loadError()) {
      <app-error-state title="Produit introuvable" message="Impossible de charger ce produit." (retry)="retry()"></app-error-state>
    } @else {
      <form [formGroup]="form" (ngSubmit)="submit()" class="pf-layout" novalidate>
        <div class="bo-form">
          <div aria-live="polite">
            @if (generalErrors().length > 0) {
              <div class="bo-alert" data-tone="danger" role="alert">
                <mat-icon aria-hidden="true">error_outline</mat-icon>
                <div>
                  <strong>L'enregistrement a échoué</strong>
                  <ul>@for (e of generalErrors(); track $index) { <li>{{ e }}</li> }</ul>
                </div>
              </div>
            }
          </div>

          <!-- Informations -->
          <section class="bo-section" aria-labelledby="pf-info">
            <div class="bo-section-head">
              <span class="bo-section-icon" aria-hidden="true"><mat-icon>description</mat-icon></span>
              <div>
                <h2 id="pf-info">Informations</h2>
                <p class="bo-help">Un nom clair et une description précise (origine, goût, usage) aident vos clients à choisir.</p>
              </div>
            </div>
            <div class="bo-fields">
              <mat-form-field appearance="outline" class="bo-span-all">
                <mat-label>Nom du produit</mat-label>
                <input matInput formControlName="name" maxlength="200" required>
                <mat-hint align="end">{{ form.controls.name.value.length }}/200</mat-hint>
                @if (form.controls.name.hasError('required')) { <mat-error>Le nom est obligatoire</mat-error> }
                @if (form.controls.name.hasError('minlength')) { <mat-error>2 caractères minimum</mat-error> }
                @if (form.controls.name.hasError('server')) { <mat-error>{{ form.controls.name.getError('server') }}</mat-error> }
              </mat-form-field>
              <mat-form-field appearance="outline" class="bo-span-all">
                <mat-label>Description</mat-label>
                <textarea matInput formControlName="description" rows="5" maxlength="10000"></textarea>
                @if (form.controls.description.hasError('server')) { <mat-error>{{ form.controls.description.getError('server') }}</mat-error> }
              </mat-form-field>
              <mat-form-field appearance="outline">
                <mat-label>Catégorie</mat-label>
                <mat-select formControlName="categoryId" required>
                  @for (c of categories(); track c.id) { <mat-option [value]="c.id">{{ c.name }}</mat-option> }
                </mat-select>
                @if (form.controls.categoryId.hasError('required')) { <mat-error>Choisissez une catégorie</mat-error> }
                @if (form.controls.categoryId.hasError('server')) { <mat-error>{{ form.controls.categoryId.getError('server') }}</mat-error> }
              </mat-form-field>
              <mat-form-field appearance="outline">
                <mat-label>Sous-catégorie (optionnel)</mat-label>
                <input matInput formControlName="subCategory" maxlength="100">
                @if (form.controls.subCategory.hasError('server')) { <mat-error>{{ form.controls.subCategory.getError('server') }}</mat-error> }
              </mat-form-field>
            </div>
          </section>

          <!-- Prix & stock -->
          <section class="bo-section" aria-labelledby="pf-price">
            <div class="bo-section-head">
              <span class="bo-section-icon" data-tone="accent" aria-hidden="true"><mat-icon>sell</mat-icon></span>
              <div>
                <h2 id="pf-price">Prix & stock</h2>
                <p class="bo-help">Montants entiers en FCFA. Le prix barré affiche une promotion ; sous 5 unités, le stock est signalé « faible ».</p>
              </div>
            </div>
            <div class="bo-fields bo-fields-3">
              <mat-form-field appearance="outline">
                <mat-label>Prix (FCFA)</mat-label>
                <input matInput type="number" inputmode="numeric" formControlName="price" min="0" step="1" required>
                @if (form.controls.price.hasError('required')) { <mat-error>Le prix est obligatoire</mat-error> }
                @if (form.controls.price.hasError('min')) { <mat-error>Le prix doit être positif</mat-error> }
                @if (form.controls.price.hasError('max')) { <mat-error>Prix trop élevé</mat-error> }
                @if (form.controls.price.hasError('pattern')) { <mat-error>Montant entier uniquement</mat-error> }
                @if (form.controls.price.hasError('server')) { <mat-error>{{ form.controls.price.getError('server') }}</mat-error> }
              </mat-form-field>
              <mat-form-field appearance="outline">
                <mat-label>Prix barré (optionnel)</mat-label>
                <input matInput type="number" inputmode="numeric" formControlName="compareAtPrice" min="0" step="1">
                @if (form.controls.compareAtPrice.hasError('min')) { <mat-error>Doit être positif</mat-error> }
                @if (form.controls.compareAtPrice.hasError('server')) { <mat-error>{{ form.controls.compareAtPrice.getError('server') }}</mat-error> }
              </mat-form-field>
              <mat-form-field appearance="outline">
                <mat-label>Unité de vente</mat-label>
                <mat-select formControlName="unit">
                  @for (u of units; track u) { <mat-option [value]="u">{{ u }}</mat-option> }
                </mat-select>
              </mat-form-field>
              <mat-form-field appearance="outline">
                <mat-label>Stock</mat-label>
                <input matInput type="number" inputmode="numeric" formControlName="stock" min="0" step="1">
                @if (form.controls.stock.hasError('min')) { <mat-error>Le stock ne peut pas être négatif</mat-error> }
                @if (form.controls.stock.hasError('server')) { <mat-error>{{ form.controls.stock.getError('server') }}</mat-error> }
              </mat-form-field>
              <mat-form-field appearance="outline">
                <mat-label>Commande minimum</mat-label>
                <input matInput type="number" inputmode="numeric" formControlName="minOrder" min="1" step="1">
                @if (form.controls.minOrder.hasError('min') || form.controls.minOrder.hasError('required')) { <mat-error>Au moins 1</mat-error> }
                @if (form.controls.minOrder.hasError('server')) { <mat-error>{{ form.controls.minOrder.getError('server') }}</mat-error> }
              </mat-form-field>
              <mat-form-field appearance="outline">
                <mat-label>Commande maximum (optionnel)</mat-label>
                <input matInput type="number" inputmode="numeric" formControlName="maxOrder" min="1" step="1">
                @if (form.controls.maxOrder.hasError('min')) { <mat-error>Au moins 1</mat-error> }
                @if (form.controls.maxOrder.hasError('server')) { <mat-error>{{ form.controls.maxOrder.getError('server') }}</mat-error> }
              </mat-form-field>
            </div>
            @if (form.hasError('orderRange') && (form.controls.maxOrder.touched || form.controls.minOrder.touched)) {
              <p class="bo-field-error" role="alert">La commande maximum doit être supérieure ou égale à la commande minimum.</p>
            }
          </section>

          <!-- Images -->
          <section class="bo-section" aria-labelledby="pf-images">
            <div class="bo-section-head">
              <span class="bo-section-icon" data-tone="info" aria-hidden="true"><mat-icon>photo_library</mat-icon></span>
              <div>
                <h2 id="pf-images">Photos <span class="bo-count">{{ images.length }}/{{ maxImages }}</span></h2>
                <p class="bo-help">Collez le lien (https) d'une photo nette, de préférence carrée. La première image est l'image principale.</p>
              </div>
            </div>
            <div class="bo-inline">
              <mat-form-field appearance="outline">
                <mat-label>URL de l'image</mat-label>
                <input matInput [formControl]="imageUrl" type="url" inputmode="url" placeholder="https://…" (keydown.enter)="$event.preventDefault(); addImage()">
                @if (imageUrl.hasError('pattern')) { <mat-error>URL invalide (http(s)://…)</mat-error> }
              </mat-form-field>
              <button type="button" class="btn btn-secondary" (click)="addImage()" [disabled]="!imageUrl.value || imageUrl.invalid || images.length >= maxImages">
                <mat-icon aria-hidden="true">add_photo_alternate</mat-icon> Ajouter
              </button>
            </div>
            @if (form.controls.images.hasError('server')) { <p class="bo-field-error" role="alert">{{ form.controls.images.getError('server') }}</p> }
            <ul class="bo-images" aria-live="polite">
              @for (ctrl of images.controls; track ctrl; let i = $index) {
                <li class="bo-image">
                  <img [src]="ctrl.value" [alt]="'Photo ' + (i + 1) + ' du produit'" loading="lazy">
                  @if (i === 0) { <span class="badge badge-primary">Principale</span> }
                  <div class="bo-image-actions">
                    @if (i > 0) {
                      <button type="button" class="btn btn-outline btn-icon" (click)="moveImageFirst(i)"
                        [attr.aria-label]="'Définir la photo ' + (i + 1) + ' comme principale'" title="Définir comme principale">
                        <mat-icon aria-hidden="true">star</mat-icon>
                      </button>
                    }
                    <button type="button" class="btn btn-outline btn-icon" (click)="removeImage(i)"
                      [attr.aria-label]="'Retirer la photo ' + (i + 1)" title="Retirer">
                      <mat-icon aria-hidden="true">close</mat-icon>
                    </button>
                  </div>
                </li>
              } @empty {
                <li class="bo-dropzone"><mat-icon aria-hidden="true">image</mat-icon>Aucune photo</li>
              }
            </ul>
          </section>

          <!-- Étiquettes & caractéristiques -->
          <section class="bo-section" aria-labelledby="pf-attrs">
            <div class="bo-section-head">
              <span class="bo-section-icon" data-tone="gold" aria-hidden="true"><mat-icon>label</mat-icon></span>
              <div>
                <h2 id="pf-attrs">Étiquettes & caractéristiques</h2>
                <p class="bo-help">Les étiquettes facilitent la recherche ; les caractéristiques (origine, certification…) s'affichent sur la fiche.</p>
              </div>
            </div>
            <mat-form-field appearance="outline" class="pf-full">
              <mat-label>Étiquettes (séparées par des virgules)</mat-label>
              <input matInput formControlName="tags" placeholder="bio, local, frais">
              <mat-hint>{{ tagList().length }}/{{ maxTags }}</mat-hint>
              @if (form.controls.tags.hasError('maxTags')) { <mat-error>{{ maxTags }} étiquettes maximum</mat-error> }
              @if (form.controls.tags.hasError('server')) { <mat-error>{{ form.controls.tags.getError('server') }}</mat-error> }
            </mat-form-field>

            <div class="pf-attrs" formArrayName="attributes">
              @for (attr of attributes.controls; track attr; let i = $index) {
                <div class="bo-pair" [formGroupName]="i">
                  <mat-form-field appearance="outline">
                    <mat-label>Caractéristique</mat-label>
                    <input matInput formControlName="key" [attr.list]="'attr-suggestions'">
                  </mat-form-field>
                  <mat-form-field appearance="outline">
                    <mat-label>Valeur</mat-label>
                    <input matInput formControlName="value">
                  </mat-form-field>
                  <button type="button" class="btn btn-ghost btn-icon" (click)="removeAttribute(i)" [attr.aria-label]="'Retirer la caractéristique ' + (i + 1)">
                    <mat-icon aria-hidden="true">delete_outline</mat-icon>
                  </button>
                </div>
              }
              <datalist id="attr-suggestions">
                @for (s of attributeSuggestions; track s) { <option [value]="s"></option> }
              </datalist>
            </div>
            <button type="button" class="btn btn-outline btn-sm" (click)="addAttribute()">
              <mat-icon aria-hidden="true">add</mat-icon> Ajouter une caractéristique
            </button>
          </section>

          <!-- Publication + enregistrement -->
          <div class="bo-savebar">
            <mat-slide-toggle formControlName="isActive" class="bo-savebar-info">
              {{ form.controls.isActive.value ? 'Visible dans le catalogue' : 'Masqué (brouillon)' }}
            </mat-slide-toggle>
            <a class="btn btn-ghost" routerLink="/vendor-dashboard/products">Annuler</a>
            <button type="submit" class="btn btn-primary" [disabled]="saving()">
              <mat-icon aria-hidden="true">{{ saving() ? 'hourglass_empty' : 'save' }}</mat-icon>
              {{ saving() ? 'Enregistrement…' : (isEdit() ? 'Enregistrer' : 'Créer le produit') }}
            </button>
          </div>
        </div>

        <!-- Aperçu -->
        <aside class="pf-preview" aria-label="Aperçu de la fiche produit">
          <p class="eyebrow">Aperçu</p>
          <div class="pf-preview-card">
            <div class="pf-preview-img">
              @if (images.length > 0) { <img [src]="images.at(0).value" alt=""> }
              @else { <mat-icon aria-hidden="true">image</mat-icon> }
            </div>
            <div class="pf-preview-body">
              <p class="bo-cell-title">{{ form.controls.name.value || 'Nom du produit' }}</p>
              <p class="price">{{ (form.controls.price.value ?? 0) | number:'1.0-0' }}<span class="currency">FCFA / {{ form.controls.unit.value }}</span></p>
              @if (form.controls.compareAtPrice.value) {
                <p class="price-compare">{{ form.controls.compareAtPrice.value | number:'1.0-0' }} FCFA</p>
              }
              <span class="badge" [class.badge-success]="form.controls.isActive.value">
                {{ form.controls.isActive.value ? 'Visible' : 'Brouillon' }}
              </span>
            </div>
          </div>
        </aside>
      </form>
    }
  `,
  styles: [`
    .pf-skel { height: 220px; border-radius: var(--radius-lg); }
    .pf-layout { display: grid; gap: var(--space-5); align-items: start; }
    .pf-full { width: 100%; }
    .pf-attrs { display: grid; margin: var(--space-2) 0; }
    .pf-preview { display: none; }
    .pf-preview-card {
      overflow: hidden; border: 1px solid var(--border); border-radius: var(--radius-lg);
      background: var(--surface); box-shadow: var(--shadow-sm);
    }
    .pf-preview-img {
      display: grid; place-items: center; aspect-ratio: 4 / 3;
      background: var(--surface-muted); color: var(--text-muted);
    }
    .pf-preview-img img { width: 100%; height: 100%; object-fit: cover; }
    .pf-preview-body { display: grid; gap: var(--space-1); padding: var(--space-4); }
    .pf-preview-body p { margin: 0; }
    .pf-preview-body .badge { justify-self: start; }
    @media (min-width: 1280px) {
      .pf-layout { grid-template-columns: minmax(0, 1fr) 280px; }
      .pf-preview { display: block; position: sticky; top: calc(var(--header-height) + 72px); }
    }
  `]
})
export class ProductFormComponent implements OnInit {
  private readonly fb = inject(NonNullableFormBuilder);
  private readonly productService = inject(ProductService);
  private readonly notification = inject(NotificationService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);

  readonly units: ProductUnit[] = PRODUCT_UNITS;
  readonly maxImages = MAX_IMAGES;
  readonly maxTags = MAX_TAGS;
  readonly attributeSuggestions = ATTRIBUTE_SUGGESTIONS;

  readonly categories = toSignal(
    this.productService.getCategories().pipe(
      map(list => list.filter(c => c.isActive)),
      catchError(() => of([] as Category[]))
    ),
    { initialValue: [] as Category[] }
  );

  readonly productId = signal<number | null>(null);
  readonly isEdit = computed(() => this.productId() !== null);
  readonly isLoading = signal(false);
  readonly loadError = signal(false);
  readonly saving = signal(false);
  readonly generalErrors = signal<string[]>([]);

  readonly imageUrl = new FormControl('', { nonNullable: true, validators: Validators.pattern(URL_PATTERN) });

  readonly form = this.fb.group({
    name: ['', [Validators.required, Validators.minLength(2), Validators.maxLength(200)]],
    description: ['', Validators.maxLength(10000)],
    categoryId: this.fb.control<number | null>(null, Validators.required),
    subCategory: ['', Validators.maxLength(100)],
    price: this.fb.control<number | null>(null, [Validators.required, Validators.min(0), Validators.max(100_000_000), Validators.pattern(/^\d+$/)]),
    compareAtPrice: this.fb.control<number | null>(null, [Validators.min(0), Validators.pattern(/^\d+$/)]),
    unit: this.fb.control<ProductUnit>('pièce'),
    stock: this.fb.control<number>(0, [Validators.min(0), Validators.pattern(/^\d+$/)]),
    minOrder: this.fb.control<number>(1, [Validators.required, Validators.min(1), Validators.pattern(/^\d+$/)]),
    maxOrder: this.fb.control<number | null>(null, [Validators.min(1), Validators.pattern(/^\d+$/)]),
    images: this.fb.array<FormControl<string>>([], Validators.maxLength(MAX_IMAGES)),
    tags: ['', (c: AbstractControl) => splitTags(c.value as string).length > MAX_TAGS ? { maxTags: true } : null],
    attributes: this.fb.array<AttributeGroup>([]),
    isActive: [true]
  }, { validators: orderRangeValidator });

  private readonly tagsValue = toSignal(this.form.controls.tags.valueChanges, { initialValue: '' });
  readonly tagList = computed(() => splitTags(this.tagsValue()));

  get images(): FormArray<FormControl<string>> {
    return this.form.controls.images;
  }

  get attributes(): FormArray<AttributeGroup> {
    return this.form.controls.attributes;
  }

  ngOnInit(): void {
    this.route.paramMap.pipe(
      map(params => params.get('id')),
      tap(id => {
        this.productId.set(id ? Number(id) : null);
        this.loadError.set(false);
        if (!id) {
          // Création : deux caractéristiques usuelles proposées par défaut (vides).
          this.reset(null);
        }
      }),
      switchMap(id => {
        if (!id) return EMPTY;
        this.isLoading.set(true);
        return this.productService.getProduct(Number(id)).pipe(
          catchError(() => {
            this.loadError.set(true);
            this.isLoading.set(false);
            return EMPTY;
          })
        );
      }),
      takeUntilDestroyed(this.destroyRef)
    ).subscribe(product => {
      this.reset(product);
      this.isLoading.set(false);
    });
  }

  retry(): void {
    const id = this.productId();
    if (id === null) return;
    this.isLoading.set(true);
    this.loadError.set(false);
    this.productService.getProduct(id).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: product => {
        this.reset(product);
        this.isLoading.set(false);
      },
      error: () => {
        this.loadError.set(true);
        this.isLoading.set(false);
      }
    });
  }

  private reset(product: Product | null): void {
    this.images.clear();
    this.attributes.clear();
    this.generalErrors.set([]);
    if (!product) {
      this.form.reset();
      ['origin', 'certification'].forEach(key => this.addAttribute(key));
      return;
    }
    this.form.reset({
      name: product.name,
      description: product.description,
      categoryId: product.categoryId,
      subCategory: product.subCategory ?? '',
      price: product.price,
      compareAtPrice: product.compareAtPrice,
      unit: product.unit,
      stock: product.stock,
      minOrder: product.minOrder,
      maxOrder: product.maxOrder,
      tags: product.tags.join(', '),
      isActive: product.isActive
    });
    product.images.forEach(url => this.images.push(this.fb.control(url)));
    Object.entries(product.attributes).forEach(([key, value]) => this.addAttribute(key, String(value)));
  }

  // ── Images ───────────────────────────────────────────────────────────────
  addImage(): void {
    const url = this.imageUrl.value.trim();
    if (!url || this.imageUrl.invalid || this.images.length >= MAX_IMAGES) return;
    if (this.images.value.includes(url)) {
      this.notification.warning('Cette image est déjà dans la liste');
      return;
    }
    this.images.push(this.fb.control(url));
    this.images.setErrors(null);
    this.imageUrl.reset();
  }

  removeImage(index: number): void {
    this.images.removeAt(index);
  }

  moveImageFirst(index: number): void {
    const ctrl = this.images.at(index);
    this.images.removeAt(index);
    this.images.insert(0, ctrl);
  }

  // ── Attributs ────────────────────────────────────────────────────────────
  addAttribute(key = '', value = ''): void {
    this.attributes.push(this.fb.group({ key: [key, Validators.maxLength(60)], value: [value, Validators.maxLength(200)] }));
  }

  removeAttribute(index: number): void {
    this.attributes.removeAt(index);
  }

  // ── Enregistrement ───────────────────────────────────────────────────────
  submit(): void {
    this.generalErrors.set([]);
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    const payload = this.toInput();
    const id = this.productId();
    const request$ = id === null
      ? this.productService.createProduct(payload)
      : this.productService.updateProduct(id, payload);

    this.saving.set(true);
    request$.pipe(
      finalize(() => this.saving.set(false)),
      takeUntilDestroyed(this.destroyRef)
    ).subscribe({
      next: product => {
        this.notification.success(id === null ? `« ${product.name} » créé` : 'Produit mis à jour');
        this.router.navigate(['/vendor-dashboard/products']);
      },
      error: (err: unknown) => this.applyServerErrors(err)
    });
  }

  private toInput(): ProductInput {
    const v = this.form.getRawValue();
    const attributes: Record<string, string> = {};
    for (const { key, value } of v.attributes) {
      if (key.trim() && value.trim()) attributes[key.trim()] = value.trim();
    }
    return {
      name: v.name.trim(),
      description: v.description.trim(),
      categoryId: v.categoryId,
      subCategory: v.subCategory.trim() || null,
      price: Number(v.price),
      compareAtPrice: v.compareAtPrice != null && (v.compareAtPrice as unknown) !== '' ? Number(v.compareAtPrice) : null,
      unit: v.unit,
      stock: Number(v.stock ?? 0),
      minOrder: Number(v.minOrder ?? 1),
      maxOrder: v.maxOrder != null && (v.maxOrder as unknown) !== '' ? Number(v.maxOrder) : null,
      images: v.images,
      tags: splitTags(v.tags),
      attributes,
      isActive: v.isActive
    };
  }

  /** Erreurs 422 de l'API : `details[] {field, message}` rattachées au bon champ quand c'est possible. */
  private applyServerErrors(err: unknown): void {
    if (!(err instanceof HttpErrorResponse) || err.status !== 422) return;
    const body = err.error as Partial<ApiError> | null;
    const details = Array.isArray(body?.details) ? (body.details as ValidationDetail[]) : [];
    const unmatched: string[] = [];
    for (const d of details) {
      const name = (d.field || '').split('.')[0];
      const control = name ? this.form.get(name) : null;
      if (control) {
        control.setErrors({ ...(control.errors ?? {}), server: d.message });
        control.markAsTouched();
      } else {
        unmatched.push(d.message);
      }
    }
    if (unmatched.length === 0 && details.length === 0 && body?.message) unmatched.push(body.message);
    this.generalErrors.set(unmatched);
  }
}

function splitTags(value: string | null | undefined): string[] {
  return [...new Set((value ?? '').split(',').map(t => t.trim()).filter(Boolean))];
}
