import { Component, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { AbstractControl, FormBuilder, ReactiveFormsModule, ValidationErrors, Validators } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { finalize } from 'rxjs';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatIconModule } from '@angular/material/icon';
import { MatButtonModule } from '@angular/material/button';
import { AuthService } from '@core/services/auth.service';
import { apiErrorCode, apiErrorMessage } from '@core/interceptors/http.interceptor';

/** Le backend exige un jeton d'au moins 20 caractères (`ResetPasswordIn`). */
const MIN_TOKEN_LENGTH = 20;
const INVALID_TOKEN_CODES = new Set(['token_invalid', 'token_expired']);

function passwordsMatch(group: AbstractControl): ValidationErrors | null {
    const password = group.get('newPassword')?.value as string | undefined;
    const confirm = group.get('confirmPassword')?.value as string | undefined;
    return password && confirm && password !== confirm ? { passwordMismatch: true } : null;
}

type ResetState = 'form' | 'done' | 'invalid';

@Component({
    selector: 'app-reset-password',
    standalone: true,
    imports: [ReactiveFormsModule, RouterLink, MatFormFieldModule, MatInputModule, MatIconModule, MatButtonModule],
    template: `
    <header class="auth-head">
      <span class="head-icon" aria-hidden="true"><mat-icon>password</mat-icon></span>
      <span class="eyebrow">Espace membre</span>
      <h1>Nouveau mot de passe</h1>
      <p>Choisissez un mot de passe d'au moins 8 caractères que vous n'utilisez pas ailleurs.</p>
    </header>

    <div aria-live="polite">
      @switch (state()) {
        @case ('form') {
          <form [formGroup]="form" (ngSubmit)="onSubmit()" class="auth-form" novalidate>
            <mat-form-field appearance="outline">
              <mat-label>Nouveau mot de passe</mat-label>
              <mat-icon matPrefix aria-hidden="true">lock_outline</mat-icon>
              <input matInput formControlName="newPassword" [type]="showPassword() ? 'text' : 'password'"
                     autocomplete="new-password" required minlength="8">
              <button mat-icon-button matSuffix type="button" (click)="showPassword.set(!showPassword())"
                      [attr.aria-label]="showPassword() ? 'Masquer les mots de passe' : 'Afficher les mots de passe'"
                      [attr.aria-pressed]="showPassword()">
                <mat-icon>{{ showPassword() ? 'visibility_off' : 'visibility' }}</mat-icon>
              </button>
              <mat-hint>Minimum 8 caractères</mat-hint>
              @if (form.controls.newPassword.hasError('required')) { <mat-error>Le mot de passe est requis</mat-error> }
              @if (form.controls.newPassword.hasError('minlength')) { <mat-error>Minimum 8 caractères</mat-error> }
            </mat-form-field>

            <mat-form-field appearance="outline">
              <mat-label>Confirmer le mot de passe</mat-label>
              <mat-icon matPrefix aria-hidden="true">lock_outline</mat-icon>
              <input matInput formControlName="confirmPassword" [type]="showPassword() ? 'text' : 'password'"
                     autocomplete="new-password" required>
              @if (form.controls.confirmPassword.hasError('required')) { <mat-error>Confirmez le mot de passe</mat-error> }
            </mat-form-field>
            @if (form.hasError('passwordMismatch') && form.controls.confirmPassword.touched) {
              <p class="form-error" role="alert">Les mots de passe ne correspondent pas</p>
            }
            @if (errorMessage()) {
              <p class="form-error" role="alert">{{ errorMessage() }}</p>
            }

            <button type="submit" class="btn btn-accent btn-lg btn-block" [disabled]="isLoading()" [attr.aria-busy]="isLoading()">
              {{ isLoading() ? 'Enregistrement…' : 'Enregistrer le mot de passe' }}
            </button>
          </form>
        }
        @case ('done') {
          <div class="notice notice-success" role="status">
            <mat-icon aria-hidden="true">check_circle</mat-icon>
            <div>
              <p class="notice-title">Mot de passe réinitialisé</p>
              <p>Vous pouvez vous connecter avec votre nouveau mot de passe. Vos autres sessions ont été fermées.</p>
            </div>
          </div>
          <a routerLink="/auth/login" class="btn btn-primary btn-lg btn-block">Se connecter</a>
        }
        @case ('invalid') {
          <div class="notice notice-danger" role="alert">
            <mat-icon aria-hidden="true">link_off</mat-icon>
            <div>
              <p class="notice-title">Lien invalide ou expiré</p>
              <p>Ce lien de réinitialisation n'est plus valable (il expire après 30 minutes et ne sert qu'une fois). Demandez-en un nouveau.</p>
            </div>
          </div>
          <a routerLink="/auth/forgot-password" class="btn btn-primary btn-lg btn-block">Recevoir un nouveau lien</a>
        }
      }
    </div>

    <p class="auth-switch">
      <a routerLink="/auth/login" class="text-link"><mat-icon aria-hidden="true">arrow_back</mat-icon> Retour à la connexion</a>
    </p>
  `,
    styles: [`
    :host { display: block; }
    .auth-head { margin-bottom: var(--space-6); }
    .head-icon {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 52px;
      height: 52px;
      margin-bottom: var(--space-4);
      border-radius: var(--radius-full);
      background: var(--primary-tint);
      color: var(--primary);
    }
    .auth-head .eyebrow { display: flex; }
    .auth-head h1 { font-size: var(--text-3xl); margin: var(--space-1) 0 var(--space-2); }
    .auth-head p { margin: 0; color: var(--text-secondary); }

    .auth-form { display: flex; flex-direction: column; gap: var(--space-2); }
    mat-form-field { width: 100%; }
    mat-form-field .mat-icon[matPrefix] { margin: 0 var(--space-1) 0 var(--space-3); color: var(--text-muted); }
    .form-error { margin: 0 0 var(--space-2); color: var(--danger); font-size: var(--text-sm); }

    .notice {
      display: flex;
      align-items: flex-start;
      gap: var(--space-3);
      margin-bottom: var(--space-4);
      padding: var(--space-4);
      border-radius: var(--radius-md);
      color: var(--text);
      font-size: var(--text-sm);
    }
    .notice .mat-icon { flex-shrink: 0; }
    .notice p { margin: 0; }
    .notice .notice-title { margin-bottom: var(--space-1); font-weight: 700; }
    .notice-success { background: var(--success-soft); }
    .notice-success .mat-icon, .notice-success .notice-title { color: var(--success); }
    .notice-danger { background: var(--danger-soft); }
    .notice-danger .mat-icon, .notice-danger .notice-title { color: var(--danger); }

    .auth-switch {
      margin: var(--space-6) 0 0;
      padding-top: var(--space-4);
      border-top: 1px solid var(--border);
      text-align: center;
    }
    .text-link {
      display: inline-flex;
      align-items: center;
      gap: var(--space-1);
      min-height: var(--tap-target);
      font-weight: 600;
      font-size: var(--text-sm);
    }
    .text-link .mat-icon { font-size: 18px; width: 18px; height: 18px; }
    .text-link:hover { text-decoration: underline; text-underline-offset: 3px; }
  `]
})
export class ResetPasswordComponent {
    private readonly fb = inject(FormBuilder);
    private readonly authService = inject(AuthService);
    private readonly destroyRef = inject(DestroyRef);
    private readonly token = inject(ActivatedRoute).snapshot.queryParamMap.get('token') ?? '';

    readonly isLoading = signal(false);
    readonly showPassword = signal(false);
    readonly errorMessage = signal<string | null>(null);
    readonly state = signal<ResetState>(this.token.length >= MIN_TOKEN_LENGTH ? 'form' : 'invalid');

    readonly form = this.fb.nonNullable.group(
        {
            newPassword: ['', [Validators.required, Validators.minLength(8), Validators.maxLength(128)]],
            confirmPassword: ['', Validators.required]
        },
        { validators: passwordsMatch }
    );

    onSubmit(): void {
        if (this.form.invalid) {
            this.form.markAllAsTouched();
            return;
        }
        if (this.isLoading()) return;
        this.isLoading.set(true);
        this.errorMessage.set(null);
        this.authService.resetPassword(this.token, this.form.getRawValue().newPassword)
            .pipe(
                finalize(() => this.isLoading.set(false)),
                takeUntilDestroyed(this.destroyRef)
            )
            .subscribe({
                next: () => this.state.set('done'),
                error: (err: unknown) => {
                    const code = apiErrorCode(err);
                    if (code && INVALID_TOKEN_CODES.has(code)) {
                        this.state.set('invalid');
                    } else {
                        this.errorMessage.set(apiErrorMessage(err));
                    }
                }
            });
    }
}
