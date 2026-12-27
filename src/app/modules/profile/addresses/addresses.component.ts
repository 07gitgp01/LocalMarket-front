import { Component, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { CommonModule } from '@angular/common';
import { FormBuilder, Validators, ReactiveFormsModule } from '@angular/forms';
import { catchError, filter, finalize, of, switchMap } from 'rxjs';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatDialog, MatDialogModule, MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { MatMenuModule } from '@angular/material/menu';
import { MatInputModule } from '@angular/material/input';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatSelectModule } from '@angular/material/select';

import { Address, AddressInput } from '@shared/models/user.model';
import { Region } from '@shared/models/region.model';
import { NotificationService } from '@core/services/notification.service';
import { UserService } from '@core/services/user.service';
import { RegionService } from '@core/services/region.service';
import { ConfirmDialogComponent, ConfirmDialogData } from '@shared/components/confirm-dialog/confirm-dialog.component';
import { EmptyStateComponent } from '@shared/components/empty-state/empty-state.component';
import { ErrorStateComponent } from '@shared/components/error-state/error-state.component';

/** Même règle que le backend (`PHONE_PATTERN`). */
const PHONE_PATTERN = /^\+?[0-9 ]{8,20}$/;

interface AddressDialogData {
  address: Address | null;
}

@Component({
  selector: 'app-address-form-dialog',
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule, MatButtonModule, MatInputModule, MatFormFieldModule, MatSelectModule, MatDialogModule, MatIconModule],
  template: `
    <h2 mat-dialog-title>{{ data.address ? 'Modifier l\\'adresse' : 'Ajouter une adresse' }}</h2>
    <mat-dialog-content>
      <form [formGroup]="form" class="addr-form" (ngSubmit)="submit()">
        <mat-form-field appearance="outline" class="addr-full">
          <mat-label>Type d'adresse</mat-label>
          <mat-select formControlName="label">
            <mat-option *ngFor="let option of labelOptions" [value]="option">{{ option }}</mat-option>
          </mat-select>
          <mat-error *ngIf="form.controls.label.hasError('required')">Requis</mat-error>
        </mat-form-field>
        <div class="addr-2">
          <mat-form-field appearance="outline">
            <mat-label>Nom du destinataire</mat-label>
            <input matInput formControlName="fullName" autocomplete="name">
          </mat-form-field>
          <mat-form-field appearance="outline">
            <mat-label>Téléphone</mat-label>
            <input matInput type="tel" inputmode="tel" formControlName="phone" placeholder="+226 70 00 00 00" autocomplete="tel">
            <mat-error *ngIf="form.controls.phone.hasError('pattern')">Format : +226 70 00 00 00</mat-error>
          </mat-form-field>
        </div>
        <mat-form-field appearance="outline" class="addr-full">
          <mat-label>Rue / Secteur</mat-label>
          <input matInput formControlName="street" placeholder="Ex: Secteur 25, Rue 12.45" autocomplete="street-address">
          <mat-error *ngIf="form.controls.street.hasError('required')">Requis</mat-error>
        </mat-form-field>
        <div class="addr-2">
          <mat-form-field appearance="outline">
            <mat-label>Ville</mat-label>
            <input matInput formControlName="city" autocomplete="address-level2">
            <mat-error *ngIf="form.controls.city.hasError('required')">Requis</mat-error>
          </mat-form-field>
          <mat-form-field appearance="outline">
            <mat-label>Région</mat-label>
            <mat-select formControlName="region">
              <mat-option *ngFor="let region of regions()" [value]="region.name">{{ region.name }} ({{ region.capital }})</mat-option>
            </mat-select>
            <mat-hint *ngIf="regionsError()">Impossible de charger les régions</mat-hint>
            <mat-error *ngIf="form.controls.region.hasError('required')">Requis</mat-error>
          </mat-form-field>
        </div>
        <mat-form-field appearance="outline" class="addr-full">
          <mat-label>Code postal</mat-label>
          <input matInput formControlName="postalCode" autocomplete="postal-code">
        </mat-form-field>
      </form>
    </mat-dialog-content>
    <mat-dialog-actions align="end">
      <button mat-button mat-dialog-close>Annuler</button>
      <button mat-flat-button color="primary" [disabled]="form.invalid" (click)="submit()">
        {{ data.address ? 'Modifier' : 'Ajouter' }}
      </button>
    </mat-dialog-actions>
  `,
  styles: [`
    .addr-form { display: flex; flex-direction: column; padding-top: var(--space-2); }
    .addr-full, .addr-2 mat-form-field { width: 100%; }
    .addr-2 { display: grid; gap: 0 var(--space-3); }
    @media (min-width: 640px) { .addr-2 { grid-template-columns: 1fr 1fr; } }
  `]
})
export class AddressFormDialogComponent {
  private readonly dialogRef = inject<MatDialogRef<AddressFormDialogComponent, Partial<AddressInput>>>(MatDialogRef);
  readonly data = inject<AddressDialogData>(MAT_DIALOG_DATA);
  private readonly fb = inject(FormBuilder);
  private readonly regionService = inject(RegionService);

  labelOptions = ['Maison', 'Bureau', 'Autre'];
  readonly regionsError = signal(false);
  readonly regions = toSignal(
    this.regionService.getRegions().pipe(
      catchError(() => {
        this.regionsError.set(true);
        return of<Region[]>([]);
      })
    ),
    { initialValue: [] as Region[] }
  );

  readonly form = this.fb.nonNullable.group({
    label: [this.data.address?.label || 'Maison', [Validators.required, Validators.maxLength(60)]],
    fullName: [this.data.address?.fullName ?? '', Validators.maxLength(200)],
    phone: [this.data.address?.phone ?? '', Validators.pattern(PHONE_PATTERN)],
    street: [this.data.address?.street ?? '', [Validators.required, Validators.maxLength(255)]],
    city: [this.data.address?.city ?? '', [Validators.required, Validators.maxLength(100)]],
    region: [this.data.address?.region ?? '', Validators.required],
    postalCode: [this.data.address?.postalCode ?? '', Validators.maxLength(30)]
  });

  constructor() {
    if (!this.labelOptions.includes(this.form.controls.label.value)) {
      this.labelOptions = [...this.labelOptions, this.form.controls.label.value];
    }
  }

  submit(): void {
    if (this.form.invalid) return;
    const value = this.form.getRawValue();
    this.dialogRef.close({
      label: value.label,
      fullName: value.fullName.trim() || null,
      phone: value.phone.trim() || null,
      street: value.street.trim(),
      city: value.city.trim(),
      region: value.region,
      postalCode: value.postalCode.trim()
    });
  }
}

@Component({
    selector: 'app-addresses',
    standalone: true,
    imports: [
        CommonModule,
        MatIconModule,
        MatDialogModule,
        MatMenuModule,
        EmptyStateComponent,
        ErrorStateComponent
    ],
    template: `
    <header class="page-header">
      <div>
        <span class="eyebrow">Espace client</span>
        <h1>Mes adresses</h1>
        <p class="page-subtitle">Gérez vos adresses de livraison.</p>
      </div>
      <button type="button" class="btn btn-accent" (click)="addAddress()" [disabled]="saving()">
        <mat-icon aria-hidden="true">add</mat-icon> Ajouter
      </button>
    </header>

    <div aria-live="polite">
      @if (loading()) {
        <div class="ad-grid" aria-busy="true" aria-label="Chargement de vos adresses">
          @for (i of [1, 2]; track i) {
            <div class="card"><span class="skeleton ad-sk"></span><span class="skeleton ad-sk"></span><span class="skeleton ad-sk short"></span></div>
          }
        </div>
      } @else if (error()) {
        <app-error-state message="Impossible de charger vos adresses." (retry)="load()"></app-error-state>
      } @else if (addresses().length === 0) {
        <app-empty-state
          icon="location_off"
          title="Aucune adresse enregistrée"
          description="Ajoutez une adresse pour accélérer vos prochaines commandes."
          actionLabel="Ajouter une adresse"
          actionIcon="add"
          [actionClick]="addAddressFn">
        </app-empty-state>
      } @else {
        <ul class="ad-grid stagger" role="list">
          @for (addr of addresses(); track addr.id) {
            <li class="card ad-card" [class.is-default]="addr.isDefault">
              <div class="ad-top">
                <span class="ad-ic" aria-hidden="true"><mat-icon>{{ labelIcon(addr.label) }}</mat-icon></span>
                <h2 class="ad-title">{{ addr.label || 'Adresse' }}</h2>
                @if (addr.isDefault) { <span class="badge badge-primary">Par défaut</span> }
                <button type="button" class="btn btn-ghost btn-icon ad-menu" [matMenuTriggerFor]="menu" [disabled]="saving()"
                        [attr.aria-label]="'Actions pour l\\'adresse ' + (addr.label || '')">
                  <mat-icon aria-hidden="true">more_vert</mat-icon>
                </button>
                <mat-menu #menu="matMenu">
                  <button mat-menu-item (click)="editAddress(addr)"><mat-icon aria-hidden="true">edit</mat-icon> Modifier</button>
                  @if (!addr.isDefault) {
                    <button mat-menu-item (click)="setDefault(addr)"><mat-icon aria-hidden="true">star</mat-icon> Définir par défaut</button>
                  }
                  <button mat-menu-item (click)="deleteAddress(addr)"><mat-icon aria-hidden="true">delete</mat-icon> Supprimer</button>
                </mat-menu>
              </div>
              <address class="ad-body">
                @if (addr.fullName) { <strong>{{ addr.fullName }}</strong> }
                <span>{{ addr.street }}</span>
                <span>{{ addr.city }}, {{ addr.region }}</span>
                @if (addr.country) { <span>{{ addr.country }}</span> }
                @if (addr.phone) { <span class="ad-phone"><mat-icon aria-hidden="true">phone</mat-icon> {{ addr.phone }}</span> }
              </address>
              <div class="ad-actions">
                <button type="button" class="btn btn-outline btn-sm" (click)="editAddress(addr)" [disabled]="saving()">Modifier</button>
                @if (!addr.isDefault) {
                  <button type="button" class="btn btn-ghost btn-sm" (click)="setDefault(addr)" [disabled]="saving()">Définir par défaut</button>
                }
              </div>
            </li>
          }
        </ul>
      }
    </div>
  `,
    styles: [`
    .ad-grid { list-style: none; margin: 0; padding: 0; display: grid; gap: var(--space-4); grid-template-columns: repeat(auto-fill, minmax(min(100%, 280px), 1fr)); }
    .ad-sk { display: block; height: 14px; margin-bottom: var(--space-3); }
    .ad-sk.short { width: 50%; }
    .ad-card { display: flex; flex-direction: column; gap: var(--space-3); padding: var(--space-4); }
    .ad-card.is-default { border-color: var(--primary); box-shadow: inset 0 0 0 1px var(--primary); }
    .ad-top { display: flex; align-items: center; gap: var(--space-2); }
    .ad-ic { display: grid; place-items: center; width: 36px; height: 36px; flex-shrink: 0; border-radius: var(--radius-md); background: var(--surface-muted); color: var(--text-secondary); }
    .is-default .ad-ic { background: var(--primary-soft); color: var(--primary-strong); }
    .ad-ic mat-icon { font-size: 20px; width: 20px; height: 20px; }
    .ad-title { font-size: var(--text-base); margin: 0; }
    .ad-menu { margin-left: auto; color: var(--text-secondary); }
    .ad-body { display: flex; flex-direction: column; gap: 2px; font-style: normal; font-size: var(--text-sm); color: var(--text-secondary); }
    .ad-body strong { color: var(--text); }
    .ad-phone { display: inline-flex; align-items: center; gap: var(--space-1); margin-top: var(--space-1); }
    .ad-phone mat-icon { font-size: 16px; width: 16px; height: 16px; }
    .ad-actions { display: flex; flex-wrap: wrap; gap: var(--space-2); margin-top: auto; padding-top: var(--space-3); border-top: 1px solid var(--border); }
  `]
})
export class AddressesComponent {
    private readonly dialog = inject(MatDialog);
    private readonly notification = inject(NotificationService);
    private readonly userService = inject(UserService);
    private readonly destroyRef = inject(DestroyRef);

    readonly addresses = signal<Address[]>([]);
    readonly loading = signal(true);
    readonly error = signal(false);
    readonly saving = signal(false);

    readonly addAddressFn = () => this.addAddress();

    constructor() {
        this.load();
    }

    load(): void {
        this.loading.set(true);
        this.error.set(false);
        this.userService.getMyAddresses()
            .pipe(
                finalize(() => this.loading.set(false)),
                takeUntilDestroyed(this.destroyRef)
            )
            .subscribe({
                next: addresses => this.addresses.set(addresses),
                error: () => this.error.set(true)
            });
    }

    labelIcon(label: string): string {
        if (label === 'Bureau') return 'business';
        if (label === 'Maison') return 'home';
        return 'place';
    }

    addAddress(): void {
        this.openForm(null)
            .pipe(switchMap(input => {
                this.saving.set(true);
                return this.userService.addAddress({ ...input, isDefault: this.addresses().length === 0 })
                    .pipe(finalize(() => this.saving.set(false)));
            }))
            .subscribe(() => {
                this.notification.success('Adresse ajoutée avec succès');
                this.reload();
            });
    }

    editAddress(addr: Address): void {
        this.openForm(addr)
            .pipe(switchMap(input => {
                this.saving.set(true);
                return this.userService.updateAddress(addr.id, input)
                    .pipe(finalize(() => this.saving.set(false)));
            }))
            .subscribe(() => {
                this.notification.success('Adresse modifiée avec succès');
                this.reload();
            });
    }

    deleteAddress(addr: Address): void {
        this.dialog.open<ConfirmDialogComponent, ConfirmDialogData, boolean>(ConfirmDialogComponent, {
            data: {
                title: 'Supprimer l\'adresse',
                message: `Supprimer l'adresse « ${addr.label} » à ${addr.city} ?`,
                confirmText: 'Supprimer',
                icon: 'delete'
            },
            width: '380px'
        }).afterClosed()
            .pipe(
                filter(Boolean),
                switchMap(() => {
                    this.saving.set(true);
                    return this.userService.deleteAddress(addr.id).pipe(finalize(() => this.saving.set(false)));
                }),
                takeUntilDestroyed(this.destroyRef)
            )
            .subscribe(() => {
                this.notification.info('Adresse supprimée');
                this.reload();
            });
    }

    setDefault(addr: Address): void {
        this.saving.set(true);
        this.userService.updateAddress(addr.id, { isDefault: true })
            .pipe(
                finalize(() => this.saving.set(false)),
                takeUntilDestroyed(this.destroyRef)
            )
            .subscribe(() => {
                this.notification.success('Adresse par défaut mise à jour');
                this.reload();
            });
    }

    private openForm(address: Address | null) {
        return this.dialog.open<AddressFormDialogComponent, AddressDialogData, Partial<AddressInput>>(AddressFormDialogComponent, {
            data: { address },
            width: '520px',
            maxWidth: 'calc(100vw - 2rem)'
        }).afterClosed().pipe(
            filter((input): input is Partial<AddressInput> => !!input),
            takeUntilDestroyed(this.destroyRef)
        );
    }

    /** Recharge silencieusement (sans masquer la liste). */
    private reload(): void {
        this.userService.getMyAddresses()
            .pipe(takeUntilDestroyed(this.destroyRef))
            .subscribe(addresses => this.addresses.set(addresses));
    }
}
