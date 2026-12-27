import { Component, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { CommonModule } from '@angular/common';
import { Router } from '@angular/router';
import { finalize, of } from 'rxjs';
import { MatIconModule } from '@angular/material/icon';
import { MatPaginatorModule, PageEvent } from '@angular/material/paginator';

import { InboxService } from '@core/services/inbox.service';
import { AppNotification } from '@shared/models/notification.model';
import { EmptyStateComponent } from '@shared/components/empty-state/empty-state.component';
import { ErrorStateComponent } from '@shared/components/error-state/error-state.component';

const PAGE_SIZE = 20;

@Component({
    selector: 'app-notifications',
    standalone: true,
    imports: [
        CommonModule,
        MatIconModule,
        MatPaginatorModule,
        EmptyStateComponent,
        ErrorStateComponent
    ],
    template: `
    <header class="page-header">
      <div>
        <span class="eyebrow">Espace client</span>
        <h1>Notifications</h1>
        <p class="page-subtitle">Suivi de vos commandes, paiements et avis.</p>
      </div>
      <button type="button" class="btn btn-outline btn-sm" (click)="markAllRead()" [disabled]="inbox.unreadCount() === 0 || busy()">
        <mat-icon aria-hidden="true">done_all</mat-icon> Tout marquer comme lu
      </button>
    </header>

    <div class="nt-filters" role="group" aria-label="Filtrer les notifications">
      <button type="button" class="chip" [attr.aria-pressed]="!unreadOnly()" (click)="setFilter(false)">Toutes</button>
      <button type="button" class="chip" [attr.aria-pressed]="unreadOnly()" (click)="setFilter(true)">
        Non lues <span class="nt-count">{{ inbox.unreadCount() }}</span>
      </button>
    </div>

    <div aria-live="polite">
      @if (loading()) {
        <div class="card nt-list" aria-busy="true" aria-label="Chargement des notifications">
          @for (i of [1, 2, 3]; track i) {
            <div class="nt-item"><span class="skeleton nt-sk-ic"></span><div class="nt-main"><span class="skeleton nt-sk"></span><span class="skeleton nt-sk short"></span></div></div>
          }
        </div>
      } @else if (error()) {
        <app-error-state message="Impossible de charger vos notifications." (retry)="load()"></app-error-state>
      } @else if (notifications().length === 0) {
        <app-empty-state
          icon="notifications_none"
          [title]="unreadOnly() ? 'Aucune notification non lue' : 'Aucune notification'"
          description="Vous serez notifié ici du suivi de vos commandes et paiements.">
        </app-empty-state>
      } @else {
        <ul class="card nt-list" role="list">
          @for (notification of notifications(); track notification.id) {
            <li class="nt-item" [class.is-unread]="!notification.read">
              <span class="nt-ic" aria-hidden="true"><mat-icon>{{ iconFor(notification.type) }}</mat-icon></span>
              <button type="button" class="nt-main" (click)="open(notification)"
                      [attr.aria-label]="(notification.read ? '' : 'Non lue : ') + notification.title + (notification.link ? ' — ouvrir' : '')">
                <span class="nt-title">{{ notification.title }}</span>
                <span class="nt-msg">{{ notification.message }}</span>
                <time class="nt-date" [attr.datetime]="notification.createdAt">{{ notification.createdAt | date:'dd/MM/yyyy à HH:mm' }}</time>
              </button>
              <span class="nt-actions">
                @if (!notification.read) {
                  <button type="button" class="btn btn-ghost btn-icon" (click)="markRead(notification)" aria-label="Marquer comme lue">
                    <mat-icon aria-hidden="true">mark_email_read</mat-icon>
                  </button>
                }
                <button type="button" class="btn btn-ghost btn-icon nt-del" (click)="remove(notification)" aria-label="Supprimer la notification">
                  <mat-icon aria-hidden="true">delete_outline</mat-icon>
                </button>
              </span>
            </li>
          }
        </ul>

        @if (total() > pageSize) {
          <mat-paginator
            class="card nt-pag"
            [length]="total()"
            [pageIndex]="page() - 1"
            [pageSize]="pageSize"
            [hidePageSize]="true"
            (page)="onPage($event)"
            aria-label="Pagination des notifications">
          </mat-paginator>
        }
      }
    </div>
  `,
    styles: [`
    .nt-filters { display: flex; gap: var(--space-2); margin-bottom: var(--space-4); }
    .nt-filters .chip { min-height: var(--tap-target); }
    .nt-count { display: inline-grid; place-items: center; min-width: 22px; height: 22px; padding: 0 6px; border-radius: var(--radius-full); background: var(--accent-soft); color: var(--accent-hover); font-size: var(--text-xs); font-weight: 700; }
    .nt-list { list-style: none; margin: 0; padding: 0; overflow: hidden; }
    .nt-item { position: relative; display: flex; align-items: flex-start; gap: var(--space-3); padding: var(--space-4) var(--space-3) var(--space-4) var(--space-5); }
    .nt-item + .nt-item { border-top: 1px solid var(--border); }
    .nt-item.is-unread { background: var(--primary-tint); }
    .nt-item.is-unread::before { content: ''; position: absolute; left: var(--space-2); top: calc(var(--space-4) + 14px); width: 8px; height: 8px; border-radius: 50%; background: var(--accent); }
    .nt-ic { display: grid; place-items: center; flex-shrink: 0; width: 36px; height: 36px; border-radius: 50%; background: var(--surface-muted); color: var(--text-secondary); }
    .is-unread .nt-ic { background: var(--primary-soft); color: var(--primary-strong); }
    .nt-ic mat-icon { font-size: 20px; width: 20px; height: 20px; }
    .nt-main { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 2px; padding: 0; border: 0; background: none; text-align: left; font: inherit; color: inherit; cursor: pointer; border-radius: var(--radius-sm); }
    .nt-title { font-size: var(--text-sm); font-weight: 500; color: var(--text); }
    .is-unread .nt-title { font-weight: 700; }
    .nt-msg { font-size: var(--text-sm); color: var(--text-secondary); overflow-wrap: anywhere; }
    .nt-date { font-size: var(--text-xs); color: var(--text-muted); }
    .nt-actions { display: flex; flex-shrink: 0; margin: calc(var(--space-2) * -1) 0; color: var(--text-secondary); }
    .nt-del:hover:not(:disabled) { color: var(--danger); background: var(--danger-soft); }
    .nt-sk-ic { width: 36px; height: 36px; border-radius: 50%; flex-shrink: 0; }
    .nt-sk { display: block; height: 14px; margin-bottom: var(--space-2); }
    .nt-sk.short { width: 40%; }
    .nt-pag { margin-top: var(--space-4); padding: 0; overflow: hidden; }
  `]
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
        if (type === 'parcel_shipped') return 'local_shipping';
        if (type === 'parcel_delivered') return 'inventory';
        if (type === 'parcel_cancelled') return 'remove_shopping_cart';
        if (type === 'refund_due') return 'currency_exchange';
        if (type === 'payout') return 'account_balance_wallet';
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
