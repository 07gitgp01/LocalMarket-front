import { Component, DestroyRef, effect, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { CommonModule } from '@angular/common';
import { FormBuilder, Validators, ReactiveFormsModule, AbstractControl, ValidationErrors } from '@angular/forms';
import { finalize } from 'rxjs';
import { MatButtonModule } from '@angular/material/button';
import { MatInputModule } from '@angular/material/input';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatDialog, MatDialogModule, MatDialogRef } from '@angular/material/dialog';

import { AuthService } from '@core/services/auth.service';
import { NotificationService } from '@core/services/notification.service';
import { apiErrorCode, apiErrorMessage } from '@core/interceptors/http.interceptor';
import { AuthResponse, User } from '@shared/models/user.model';
import { ConfirmDialogComponent, ConfirmDialogData } from '@shared/components/confirm-dialog/confirm-dialog.component';

/** Même règle que le backend (`PHONE_PATTERN`). */
const PHONE_PATTERN = /^\+?[0-9 ]{8,20}$/;

function passwordsMatchValidator(control: AbstractControl): ValidationErrors | null {
  const pwd = control.get('newPassword');
  const confirm = control.get('confirmPassword');
  if (pwd && confirm && confirm.value && pwd.value !== confirm.value) {
    confirm.setErrors({ ...(confirm.errors ?? {}), passwordMismatch: true });
    return { passwordMismatch: true };
  }
  if (confirm?.hasError('passwordMismatch')) {
    const { passwordMismatch, ...rest } = confirm.errors ?? {};
    confirm.setErrors(Object.keys(rest).length ? rest : null);
  }
  return null;
}

@Component({
  selector: 'app-change-password-dialog',
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule, MatButtonModule, MatInputModule, MatFormFieldModule, MatIconModule, MatDialogModule, MatProgressSpinnerModule],
  template: `
    <h2 mat-dialog-title>Changer le mot de passe</h2>
    <mat-dialog-content>
      <form [formGroup]="form" class="pwd-form" (ngSubmit)="submit()">
        <mat-form-field appearance="outline" class="pwd-field">
          <mat-label>Mot de passe actuel</mat-label>
          <input matInput [type]="showCurrent ? 'text' : 'password'" formControlName="currentPassword" autocomplete="current-password">
          <button mat-icon-button matSuffix type="button" (click)="showCurrent = !showCurrent"
                  [attr.aria-label]="showCurrent ? 'Masquer le mot de passe' : 'Afficher le mot de passe'">
            <mat-icon>{{ showCurrent ? 'visibility_off' : 'visibility' }}</mat-icon>
          </button>
          <mat-error *ngIf="form.controls.currentPassword.hasError('required')">Requis</mat-error>
          <mat-error *ngIf="form.controls.currentPassword.hasError('incorrect')">Mot de passe actuel incorrect</mat-error>
        </mat-form-field>
        <mat-form-field appearance="outline" class="pwd-field">
          <mat-label>Nouveau mot de passe</mat-label>
          <input matInput [type]="showNew ? 'text' : 'password'" formControlName="newPassword" autocomplete="new-password">
          <button mat-icon-button matSuffix type="button" (click)="showNew = !showNew"
                  [attr.aria-label]="showNew ? 'Masquer le mot de passe' : 'Afficher le mot de passe'">
            <mat-icon>{{ showNew ? 'visibility_off' : 'visibility' }}</mat-icon>
          </button>
          <mat-hint>Minimum 8 caractères</mat-hint>
          <mat-error *ngIf="form.controls.newPassword.hasError('minlength')">Minimum 8 caractères</mat-error>
        </mat-form-field>
        <mat-form-field appearance="outline" class="pwd-field">
          <mat-label>Confirmer le nouveau mot de passe</mat-label>
          <input matInput [type]="showConfirm ? 'text' : 'password'" formControlName="confirmPassword" autocomplete="new-password">
          <button mat-icon-button matSuffix type="button" (click)="showConfirm = !showConfirm"
                  [attr.aria-label]="showConfirm ? 'Masquer le mot de passe' : 'Afficher le mot de passe'">
            <mat-icon>{{ showConfirm ? 'visibility_off' : 'visibility' }}</mat-icon>
          </button>
          <mat-error *ngIf="form.controls.confirmPassword.hasError('passwordMismatch')">Les mots de passe ne correspondent pas</mat-error>
        </mat-form-field>
        <p class="pwd-error" role="alert" *ngIf="errorMessage()">{{ errorMessage() }}</p>
      </form>
    </mat-dialog-content>
    <mat-dialog-actions align="end">
      <button mat-button mat-dialog-close [disabled]="isLoading()">Annuler</button>
      <button mat-flat-button color="primary" [disabled]="form.invalid || isLoading()" (click)="submit()">
        <span *ngIf="!isLoading()">Enregistrer</span>
        <mat-spinner *ngIf="isLoading()" diameter="20" class="pwd-spin"></mat-spinner>
      </button>
    </mat-dialog-actions>
  `,
  styles: [`
    .pwd-form { display: flex; flex-direction: column; gap: var(--space-2); padding-top: var(--space-2); }
    .pwd-field { width: 100%; }
    .pwd-spin { margin: auto; }
    .pwd-error { color: var(--danger); font-size: var(--text-sm); margin: 0; }
  `]
})
export class ChangePasswordDialogComponent {
  private readonly dialogRef = inject<MatDialogRef<ChangePasswordDialogComponent, boolean>>(MatDialogRef);
  // La session courante est renouvelée par AuthService (nouveaux jetons) ; les autres sont fermées.
  private readonly fb = inject(FormBuilder);
  private readonly authService = inject(AuthService);
  private readonly destroyRef = inject(DestroyRef);

  readonly isLoading = signal(false);
  readonly errorMessage = signal<string | null>(null);
  showCurrent = false;
  showNew = false;
  showConfirm = false;

  readonly form = this.fb.nonNullable.group({
    currentPassword: ['', Validators.required],
    newPassword: ['', [Validators.required, Validators.minLength(8)]],
    confirmPassword: ['', Validators.required]
  }, { validators: passwordsMatchValidator });

  submit(): void {
    if (this.form.invalid || this.isLoading()) return;
    const { currentPassword, newPassword } = this.form.getRawValue();
    this.isLoading.set(true);
    this.errorMessage.set(null);
    this.authService.changePassword(currentPassword, newPassword)
      .pipe(
        finalize(() => this.isLoading.set(false)),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe({
        next: (_session: AuthResponse) => this.dialogRef.close(true),
        error: (err: unknown) => {
          if (apiErrorCode(err) === 'invalid_credentials') {
            this.form.controls.currentPassword.setErrors({ incorrect: true });
            this.form.controls.currentPassword.markAsTouched();
          } else {
            this.errorMessage.set(apiErrorMessage(err));
          }
        }
      });
  }
}

@Component({
    selector: 'app-profile-details',
    standalone: true,
    imports: [
        CommonModule,
        ReactiveFormsModule,
        MatInputModule,
        MatFormFieldModule,
        MatIconModule,
        MatProgressSpinnerModule,
        MatDialogModule
    ],
    template: `
    <header class="page-header">
      <div>
        <span class="eyebrow">Espace client</span>
        <h1>Mon profil</h1>
        <p class="page-subtitle">Vos informations personnelles et la sécurité du compte.</p>
      </div>
    </header>

    <section class="card pd-card" aria-labelledby="pd-info">
      <div class="pd-head">
        <h2 id="pd-info" class="pd-h2">Informations personnelles</h2>
        @if (!isEditing()) {
          <button type="button" class="btn btn-outline btn-sm" (click)="toggleEdit()">
            <mat-icon aria-hidden="true">edit</mat-icon> Modifier
          </button>
        }
      </div>

      <form [formGroup]="profileForm" (ngSubmit)="onSubmit()">
        <div class="pd-grid">
          <mat-form-field appearance="outline">
            <mat-label>Prénom</mat-label>
            <input matInput formControlName="firstName" autocomplete="given-name">
            @if (profileForm.controls.firstName.hasError('required')) { <mat-error>Requis</mat-error> }
          </mat-form-field>

          <mat-form-field appearance="outline">
            <mat-label>Nom</mat-label>
            <input matInput formControlName="lastName" autocomplete="family-name">
            @if (profileForm.controls.lastName.hasError('required')) { <mat-error>Requis</mat-error> }
          </mat-form-field>

          <mat-form-field appearance="outline">
            <mat-label>Email</mat-label>
            <input matInput formControlName="email" readonly>
            <mat-icon matSuffix aria-hidden="true">lock</mat-icon>
            <mat-hint>Contactez le support pour changer d'email</mat-hint>
          </mat-form-field>

          <mat-form-field appearance="outline">
            <mat-label>Téléphone</mat-label>
            <input matInput formControlName="phone" type="tel" inputmode="tel" placeholder="+226 70 00 00 00" autocomplete="tel">
            @if (profileForm.controls.phone.hasError('required')) { <mat-error>Requis</mat-error> }
            @if (profileForm.controls.phone.hasError('pattern')) { <mat-error>Format attendu : +226 70 00 00 00</mat-error> }
          </mat-form-field>
        </div>

        @if (isEditing()) {
          <div class="pd-actions animate-in">
            <button type="button" class="btn btn-ghost" (click)="cancelEdit()" [disabled]="isLoading()">Annuler</button>
            <button type="submit" class="btn btn-accent" [disabled]="profileForm.invalid || isLoading()" [attr.aria-busy]="isLoading()">
              @if (isLoading()) { <mat-spinner diameter="18" class="pd-spin" aria-hidden="true"></mat-spinner> Enregistrement… }
              @else { Enregistrer }
            </button>
          </div>
        }
      </form>

      @if (user(); as u) {
        <p class="pd-meta">
          <span>Membre depuis le {{ u.createdAt | date:'dd/MM/yyyy' }}</span>
          @if (u.updatedAt) { <span>Mis à jour le {{ u.updatedAt | date:'dd/MM/yyyy à HH:mm' }}</span> }
        </p>
      }
    </section>

    <section class="card pd-card" aria-labelledby="pd-sec">
      <h2 id="pd-sec" class="pd-h2">Sécurité</h2>
      <div class="pd-row">
        <span class="pd-ic" aria-hidden="true"><mat-icon>lock</mat-icon></span>
        <div class="pd-row-txt">
          <strong>Mot de passe</strong>
          @if (user()?.lastLogin; as lastLogin) {
            <span>Dernière connexion le {{ lastLogin | date:'dd/MM/yyyy à HH:mm' }}</span>
          } @else {
            <span>Utilisez au moins 8 caractères</span>
          }
        </div>
        <button type="button" class="btn btn-outline btn-sm pd-btn" (click)="openChangePasswordDialog()">Changer</button>
      </div>
      <div class="pd-row pd-row-sep">
        <span class="pd-ic pd-ic-danger" aria-hidden="true"><mat-icon>devices</mat-icon></span>
        <div class="pd-row-txt">
          <strong>Sessions actives</strong>
          <span>Fermez votre compte sur tous les téléphones et ordinateurs, y compris celui-ci.</span>
        </div>
        <button type="button" class="btn btn-outline btn-sm pd-btn pd-btn-danger" (click)="confirmLogoutEverywhere()"
                [disabled]="isLoggingOutAll()" [attr.aria-busy]="isLoggingOutAll()">
          <mat-icon aria-hidden="true">logout</mat-icon>
          {{ isLoggingOutAll() ? 'Déconnexion…' : 'Se déconnecter de tous les appareils' }}
        </button>
      </div>
      <p class="pd-error" role="alert" aria-live="assertive">{{ securityError() }}</p>
    </section>
  `,
    styles: [`
    .pd-card { margin-bottom: var(--space-5); }
    .pd-head { padding-bottom: var(--space-3); border-bottom: 1px solid var(--border); display: flex; align-items: center; justify-content: space-between; gap: var(--space-3); margin-bottom: var(--space-4); }
    .pd-h2 { font-size: var(--text-xl); margin: 0 0 var(--space-4); }
    .pd-head .pd-h2 { margin: 0; }
    .pd-grid { display: grid; gap: 0 var(--space-4); }
    .pd-grid mat-form-field { width: 100%; }
    @media (max-width: 639px) { .pd-grid { row-gap: var(--space-3); } }
    .pd-actions { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: var(--space-2); margin-top: var(--space-2); }
    .pd-spin { --mat-progress-spinner-active-indicator-color: var(--on-primary); }
    .pd-meta { display: flex; flex-wrap: wrap; gap: var(--space-1) var(--space-5); margin: var(--space-4) 0 0; padding-top: var(--space-4); border-top: 1px solid var(--border); font-size: var(--text-sm); color: var(--text-muted); }
    .pd-row { display: flex; align-items: center; gap: var(--space-3); flex-wrap: wrap; }
    .pd-ic { display: grid; place-items: center; width: 40px; height: 40px; border-radius: var(--radius-md); background: var(--primary-tint); color: var(--primary); flex-shrink: 0; }
    .pd-row-txt { flex: 1; min-width: 160px; display: flex; flex-direction: column; }
    .pd-row-txt span { font-size: var(--text-sm); color: var(--text-muted); }
    .pd-row-sep { margin-top: var(--space-4); padding-top: var(--space-4); border-top: 1px solid var(--border); }
    .pd-ic-danger { background: var(--danger-soft); color: var(--danger); }
    .pd-btn { min-height: var(--tap-target); white-space: normal; text-align: left; }
    .pd-btn-danger { color: var(--danger); }
    .pd-btn-danger:hover:not(:disabled) { border-color: var(--danger); color: var(--danger); }
    .pd-error { margin: var(--space-3) 0 0; color: var(--danger); font-size: var(--text-sm); }
    .pd-error:empty { display: none; }
    @media (min-width: 640px) { .pd-grid { grid-template-columns: 1fr 1fr; } }
  `]
})
export class ProfileDetailsComponent {
    private readonly authService = inject(AuthService);
    private readonly notification = inject(NotificationService);
    private readonly fb = inject(FormBuilder);
    private readonly dialog = inject(MatDialog);
    private readonly destroyRef = inject(DestroyRef);

    readonly user = this.authService.currentUser;
    readonly isEditing = signal(false);
    readonly isLoading = signal(false);
    readonly isLoggingOutAll = signal(false);
    readonly securityError = signal('');

    readonly profileForm = this.fb.nonNullable.group({
        firstName: ['', [Validators.required, Validators.maxLength(100)]],
        lastName: ['', [Validators.required, Validators.maxLength(100)]],
        email: [{ value: '', disabled: true }],
        phone: ['', [Validators.required, Validators.pattern(PHONE_PATTERN)]]
    });

    constructor() {
        this.profileForm.disable();
        // Synchronise le formulaire avec le profil (hors édition en cours).
        effect(() => {
            const user = this.user();
            if (user && !this.isEditing()) this.fillForm(user);
        });
    }

    toggleEdit(): void {
        this.isEditing.set(true);
        this.profileForm.enable();
        this.profileForm.controls.email.disable();
    }

    cancelEdit(): void {
        this.isEditing.set(false);
        this.profileForm.disable();
        const user = this.user();
        if (user) this.fillForm(user);
    }

    onSubmit(): void {
        if (this.profileForm.invalid || this.isLoading()) return;
        const { firstName, lastName, phone } = this.profileForm.getRawValue();
        this.isLoading.set(true);
        this.authService.updateProfile({ firstName: firstName.trim(), lastName: lastName.trim(), phone: phone.trim() })
            .pipe(
                finalize(() => this.isLoading.set(false)),
                takeUntilDestroyed(this.destroyRef)
            )
            .subscribe(() => {
                this.isEditing.set(false);
                this.profileForm.disable();
                this.notification.success('Profil mis à jour avec succès');
            });
    }

    openChangePasswordDialog(): void {
        this.dialog.open<ChangePasswordDialogComponent, void, boolean>(ChangePasswordDialogComponent, { width: '420px', maxWidth: 'calc(100vw - 2rem)' })
            .afterClosed()
            .subscribe(changed => {
                if (changed) this.notification.success('Mot de passe modifié. Vos autres appareils ont été déconnectés.');
            });
    }

    confirmLogoutEverywhere(): void {
        const data: ConfirmDialogData = {
            title: 'Se déconnecter partout ?',
            message: 'Toutes vos sessions seront fermées, sur cet appareil comme sur les autres. Vous devrez vous reconnecter.',
            confirmText: 'Tout déconnecter',
            confirmColor: 'warn',
            icon: 'devices'
        };
        this.dialog.open<ConfirmDialogComponent, ConfirmDialogData, boolean>(ConfirmDialogComponent, { data, width: '440px', maxWidth: 'calc(100vw - 2rem)' })
            .afterClosed()
            .pipe(takeUntilDestroyed(this.destroyRef))
            .subscribe(confirmed => {
                if (confirmed) this.logoutEverywhere();
            });
    }

    private logoutEverywhere(): void {
        if (this.isLoggingOutAll()) return;
        this.isLoggingOutAll.set(true);
        this.securityError.set('');
        this.authService.logoutEverywhere()
            .pipe(
                finalize(() => this.isLoggingOutAll.set(false)),
                takeUntilDestroyed(this.destroyRef)
            )
            .subscribe({ error: (err: unknown) => this.securityError.set(apiErrorMessage(err)) });
    }

    private fillForm(user: User): void {
        this.profileForm.patchValue({
            firstName: user.firstName,
            lastName: user.lastName,
            email: user.email,
            phone: user.phone
        });
    }
}
