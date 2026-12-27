import { Component, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { CommonModule } from '@angular/common';
import { FormBuilder, Validators, ReactiveFormsModule } from '@angular/forms';
import { RouterLink, ActivatedRoute } from '@angular/router';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';

import { AuthService } from '@core/services/auth.service';
import { apiErrorCode, apiErrorMessage } from '@core/interceptors/http.interceptor';
import { environment } from '@environments/environment';

const DEMO_PASSWORD = 'Password123!';
const DEMO_ACCOUNTS: Record<'admin' | 'vendor' | 'customer', string> = {
  admin: 'admin@localmarket.bf',
  vendor: 'user5@localmarket.bf',
  customer: 'user2@localmarket.bf'
};

@Component({
  selector: 'app-login',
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
      <span class="eyebrow">Espace membre</span>
      <h1>Bon retour parmi nous</h1>
      <p>Connectez-vous pour suivre vos commandes et retrouver vos favoris.</p>
    </header>

    <form [formGroup]="loginForm" (ngSubmit)="onSubmit()" class="auth-form" novalidate>
      <mat-form-field appearance="outline">
        <mat-label>Adresse e-mail</mat-label>
        <mat-icon matPrefix aria-hidden="true">mail_outline</mat-icon>
        <input matInput type="email" formControlName="email" autocomplete="email" inputmode="email" required>
        <mat-error *ngIf="loginForm.controls.email.hasError('required')">L'e-mail est requis</mat-error>
        <mat-error *ngIf="loginForm.controls.email.hasError('email')">Adresse e-mail invalide</mat-error>
      </mat-form-field>

      <mat-form-field appearance="outline">
        <mat-label>Mot de passe</mat-label>
        <mat-icon matPrefix aria-hidden="true">lock_outline</mat-icon>
        <input matInput [type]="hidePassword ? 'password' : 'text'" formControlName="password"
               autocomplete="current-password" required>
        <button mat-icon-button matSuffix type="button" (click)="hidePassword = !hidePassword"
                [attr.aria-label]="hidePassword ? 'Afficher le mot de passe' : 'Masquer le mot de passe'"
                [attr.aria-pressed]="!hidePassword">
          <mat-icon aria-hidden="true">{{ hidePassword ? 'visibility' : 'visibility_off' }}</mat-icon>
        </button>
        <mat-error *ngIf="loginForm.controls.password.hasError('required')">Le mot de passe est requis</mat-error>
      </mat-form-field>

      <div class="form-row-end">
        <a routerLink="/auth/forgot-password" class="text-link">Mot de passe oublié&nbsp;?</a>
      </div>

      <div aria-live="polite">
        <div class="form-alert" role="alert" *ngIf="errorMessage()">
          <mat-icon aria-hidden="true">error_outline</mat-icon>
          <span>{{ errorMessage() }}</span>
        </div>
      </div>

      <button type="submit" class="btn btn-accent btn-lg btn-block" [disabled]="isLoading()"
              [attr.aria-busy]="isLoading()">
        <mat-spinner *ngIf="isLoading()" diameter="20" aria-hidden="true"></mat-spinner>
        {{ isLoading() ? 'Connexion…' : 'Se connecter' }}
      </button>

      <div class="demo" *ngIf="showDemoLogin">
        <p class="demo-title">Connexion rapide (démo)</p>
        <div class="demo-buttons">
          <button type="button" class="btn btn-outline btn-sm" (click)="quickLogin('customer')" [disabled]="isLoading()">Client</button>
          <button type="button" class="btn btn-outline btn-sm" (click)="quickLogin('vendor')" [disabled]="isLoading()">Vendeur</button>
          <button type="button" class="btn btn-outline btn-sm" (click)="quickLogin('admin')" [disabled]="isLoading()">Admin</button>
        </div>
      </div>
    </form>

    <p class="auth-switch">
      Nouveau sur LocalMarket&nbsp;? <a routerLink="/auth/register" class="text-link">Créer un compte</a>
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
    mat-form-field .mat-icon[matPrefix] { margin: 0 var(--space-1) 0 var(--space-3); color: var(--text-muted); }

    .form-row-end { display: flex; justify-content: flex-end; margin: calc(-1 * var(--space-2)) 0 var(--space-3); }
    .text-link {
      display: inline-flex;
      align-items: center;
      min-height: var(--tap-target);
      font-weight: 600;
      font-size: var(--text-sm);
    }
    .text-link:hover { text-decoration: underline; text-underline-offset: 3px; }

    .form-alert {
      display: flex;
      align-items: flex-start;
      gap: var(--space-2);
      margin-bottom: var(--space-3);
      padding: var(--space-3) var(--space-4);
      border-radius: var(--radius-md);
      background: var(--danger-soft);
      color: var(--danger);
      font-size: var(--text-sm);
    }
    .form-alert .mat-icon { font-size: 20px; width: 20px; height: 20px; flex-shrink: 0; }

    .btn mat-spinner { --mat-progress-spinner-active-indicator-color: var(--on-accent); }

    .demo {
      margin-top: var(--space-5);
      padding: var(--space-4);
      border: 1px dashed var(--border-strong);
      border-radius: var(--radius-md);
      background: var(--surface-muted);
    }
    .demo-title {
      margin: 0 0 var(--space-3);
      text-align: center;
      font-size: var(--text-xs);
      font-weight: 600;
      text-transform: uppercase;
      letter-spacing: 0.06em;
      color: var(--text-muted);
    }
    .demo-buttons { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: var(--space-2); }
    .demo-buttons .btn { min-height: var(--tap-target); }

    .auth-switch {
      margin: var(--space-6) 0 0;
      padding-top: var(--space-5);
      border-top: 1px solid var(--border);
      text-align: center;
      color: var(--text-secondary);
      font-size: var(--text-sm);
    }
  `]
})
export class LoginComponent {
  private readonly fb = inject(FormBuilder);
  private readonly authService = inject(AuthService);
  private readonly route = inject(ActivatedRoute);
  private readonly destroyRef = inject(DestroyRef);

  readonly showDemoLogin = !environment.production;
  readonly isLoading = signal(false);
  readonly errorMessage = signal<string | null>(null);
  hidePassword = true;

  readonly loginForm = this.fb.nonNullable.group({
    email: ['', [Validators.required, Validators.email]],
    password: ['', [Validators.required]]
  });

  onSubmit(): void {
    // Formulaire invalide : on révèle les erreurs liées aux champs au lieu de désactiver le bouton.
    if (this.loginForm.invalid) {
      this.loginForm.markAllAsTouched();
      return;
    }
    if (this.isLoading()) return;
    this.isLoading.set(true);
    this.errorMessage.set(null);
    const returnUrl: string | undefined = this.route.snapshot.queryParamMap.get('returnUrl') ?? undefined;

    this.authService.login(this.loginForm.getRawValue(), returnUrl)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => this.isLoading.set(false),
        error: (err: unknown) => {
          this.isLoading.set(false);
          const code = apiErrorCode(err);
          if (code === 'invalid_credentials') {
            this.errorMessage.set('E-mail ou mot de passe incorrect');
          } else if (code === 'account_disabled') {
            this.errorMessage.set('Ce compte est désactivé. Contactez le support.');
          } else {
            this.errorMessage.set(apiErrorMessage(err));
          }
        }
      });
  }

  quickLogin(role: keyof typeof DEMO_ACCOUNTS): void {
    this.loginForm.setValue({ email: DEMO_ACCOUNTS[role], password: DEMO_PASSWORD });
    this.onSubmit();
  }
}
