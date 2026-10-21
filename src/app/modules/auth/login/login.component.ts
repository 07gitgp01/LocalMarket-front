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
    <div class="login-form">
      <div class="form-header">
        <h2>Bienvenue de retour !</h2>
        <p>Connectez-vous pour accéder à votre compte</p>
      </div>
      
      <form [formGroup]="loginForm" (ngSubmit)="onSubmit()">
        
        <!-- Email -->
        <div class="form-group">
          <label>Email</label>
          <input 
            type="email" 
            formControlName="email" 
            placeholder="Entrez votre email"
            class="form-input"
          >
          <div class="error-message" *ngIf="loginForm.get('email')?.touched && loginForm.get('email')?.hasError('required')">
            L'email est requis
          </div>
          <div class="error-message" *ngIf="loginForm.get('email')?.touched && loginForm.get('email')?.hasError('email')">
            Email invalide
          </div>
        </div>

        <!-- Password -->
        <div class="form-group">
          <label>Mot de passe</label>
          <div class="password-input">
            <input 
              [type]="hidePassword ? 'password' : 'text'" 
              formControlName="password" 
              placeholder="Entrez votre mot de passe"
              class="form-input"
            >
            <button type="button" class="password-toggle" (click)="hidePassword = !hidePassword"
              [attr.aria-label]="hidePassword ? 'Afficher le mot de passe' : 'Masquer le mot de passe'">
              <mat-icon>{{hidePassword ? 'visibility_off' : 'visibility'}}</mat-icon>
            </button>
          </div>
          <div class="error-message" *ngIf="loginForm.get('password')?.touched && loginForm.get('password')?.hasError('required')">
            Le mot de passe est requis
          </div>
        </div>

        <div class="form-options">
          <a routerLink="/auth/forgot-password" class="forgot-link">
            Mot de passe oublié ?
          </a>
        </div>

        <div class="api-error" role="alert" *ngIf="errorMessage()">
          <mat-icon>error_outline</mat-icon>
          <span>{{ errorMessage() }}</span>
        </div>

        <button type="submit" class="submit-btn" [disabled]="loginForm.invalid || isLoading()">
          <span *ngIf="!isLoading()">Connexion - Continuer l'exploration</span>
          <mat-spinner *ngIf="isLoading()" diameter="20" color="accent"></mat-spinner>
        </button>

        <!-- Quick Login Demo -->
        <div class="quick-login" *ngIf="showDemoLogin">
          <p class="quick-title">Connexion rapide (Démo)</p>
          <div class="quick-buttons">
            <button type="button" (click)="quickLogin('admin')" class="quick-btn" [disabled]="isLoading()">Admin</button>
            <button type="button" (click)="quickLogin('vendor')" class="quick-btn" [disabled]="isLoading()">Vendeur</button>
            <button type="button" (click)="quickLogin('customer')" class="quick-btn" [disabled]="isLoading()">Client</button>
          </div>
        </div>

      </form>

      <div class="register-link">
        <p>Nouveau sur LocalMarket ? <a routerLink="/auth/register">Créer un compte</a></p>
      </div>
    </div>
  `,
  styles: [`
    .login-form {
      width: 100%;
    }

    .form-header {
      margin-bottom: 2rem;
    }

    .form-header h2 {
      font-size: 1.75rem;
      font-weight: 800;
      color: #1f2937;
      margin: 0 0 0.5rem 0;
    }

    .form-header p {
      color: #6b7280;
      margin: 0;
      font-size: 0.95rem;
    }

    form {
      display: flex;
      flex-direction: column;
      gap: 1.25rem;
    }

    .form-group {
      display: flex;
      flex-direction: column;
      gap: 0.5rem;
    }

    label {
      font-weight: 600;
      color: #374151;
      font-size: 0.9rem;
    }

    .form-input {
      width: 100%;
      padding: 0.875rem 1rem;
      border: 2px solid #e5e7eb;
      border-radius: 8px;
      font-size: 0.95rem;
      transition: all 0.3s ease;
      background: #f9fafb;
    }

    .form-input:focus {
      outline: none;
      border-color: #10b981;
      background: white;
      box-shadow: 0 0 0 3px rgba(16, 185, 129, 0.1);
    }

    .form-input::placeholder {
      color: #9ca3af;
    }

    .password-input {
      position: relative;
    }

    .password-toggle {
      position: absolute;
      right: 0.75rem;
      top: 50%;
      transform: translateY(-50%);
      background: none;
      border: none;
      cursor: pointer;
      color: #6b7280;
      padding: 0.25rem;
      display: flex;
      align-items: center;
      justify-content: center;
    }

    .password-toggle mat-icon {
      font-size: 20px;
      width: 20px;
      height: 20px;
    }

    .error-message {
      color: #ef4444;
      font-size: 0.85rem;
      margin-top: -0.25rem;
    }

    .api-error {
      display: flex;
      align-items: center;
      gap: 0.5rem;
      padding: 0.75rem 1rem;
      border-radius: 8px;
      background: var(--danger-soft);
      color: var(--danger);
      font-size: 0.9rem;
    }

    .api-error mat-icon {
      font-size: 20px;
      width: 20px;
      height: 20px;
    }

    .form-options {
      display: flex;
      justify-content: flex-end;
      align-items: center;
      margin-top: -0.5rem;
    }

    .forgot-link {
      color: #10b981;
      text-decoration: none;
      font-size: 0.9rem;
      font-weight: 500;
      transition: color 0.3s ease;
    }

    .forgot-link:hover {
      color: #059669;
      text-decoration: underline;
    }

    .submit-btn {
      width: 100%;
      padding: 1rem;
      background: #1f2937;
      color: white;
      border: none;
      border-radius: 8px;
      font-size: 1rem;
      font-weight: 600;
      cursor: pointer;
      transition: all 0.3s ease;
      display: flex;
      align-items: center;
      justify-content: center;
      margin-top: 0.5rem;
    }

    .submit-btn:hover:not(:disabled) {
      background: #111827;
      transform: translateY(-2px);
      box-shadow: 0 4px 12px rgba(0, 0, 0, 0.15);
    }

    .submit-btn:disabled {
      opacity: 0.6;
      cursor: not-allowed;
    }

    .quick-login {
      background: #f0fdf4;
      border: 1px solid #10b981;
      border-radius: 8px;
      padding: 1rem;
      margin-top: 0.5rem;
    }

    .quick-title {
      font-size: 0.85rem;
      color: #059669;
      font-weight: 600;
      text-align: center;
      margin: 0 0 0.75rem 0;
    }

    .quick-buttons {
      display: grid;
      grid-template-columns: repeat(3, 1fr);
      gap: 0.5rem;
    }

    .quick-btn {
      padding: 0.5rem;
      background: white;
      border: 1px solid #10b981;
      border-radius: 6px;
      color: #059669;
      font-size: 0.85rem;
      font-weight: 500;
      cursor: pointer;
      transition: all 0.3s ease;
    }

    .quick-btn:hover {
      background: #10b981;
      color: white;
    }

    .register-link {
      text-align: center;
      margin-top: 1.5rem;
      padding-top: 1.5rem;
      border-top: 1px solid #e5e7eb;
    }

    .register-link p {
      color: #6b7280;
      margin: 0;
      font-size: 0.95rem;
    }

    .register-link a {
      color: #10b981;
      text-decoration: none;
      font-weight: 600;
    }

    .register-link a:hover {
      text-decoration: underline;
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
    if (this.loginForm.invalid || this.isLoading()) return;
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
