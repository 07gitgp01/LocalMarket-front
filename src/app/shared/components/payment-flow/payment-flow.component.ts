import { Component, DestroyRef, OnInit, computed, inject, input, output, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { DecimalPipe } from '@angular/common';
import { FormControl, ReactiveFormsModule, Validators } from '@angular/forms';
import { Observable } from 'rxjs';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';

import { PaymentService } from '@core/services/payment.service';
import { apiErrorMessage } from '@core/interceptors/http.interceptor';
import { PAYMENT_METHOD_LABELS, Payment, PaymentMethod, PaymentMethodInfo } from '@shared/models/order.model';

export const PHONE_PATTERN = /^\+?[0-9 ]{8,20}$/;

type FlowState = 'idle' | 'processing' | 'awaiting' | 'failed' | 'succeeded';

/**
 * Flux de paiement d'une commande existante : initiation (numéro mobile money),
 * puis confirmation (OTP ou validation sur le téléphone), avec relance en cas d'échec.
 * Réutilisé par le tunnel de commande et le détail de commande.
 */
@Component({
    selector: 'app-payment-flow',
    standalone: true,
    imports: [
        DecimalPipe, ReactiveFormsModule, MatButtonModule, MatFormFieldModule,
        MatIconModule, MatInputModule, MatProgressSpinnerModule
    ],
    template: `
<div class="pf" aria-live="polite">
  <div class="pf-hdr">
    <mat-icon>smartphone</mat-icon>
    <div>
      <div class="pf-title">Paiement {{ methodLabel() }}</div>
      @if (amount() !== null) {
        <div class="pf-sub">Montant : <strong>{{ amount() | number:'1.0-0' }} FCFA</strong></div>
      }
    </div>
  </div>

  @switch (state()) {
    @case ('idle') {
      @if (needsPhone()) {
        <mat-form-field appearance="outline" class="pf-field">
          <mat-label>Numéro {{ methodLabel() }}</mat-label>
          <input matInput type="tel" autocomplete="tel" [formControl]="phone" placeholder="+226 70 00 00 00">
          @if (phone.invalid && phone.touched) {
            <mat-error>Numéro invalide (8 à 20 chiffres)</mat-error>
          }
        </mat-form-field>
      }
      <button mat-flat-button color="primary" type="button" class="pf-btn" (click)="start()">
        <mat-icon>lock</mat-icon> Lancer le paiement
      </button>
    }
    @case ('processing') {
      <div class="pf-wait">
        <mat-spinner diameter="28"></mat-spinner>
        <span>Traitement du paiement…</span>
      </div>
    }
    @case ('awaiting') {
      @if (payment()?.instructions) {
        <p class="pf-instr">{{ payment()?.instructions }}</p>
      }
      @if (payment()?.redirectUrl) {
        <a mat-stroked-button class="pf-btn" [href]="payment()?.redirectUrl" rel="noopener">
          <mat-icon>open_in_new</mat-icon> Continuer chez l'opérateur
        </a>
      }
      @if (payment()?.requiresOtp) {
        <mat-form-field appearance="outline" class="pf-field">
          <mat-label>Code de confirmation (OTP)</mat-label>
          <input matInput inputmode="numeric" autocomplete="one-time-code" maxlength="6" [formControl]="otp"
                 (keydown.enter)="confirm()">
          @if (otp.invalid && otp.touched) {
            <mat-error>Le code comporte 6 chiffres</mat-error>
          }
        </mat-form-field>
        <button mat-flat-button color="primary" type="button" class="pf-btn" (click)="confirm()">
          <mat-icon>check</mat-icon> Valider le code
        </button>
      } @else {
        <button mat-flat-button color="primary" type="button" class="pf-btn" (click)="confirm()">
          <mat-icon>check</mat-icon> J'ai validé sur mon téléphone
        </button>
      }
      @if (error()) {
        <p class="pf-err" role="alert">{{ error() }}</p>
      }
    }
    @case ('failed') {
      <p class="pf-err" role="alert">
        <mat-icon>error_outline</mat-icon>
        {{ error() || 'Le paiement a échoué.' }}
      </p>
      @if (needsPhone()) {
        <mat-form-field appearance="outline" class="pf-field">
          <mat-label>Numéro {{ methodLabel() }}</mat-label>
          <input matInput type="tel" autocomplete="tel" [formControl]="phone">
        </mat-form-field>
      }
      <button mat-flat-button color="primary" type="button" class="pf-btn" (click)="start()">
        <mat-icon>refresh</mat-icon> Réessayer
      </button>
    }
    @case ('succeeded') {
      <p class="pf-ok"><mat-icon>check_circle</mat-icon> Paiement confirmé</p>
    }
  }
</div>
    `,
    styles: [`
.pf { display: flex; flex-direction: column; gap: 14px; padding: 20px; border: 1px solid var(--border); border-radius: 12px; background: var(--surface); }
.pf-hdr { display: flex; align-items: center; gap: 12px; }
.pf-hdr mat-icon { color: var(--primary); }
.pf-title { font-weight: 700; color: var(--text); }
.pf-sub { font-size: 0.85rem; color: var(--text-muted); }
.pf-field { width: 100%; }
.pf-btn { align-self: flex-start; }
.pf-wait { display: flex; align-items: center; gap: 12px; color: var(--text-secondary); }
.pf-instr { margin: 0; padding: 12px 14px; border-radius: 8px; background: var(--info-soft); color: var(--info); font-size: 0.9rem; }
.pf-err { display: flex; align-items: center; gap: 8px; margin: 0; padding: 10px 14px; border-radius: 8px; background: var(--danger-soft); color: var(--danger); font-size: 0.875rem; }
.pf-ok { display: flex; align-items: center; gap: 8px; margin: 0; color: var(--success); font-weight: 600; }
    `]
})
export class PaymentFlowComponent implements OnInit {
    private readonly paymentService = inject(PaymentService);
    private readonly destroyRef = inject(DestroyRef);

    readonly orderId = input.required<number>();
    readonly method = input.required<PaymentMethod>();
    readonly methodInfo = input<PaymentMethodInfo | null>(null);
    readonly amount = input<number | null>(null);
    readonly initialPhone = input<string | null>(null);
    /** Lance immédiatement le paiement si le numéro initial est valide. */
    readonly autoStart = input(false);

    readonly succeeded = output<Payment>();

    readonly state = signal<FlowState>('idle');
    readonly payment = signal<Payment | null>(null);
    readonly error = signal<string | null>(null);

    readonly methodLabel = computed(() => this.methodInfo()?.label ?? PAYMENT_METHOD_LABELS[this.method()]);
    readonly needsPhone = computed(() => this.methodInfo()?.requiresPhone ?? this.method() !== PaymentMethod.CARD);

    readonly phone = new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.pattern(PHONE_PATTERN)] });
    readonly otp = new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.pattern(/^[0-9]{6}$/)] });

    ngOnInit(): void {
        this.phone.setValue(this.initialPhone() ?? '');
        if (this.autoStart() && (!this.needsPhone() || this.phone.valid)) this.start();
    }

    start(): void {
        if (this.needsPhone() && this.phone.invalid) {
            this.phone.markAsTouched();
            return;
        }
        const phone = this.needsPhone() ? this.phone.value.trim() : null;
        this.run(this.paymentService.initiate(this.orderId(), phone));
    }

    confirm(): void {
        const payment = this.payment();
        if (!payment) return;
        if (payment.status === 'pending') {
            // Opérateur asynchrone : on relit simplement l'état du paiement.
            this.run(this.paymentService.getPayment(payment.id));
            return;
        }
        if (payment.requiresOtp && this.otp.invalid) {
            this.otp.markAsTouched();
            return;
        }
        this.run(this.paymentService.confirm(payment.id, payment.requiresOtp ? this.otp.value : null));
    }

    private run(request: Observable<Payment>): void {
        this.state.set('processing');
        this.error.set(null);
        request.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
            next: payment => this.apply(payment),
            error: err => {
                this.error.set(apiErrorMessage(err));
                // Une erreur à la confirmation (OTP erroné…) laisse le paiement en attente.
                this.state.set(this.payment()?.status === 'awaiting_confirmation' ? 'awaiting' : 'failed');
            }
        });
    }

    private apply(payment: Payment): void {
        this.payment.set(payment);
        this.otp.reset('');
        switch (payment.status) {
            case 'succeeded':
                this.state.set('succeeded');
                this.succeeded.emit(payment);
                break;
            case 'awaiting_confirmation':
            case 'pending':
                this.state.set('awaiting');
                break;
            default:
                this.error.set(payment.failureReason ?? 'Le paiement a échoué.');
                this.state.set('failed');
        }
    }
}
