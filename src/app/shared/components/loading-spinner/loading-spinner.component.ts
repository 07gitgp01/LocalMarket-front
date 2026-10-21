import { Component, Input } from '@angular/core';
import { CommonModule } from '@angular/common';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';

@Component({
    selector: 'app-loading-spinner',
    standalone: true,
    imports: [CommonModule, MatProgressSpinnerModule],
    template: `
        <div class="loading-container" [class.fullscreen]="fullscreen" [class.overlay]="overlay"
             role="status" aria-live="polite">
            <div class="loading-content">
                <mat-spinner [diameter]="size" [color]="color" aria-hidden="true"
                             [class.is-accent]="color === 'accent'" [class.is-warn]="color === 'warn'"></mat-spinner>
                <p *ngIf="message; else srLabel" class="loading-message">{{ message }}</p>
                <ng-template #srLabel><span class="sr-only">Chargement…</span></ng-template>
            </div>
        </div>
    `,
    styles: [`
        .loading-container {
            display: flex;
            align-items: center;
            justify-content: center;
            padding: var(--space-12) var(--space-4);
            animation: lm-fade-in var(--dur-slow) var(--ease) both;
        }
        .loading-container.fullscreen {
            position: fixed;
            inset: 0;
            z-index: var(--z-overlay);
            background: rgb(255 255 255 / 0.9);
            backdrop-filter: blur(2px);
        }
        .loading-container.overlay {
            position: absolute;
            inset: 0;
            z-index: 2;
            border-radius: inherit;
            background: rgb(255 255 255 / 0.85);
        }
        .loading-content {
            display: flex;
            flex-direction: column;
            align-items: center;
            gap: var(--space-4);
        }
        mat-spinner { --mat-progress-spinner-active-indicator-color: var(--primary); }
        mat-spinner.is-accent { --mat-progress-spinner-active-indicator-color: var(--accent); }
        mat-spinner.is-warn { --mat-progress-spinner-active-indicator-color: var(--danger); }
        .loading-message {
            margin: 0;
            color: var(--text-secondary);
            font-size: var(--text-sm);
            text-align: center;
        }
    `]
})
export class LoadingSpinnerComponent {
    @Input() size: number = 50;
    @Input() color: 'primary' | 'accent' | 'warn' = 'primary';
    @Input() message?: string;
    @Input() fullscreen: boolean = false;
    @Input() overlay: boolean = false;
}
