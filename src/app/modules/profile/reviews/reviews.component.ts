import { Component, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import { filter, finalize, switchMap } from 'rxjs';
import { MatIconModule } from '@angular/material/icon';
import { MatDialog, MatDialogModule } from '@angular/material/dialog';
import { MatPaginatorModule, PageEvent } from '@angular/material/paginator';

import { ProductService } from '@core/services/product.service';
import { NotificationService } from '@core/services/notification.service';
import { Review } from '@shared/models/review.model';
import { ConfirmDialogComponent, ConfirmDialogData } from '@shared/components/confirm-dialog/confirm-dialog.component';
import { EmptyStateComponent } from '@shared/components/empty-state/empty-state.component';
import { ErrorStateComponent } from '@shared/components/error-state/error-state.component';

const PAGE_SIZE = 10;

@Component({
    selector: 'app-reviews',
    standalone: true,
    imports: [
        CommonModule,
        RouterLink,
        MatIconModule,
        MatDialogModule,
        MatPaginatorModule,
        EmptyStateComponent,
        ErrorStateComponent
    ],
    template: `
    <header class="page-header">
      <div>
        <span class="eyebrow">Espace client</span>
        <h1>Mes avis</h1>
        <p class="page-subtitle">Les avis que vous avez publiés sur les produits.</p>
      </div>
    </header>

    <div aria-live="polite">
      @if (loading()) {
        <div class="rv-list" aria-busy="true" aria-label="Chargement de vos avis">
          @for (i of [1, 2]; track i) {
            <div class="card"><span class="skeleton rv-sk"></span><span class="skeleton rv-sk"></span><span class="skeleton rv-sk short"></span></div>
          }
        </div>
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
        <ul class="rv-list stagger" role="list">
          @for (review of reviews(); track review.id) {
            <li class="card rv-card">
              <div class="rv-top">
                <span class="rv-stars" role="img" [attr.aria-label]="'Note : ' + review.rating + ' sur 5'">
                  @for (star of stars; track star) {
                    <mat-icon aria-hidden="true">{{ star <= review.rating ? 'star' : 'star_border' }}</mat-icon>
                  }
                </span>
                @if (review.verified) { <span class="badge badge-success"><mat-icon aria-hidden="true">verified</mat-icon> Achat vérifié</span> }
                <button type="button" class="btn btn-ghost btn-icon rv-del" (click)="deleteReview(review)" [disabled]="deletingId() === review.id"
                        aria-label="Supprimer cet avis">
                  <mat-icon aria-hidden="true">delete_outline</mat-icon>
                </button>
              </div>
              <h2 class="rv-title">{{ review.title || 'Avis sans titre' }}</h2>
              <p class="rv-text">« {{ review.comment }} »</p>
              <div class="rv-foot">
                <span>Publié le {{ review.createdAt | date:'dd/MM/yyyy' }}</span>
                @if (review.helpful > 0) { <span>{{ review.helpful }} personne{{ review.helpful > 1 ? 's' : '' }} ont trouvé cet avis utile</span> }
                <a [routerLink]="['/products', review.productId]" class="rv-link">
                  Voir le produit <mat-icon aria-hidden="true">arrow_forward</mat-icon>
                </a>
              </div>
            </li>
          }
        </ul>

        @if (total() > pageSize) {
          <mat-paginator
            class="card rv-pag"
            [length]="total()"
            [pageIndex]="page() - 1"
            [pageSize]="pageSize"
            [hidePageSize]="true"
            (page)="onPage($event)"
            aria-label="Pagination des avis">
          </mat-paginator>
        }
      }
    </div>
  `,
    styles: [`
    .rv-list { list-style: none; margin: 0; padding: 0; display: grid; gap: var(--space-3); }
    .rv-sk { display: block; height: 14px; margin-bottom: var(--space-3); }
    .rv-sk.short { width: 40%; }
    .rv-card { padding: var(--space-4); }
    .rv-top { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-2); }
    .rv-stars { display: inline-flex; color: var(--gold); }
    .rv-stars mat-icon { font-size: 18px; width: 18px; height: 18px; }
    .badge mat-icon { font-size: 14px; width: 14px; height: 14px; }
    .rv-del { margin-left: auto; color: var(--text-muted); }
    .rv-del:hover:not(:disabled) { color: var(--danger); background: var(--danger-soft); }
    .rv-title { font-size: var(--text-base); margin: var(--space-2) 0 var(--space-1); }
    .rv-text { color: var(--text-secondary); font-style: italic; overflow-wrap: anywhere; }
    .rv-foot { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-1) var(--space-4); font-size: var(--text-sm); color: var(--text-muted); }
    .rv-link { display: inline-flex; align-items: center; gap: var(--space-1); min-height: var(--tap-target); margin-left: auto; font-weight: 600; }
    .rv-link mat-icon { font-size: 16px; width: 16px; height: 16px; }
    .rv-pag { margin-top: var(--space-4); padding: 0; overflow: hidden; }
  `]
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
