import { Component, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { CommonModule } from '@angular/common';
import { Router } from '@angular/router';
import { finalize, of } from 'rxjs';
import { MatCardModule } from '@angular/material/card';
import { MatIconModule } from '@angular/material/icon';
import { MatButtonModule } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatPaginatorModule, PageEvent } from '@angular/material/paginator';

import { InboxService } from '@core/services/inbox.service';
import { AppNotification } from '@shared/models/notification.model';
import { LoadingSpinnerComponent } from '@shared/components/loading-spinner/loading-spinner.component';
import { EmptyStateComponent } from '@shared/components/empty-state/empty-state.component';
import { ErrorStateComponent } from '@shared/components/error-state/error-state.component';

const PAGE_SIZE = 20;

@Component({
    selector: 'app-notifications',
    standalone: true,
    imports: [
        CommonModule,
        MatCardModule,
        MatIconModule,
        MatButtonModule,
        MatButtonToggleModule,
        MatPaginatorModule,
        LoadingSpinnerComponent,
        EmptyStateComponent,
        ErrorStateComponent
    ],
    template: `
    <div class="flex flex-wrap justify-between items-center gap-3 mb-6">
      <h2 class="text-2xl font-bold text-gray-800">Notifications</h2>
      <button mat-stroked-button color="primary" (click)="markAllRead()" [disabled]="inbox.unreadCount() === 0 || busy()">
        <mat-icon>done_all</mat-icon> Tout marquer comme lu
      </button>
    </div>

    <mat-button-toggle-group class="mb-4" [value]="unreadOnly()" (change)="setFilter($event.value)" aria-label="Filtrer les notifications">
      <mat-button-toggle [value]="false">Toutes</mat-button-toggle>
      <mat-button-toggle [value]="true">Non lues ({{ inbox.unreadCount() }})</mat-button-toggle>
    </mat-button-toggle-group>

    @if (loading()) {
      <app-loading-spinner message="Chargement des notifications..."></app-loading-spinner>
    } @else if (error()) {
      <app-error-state message="Impossible de charger vos notifications." (retry)="load()"></app-error-state>
    } @else if (notifications().length === 0) {
      <app-empty-state
        icon="notifications_none"
        [title]="unreadOnly() ? 'Aucune notification non lue' : 'Aucune notification'"
        description="Vous serez notifié ici du suivi de vos commandes et paiements.">
      </app-empty-state>
    } @else {
      <ul class="space-y-2 list-none p-0 m-0">
        @for (notification of notifications(); track notification.id) {
          <li class="p-4 rounded flex gap-3 items-start border-l-4"
              [class.bg-blue-50]="!notification.read" [class.border-blue-500]="!notification.read"
              [class.bg-gray-50]="notification.read" [class.border-gray-300]="notification.read">
            <mat-icon [class.text-blue-500]="!notification.read" [class.text-gray-400]="notification.read" aria-hidden="true">
              {{ iconFor(notification.type) }}
            </mat-icon>
            <button type="button" class="flex-grow text-left bg-transparent border-0 p-0 cursor-pointer"
                    (click)="open(notification)"
                    [attr.aria-label]="notification.link ? 'Ouvrir : ' + notification.title : 'Marquer comme lue : ' + notification.title">
              <div class="text-sm" [class.font-bold]="!notification.read">{{ notification.title }}</div>
              <div class="text-sm text-gray-600">{{ notification.message }}</div>
              <div class="text-xs text-gray-500 mt-1">{{ notification.createdAt | date:'dd/MM/yyyy à HH:mm' }}</div>
            </button>
            <div class="flex flex-shrink-0">
              @if (!notification.read) {
                <button mat-icon-button (click)="markRead(notification)" aria-label="Marquer comme lue">
                  <mat-icon>mark_email_read</mat-icon>
                </button>
              }
              <button mat-icon-button color="warn" (click)="remove(notification)" aria-label="Supprimer la notification">
                <mat-icon>delete</mat-icon>
              </button>
            </div>
          </li>
        }
      </ul>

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
export class NotificationsComponent {
    readonly inbox = inject(InboxService);
    private readonly router = inject(Router);
    private readonly destroyRef = inject(DestroyRef);

    readonly pageSize = PAGE_SIZE;
    readonly notifications = signal<AppNotification[]>([]);
    readonly total = signal(0);
    readonly page = signal(1);
    readonly unreadOnly = signal(false);
    readonly loading = signal(true);
    readonly error = signal(false);
    readonly busy = signal(false);

    constructor() {
        this.load();
    }

    load(): void {
        this.loading.set(true);
        this.error.set(false);
        const query = { page: this.page(), size: PAGE_SIZE, ...(this.unreadOnly() ? { unreadOnly: true } : {}) };
        this.inbox.list(query)
            .pipe(
                finalize(() => this.loading.set(false)),
                takeUntilDestroyed(this.destroyRef)
            )
            .subscribe({
                next: result => {
                    if (result.items.length === 0 && result.page > 1) {
                        this.page.set(result.page - 1);
                        this.load();
                        return;
                    }
                    this.notifications.set(result.items);
                    this.total.set(result.total);
                },
                error: () => this.error.set(true)
            });
    }

    setFilter(unreadOnly: boolean): void {
        this.unreadOnly.set(unreadOnly);
        this.page.set(1);
        this.load();
    }

    onPage(event: PageEvent): void {
        this.page.set(event.pageIndex + 1);
        this.load();
    }

    iconFor(type: string): string {
        if (type.startsWith('order')) return 'local_shipping';
        if (type.startsWith('payment')) return 'payments';
        if (type.startsWith('vendor') || type.startsWith('shop')) return 'storefront';
        if (type.startsWith('review')) return 'rate_review';
        return 'info';
    }

    /** Ouvre la notification : la marque lue puis suit son lien éventuel. */
    open(notification: AppNotification): void {
        const markRead$ = notification.read ? of(notification) : this.inbox.markRead(notification.id);
        markRead$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => {
            this.setRead(notification.id);
            if (notification.link) {
                this.router.navigateByUrl(notification.link);
            }
        });
    }

    markRead(notification: AppNotification): void {
        this.inbox.markRead(notification.id)
            .pipe(takeUntilDestroyed(this.destroyRef))
            .subscribe(() => {
                if (this.unreadOnly()) {
                    this.load();
                } else {
                    this.setRead(notification.id);
                }
            });
    }

    markAllRead(): void {
        this.busy.set(true);
        this.inbox.markAllRead()
            .pipe(
                finalize(() => this.busy.set(false)),
                takeUntilDestroyed(this.destroyRef)
            )
            .subscribe(() => {
                if (this.unreadOnly()) {
                    this.page.set(1);
                    this.load();
                } else {
                    this.notifications.update(items => items.map(item => ({ ...item, read: true })));
                }
            });
    }

    remove(notification: AppNotification): void {
        this.inbox.delete(notification.id)
            .pipe(takeUntilDestroyed(this.destroyRef))
            .subscribe(() => {
                if (!notification.read) this.inbox.refreshUnreadCount();
                this.load();
            });
    }

    private setRead(id: number): void {
        this.notifications.update(items => items.map(item => (item.id === id ? { ...item, read: true } : item)));
    }
}
