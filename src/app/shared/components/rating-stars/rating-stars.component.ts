import { Component, Input, Output, EventEmitter } from '@angular/core';
import { CommonModule } from '@angular/common';
import { MatIconModule } from '@angular/material/icon';

@Component({
    selector: 'app-rating-stars',
    standalone: true,
    imports: [CommonModule, MatIconModule],
    template: `
    <!-- Lecture seule : une image accessible -->
    <div *ngIf="readonly; else editable" class="stars" role="img"
         [attr.aria-label]="'Note : ' + (rating | number:'1.0-1') + ' sur 5' + (showCount ? ', ' + count + ' avis' : '')">
      <mat-icon *ngFor="let star of stars" class="star" aria-hidden="true"
        [style.font-size.px]="size" [style.width.px]="size" [style.height.px]="size">{{ getIcon(star) }}</mat-icon>
      <span *ngIf="showCount" class="count" aria-hidden="true">({{ count }})</span>
    </div>

    <!-- Saisie : un bouton par étoile -->
    <ng-template #editable>
      <div class="stars" role="radiogroup" aria-label="Choisir une note" (mouseleave)="onLeave()">
        <button *ngFor="let star of stars" type="button" class="star-btn" role="radio"
          [attr.aria-checked]="rating === star"
          [attr.aria-label]="star + ' étoile' + (star > 1 ? 's' : '')"
          (click)="rate(star)" (mouseenter)="onHover(star)" (focus)="onHover(star)" (blur)="onLeave()">
          <mat-icon class="star" aria-hidden="true"
            [style.font-size.px]="size" [style.width.px]="size" [style.height.px]="size">{{ getIcon(star) }}</mat-icon>
        </button>
        <span *ngIf="showCount" class="count">({{ count }})</span>
      </div>
    </ng-template>
  `,
    styles: [`
    :host { display: inline-flex; }
    .stars { display: inline-flex; align-items: center; gap: 1px; }
    .star { color: var(--gold); transition: transform var(--dur-fast) var(--ease); }
    .count { margin-left: var(--space-1); font-size: var(--text-xs); color: var(--text-muted); }
    .star-btn {
      display: inline-grid; place-items: center;
      min-width: var(--tap-target); min-height: var(--tap-target);
      padding: 0; border: 0; background: none; cursor: pointer; line-height: 0;
      border-radius: var(--radius-sm);
    }
    .star-btn:hover .star { transform: scale(1.12); }
  `]
})
export class RatingStarsComponent {
    @Input() rating = 0;
    @Input() count = 0;
    @Input() readonly = true;
    @Input() showCount = true;
    @Input() size = 18;

    @Output() ratingChange = new EventEmitter<number>();

    hoverRate = 0;
    readonly stars = [1, 2, 3, 4, 5];

    rate(value: number): void {
        if (!this.readonly) {
            this.rating = value;
            this.ratingChange.emit(value);
        }
    }

    onHover(value: number): void {
        if (!this.readonly) {
            this.hoverRate = value;
        }
    }

    onLeave(): void {
        if (!this.readonly) {
            this.hoverRate = 0;
        }
    }

    getIcon(index: number): string {
        const current = this.hoverRate > 0 ? this.hoverRate : this.rating;
        if (current >= index) {
            return 'star';
        } else if (current > index - 1 && current < index) {
            return 'star_half';
        } else {
            return 'star_border';
        }
    }
}
