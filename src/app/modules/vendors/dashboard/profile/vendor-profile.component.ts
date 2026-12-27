import { Component, DestroyRef, OnInit, computed, inject, signal, viewChildren } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { CommonModule } from '@angular/common';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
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
import { ImageUploaderComponent } from '@shared/components/image-uploader/image-uploader.component';
import { VendorShopStore } from '../vendor-shop.store';

/** URL absolue (images externes) ou relative servie par l'API (`/media/…`). */
const URL_PATTERN = /^(https?:\/\/|\/)\S+$/i;
type ImageField = 'logo' | 'banner';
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
    CommonModule, ReactiveFormsModule, RouterLink,
    MatIconModule, MatFormFieldModule, MatInputModule, MatSelectModule, ImageUploaderComponent
  ],
  template: `
    <header class="page-header animate-in">
      <div>
        <span class="eyebrow">Vitrine publique</span>
        <h1>Ma boutique</h1>
        <p class="page-subtitle">Personnalisez le profil public de votre boutique : il apparaît dans l'annuaire et sur chaque produit.</p>
      </div>
      @if (vendor(); as v) {
        <div class="bo-page-actions">
          <a class="btn btn-outline" [routerLink]="['/vendors', v.id]">
            <mat-icon aria-hidden="true">visibility</mat-icon> Voir ma vitrine
          </a>
        </div>
      }
    </header>

    @if (vendor(); as v) {
      <div class="bo-split">
        <!-- Aperçu public -->
        <aside class="vp-card" aria-label="Aperçu de la boutique">
          <div class="vp-banner">
            @if (form.controls.banner.value && !form.controls.banner.invalid) {
              <img [src]="form.controls.banner.value" alt="">
            }
          </div>
          <div class="vp-id">
            <span class="bo-avatar vp-logo">
              @if (form.controls.logo.value && !form.controls.logo.invalid) {
                <img [src]="form.controls.logo.value" [alt]="'Logo de ' + v.shopName">
              } @else {
                <span aria-hidden="true">{{ initials(form.controls.shopName.value || v.shopName) }}</span>
              }
            </span>
            <h2 class="vp-name">{{ form.controls.shopName.value || v.shopName }}</h2>
            @if (v.verified) {
              <span class="badge badge-success"><mat-icon aria-hidden="true">verified</mat-icon> Vendeur vérifié</span>
            }
            <dl class="vp-meta">
              <div><dt><mat-icon aria-hidden="true">location_on</mat-icon> Ville</dt><dd>{{ form.controls.city.value || '—' }}</dd></div>
              <div><dt><mat-icon aria-hidden="true">map</mat-icon> Région</dt><dd>{{ regionName(form.controls.regionId.value) || '—' }}</dd></div>
              <div><dt><mat-icon aria-hidden="true">star</mat-icon> Note</dt><dd>{{ v.rating | number:'1.1-1' }} / 5 · {{ v.reviewCount }} avis</dd></div>
              <div><dt><mat-icon aria-hidden="true">inventory_2</mat-icon> Produits</dt><dd>{{ v.productCount }}</dd></div>
            </dl>
          </div>
        </aside>

        <form class="bo-form" [formGroup]="form" (ngSubmit)="save(v)" novalidate>
          <section class="bo-section" aria-labelledby="vpf-shop">
            <div class="bo-section-head">
              <span class="bo-section-icon" aria-hidden="true"><mat-icon>store</mat-icon></span>
              <div>
                <h2 id="vpf-shop">Informations de la boutique</h2>
                <p class="bo-help">Nom, description et visuels visibles par vos clients. Ajoutez votre logo et votre bannière depuis votre appareil.</p>
              </div>
            </div>
            <div class="bo-fields">
              <mat-form-field appearance="outline" class="bo-span-all">
                <mat-label>Nom de la boutique</mat-label>
                <mat-icon matPrefix aria-hidden="true">storefront</mat-icon>
                <input matInput formControlName="shopName" maxlength="150" required>
                @if (form.controls.shopName.invalid) { <mat-error>2 à 150 caractères</mat-error> }
              </mat-form-field>
              <mat-form-field appearance="outline" class="bo-span-all">
                <mat-label>Description</mat-label>
                <textarea matInput formControlName="description" rows="4" maxlength="5000"
                  placeholder="Décrivez votre activité, vos produits, votre région…"></textarea>
              </mat-form-field>
              <mat-form-field appearance="outline" class="bo-span-all">
                <mat-label>Catégorie principale</mat-label>
                <mat-select formControlName="category">
                  <mat-option value="">—</mat-option>
                  @for (c of categories(); track c.id) { <mat-option [value]="c.name">{{ c.name }}</mat-option> }
                </mat-select>
              </mat-form-field>
              <app-image-uploader
                label="Logo"
                purpose="logo"
                [max]="1"
                [multiple]="false"
                hint="Image carrée conseillée."
                [value]="logoValue()"
                (valueChange)="setImage('logo', $event)"
                (uploadingChange)="setUploading('logo', $event)">
              </app-image-uploader>
              <app-image-uploader
                label="Bannière"
                purpose="banner"
                [max]="1"
                [multiple]="false"
                hint="Format paysage conseillé."
                [value]="bannerValue()"
                (valueChange)="setImage('banner', $event)"
                (uploadingChange)="setUploading('banner', $event)">
              </app-image-uploader>
              @if (form.controls.logo.invalid || form.controls.banner.invalid) {
                <p class="bo-field-error bo-span-all" role="alert">Adresse d'image invalide.</p>
              }
            </div>
          </section>

          <section class="bo-section" aria-labelledby="vpf-loc">
            <div class="bo-section-head">
              <span class="bo-section-icon" data-tone="accent" aria-hidden="true"><mat-icon>location_on</mat-icon></span>
              <div>
                <h2 id="vpf-loc">Localisation</h2>
                <p class="bo-help">Région et adresse d'activité : elles déterminent les frais de livraison affichés aux clients.</p>
              </div>
            </div>
            <div class="bo-fields">
              <mat-form-field appearance="outline">
                <mat-label>Région</mat-label>
                <mat-select formControlName="regionId">
                  @for (r of regions(); track r.id) { <mat-option [value]="r.id">{{ r.name }} ({{ r.capital }})</mat-option> }
                </mat-select>
              </mat-form-field>
              <mat-form-field appearance="outline">
                <mat-label>Ville</mat-label>
                <input matInput formControlName="city">
              </mat-form-field>
              <mat-form-field appearance="outline" class="bo-span-all">
                <mat-label>Adresse (rue, quartier)</mat-label>
                <input matInput formControlName="street">
              </mat-form-field>
            </div>
          </section>

          <section class="bo-section" aria-labelledby="vpf-contact">
            <div class="bo-section-head">
              <span class="bo-section-icon" data-tone="info" aria-hidden="true"><mat-icon>contacts</mat-icon></span>
              <div>
                <h2 id="vpf-contact">Contact professionnel</h2>
                <p class="bo-help">Coordonnées utilisées pour les commandes et affichées sur votre vitrine.</p>
              </div>
            </div>
            <div class="bo-fields">
              <mat-form-field appearance="outline">
                <mat-label>Téléphone</mat-label>
                <mat-icon matPrefix aria-hidden="true">phone</mat-icon>
                <input matInput formControlName="phone" type="tel" inputmode="tel" placeholder="+226 XX XX XX XX">
              </mat-form-field>
              <mat-form-field appearance="outline">
                <mat-label>E-mail</mat-label>
                <mat-icon matPrefix aria-hidden="true">mail_outline</mat-icon>
                <input matInput formControlName="email" type="email" inputmode="email">
                @if (form.controls.email.invalid) { <mat-error>E-mail invalide</mat-error> }
              </mat-form-field>
              <mat-form-field appearance="outline">
                <mat-label>WhatsApp (optionnel)</mat-label>
                <mat-icon matPrefix aria-hidden="true">chat</mat-icon>
                <input matInput formControlName="whatsapp" type="tel" inputmode="tel">
              </mat-form-field>
            </div>
          </section>

          <section class="bo-section" aria-labelledby="vpf-hours">
            <div class="bo-section-head">
              <span class="bo-section-icon" data-tone="gold" aria-hidden="true"><mat-icon>schedule</mat-icon></span>
              <div>
                <h2 id="vpf-hours">Horaires d'ouverture</h2>
                <p class="bo-help">Ex. « 08:00-18:00 » ou « Fermé » ; laissez vide si non renseigné.</p>
              </div>
            </div>
            <div class="bo-fields vp-hours" formGroupName="businessHours">
              @for (d of days; track d.key) {
                <mat-form-field appearance="outline">
                  <mat-label>{{ d.label }}</mat-label>
                  <input matInput [formControlName]="d.key" maxlength="50">
                </mat-form-field>
              }
            </div>
          </section>

          <div class="bo-savebar">
            <p class="bo-savebar-info" aria-live="polite">
              {{ form.dirty ? 'Modifications non enregistrées' : 'Aucune modification en attente' }}
            </p>
            <button type="button" class="btn btn-ghost" (click)="resetForm(v)" [disabled]="saving() || form.pristine">Annuler</button>
            <button type="submit" class="btn btn-accent" [disabled]="saving() || form.pristine || uploading()">
              <mat-icon aria-hidden="true">{{ saving() || uploading() ? 'hourglass_empty' : 'save' }}</mat-icon>
              {{ saving() ? 'Enregistrement…' : uploading() ? 'Envoi de la photo…' : 'Enregistrer' }}
            </button>
          </div>
        </form>
      </div>
    } @else {
      <div class="bo-split" aria-busy="true" aria-label="Chargement de la boutique">
        <div class="skeleton vp-skel"></div>
        <div class="skeleton vp-skel"></div>
      </div>
    }
  `,
  styles: [`
    .vp-skel { height: 320px; border-radius: var(--radius-lg); }
    .vp-card {
      overflow: hidden; border: 1px solid var(--border); border-radius: var(--radius-lg);
      background: var(--surface); box-shadow: var(--shadow-xs);
    }
    .vp-banner { height: 96px; background: linear-gradient(135deg, var(--primary-strong), var(--primary)); }
    .vp-banner img { width: 100%; height: 100%; object-fit: cover; }
    .vp-id { display: grid; justify-items: center; gap: var(--space-2); padding: 0 var(--space-5) var(--space-5); text-align: center; }
    .vp-logo {
      width: 76px; height: 76px; margin-top: -38px; border: 3px solid var(--surface);
      border-radius: var(--radius-lg); font-size: var(--text-xl); box-shadow: var(--shadow-sm);
    }
    .vp-name { margin: 0; font-size: var(--text-lg); }
    .vp-meta { display: grid; gap: var(--space-2); width: 100%; margin: var(--space-2) 0 0; padding-top: var(--space-3); border-top: 1px solid var(--border); text-align: left; }
    .vp-meta div { display: flex; justify-content: space-between; gap: var(--space-3); font-size: var(--text-sm); }
    .vp-meta dt { display: inline-flex; align-items: center; gap: var(--space-1); color: var(--text-muted); }
    .vp-meta dt .mat-icon { font-size: 16px; width: 16px; height: 16px; }
    .vp-meta dd { margin: 0; color: var(--text); font-weight: 600; text-align: right; }
    .badge .mat-icon { font-size: 14px; width: 14px; height: 14px; }
    @media (min-width: 640px) { .vp-hours { grid-template-columns: repeat(auto-fill, minmax(180px, 1fr)); } }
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
  private readonly uploadingFields = signal<ReadonlySet<ImageField>>(new Set());
  readonly uploading = computed(() => this.uploadingFields().size > 0);
  private readonly uploaders = viewChildren(ImageUploaderComponent);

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

  private readonly logoUrl = toSignal(this.form.controls.logo.valueChanges, { initialValue: '' });
  private readonly bannerUrl = toSignal(this.form.controls.banner.valueChanges, { initialValue: '' });
  readonly logoValue = computed(() => toList(this.logoUrl()));
  readonly bannerValue = computed(() => toList(this.bannerUrl()));

  setImage(field: ImageField, urls: string[]): void {
    const control = this.form.controls[field];
    control.setValue(urls[0] ?? '');
    control.markAsDirty();
    control.markAsTouched();
  }

  setUploading(field: ImageField, busy: boolean): void {
    this.uploadingFields.update(current => {
      const next = new Set(current);
      if (busy) next.add(field);
      else next.delete(field);
      return next;
    });
  }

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
    if (this.form.invalid || this.uploading()) {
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
      // Les images téléversées sont désormais référencées : ne plus les supprimer au retrait.
      this.uploaders().forEach(uploader => uploader.commit());
      this.notification.success('Boutique mise à jour');
    });
  }
}

function toList(url: string | null | undefined): string[] {
  const value = (url ?? '').trim();
  return value ? [value] : [];
}
