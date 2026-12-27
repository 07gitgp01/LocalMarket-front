import { Component, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { CommonModule } from '@angular/common';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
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
    MatIconModule, MatFormFieldModule, MatInputModule, MatSelectModule
  ],
  template: `
    <div class="ap-wrap">
      <header class="page-header animate-in">
        <div>
          <p class="eyebrow">Bienvenue sur LocalMarket</p>
          <h1>Créer ma boutique</h1>
          <p class="page-subtitle">Votre compte vendeur n'a pas encore de boutique. Renseignez les informations ci-dessous :
            l'équipe LocalMarket validera votre demande avant la mise en ligne.</p>
        </div>
      </header>

      <form class="bo-form" [formGroup]="form" (ngSubmit)="submit()" novalidate>
        <section class="bo-section" aria-labelledby="ap-shop">
          <div class="bo-section-head">
            <span class="bo-section-icon" aria-hidden="true"><mat-icon>add_business</mat-icon></span>
            <div>
              <h2 id="ap-shop">Boutique</h2>
              <p class="bo-help">Le nom et la description seront visibles par vos clients une fois la boutique validée.</p>
            </div>
          </div>
          <div class="bo-fields">
            <mat-form-field appearance="outline" class="bo-span-all">
              <mat-label>Nom de la boutique</mat-label>
              <input matInput formControlName="shopName" maxlength="150" required>
              @if (form.controls.shopName.hasError('required')) { <mat-error>Le nom est obligatoire</mat-error> }
              @if (form.controls.shopName.hasError('minlength')) { <mat-error>2 caractères minimum</mat-error> }
            </mat-form-field>
            <mat-form-field appearance="outline" class="bo-span-all">
              <mat-label>Description</mat-label>
              <textarea matInput formControlName="description" rows="3" maxlength="5000"
                placeholder="Décrivez votre activité, vos produits…"></textarea>
            </mat-form-field>
            <mat-form-field appearance="outline" class="bo-span-all">
              <mat-label>Catégorie principale</mat-label>
              <mat-select formControlName="category">
                @for (c of categories(); track c.id) { <mat-option [value]="c.name">{{ c.name }}</mat-option> }
              </mat-select>
            </mat-form-field>
          </div>
        </section>

        <section class="bo-section" aria-labelledby="ap-loc">
          <div class="bo-section-head">
            <span class="bo-section-icon" data-tone="accent" aria-hidden="true"><mat-icon>location_on</mat-icon></span>
            <div>
              <h2 id="ap-loc">Localisation</h2>
              <p class="bo-help">La région sert au calcul des frais de livraison.</p>
            </div>
          </div>
          <div class="bo-fields">
            <mat-form-field appearance="outline">
              <mat-label>Région</mat-label>
              <mat-select formControlName="regionId" required>
                @for (r of regions(); track r.id) { <mat-option [value]="r.id">{{ r.name }} ({{ r.capital }})</mat-option> }
              </mat-select>
              @if (form.controls.regionId.hasError('required')) { <mat-error>Choisissez une région</mat-error> }
            </mat-form-field>
            <mat-form-field appearance="outline">
              <mat-label>Ville</mat-label>
              <input matInput formControlName="city" required>
              @if (form.controls.city.hasError('required')) { <mat-error>La ville est obligatoire</mat-error> }
            </mat-form-field>
            <mat-form-field appearance="outline" class="bo-span-all">
              <mat-label>Adresse (rue, quartier)</mat-label>
              <input matInput formControlName="street">
            </mat-form-field>
          </div>
        </section>

        <section class="bo-section" aria-labelledby="ap-contact">
          <div class="bo-section-head">
            <span class="bo-section-icon" data-tone="info" aria-hidden="true"><mat-icon>contacts</mat-icon></span>
            <div>
              <h2 id="ap-contact">Contact</h2>
              <p class="bo-help">Utilisé par l'équipe LocalMarket et vos clients pour vous joindre.</p>
            </div>
          </div>
          <div class="bo-fields">
            <mat-form-field appearance="outline">
              <mat-label>Téléphone</mat-label>
              <input matInput formControlName="phone" type="tel" inputmode="tel" required placeholder="+226 XX XX XX XX">
              @if (form.controls.phone.hasError('required')) { <mat-error>Le téléphone est obligatoire</mat-error> }
            </mat-form-field>
            <mat-form-field appearance="outline">
              <mat-label>E-mail</mat-label>
              <input matInput formControlName="email" type="email" inputmode="email" required>
              @if (form.controls.email.hasError('email')) { <mat-error>E-mail invalide</mat-error> }
            </mat-form-field>
            <mat-form-field appearance="outline">
              <mat-label>WhatsApp (optionnel)</mat-label>
              <input matInput formControlName="whatsapp" type="tel" inputmode="tel">
            </mat-form-field>
          </div>
        </section>

        <div class="bo-savebar">
          <p class="bo-savebar-info">Votre demande sera examinée sous peu.</p>
          <button type="submit" class="btn btn-primary" [disabled]="saving()">
            <mat-icon aria-hidden="true">{{ saving() ? 'hourglass_empty' : 'send' }}</mat-icon>
            {{ saving() ? 'Envoi…' : 'Envoyer ma demande' }}
          </button>
        </div>
      </form>
    </div>
  `,
  styles: [`
    .ap-wrap { max-width: 880px; }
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
