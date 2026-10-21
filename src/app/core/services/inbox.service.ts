import { Injectable, inject, signal } from '@angular/core';
import { HttpContext } from '@angular/common/http';
import { Observable, tap } from 'rxjs';
import { ApiService } from './api.service';
import { AuthService } from './auth.service';
import { SKIP_ERROR_TOAST } from '../interceptors/http-context';
import { AppNotification } from '@shared/models/notification.model';
import { Page, PageQuery } from '@shared/models/common.model';

/** Notifications in-app de l'utilisateur (commandes, paiements, boutique…). */
@Injectable({ providedIn: 'root' })
export class InboxService {
    private readonly api = inject(ApiService);
    private readonly auth = inject(AuthService);
    private readonly unreadSignal = signal(0);

    readonly unreadCount = this.unreadSignal.asReadonly();

    constructor() {
        this.auth.onLogin(() => this.refreshUnreadCount());
        this.auth.onLogout(() => this.unreadSignal.set(0));
        queueMicrotask(() => this.refreshUnreadCount());
    }

    list(query: PageQuery & { unreadOnly?: boolean } = {}): Observable<Page<AppNotification>> {
        return this.api.get<Page<AppNotification>>('/notifications', { ...query });
    }

    refreshUnreadCount(): void {
        if (!this.auth.isAuthenticated()) return;
        this.api
            .get<{ count: number }>('/notifications/unread-count', {}, { context: new HttpContext().set(SKIP_ERROR_TOAST, true) })
            .subscribe({ next: ({ count }) => this.unreadSignal.set(count) });
    }

    markRead(id: number): Observable<AppNotification> {
        return this.api.post<AppNotification>(`/notifications/${id}/read`).pipe(
            tap(() => this.unreadSignal.update(count => Math.max(0, count - 1)))
        );
    }

    markAllRead(): Observable<unknown> {
        return this.api.post('/notifications/read-all').pipe(tap(() => this.unreadSignal.set(0)));
    }

    delete(id: number): Observable<void> {
        return this.api.delete(`/notifications/${id}`);
    }
}
