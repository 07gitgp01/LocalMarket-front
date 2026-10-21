import { Component, DestroyRef, OnInit, inject, signal } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { CommonModule } from '@angular/common';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { catchError, finalize, map, of } from 'rxjs';

import { VendorService } from '@core/services/vendor.service';
import { RegionService } from '@core/services/region.service';
import { ProductService } from '@core/services/product.service';
import { NotificationService } from '@core/services/notification.service';
import { Vendor, VendorInput } from '@shared/models/product.model';
import { Region } from '@shared/models/region.model';
import { Category } from '@shared/models/category.model';
import { LoadingSpinnerComponent } from '@shared/components/loading-spinner/loading-spinner.component';
import { VendorShopStore } from '../vendor-shop.store';

const URL_PATTERN = /^https?:\/\/\S+$/i;
const DAYS: { key: string; label: string }[] = [
  { key: 'monday', label: 'Lundi' },
  { key: 'tuesday', label: 'Mardi' },
  { key: 'wednesday', label: 'Mercredi' },
  { key: 'thursday', label: 'Jeudi' },
  { key: 'friday', label: 'Vendredi' },
  { key: 'saturday', label: 'Samedi' },
  { key: 'sunday', label: 'Dimanche' }
];

@Component({
  selector: 'app-vendor-profile',
  standalone: true,
  imports: [
    CommonModule, ReactiveFormsModule,
    MatButtonModule, MatIconModule, MatFormFieldModule, MatInputModule, MatSelectModule,
    LoadingSpinnerComponent
  ],
  template: `
    <div class="pr-header">
      <div>
        <h1 class="pr-title">Ma Boutique</h1>
        <p class="pr-sub">Personnalisez le profil public de votre boutique</p>
      </div>
    </div>

    @if (vendor(); as v) {
      <div class="pr-layout">

        <!-- ── Left: Identity card ── -->
        <div class="pr-id-card">
          @if (form.controls.banner.value && !form.controls.banner.invalid) {
            <img class="pr-banner" [src]="form.controls.banner.value" alt="Bannière de la boutique">
          }
          <div class="pr-avatar-wrap">
            @if (form.controls.logo.value && !form.controls.logo.invalid) {
              <img class="pr-avatar pr-avatar-img" [src]="form.controls.logo.value" [alt]="'Logo de ' + v.shopName">
            } @else {
              <div class="pr-avatar" aria-hidden="true">{{ initials(v.shopName) }}</div>
            }
            @if (v.verified) {
              <div class="pr-verified"><mat-icon>verified</mat-icon> Vendeur vérifié</div>
            }
          </div>
          <h2 class="pr-name">{{ v.shopName }}</h2>
          <p class="pr-email">{{ v.contact.email }}</p>

          <div class="pr-divider"></div>

          <div class="pr-meta-list">
            <div class="pr-meta-item">
              <div class="pr-meta-icon"><mat-icon>location_on</mat-icon></div>
              <div>
                <div class="pr-meta-val">{{ form.controls.city.value || '—' }}</div>
                <div class="pr-meta-lbl">Ville</div>
              </div>
            </div>
            <div class="pr-meta-item">
              <div class="pr-meta-icon"><mat-icon>map</mat-icon></div>
              <div>
                <div class="pr-meta-val">{{ regionName(form.controls.regionId.value) || '—' }}</div>
                <div class="pr-meta-lbl">Région</div>
              </div>
            </div>
            <div class="pr-meta-item">
              <div class="pr-meta-icon"><mat-icon>star</mat-icon></div>
              <div>
                <div class="pr-meta-val">{{ v.rating | number:'1.1-1' }} / 5 · {{ v.reviewCount }} avis</div>
                <div class="pr-meta-lbl">{{ v.productCount }} produit(s)</div>
              </div>
            </div>
          </div>
        </div>

        <!-- ── Right: Edit form ── -->
        <div class="pr-form-card">
          <form [formGroup]="form" (ngSubmit)="save(v)" novalidate>

            <div class="pr-section">
              <div class="pr-section-head">
                <div class="pr-section-icon"><mat-icon>store</mat-icon></div>
                <div>
                  <div class="pr-section-title">Informations de la boutique</div>
                  <div class="pr-section-sub">Nom, description et visuels visibles par vos clients</div>
                </div>
              </div>
              <mat-form-field appearance="outline" class="pr-field">
                <mat-label>Nom de la boutique</mat-label>
                <input matInput formControlName="shopName" maxlength="150" required>
                <mat-icon matPrefix>storefront</mat-icon>
                @if (form.controls.shopName.invalid) { <mat-error>2 à 150 caractères</mat-error> }
              </mat-form-field>
              <mat-form-field appearance="outline" class="pr-field">
                <mat-label>Description</mat-label>
                <textarea matInput formControlName="description" rows="3" maxlength="5000"
                  placeholder="Décrivez votre activité, vos produits, votre région..."></textarea>
              </mat-form-field>
              <mat-form-field appearance="outline" class="pr-field">
                <mat-label>Catégorie principale</mat-label>
                <mat-select formControlName="category">
                  <mat-option value="">—</mat-option>
                  @for (c of categories(); track c.id) { <mat-option [value]="c.name">{{ c.name }}</mat-option> }
                </mat-select>
              </mat-form-field>
              <div class="pr-row2">
                <mat-form-field appearance="outline" class="pr-field">
                  <mat-label>Logo (URL)</mat-label>
                  <input matInput formControlName="logo" type="url" placeholder="https://…">
                  @if (form.controls.logo.invalid) { <mat-error>URL invalide</mat-error> }
                </mat-form-field>
                <mat-form-field appearance="outline" class="pr-field">
                  <mat-label>Bannière (URL)</mat-label>
                  <input matInput formControlName="banner" type="url" placeholder="https://…">
                  @if (form.controls.banner.invalid) { <mat-error>URL invalide</mat-error> }
                </mat-form-field>
              </div>
            </div>

            <div class="pr-section">
              <div class="pr-section-head">
                <div class="pr-section-icon green"><mat-icon>location_on</mat-icon></div>
                <div>
                  <div class="pr-section-title">Localisation</div>
                  <div class="pr-section-sub">Région et adresse d'activité</div>
                </div>
              </div>
              <div class="pr-row2">
                <mat-form-field appearance="outline" class="pr-field">
                  <mat-label>Région</mat-label>
                  <mat-select formControlName="regionId">
                    @for (r of regions(); track r.id) { <mat-option [value]="r.id">{{ r.name }}</mat-option> }
                  </mat-select>
                </mat-form-field>
                <mat-form-field appearance="outline" class="pr-field">
                  <mat-label>Ville</mat-label>
                  <input matInput formControlName="city">
                </mat-form-field>
              </div>
              <mat-form-field appearance="outline" class="pr-field">
                <mat-label>Adresse (rue, quartier)</mat-label>
                <input matInput formControlName="street">
              </mat-form-field>
            </div>

            <div class="pr-section">
              <div class="pr-section-head">
                <div class="pr-section-icon violet"><mat-icon>contacts</mat-icon></div>
                <div>
                  <div class="pr-section-title">Contact professionnel</div>
                  <div class="pr-section-sub">Coordonnées utilisées pour les commandes</div>
                </div>
              </div>
              <div class="pr-row2">
                <mat-form-field appearance="outline" class="pr-field">
                  <mat-label>Téléphone</mat-label>
                  <input matInput formControlName="phone" type="tel" placeholder="+226 XX XX XX XX">
                  <mat-icon matPrefix>phone</mat-icon>
                </mat-form-field>
                <mat-form-field appearance="outline" class="pr-field">
                  <mat-label>E-mail</mat-label>
                  <input matInput formControlName="email" type="email">
                  <mat-icon matPrefix>mail_outline</mat-icon>
                  @if (form.controls.email.invalid) { <mat-error>E-mail invalide</mat-error> }
                </mat-form-field>
              </div>
              <mat-form-field appearance="outline" class="pr-field">
                <mat-label>WhatsApp (optionnel)</mat-label>
                <input matInput formControlName="whatsapp" type="tel">
                <mat-icon matPrefix>chat</mat-icon>
              </mat-form-field>
            </div>

            <div class="pr-section">
              <div class="pr-section-head">
                <div class="pr-section-icon"><mat-icon>schedule</mat-icon></div>
                <div>
                  <div class="pr-section-title">Horaires d'ouverture</div>
                  <div class="pr-section-sub">Ex. « 08:00-18:00 » ou « Fermé » ; laissez vide si non renseigné</div>
                </div>
              </div>
              <div class="pr-hours" formGroupName="businessHours">
                @for (d of days; track d.key) {
                  <mat-form-field appearance="outline" class="pr-field">
                    <mat-label>{{ d.label }}</mat-label>
                    <input matInput [formControlName]="d.key" maxlength="50">
                  </mat-form-field>
                }
              </div>
            </div>

            <div class="pr-footer">
              <button type="button" mat-button class="pr-cancel" (click)="resetForm(v)" [disabled]="saving() || form.pristine">Annuler</button>
              <button type="submit" mat-flat-button color="primary" class="pr-save" [disabled]="saving() || form.pristine">
                <mat-icon>{{ saving() ? 'hourglass_empty' : 'save' }}</mat-icon>
                {{ saving() ? 'Enregistrement…' : 'Sauvegarder' }}
              </button>
            </div>
          </form>
        </div>
      </div>
    } @else {
      <app-loading-spinner message="Chargement de la boutique…"></app-loading-spinner>
    }
  `,
  styles: [`
    .pr-header { margin-bottom: 20px; }
    .pr-title { font-size: 1.5rem; font-weight: 800; color: #0f172a; margin: 0; }
    .pr-sub { font-size: 0.78rem; color: #94a3b8; margin: 4px 0 0; }

    .pr-layout { display: grid; grid-template-columns: 280px 1fr; gap: 20px; align-items: start; }

    .pr-id-card {
      background: linear-gradient(160deg, #0f172a 0%, #1e293b 100%);
      border-radius: 16px; padding: 24px; overflow: hidden;
      display: flex; flex-direction: column; align-items: center; color: white;
    }
    .pr-banner { width: calc(100% + 48px); margin: -24px -24px 16px; height: 90px; object-fit: cover; }
    .pr-avatar-wrap { display: flex; flex-direction: column; align-items: center; gap: 8px; margin-bottom: 12px; }
    .pr-avatar {
      width: 72px; height: 72px;
      background: linear-gradient(135deg, #22c55e, #15803d);
      border-radius: 20px;
      display: flex; align-items: center; justify-content: center;
      font-size: 1.6rem; font-weight: 800; color: white;
      box-shadow: 0 8px 24px rgba(34,197,94,0.3);
    }
    .pr-avatar-img { object-fit: cover; background: white; }
    .pr-verified {
      display: flex; align-items: center; gap: 4px;
      background: rgba(74,222,128,0.15); border: 1px solid rgba(74,222,128,0.25);
      color: #4ade80; font-size: 0.68rem; font-weight: 700;
      padding: 3px 10px; border-radius: 20px;
    }
    .pr-verified mat-icon { font-size: 13px; }
    .pr-name { font-size: 1rem; font-weight: 700; color: #f1f5f9; margin: 0 0 4px; text-align: center; }
    .pr-email { font-size: 0.72rem; color: rgba(255,255,255,0.4); margin: 0; text-align: center; }
    .pr-divider { width: 100%; height: 1px; background: rgba(255,255,255,0.07); margin: 16px 0; }
    .pr-meta-list { width: 100%; display: flex; flex-direction: column; gap: 12px; }
    .pr-meta-item { display: flex; align-items: center; gap: 10px; }
    .pr-meta-icon {
      width: 32px; height: 32px; border-radius: 8px;
      background: rgba(255,255,255,0.07);
      display: flex; align-items: center; justify-content: center; flex-shrink: 0;
    }
    .pr-meta-icon mat-icon { font-size: 16px; color: rgba(255,255,255,0.5); }
    .pr-meta-val { font-size: 0.82rem; font-weight: 600; color: #f1f5f9; }
    .pr-meta-lbl { font-size: 0.65rem; color: rgba(255,255,255,0.3); }

    .pr-form-card {
      background: white; border-radius: 16px; padding: 24px;
      border: 1px solid #f1f5f9; box-shadow: 0 1px 3px rgba(0,0,0,0.04);
    }
    .pr-section { margin-bottom: 24px; padding-bottom: 24px; border-bottom: 1px solid #f8fafc; }
    .pr-section:last-of-type { border-bottom: none; }
    .pr-section-head { display: flex; align-items: flex-start; gap: 12px; margin-bottom: 16px; }
    .pr-section-icon {
      width: 36px; height: 36px; border-radius: 10px; flex-shrink: 0;
      background: linear-gradient(135deg, #3b82f6, #1d4ed8);
      display: flex; align-items: center; justify-content: center;
    }
    .pr-section-icon.green  { background: linear-gradient(135deg, #22c55e, #15803d); }
    .pr-section-icon.violet { background: linear-gradient(135deg, #8b5cf6, #6d28d9); }
    .pr-section-icon mat-icon { font-size: 18px; color: white; }
    .pr-section-title { font-size: 0.9rem; font-weight: 700; color: #0f172a; }
    .pr-section-sub { font-size: 0.72rem; color: #94a3b8; margin-top: 2px; }
    .pr-field { width: 100%; display: block; margin-bottom: 4px; }
    .pr-row2 { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
    .pr-hours { display: grid; grid-template-columns: repeat(auto-fill, minmax(160px, 1fr)); gap: 0 12px; }
    .pr-footer { display: flex; justify-content: flex-end; gap: 10px; padding-top: 8px; }
    .pr-cancel { color: #64748b !important; border-radius: 10px !important; }
    .pr-save { border-radius: 10px !important; font-weight: 600 !important; }

    @media (max-width: 900px) {
      .pr-layout { grid-template-columns: 1fr; }
      .pr-row2 { grid-template-columns: 1fr; }
    }
  `]
})
export class VendorProfileComponent implements OnInit {
  private readonly fb = inject(NonNullableFormBuilder);
  private readonly vendorService = inject(VendorService);
  private readonly notification = inject(NotificationService);
  private readonly shop = inject(VendorShopStore);
  private readonly destroyRef = inject(DestroyRef);

  readonly days = DAYS;
  readonly vendor = this.shop.vendor;
  readonly saving = signal(false);

  readonly regions = toSignal(
    inject(RegionService).getRegions().pipe(catchError(() => of([] as Region[]))),
    { initialValue: [] as Region[] }
  );
  readonly categories = toSignal(
    inject(ProductService).getCategories().pipe(
      map(list => list.filter(c => c.isActive)),
      catchError(() => of([] as Category[]))
    ),
    { initialValue: [] as Category[] }
  );

  readonly form = this.fb.group({
    shopName: ['', [Validators.required, Validators.minLength(2), Validators.maxLength(150)]],
    description: ['', Validators.maxLength(5000)],
    category: [''],
    logo: ['', [Validators.pattern(URL_PATTERN), Validators.maxLength(500)]],
    banner: ['', [Validators.pattern(URL_PATTERN), Validators.maxLength(500)]],
    regionId: this.fb.control<number | null>(null),
    street: [''],
    city: [''],
    phone: [''],
    email: ['', Validators.email],
    whatsapp: [''],
    businessHours: this.fb.group(Object.fromEntries(DAYS.map(d => [d.key, this.fb.control('')])))
  });

  ngOnInit(): void {
    // La boutique est chargée par le shell (GET /vendors/me) ; on la recharge pour avoir l'état le plus récent.
    this.vendorService.getMyVendor().pipe(takeUntilDestroyed(this.destroyRef)).subscribe(vendor => {
      this.shop.set(vendor);
      this.resetForm(vendor);
    });
    const current = this.vendor();
    if (current) this.resetForm(current);
  }

  initials(name: string): string {
    return name.split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0]).join('').toUpperCase() || 'B';
  }

  regionName(id: number | null): string {
    return this.regions().find(r => r.id === id)?.name ?? '';
  }

  resetForm(v: Vendor): void {
    this.form.reset({
      shopName: v.shopName,
      description: v.description,
      category: v.category,
      logo: v.logo ?? '',
      banner: v.banner ?? '',
      regionId: v.regionId,
      street: v.location.street,
      city: v.location.city,
      phone: v.contact.phone,
      email: v.contact.email,
      whatsapp: v.contact.whatsapp ?? '',
      businessHours: Object.fromEntries(DAYS.map(d => [d.key, v.businessHours[d.key] ?? '']))
    });
  }

  save(v: Vendor): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    const f = this.form.getRawValue();
    const region = this.regions().find(r => r.id === f.regionId);
    const hours: Record<string, string> = {};
    for (const d of DAYS) {
      const value = (f.businessHours[d.key] ?? '').trim();
      if (value) hours[d.key] = value;
    }
    const changes: VendorInput = {
      shopName: f.shopName.trim(),
      description: f.description.trim(),
      category: f.category,
      logo: f.logo.trim() || null,
      banner: f.banner.trim() || null,
      regionId: f.regionId,
      location: {
        street: f.street.trim(),
        city: f.city.trim(),
        region: region?.name ?? v.location.region,
        coordinates: v.location.coordinates
      },
      contact: { phone: f.phone.trim(), email: f.email.trim(), whatsapp: f.whatsapp.trim() || null },
      businessHours: hours
    };
    this.saving.set(true);
    this.vendorService.updateVendor(v.id, changes).pipe(
      finalize(() => this.saving.set(false)),
      takeUntilDestroyed(this.destroyRef)
    ).subscribe(updated => {
      this.shop.set(updated);
      this.resetForm(updated);
      this.notification.success('Boutique mise à jour');
    });
  }
}
