import { Component, DestroyRef, effect, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { CommonModule } from '@angular/common';
import { FormBuilder, Validators, ReactiveFormsModule, AbstractControl, ValidationErrors } from '@angular/forms';
import { finalize } from 'rxjs';
import { MatButtonModule } from '@angular/material/button';
import { MatInputModule } from '@angular/material/input';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatCardModule } from '@angular/material/card';
import { MatIconModule } from '@angular/material/icon';
import { MatTooltipModule } from '@angular/material/tooltip';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatDialog, MatDialogModule, MatDialogRef } from '@angular/material/dialog';

import { AuthService } from '@core/services/auth.service';
import { NotificationService } from '@core/services/notification.service';
import { apiErrorCode, apiErrorMessage } from '@core/interceptors/http.interceptor';
import { User } from '@shared/models/user.model';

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
        <mat-form-field appearance="outline" style="width:100%">
          <mat-label>Mot de passe actuel</mat-label>
          <input matInput [type]="showCurrent ? 'text' : 'password'" formControlName="currentPassword" autocomplete="current-password">
          <button mat-icon-button matSuffix type="button" (click)="showCurrent = !showCurrent"
                  [attr.aria-label]="showCurrent ? 'Masquer le mot de passe' : 'Afficher le mot de passe'">
            <mat-icon>{{ showCurrent ? 'visibility_off' : 'visibility' }}</mat-icon>
          </button>
          <mat-error *ngIf="form.controls.currentPassword.hasError('required')">Requis</mat-error>
          <mat-error *ngIf="form.controls.currentPassword.hasError('incorrect')">Mot de passe actuel incorrect</mat-error>
        </mat-form-field>
        <mat-form-field appearance="outline" style="width:100%">
          <mat-label>Nouveau mot de passe</mat-label>
          <input matInput [type]="showNew ? 'text' : 'password'" formControlName="newPassword" autocomplete="new-password">
          <button mat-icon-button matSuffix type="button" (click)="showNew = !showNew"
                  [attr.aria-label]="showNew ? 'Masquer le mot de passe' : 'Afficher le mot de passe'">
            <mat-icon>{{ showNew ? 'visibility_off' : 'visibility' }}</mat-icon>
          </button>
          <mat-hint>Minimum 8 caractères</mat-hint>
          <mat-error *ngIf="form.controls.newPassword.hasError('minlength')">Minimum 8 caractères</mat-error>
        </mat-form-field>
        <mat-form-field appearance="outline" style="width:100%">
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
        <mat-spinner *ngIf="isLoading()" diameter="20" style="margin:auto"></mat-spinner>
      </button>
    </mat-dialog-actions>
  `,
  styles: [`
    .pwd-form { display: flex; flex-direction: column; gap: 0.5rem; padding-top: 0.5rem; min-width: 320px; }
    .pwd-error { color: var(--danger); font-size: 0.875rem; margin: 0; }
  `]
})
export class ChangePasswordDialogComponent {
  private readonly dialogRef = inject<MatDialogRef<ChangePasswordDialogComponent, boolean>>(MatDialogRef);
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
        next: () => this.dialogRef.close(true),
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
        MatButtonModule,
        MatInputModule,
        MatFormFieldModule,
        MatCardModule,
        MatIconModule,
        MatTooltipModule,
        MatProgressSpinnerModule,
        MatDialogModule
    ],
    template: `
    <mat-card class="p-6">
      <div class="flex justify-between items-center mb-6">
        <h2 class="text-xl font-bold text-gray-800">Informations Personnelles</h2>
        <button mat-icon-button color="primary" *ngIf="!isEditing()" (click)="toggleEdit()" aria-label="Modifier mes informations">
          <mat-icon>edit</mat-icon>
        </button>
      </div>

      <form [formGroup]="profileForm" (ngSubmit)="onSubmit()">
        <div class="grid grid-cols-1 md:grid-cols-2 gap-4">

          <mat-form-field appearance="outline">
            <mat-label>Prénom</mat-label>
            <input matInput formControlName="firstName" autocomplete="given-name">
            <mat-error *ngIf="profileForm.controls.firstName.hasError('required')">Requis</mat-error>
          </mat-form-field>

          <mat-form-field appearance="outline">
            <mat-label>Nom</mat-label>
            <input matInput formControlName="lastName" autocomplete="family-name">
            <mat-error *ngIf="profileForm.controls.lastName.hasError('required')">Requis</mat-error>
          </mat-form-field>

          <mat-form-field appearance="outline">
            <mat-label>Email</mat-label>
            <input matInput formControlName="email" readonly class="bg-gray-50 text-gray-500">
            <mat-icon matSuffix class="text-gray-400" matTooltip="L'email ne peut pas être modifié">lock</mat-icon>
            <mat-hint>Contactez le support pour changer d'email</mat-hint>
          </mat-form-field>

          <mat-form-field appearance="outline">
            <mat-label>Téléphone</mat-label>
            <input matInput formControlName="phone" type="tel" placeholder="+226 70 00 00 00" autocomplete="tel">
            <mat-error *ngIf="profileForm.controls.phone.hasError('required')">Requis</mat-error>
            <mat-error *ngIf="profileForm.controls.phone.hasError('pattern')">Format attendu : +226 70 00 00 00</mat-error>
          </mat-form-field>

        </div>

        <div class="mt-6 flex justify-end gap-3" *ngIf="isEditing()">
          <button type="button" mat-button (click)="cancelEdit()" [disabled]="isLoading()">Annuler</button>
          <button type="submit" mat-flat-button color="primary" [disabled]="profileForm.invalid || isLoading()">
            <span *ngIf="!isLoading()">Enregistrer les modifications</span>
            <mat-spinner *ngIf="isLoading()" diameter="20" class="mx-auto"></mat-spinner>
          </button>
        </div>
      </form>

      <div class="mt-6 text-sm text-gray-500 flex flex-wrap gap-x-6 gap-y-1" *ngIf="user() as u">
        <span>Membre depuis le {{ u.createdAt | date:'dd/MM/yyyy' }}</span>
        <span *ngIf="u.updatedAt">Dernière mise à jour du compte : {{ u.updatedAt | date:'dd/MM/yyyy à HH:mm' }}</span>
      </div>
    </mat-card>

    <mat-card class="p-6 mt-6">
      <h2 class="text-xl font-bold text-gray-800 mb-4">Sécurité</h2>
      <div class="flex items-center justify-between gap-4">
         <div>
           <div class="font-semibold">Mot de passe</div>
           <div class="text-sm text-gray-500" *ngIf="user()?.lastLogin as lastLogin; else noLogin">
             Dernière connexion le {{ lastLogin | date:'dd/MM/yyyy à HH:mm' }}
           </div>
           <ng-template #noLogin>
             <div class="text-sm text-gray-500">Utilisez au moins 8 caractères</div>
           </ng-template>
         </div>
         <button mat-stroked-button (click)="openChangePasswordDialog()">Changer le mot de passe</button>
      </div>
    </mat-card>
  `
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
        this.dialog.open<ChangePasswordDialogComponent, void, boolean>(ChangePasswordDialogComponent, { width: '420px' })
            .afterClosed()
            .subscribe(changed => {
                if (changed) this.notification.success('Mot de passe modifié avec succès');
            });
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
