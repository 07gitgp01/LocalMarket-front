import { Component, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import { filter, finalize, switchMap } from 'rxjs';
import { MatCardModule } from '@angular/material/card';
import { MatIconModule } from '@angular/material/icon';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog, MatDialogModule } from '@angular/material/dialog';
import { MatPaginatorModule, PageEvent } from '@angular/material/paginator';

import { ProductService } from '@core/services/product.service';
import { NotificationService } from '@core/services/notification.service';
import { Review } from '@shared/models/review.model';
import { ConfirmDialogComponent, ConfirmDialogData } from '@shared/components/confirm-dialog/confirm-dialog.component';
import { LoadingSpinnerComponent } from '@shared/components/loading-spinner/loading-spinner.component';
import { EmptyStateComponent } from '@shared/components/empty-state/empty-state.component';
import { ErrorStateComponent } from '@shared/components/error-state/error-state.component';

const PAGE_SIZE = 10;

@Component({
    selector: 'app-reviews',
    standalone: true,
    imports: [
        CommonModule,
        RouterLink,
        MatCardModule,
        MatIconModule,
        MatButtonModule,
        MatDialogModule,
        MatPaginatorModule,
        LoadingSpinnerComponent,
        EmptyStateComponent,
        ErrorStateComponent
    ],
    template: `
    <h2 class="text-2xl font-bold text-gray-800 mb-6">Mes Avis</h2>

    @if (loading()) {
      <app-loading-spinner message="Chargement de vos avis..."></app-loading-spinner>
    } @else if (error()) {
      <app-error-state message="Impossible de charger vos avis." (retry)="load()"></app-error-state>
    } @else if (reviews().length === 0) {
      <app-empty-state
        icon="rate_review"
        title="Aucun avis publié"
        description="Après une commande livrée, donnez votre avis depuis la fiche du produit."
        actionLabel="Explorer les produits"
        actionRoute="/products">
      </app-empty-state>
    } @else {
      <div class="space-y-4">
        @for (review of reviews(); track review.id) {
          <mat-card class="p-4">
            <div class="flex justify-between items-start gap-4">
              <div>
                <h3 class="font-bold">{{ review.title || 'Avis sans titre' }}</h3>
                <div class="flex items-center text-yellow-500 text-xs my-1" role="img" [attr.aria-label]="'Note : ' + review.rating + ' sur 5'">
                  @for (star of stars; track star) {
                    <mat-icon class="text-[16px] w-4 h-4" aria-hidden="true">{{ star <= review.rating ? 'star' : 'star_border' }}</mat-icon>
                  }
                  @if (review.verified) {
                    <span class="ml-2 text-green-700 font-semibold">Achat vérifié</span>
                  }
                </div>
                <p class="text-gray-600 italic">« {{ review.comment }} »</p>
                <div class="text-xs text-gray-400 mt-2 flex flex-wrap gap-x-4">
                  <span>Publié le {{ review.createdAt | date:'dd/MM/yyyy' }}</span>
                  @if (review.helpful > 0) {
                    <span>{{ review.helpful }} personne(s) ont trouvé cet avis utile</span>
                  }
                </div>
                <a [routerLink]="['/products', review.productId]" class="inline-flex items-center gap-1 text-sm text-green-700 font-semibold mt-2 no-underline hover:underline">
                  Voir le produit <mat-icon class="text-[16px] w-4 h-4" aria-hidden="true">arrow_forward</mat-icon>
                </a>
              </div>
              <button mat-icon-button color="warn" (click)="deleteReview(review)" [disabled]="deletingId() === review.id"
                      aria-label="Supprimer cet avis">
                <mat-icon>delete</mat-icon>
              </button>
            </div>
          </mat-card>
        }
      </div>

      @if (total() > pageSize) {
        <mat-paginator
          class="mt-4"
          [length]="total()"
          [pageIndex]="page() - 1"
          [pageSize]="pageSize"
          [hidePageSize]="true"
          (page)="onPage($event)">
        </mat-paginator>
      }
    }
  `
})
export class ReviewsComponent {
    private readonly productService = inject(ProductService);
    private readonly notification = inject(NotificationService);
    private readonly dialog = inject(MatDialog);
    private readonly destroyRef = inject(DestroyRef);

    readonly pageSize = PAGE_SIZE;
    readonly stars = [1, 2, 3, 4, 5];
    readonly reviews = signal<Review[]>([]);
    readonly total = signal(0);
    readonly page = signal(1);
    readonly loading = signal(true);
    readonly error = signal(false);
    readonly deletingId = signal<number | null>(null);

    constructor() {
        this.load();
    }

    load(): void {
        this.loading.set(true);
        this.error.set(false);
        this.productService.getMyReviews({ page: this.page(), size: PAGE_SIZE })
            .pipe(
                finalize(() => this.loading.set(false)),
                takeUntilDestroyed(this.destroyRef)
            )
            .subscribe({
                next: result => {
                    // Page devenue vide après suppression : revenir à la précédente.
                    if (result.items.length === 0 && result.page > 1) {
                        this.page.set(result.page - 1);
                        this.load();
                        return;
                    }
                    this.reviews.set(result.items);
                    this.total.set(result.total);
                },
                error: () => this.error.set(true)
            });
    }

    onPage(event: PageEvent): void {
        this.page.set(event.pageIndex + 1);
        this.load();
    }

    deleteReview(review: Review): void {
        this.dialog.open<ConfirmDialogComponent, ConfirmDialogData, boolean>(ConfirmDialogComponent, {
            data: {
                title: 'Supprimer l\'avis',
                message: 'Cet avis sera définitivement supprimé.',
                confirmText: 'Supprimer',
                icon: 'delete'
            },
            width: '380px'
        }).afterClosed()
            .pipe(
                filter(Boolean),
                switchMap(() => {
                    this.deletingId.set(review.id);
                    return this.productService.deleteReview(review.id).pipe(finalize(() => this.deletingId.set(null)));
                }),
                takeUntilDestroyed(this.destroyRef)
            )
            .subscribe(() => {
                this.notification.success('Avis supprimé');
                this.load();
            });
    }
}
