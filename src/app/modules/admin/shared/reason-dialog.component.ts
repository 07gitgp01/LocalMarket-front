import { Component, inject } from '@angular/core';
import { FormControl, ReactiveFormsModule, Validators } from '@angular/forms';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';

export interface ReasonDialogData {
    title: string;
    message?: string;
    label?: string;
    confirmText?: string;
    confirmColor?: 'primary' | 'accent' | 'warn';
    /** Motif obligatoire (au moins `minLength` caractères) */
    required?: boolean;
    minLength?: number;
}

/**
 * Dialog de confirmation avec saisie d'un motif.
 * Ferme avec la chaîne saisie (éventuellement vide si facultatif), ou `undefined` si annulé.
 */
@Component({
    selector: 'app-reason-dialog',
    standalone: true,
    imports: [ReactiveFormsModule, MatDialogModule, MatFormFieldModule, MatInputModule],
    template: `
        <h2 mat-dialog-title>{{ data.title }}</h2>
        <mat-dialog-content>
            @if (data.message) {
                <p class="message">{{ data.message }}</p>
            }
            <mat-form-field appearance="outline" class="full-width">
                <mat-label>{{ data.label || 'Motif' }}{{ data.required ? '' : ' (facultatif)' }}</mat-label>
                <textarea matInput rows="3" [formControl]="reason" maxlength="500" cdkFocusInitial></textarea>
                @if (reason.hasError('required') || reason.hasError('minlength')) {
                    <mat-error>Motif obligatoire ({{ minLength }} caractères minimum)</mat-error>
                }
            </mat-form-field>
        </mat-dialog-content>
        <mat-dialog-actions align="end">
            <button class="btn btn-ghost" type="button" (click)="cancel()">Annuler</button>
            <button type="button" class="btn" [class.btn-danger]="(data.confirmColor || 'warn') === 'warn'" [class.btn-primary]="data.confirmColor === 'primary'" [class.btn-accent]="data.confirmColor === 'accent'" (click)="confirm()">
                {{ data.confirmText || 'Confirmer' }}
            </button>
        </mat-dialog-actions>
    `,
    styles: [`
        .full-width { width: 100%; }
        .message { margin: 0 0 1rem; color: var(--text-secondary); }
    `]
})
export class ReasonDialogComponent {
    readonly data = inject<ReasonDialogData>(MAT_DIALOG_DATA);
    private readonly dialogRef = inject<MatDialogRef<ReasonDialogComponent, string>>(MatDialogRef);

    readonly minLength = this.data.minLength ?? 3;
    readonly reason = new FormControl('', {
        nonNullable: true,
        validators: this.data.required ? [Validators.required, Validators.minLength(this.minLength)] : []
    });

    confirm(): void {
        const value = this.reason.value.trim();
        if (this.data.required && value.length < this.minLength) {
            this.reason.markAsTouched();
            this.reason.setErrors({ minlength: true });
            return;
        }
        this.dialogRef.close(value);
    }

    cancel(): void {
        this.dialogRef.close(undefined);
    }
}
