import { Component, Input, Output, EventEmitter } from '@angular/core';
import { CommonModule } from '@angular/common';
import { MatIconModule } from '@angular/material/icon';
import { MatButtonModule } from '@angular/material/button';

@Component({
    selector: 'app-error-state',
    standalone: true,
    imports: [CommonModule, MatIconModule, MatButtonModule],
    template: `
        <div class="error-state animate-in" role="alert">
            <div class="error-icon" aria-hidden="true">
                <mat-icon>{{ icon }}</mat-icon>
            </div>
            <h3 class="error-title">{{ title }}</h3>
            <p class="error-message" *ngIf="message">{{ message }}</p>
            <div class="error-actions" *ngIf="showRetry || showHome">
                <button *ngIf="showRetry"
                        type="button"
                        class="btn btn-primary"
                        (click)="onRetry()"
                        [disabled]="retrying"
                        [attr.aria-busy]="retrying">
                    <mat-icon aria-hidden="true" [class.spin]="retrying">refresh</mat-icon>
                    {{ retrying ? 'Chargement…' : 'Réessayer' }}
                </button>
                <button *ngIf="showHome"
                        type="button"
                        class="btn btn-outline"
                        (click)="onGoHome()">
                    <mat-icon aria-hidden="true">home</mat-icon>
                    Retour à l'accueil
                </button>
            </div>
        </div>
    `,
    styles: [`
        .error-state {
            display: flex;
            flex-direction: column;
            align-items: center;
            justify-content: center;
            padding: var(--space-12) var(--space-4);
            text-align: center;
        }
        .error-icon {
            display: flex;
            align-items: center;
            justify-content: center;
            width: 88px;
            height: 88px;
            margin-bottom: var(--space-5);
            border-radius: var(--radius-full);
            background: var(--danger-soft);
            color: var(--danger);
        }
        .error-icon mat-icon { font-size: 40px; width: 40px; height: 40px; }
        .error-title { font-size: var(--text-xl); margin: 0 0 var(--space-2); }
        .error-message {
            max-width: 46ch;
            margin: 0 0 var(--space-6);
            color: var(--text-secondary);
        }
        .error-actions {
            display: flex;
            flex-wrap: wrap;
            justify-content: center;
            gap: var(--space-3);
        }
        .spin { animation: error-spin 0.9s linear infinite; }
        @keyframes error-spin { to { transform: rotate(360deg); } }
    `]
})
export class ErrorStateComponent {
    @Input() icon: string = 'error_outline';
    @Input() title: string = 'Une erreur est survenue';
    @Input() message?: string = 'Impossible de charger les données. Veuillez réessayer.';
    @Input() showRetry: boolean = true;
    @Input() showHome: boolean = false;
    @Input() retrying: boolean = false;

    @Output() retry = new EventEmitter<void>();
    @Output() goHome = new EventEmitter<void>();

    onRetry() {
        this.retry.emit();
    }

    onGoHome() {
        this.goHome.emit();
    }
}
