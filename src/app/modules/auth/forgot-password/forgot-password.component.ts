import { Component, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { CommonModule } from '@angular/common';
import { FormBuilder, Validators, ReactiveFormsModule } from '@angular/forms';
import { finalize } from 'rxjs';
import { RouterLink } from '@angular/router';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatIconModule } from '@angular/material/icon';
import { AuthService } from '@core/services/auth.service';

@Component({
    selector: 'app-forgot-password',
    standalone: true,
    imports: [
        CommonModule,
        ReactiveFormsModule,
        RouterLink,
        MatFormFieldModule,
        MatInputModule,
        MatIconModule
    ],
    template: `
    <header class="auth-head">
      <span class="head-icon" aria-hidden="true"><mat-icon>lock_reset</mat-icon></span>
      <span class="eyebrow">Espace membre</span>
      <h1>Mot de passe oublié&nbsp;?</h1>
      <p>Indiquez l'adresse e-mail de votre compte : nous vous enverrons un lien pour le réinitialiser.</p>
    </header>

    <div aria-live="polite">
      <form *ngIf="!submitted(); else done" [formGroup]="forgotForm" (ngSubmit)="onSubmit()" class="auth-form" novalidate>
        <mat-form-field appearance="outline">
          <mat-label>Adresse e-mail</mat-label>
          <mat-icon matPrefix aria-hidden="true">mail_outline</mat-icon>
          <input matInput formControlName="email" type="email" autocomplete="email" inputmode="email" required>
          <mat-error *ngIf="forgotForm.controls.email.hasError('required')">L'e-mail est requis</mat-error>
          <mat-error *ngIf="forgotForm.controls.email.hasError('email')">Adresse e-mail invalide</mat-error>
        </mat-form-field>

        <button type="submit" class="btn btn-accent btn-lg btn-block" [disabled]="isLoading()" [attr.aria-busy]="isLoading()">
          {{ isLoading() ? 'Envoi…' : 'Recevoir le lien de réinitialisation' }}
        </button>
      </form>

      <ng-template #done>
        <div class="success" role="status">
          <mat-icon aria-hidden="true">mark_email_read</mat-icon>
          <div>
            <p class="success-title">Demande enregistrée</p>
            <p>Si un compte existe pour cette adresse, vous recevrez un e-mail avec les instructions de réinitialisation.</p>
          </div>
        </div>
        <button type="button" class="btn btn-outline btn-block" (click)="reset()">Renvoyer un e-mail</button>
      </ng-template>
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

    .success {
      display: flex;
      align-items: flex-start;
      gap: var(--space-3);
      margin-bottom: var(--space-4);
      padding: var(--space-4);
      border-radius: var(--radius-md);
      background: var(--success-soft);
      color: var(--text);
      font-size: var(--text-sm);
    }
    .success .mat-icon { color: var(--success); flex-shrink: 0; }
    .success p { margin: 0; }
    .success-title { font-weight: 700; color: var(--success); }
    .success .success-title { margin-bottom: var(--space-1); }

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
export class ForgotPasswordComponent {
    private readonly fb = inject(FormBuilder);
    private readonly authService = inject(AuthService);
    private readonly destroyRef = inject(DestroyRef);

    readonly isLoading = signal(false);
    readonly submitted = signal(false);

    readonly forgotForm = this.fb.nonNullable.group({
        email: ['', [Validators.required, Validators.email]]
    });

    onSubmit(): void {
        if (this.forgotForm.invalid) {
            this.forgotForm.markAllAsTouched();
            return;
        }
        if (this.isLoading()) return;
        this.isLoading.set(true);
        this.authService.forgotPassword(this.forgotForm.getRawValue().email.trim())
            .pipe(
                finalize(() => this.isLoading.set(false)),
                takeUntilDestroyed(this.destroyRef)
            )
            .subscribe(() => this.submitted.set(true));
    }

    reset(): void {
        this.submitted.set(false);
    }
}
