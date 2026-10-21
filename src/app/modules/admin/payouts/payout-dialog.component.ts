import { Component, inject } from '@angular/core';
import { DecimalPipe } from '@angular/common';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';

import { PAYOUT_METHOD_LABELS, PayoutDue, PayoutMethod } from '@shared/models/order.model';

export interface PayoutDialogResult {
    method: PayoutMethod;
    note: string;
}

/**
 * Enregistrement d'un reversement : moyen, note (n° de transaction) et confirmation explicite du montant.
 * Ferme avec { method, note } ou `undefined` si annulé.
 */
@Component({
    selector: 'app-payout-dialog',
    standalone: true,
    imports: [DecimalPipe, ReactiveFormsModule, MatDialogModule, MatIconModule],
    template: `
        <h2 mat-dialog-title>Reverser à {{ data.shopName || 'la boutique #' + data.vendorId }}</h2>
        <form [formGroup]="form" (ngSubmit)="confirm()" novalidate>
            <mat-dialog-content class="pd-content">
                <div class="pd-amount" role="group" aria-labelledby="pd-amount-label">
                    <span id="pd-amount-label" class="pd-amount-label">Montant à reverser</span>
                    <span class="pd-amount-value">{{ data.amount | number:'1.0-0' }} <small>FCFA</small></span>
                    <span class="pd-amount-meta">{{ data.ordersCount }} sous-commande(s) livrée(s) et payée(s), commission déduite</span>
                </div>

                <fieldset class="pd-methods">
                    <legend>Moyen de reversement</legend>
                    @for (m of methods; track m.value) {
                        <label class="pd-method">
                            <input type="radio" formControlName="method" [value]="m.value">
                            <mat-icon aria-hidden="true">{{ m.icon }}</mat-icon>
                            <span>{{ m.label }}</span>
                        </label>
                    }
                </fieldset>

                <label class="pd-field">
                    <span class="pd-label">Note (facultatif)</span>
                    <input class="bo-input" type="text" formControlName="note" maxlength="500"
                        placeholder="Ex. n° de transaction OM-12345678" autocomplete="off">
                    <span class="pd-help">Référence du virement, visible par le vendeur dans son historique.</span>
                </label>

                <label class="pd-confirm">
                    <input type="checkbox" formControlName="confirmed">
                    <span>Je confirme le reversement de <strong>{{ data.amount | number:'1.0-0' }} FCFA</strong> à {{ data.shopName || 'cette boutique' }}.</span>
                </label>
                @if (submitted && form.controls.confirmed.invalid) {
                    <p class="pd-error" role="alert">Cochez la confirmation du montant pour continuer.</p>
                }
            </mat-dialog-content>
            <mat-dialog-actions align="end">
                <button type="button" class="btn btn-ghost" (click)="cancel()">Annuler</button>
                <button type="submit" class="btn btn-primary">
                    <mat-icon aria-hidden="true">send</mat-icon> Enregistrer le reversement
                </button>
            </mat-dialog-actions>
        </form>
    `,
    styles: [`
        .pd-content { display: grid; gap: var(--space-4); }
        .pd-amount { display: grid; gap: 2px; padding: var(--space-3) var(--space-4); border-radius: var(--radius-md); background: var(--primary-tint); border: 1px solid var(--primary-border); }
        .pd-amount-label { color: var(--text-secondary); font-size: var(--text-sm); }
        .pd-amount-value { color: var(--primary-strong); font-family: var(--font-heading); font-size: var(--text-2xl); font-weight: 700; font-variant-numeric: tabular-nums; }
        .pd-amount-value small { font-size: var(--text-sm); }
        .pd-amount-meta { color: var(--text-muted); font-size: var(--text-xs); }
        .pd-methods { display: grid; gap: var(--space-2); margin: 0; padding: 0; border: 0; }
        .pd-methods legend { margin-bottom: var(--space-2); padding: 0; font-weight: 600; color: var(--text); font-size: var(--text-sm); }
        .pd-method { display: flex; align-items: center; gap: var(--space-3); min-height: var(--tap-target); padding: 0 var(--space-3); border: 1px solid var(--border-strong); border-radius: var(--radius-md); cursor: pointer; color: var(--text); }
        .pd-method:has(input:checked) { border-color: var(--primary); background: var(--primary-tint); }
        .pd-method:has(input:focus-visible) { box-shadow: var(--focus-ring); }
        .pd-method input { width: 18px; height: 18px; margin: 0; accent-color: var(--primary); }
        .pd-method .mat-icon { color: var(--primary); }
        .pd-field { display: grid; gap: var(--space-1); }
        .pd-label { font-weight: 600; color: var(--text); font-size: var(--text-sm); }
        .pd-help { color: var(--text-muted); font-size: var(--text-xs); }
        .pd-confirm { display: flex; align-items: flex-start; gap: var(--space-3); min-height: var(--tap-target); padding: var(--space-2) 0; color: var(--text); font-size: var(--text-sm); cursor: pointer; }
        .pd-confirm input { flex-shrink: 0; width: 20px; height: 20px; margin: 2px 0 0; accent-color: var(--primary); }
        .pd-error { margin: 0; color: var(--danger); font-size: var(--text-sm); }
    `]
})
export class PayoutDialogComponent {
    readonly data = inject<PayoutDue>(MAT_DIALOG_DATA);
    private readonly dialogRef = inject<MatDialogRef<PayoutDialogComponent, PayoutDialogResult>>(MatDialogRef);

    readonly methods: { value: PayoutMethod; label: string; icon: string }[] = [
        { value: 'mobile_money', label: PAYOUT_METHOD_LABELS.mobile_money, icon: 'smartphone' },
        { value: 'bank_transfer', label: PAYOUT_METHOD_LABELS.bank_transfer, icon: 'account_balance' },
        { value: 'cash', label: PAYOUT_METHOD_LABELS.cash, icon: 'payments' }
    ];

    readonly form = new FormGroup({
        method: new FormControl<PayoutMethod>('mobile_money', { nonNullable: true, validators: [Validators.required] }),
        note: new FormControl('', { nonNullable: true, validators: [Validators.maxLength(500)] }),
        confirmed: new FormControl(false, { nonNullable: true, validators: [Validators.requiredTrue] })
    });

    submitted = false;

    confirm(): void {
        this.submitted = true;
        if (this.form.invalid) {
            this.form.markAllAsTouched();
            return;
        }
        const { method, note } = this.form.getRawValue();
        this.dialogRef.close({ method, note: note.trim() });
    }

    cancel(): void {
        this.dialogRef.close(undefined);
    }
}
