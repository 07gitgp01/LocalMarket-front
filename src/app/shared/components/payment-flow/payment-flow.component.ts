import { Component, DestroyRef, OnInit, computed, inject, input, output, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { DecimalPipe } from '@angular/common';
import { FormControl, ReactiveFormsModule, Validators } from '@angular/forms';
import { EMPTY, Observable, Subscription, catchError, filter, switchMap, take, timer } from 'rxjs';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';

import { PaymentService } from '@core/services/payment.service';
import { NetworkService } from '@core/services/network.service';
import { apiErrorMessage } from '@core/interceptors/http.interceptor';
import { PAYMENT_METHOD_LABELS, Payment, PaymentMethod, PaymentMethodInfo } from '@shared/models/order.model';

export const PHONE_PATTERN = /^\+?[0-9 ]{8,20}$/;

/** Sondage du statut après redirection vers l'opérateur (Wave) : toutes les 4 s, 3 min au plus. */
const POLL_INTERVAL_MS = 4_000;
const POLL_MAX_ATTEMPTS = Math.ceil((3 * 60_000) / POLL_INTERVAL_MS);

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
        DecimalPipe, ReactiveFormsModule, MatFormFieldModule,
        MatIconModule, MatInputModule, MatProgressSpinnerModule
    ],
    template: `
<section class="pf" [attr.data-state]="state()" aria-labelledby="pf-title">
  <header class="pf-hdr">
    <span class="op" [attr.data-op]="method()" aria-hidden="true">
      @switch (method()) {
        @case ('orange_money') { OM }
        @case ('moov_money') { Moov }
        @case ('wave') { Wave }
        @case ('cash_on_delivery') { <mat-icon>payments</mat-icon> }
        @default { <mat-icon>credit_card</mat-icon> }
      }
    </span>
    <div class="pf-hdr-txt">
      <h3 id="pf-title" class="pf-title">Paiement {{ methodLabel() }}</h3>
      <p class="pf-sub"><mat-icon aria-hidden="true">lock</mat-icon> Transaction sécurisée</p>
    </div>
    @if (amount() !== null) {
      <p class="pf-amount"><span class="sr-only">Montant : </span>
        <span class="price">{{ amount() | number:'1.0-0' }}<span class="currency">FCFA</span></span></p>
    }
  </header>

  <div class="pf-body" aria-live="polite">
    @switch (state()) {
      @case ('idle') {
        @if (error()) {
          <p class="pf-err" role="alert"><mat-icon aria-hidden="true">error_outline</mat-icon> {{ error() }}</p>
        }
        @if (needsPhone()) {
          <mat-form-field appearance="outline" class="pf-field">
            <mat-label>Numéro {{ methodLabel() }}</mat-label>
            <input matInput type="tel" inputmode="tel" autocomplete="tel" [formControl]="phone" placeholder="+226 70 00 00 00">
            <mat-hint>Vous recevrez une demande de paiement sur ce numéro</mat-hint>
            @if (phone.invalid && phone.touched) {
              <mat-error>Numéro invalide (8 à 20 chiffres)</mat-error>
            }
          </mat-form-field>
        }
        <button type="button" class="btn btn-primary btn-lg btn-block" (click)="start()">
          <mat-icon aria-hidden="true">lock</mat-icon> Lancer le paiement
        </button>
      }
      @case ('processing') {
        <div class="pf-state">
          <mat-spinner diameter="40" aria-hidden="true"></mat-spinner>
          <p class="pf-state-title">Traitement du paiement…</p>
          <p class="pf-state-txt">Ne fermez pas cette page.</p>
        </div>
      }
      @case ('awaiting') {
        @if (payment()?.redirectUrl; as redirectUrl) {
          <!-- Opérateur à redirection (Wave) : paiement dans l'application, statut vérifié automatiquement. -->
          <div class="pf-instr">
            <p class="pf-instr-title"><mat-icon aria-hidden="true">open_in_new</mat-icon> Finalisez le paiement dans {{ methodLabel() }}</p>
            <p class="pf-instr-txt">{{ payment()?.instructions || 'Ouvrez ' + methodLabel() + ' pour valider le paiement, puis revenez sur cette page.' }}</p>
          </div>
          <!-- Même onglet : sur mobile, Wave s'ouvre puis renvoie sur /orders?payment=success|error. -->
          <a class="btn btn-primary btn-lg btn-block" [href]="redirectUrl" rel="noopener noreferrer">
            <mat-icon aria-hidden="true">open_in_new</mat-icon> Payer avec {{ methodLabel() }}
          </a>
          <p class="pf-poll" role="status">
            @if (polling()) {
              <mat-spinner diameter="16" aria-hidden="true"></mat-spinner>
              Nous vérifions automatiquement votre paiement…
            } @else {
              <mat-icon aria-hidden="true">info_outline</mat-icon>
              Vérification automatique terminée. Si vous avez payé, confirmez ci-dessous.
            }
          </p>
          <button type="button" class="btn btn-outline btn-lg btn-block" (click)="confirm()">
            <mat-icon aria-hidden="true">check</mat-icon> J'ai payé
          </button>
          @if (error()) {
            <p class="pf-err" role="alert"><mat-icon aria-hidden="true">error_outline</mat-icon> {{ error() }}</p>
          }
        } @else {
        <div class="pf-instr">
          <p class="pf-instr-title"><mat-icon aria-hidden="true">phone_iphone</mat-icon> Validez sur votre téléphone</p>
          @if (payment()?.instructions) {
            <p class="pf-instr-txt">{{ payment()?.instructions }}</p>
          }
          @if (ussdCode(); as code) {
            <div class="pf-ussd">
              <code>{{ code }}</code>
              <a class="btn btn-secondary btn-sm" [href]="'tel:' + encodeUssd(code)">
                <mat-icon aria-hidden="true">dialpad</mat-icon> Composer
              </a>
            </div>
          }
        </div>
        @if (payment()?.requiresOtp) {
          <mat-form-field appearance="outline" class="pf-field pf-otp">
            <mat-label>Code de confirmation (6 chiffres)</mat-label>
            <input matInput inputmode="numeric" autocomplete="one-time-code" maxlength="6"
                   [formControl]="otp" (keydown.enter)="confirm()">
            @if (otp.invalid && otp.touched) {
              <mat-error>Le code comporte 6 chiffres</mat-error>
            }
          </mat-form-field>
          <button type="button" class="btn btn-primary btn-lg btn-block" (click)="confirm()">
            <mat-icon aria-hidden="true">check</mat-icon> Valider le code
          </button>
        } @else {
          <button type="button" class="btn btn-primary btn-lg btn-block" (click)="confirm()">
            <mat-icon aria-hidden="true">check</mat-icon> J'ai validé sur mon téléphone
          </button>
        }
        @if (error()) {
          <p class="pf-err" role="alert"><mat-icon aria-hidden="true">error_outline</mat-icon> {{ error() }}</p>
        }
        }
      }
      @case ('failed') {
        <div class="pf-state is-failed">
          <span class="pf-badge pop" aria-hidden="true"><mat-icon>close</mat-icon></span>
          <p class="pf-state-title">Le paiement n'a pas abouti</p>
          <p class="pf-state-txt" role="alert">{{ error() || 'Le paiement a échoué.' }}</p>
        </div>
        @if (needsPhone()) {
          <mat-form-field appearance="outline" class="pf-field">
            <mat-label>Numéro {{ methodLabel() }}</mat-label>
            <input matInput type="tel" inputmode="tel" autocomplete="tel" [formControl]="phone">
          </mat-form-field>
        }
        <button type="button" class="btn btn-primary btn-lg btn-block" (click)="start()">
          <mat-icon aria-hidden="true">refresh</mat-icon> Réessayer
        </button>
      }
      @case ('succeeded') {
        <div class="pf-state is-ok">
          <span class="pf-badge pop" aria-hidden="true"><mat-icon>check</mat-icon></span>
          <p class="pf-state-title">Paiement confirmé</p>
          <p class="pf-state-txt">Merci ! Votre commande est réglée.</p>
        </div>
      }
    }
  </div>
</section>
    `,
    styles: [`
.pf { border: 1px solid var(--border); border-radius: var(--radius-lg); background: var(--surface); overflow: hidden; }
.pf[data-state='succeeded'] { border-color: var(--primary-border); }
.pf[data-state='failed'] { border-color: var(--danger-soft); }
.pf-hdr { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-3); padding: var(--space-4); background: var(--surface-muted); border-bottom: 1px solid var(--border); }
.pf-hdr-txt { flex: 1; min-width: 0; }
.pf-title { font-size: var(--text-base); margin: 0; }
.pf-sub { display: flex; align-items: center; gap: var(--space-1); margin: 0; font-size: var(--text-xs); color: var(--text-secondary); }
.pf-sub mat-icon { font-size: 14px; width: 14px; height: 14px; color: var(--success); }
.pf-amount { margin: 0; font-size: var(--text-2xl); }
.op { display: grid; place-items: center; flex-shrink: 0; width: 44px; height: 44px; border-radius: 50%; font-size: var(--text-xs); font-weight: 700; background: var(--surface); color: var(--text-secondary); }
.op mat-icon { font-size: 22px; width: 22px; height: 22px; }
.op[data-op='orange_money'] { background: var(--accent-soft); color: var(--accent-hover); }
.op[data-op='moov_money'] { background: var(--info-soft); color: var(--info); }
.op[data-op='wave'] { background: var(--status-shipped-bg); color: var(--status-shipped); }
.op[data-op='cash_on_delivery'] { background: var(--primary-soft); color: var(--primary-strong); }

.pf-body { display: flex; flex-direction: column; gap: var(--space-4); padding: var(--space-5) var(--space-4); }
.pf-field { width: 100%; }
.pf-otp input { font-size: var(--text-2xl); font-weight: 700; letter-spacing: 0.4em; text-align: center; font-variant-numeric: tabular-nums; }

.pf-instr { padding: var(--space-4); border-radius: var(--radius-md); background: var(--primary-tint); border: 1px solid var(--primary-border); color: var(--primary-strong); }
.pf-instr-title { display: flex; align-items: center; gap: var(--space-2); margin: 0 0 var(--space-2); font-weight: 700; }
.pf-instr-txt { margin: 0; font-size: var(--text-sm); color: var(--text); }
.pf-ussd { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: var(--space-3); margin-top: var(--space-3); padding: var(--space-3); border-radius: var(--radius-md); background: var(--surface); border: 1px dashed var(--primary-border); }
.pf-ussd code { font-size: var(--text-xl); font-weight: 700; letter-spacing: 0.06em; color: var(--text); overflow-wrap: anywhere; }

.pf-state { display: flex; flex-direction: column; align-items: center; gap: var(--space-2); padding: var(--space-4) 0; text-align: center; }
.pf-state-title { margin: 0; font-family: var(--font-heading); font-weight: 700; font-size: var(--text-lg); color: var(--text); }
.pf-state-txt { margin: 0; font-size: var(--text-sm); color: var(--text-secondary); }
.pf-badge { display: grid; place-items: center; width: 56px; height: 56px; border-radius: 50%; }
.pf-badge mat-icon { font-size: 32px; width: 32px; height: 32px; }
.is-ok .pf-badge { background: var(--primary); color: var(--on-primary); }
.is-ok .pf-state-title { color: var(--primary-strong); }
.is-failed .pf-badge { background: var(--danger-soft); color: var(--danger); }
.is-failed .pf-state-txt { color: var(--danger); }
.pf-err { display: flex; align-items: center; gap: var(--space-2); margin: 0; padding: var(--space-3); border-radius: var(--radius-md); background: var(--danger-soft); color: var(--danger); font-size: var(--text-sm); }
.pf-err mat-icon { flex-shrink: 0; }
.pf-poll { display: flex; align-items: center; justify-content: center; gap: var(--space-2); margin: 0; font-size: var(--text-sm); color: var(--text-secondary); text-align: center; }
.pf-poll mat-icon { font-size: 18px; width: 18px; height: 18px; flex-shrink: 0; }
    `]
})
export class PaymentFlowComponent implements OnInit {
    private readonly paymentService = inject(PaymentService);
    private readonly destroyRef = inject(DestroyRef);
    private readonly network = inject(NetworkService);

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
    readonly polling = signal(false);
    private pollSub: Subscription | null = null;

    readonly methodLabel = computed(() => this.methodInfo()?.label ?? PAYMENT_METHOD_LABELS[this.method()]);
    readonly needsPhone = computed(() => this.methodInfo()?.requiresPhone ?? this.method() !== PaymentMethod.CARD);

    /** Code USSD éventuel (ex. *144*4*6#) extrait des instructions, mis en avant à l'écran. */
    readonly ussdCode = computed(() => this.payment()?.instructions?.match(/\*[0-9*]+#/)?.[0] ?? null);

    /** Lien tel: — le # doit être encodé. */
    encodeUssd(code: string): string {
        return encodeURIComponent(code);
    }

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
        if (!this.network.online()) {
            // Hors ligne : on n'affiche pas de faux « traitement », l'utilisateur relancera au retour du réseau.
            this.error.set('Vous êtes hors ligne. Reconnectez-vous puis réessayez.');
            return;
        }
        this.stopPolling();
        this.state.set('processing');
        this.error.set(null);
        request.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
            next: payment => this.apply(payment),
            error: err => {
                this.error.set(apiErrorMessage(err));
                // Une erreur à la confirmation (OTP erroné…) laisse le paiement en attente.
                const stillAwaiting = this.payment()?.status === 'awaiting_confirmation';
                this.state.set(stillAwaiting ? 'awaiting' : 'failed');
                if (stillAwaiting) this.startPolling();
            }
        });
    }

    private apply(payment: Payment): void {
        this.payment.set(this.withKnownLinks(payment));
        this.otp.reset('');
        switch (payment.status) {
            case 'succeeded':
                this.state.set('succeeded');
                this.succeeded.emit(payment);
                break;
            case 'awaiting_confirmation':
            case 'pending':
                this.state.set('awaiting');
                this.startPolling();
                break;
            default:
                this.error.set(payment.failureReason ?? 'Le paiement a échoué.');
                this.state.set('failed');
        }
    }

    /**
     * Après redirection vers l'opérateur, relit le paiement jusqu'à un statut final.
     * Arrêt : succès, échec, délai de 3 min, nouvelle action de l'utilisateur ou destruction.
     */
    private startPolling(): void {
        const payment = this.payment();
        if (!payment?.redirectUrl || this.pollSub) return;
        this.polling.set(true);
        this.pollSub = timer(POLL_INTERVAL_MS, POLL_INTERVAL_MS)
            .pipe(
                take(POLL_MAX_ATTEMPTS),
                // Erreur ponctuelle (réseau…) : on réessaie au tick suivant.
                // Hors ligne : on saute le tick plutôt que d'empiler des requêtes vouées à l'échec.
                filter(() => this.network.online()),
                switchMap(() => this.paymentService.getPayment(payment.id, { silent: true }).pipe(catchError(() => EMPTY))),
                takeUntilDestroyed(this.destroyRef)
            )
            .subscribe({
                next: latest => this.onPolled(latest),
                complete: () => {
                    this.pollSub = null;
                    this.polling.set(false);
                }
            });
    }

    private stopPolling(): void {
        this.pollSub?.unsubscribe();
        this.pollSub = null;
        this.polling.set(false);
    }

    private onPolled(latest: Payment): void {
        if (latest.status === 'awaiting_confirmation' || latest.status === 'pending') {
            this.payment.set(this.withKnownLinks(latest));
            return;
        }
        this.stopPolling();
        this.apply(latest);
    }

    /**
     * GET /payments/{id} ne renvoie pas le lien opérateur ni les instructions : on conserve
     * ceux de l'initiation (sinon « J'ai payé » sur Wave ferait disparaître le lien et le sondage).
     */
    private withKnownLinks(latest: Payment): Payment {
        const previous = this.payment();
        if (!previous || previous.id !== latest.id) return latest;
        return {
            ...latest,
            redirectUrl: latest.redirectUrl ?? previous.redirectUrl ?? null,
            instructions: latest.instructions ?? previous.instructions ?? null
        };
    }
}
