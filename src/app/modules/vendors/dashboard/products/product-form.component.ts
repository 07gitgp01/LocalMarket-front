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
import { MatButtonModule } from '@angular/material/button';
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
import { LoadingSpinnerComponent } from '@shared/components/loading-spinner/loading-spinner.component';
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
    MatButtonModule, MatIconModule, MatFormFieldModule, MatInputModule, MatSelectModule, MatSlideToggleModule,
    LoadingSpinnerComponent, ErrorStateComponent
  ],
  template: `
    <div class="pf-header">
      <div>
        <a class="pf-back" routerLink="/vendor-dashboard/products"><mat-icon>arrow_back</mat-icon> Mes produits</a>
        <h1 class="pf-title">{{ isEdit() ? 'Modifier le produit' : 'Nouveau produit' }}</h1>
      </div>
    </div>

    @if (isLoading()) {
      <app-loading-spinner message="Chargement du produit…"></app-loading-spinner>
    } @else if (loadError()) {
      <app-error-state title="Produit introuvable" message="Impossible de charger ce produit." (retry)="retry()"></app-error-state>
    } @else {
      <form [formGroup]="form" (ngSubmit)="submit()" class="pf-layout" novalidate>

        @if (generalErrors().length > 0) {
          <div class="pf-alert" role="alert">
            <mat-icon>error_outline</mat-icon>
            <ul>@for (e of generalErrors(); track $index) { <li>{{ e }}</li> }</ul>
          </div>
        }

        <!-- ── Informations ── -->
        <section class="pf-card">
          <h2 class="pf-card-title">Informations</h2>
          <mat-form-field appearance="outline" class="pf-field">
            <mat-label>Nom du produit</mat-label>
            <input matInput formControlName="name" maxlength="200" required>
            <mat-hint align="end">{{ form.controls.name.value.length }}/200</mat-hint>
            @if (form.controls.name.hasError('required')) { <mat-error>Le nom est obligatoire</mat-error> }
            @if (form.controls.name.hasError('minlength')) { <mat-error>2 caractères minimum</mat-error> }
            @if (form.controls.name.hasError('server')) { <mat-error>{{ form.controls.name.getError('server') }}</mat-error> }
          </mat-form-field>

          <mat-form-field appearance="outline" class="pf-field">
            <mat-label>Description</mat-label>
            <textarea matInput formControlName="description" rows="5" maxlength="10000"></textarea>
            @if (form.controls.description.hasError('server')) { <mat-error>{{ form.controls.description.getError('server') }}</mat-error> }
          </mat-form-field>

          <div class="pf-row2">
            <mat-form-field appearance="outline" class="pf-field">
              <mat-label>Catégorie</mat-label>
              <mat-select formControlName="categoryId" required>
                @for (c of categories(); track c.id) { <mat-option [value]="c.id">{{ c.name }}</mat-option> }
              </mat-select>
              @if (form.controls.categoryId.hasError('required')) { <mat-error>Choisissez une catégorie</mat-error> }
              @if (form.controls.categoryId.hasError('server')) { <mat-error>{{ form.controls.categoryId.getError('server') }}</mat-error> }
            </mat-form-field>
            <mat-form-field appearance="outline" class="pf-field">
              <mat-label>Sous-catégorie (optionnel)</mat-label>
              <input matInput formControlName="subCategory" maxlength="100">
              @if (form.controls.subCategory.hasError('server')) { <mat-error>{{ form.controls.subCategory.getError('server') }}</mat-error> }
            </mat-form-field>
          </div>
        </section>

        <!-- ── Prix & stock ── -->
        <section class="pf-card">
          <h2 class="pf-card-title">Prix & stock</h2>
          <div class="pf-row3">
            <mat-form-field appearance="outline" class="pf-field">
              <mat-label>Prix (FCFA)</mat-label>
              <input matInput type="number" formControlName="price" min="0" step="1" required>
              @if (form.controls.price.hasError('required')) { <mat-error>Le prix est obligatoire</mat-error> }
              @if (form.controls.price.hasError('min')) { <mat-error>Le prix doit être positif</mat-error> }
              @if (form.controls.price.hasError('max')) { <mat-error>Prix trop élevé</mat-error> }
              @if (form.controls.price.hasError('pattern')) { <mat-error>Montant entier uniquement</mat-error> }
              @if (form.controls.price.hasError('server')) { <mat-error>{{ form.controls.price.getError('server') }}</mat-error> }
            </mat-form-field>
            <mat-form-field appearance="outline" class="pf-field">
              <mat-label>Prix barré (optionnel)</mat-label>
              <input matInput type="number" formControlName="compareAtPrice" min="0" step="1">
              @if (form.controls.compareAtPrice.hasError('min')) { <mat-error>Doit être positif</mat-error> }
              @if (form.controls.compareAtPrice.hasError('server')) { <mat-error>{{ form.controls.compareAtPrice.getError('server') }}</mat-error> }
            </mat-form-field>
            <mat-form-field appearance="outline" class="pf-field">
              <mat-label>Unité</mat-label>
              <mat-select formControlName="unit">
                @for (u of units; track u) { <mat-option [value]="u">{{ u }}</mat-option> }
              </mat-select>
            </mat-form-field>
          </div>
          <div class="pf-row3">
            <mat-form-field appearance="outline" class="pf-field">
              <mat-label>Stock</mat-label>
              <input matInput type="number" formControlName="stock" min="0" step="1">
              @if (form.controls.stock.hasError('min')) { <mat-error>Le stock ne peut pas être négatif</mat-error> }
              @if (form.controls.stock.hasError('server')) { <mat-error>{{ form.controls.stock.getError('server') }}</mat-error> }
            </mat-form-field>
            <mat-form-field appearance="outline" class="pf-field">
              <mat-label>Commande minimum</mat-label>
              <input matInput type="number" formControlName="minOrder" min="1" step="1">
              @if (form.controls.minOrder.hasError('min') || form.controls.minOrder.hasError('required')) { <mat-error>Au moins 1</mat-error> }
              @if (form.controls.minOrder.hasError('server')) { <mat-error>{{ form.controls.minOrder.getError('server') }}</mat-error> }
            </mat-form-field>
            <mat-form-field appearance="outline" class="pf-field">
              <mat-label>Commande maximum (optionnel)</mat-label>
              <input matInput type="number" formControlName="maxOrder" min="1" step="1">
              @if (form.controls.maxOrder.hasError('min')) { <mat-error>Au moins 1</mat-error> }
              @if (form.controls.maxOrder.hasError('server')) { <mat-error>{{ form.controls.maxOrder.getError('server') }}</mat-error> }
            </mat-form-field>
          </div>
          @if (form.hasError('orderRange') && (form.controls.maxOrder.touched || form.controls.minOrder.touched)) {
            <p class="pf-error" role="alert">La commande maximum doit être supérieure ou égale à la commande minimum.</p>
          }
        </section>

        <!-- ── Images ── -->
        <section class="pf-card">
          <h2 class="pf-card-title">Images <span class="pf-count">{{ images.length }}/{{ maxImages }}</span></h2>
          <p class="pf-help">Ajoutez des liens (URL https) vers les photos du produit. La première image est l'image principale.</p>
          <div class="pf-add-row">
            <mat-form-field appearance="outline" class="pf-field pf-grow">
              <mat-label>URL de l'image</mat-label>
              <input matInput [formControl]="imageUrl" type="url" placeholder="https://…" (keydown.enter)="$event.preventDefault(); addImage()">
              @if (imageUrl.hasError('pattern')) { <mat-error>URL invalide (http(s)://…)</mat-error> }
            </mat-form-field>
            <button mat-stroked-button type="button" (click)="addImage()" [disabled]="!imageUrl.value || imageUrl.invalid || images.length >= maxImages">
              <mat-icon>add_photo_alternate</mat-icon> Ajouter
            </button>
          </div>
          @if (form.controls.images.hasError('server')) { <p class="pf-error">{{ form.controls.images.getError('server') }}</p> }
          <ul class="pf-images">
            @for (ctrl of images.controls; track ctrl; let i = $index) {
              <li class="pf-image">
                <img [src]="ctrl.value" [alt]="'Image ' + (i + 1) + ' du produit'" loading="lazy">
                @if (i === 0) { <span class="pf-main">Principale</span> }
                <div class="pf-image-actions">
                  @if (i > 0) {
                    <button type="button" mat-icon-button (click)="moveImageFirst(i)" aria-label="Définir comme image principale"><mat-icon>star</mat-icon></button>
                  }
                  <button type="button" mat-icon-button (click)="removeImage(i)" [attr.aria-label]="'Retirer l’image ' + (i + 1)"><mat-icon>close</mat-icon></button>
                </div>
              </li>
            }
          </ul>
        </section>

        <!-- ── Tags & attributs ── -->
        <section class="pf-card">
          <h2 class="pf-card-title">Étiquettes & caractéristiques</h2>
          <mat-form-field appearance="outline" class="pf-field">
            <mat-label>Étiquettes (séparées par des virgules)</mat-label>
            <input matInput formControlName="tags" placeholder="bio, local, frais">
            <mat-hint>{{ tagList().length }}/{{ maxTags }}</mat-hint>
            @if (form.controls.tags.hasError('maxTags')) { <mat-error>{{ maxTags }} étiquettes maximum</mat-error> }
            @if (form.controls.tags.hasError('server')) { <mat-error>{{ form.controls.tags.getError('server') }}</mat-error> }
          </mat-form-field>

          <div class="pf-attrs" formArrayName="attributes">
            @for (attr of attributes.controls; track attr; let i = $index) {
              <div class="pf-attr-row" [formGroupName]="i">
                <mat-form-field appearance="outline" class="pf-field">
                  <mat-label>Caractéristique</mat-label>
                  <input matInput formControlName="key" [attr.list]="'attr-suggestions'">
                </mat-form-field>
                <mat-form-field appearance="outline" class="pf-field pf-grow">
                  <mat-label>Valeur</mat-label>
                  <input matInput formControlName="value">
                </mat-form-field>
                <button type="button" mat-icon-button (click)="removeAttribute(i)" [attr.aria-label]="'Retirer la caractéristique ' + (i + 1)">
                  <mat-icon>delete_outline</mat-icon>
                </button>
              </div>
            }
            <datalist id="attr-suggestions">
              @for (s of attributeSuggestions; track s) { <option [value]="s"></option> }
            </datalist>
          </div>
          <button mat-stroked-button type="button" (click)="addAttribute()">
            <mat-icon>add</mat-icon> Ajouter une caractéristique (origine, certification…)
          </button>
        </section>

        <!-- ── Publication ── -->
        <section class="pf-card pf-footer-card">
          <mat-slide-toggle formControlName="isActive" color="primary">
            {{ form.controls.isActive.value ? 'Produit visible dans le catalogue' : 'Produit masqué (brouillon)' }}
          </mat-slide-toggle>
          <div class="pf-actions">
            <a mat-button routerLink="/vendor-dashboard/products">Annuler</a>
            <button mat-flat-button color="primary" type="submit" [disabled]="saving()">
              <mat-icon>{{ saving() ? 'hourglass_empty' : 'save' }}</mat-icon>
              {{ saving() ? 'Enregistrement…' : (isEdit() ? 'Enregistrer' : 'Créer le produit') }}
            </button>
          </div>
        </section>
      </form>
    }
  `,
  styles: [`
    .pf-header { margin-bottom: 20px; }
    .pf-back { display: inline-flex; align-items: center; gap: 4px; font-size: 0.8rem; color: #64748b; text-decoration: none; }
    .pf-back mat-icon { font-size: 16px; width: 16px; height: 16px; }
    .pf-title { font-size: 1.5rem; font-weight: 800; color: #0f172a; margin: 6px 0 0; }
    .pf-layout { display: flex; flex-direction: column; gap: 16px; max-width: 920px; }
    .pf-card {
      background: white; border-radius: 14px; padding: 20px;
      border: 1px solid #f1f5f9; box-shadow: 0 1px 3px rgba(0,0,0,0.04);
    }
    .pf-card-title { font-size: 0.95rem; font-weight: 700; color: #0f172a; margin: 0 0 14px; display: flex; align-items: center; gap: 8px; }
    .pf-count { font-size: 0.72rem; font-weight: 600; color: #94a3b8; }
    .pf-help { font-size: 0.78rem; color: #94a3b8; margin: -6px 0 12px; }
    .pf-field { width: 100%; display: block; }
    .pf-grow { flex: 1; }
    .pf-row2 { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
    .pf-row3 { display: grid; grid-template-columns: repeat(3, 1fr); gap: 12px; }
    .pf-error { color: var(--danger); font-size: 0.78rem; margin: 0; }
    .pf-alert {
      display: flex; gap: 10px; align-items: flex-start; padding: 12px 14px; border-radius: 12px;
      background: var(--danger-soft); color: var(--danger); font-size: 0.82rem;
    }
    .pf-alert ul { margin: 0; padding-left: 16px; }
    .pf-add-row { display: flex; gap: 10px; align-items: flex-start; }
    .pf-add-row button { margin-top: 8px; }
    .pf-images { list-style: none; padding: 0; margin: 8px 0 0; display: grid; grid-template-columns: repeat(auto-fill, minmax(120px, 1fr)); gap: 10px; }
    .pf-image { position: relative; aspect-ratio: 1; border-radius: 10px; overflow: hidden; border: 1px solid #f1f5f9; background: #f8fafc; }
    .pf-image img { width: 100%; height: 100%; object-fit: cover; }
    .pf-main {
      position: absolute; left: 6px; top: 6px; font-size: 0.62rem; font-weight: 700;
      background: var(--primary); color: var(--on-primary); padding: 2px 6px; border-radius: 6px;
    }
    .pf-image-actions { position: absolute; right: 2px; top: 2px; display: flex; background: rgba(255,255,255,0.85); border-radius: 8px; }
    .pf-attrs { display: flex; flex-direction: column; gap: 4px; margin: 8px 0; }
    .pf-attr-row { display: grid; grid-template-columns: 200px 1fr 40px; gap: 10px; align-items: flex-start; }
    .pf-attr-row button { margin-top: 8px; }
    .pf-footer-card { display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 12px; }
    .pf-actions { display: flex; gap: 10px; }
    @media (max-width: 700px) {
      .pf-row2, .pf-row3 { grid-template-columns: 1fr; }
      .pf-attr-row { grid-template-columns: 1fr 40px; }
      .pf-attr-row .pf-grow { grid-column: 1; }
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
