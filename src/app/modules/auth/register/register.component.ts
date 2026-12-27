import { Component, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { CommonModule } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { AbstractControl, FormBuilder, ReactiveFormsModule, ValidationErrors, Validators } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';

import { AuthService } from '@core/services/auth.service';
import { apiErrorCode, apiErrorMessage } from '@core/interceptors/http.interceptor';
import { RegisterRequest } from '@shared/models/user.model';

@Component({
  selector: 'app-register',
  standalone: true,
  imports: [
    CommonModule,
    ReactiveFormsModule,
    RouterLink,
    MatFormFieldModule,
    MatInputModule,
    MatButtonModule,
    MatIconModule,
    MatProgressSpinnerModule
  ],
  template: `
    <header class="auth-head">
      <span class="eyebrow">Nouveau compte</span>
      <h1>Créer un compte</h1>
      <p>Rejoignez LocalMarket : achetez local ou ouvrez votre boutique.</p>
    </header>

    <form [formGroup]="registerForm" (ngSubmit)="onSubmit()" class="auth-form" novalidate>
      <fieldset class="roles">
        <legend>Vous souhaitez…</legend>
        <label class="role">
          <input type="radio" formControlName="role" value="customer" name="role">
          <span class="role-icon" aria-hidden="true"><mat-icon>shopping_bag</mat-icon></span>
          <span class="role-text">
            <strong>Acheter</strong>
            <small>Commander auprès des producteurs</small>
          </span>
          <mat-icon class="role-check" aria-hidden="true">check_circle</mat-icon>
        </label>
        <label class="role">
          <input type="radio" formControlName="role" value="vendor" name="role">
          <span class="role-icon" aria-hidden="true"><mat-icon>storefront</mat-icon></span>
          <span class="role-text">
            <strong>Vendre</strong>
            <small>Ouvrir ma boutique en ligne</small>
          </span>
          <mat-icon class="role-check" aria-hidden="true">check_circle</mat-icon>
        </label>
      </fieldset>

      <div class="grid-2">
        <mat-form-field appearance="outline">
          <mat-label>Prénom</mat-label>
          <input matInput formControlName="firstName" autocomplete="given-name" required>
          <mat-error *ngIf="registerForm.controls.firstName.hasError('required')">Le prénom est requis</mat-error>
        </mat-form-field>

        <mat-form-field appearance="outline">
          <mat-label>Nom</mat-label>
          <input matInput formControlName="lastName" autocomplete="family-name" required>
          <mat-error *ngIf="registerForm.controls.lastName.hasError('required')">Le nom est requis</mat-error>
        </mat-form-field>
      </div>

      <mat-form-field appearance="outline">
        <mat-label>Téléphone</mat-label>
        <span matTextPrefix class="phone-prefix">+226&nbsp;</span>
        <input matInput type="tel" formControlName="phone" autocomplete="tel-national" inputmode="tel"
               placeholder="70 00 00 00" required>
        <mat-hint>Pour la livraison et le mobile money</mat-hint>
        <mat-error *ngIf="registerForm.controls.phone.hasError('required')">Le téléphone est requis</mat-error>
        <mat-error *ngIf="registerForm.controls.phone.hasError('pattern')">Format attendu : 70 00 00 00</mat-error>
      </mat-form-field>

      <mat-form-field appearance="outline">
        <mat-label>Adresse e-mail</mat-label>
        <input matInput type="email" formControlName="email" autocomplete="email" inputmode="email" required>
        <mat-error *ngIf="registerForm.controls.email.hasError('required')">L'e-mail est requis</mat-error>
        <mat-error *ngIf="registerForm.controls.email.hasError('email')">Adresse e-mail invalide</mat-error>
      </mat-form-field>

      <div class="grid-2">
        <mat-form-field appearance="outline">
          <mat-label>Mot de passe</mat-label>
          <input matInput [type]="hidePassword ? 'password' : 'text'" formControlName="password"
                 autocomplete="new-password" required>
          <button mat-icon-button matSuffix type="button" (click)="hidePassword = !hidePassword"
                  [attr.aria-label]="hidePassword ? 'Afficher les mots de passe' : 'Masquer les mots de passe'"
                  [attr.aria-pressed]="!hidePassword">
            <mat-icon aria-hidden="true">{{ hidePassword ? 'visibility' : 'visibility_off' }}</mat-icon>
          </button>
          <mat-hint>8 caractères minimum</mat-hint>
          <mat-error *ngIf="registerForm.controls.password.hasError('required')">Le mot de passe est requis</mat-error>
          <mat-error *ngIf="registerForm.controls.password.hasError('minlength')">8 caractères minimum</mat-error>
        </mat-form-field>

        <mat-form-field appearance="outline">
          <mat-label>Confirmation</mat-label>
          <input matInput [type]="hidePassword ? 'password' : 'text'" formControlName="confirmPassword"
                 autocomplete="new-password" required>
          <mat-error *ngIf="registerForm.controls.confirmPassword.hasError('required')">Confirmation requise</mat-error>
          <mat-hint *ngIf="mismatchVisible()" class="hint-error" role="alert">
            Les mots de passe ne correspondent pas
          </mat-hint>
        </mat-form-field>
      </div>

      <section *ngIf="isVendorSelected()" class="vendor-block animate-in" aria-labelledby="vendor-title">
        <h2 id="vendor-title"><mat-icon aria-hidden="true">storefront</mat-icon> Votre boutique</h2>
        <p>Ces informations sont vérifiées par notre équipe avant l'ouverture de la boutique.</p>

        <mat-form-field appearance="outline">
          <mat-label>Nom de la boutique</mat-label>
          <input matInput formControlName="shopName" autocomplete="organization" required>
          <mat-error *ngIf="registerForm.controls.shopName.hasError('required')">Le nom de la boutique est requis</mat-error>
          <mat-error *ngIf="registerForm.controls.shopName.hasError('maxlength')">150 caractères maximum</mat-error>
        </mat-form-field>

        <mat-form-field appearance="outline">
          <mat-label>Numéro CNIB / IFU</mat-label>
          <input matInput formControlName="taxId" placeholder="B12345678" required>
          <mat-error *ngIf="registerForm.controls.taxId.hasError('required')">Ce numéro est requis</mat-error>
          <mat-error *ngIf="registerForm.controls.taxId.hasError('maxlength')">50 caractères maximum</mat-error>
        </mat-form-field>
      </section>

      <div aria-live="polite">
        <div class="form-alert" role="alert" *ngIf="errorMessage()">
          <div class="form-alert-title">
            <mat-icon aria-hidden="true">error_outline</mat-icon>
            <span>{{ errorMessage() }}</span>
          </div>
          <ul *ngIf="errorDetails().length">
            <li *ngFor="let detail of errorDetails()">{{ detail }}</li>
          </ul>
        </div>
      </div>

      <button type="submit" class="btn btn-accent btn-lg btn-block" [disabled]="isLoading()" [attr.aria-busy]="isLoading()">
        <mat-spinner *ngIf="isLoading()" diameter="20" aria-hidden="true"></mat-spinner>
        {{ isLoading() ? 'Création du compte…' : (isVendorSelected() ? 'Créer mon compte vendeur' : 'Créer mon compte') }}
      </button>
    </form>

    <p class="auth-switch">
      Vous avez déjà un compte&nbsp;? <a routerLink="/auth/login" class="text-link">Se connecter</a>
    </p>
  `,
  styles: [`
    :host { display: block; }
    .auth-head { margin-bottom: var(--space-6); }
    .auth-head .eyebrow { display: flex; }
    .auth-head h1 { font-size: var(--text-3xl); margin: var(--space-1) 0 var(--space-2); }
    .auth-head p { margin: 0; color: var(--text-secondary); }

    .auth-form { display: flex; flex-direction: column; gap: var(--space-1); }
    mat-form-field { width: 100%; }
    .grid-2 { display: grid; gap: 0 var(--space-3); }
    .phone-prefix { color: var(--text-secondary); font-weight: 600; }
    .hint-error { color: var(--danger); }

    /* Cartes radio client / vendeur */
    .roles {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: var(--space-3);
      margin: 0 0 var(--space-5);
      padding: 0;
      border: 0;
      min-width: 0;
    }
    .roles legend {
      grid-column: 1 / -1;
      margin-bottom: var(--space-2);
      padding: 0;
      font-weight: 600;
      font-size: var(--text-sm);
      color: var(--text);
    }
    .role {
      position: relative;
      display: flex;
      flex-direction: column;
      gap: var(--space-2);
      min-height: 100%;
      padding: var(--space-4);
      border: 1.5px solid var(--border);
      border-radius: var(--radius-lg);
      background: var(--surface);
      cursor: pointer;
      transition: border-color var(--dur) var(--ease), background-color var(--dur) var(--ease), box-shadow var(--dur) var(--ease);
    }
    .role:hover { border-color: var(--primary-border); }
    .role input {
      position: absolute;
      opacity: 0;
      width: 1px;
      height: 1px;
      pointer-events: none;
    }
    .role:has(input:focus-visible) { box-shadow: var(--focus-ring); border-color: var(--primary); }
    .role:has(input:checked) { border-color: var(--primary); background: var(--primary-tint); }
    .role-icon {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 40px;
      height: 40px;
      border-radius: var(--radius-md);
      background: var(--surface-muted);
      color: var(--text-secondary);
      transition: background-color var(--dur) var(--ease), color var(--dur) var(--ease);
    }
    .role:has(input:checked) .role-icon { background: var(--primary); color: var(--on-primary); }
    .role-text { display: flex; flex-direction: column; }
    .role-text strong { color: var(--text); }
    .role-text small { font-size: var(--text-xs); color: var(--text-muted); line-height: 1.4; }
    .role-check {
      position: absolute;
      top: var(--space-3);
      right: var(--space-3);
      color: var(--primary);
      opacity: 0;
      transform: scale(0.6);
      transition: opacity var(--dur) var(--ease), transform var(--dur) var(--ease-spring);
    }
    .role:has(input:checked) .role-check { opacity: 1; transform: none; }

    .vendor-block {
      margin: var(--space-2) 0 var(--space-4);
      padding: var(--space-4) var(--space-4) var(--space-1);
      border: 1px solid var(--accent-soft);
      border-left: 4px solid var(--accent);
      border-radius: var(--radius-md);
      background: var(--accent-tint);
    }
    .vendor-block h2 {
      display: flex;
      align-items: center;
      gap: var(--space-2);
      font-size: var(--text-lg);
      margin-bottom: var(--space-1);
    }
    .vendor-block h2 .mat-icon { color: var(--accent); }
    .vendor-block p { font-size: var(--text-sm); color: var(--text-secondary); margin-bottom: var(--space-4); }

    .form-alert {
      margin-bottom: var(--space-3);
      padding: var(--space-3) var(--space-4);
      border-radius: var(--radius-md);
      background: var(--danger-soft);
      color: var(--danger);
      font-size: var(--text-sm);
    }
    .form-alert-title { display: flex; align-items: flex-start; gap: var(--space-2); }
    .form-alert .mat-icon { font-size: 20px; width: 20px; height: 20px; flex-shrink: 0; }
    .form-alert ul { margin: var(--space-2) 0 0 var(--space-6); padding: 0; }

    .btn mat-spinner { --mat-progress-spinner-active-indicator-color: var(--on-accent); }

    .text-link {
      display: inline-flex;
      align-items: center;
      min-height: var(--tap-target);
      font-weight: 600;
    }
    .text-link:hover { text-decoration: underline; text-underline-offset: 3px; }
    .auth-switch {
      margin: var(--space-6) 0 0;
      padding-top: var(--space-4);
      border-top: 1px solid var(--border);
      text-align: center;
      color: var(--text-secondary);
      font-size: var(--text-sm);
    }

    @media (min-width: 640px) {
      .grid-2 { grid-template-columns: repeat(2, minmax(0, 1fr)); }
    }
  `]
})
export class RegisterComponent {
  private readonly fb = inject(FormBuilder);
  private readonly authService = inject(AuthService);
  private readonly route = inject(ActivatedRoute);
  private readonly destroyRef = inject(DestroyRef);

  hidePassword = true;
  readonly isLoading = signal(false);
  readonly isVendorSelected = signal(false);
  readonly errorMessage = signal<string | null>(null);
  readonly errorDetails = signal<string[]>([]);

  readonly registerForm = this.fb.nonNullable.group({
    role: ['customer' as Role, Validators.required],
    firstName: ['', Validators.required],
    lastName: ['', Validators.required],
    phone: ['', [Validators.required, Validators.pattern(PHONE_PATTERN)]],
    email: ['', [Validators.required, Validators.email]],
    password: ['', [Validators.required, Validators.minLength(8)]],
    confirmPassword: ['', Validators.required],
    shopName: [''],
    taxId: ['']
  }, { validators: passwordMatchValidator });

  constructor() {
    const roleControl = this.registerForm.controls.role;
    roleControl.valueChanges
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(role => this.applyRole(role));

    if (this.route.snapshot.queryParamMap.get('role') === 'vendor') {
      roleControl.setValue('vendor');
    }
  }

  /** Erreur « mots de passe différents » affichée une fois la confirmation saisie. */
  mismatchVisible(): boolean {
    const confirm = this.registerForm.controls.confirmPassword;
    return this.registerForm.hasError('mismatch') && confirm.touched && !!confirm.value;
  }

  onSubmit(): void {
    // Formulaire invalide : on révèle les erreurs liées aux champs au lieu de désactiver le bouton.
    if (this.registerForm.invalid) {
      this.registerForm.markAllAsTouched();
      return;
    }
    if (this.isLoading()) return;
    this.isLoading.set(true);
    this.errorMessage.set(null);
    this.errorDetails.set([]);

    const { role, firstName, lastName, phone, email, password, shopName, taxId } = this.registerForm.getRawValue();
    const request: RegisterRequest = {
      role,
      firstName: firstName.trim(),
      lastName: lastName.trim(),
      email: email.trim(),
      password,
      phone: normalizePhone(phone)
    };
    if (role === 'vendor') {
      request.shopName = shopName.trim();
      request.taxId = taxId.trim();
    }

    this.authService.register(request)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => this.isLoading.set(false),
        error: (err: unknown) => {
          this.isLoading.set(false);
          this.errorMessage.set(
            apiErrorCode(err) === 'email_taken'
              ? 'Un compte existe déjà avec cet e-mail.'
              : apiErrorMessage(err)
          );
          this.errorDetails.set(validationDetails(err));
        }
      });
  }

  private applyRole(role: Role): void {
    const vendor = role === 'vendor';
    this.isVendorSelected.set(vendor);
    const { shopName, taxId } = this.registerForm.controls;
    if (vendor) {
      shopName.setValidators([Validators.required, Validators.maxLength(150)]);
      taxId.setValidators([Validators.required, Validators.maxLength(50)]);
    } else {
      shopName.clearValidators();
      taxId.clearValidators();
    }
    shopName.updateValueAndValidity();
    taxId.updateValueAndValidity();
  }
}

type Role = 'customer' | 'vendor';

/** Même règle que le backend (`PHONE_PATTERN`). */
const PHONE_PATTERN = /^\+?[0-9 ]{8,20}$/;

const FIELD_LABELS: Record<string, string> = {
  email: 'E-mail',
  password: 'Mot de passe',
  firstName: 'Prénom',
  lastName: 'Nom',
  phone: 'Téléphone',
  shopName: 'Nom de la boutique',
  taxId: 'Numéro CNIB / IFU'
};

function passwordMatchValidator(group: AbstractControl): ValidationErrors | null {
  return group.get('password')?.value === group.get('confirmPassword')?.value ? null : { mismatch: true };
}

/** Saisie locale « 70 00 00 00 » -> « +226 70 00 00 00 » (déjà préfixé : inchangé). */
function normalizePhone(raw: string): string {
  const value = raw.trim().replace(/\s+/g, ' ');
  if (value.startsWith('+')) return value;
  let digits = value.replace(/ /g, '');
  if (digits.startsWith('00226')) digits = digits.slice(5);
  else if (digits.startsWith('226') && digits.length === 11) digits = digits.slice(3);
  const local = digits.length === 8 ? digits.replace(/(\d{2})(?=\d)/g, '$1 ') : digits;
  return `+226 ${local}`;
}

/** Détails d'une erreur 422 : `details: [{ field, message }]`. */
function validationDetails(err: unknown): string[] {
  if (!(err instanceof HttpErrorResponse) || err.status !== 422) return [];
  const details = (err.error as { details?: unknown } | null)?.details;
  if (!Array.isArray(details)) return [];
  return details
    .filter((d): d is { field?: string; message?: string } => typeof d === 'object' && d !== null)
    .map(d => {
      const field = (d.field ?? '').split('.').pop() ?? '';
      const label = FIELD_LABELS[field] ?? field;
      const message = d.message ?? '';
      return label ? `${label} : ${message}` : message;
    })
    .filter(Boolean);
}
