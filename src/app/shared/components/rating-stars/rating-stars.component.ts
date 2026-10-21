import { Component, Input, Output, EventEmitter } from '@angular/core';
import { CommonModule } from '@angular/common';
import { MatIconModule } from '@angular/material/icon';

@Component({
    selector: 'app-rating-stars',
    standalone: true,
    imports: [CommonModule, MatIconModule],
    template: `
    <!-- Lecture seule : une image accessible -->
    <div *ngIf="readonly; else editable" class="flex items-center" role="img"
         [attr.aria-label]="'Note : ' + (rating | number:'1.0-1') + ' sur 5' + (showCount ? ', ' + count + ' avis' : '')">
      <mat-icon *ngFor="let star of stars"
        class="text-yellow-400"
        aria-hidden="true"
        [style.font-size.px]="size"
        [style.width.px]="size"
        [style.height.px]="size">
        {{ getIcon(star) }}
      </mat-icon>
      <span *ngIf="showCount" class="text-xs text-gray-400 ml-1" aria-hidden="true">({{ count }})</span>
    </div>

    <!-- Saisie : un bouton par étoile -->
    <ng-template #editable>
      <div class="flex items-center" role="radiogroup" aria-label="Choisir une note" (mouseleave)="onLeave()">
        <button *ngFor="let star of stars"
          type="button"
          class="star-btn"
          role="radio"
          [attr.aria-checked]="rating === star"
          [attr.aria-label]="star + ' étoile' + (star > 1 ? 's' : '')"
          (click)="rate(star)"
          (mouseenter)="onHover(star)"
          (focus)="onHover(star)"
          (blur)="onLeave()">
          <mat-icon
            class="text-yellow-400 transition-colors"
            aria-hidden="true"
            [style.font-size.px]="size"
            [style.width.px]="size"
            [style.height.px]="size">
            {{ getIcon(star) }}
          </mat-icon>
        </button>
        <span *ngIf="showCount" class="text-xs text-gray-400 ml-1">({{ count }})</span>
      </div>
    </ng-template>
  `,
    styles: [`
    .star-btn {
      background: none;
      border: none;
      padding: 0;
      cursor: pointer;
      line-height: 0;
    }

    .star-btn:focus-visible {
      outline: 2px solid var(--primary);
      outline-offset: 2px;
      border-radius: 4px;
    }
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
