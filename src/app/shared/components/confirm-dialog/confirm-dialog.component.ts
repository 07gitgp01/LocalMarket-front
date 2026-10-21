import { Component, Inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { MatDialogModule, MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';

export interface ConfirmDialogData {
    title: string;
    message: string;
    confirmText?: string;
    cancelText?: string;
    confirmColor?: 'primary' | 'accent' | 'warn';
    icon?: string;
    iconColor?: string;
}

const CONFIRM_CLASSES: Record<NonNullable<ConfirmDialogData['confirmColor']>, string> = {
    primary: 'btn-primary',
    accent: 'btn-accent',
    warn: 'btn-danger'
};

@Component({
    selector: 'app-confirm-dialog',
    standalone: true,
    imports: [CommonModule, MatDialogModule, MatButtonModule, MatIconModule],
    template: `
        <div class="confirm-dialog" [attr.data-tone]="tone">
            <div class="dialog-icon" *ngIf="data.icon" aria-hidden="true"
                 [style.color]="data.iconColor || null">
                <mat-icon>{{ data.icon }}</mat-icon>
            </div>
            <h2 mat-dialog-title class="dialog-title">{{ data.title }}</h2>
            <mat-dialog-content class="dialog-content">
                <p>{{ data.message }}</p>
            </mat-dialog-content>
            <mat-dialog-actions class="dialog-actions">
                <button type="button" class="btn btn-outline" (click)="onCancel()">
                    {{ data.cancelText || 'Annuler' }}
                </button>
                <button type="button" class="btn" [ngClass]="confirmClass" (click)="onConfirm()" cdkFocusInitial>
                    {{ data.confirmText || 'Confirmer' }}
                </button>
            </mat-dialog-actions>
        </div>
    `,
    styles: [`
        .confirm-dialog {
            --tone: var(--danger);
            --tone-soft: var(--danger-soft);
            padding: var(--space-6) var(--space-2) var(--space-4);
            text-align: center;
        }
        .confirm-dialog[data-tone='primary'] { --tone: var(--primary); --tone-soft: var(--primary-soft); }
        .confirm-dialog[data-tone='accent'] { --tone: var(--accent); --tone-soft: var(--accent-soft); }

        .dialog-icon {
            display: inline-flex;
            align-items: center;
            justify-content: center;
            width: 64px;
            height: 64px;
            margin-bottom: var(--space-2);
            border-radius: var(--radius-full);
            background: var(--tone-soft);
            color: var(--tone);
        }
        .dialog-icon mat-icon { font-size: 32px; width: 32px; height: 32px; }

        .dialog-title.dialog-title {
            font-family: var(--font-heading);
            font-size: var(--text-xl);
            font-weight: 700;
            text-align: center;
        }
        .dialog-content p {
            margin: 0;
            color: var(--text-secondary);
            line-height: var(--leading-normal);
        }
        .dialog-actions.dialog-actions {
            display: flex;
            flex-wrap: wrap-reverse;
            justify-content: center;
            gap: var(--space-3);
            padding: var(--space-2) var(--space-6) var(--space-2);
        }
        .dialog-actions .btn { flex: 1 1 140px; }
    `]
})
export class ConfirmDialogComponent {
    constructor(
        public dialogRef: MatDialogRef<ConfirmDialogComponent>,
        @Inject(MAT_DIALOG_DATA) public data: ConfirmDialogData
    ) {}

    get tone(): 'primary' | 'accent' | 'warn' {
        return this.data.confirmColor || 'warn';
    }

    get confirmClass(): string {
        return CONFIRM_CLASSES[this.tone];
    }

    onConfirm(): void {
        this.dialogRef.close(true);
    }

    onCancel(): void {
        this.dialogRef.close(false);
    }
}
