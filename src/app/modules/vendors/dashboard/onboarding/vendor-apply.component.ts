import { Component, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { CommonModule } from '@angular/common';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { catchError, finalize, of } from 'rxjs';

import { VendorService } from '@core/services/vendor.service';
import { ProductService } from '@core/services/product.service';
import { RegionService } from '@core/services/region.service';
import { AuthService } from '@core/services/auth.service';
import { NotificationService } from '@core/services/notification.service';
import { Category } from '@shared/models/category.model';
import { Region } from '@shared/models/region.model';
import { VendorShopStore } from '../vendor-shop.store';

/** Écran « Créer ma boutique » affiché quand le compte vendeur n'a pas encore de boutique. */
@Component({
  selector: 'app-vendor-apply',
  standalone: true,
  imports: [
    CommonModule, ReactiveFormsModule,
    MatButtonModule, MatIconModule, MatFormFieldModule, MatInputModule, MatSelectModule
  ],
  template: `
    <div class="ap-wrap">
      <div class="ap-hero">
        <div class="ap-hero-icon"><mat-icon>add_business</mat-icon></div>
        <div>
          <h2 class="ap-title">Créer ma boutique</h2>
          <p class="ap-sub">Votre compte vendeur n'a pas encore de boutique. Renseignez les informations ci-dessous :
            l'équipe LocalMarket validera votre demande avant la mise en ligne.</p>
        </div>
      </div>

      <form class="ap-card" [formGroup]="form" (ngSubmit)="submit()">
        <div class="ap-section-title">Boutique</div>
        <mat-form-field appearance="outline" class="ap-field">
          <mat-label>Nom de la boutique</mat-label>
          <input matInput formControlName="shopName" maxlength="150" required>
          @if (form.controls.shopName.hasError('required')) { <mat-error>Le nom est obligatoire</mat-error> }
          @if (form.controls.shopName.hasError('minlength')) { <mat-error>2 caractères minimum</mat-error> }
        </mat-form-field>
        <mat-form-field appearance="outline" class="ap-field">
          <mat-label>Description</mat-label>
          <textarea matInput formControlName="description" rows="3" maxlength="5000"
            placeholder="Décrivez votre activité, vos produits…"></textarea>
        </mat-form-field>
        <mat-form-field appearance="outline" class="ap-field">
          <mat-label>Catégorie principale</mat-label>
          <mat-select formControlName="category">
            @for (c of categories(); track c.id) { <mat-option [value]="c.name">{{ c.name }}</mat-option> }
          </mat-select>
        </mat-form-field>

        <div class="ap-section-title">Localisation</div>
        <div class="ap-row2">
          <mat-form-field appearance="outline" class="ap-field">
            <mat-label>Région</mat-label>
            <mat-select formControlName="regionId" required>
              @for (r of regions(); track r.id) { <mat-option [value]="r.id">{{ r.name }}</mat-option> }
            </mat-select>
            @if (form.controls.regionId.hasError('required')) { <mat-error>Choisissez une région</mat-error> }
          </mat-form-field>
          <mat-form-field appearance="outline" class="ap-field">
            <mat-label>Ville</mat-label>
            <input matInput formControlName="city" required>
            @if (form.controls.city.hasError('required')) { <mat-error>La ville est obligatoire</mat-error> }
          </mat-form-field>
        </div>
        <mat-form-field appearance="outline" class="ap-field">
          <mat-label>Adresse (rue, quartier)</mat-label>
          <input matInput formControlName="street">
        </mat-form-field>

        <div class="ap-section-title">Contact</div>
        <div class="ap-row2">
          <mat-form-field appearance="outline" class="ap-field">
            <mat-label>Téléphone</mat-label>
            <input matInput formControlName="phone" type="tel" required placeholder="+226 XX XX XX XX">
            @if (form.controls.phone.hasError('required')) { <mat-error>Le téléphone est obligatoire</mat-error> }
          </mat-form-field>
          <mat-form-field appearance="outline" class="ap-field">
            <mat-label>E-mail</mat-label>
            <input matInput formControlName="email" type="email" required>
            @if (form.controls.email.hasError('email')) { <mat-error>E-mail invalide</mat-error> }
          </mat-form-field>
        </div>
        <mat-form-field appearance="outline" class="ap-field">
          <mat-label>WhatsApp (optionnel)</mat-label>
          <input matInput formControlName="whatsapp" type="tel">
        </mat-form-field>

        <div class="ap-footer">
          <button type="submit" mat-flat-button color="primary" [disabled]="saving()">
            <mat-icon>{{ saving() ? 'hourglass_empty' : 'send' }}</mat-icon>
            {{ saving() ? 'Envoi…' : 'Envoyer ma demande' }}
          </button>
        </div>
      </form>
    </div>
  `,
  styles: [`
    .ap-wrap { max-width: 760px; margin: 0 auto; }
    .ap-hero { display: flex; gap: 14px; align-items: flex-start; margin-bottom: 20px; }
    .ap-hero-icon {
      width: 48px; height: 48px; border-radius: 14px; flex-shrink: 0;
      background: var(--primary); display: flex; align-items: center; justify-content: center;
    }
    .ap-hero-icon mat-icon { color: var(--on-primary); }
    .ap-title { font-size: 1.4rem; font-weight: 800; color: var(--text); margin: 0; }
    .ap-sub { font-size: 0.82rem; color: var(--text-muted); margin: 4px 0 0; }
    .ap-card {
      background: var(--bg-card); border-radius: 16px; padding: 24px;
      border: 1px solid var(--border); box-shadow: var(--shadow-sm);
    }
    .ap-section-title { font-size: 0.85rem; font-weight: 700; color: var(--text); margin: 8px 0 12px; }
    .ap-field { width: 100%; display: block; margin-bottom: 4px; }
    .ap-row2 { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
    .ap-footer { display: flex; justify-content: flex-end; padding-top: 8px; }
    @media (max-width: 600px) { .ap-row2 { grid-template-columns: 1fr; } }
  `]
})
export class VendorApplyComponent {
  private readonly fb = inject(NonNullableFormBuilder);
  private readonly vendorService = inject(VendorService);
  private readonly regionService = inject(RegionService);
  private readonly notification = inject(NotificationService);
  private readonly shop = inject(VendorShopStore);
  private readonly destroyRef = inject(DestroyRef);
  private readonly user = inject(AuthService).currentUser;

  readonly categories = toSignal(
    inject(ProductService).getCategories().pipe(catchError(() => of([] as Category[]))),
    { initialValue: [] as Category[] }
  );
  readonly regions = toSignal(
    this.regionService.getRegions().pipe(catchError(() => of([] as Region[]))),
    { initialValue: [] as Region[] }
  );
  readonly saving = signal(false);

  readonly form = this.fb.group({
    shopName: ['', [Validators.required, Validators.minLength(2), Validators.maxLength(150)]],
    description: ['', Validators.maxLength(5000)],
    category: [''],
    regionId: [null as number | null, Validators.required],
    city: ['', Validators.required],
    street: [''],
    phone: [this.user()?.phone ?? '', Validators.required],
    email: [this.user()?.email ?? '', [Validators.required, Validators.email]],
    whatsapp: ['']
  });

  submit(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    const v = this.form.getRawValue();
    const region = this.regions().find(r => r.id === v.regionId);
    this.saving.set(true);
    this.vendorService.applyAsVendor({
      shopName: v.shopName.trim(),
      description: v.description.trim(),
      category: v.category,
      regionId: v.regionId,
      location: { street: v.street.trim(), city: v.city.trim(), region: region?.name ?? '' },
      contact: { phone: v.phone.trim(), email: v.email.trim(), whatsapp: v.whatsapp.trim() || null }
    }).pipe(
      finalize(() => this.saving.set(false)),
      takeUntilDestroyed(this.destroyRef)
    ).subscribe(vendor => {
      this.notification.success('Demande envoyée ! Votre boutique est en attente de validation.');
      this.shop.set(vendor);
    });
  }
}
