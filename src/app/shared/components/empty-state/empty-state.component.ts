import { Component, Input } from '@angular/core';
import { CommonModule } from '@angular/common';
import { MatIconModule } from '@angular/material/icon';
import { MatButtonModule } from '@angular/material/button';
import { RouterLink } from '@angular/router';

@Component({
    selector: 'app-empty-state',
    standalone: true,
    imports: [CommonModule, MatIconModule, MatButtonModule, RouterLink],
    template: `
        <div class="empty-state animate-in" [class.compact]="compact" role="status">
            <div class="empty-icon" [style.background]="iconBackground" aria-hidden="true">
                <mat-icon [style.color]="iconColor">{{ icon }}</mat-icon>
            </div>
            <h3 class="empty-title">{{ title }}</h3>
            <p class="empty-description" *ngIf="description">{{ description }}</p>
            <a *ngIf="actionLabel && actionRoute"
               class="btn btn-primary"
               [class.btn-lg]="!compact"
               [routerLink]="actionRoute">
                <mat-icon *ngIf="actionIcon" aria-hidden="true">{{ actionIcon }}</mat-icon>
                {{ actionLabel }}
            </a>
            <button *ngIf="actionLabel && !actionRoute && actionClick"
                    type="button"
                    class="btn btn-primary"
                    [class.btn-lg]="!compact"
                    (click)="actionClick()">
                <mat-icon *ngIf="actionIcon" aria-hidden="true">{{ actionIcon }}</mat-icon>
                {{ actionLabel }}
            </button>
        </div>
    `,
    styles: [`
        .empty-state {
            display: flex;
            flex-direction: column;
            align-items: center;
            justify-content: center;
            padding: var(--space-12) var(--space-4);
            text-align: center;
        }
        .empty-state.compact { padding: var(--space-8) var(--space-4); }

        .empty-icon {
            display: flex;
            align-items: center;
            justify-content: center;
            width: 96px;
            height: 96px;
            margin-bottom: var(--space-5);
            border-radius: var(--radius-full);
        }
        .empty-state.compact .empty-icon { width: 72px; height: 72px; margin-bottom: var(--space-4); }

        .empty-icon mat-icon { font-size: 44px; width: 44px; height: 44px; }
        .empty-state.compact .empty-icon mat-icon { font-size: 34px; width: 34px; height: 34px; }

        .empty-title { font-size: var(--text-xl); margin: 0 0 var(--space-2); }
        .empty-state.compact .empty-title { font-size: var(--text-lg); }

        .empty-description {
            max-width: 46ch;
            margin: 0 0 var(--space-6);
            color: var(--text-secondary);
        }
        .empty-state.compact .empty-description { font-size: var(--text-sm); margin-bottom: var(--space-5); }
    `]
})
export class EmptyStateComponent {
    @Input() icon: string = 'inbox';
    @Input() iconColor: string = 'var(--primary)';
    @Input() iconBackground: string = 'var(--primary-tint)';
    @Input() title: string = 'Aucun élément';
    @Input() description?: string;
    @Input() actionLabel?: string;
    @Input() actionIcon?: string;
    @Input() actionRoute?: string | any[];
    @Input() actionClick?: () => void;
    @Input() compact: boolean = false;
}
